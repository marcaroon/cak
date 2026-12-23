import type RAPIER from "@dimforge/rapier3d-compat";
import { BLOCK_RAY_GROUPS, FEET_RAY_GROUPS } from "../core/collisionGroups";
import type { RoadGraph } from "../geo/roadGraph";
import { SidewalkNet, type Placed, type SidewalkSpot } from "./SidewalkNet";
import { swivel } from "./swivel";
import { wrapAngle } from "./Walker";

export type CitizenState = "walk" | "stand" | "talk" | "chat" | "dodge" | "guest" | "post";
/** Yang dilakukan tangannya dengan ponsel. */
export type PhoneUse = "photo" | "scroll";

/** Tempat tetap seseorang: penjual di balik gerobak, pembeli di bangku, atau orang yang duduk dan menunggu. */
export interface Post {
  key: string;
  x: number;
  z: number;
  yaw: number;
  seat: boolean;
  /** Benar untuk bangku taman dan halte: orangnya bersantai, bukan berjualan atau makan. */
  idle?: boolean;
}

export interface Citizen {
  id: number;
  /** Indeks ke CITIZENS. */
  look: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  state: CitizenState;
  /** Isyarat yang diminta; penampil menghapusnya setelah dimainkan. */
  gesture: "wave" | "look" | "listen" | "shrug" | null;
  /** Skala badan agar orang kembar tidak persis sama. */
  size: number;
  /** Laju putar badan dan sisa putarannya, untuk langkah kaki. */
  spin: number;
  turn: number;
  /** Titik yang sedang dilihat; null memandang ke depan. */
  gaze: { x: number; y: number; z: number } | null;
  seated: boolean;
  phone: PhoneUse | null;
}

interface Mind extends Citizen {
  spot: SidewalkSpot;
  lateral: number;
  shift: number;
  pace: number;
  timer: number;
  check: number;
  /** Tinggi tanah terakhir di bawah kaki. */
  floor: number;
  corner: { cut: number; next: SidewalkSpot };
  away: { x: number; z: number };
  face: number;
  /** Titik yang didatangi penumpang; null bila menunggu di tempat. */
  goal: { x: number; z: number } | null;
  /** Sisa waktu melirik, lalu jeda sebelum tertarik lagi. */
  glance: number;
  bored: number;
  sight: { x: number; y: number; z: number };
  /** Penjaga gerobak dan pembelinya; null untuk pejalan kaki. */
  post: Post | null;
  /** Lawan mengobrol sesama warga. */
  partner: Mind | null;
  /** Sisa waktu sebelum orang di bangku berganti kegiatan. */
  busy: number;
  /** Jeda sebelum mau berhenti mengobrol dengan orang yang berpapasan. */
  aloof: number;
}

export interface CarThreat {
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  /** Setengah lebar dan panjang badan kendaraan. */
  half?: { x: number; z: number };
}

export interface CrowdFocus {
  x: number;
  z: number;
  /** Arah pandang kamera; orang baru muncul di luar pandangan bila dekat. */
  viewX: number;
  viewZ: number;
  /** Posisi pemain bila sedang berjalan kaki. */
  player: { x: number; z: number } | null;
  car: CarThreat;
}

const SPAWN = { min: 22, max: 74 };
const FORGET = 92;
const HIDDEN_FROM = 44;
const HALF_CAR = { x: 0.87, z: 1.93 };
const DODGE_TIME = 1.25;
/** Jarak terdekat antara dua badan, dari pusat ke pusat. */
const BODY = 0.55;
export const TALK_RANGE = 2.6;
/** Pejalan kaki yang lewat sedekat ini dilirik sebentar. */
const GLANCE = 5.5;
/** Tinggi mata dari telapak. */
const EYES = { stand: 1.6, sit: 1.24 };
/** Jarak berdiri dua orang yang mengobrol. */
const CHAT = 1.05;
/** Bangunan terkenal dipotret dari jarak ini. */
const SIGHT = { min: 14, max: 110 };
/** Penjual muncul dan hilang pada jarak ini, meter. */
const POSTS = { hidden: 34, forget: 80 };
/** Laju putar badan (rad/detik) dan percepatannya. */
const TURN = { calm: 3.4, startled: 9, push: 24, jump: 90 };

const still = () => ({ spin: 0, turn: 0, gaze: null, glance: 0, bored: 0, sight: { x: 0, y: 0, z: 0 }, seated: false, phone: null, post: null, partner: null, busy: 0, aloof: 0 });

export class Pedestrians {
  readonly list: Mind[] = [];
  /** Jumlah warga yang diinginkan di sekitar pemain. */
  target = 10;
  /** Banyaknya model warga yang sudah dimuat. */
  looks = 0;
  /** Model yang punya gerak duduk. */
  readonly sitters: number[] = [];
  /** Penjual dan pembeli yang seharusnya ada di sekitar pemain. */
  posts: readonly Post[] = [];
  /** Bangunan yang pantas dipotret. */
  sights: readonly { x: number; z: number }[] = [];
  readonly net: SidewalkNet;
  private nextId = 0;
  private spawnWait = 0;
  private readonly ray: RAPIER.Ray;
  private readonly p: Placed = { x: 0, z: 0, dx: 0, dz: 0 };

  constructor(rapier: typeof RAPIER, private readonly world: RAPIER.World, graph: RoadGraph, private readonly ready: (x: number, z: number) => boolean, private readonly random: () => number = Math.random) {
    this.net = new SidewalkNet(graph);
    this.ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  }

  clear(): void {
    this.list.length = 0;
  }

  private ground(x: number, z: number, y: number): number {
    this.ray.origin = { x, y: y + 1, z };
    this.ray.dir = { x: 0, y: -1, z: 0 };
    const hit = this.world.castRay(this.ray, 3, true, undefined, FEET_RAY_GROUPS);
    return hit ? y + 1 - hit.timeOfImpact : 0;
  }

  private obstacle(x: number, z: number, dx: number, dz: number, reach: number): "pole" | "wall" | null {
    this.ray.origin = { x, y: 1, z };
    this.ray.dir = { x: dx, y: 0, z: dz };
    const hit = this.world.castRay(this.ray, reach, true, undefined, BLOCK_RAY_GROUPS);
    return hit ? (hit.collider.shapeType() === 10 ? "pole" : "wall") : null;
  }

  private spawn(focus: CrowdFocus): boolean {
    const spot = this.net.pick(focus.x, focus.z, SPAWN.min, SPAWN.max, this.random);
    if (!spot) return false;
    const [near, far] = this.net.lateral(spot.edge);
    const lateral = near + (far - near) * this.random();
    const p = this.net.at(spot, spot.s, lateral, this.p);
    if (!this.ready(p.x, p.z)) return false;
    const dx = p.x - focus.x;
    const dz = p.z - focus.z;
    const away = Math.hypot(dx, dz);
    if (away < HIDDEN_FROM && dx * focus.viewX + dz * focus.viewZ > away * 0.35) return false;
    if (this.list.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 3)) return false;
    for (const [ux, uz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (this.obstacle(p.x, p.z, ux, uz, 0.4)) return false;
    const y = this.ground(p.x, p.z, 0.3);
    if (y < 0.05) return false;
    const c = this.resident(spot, lateral, p, y);
    if (this.random() >= 0.3) return true;
    if (this.random() < 0.55 || !this.accompany(c, p)) this.rest(c);
    return true;
  }

  /** Wajah yang paling jarang terlihat, terutama di sekitar titik ini, supaya orang kembar tidak bersebelahan. */
  private freshFace(looks: readonly number[], x: number, z: number): number {
    const seen = looks.map((look) => {
      let n = this.random();
      for (const c of this.list) if (c.look === look) n += Math.hypot(c.x - x, c.z - z) < 12 ? 20 : 1;
      return { look, n };
    });
    return seen.reduce((a, b) => (b.n < a.n ? b : a)).look;
  }

  private resident(spot: SidewalkSpot, lateral: number, p: Placed, y: number): Mind {
    const look = this.freshFace(Array.from({ length: this.looks }, (_, i) => i), p.x, p.z);
    const c: Mind = {
      id: this.nextId++, look, x: p.x, y, z: p.z, yaw: Math.atan2(p.dx, p.dz), speed: 0, state: "walk", gesture: null, size: 0.96 + this.random() * 0.07,
      spot, lateral, shift: 0, pace: 1.05 + this.random() * 0.5, timer: 12 + this.random() * 40, check: this.random() * 0.3, floor: y,
      corner: this.net.corner(spot, lateral), away: { x: 0, z: 0 }, face: Math.atan2(-p.dz * spot.side, p.dx * spot.side), goal: null, ...still(),
    };
    this.list.push(c);
    return c;
  }

  /** Munculkan kenalan di sebelahnya; keduanya sudah mengobrol saat terlihat. */
  private accompany(c: Mind, p: Placed): boolean {
    const s = c.spot.s + CHAT;
    if (s > this.net.length(c.spot.edge) - c.corner.cut || this.obstacle(c.x, c.z, p.dx, p.dz, CHAT + 0.4)) return false;
    const q = this.net.at(c.spot, s, c.lateral, { x: 0, z: 0, dx: 0, dz: 0 });
    const y = this.ready(q.x, q.z) ? this.ground(q.x, q.z, 0.3) : 0;
    if (y < 0.05) return false;
    const o = this.resident({ ...c.spot, s }, c.lateral, q, y);
    o.yaw = wrapAngle(c.yaw + Math.PI);
    this.converse(c, o);
    return true;
  }

  private converse(a: Mind, b: Mind): void {
    const timer = 14 + this.random() * 26;
    for (const [c, o] of [[a, b], [b, a]]) {
      c.partner = o;
      c.state = "chat";
      c.timer = timer;
      c.aloof = timer + 60;
    }
  }

  /** Selesai dengan yang tadi: kembali ke bangku, ke obrolan, atau berjalan lagi. */
  private resume(c: Mind, rest: number): void {
    c.phone = null;
    const o = c.partner;
    if (c.post) c.state = "post";
    else if (o?.state === "chat" && o.partner === c && this.list.includes(o)) {
      c.state = "chat";
      c.timer = o.timer;
      return;
    } else {
      c.state = "walk";
      c.partner = null;
    }
    c.timer = rest;
  }

  /**
   * Penumpang di titik ini, menghadap `face`. Ia tidak ikut berganti seperti
   * warga lain sampai `release` atau `dismiss` dipanggil.
   */
  welcome(x: number, z: number, face: number, look?: number): Citizen | null {
    const spot = this.looks > 0 ? this.net.beside(x, z) : null;
    if (!spot) return null;
    const y = this.ground(x, z, 0.3);
    const [near] = this.net.lateral(spot.edge);
    const guest: Mind = {
      id: this.nextId++, look: look ?? Math.floor(this.random() * this.looks), x, y, z, yaw: face, speed: 0, state: "guest", gesture: null, size: 1,
      spot, lateral: near, shift: 0, pace: 1.2, timer: 2, check: 0, floor: y, corner: this.net.corner(spot, near), away: { x: 0, z: 0 }, face, goal: null, ...still(),
    };
    this.list.push(guest);
    return guest;
  }

  /** Suruh penumpang berjalan ke titik ini. Mengembalikan sisa jaraknya. */
  escort(guest: Citizen, x: number, z: number): number {
    (guest as Mind).goal = { x, z };
    return Math.hypot(guest.x - x, guest.z - z);
  }

  /** Penumpang kembali menjadi warga biasa dan melanjutkan jalannya. */
  release(guest: Citizen): void {
    const c = guest as Mind;
    c.state = "walk";
    c.goal = null;
    c.timer = 20 + this.random() * 30;
  }

  dismiss(guest: Citizen): void {
    const i = this.list.indexOf(guest as Mind);
    if (i >= 0) this.list.splice(i, 1);
  }

  update(dt: number, focus: CrowdFocus): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i];
      if (c.state === "guest") continue;
      if (Math.hypot(c.x - focus.x, c.z - focus.z) > FORGET || !this.ready(c.x, c.z)) this.list.splice(i, 1);
    }
    this.keepPosts(focus);
    let residents = this.list.filter((c) => c.state !== "guest" && !c.post).length;
    for (let i = this.list.length - 1; residents > this.target && i >= 0; i--) {
      if (this.list[i].state === "guest" || this.list[i].post) continue;
      this.list.splice(i, 1);
      residents--;
    }
    this.spawnWait -= dt;
    if (this.looks > 0 && residents < this.target && this.spawnWait <= 0) this.spawnWait = this.spawn(focus) ? 0.12 : 0.04;
    for (const c of this.list) this.step(c, dt, focus);
  }

  /** Isi gerobak yang kosong; orangnya baru muncul di luar pandangan atau dari jauh. */
  private keepPosts(focus: CrowdFocus): void {
    const wanted = new Set(this.posts.map((p) => p.key));
    for (let i = this.list.length - 1; i >= 0; i--) {
      const { post, x, z } = this.list[i];
      if (post && !wanted.has(post.key) && Math.hypot(x - focus.x, z - focus.z) > POSTS.hidden) this.list.splice(i, 1);
    }
    if (this.looks === 0) return;
    for (const post of this.posts) {
      if (this.list.some((c) => c.post?.key === post.key)) continue;
      const dx = post.x - focus.x;
      const dz = post.z - focus.z;
      const away = Math.hypot(dx, dz);
      if (away > POSTS.forget || !this.ready(post.x, post.z)) continue;
      if (away < POSTS.hidden && dx * focus.viewX + dz * focus.viewZ > away * 0.35) continue;
      const looks = post.seat ? this.sitters : Array.from({ length: this.looks }, (_, i) => i);
      const spot = this.net.beside(post.x, post.z);
      if (!looks.length || !spot) continue;
      const y = this.ground(post.x, post.z, 0.3);
      const [near] = this.net.lateral(spot.edge);
      this.list.push({
        id: this.nextId++, look: this.freshFace(looks, post.x, post.z), x: post.x, y, z: post.z, yaw: post.yaw, speed: 0, state: "post", gesture: null, size: 0.96 + this.random() * 0.05,
        spot, lateral: near, shift: 0, pace: 1.1, timer: 0, check: this.random() * 0.3, floor: y, corner: this.net.corner(spot, near), away: { x: 0, z: 0 }, face: post.yaw, goal: null, ...still(), post, seated: post.seat,
      });
    }
  }

  private step(c: Mind, dt: number, focus: CrowdFocus): void {
    c.timer -= dt;
    c.aloof -= dt;
    this.watchCar(c, focus.car);
    let want = 0;
    let face = c.yaw;
    switch (c.state) {
      case "walk": {
        const target = this.follow(c, dt);
        face = Math.atan2(target.x - c.x, target.z - c.z);
        want = c.pace * this.courtesy(c, focus);
        if (c.timer <= 0) this.rest(c);
        break;
      }
      case "stand":
        face = c.face;
        if (c.timer <= 0) this.resume(c, 20 + this.random() * 40);
        else if (!c.phone && !c.gesture && this.random() < dt * 0.09) c.gesture = this.random() < 0.7 ? "look" : "shrug";
        break;
      case "talk":
        face = c.face;
        if (c.timer <= 0) this.resume(c, 25 + this.random() * 30);
        break;
      case "chat": {
        const o = c.partner;
        // Disela pemain bukan alasan pergi; ia menunggu temannya selesai bicara.
        if (!o || c.timer <= 0 || (o.state !== "chat" && o.state !== "talk") || !this.list.includes(o)) {
          c.partner = null;
          this.resume(c, 20 + this.random() * 40);
          break;
        }
        face = Math.atan2(o.x - c.x, o.z - c.z);
        if (Math.hypot(o.x - c.x, o.z - c.z) > CHAT + 0.25) want = 0.7;
        // Bergantian bicara tiap beberapa detik.
        else if (!c.gesture && Math.floor(c.timer / 4.5) % 2 === (c.id < o.id ? 0 : 1) && this.random() < dt * 0.4) c.gesture = this.random() < 0.7 ? "listen" : "shrug";
        break;
      }
      case "post": {
        // Kembali ke tempatnya bila tadi menghindar atau terdorong.
        const { x, z, yaw, seat } = c.post!;
        const off = Math.hypot(x - c.x, z - c.z);
        c.seated = seat && off < 0.3;
        if (off > (c.seated ? 0.3 : 0.4)) {
          face = Math.atan2(x - c.x, z - c.z);
          want = 1.2;
          break;
        }
        face = yaw;
        if (c.post!.idle) this.linger(c, dt);
        else if (!c.seated && !c.gesture && this.random() < dt * 0.12) c.gesture = this.random() < 0.6 ? "listen" : "look";
        break;
      }
      case "guest":
        if (c.goal && Math.hypot(c.goal.x - c.x, c.goal.z - c.z) > 0.25) {
          face = Math.atan2(c.goal.x - c.x, c.goal.z - c.z);
          want = 1.9;
          break;
        }
        face = c.face;
        // Melambai saat jemputannya mendekat.
        if (c.timer <= 0 && !c.gesture && Math.hypot(focus.x - c.x, focus.z - c.z) < 55) {
          c.gesture = "wave";
          c.timer = 5;
        }
        break;
      case "dodge":
        face = Math.atan2(c.away.x, c.away.z);
        want = 3.4;
        if (c.timer <= 0) {
          c.state = "stand";
          c.timer = 3.5;
          c.face = Math.atan2(focus.car.x - c.x, focus.car.z - c.z);
          c.gesture = "shrug";
        }
    }
    const turn = wrapAngle(face - c.yaw);
    const startled = c.state === "dodge";
    c.spin = swivel(c.spin, turn, dt, startled ? TURN.startled : TURN.calm, startled ? TURN.jump : TURN.push);
    c.yaw = wrapAngle(c.yaw + c.spin * dt);
    c.turn = turn - c.spin * dt;
    // Berbalik arah dilakukan di tempat, baru melangkah lagi.
    if (Math.abs(turn) > 1.2 && !startled) want = 0;
    c.speed += (want - c.speed) * (1 - Math.exp(-(c.state === "dodge" ? 12 : 5) * dt));
    if (c.speed < 0.02) c.speed = 0;
    let mx = Math.sin(c.yaw) * c.speed * dt;
    let mz = Math.cos(c.yaw) * c.speed * dt;
    if (c.state === "dodge" && this.obstacle(c.x, c.z, Math.sin(c.yaw), Math.cos(c.yaw), 0.5)) mx = mz = c.speed = 0;
    c.x += mx;
    c.z += mz;
    if (focus.player) this.giveWay(c, focus.player);
    this.keepOutOfCar(c, focus.car);
    c.check -= dt;
    if (c.check <= 0) {
      c.check = 0.16;
      c.floor = this.ground(c.x, c.z, c.y);
      if (c.state === "walk") this.lookAhead(c);
    }
    c.y += (c.floor - c.y) * (1 - Math.exp(-12 * dt));
    this.watch(c, dt, focus);
  }

  /** Ke mana warga ini memandang: lawan bicara, mobil yang mengagetkan, atau pejalan yang lewat. */
  private watch(c: Mind, dt: number, focus: CrowdFocus): void {
    const { player, car } = focus;
    c.bored -= dt;
    c.glance -= dt;
    const aim = (x: number, y: number, z: number) => {
      c.sight.x = x;
      c.sight.y = y;
      c.sight.z = z;
      c.gaze = c.sight;
    };
    if (c.state === "talk" && player) aim(player.x, c.floor + EYES.stand, player.z);
    else if (c.state === "guest") c.gaze = null;
    else if (c.state === "dodge" || (c.state === "stand" && c.gesture === "shrug")) aim(car.x, c.floor + 1, car.z);
    else if (c.glance > 0) return;
    else {
      c.gaze = null;
      if (c.phone === "scroll") aim(c.x + Math.sin(c.yaw) * 0.42, c.floor + (c.seated ? 0.85 : 1.15), c.z + Math.cos(c.yaw) * 0.42);
      else if (c.partner) aim(c.partner.x, c.partner.floor + (c.partner.seated ? EYES.sit : EYES.stand), c.partner.z);
      if (!player || c.bored > 0 || c.phone === "photo") return;
      const dx = player.x - c.x;
      const dz = player.z - c.z;
      const d = Math.hypot(dx, dz);
      // Hanya yang datang dari depan atau samping; orang tidak melihat ke belakang.
      if (d > GLANCE || dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw) < d * 0.1) return;
      aim(player.x, c.floor + EYES.stand, player.z);
      c.glance = 1.2 + this.random() * 1.8;
      c.bored = c.glance + 5 + this.random() * 8;
    }
  }

  /** Suara keras di titik ini: warga di sekitarnya menoleh. */
  notice(x: number, y: number, z: number, range: number): void {
    for (const c of this.list) {
      if (c.state === "guest" || c.state === "talk" || Math.hypot(c.x - x, c.z - z) > range) continue;
      c.sight = { x, y, z };
      c.gaze = c.sight;
      c.glance = 1.6 + this.random() * 1.2;
      // Yang membelakangi sumber suara menengok sekelilingnya.
      if (!c.gesture && (x - c.x) * Math.sin(c.yaw) + (z - c.z) * Math.cos(c.yaw) < 0) c.gesture = "look";
    }
  }

  /** Berhenti sejenak: memotret bangunan terkenal, membaca pesan, atau melihat jalan. */
  private rest(c: Mind): void {
    c.state = "stand";
    c.timer = 6 + this.random() * 12;
    const sight = this.sights.map((s) => ({ s, d: Math.hypot(s.x - c.x, s.z - c.z) })).filter(({ d }) => d > SIGHT.min && d < SIGHT.max).sort((a, b) => a.d - b.d)[0]?.s;
    if (sight && this.random() < 0.55) {
      c.phone = "photo";
      c.face = Math.atan2(sight.x - c.x, sight.z - c.z);
      return;
    }
    const p = this.net.at(c.spot, c.spot.s, c.lateral, this.p);
    // Menghadap jalan, membelakangi gedung.
    c.face = Math.atan2(-p.dz * c.spot.side, p.dx * c.spot.side) + (this.random() - 0.5);
    if (this.random() < 0.5) c.phone = "scroll";
    else c.gesture = "look";
  }

  /** Kegiatan orang di bangku dan halte: membaca pesan, menoleh ke teman sebangku, atau menunggu bus. */
  private linger(c: Mind, dt: number): void {
    c.busy -= dt;
    if (c.partner && !this.list.includes(c.partner)) c.partner = null;
    if (c.busy > 0) return;
    c.busy = 5 + this.random() * 12;
    c.partner = this.list.find((o) => o !== c && o.post?.idle && Math.hypot(o.x - c.x, o.z - c.z) < 1.5) ?? null;
    if (this.random() < 0.5) c.partner = null;
    c.phone = !c.partner && this.random() < 0.65 ? "scroll" : null;
    if (!c.partner && !c.phone && !c.seated) c.gesture = "look";
  }

  /** Titik sedikit di depan pada jalur trotoar. */
  private follow(c: Mind, dt: number): Placed {
    const total = this.net.length(c.spot.edge);
    const here = this.net.at(c.spot, c.spot.s, c.lateral + c.shift, this.p);
    const lag = Math.hypot(here.x - c.x, here.z - c.z);
    if (lag < 1.6) c.spot.s += Math.max(0.25, c.speed) * dt;
    if (c.spot.s >= total - c.corner.cut) {
      c.spot = { ...c.corner.next };
      const [near, far] = this.net.lateral(c.spot.edge);
      c.lateral = Math.min(far, Math.max(near, c.lateral));
      c.corner = this.net.corner(c.spot, c.lateral);
    }
    c.shift *= 1 - Math.min(1, dt * 0.35);
    return this.net.at(c.spot, c.spot.s + 0.9, c.lateral + c.shift, this.p);
  }

  private turnAround(c: Mind): void {
    c.spot = this.net.turnBack(c.spot, c.spot.s);
    c.corner = this.net.corner(c.spot, c.lateral);
    c.shift = 0;
  }

  private lookAhead(c: Mind): void {
    const dx = Math.sin(c.yaw);
    const dz = Math.cos(c.yaw);
    const what = this.obstacle(c.x, c.z, dx, dz, 1.3) ?? this.obstacle(c.x + dz * 0.22, c.z - dx * 0.22, dx, dz, 1) ?? this.obstacle(c.x - dz * 0.22, c.z + dx * 0.22, dx, dz, 1);
    if (!what) return;
    const [near, far] = this.net.lateral(c.spot.edge);
    // Tiang dihindari ke sisi yang lebih lapang; tembok berarti jalurnya buntu.
    if (what === "pole" && Math.abs(c.shift) < 0.1) c.shift = c.lateral + 0.7 <= far + 0.3 ? 0.7 : -0.7;
    else if (what === "wall" && c.lateral > near + 0.3) c.lateral = near;
    else if (what === "wall") this.turnAround(c);
  }

  /** Memberi jalan pada pemain dan warga lain. */
  private courtesy(c: Mind, focus: CrowdFocus): number {
    const dx = Math.sin(c.yaw);
    const dz = Math.cos(c.yaw);
    const ahead = (x: number, z: number) => {
      const ox = x - c.x;
      const oz = z - c.z;
      const d = Math.hypot(ox, oz);
      return d < 1.5 && ox * dx + oz * dz > d * 0.6 ? d : Infinity;
    };
    if (focus.player && ahead(focus.player.x, focus.player.z) < 1.1) return 0;
    for (const o of this.list) {
      if (o === c || ahead(o.x, o.z) === Infinity) continue;
      // Dua orang yang berpapasan kadang saling kenal.
      if (o.state === "walk" && c.aloof <= 0 && o.aloof <= 0 && Math.cos(o.yaw - c.yaw) < -0.5) {
        c.aloof = o.aloof = 25;
        if (this.random() < 0.35) {
          this.converse(c, o);
          return 0;
        }
      }
      if (Math.abs(c.shift) < 0.1) c.shift = c.id % 2 ? 0.45 : -0.45;
      return 0.75;
    }
    return 1;
  }

  /** Lompat menjauh bila mobil akan melintas terlalu dekat dalam satu detik. */
  private watchCar(c: Mind, car: CarThreat): void {
    if (c.state === "dodge" || c.state === "guest") return;
    const speed = Math.hypot(car.vx, car.vz);
    if (speed < 2.2) return;
    const ox = c.x - car.x;
    const oz = c.z - car.z;
    if (ox * ox + oz * oz > 900) return;
    const ux = car.vx / speed;
    const uz = car.vz / speed;
    const along = ox * ux + oz * uz;
    const across = ox * uz - oz * ux;
    if (along < -1 || along > Math.max(5, speed * 1.15) || Math.abs(across) > (car.half ?? HALF_CAR).x + 0.88) return;
    const s = across >= 0 ? 1 : -1;
    // Hindari melompat ke arah tembok.
    const flip = this.obstacle(c.x, c.z, uz * s, -ux * s, 2.2) === "wall" ? -1 : 1;
    c.away.x = uz * s * flip + ux * 0.15;
    c.away.z = -ux * s * flip + uz * 0.15;
    c.state = "dodge";
    c.seated = false;
    c.phone = null;
    c.partner = null;
    c.timer = DODGE_TIME;
    c.gesture = null;
  }

  /** Mundur selangkah bila pemain menabrak badannya. */
  private giveWay(c: Mind, player: { x: number; z: number }): void {
    const dx = c.x - player.x;
    const dz = c.z - player.z;
    const d = Math.hypot(dx, dz);
    if (d >= BODY || d < 0.01) return;
    // Bila di belakangnya ada pagar atau pot, ia menyingkir ke samping.
    for (const turn of [0, 0.8, -0.8, 1.5, -1.5]) {
      const [ux, uz] = [(dx * Math.cos(turn) - dz * Math.sin(turn)) / d, (dx * Math.sin(turn) + dz * Math.cos(turn)) / d];
      if (this.obstacle(c.x, c.z, ux, uz, 0.35)) continue;
      const lean = dx * ux + dz * uz;
      const step = Math.sqrt(lean * lean + BODY * BODY - d * d) - lean;
      c.x += ux * step;
      c.z += uz * step;
      return;
    }
  }

  /** Jaminan terakhir: warga tidak pernah berada di dalam badan mobil. */
  private keepOutOfCar(c: Mind, car: CarThreat): void {
    const dx = c.x - car.x;
    const dz = c.z - car.z;
    const half = car.half ?? HALF_CAR;
    if (dx * dx + dz * dz > (half.x + half.z + 0.6) ** 2) return;
    const cos = Math.cos(car.yaw);
    const sin = Math.sin(car.yaw);
    let lx = cos * dx - sin * dz;
    let lz = sin * dx + cos * dz;
    const ex = half.x + 0.33 - Math.abs(lx);
    const ez = half.z + 0.37 - Math.abs(lz);
    if (ex <= 0 || ez <= 0) return;
    if (ex < ez) lx += Math.sign(lx || 1) * ex;
    else lz += Math.sign(lz || 1) * ez;
    c.x = car.x + cos * lx + sin * lz;
    c.z = car.z - sin * lx + cos * lz;
  }

  /** Warga terdekat yang bisa disapa dari posisi dan arah hadap ini. */
  nearby(x: number, z: number, yaw: number): Citizen | null {
    let best: Citizen | null = null;
    let score = TALK_RANGE;
    for (const c of this.list) {
      if (c.state === "dodge" || c.state === "talk" || c.state === "guest") continue;
      const dx = c.x - x;
      const dz = c.z - z;
      const d = Math.hypot(dx, dz);
      const facing = d < 0.01 ? 1 : (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d;
      if (d - facing * 0.4 < score && facing > -0.2) {
        score = d - facing * 0.4;
        best = c;
      }
    }
    return best;
  }

  /** Yang pantas dipandang pemain: lawan bicaranya, atau warga yang bisa disapa. */
  companion(x: number, z: number, yaw: number): Citizen | null {
    return this.list.find((c) => c.state === "talk" && Math.hypot(c.x - x, c.z - z) < TALK_RANGE + 0.6) ?? this.nearby(x, z, yaw);
  }

  greet(citizen: Citizen, from: { x: number; z: number }, seconds: number): void {
    const c = citizen as Mind;
    c.state = "talk";
    c.phone = null;
    c.timer = seconds;
    // Yang duduk cukup menoleh.
    c.face = c.seated ? c.yaw : Math.atan2(from.x - c.x, from.z - c.z);
    if (!c.seated) c.gesture = this.random() < 0.65 ? "wave" : "listen";
  }
}
