import type RAPIER from "@dimforge/rapier3d-compat";
import { FEET_RAY_GROUPS } from "../core/collisionGroups";
import type { GraphFile } from "../geo/mapTypes";
import type { RoadGraph } from "../geo/roadGraph";
import type { Dent } from "../vehicle/Damage";
import type { Pose } from "../vehicle/VehicleSim";
import { ActorBodies } from "./ActorBodies";
import { FLEET, hasGuest, parkedKind, pickKind, type FleetKind } from "./fleet";
import { LaneNet, type Connector, type Lane, type Link } from "./LaneNet";
import type { Path, PathPoint } from "./Path";
import { Signals } from "./Signals";

export type ActorState = "drive" | "loose" | "rising" | "parked";

/** Kendaraan yang tidak sedang dikendarai pemain. Titik asal pose berada di permukaan jalan. */
export interface Actor {
  id: number;
  kind: FleetKind;
  state: ActorState;
  readonly previous: Pose;
  readonly current: Pose;
  yaw: number;
  /** Laju maju, m/detik. */
  speed: number;
  steer: number;
  spin: number;
  braking: boolean;
  /** Lampu sein: 1 kiri, -1 kanan. */
  blink: -1 | 0 | 1;
  /** Bilangan acak tetap untuk warna cat, jaket, dan helm. */
  seed: number;
  /** 0 tanpa pengendara, 1 laki-laki, 2 perempuan. */
  rider: 0 | 1 | 2;
  /** Lama diam sesudah tertabrak, detik. */
  rest: number;
  /** Pengemudinya sedang turun; kendaraan menunggu. */
  vacant: boolean;
  /** Bekas tabrakan paling dalam, dalam koordinat kendaraan ini. */
  dent: Dent | null;
}

/** Kendaraan warga yang baru saja ditabrak pemain. */
export interface Crash {
  actor: Actor;
  /** Laju relatif dan kecepatan mobil pemain. */
  speed: number;
  vx: number;
  vz: number;
}

interface Piece {
  path: Path;
  /** Jarak awal potongan ini di lintasan kendaraan. */
  base: number;
  lane: Lane | null;
  connector: Connector | null;
}

/** Permintaan penumpang: menepi dan menunggu di titik ini. `aboard` ada yang menumpang, jadi kendaraannya tidak dihapus. */
export interface Hail {
  x: number;
  z: number;
  stop: boolean;
  aboard: boolean;
  /** Titiknya sudah terlewat atau tidak ada lagi di rute kendaraan ini. */
  missed: boolean;
}

export interface Mover extends Actor {
  hail?: Hail | null;
  pieces: Piece[];
  /** Posisi pusat kendaraan di sepanjang lintasan. */
  s: number;
  /** Geseran ke kiri dari lajur dan tujuannya. */
  shift: number;
  want: number;
  habit: number;
  cruise: number;
  lean: number;
  think: number;
  gap: number;
  gapSpeed: number;
  /** Yang di depan bukan kendaraan warga: pemain atau mobilnya. */
  gapPlayer: boolean;
  stop: number;
  limit: number;
  waited: number;
  slowed: number;
  patience: number;
  /** Jeda sebelum mengklakson lagi karena dipepet. */
  cross: number;
  rise: number;
  from: Pose;
  ended: boolean;
}

interface Circle {
  owner: number;
  x: number;
  z: number;
  r: number;
  vx: number;
  vz: number;
  /** Perkiraan posisi mobil pemain sesaat lagi; hanya dipakai saat bersilangan. */
  ghost: boolean;
}

export interface PlayerCar {
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  size: { w: number; l: number; z: number };
}

export interface TrafficFocus {
  x: number;
  z: number;
  viewX: number;
  viewZ: number;
  /** Mobil pemain, juga saat ditinggal di jalan. */
  cars: PlayerCar[];
  foot: { x: number; z: number } | null;
  /** Warga yang sedang berada di jalan karena suatu kejadian. */
  crowd?: readonly { x: number; z: number }[];
}

export interface Honk {
  x: number;
  z: number;
  kind: FleetKind;
}

export interface TrafficOptions {
  rapier: typeof RAPIER;
  world: RAPIER.World;
  graph: RoadGraph;
  file: GraphFile;
  signals?: Signals;
  boundary?: [number, number][];
  /** Permukaan di titik ini sudah dimuat. */
  ready: (x: number, z: number) => boolean;
  random?: () => number;
}

const RANGE = { near: 44, open: 140, far: 185, forget: 215 };
const PLAN = 75;
const SAMPLE = 1.4;
const THINK = 0.1;
const NONE = 1e4;
const FOOT_OWNER = -100;
/** Warga di jalan bukan pemain, jadi tidak diklakson dan tidak disalip lewat jalur lawan. */
const CROWD_OWNER = -50;
/** Lama menunggu pengemudi yang turun sebelum jalan tanpanya. */
const VACANCY = 60;
/** Lebih pelan dari ini dianggap sepeda atau becak yang boleh didahului lewat kanan. */
const CRAWL = 4.6;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const newPose = (): Pose => ({ x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 });

/** Hadap `yaw` lalu miring `roll` terhadap sumbu depan; positif berarti rebah ke kanan. */
export function setTurn(out: Pose, yaw: number, roll: number): void {
  const [sy, cy, sr, cr] = [Math.sin(yaw / 2), Math.cos(yaw / 2), Math.sin(roll / 2), Math.cos(roll / 2)];
  out.qx = sy * sr;
  out.qy = sy * cr;
  out.qz = cy * sr;
  out.qw = cy * cr;
}

/**
 * Lalu lintas di sekitar pemain. Kendaraan mengikuti lajur dari graf jalan,
 * menjaga jarak, menaati lampu, memberi jalan di simpang, dan menghindari
 * pemain. Badan fisiknya baru bebas bergerak saat tertabrak.
 */
export class Traffic {
  readonly net: LaneNet;
  readonly signals: Signals;
  readonly movers: Mover[] = [];
  readonly parked: Actor[] = [];
  readonly honks: Honk[] = [];
  /** Tabrakan sejak terakhir dibaca. */
  readonly crashes: Crash[] = [];
  /** Klakson balasan dari kendaraan di sekitarnya, menunggu giliran. */
  private readonly echoes: { actor: Actor; wait: number }[] = [];
  /** Jumlah kendaraan berjalan yang diinginkan. */
  target = 24;
  /** Jarak dan jumlah kendaraan parkir yang ditampilkan. */
  parking = { range: 80, count: 60 };
  /** Jenis yang modelnya belum diunduh tidak dimunculkan. */
  has: (kind: FleetKind) => boolean = () => true;

  private readonly bodies: ActorBodies;
  private readonly random: () => number;
  private readonly claims = new Map<number, Map<number, Connector>>();
  private readonly circles: Circle[] = [];
  private readonly near: Circle[] = [];
  private readonly rest: { kind: FleetKind; x: number; z: number; yaw: number }[];
  private readonly shown = new Map<number, Actor>();
  /** Kendaraan parkir yang sudah dipinjam pemain. */
  private readonly taken = new Set<number>();
  private around: Link[] = [];
  private weights: number[] = [];
  private refresh = 0;
  private focus: TrafficFocus | null = null;
  private spawnWait = 0;
  private nextId = 1;
  private readonly p: PathPoint = { x: 0, z: 0, dx: 0, dz: 0 };
  private readonly q: PathPoint = { x: 0, z: 0, dx: 0, dz: 0 };

  constructor(private readonly options: TrafficOptions) {
    this.net = new LaneNet(options.graph, options.file, options.boundary);
    this.signals = options.signals ?? new Signals(options.file.signals);
    this.bodies = new ActorBodies(options.rapier, options.world);
    this.random = options.random ?? Math.random;
    this.rest = options.file.parked.map(([kind, x, z, angle], i) => ({ kind: parkedKind(kind, parkedSeed(i)), x: x / 100, z: z / 100, yaw: Math.PI / 2 - angle }));
  }

  dispose(): void {
    this.bodies.dispose();
  }

  /** Kosongkan jalan, misalnya saat pemain dipindah jauh. */
  clear(): void {
    for (const m of this.movers) this.bodies.remove(m.id);
    this.movers.length = 0;
    this.claims.clear();
    this.refresh = 0;
    this.echoes.length = this.crashes.length = 0;
  }

  // ------------------------------------------------------------ satu langkah
  step(dt: number, focus: TrafficFocus): void {
    this.signals.advance(dt);
    this.refresh -= dt;
    if (this.refresh <= 0) {
      this.refresh = 0.6;
      this.survey(focus);
      this.syncParked(focus);
    }
    this.focus = focus;
    this.forget(focus);
    this.populate(dt, focus);
    this.collectCircles(focus);
    for (const m of this.movers) {
      Object.assign(m.previous, m.current);
      if (m.state === "drive") this.drive(m, dt);
      else if (m.state === "rising") this.stand(m, dt);
    }
    for (const a of this.parked) Object.assign(a.previous, a.current);
    this.bodies.sync(this.movers, this.parked, focus);
    for (const car of focus.cars) this.watchContact(car, dt);
    for (let i = this.echoes.length - 1; i >= 0; i--) {
      const e = this.echoes[i];
      if ((e.wait -= dt) > 0) continue;
      this.echoes.splice(i, 1);
      this.honk(e.actor);
    }
  }

  private honk(a: Actor): void {
    this.honks.push({ x: a.current.x, z: a.current.z, kind: a.kind });
  }

  /** Klakson yang ditiru satu dua kendaraan di sekitarnya. */
  private complain(m: Mover): void {
    this.honk(m);
    let most = 2;
    for (const o of this.movers) {
      if (!most || o === m || o.state !== "drive" || o.speed > 5 || this.echoes.some((e) => e.actor === o)) continue;
      if (Math.hypot(o.current.x - m.current.x, o.current.z - m.current.z) > 28 || this.random() > 0.55) continue;
      this.echoes.push({ actor: o, wait: 0.3 + this.random() * 1.1 });
      most--;
    }
  }

  /** Sesudah dunia fisika maju: baca posisi kendaraan yang terlempar. */
  afterStep(dt: number): void {
    for (const list of [this.movers, this.parked]) {
      for (const a of list) {
        if (a.state !== "loose") continue;
        const moving = this.bodies.read(a);
        const m = a as Mover;
        m.rest = moving < 0.35 ? m.rest + dt : 0;
        if (m.rest < (a.vacant ? VACANCY : 1.7)) continue;
        if (a.id > 0 && this.rejoin(m)) continue;
        a.state = "parked";
        a.speed = 0;
      }
    }
  }

  // ------------------------------------------------------------ jumlah kendaraan
  private survey(focus: TrafficFocus): void {
    this.around = [];
    this.weights = [];
    let sum = 0;
    for (const l of this.net.all) {
      if (l.dead) continue;
      const { path } = l.lanes[0];
      const mid = path.at(path.length / 2, this.p);
      const d = Math.max(0, Math.hypot(mid.x - focus.x, mid.z - focus.z) - path.length / 2);
      if (d > RANGE.far) continue;
      this.around.push(l);
      // Jalan yang dilalui pemain didahulukan supaya tidak terasa lengang.
      this.weights.push((sum += path.length * l.lanes.length * (l.rank + 0.6) * (1 + 190 / (d + 25))));
    }
  }

  private visible(x: number, z: number, focus: TrafficFocus): boolean {
    const dx = x - focus.x;
    const dz = z - focus.z;
    return dx * focus.viewX + dz * focus.viewZ > Math.hypot(dx, dz) * 0.3;
  }

  private forget(focus: TrafficFocus): void {
    for (let i = this.movers.length - 1; i >= 0; i--) {
      const m = this.movers[i];
      if (m.hail?.aboard) continue;
      const d = Math.hypot(m.current.x - focus.x, m.current.z - focus.z);
      const seen = this.visible(m.current.x, m.current.z, focus);
      const idle = m.ended || m.state === "parked" || m.waited > 45;
      const gone = d > RANGE.forget || (idle && (d > RANGE.open || (!seen && d > 30))) || (this.movers.length > this.target && !seen && d > RANGE.near) || (m.ended && m.pieces.at(-1)!.lane?.link.exit);
      if (gone) this.remove(i);
    }
  }

  private remove(i: number): void {
    const m = this.movers[i];
    this.bodies.remove(m.id);
    for (const claim of this.claims.values()) claim.delete(m.id);
    this.movers.splice(i, 1);
  }

  /** Isi jalan seketika saat permainan dimulai, sebelum pemain melihatnya. */
  fill(focus: TrafficFocus): void {
    this.survey(focus);
    for (let i = 0; i < this.target * 14 && this.movers.length < this.target; i++) this.spawn(focus, 22);
  }

  private populate(dt: number, focus: TrafficFocus): void {
    this.spawnWait -= dt;
    if (this.movers.length >= this.target || this.spawnWait > 0) return;
    this.spawnWait = this.spawn(focus, 0) ? 0.25 : 0.05;
  }

  /** `anywhere` di atas nol mengizinkan muncul dalam pandangan sejauh jarak itu. */
  private spawn(focus: TrafficFocus, anywhere: number): boolean {
    if (!this.around.length) return false;
    const pick = this.random() * this.weights[this.weights.length - 1];
    let lo = 0;
    let hi = this.weights.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.weights[mid] < pick) lo = mid + 1;
      else hi = mid;
    }
    const link = this.around[lo];
    let kind = pickKind(this.random(), link.rank, this.has);
    if (kind === "bus" && this.movers.filter((m) => m.kind === "bus").length >= 2) kind = "motor";
    const spec = FLEET[kind];
    // Sepeda dan becak selalu di lajur paling kiri.
    const lane = link.lanes[spec.slow ? 0 : Math.floor(this.random() * link.lanes.length)];
    const { size, posture } = spec;
    if (lane.path.length < size.l + 2) return false;
    const s = size.l / 2 + this.random() * (lane.path.length - size.l);
    const p = lane.path.at(s, this.p);
    const d = Math.hypot(p.x - focus.x, p.z - focus.z);
    if (d > RANGE.far || !this.options.ready(p.x, p.z)) return false;
    if (d < (anywhere || (this.visible(p.x, p.z, focus) ? RANGE.open : RANGE.near))) return false;
    for (const o of this.movers) if (Math.hypot(o.current.x - p.x, o.current.z - p.z) < (size.l + FLEET[o.kind].size.l) / 2 + 5) return false;
    for (const c of focus.cars) if (Math.hypot(c.x - p.x, c.z - p.z) < 12) return false;
    const seed = this.random();
    const m: Mover = {
      id: this.nextId++, kind, state: "drive", previous: newPose(), current: newPose(), yaw: Math.atan2(p.dx, p.dz), speed: Math.min(link.speed * 0.6, spec.slow || Infinity), steer: 0, spin: 0, braking: false, blink: 0, seed,
      rider: !posture ? 0 : posture.body === "pedal" || posture.body === "sport" || this.random() < 0.68 ? 1 : 2, pieces: [{ path: lane.path, base: 0, lane, connector: null }], s, shift: 0, want: 0,
      habit: spec.weaves ? this.random() * 0.9 : 0, cruise: spec.cruise + this.random() * 0.22, lean: 0, think: this.random() * THINK,
      gap: NONE, gapSpeed: 0, gapPlayer: false, stop: NONE, limit: 20, waited: 0, slowed: 0, patience: 2.5 + this.random() * 2, cross: 0, rest: 0, vacant: false, dent: null, rise: 0, from: newPose(), ended: false,
    };
    this.plan(m);
    this.place(m, 0);
    Object.assign(m.previous, m.current);
    this.movers.push(m);
    return true;
  }

  // ------------------------------------------------------------ lintasan
  /** Pastikan lintasan terencana cukup jauh ke depan. */
  private plan(m: Mover): void {
    while (m.pieces.length > 1 && m.pieces[0].base + m.pieces[0].path.length < m.s - 14) m.pieces.shift();
    for (;;) {
      const last = m.pieces[m.pieces.length - 1];
      const end = last.base + last.path.length;
      if (end > m.s + PLAN) return;
      const options = this.net.choices(last.lane!).filter((t) => t.to.rank >= FLEET[m.kind].minRank - 1);
      const turns = options.length ? options : last.lane!.link.out;
      const weight = (t: (typeof turns)[number]) => (t.to.dead ? 0.001 : (t.to.rank + 0.8) * t.to.lanes.length * (Math.abs(t.angle) < 0.6 ? 2.2 : 1));
      let pick = this.random() * turns.reduce((sum, t) => sum + weight(t), 0);
      const turn = turns.find((t) => (pick -= weight(t)) <= 0) ?? turns[0];
      if (!turn) return;
      const connector = this.net.connector(last.lane!, turn);
      m.pieces.push({ path: connector.path, base: end, lane: null, connector }, { path: connector.to.path, base: end + connector.path.length, lane: connector.to, connector: null });
    }
  }

  private pieceAt(m: Mover, s: number): Piece {
    let i = m.pieces.length - 1;
    while (i > 0 && m.pieces[i].base > s) i--;
    return m.pieces[i];
  }

  /** Hitung pose dari dua sumbu roda di lintasan, sehingga buntut memotong tikungan seperti aslinya. */
  private place(m: Mover, dt: number): void {
    const { wheel } = FLEET[m.kind];
    const half = (wheel.frontZ - wheel.rearZ) / 2;
    const f = this.pieceAt(m, m.s + half);
    f.path.at(m.s + half - f.base, this.p);
    const r = this.pieceAt(m, m.s - half);
    r.path.at(m.s - half - r.base, this.q);
    const { p, q } = this;
    // Saat pindah lajur roda depan bergeser lebih dulu.
    const ahead = m.shift + clamp(m.want - m.shift, -1, 1) * Math.min(1, m.speed * 0.12) * 0.35;
    const fx = p.x + p.dz * ahead;
    const fz = p.z - p.dx * ahead;
    const rx = q.x + q.dz * m.shift;
    const rz = q.z - q.dx * m.shift;
    const yaw = Math.atan2(fx - rx, fz - rz);
    const turn = wrap(yaw - m.yaw);
    m.yaw = dt > 0 ? wrap(m.yaw + clamp(turn, -2.6 * dt, 2.6 * dt)) : yaw;
    m.steer = clamp(wrap(Math.atan2(p.dx, p.dz) - m.yaw), -0.6, 0.6);
    const centre = (wheel.frontZ + wheel.rearZ) / 2;
    m.current.x = (fx + rx) / 2 - Math.sin(m.yaw) * centre;
    m.current.z = (fz + rz) / 2 - Math.cos(m.yaw) * centre;
    m.current.y = 0;
    let roll = 0;
    // Roda dua rebah di tikungan; becak beroda tiga tetap tegak.
    if (!wheel.trackFront) {
      const rate = dt > 0 ? turn / dt : 0;
      m.lean += (clamp(Math.atan((m.speed * rate) / 9.81), -0.5, 0.5) - m.lean) * (1 - Math.exp(-5 * dt));
      roll = -m.lean;
    }
    setTurn(m.current, m.yaw, roll);
  }

  // ------------------------------------------------------------ mengemudi
  private drive(m: Mover, dt: number): void {
    const { size, wheel, drive: style, weaves } = FLEET[m.kind];
    m.think -= dt;
    m.cross -= dt;
    if (m.think <= 0) {
      m.think += THINK;
      this.decide(m);
    }
    const v = m.speed;
    const top = Math.max(1, m.limit);
    let accel = style.accel * (1 - (v / top) ** (v > top ? 2 : 4));
    const follow = (gap: number, lead: number, keep: number) => {
      const wish = keep + Math.max(0, v * style.headway + (v * (v - lead)) / (2 * Math.sqrt(style.accel * style.brake)));
      return style.accel * (1 - (v / top) ** 4 - (wish / Math.max(0.15, gap)) ** 2);
    };
    if (m.gap < NONE) accel = Math.min(accel, follow(m.gap, m.gapSpeed, style.gap));
    if (m.stop < NONE) accel = Math.min(accel, follow(m.stop, 0, 0.7));
    accel = clamp(accel, -8.5, style.accel);
    m.braking = accel < -0.7 || (v < 0.3 && accel <= 0.05);
    m.speed = Math.max(0, v + accel * dt);
    if (m.speed < 0.12 && Math.min(m.gap - style.gap, m.stop - 0.7) < 0.4) m.speed = 0;
    m.s += m.speed * dt;
    m.gap -= (m.speed - m.gapSpeed) * dt;
    m.stop -= m.speed * dt;
    m.spin += (m.speed / wheel.radius) * dt;
    m.waited = m.speed < 0.3 ? m.waited + dt : 0;
    const rate = Math.min(weaves ? 1.5 : 1.1, m.speed * 0.32) * dt;
    m.shift += clamp(m.want - m.shift, -rate, rate);
    const last = m.pieces[m.pieces.length - 1];
    if (m.s + size.l / 2 > last.base + last.path.length - 0.3) {
      m.ended = true;
      m.speed = 0;
    }
    this.place(m, dt);
  }

  private decide(m: Mover): void {
    const { size, weaves, slow } = FLEET[m.kind];
    this.plan(m);
    const front = m.s + size.l / 2 + size.z;
    const reach = clamp(m.speed * 2.2 + (m.speed * m.speed) / 4 + 9, 12, 60);
    this.look(m, reach);
    this.lights(m, front, reach);
    const here = this.scan(m, m.pieces, front, m.shift, m.want, reach);
    m.gap = here.gap;
    m.gapSpeed = here.speed;
    m.gapPlayer = here.owner <= FOOT_OWNER;
    m.slowed = m.gap < 22 && m.gapSpeed < m.limit * 0.6 && m.stop > m.gap ? m.slowed + THINK : 0;
    if (weaves) this.weave(m, front, reach);
    else if (slow) this.keepLeft(m);
    else if (!m.hail) this.changeLane(m, front, reach);
    if (m.hail?.stop) this.pullOver(m, m.hail);
    else if (m.hail && m.want !== 0 && this.sideClear(m, 0)) m.want = 0;
    // Klakson bila pemain menghalangi terlalu lama.
    if (m.gapPlayer && m.speed < 0.4 && m.gap < 7) {
      m.patience -= THINK;
      if (m.patience < 0) {
        m.patience = 5 + this.random() * 7;
        this.complain(m);
      }
    }
  }

  /** Batas laju tikungan, garis henti lampu merah, dan izin masuk simpang. */
  private lights(m: Mover, front: number, reach: number): void {
    const { size, drive: style, slow } = FLEET[m.kind];
    let limit = this.pieceAt(m, m.s).lane?.link.speed ?? this.pieceAt(m, m.s).connector!.to.link.speed;
    limit *= m.cruise;
    if (slow) limit = Math.min(limit, slow * m.cruise);
    m.stop = NONE;
    m.blink = m.want - m.shift > 1 ? 1 : m.want - m.shift < -1 ? -1 : 0;
    for (const piece of m.pieces) {
      const end = piece.base + piece.path.length;
      const c = piece.connector;
      if (c) {
        if (m.s - size.l / 2 > end + 0.5) this.claims.get(c.node)?.delete(m.id);
        if (end < m.s) continue;
        const ahead = Math.max(0, piece.base - m.s);
        limit = Math.min(limit, Math.sqrt(c.speed * c.speed * m.cruise + 2 * style.brake * 0.7 * ahead));
        if (ahead < 34 && !m.blink && Math.abs(c.angle) > 0.5) m.blink = c.angle > 0 ? 1 : -1;
        const gap = piece.base - front;
        if (gap > reach) break;
        if (this.net.junction(c.node) && gap > -1.5 && !this.claim(m, c, gap)) {
          m.stop = Math.min(m.stop, Math.max(0, gap));
          break;
        }
        continue;
      }
      const lane = piece.lane!;
      for (const h of lane.heads) {
        const at = piece.base + h.s - front;
        if (at < -0.8 || at > reach + 10) continue;
        const { color } = this.signals.state(this.signals.heads[h.head]);
        // Kuning: berhenti hanya bila masih sempat mengerem dengan wajar.
        if (color === "green" || (color === "yellow" && (m.speed * m.speed) / (2 * 3.2) > at)) continue;
        m.stop = Math.min(m.stop, Math.max(0, at));
      }
      if (m.stop < NONE) break;
    }
    m.limit = limit;
  }

  /** Simpang tanpa lampu dipakai bergantian; jalan yang lebih besar didahulukan. */
  private claim(m: Mover, c: Connector, gap: number): boolean {
    let claims = this.claims.get(c.node);
    if (!claims) this.claims.set(c.node, (claims = new Map()));
    if (claims.get(m.id) === c) return true;
    if (gap > (m.speed * m.speed) / 4 + 7) return true;
    if (m.waited < 12) for (const [id, other] of claims) if (id !== m.id && this.net.conflict(c, other)) return false;
    if (m.waited < 5) {
      for (const o of this.movers) {
        if (o === m || o.state !== "drive" || o.speed < 1) continue;
        const next = o.pieces.find((p) => p.connector && p.base > o.s);
        if (!next || next.connector!.node !== c.node || next.connector!.from.link.rank <= c.from.link.rank || o.stop < NONE) continue;
        if ((next.base - o.s) / o.speed < 2.4 && this.net.conflict(c, next.connector!)) return false;
      }
    }
    claims.set(m.id, c);
    return true;
  }

  // ------------------------------------------------------------ penglihatan
  private collectCircles(focus: TrafficFocus): void {
    const { circles } = this;
    circles.length = 0;
    const add = (owner: number, x: number, z: number, yaw: number, size: { w: number; l: number; z: number }, vx: number, vz: number) => {
      const r = size.w / 2;
      const count = Math.max(1, Math.ceil(size.l / size.w / 1.25));
      for (let i = 0; i < count; i++) {
        const t = size.z + (count === 1 ? 0 : (i / (count - 1) - 0.5) * (size.l - size.w));
        circles.push({ owner, x: x + Math.sin(yaw) * t, z: z + Math.cos(yaw) * t, r, vx, vz, ghost: false });
      }
    };
    for (const m of this.movers) add(m.id, m.current.x, m.current.z, m.yaw, FLEET[m.kind].size, Math.sin(m.yaw) * m.speed, Math.cos(m.yaw) * m.speed);
    for (const a of this.parked) if (a.state === "loose") add(a.id, a.current.x, a.current.z, a.yaw, FLEET[a.kind].size, 0, 0);
    focus.cars.forEach((c, i) => {
      const owner = FOOT_OWNER - 1 - i;
      add(owner, c.x, c.z, c.yaw, c.size, c.vx, c.vz);
      if (Math.hypot(c.vx, c.vz) > 3) for (const t of [0.45, 0.9]) circles.push({ owner, x: c.x + c.vx * t, z: c.z + c.vz * t, r: c.size.w / 2, vx: c.vx, vz: c.vz, ghost: true });
    });
    if (focus.foot) circles.push({ owner: FOOT_OWNER, x: focus.foot.x, z: focus.foot.z, r: 0.55, vx: 0, vz: 0, ghost: false });
    for (const p of focus.crowd ?? []) circles.push({ owner: CROWD_OWNER, x: p.x, z: p.z, r: 0.6, vx: 0, vz: 0, ghost: false });
  }

  /** Kumpulkan yang berada dalam jangkauan pandang pengemudi. */
  private look(m: Mover, reach: number): void {
    this.near.length = 0;
    const range = reach + 8;
    for (const c of this.circles) {
      if (c.owner === m.id) continue;
      const dx = c.x - m.current.x;
      const dz = c.z - m.current.z;
      if (dx * dx + dz * dz < range * range) this.near.push(c);
    }
  }

  /** Halangan pertama di koridor yang akan dilalui, dengan geseran berubah dari `from` ke `to`. */
  private scan(m: Mover, pieces: Piece[], front: number, from: number, to: number, reach: number): { gap: number; speed: number; owner: number } {
    const best = { gap: NONE, speed: 0, owner: 0 };
    if (!this.near.length) return best;
    const half = FLEET[m.kind].size.w / 2 + (FLEET[m.kind].weaves ? 0.12 : 0.2);
    const { p } = this;
    let k = 0;
    while (k < pieces.length - 1 && pieces[k + 1].base <= front) k++;
    for (let d = 0; d <= reach; d += SAMPLE) {
      while (k < pieces.length - 1 && pieces[k + 1].base <= front + d) k++;
      pieces[k].path.at(front + d - pieces[k].base, p);
      const offset = from + (to - from) * Math.min(1, d / 9);
      for (const c of this.near) {
        const rx = c.x - p.x;
        const rz = c.z - p.z;
        const along = rx * p.dx + rz * p.dz;
        // Yang pusatnya sudah sejajar moncong bukan lagi penghalang di depan.
        if (along < (d === 0 ? -0.2 : -SAMPLE / 2) || along > SAMPLE / 2 + c.r) continue;
        const lateral = rx * p.dz - rz * p.dx - offset;
        if (Math.abs(lateral) > half + c.r) continue;
        const speed = c.vx * p.dx + c.vz * p.dz;
        const across = Math.abs(c.vx * p.dz - c.vz * p.dx);
        // Perkiraan posisi hanya berarti untuk yang memotong jalur.
        if (c.ghost && across < 2) continue;
        const gap = Math.max(0, d + along - c.r);
        if (gap >= best.gap) continue;
        best.gap = gap;
        best.speed = Math.max(0, speed);
        best.owner = c.owner;
      }
      if (best.gap < d) break;
    }
    return best;
  }

  /** Ruang di samping cukup untuk bergeser ke `to`. */
  private sideClear(m: Mover, to: number): boolean {
    const { size } = FLEET[m.kind];
    const move = to - m.shift;
    if (Math.abs(move) < 0.05) return true;
    const sin = Math.sin(m.yaw);
    const cos = Math.cos(m.yaw);
    for (const c of this.near) {
      const rx = c.x - m.current.x;
      const rz = c.z - m.current.z;
      const along = rx * sin + rz * cos - size.z;
      const left = rx * cos - rz * sin;
      const closing = Math.max(0, (c.vx * sin + c.vz * cos - m.speed) * 1.6);
      if (along > size.l / 2 + c.r + 0.6 || along < -size.l / 2 - c.r - 1 - closing) continue;
      if (Math.sign(left) === Math.sign(move) && Math.abs(left) - c.r - size.w / 2 < Math.abs(move) + 0.15) return false;
    }
    return true;
  }

  /** Batas geseran agar tetap di aspal dan tidak masuk jalur lawan. */
  private room(m: Mover, lane: Lane): [number, number] {
    const half = FLEET[m.kind].size.w / 2 + 0.25;
    const { edge } = lane.link;
    return [(edge.oneway ? -edge.width / 2 : 0) + half - lane.offset, edge.width / 2 - half - lane.offset];
  }

  /** Motor menyelip di antara mobil: pilih geseran dengan ruang depan terbaik. */
  private weave(m: Mover, front: number, reach: number): void {
    const { lane } = this.pieceAt(m, m.s);
    if (!lane) return;
    const [lo, hi] = this.room(m, lane);
    const home = clamp(m.habit, Math.min(lo, 0), Math.max(hi, 0));
    let best = m.want;
    let score = -Infinity;
    const count = m.gap < 26 ? 7 : 1;
    for (let i = 0; i < count; i++) {
      const to = count === 1 ? home : clamp(-1.8 + i * 0.6, lo, hi);
      if (!this.sideClear(m, to)) continue;
      const { gap, speed } = this.scan(m, m.pieces, front, m.shift, to, Math.min(reach, 26));
      const value = Math.min(gap, 26) + speed * 1.6 - Math.abs(to - home) * 1.1 - Math.abs(to - m.want) * 1.6;
      if (value > score) {
        score = value;
        best = to;
      }
    }
    m.want = best;
  }

  /** Sepeda dan becak menepi ke kiri supaya bisa didahului. */
  private keepLeft(m: Mover): void {
    const { lane } = this.pieceAt(m, m.s);
    if (!lane) return;
    const [lo, hi] = this.room(m, lane);
    const to = clamp(hi, Math.min(lo, 0), 1.8);
    if (this.sideClear(m, to)) m.want = to;
  }

  /** Ruang lewat kanan untuk mendahului kendaraan pelan: cukup lebar dan kosong sampai jauh di depan. */
  private overtake(m: Mover, lane: Lane, front: number): boolean {
    const half = lane.link.edge.width / 2 - FLEET[m.kind].size.w / 2 - 0.2;
    const to = Math.max(-1.9, -half - lane.offset);
    if (to > -0.5 || !this.sideClear(m, to)) return false;
    const { gap, speed } = this.scan(m, m.pieces, front, to, to, 46);
    if (gap < 34 && speed < 5) return false;
    m.want = to;
    return true;
  }

  /** Mobil pindah lajur bila tertahan, atau melipir melewati penghalang diam. */
  private changeLane(m: Mover, front: number, reach: number): void {
    const piece = this.pieceAt(m, m.s);
    const { lane } = piece;
    if (!lane) return;
    const remain = piece.base + piece.path.length - front;
    if (m.slowed > 1.4 && Math.abs(m.shift - m.want) < 0.2 && m.speed > 0.4) {
      const { lanes } = lane.link;
      for (const next of [lanes[lane.index - 1], lanes[lane.index + 1]]) {
        if (!next || remain < (m.gapSpeed < 1 ? 14 : 30)) continue;
        const at = next.path.project(m.current.x, m.current.z);
        if (!this.sideClear(m, m.shift - at.left)) continue;
        const pieces: Piece[] = [{ path: next.path, base: 0, lane: next, connector: null }];
        const clear = this.scan(m, pieces, at.s + front - m.s, at.left, 0, reach);
        if (Math.min(clear.gap, 40) + clear.speed * 2 < m.gap + m.gapSpeed * 2 + 9) continue;
        m.pieces = pieces;
        m.s = at.s;
        m.shift = at.left;
        m.want = 0;
        m.slowed = 0;
        this.plan(m);
        return;
      }
    }
    // Sepeda atau becak di depan: dahului lewat kanan bila arah lawan kosong.
    if (m.want === 0 && m.slowed > 1.2 && m.gap < 14 && m.gapSpeed > 0.5 && m.gapSpeed < CRAWL && remain > 24 && this.overtake(m, lane, front)) return;
    // Tidak ada lajur lain: lewati penghalang diam sambil memeriksa arah lawan.
    if (m.want === 0 && m.gapSpeed < 0.5 && m.gap < 9 && m.slowed > 2.5 && m.gapPlayer) {
      const half = lane.link.edge.width / 2 - FLEET[m.kind].size.w / 2 - 0.2;
      for (const to of [-2.3, 2.3]) {
        const at = clamp(to, -half - lane.offset, half - lane.offset);
        if (Math.abs(at) < 1.2 || !this.sideClear(m, at)) continue;
        if (this.scan(m, m.pieces, front, at, at, 24).gap < 20) continue;
        m.want = at;
        // Lepas dari posisi berhenti butuh sedikit dorongan.
        m.gap = 6;
        return;
      }
    } else if (m.want !== 0 && this.sideClear(m, 0) && this.scan(m, m.pieces, front - FLEET[m.kind].size.l, 0, 0, 16).gap > 14) m.want = 0;
  }

  // ------------------------------------------------------------ penumpang
  /** Kendaraan umum yang akan lewat di dekat titik ini dan masih sempat menepi. */
  coming(x: number, z: number, kinds: readonly FleetKind[], range = 60): Mover | null {
    let best: Mover | null = null;
    let least = range;
    for (const m of this.movers) {
      if (m.state !== "drive" || m.vacant || m.hail || !kinds.includes(m.kind)) continue;
      // Becak hanya punya satu bangku; yang sudah berpenumpang lewat saja.
      if (m.kind === "becak" && FLEET.becak.guests.some((_, i) => hasGuest(m.seed, i))) continue;
      const ahead = this.along(m, x, z);
      if (!ahead || ahead.left < 0 || ahead.left > 11 || ahead.gap > least || ahead.gap < 5 + (m.speed * m.speed) / 5) continue;
      least = ahead.gap;
      best = m;
    }
    return best;
  }

  /** Jarak titik ini di depan pusat kendaraan menyusuri rutenya, dan seberapa jauh ke kiri. */
  private along(m: Mover, x: number, z: number): { gap: number; left: number } | null {
    let best: { gap: number; left: number } | null = null;
    let least = 14;
    for (const piece of m.pieces) {
      if (!piece.lane || piece.base + piece.path.length < m.s - 4) continue;
      const p = piece.path.project(x, z);
      if (p.distance >= least) continue;
      least = p.distance;
      best = { gap: piece.base + p.s - m.s, left: p.left };
    }
    return best;
  }

  call(actor: Actor, x: number, z: number, aboard = false): void {
    (actor as Mover).hail = { x, z, stop: true, aboard, missed: false };
  }

  /** Lanjutkan perjalanan; `aboard` berarti penumpangnya masih di dalam. */
  resume(actor: Actor, aboard: boolean): void {
    const m = actor as Mover;
    m.hail = aboard ? { x: 0, z: 0, stop: false, aboard, missed: false } : null;
    m.waited = 0;
  }

  /** Titik berhenti berikutnya di rute, `metres` di depan kendaraan. */
  nextStop(actor: Actor, metres: number): { x: number; z: number } {
    const m = actor as Mover;
    let at = m.s + metres + (m.speed * m.speed) / 5;
    // Jangan menurunkan penumpang di tengah simpang.
    for (let i = 0; i < 6 && !this.pieceAt(m, at).lane; i++) at += 6;
    const piece = this.pieceAt(m, at);
    const { x, z } = piece.path.at(Math.min(piece.path.length, at - piece.base), this.p);
    return { x, z };
  }

  private pullOver(m: Mover, hail: Hail): void {
    const ahead = this.along(m, hail.x, hail.z);
    if (!ahead || ahead.gap < -3) {
      hail.missed = true;
      return;
    }
    m.stop = Math.min(m.stop, Math.max(0, ahead.gap) + 0.7);
    const { lane } = this.pieceAt(m, m.s);
    if (!lane || ahead.gap > 30) return;
    m.blink = 1;
    // Merapat ke tepi kiri, kecuali tepinya dipakai kendaraan parkir.
    const [, kerb] = this.room(m, lane);
    const taken = this.parked.some((a) => a.state === "parked" && Math.hypot(a.current.x - hail.x, a.current.z - hail.z) < 7);
    const to = taken ? 0 : Math.max(0, kerb);
    if (m.speed > 0.4 && this.sideClear(m, to)) m.want = to;
  }

  /**
   * Pastikan ada kendaraan umum yang segera lewat: satu kendaraan yang sedang
   * tidak terlihat dipindahkan ke hulu jalan ini. Mengembalikan false bila belum ada yang bisa.
   */
  bring(kind: FleetKind, x: number, z: number): boolean {
    const { focus } = this;
    if (!focus) return false;
    let lane: Lane | null = null;
    let least = 11;
    for (const l of this.net.lanes) {
      if (l.index || l.link.dead || l.link.rank < FLEET[kind].minRank) continue;
      const p = l.path.project(x, z);
      if (p.left < 0 || p.distance >= least || p.s < 2) continue;
      least = p.distance;
      lane = l;
    }
    if (!lane) return false;
    // Mundur menyusuri hulu sampai cukup jauh untuk muncul tanpa terlihat.
    const chain: Lane[] = [lane];
    const links: Connector[] = [];
    let room = lane.path.project(x, z).s;
    while (room < 125 && chain.length < 9) {
      const head = chain[0];
      const turns = this.net.all.filter((l) => !l.dead && l.rank >= 1).flatMap((l) => l.out.filter((t) => t.to === head.link && Math.abs(t.angle) < 1.8));
      turns.sort((a, b) => Math.abs(a.angle) - Math.abs(b.angle));
      const found = turns.flatMap((t) => t.from.lanes.map((from) => this.net.connector(from, t))).find((c) => c.to === head && !chain.includes(c.from));
      if (!found) break;
      chain.unshift(found.from);
      links.unshift(found);
      room += found.path.length + found.from.path.length;
    }
    const start = Math.max(FLEET[kind].size.l, room - 130);
    let base = 0;
    const pieces: Piece[] = [];
    chain.forEach((l, i) => {
      pieces.push({ path: l.path, base, lane: l, connector: null });
      base += l.path.length;
      if (!links[i]) return;
      pieces.push({ path: links[i].path, base, lane: null, connector: links[i] });
      base += links[i].path.length;
    });
    const piece = pieces.findLast((p) => p.base <= start)!;
    const at = piece.path.at(start - piece.base, this.p);
    const far = Math.hypot(at.x - focus.x, at.z - focus.z);
    if (far < RANGE.near || (far < 95 && this.visible(at.x, at.z, focus)) || !this.options.ready(at.x, at.z)) return false;
    if (this.movers.some((o) => Math.hypot(o.current.x - at.x, o.current.z - at.z) < 9)) return false;
    const hidden = this.movers.filter((m) => m.state === "drive" && !m.hail && !m.vacant && (Math.hypot(m.current.x - focus.x, m.current.z - focus.z) > RANGE.open || !this.visible(m.current.x, m.current.z, focus)));
    const m = hidden.find((o) => o.kind === kind) ?? hidden.find((o) => o.kind !== "bus");
    if (!m) return false;
    this.bodies.remove(m.id);
    for (const claim of this.claims.values()) claim.delete(m.id);
    Object.assign(m, { id: this.nextId++, kind, rider: 0, dent: null, pieces, s: start, shift: 0, want: 0, habit: 0, lean: 0, speed: lane.link.speed * 0.7, waited: 0, slowed: 0, gap: NONE, stop: NONE, ended: false });
    this.plan(m);
    this.place(m, 0);
    Object.assign(m.previous, m.current);
    return true;
  }

  // ------------------------------------------------------------ tabrakan
  private watchContact(car: PlayerCar, dt: number): void {
    const speed = Math.hypot(car.vx, car.vz);
    for (const list of [this.movers, this.parked]) {
      for (const a of list) {
        if (a.state !== "drive" && a.state !== "parked") continue;
        const { size } = FLEET[a.kind];
        const dx = a.current.x - car.x;
        const dz = a.current.z - car.z;
        if (dx * dx + dz * dz > ((size.l + car.size.l) / 2 + 2) ** 2) continue;
        const rvx = car.vx - Math.sin(a.yaw) * a.speed;
        const rvz = car.vz - Math.cos(a.yaw) * a.speed;
        const closing = Math.hypot(rvx, rvz);
        if (closing < 0.25) continue;
        if (!overlap(car, a, 0.06 + closing * dt * 2)) {
          // Dipepet dari dekat dengan laju tinggi: pengemudinya kaget dan mengklakson.
          const m = a as Mover;
          if (a.state === "drive" && speed > 7 && closing > 6 && m.cross <= 0 && overlap(car, a, 0.65)) {
            m.cross = 5 + this.random() * 4;
            this.complain(m);
          }
          continue;
        }
        this.release(a);
        if ((a.state as ActorState) !== "loose") continue;
        this.crashes.push({ actor: a, speed: closing, vx: car.vx, vz: car.vz });
        if (speed > 2) this.honk(a);
      }
    }
  }

  /** Serahkan kendaraan ke fisika bebas. */
  release(a: Actor): void {
    if (!this.bodies.loosen(a)) return;
    a.state = "loose";
    a.braking = true;
    (a as Mover).rest = 0;
    for (const claim of this.claims.values()) claim.delete(a.id);
  }

  /** Kembali ke lajur terdekat sesudah tertabrak. */
  private rejoin(m: Mover): boolean {
    let best: { lane: Lane; s: number; left: number; distance: number } | null = null;
    for (const piece of m.pieces) {
      for (const lane of piece.lane?.link.lanes ?? []) {
        const at = lane.path.project(m.current.x, m.current.z);
        if (at.distance < 5.5 && at.s < lane.path.length - 1 && (!best || at.distance < best.distance)) best = { lane, ...at };
      }
    }
    if (!best) return false;
    m.pieces = [{ path: best.lane.path, base: 0, lane: best.lane, connector: null }];
    m.s = best.s;
    m.shift = best.left;
    m.want = 0;
    m.speed = 0;
    m.gap = m.stop = NONE;
    m.waited = m.slowed = 0;
    m.lean = 0;
    m.ended = false;
    this.plan(m);
    Object.assign(m.from, m.current);
    m.rise = 0;
    m.state = "rising";
    this.bodies.hold(m);
    return true;
  }

  /** Tegakkan kembali perlahan sebelum melanjutkan perjalanan. */
  private stand(m: Mover, dt: number): void {
    m.rise = Math.min(1, m.rise + dt / 1.1);
    this.place(m, 0);
    const t = m.rise * m.rise * (3 - 2 * m.rise);
    const { from, current: c } = m;
    c.x = from.x + (c.x - from.x) * t;
    c.y = from.y + (c.y - from.y) * t;
    c.z = from.z + (c.z - from.z) * t;
    const sign = from.qx * c.qx + from.qy * c.qy + from.qz * c.qz + from.qw * c.qw < 0 ? -1 : 1;
    const q = [from.qx + (c.qx * sign - from.qx) * t, from.qy + (c.qy * sign - from.qy) * t, from.qz + (c.qz * sign - from.qz) * t, from.qw + (c.qw * sign - from.qw) * t];
    const n = Math.hypot(...q) || 1;
    [c.qx, c.qy, c.qz, c.qw] = q.map((v) => v / n);
    if (m.rise >= 1) m.state = "drive";
  }

  // ------------------------------------------------------------ parkir
  private syncParked(focus: TrafficFocus): void {
    const { range, count } = this.parking;
    const near: { i: number; d: number }[] = [];
    this.rest.forEach((r, i) => {
      if (this.taken.has(i)) return;
      const d = Math.hypot(r.x - focus.x, r.z - focus.z);
      if (d < range + (this.shown.has(i) ? 8 : 0)) near.push({ i, d });
    });
    near.sort((a, b) => a.d - b.d);
    const keep = new Set(near.slice(0, count).map((n) => n.i));
    for (const [i, a] of this.shown) {
      if (keep.has(i)) continue;
      this.bodies.remove(a.id);
      this.shown.delete(i);
    }
    for (const i of keep) {
      const r = this.rest[i];
      if (this.shown.has(i) || !this.options.ready(r.x, r.z)) continue;
      const seed = parkedSeed(i);
      const a: Actor = { id: -1000 - i, kind: r.kind, state: "parked", previous: newPose(), current: newPose(), yaw: r.yaw, speed: 0, steer: 0, spin: 0, braking: false, blink: 0, seed, rider: 0, rest: 0, vacant: false, dent: null };
      Object.assign(a.current, { x: r.x, y: this.ground(r.x, r.z), z: r.z });
      // Motor bertumpu pada standar samping di kiri, setang ikut menoleh.
      const bike = !FLEET[r.kind].wheel.trackFront;
      setTurn(a.current, r.yaw, bike ? -0.15 : 0);
      if (bike) a.steer = 0.45;
      Object.assign(a.previous, a.current);
      this.shown.set(i, a);
    }
    this.parked.length = 0;
    this.parked.push(...this.shown.values());
  }

  private ground(x: number, z: number): number {
    const ray = new this.options.rapier.Ray({ x, y: 1.5, z }, { x: 0, y: -1, z: 0 });
    const hit = this.options.world.castRay(ray, 3, true, undefined, FEET_RAY_GROUPS);
    return hit ? 1.5 - hit.timeOfImpact : 0;
  }

  /**
   * Kendaraan parkir terdekat yang masih tegak dan bisa dipinjam. Motor diparkir serapat 0,85 m,
   * jadi di sisi naik satu motor pemain sudah menempel ke motor sebelahnya. Di antara motor yang
   * terjangkau dipilih yang ditempati pemain: titik naiknya (sisi kiri) atau badannya sendiri.
   */
  nearestParked(x: number, z: number, range: number): Actor | null {
    let best: Actor | null = null;
    let least = range;
    let bike: Actor | null = null;
    let closest = Infinity;
    for (const a of this.parked) {
      if (a.state !== "parked" || 1 - 2 * (a.current.qx ** 2 + a.current.qz ** 2) < 0.8) continue;
      const { size, bike: twoWheeled } = FLEET[a.kind];
      const dx = x - a.current.x;
      const dz = z - a.current.z;
      const along = dx * Math.sin(a.yaw) + dz * Math.cos(a.yaw);
      const left = dx * Math.cos(a.yaw) - dz * Math.sin(a.yaw);
      const d = Math.hypot(Math.max(0, Math.abs(along) - size.l / 2), Math.max(0, Math.abs(left) - size.w / 2));
      if (d >= range) continue;
      if (d < least) {
        least = d;
        best = a;
      }
      const stand = Math.min(Math.hypot(along, left), Math.hypot(along, left - size.w / 2 - 0.62));
      if (twoWheeled && stand < closest) {
        closest = stand;
        bike = a;
      }
    }
    return best && FLEET[best.kind].bike ? bike : best;
  }

  /** Ambil kendaraan parkir dari jalan karena pemain memakainya. */
  take(a: Actor): void {
    const i = -1000 - a.id;
    this.taken.add(i);
    this.shown.delete(i);
    this.bodies.remove(a.id);
    const at = this.parked.indexOf(a);
    if (at >= 0) this.parked.splice(at, 1);
  }
}

/** Benih tetap kendaraan parkir ke-`i` di peta. */
const parkedSeed = (i: number) => ((i * 2654435761) >>> 0) / 2 ** 32;

/** Uji tumpang tindih dua kotak berarah di bidang datar, dengan kelonggaran `slack`. */
export function overlap(car: PlayerCar, a: Actor, slack: number): boolean {
  const { size } = FLEET[a.kind];
  const boxes = [
    { x: car.x + Math.sin(car.yaw) * car.size.z, z: car.z + Math.cos(car.yaw) * car.size.z, yaw: car.yaw, l: car.size.l / 2 + slack, w: car.size.w / 2 + slack },
    { x: a.current.x + Math.sin(a.yaw) * size.z, z: a.current.z + Math.cos(a.yaw) * size.z, yaw: a.yaw, l: size.l / 2, w: size.w / 2 },
  ];
  const dx = boxes[1].x - boxes[0].x;
  const dz = boxes[1].z - boxes[0].z;
  for (const { yaw } of boxes) {
    for (const turn of [0, Math.PI / 2]) {
      const ux = Math.sin(yaw + turn);
      const uz = Math.cos(yaw + turn);
      let reach = 0;
      for (const b of boxes) reach += b.l * Math.abs(Math.sin(b.yaw) * ux + Math.cos(b.yaw) * uz) + b.w * Math.abs(Math.cos(b.yaw) * ux - Math.sin(b.yaw) * uz);
      if (Math.abs(dx * ux + dz * uz) > reach) return false;
    }
  }
  return true;
}
