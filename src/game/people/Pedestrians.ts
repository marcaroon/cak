import type RAPIER from "@dimforge/rapier3d-compat";
import { BLOCK_RAY_GROUPS, FEET_RAY_GROUPS } from "../core/collisionGroups";
import type { RoadGraph } from "../geo/roadGraph";
import type { Line } from "./dialog";
import { Ragdoll } from "./Ragdoll";
import { SidewalkNet, type Placed, type SidewalkSpot } from "./SidewalkNet";
import { swivel } from "./swivel";
import { Outbursts, type Grievance } from "./temper";
import { wrapAngle } from "./Walker";

/**
 * `stagger` tersenggol, `fall` terlempar dan tergeletak, `rise` bangun, `rant`
 * marah, `watch` menonton kejadian, `return` kembali ke kendaraannya.
 */
export type CitizenState = "walk" | "stand" | "talk" | "chat" | "dodge" | "guest" | "post" | "stagger" | "fall" | "rise" | "rant" | "watch" | "return";
/** Gerak tangan orang yang marah; `slam` menggebrak kap. */
export type ArmUse = "point" | "fist" | "slam";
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
  /** Nomor acak motornya bila ia masih memakai helm; menentukan warnanya. */
  helmet: number | null;
  /** Badan yang sedang atau baru saja terlempar; null bila berdiri. */
  fall: Ragdoll | null;
  /** Kemajuan bangun dari jatuh, 0 sampai 1. */
  rise: number;
  /** Pincang, 1 sesaat setelah bangun lalu berkurang. */
  limp: number;
  arms: ArmUse | null;
  /** Yang ditunjuk atau dimarahi. */
  target: { x: number; y: number; z: number };
}

/** Urusan orang yang turun dari kendaraannya: marah dulu, lalu kembali ke titik ini. */
export interface Errand {
  x: number;
  z: number;
  done: boolean;
  /** Kendaraannya sudah pergi; tidak ada yang bisa dinaiki lagi. */
  lost: boolean;
  /** Bagian kendaraan yang diperiksa lebih dulu. */
  look: { x: number; z: number };
}

/** Kejadian yang perlu didengar atau dilihat pemain. */
export type PeopleEvent =
  | { kind: "hit"; who: Citizen; speed: number; nx: number; nz: number }
  | { kind: "shout"; who: Citizen; line: Line }
  | { kind: "slam"; who: Citizen }
  | { kind: "bump"; who: Citizen };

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
  /** Sisa waktu terpaku sebelum kakinya bergerak menghindar. */
  flinch: number;
  /** Laju mobil yang mengagetkannya, m/detik. */
  scare: number;
  why: Grievance;
  /** Perkara yang belum selesai saat ia terpaksa menghindar; dilanjutkan sesudahnya. */
  grudge: Grievance | null;
  /** Sisa waktu mengejar, lalu jeda sampai umpatan dan gerak tangan berikutnya. */
  chase: number;
  hush: number;
  fidget: number;
  errand: Errand | null;
  /** Sisa waktu memeriksa kendaraannya sendiri sebelum memarahi orang. */
  inspect: number;
  /** Benar selama ia berada di luar jalur trotoarnya. */
  astray: boolean;
}

export interface CarThreat {
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  /** Setengah lebar dan panjang badan kendaraan. */
  half?: { x: number; z: number };
  /** Moncong tegak seperti bus dan angkot: badan terdorong rata, tidak terangkat ke kap. */
  flat?: boolean;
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
  /** Kendaraan warga yang sedang terlempar. */
  loose?: readonly CarThreat[];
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
/** Laju mendekat (m/detik) yang membuat orang terhuyung, dan yang menjatuhkannya. */
const CONTACT = { nudge: 0.8, knock: 3.2 };
/** Lama terpaku sebelum menghindar, menurut kesibukannya: paling cepat dan paling lambat. */
const FLINCH = { alert: [0.1, 0.28], chat: [0.22, 0.42], phone: [0.32, 0.58], seated: [0.4, 0.7] } as const;
const RISE_TIME = 2.2;
/** Penonton mendekat sampai jarak ini, dan paling banyak sebanyak ini. */
const CROWD = { range: 19, near: 4.6, most: 5 };
/** Badan yang boleh disimulasikan bersamaan. */
const FALLS = 5;
/** Yang sedang tidak bisa diganggu urusan lain. */
const UPSET: ReadonlySet<CitizenState> = new Set(["stagger", "fall", "rise", "rant", "return"]);
/** Laju putar badan (rad/detik) dan percepatannya. */
const TURN = { calm: 3.4, startled: 9, push: 24, jump: 90 };

const still = () => ({
  spin: 0, turn: 0, gaze: null, glance: 0, bored: 0, sight: { x: 0, y: 0, z: 0 }, seated: false, phone: null, post: null,
  partner: null, busy: 0, aloof: 0,
  helmet: null, fall: null, rise: 0, limp: 0, arms: null, target: { x: 0, y: 0, z: 0 }, flinch: 0, scare: 0, why: "close" as Grievance, grudge: null, chase: 0, hush: 0, fidget: 0, errand: null, inspect: 0, astray: false,
});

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
  /** Kejadian sejak terakhir dibaca; pembacanya mengosongkan. */
  readonly events: PeopleEvent[] = [];
  readonly net: SidewalkNet;
  private readonly outbursts: Outbursts;
  /** Posisi pemain di langkah sebelumnya, untuk mengetahui ia berlari. */
  private lastPlayer: { x: number; z: number } | null = null;
  /** Mobil pemain dan kendaraan yang terlempar pada frame ini. */
  private cars: CarThreat[] = [];
  private nextId = 0;
  private spawnWait = 0;
  private readonly ray: RAPIER.Ray;
  private readonly p: Placed = { x: 0, z: 0, dx: 0, dz: 0 };

  constructor(private readonly rapier: typeof RAPIER, private readonly world: RAPIER.World, graph: RoadGraph, private readonly ready: (x: number, z: number) => boolean, private readonly random: () => number = Math.random) {
    this.net = new SidewalkNet(graph);
    this.ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this.outbursts = new Outbursts(random);
  }

  clear(): void {
    while (this.list.length) this.remove(this.list.length - 1);
    this.events.length = 0;
  }

  private remove(i: number): void {
    this.list[i].fall?.free();
    this.list.splice(i, 1);
  }

  /** Badan yang sedang jatuh ikut dalam langkah fisika. */
  /** `cars` hanya dihitung bila ada yang sedang tergeletak. */
  beforeStep(dt: number, cars: () => CarThreat[]): void {
    let around: CarThreat[] | null = null;
    for (const { fall } of this.list) {
      if (!fall?.live) continue;
      around ??= cars();
      for (const car of around) fall.sweep({ ...car, half: car.half ?? HALF_CAR });
      fall.beforeStep(dt);
    }
  }

  afterStep(dt: number): void {
    for (const c of this.list) c.fall?.afterStep(dt);
  }

  /** Orang yang berada di luar trotoar karena suatu kejadian; pengendara harus berhenti untuk mereka. */
  strays(): { x: number; z: number }[] {
    return this.list.filter((c) => c.astray);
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
    if (i >= 0) this.remove(i);
  }

  update(dt: number, focus: CrowdFocus): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i];
      if (c.state === "guest") continue;
      if (Math.hypot(c.x - focus.x, c.z - focus.z) > FORGET || !this.ready(c.x, c.z)) this.remove(i);
    }
    this.keepPosts(focus);
    let residents = this.list.filter((c) => c.state !== "guest" && !c.post).length;
    for (let i = this.list.length - 1; residents > this.target && i >= 0; i--) {
      if (this.list[i].state === "guest" || this.list[i].post || UPSET.has(this.list[i].state)) continue;
      this.remove(i);
      residents--;
    }
    this.spawnWait -= dt;
    if (this.looks > 0 && residents < this.target && this.spawnWait <= 0) this.spawnWait = this.spawn(focus) ? 0.12 : 0.04;
    const { player } = focus;
    const pace = player && this.lastPlayer && dt > 0 ? Math.hypot(player.x - this.lastPlayer.x, player.z - this.lastPlayer.z) / dt : 0;
    this.lastPlayer = player && { x: player.x, z: player.z };
    this.cars = [focus.car, ...(focus.loose ?? [])];
    for (const c of this.list) this.step(c, dt, focus, pace);
  }

  /** Isi gerobak yang kosong; orangnya baru muncul di luar pandangan atau dari jauh. */
  private keepPosts(focus: CrowdFocus): void {
    const wanted = new Set(this.posts.map((p) => p.key));
    for (let i = this.list.length - 1; i >= 0; i--) {
      const { post, x, z } = this.list[i];
      if (post && !wanted.has(post.key) && Math.hypot(x - focus.x, z - focus.z) > POSTS.hidden) this.remove(i);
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

  private step(c: Mind, dt: number, focus: CrowdFocus, playerPace: number): void {
    c.timer -= dt;
    c.aloof -= dt;
    c.limp = Math.max(0, c.limp - dt / 45);
    if (c.fall) {
      this.recover(c, dt, focus);
      return;
    }
    this.watchCar(c, focus.car);
    for (const car of focus.loose ?? []) this.watchCar(c, car);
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
        c.flinch -= dt;
        if (c.flinch > 0) break;
        face = Math.atan2(c.away.x, c.away.z);
        want = 3.4;
        if (c.timer > 0) break;
        if (c.grudge) this.provoke(c, c.grudge, 8 + this.random() * 4);
        else if (c.scare > 5 && this.random() < 0.6) this.provoke(c, "close", 4 + this.random() * 3);
        else {
          c.state = "stand";
          c.timer = 3.5;
          c.face = Math.atan2(focus.car.x - c.x, focus.car.z - c.z);
          c.gesture = "shrug";
        }
        break;
      case "stagger":
        // Terhuyung mundur sambil tetap menghadap yang menyenggol.
        c.x += c.away.x * Math.max(0, c.timer) * 2.6 * dt;
        c.z += c.away.z * Math.max(0, c.timer) * 2.6 * dt;
        face = Math.atan2(-c.away.x, -c.away.z);
        if (c.timer <= 0) this.provoke(c, c.why, c.why === "bump" ? 2.6 : 5 + this.random() * 3);
        break;
      case "rant":
        [face, want] = this.rant(c, dt, focus);
        break;
      case "watch": {
        const off = Math.hypot(c.target.x - c.x, c.target.z - c.z);
        face = this.toward(c, c.target);
        if (off > CROWD.near + (c.id % 4) * 0.8 && !this.obstacle(c.x, c.z, Math.sin(face), Math.cos(face), 0.9)) want = 1.5;
        else if (!c.phone && c.id % 5 < 3) c.phone = "photo";
        if (c.timer <= 0) this.resume(c, 20 + this.random() * 30);
        break;
      }
      case "return": {
        const { errand } = c;
        const off = errand ? Math.hypot(errand.x - c.x, errand.z - c.z) : 0;
        if (!errand || errand.lost || off < 0.55 || c.timer <= 0) {
          if (errand) errand.done = true;
          c.errand = null;
          this.resume(c, 20 + this.random() * 30);
          break;
        }
        face = this.toward(c, errand);
        want = 1.7;
      }
    }
    if (c.limp > 0.3) want = Math.min(want, 2.4) * (1 - c.limp * 0.35);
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
    if (focus.player) this.giveWay(c, focus.player, playerPace);
    this.meetCar(c, focus.car);
    for (const car of focus.loose ?? []) this.meetCar(c, car);
    if (c.fall) return;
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
    if (c.state === "rant" || c.state === "watch" || c.state === "stagger") aim(c.target.x, c.target.y, c.target.z);
    else if (c.state === "talk" && player) aim(player.x, c.floor + EYES.stand, player.z);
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
      if (c.state === "guest" || c.state === "talk" || UPSET.has(c.state) || Math.hypot(c.x - x, c.z - z) > range) continue;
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
    if (lag < 0.7) c.astray = false;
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
    if (c.state === "dodge" || c.state === "guest" || c.state === "stagger") return;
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
    // Yang sibuk atau membelakangi mobil terlambat sadar, dan bisa benar-benar tertabrak.
    const [quick, slow] = FLINCH[c.seated ? "seated" : c.phone ? "phone" : c.state === "chat" || c.state === "talk" ? "chat" : "alert"];
    const behind = Math.sin(c.yaw) * ux + Math.cos(c.yaw) * uz > 0.3 ? 0.1 : 0;
    c.flinch = quick + (slow - quick) * this.random() + behind;
    c.scare = speed;
    if (c.state === "rant" && c.why !== "close") c.grudge = c.why;
    this.drop(c);
    c.state = "dodge";
    c.timer = DODGE_TIME + c.flinch;
  }

  /** Hentikan kegiatannya: ponsel disimpan, obrolan putus, berdiri dari bangku. */
  private drop(c: Mind): void {
    c.seated = false;
    c.phone = null;
    c.partner = null;
    c.gesture = null;
    c.arms = null;
  }

  // ------------------------------------------------------------ marah dan jatuh
  /** Buat orang ini marah selama `seconds`. */
  private provoke(c: Mind, why: Grievance, seconds: number): void {
    this.drop(c);
    c.state = "rant";
    c.why = why;
    c.grudge = null;
    c.timer = seconds;
    c.chase = why === "close" || why === "bump" ? 0 : 5;
    c.hush = 0.15 + this.random() * 0.4;
    c.fidget = why === "nudge" ? 0 : 0.5;
    if (why === "nudge") c.arms = "slam";
    c.astray ||= why !== "bump" && why !== "close";
  }

  /** Memaki, menunjuk, dan mengejar beberapa langkah. Mengembalikan arah hadap dan laju yang diinginkan. */
  private rant(c: Mind, dt: number, focus: CrowdFocus): [number, number] {
    const { car, player } = focus;
    // Pemain yang sudah turun dimarahi langsung.
    c.inspect -= dt;
    const own = c.inspect > 0 && c.errand ? c.errand.look : null;
    const at = own ?? player ?? car;
    c.target.x = at.x;
    c.target.z = at.z;
    c.target.y = c.floor + (own ? 0.6 : player ? 1.5 : 1.05);
    const dx = at.x - c.x;
    const dz = at.z - c.z;
    const d = Math.hypot(dx, dz) - (player ? 0 : (car.half ?? HALF_CAR).x);
    const face = Math.atan2(dx, dz);
    if (c.timer <= 0 || d > 45) {
      c.arms = null;
      if (c.errand && !c.errand.lost) {
        c.state = "return";
        c.timer = 14;
      } else this.resume(c, 25 + this.random() * 30);
      return [face, 0];
    }
    c.hush -= dt;
    if (c.hush <= 0) {
      c.hush = 3 + this.random() * 1.6;
      this.events.push({ kind: "shout", who: c, line: this.outbursts.next(c.why) });
    }
    c.fidget -= dt;
    if (c.arms === "slam" && c.fidget <= -0.32) {
      if (c.fidget + dt > -0.32) this.events.push({ kind: "slam", who: c });
      if (c.fidget < -0.95) c.fidget = 0;
    }
    if (c.fidget <= 0 && !(c.arms === "slam" && c.fidget > -0.95 && c.fidget !== 0)) {
      const roll = this.random();
      c.fidget = 1.3 + this.random() * 1.1;
      c.arms = roll < 0.45 ? "point" : roll < 0.75 ? "fist" : null;
      if (!c.arms) c.gesture = "shrug";
    }
    c.chase -= dt;
    const near = own ? 1.5 : player ? 1.5 : 1.1;
    if (c.chase <= 0 || d < near || d > 26) return [face, 0];
    const way = player ? this.toward(c, at) : face;
    return this.obstacle(c.x, c.z, Math.sin(way), Math.cos(way), 0.8) ? [face, 0] : [way, 2.7];
  }

  /** Arah menuju satu titik dengan memutari kendaraan yang menghalangi. */
  private toward(c: Mind, goal: { x: number; z: number }): number {
    for (const car of this.cars) {
      const half = car.half ?? HALF_CAR;
      const [sin, cos] = [Math.sin(car.yaw), Math.cos(car.yaw)];
      const local = (x: number, z: number): [number, number] => [cos * (x - car.x) - sin * (z - car.z), sin * (x - car.x) + cos * (z - car.z)];
      const from = local(c.x, c.z);
      const to = local(goal.x, goal.z);
      const [hx, hz] = [half.x + 0.3, half.z + 0.3];
      if (!crosses(from, to, hx, hz)) continue;
      let best: [number, number] | null = null;
      let least = Infinity;
      for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const corner: [number, number] = [sx * (hx + 0.3), sz * (hz + 0.3)];
        const near = Math.hypot(corner[0] - from[0], corner[1] - from[1]);
        // Sudut yang sudah dicapai, atau yang berada di balik mobil, dilewati.
        if (near < 0.25 || crosses(from, corner, hx, hz)) continue;
        const total = near + Math.hypot(corner[0] - to[0], corner[1] - to[1]);
        if (total < least) [least, best] = [total, corner];
      }
      if (best) return Math.atan2(cos * (best[0] - from[0]) + sin * (best[1] - from[1]), -sin * (best[0] - from[0]) + cos * (best[1] - from[1]));
    }
    return Math.atan2(goal.x - c.x, goal.z - c.z);
  }

  /** Lempar orang ini. `nx`, `nz` arah menjauh dari yang menabrak. */
  private knock(c: Mind, car: CarThreat, nx: number, nz: number, closing: number): void {
    const speed = Math.hypot(car.vx, car.vz);
    this.throw(c, Math.min(1, 10 / Math.max(1, speed)) * car.vx + nx * 0.9, Math.min(2.4, 0.6 + closing * 0.13), Math.min(1, 10 / Math.max(1, speed)) * car.vz + nz * 0.9, car.flat ? 0.95 : 0.5);
    c.why = "hit";
    this.events.push({ kind: "hit", who: c, speed: closing, nx, nz });
    this.gather(c);
  }

  /** `clear` untuk yang sudah berada di tengah kendaraan: badannya hanya mengenal tanah dan tembok. */
  private throw(c: Mind, vx: number, vy: number, vz: number, top: number, clear = false): void {
    this.drop(c);
    c.fall?.free();
    c.fall = new Ragdoll(this.rapier, this.world, c, { vx, vy, vz, top }, (this.random() - 0.5) * 4, clear);
    c.state = "fall";
    c.timer = 7;
    c.rise = 0;
    c.speed = c.spin = c.turn = 0;
    c.gaze = null;
    c.astray = true;
    // Terlalu banyak badan sekaligus memberatkan fisika; yang paling lama jatuh dibekukan dulu.
    const live = this.list.filter((o) => o.fall?.live);
    if (live.length > FALLS) live[0].fall!.free();
  }

  /** Tergeletak, lalu bangun. */
  private recover(c: Mind, dt: number, focus: CrowdFocus): void {
    const body = c.fall!;
    if (c.state === "fall") {
      const hip = body.part("pelvis");
      c.x = hip.x;
      c.z = hip.z;
      c.y = c.floor = this.ground(c.x, c.z, Math.min(c.y, hip.y));
      if (body.live) {
        if (body.rest < 0.35 && c.timer > 0) return;
        body.free();
        c.timer = 0.4 + this.random() * 1.1;
      } else if (c.timer <= 0) {
        c.state = "rise";
        c.yaw = body.risingYaw();
      }
      return;
    }
    c.rise += dt / RISE_TIME;
    this.meetCar(c, focus.car);
    if (c.rise < 1 || (c.state as CitizenState) !== "rise") return;
    c.fall = null;
    c.rise = 0;
    c.limp = 1;
    if (!c.post) {
      const spot = this.net.beside(c.x, c.z);
      if (spot) {
        c.spot = spot;
        c.corner = this.net.corner(spot, c.lateral);
      }
    }
    this.provoke(c, c.why, 8 + this.random() * 5);
  }

  /** Orang di sekitar kejadian mendekat, menonton, dan merekam. */
  private gather(victim: Mind): void {
    const seen = this.list
      .filter((c) => c !== victim && (c.state === "walk" || c.state === "stand" || c.state === "chat"))
      .map((c) => ({ c, d: Math.hypot(c.x - victim.x, c.z - victim.z) }))
      .filter(({ d }) => d < CROWD.range)
      .sort((a, b) => a.d - b.d)
      .slice(0, CROWD.most);
    seen.forEach(({ c }, i) => {
      this.drop(c);
      c.state = "watch";
      c.timer = 9 + this.random() * 6;
      // Titik yang ditonton ikut bergerak bersama korbannya.
      c.target = victim.target = { x: victim.x, y: victim.floor + 0.7, z: victim.z };
      if (i === 0) this.events.push({ kind: "shout", who: c, line: this.outbursts.next("witness") });
    });
  }

  /** Tersenggol pelan: terhuyung, lalu menggebrak kap atau mengomel. */
  private nudge(c: Mind, nx: number, nz: number, why: Grievance): void {
    if (UPSET.has(c.state)) return;
    this.drop(c);
    c.state = "stagger";
    c.why = why;
    c.timer = 0.55;
    c.away.x = nx;
    c.away.z = nz;
    c.target.x = c.x - nx;
    c.target.z = c.z - nz;
    c.target.y = c.floor + 1.2;
    this.events.push({ kind: "bump", who: c });
  }

  /**
   * Pengemudi yang turun dari kendaraannya, atau pengendara yang terlempar dari
   * motor bila `shove` diisi. Ia marah, lalu kembali ke `errand`.
   */
  alight(x: number, z: number, yaw: number, look: number, why: Grievance, errand: Errand, shove?: { vx: number; vy: number; vz: number; y: number }): Citizen | null {
    const c = this.looks > look ? this.welcome(x, z, yaw, look) as Mind | null : null;
    if (!c) return null;
    c.errand = errand;
    c.astray = true;
    if (shove) {
      c.y += shove.y;
      this.throw(c, shove.vx, shove.vy, shove.vz, 1.1, true);
      c.why = why;
      this.gather(c);
    } else {
      this.provoke(c, why, 12 + this.random() * 4);
      c.inspect = 2.6;
      c.hush = 1.2;
    }
    return c;
  }

  /** Lapak di titik ini diterjang: pemiliknya, atau orang terdekat, marah dan mengejar. */
  wreck(x: number, z: number, range: number): Citizen | null {
    let owner: Mind | null = null;
    let least = range;
    for (const c of this.list) {
      if (UPSET.has(c.state) || c.state === "guest" || c.fall) continue;
      const d = Math.hypot(c.x - x, c.z - z) + (c.post ? 0 : 1.5);
      if (d >= least) continue;
      least = d;
      owner = c;
    }
    if (owner?.state === "dodge") owner.grudge = "stall";
    else if (owner) this.provoke(owner, "stall", 9 + this.random() * 5);
    return owner;
  }

  /** Pemain minta maaf: marahnya reda. Mengembalikan jawabannya. */
  calm(citizen: Citizen, seconds: number): Line {
    const c = citizen as Mind;
    c.arms = null;
    c.gesture = "listen";
    c.chase = 0;
    c.hush = seconds + 9;
    c.fidget = seconds + 9;
    c.timer = seconds;
    return this.outbursts.next("sorry");
  }

  /** Mundur selangkah bila pemain menabrak badannya; ditabrak sambil berlari membuatnya terhuyung. */
  private giveWay(c: Mind, player: { x: number; z: number }, pace: number): void {
    const dx = c.x - player.x;
    const dz = c.z - player.z;
    const d = Math.hypot(dx, dz);
    if (d >= BODY || d < 0.01) return;
    if (pace > 3 && c.state !== "guest" && c.state !== "talk" && !c.seated) this.nudge(c, dx / d, dz / d, "bump");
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

  /** Warga tidak pernah berada di dalam badan mobil: didorong keluar, terhuyung, atau terlempar. */
  private meetCar(c: Mind, car: CarThreat): void {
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
    const aside = ex < ez;
    if (aside) lx += Math.sign(lx || 1) * ex;
    else lz += Math.sign(lz || 1) * ez;
    c.x = car.x + cos * lx + sin * lz;
    c.z = car.z - sin * lx + cos * lz;
    if (c.state === "guest") return;
    const nx = aside ? cos * Math.sign(lx || 1) : sin * Math.sign(lz || 1);
    const nz = aside ? -sin * Math.sign(lx || 1) : cos * Math.sign(lz || 1);
    const closing = car.vx * nx + car.vz * nz;
    if (closing > CONTACT.knock) this.knock(c, car, nx, nz, closing);
    else if (closing > CONTACT.nudge) this.nudge(c, nx, nz, "nudge");
  }

  /** Warga ini bisa disapa sekarang. Yang marah masih bisa dimintai maaf. */
  open({ state }: Citizen): boolean {
    return state !== "dodge" && state !== "talk" && state !== "guest" && (!UPSET.has(state) || state === "rant");
  }

  /** Warga terdekat yang bisa disapa dari posisi dan arah hadap ini. */
  nearby(x: number, z: number, yaw: number): Citizen | null {
    let best: Citizen | null = null;
    let score = TALK_RANGE;
    for (const c of this.list) {
      if (!this.open(c)) continue;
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

/** Benar bila garis dari `a` ke `b` memotong bagian dalam kotak berpusat di nol. */
function crosses(a: readonly [number, number], b: readonly [number, number], hx: number, hz: number): boolean {
  let [enter, leave] = [0, 1];
  for (const [from, to, half] of [[a[0], b[0], hx - 0.02], [a[1], b[1], hz - 0.02]]) {
    const d = to - from;
    if (Math.abs(d) < 1e-6) {
      if (Math.abs(from) >= half) return false;
      continue;
    }
    const [s, t] = [(-half - from) / d, (half - from) / d];
    enter = Math.max(enter, Math.min(s, t));
    leave = Math.min(leave, Math.max(s, t));
  }
  return enter < leave;
}
