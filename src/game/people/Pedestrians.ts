import type RAPIER from "@dimforge/rapier3d-compat";
import type { RoadGraph } from "../geo/roadGraph";
import { CHAT, EYES, still, TALK_RANGE, UPSET, type CarThreat, type Citizen, type CrowdFocus, type Errand, type Mind, type PeopleEvent, type Post } from "./citizen";
import type { Line } from "./dialog";
import { SidewalkNet, type Placed, type SidewalkSpot } from "./SidewalkNet";
import { Street } from "./street";
import { Strolling } from "./strolling";
import { swivel } from "./swivel";
import type { Grievance } from "./temper";
import { Upset, WATCH_FROM } from "./upset";
import { wrapAngle } from "./Walker";

export { TALK_RANGE } from "./citizen";
export type { ArmUse, CarThreat, Citizen, CitizenState, CrowdFocus, Errand, PeopleEvent, PhoneUse, Post } from "./citizen";

const SPAWN = { min: 22, max: 74 };
const FORGET = 92;
const HIDDEN_FROM = 44;
/** Pejalan kaki yang lewat sedekat ini dilirik sebentar. */
const GLANCE = 5.5;
/** Penjual muncul dan hilang pada jarak ini, meter. */
const POSTS = { hidden: 34, forget: 80 };
/** Laju putar badan (rad/detik) dan percepatannya. */
const TURN = { calm: 3.4, startled: 9, push: 24, jump: 90 };

export class Pedestrians {
  /** Jumlah warga yang diinginkan di sekitar pemain. */
  target = 10;
  /** Banyaknya model warga yang sudah dimuat. */
  looks = 0;
  /** Model yang punya gerak duduk. */
  readonly sitters: number[] = [];
  /** Penjual dan pembeli yang seharusnya ada di sekitar pemain. */
  posts: readonly Post[] = [];
  readonly net: SidewalkNet;
  private readonly street: Street;
  private readonly upset: Upset;
  private readonly strolling: Strolling;
  /** Posisi pemain di langkah sebelumnya, untuk mengetahui ia berlari. */
  private lastPlayer: { x: number; z: number } | null = null;
  private nextId = 0;
  private spawnWait = 0;
  private readonly p: Placed = { x: 0, z: 0, dx: 0, dz: 0 };

  constructor(rapier: typeof RAPIER, world: RAPIER.World, graph: RoadGraph, private readonly ready: (x: number, z: number) => boolean, private readonly random: () => number = Math.random) {
    this.net = new SidewalkNet(graph);
    this.street = new Street(rapier, world, this.net, ready, random);
    this.upset = new Upset(this.street);
    this.strolling = new Strolling(this.street);
  }

  get list(): Mind[] {
    return this.street.list;
  }

  /** Kejadian sejak terakhir dibaca; pembacanya mengosongkan. */
  get events(): PeopleEvent[] {
    return this.street.events;
  }

  /** Bangunan yang pantas dipotret. */
  set sights(sights: readonly { x: number; z: number }[]) {
    this.strolling.sights = sights;
  }

  clear(): void {
    while (this.list.length) this.remove(this.list.length - 1);
    this.events.length = 0;
  }

  private remove(i: number): void {
    this.list[i].fall?.free();
    this.street.list.splice(i, 1);
  }

  /** Badan yang sedang jatuh ikut dalam langkah fisika; `cars` hanya dihitung bila ada yang sedang tergeletak. */
  beforeStep(dt: number, cars: () => CarThreat[]): void {
    this.upset.beforeStep(dt, cars);
  }

  afterStep(dt: number): void {
    this.upset.afterStep(dt);
  }

  /** Orang yang berada di luar trotoar karena suatu kejadian; pengendara harus berhenti untuk mereka. */
  strays(): { x: number; z: number }[] {
    return this.list.filter((c) => c.astray);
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
    for (const [ux, uz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (this.street.obstacle(p.x, p.z, ux, uz, 0.4)) return false;
    const y = this.street.ground(p.x, p.z, 0.3);
    if (y < 0.05) return false;
    const c = this.resident(spot, lateral, p, y);
    if (this.random() >= 0.3) return true;
    if (this.random() < 0.55 || !this.accompany(c, p)) this.strolling.rest(c);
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
    this.street.list.push(c);
    return c;
  }

  /** Munculkan kenalan di sebelahnya; keduanya sudah mengobrol saat terlihat. */
  private accompany(c: Mind, p: Placed): boolean {
    const s = c.spot.s + CHAT;
    if (s > this.net.length(c.spot.edge) - c.corner.cut || this.street.obstacle(c.x, c.z, p.dx, p.dz, CHAT + 0.4)) return false;
    const q = this.net.at(c.spot, s, c.lateral, { x: 0, z: 0, dx: 0, dz: 0 });
    const y = this.ready(q.x, q.z) ? this.street.ground(q.x, q.z, 0.3) : 0;
    if (y < 0.05) return false;
    const o = this.resident({ ...c.spot, s }, c.lateral, q, y);
    o.yaw = wrapAngle(c.yaw + Math.PI);
    this.strolling.converse(c, o);
    return true;
  }

  /**
   * Penumpang di titik ini, menghadap `face`. Ia tidak ikut berganti seperti
   * warga lain sampai `release` atau `dismiss` dipanggil.
   */
  welcome(x: number, z: number, face: number, look?: number): Citizen | null {
    const spot = this.looks > 0 ? this.net.beside(x, z) : null;
    if (!spot) return null;
    const y = this.street.ground(x, z, 0.3);
    const [near] = this.net.lateral(spot.edge);
    const guest: Mind = {
      id: this.nextId++, look: look ?? Math.floor(this.random() * this.looks), x, y, z, yaw: face, speed: 0, state: "guest", gesture: null, size: 1,
      spot, lateral: near, shift: 0, pace: 1.2, timer: 2, check: 0, floor: y, corner: this.net.corner(spot, near), away: { x: 0, z: 0 }, face, goal: null, ...still(),
    };
    this.street.list.push(guest);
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
    this.street.cars = [focus.car, ...(focus.loose ?? [])];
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
      const y = this.street.ground(post.x, post.z, 0.3);
      const [near] = this.net.lateral(spot.edge);
      this.street.list.push({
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
      this.upset.recover(c, dt, focus);
      return;
    }
    this.upset.watchCar(c, focus.car);
    for (const car of focus.loose ?? []) this.upset.watchCar(c, car);
    let want = 0;
    let face = c.yaw;
    switch (c.state) {
      case "walk": {
        const target = this.strolling.follow(c, dt);
        face = Math.atan2(target.x - c.x, target.z - c.z);
        want = c.pace * this.strolling.courtesy(c, focus);
        if (c.timer <= 0) this.strolling.rest(c);
        break;
      }
      case "stand":
        face = c.face;
        if (c.timer <= 0) this.street.resume(c, 20 + this.random() * 40);
        else if (!c.phone && !c.gesture && this.random() < dt * 0.09) c.gesture = this.random() < 0.7 ? "look" : "shrug";
        break;
      case "talk":
        face = c.face;
        if (c.timer <= 0) this.street.resume(c, 25 + this.random() * 30);
        break;
      case "chat": {
        const o = c.partner;
        // Disela pemain bukan alasan pergi; ia menunggu temannya selesai bicara.
        if (!o || c.timer <= 0 || (o.state !== "chat" && o.state !== "talk") || !this.list.includes(o)) {
          c.partner = null;
          this.street.resume(c, 20 + this.random() * 40);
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
        if (c.post!.idle) this.strolling.linger(c, dt);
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
        if (c.grudge) this.upset.provoke(c, c.grudge, 8 + this.random() * 4);
        else if (c.scare > 5 && this.random() < 0.6) this.upset.provoke(c, "close", 4 + this.random() * 3);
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
        if (c.timer <= 0) this.upset.provoke(c, c.why, c.why === "bump" ? 2.6 : 5 + this.random() * 3);
        break;
      case "rant":
        [face, want] = this.upset.rant(c, dt, focus);
        break;
      case "watch": {
        const off = Math.hypot(c.target.x - c.x, c.target.z - c.z);
        face = this.upset.toward(c, c.target);
        if (off > WATCH_FROM + (c.id % 4) * 0.8 && !this.street.obstacle(c.x, c.z, Math.sin(face), Math.cos(face), 0.9)) want = 1.5;
        else if (!c.phone && c.id % 5 < 3) c.phone = "photo";
        if (c.timer <= 0) this.street.resume(c, 20 + this.random() * 30);
        break;
      }
      case "return": {
        const { errand } = c;
        const off = errand ? Math.hypot(errand.x - c.x, errand.z - c.z) : 0;
        if (!errand || errand.lost || off < 0.55 || c.timer <= 0) {
          if (errand) errand.done = true;
          c.errand = null;
          this.street.resume(c, 20 + this.random() * 30);
          break;
        }
        face = this.upset.toward(c, errand);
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
    if (c.state === "dodge" && this.street.obstacle(c.x, c.z, Math.sin(c.yaw), Math.cos(c.yaw), 0.5)) mx = mz = c.speed = 0;
    c.x += mx;
    c.z += mz;
    if (focus.player) this.upset.giveWay(c, focus.player, playerPace);
    this.upset.meetCar(c, focus.car);
    for (const car of focus.loose ?? []) this.upset.meetCar(c, car);
    if (c.fall) return;
    c.check -= dt;
    if (c.check <= 0) {
      c.check = 0.16;
      c.floor = this.street.ground(c.x, c.z, c.y);
      if (c.state === "walk") this.strolling.lookAhead(c);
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
      this.upset.throw(c, shove.vx, shove.vy, shove.vz, 1.1, true);
      c.why = why;
      this.upset.gather(c);
    } else {
      this.upset.provoke(c, why, 12 + this.random() * 4);
      c.inspect = 2.6;
      c.hush = 1.2;
    }
    return c;
  }

  /** Lapak di titik ini diterjang: pemiliknya, atau orang terdekat, marah dan mengejar. */
  wreck(x: number, z: number, range: number): Citizen | null {
    return this.upset.wreck(x, z, range);
  }

  /** Pemain minta maaf: marahnya reda. Mengembalikan jawabannya. */
  calm(citizen: Citizen, seconds: number): Line {
    return this.upset.calm(citizen, seconds);
  }

  /** Warga terdekat yang bisa disapa dari posisi dan arah hadap ini. */
  nearby(x: number, z: number, yaw: number): Citizen | null {
    let best: Citizen | null = null;
    let score = TALK_RANGE;
    for (const c of this.list) {
      // Yang marah masih bisa dimintai maaf.
      if (c.state === "dodge" || c.state === "talk" || c.state === "guest" || (UPSET.has(c.state) && c.state !== "rant")) continue;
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
