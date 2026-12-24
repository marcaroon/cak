import type { Bands } from "./bands";
import { CAST, staff, walkers } from "./cast";
import { CHAT, still, type CrowdFocus, type Mind, type Post, type Stall } from "./citizen";
import { journey } from "./journey";
import { owns, plan, WET, type Destination, type Errands, type Moment } from "./routine";
import type { Placed, SidewalkSpot } from "./SidewalkNet";
import type { Stalls } from "./stalls";
import type { Street } from "./street";
import type { Strolling } from "./strolling";
import { wrapAngle } from "./Walker";

const SPAWN = { min: 22, max: 74 };
const HIDDEN_FROM = 44;
/** Penjual muncul dan hilang pada jarak ini, meter. */
const POSTS = { hidden: 34, forget: 80 };

/** Benar bila titik ini terlihat pemain dan cukup dekat untuk memperlihatkan orang yang muncul atau hilang tiba-tiba. */
export function visible(focus: CrowdFocus, x: number, z: number, from = HIDDEN_FROM): boolean {
  const dx = x - focus.x;
  const dz = z - focus.z;
  const away = Math.hypot(dx, dz);
  return away < from && dx * focus.viewX + dz * focus.viewZ > away * 0.35;
}

/** Mendatangkan warga: pejalan kaki dengan urusannya, rombongan, dan orang di tempat tetapnya. */
export class Arrivals {
  /** Banyaknya model warga yang sudah dimuat. */
  looks = 0;
  /** Model yang punya gerak duduk. */
  readonly sitters: number[] = [];
  /** Waktu dan cuaca; null berarti semua orang hanya berjalan-jalan. */
  moment: Moment | null = null;
  places: readonly Destination[] = [];
  crossings: ReadonlyMap<number, readonly number[]> = new Map();
  private nextId = 0;
  private readonly p: Placed = { x: 0, z: 0, dx: 0, dz: 0 };
  private readonly kerb: Placed = { x: 0, z: 0, dx: 0, dz: 0 };

  constructor(private readonly street: Street, private readonly strolling: Strolling, private readonly bands: Bands, private readonly stalls: Stalls) {}

  /** `room` banyaknya orang yang masih boleh datang; rombongan tidak melebihinya. */
  spawn(focus: CrowdFocus, room: number): boolean {
    const { net, random, list } = this.street;
    const spot = net.pick(focus.x, focus.z, SPAWN.min, SPAWN.max, random);
    if (!spot) return false;
    const [near, far] = net.lateral(spot.edge);
    const lateral = near + (far - near) * random();
    const p = net.at(spot, spot.s, lateral, this.p);
    if (!this.street.ready(p.x, p.z) || visible(focus, p.x, p.z)) return false;
    if (list.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 3)) return false;
    if (!this.free(p.x, p.z) || this.indoors(spot, p)) return false;
    const y = this.street.ground(p.x, p.z, 0.3);
    if (y < 0.05) return false;
    const errands = this.moment && plan(this.moment, p.x, p.z, this.places, random);
    // Yang baru keluar dari suatu tempat berjalan menjauhinya.
    if (errands?.origin && (p.x - errands.origin.x) * p.dx + (p.z - errands.origin.z) * p.dz < 0) {
      Object.assign(spot, net.turnBack(spot, spot.s));
      net.at(spot, spot.s, lateral, p);
    }
    const c = this.resident(spot, lateral, p, y, errands);
    if (errands?.goal) this.send(c, errands.goal);
    const company = errands ? errands.company : random() < 0.3 ? 2 + Math.floor(random() * 2) : 1;
    if (company > 1 && room > 1) this.gather(c, Math.min(company, room));
    if (c.band || c.way.length || c.errands?.idle === 0) return true;
    if (random() >= 0.3) return true;
    if (random() < 0.55 || room < 2 || !this.accompany(c, p)) this.strolling.rest(c);
    return true;
  }

  /** Benar bila muka gedung maju sampai titik ini berada di baliknya, dilihat dari tepi aspal. */
  private indoors(spot: SidewalkSpot, p: Placed): boolean {
    const kerb = this.street.net.at(spot, spot.s, 0.1, this.kerb);
    return this.street.walled(kerb.x, kerb.z, p.x, p.z);
  }

  private free(x: number, z: number): boolean {
    return ![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ux, uz]) => this.street.obstacle(x, z, ux, uz, 0.4));
  }

  /** Carikan jalan ke tujuan; tanpa jalan yang masuk akal ia sekadar berjalan-jalan. */
  send(c: Mind, goal: { x: number; z: number }): boolean {
    const way = journey(this.street.net, this.crossings, c.spot, goal.x, goal.z);
    if (!way) return false;
    if (way.start.dir !== c.spot.dir) c.yaw = wrapAngle(c.yaw + Math.PI);
    c.spot = { ...way.start };
    c.corner = this.street.net.corner(c.spot, c.lateral);
    c.way = way.points;
    c.arrived = false;
    return true;
  }

  /** Wajah yang paling jarang terlihat, terutama di sekitar titik ini, supaya orang kembar tidak bersebelahan. */
  private freshFace(looks: readonly number[], x: number, z: number): number {
    const seen = looks.map((look) => {
      let n = this.street.random();
      for (const c of this.street.list) if (c.look === look) n += Math.hypot(c.x - x, c.z - z) < 12 ? 20 : 1;
      return { look, n };
    });
    return seen.reduce((a, b) => (b.n < a.n ? b : a)).look;
  }

  private resident(spot: SidewalkSpot, lateral: number, p: Placed, y: number, errands: Errands | null): Mind {
    const { net, random } = this.street;
    const look = this.freshFace(walkers(this.looks, errands?.purpose ?? null), p.x, p.z);
    const c: Mind = {
      id: this.nextId++, look, x: p.x, y, z: p.z, yaw: Math.atan2(p.dx, p.dz), speed: 0, state: "walk", gesture: null, size: 0.96 + random() * 0.07,
      spot, lateral, shift: 0, pace: errands?.pace ?? 1.05 + random() * 0.5, timer: 12 + random() * 40, check: random() * 0.3, floor: y,
      corner: net.corner(spot, lateral), away: { x: 0, z: 0 }, face: Math.atan2(-p.dz * spot.side, p.dx * spot.side), goal: null, ...still(),
    };
    c.errands = errands;
    c.outfit = errands?.outfit ?? null;
    c.carry = errands?.carry ?? null;
    // Pelajar SD dan SMP lebih kecil daripada orang dewasa.
    if (c.outfit === "school") c.size = 0.86 + random() * 0.08;
    if (errands && errands.idle !== 1) c.timer = errands.idle > 0 ? c.timer / errands.idle : Infinity;
    // Penyapu berjalan di tepi aspal, tempat daunnya berkumpul.
    if (errands?.purpose === "sweep") c.lateral = 0.55;
    c.brolly = !!this.moment && this.moment.rain > WET && owns(c.id);
    this.street.list.push(c);
    return c;
  }

  /** Teman-teman seperjalanan muncul di sekitarnya. */
  private gather(lead: Mind, size: number): void {
    const { net } = this.street;
    const members = [lead];
    for (let i = 1; i < size; i++) {
      const { lateral, back } = this.bands.slot(lead, i);
      const spot = { ...lead.spot, s: lead.spot.s - back };
      if (spot.s < 0.5) break;
      const p = net.at(spot, spot.s, lead.lateral + lateral, { x: 0, z: 0, dx: 0, dz: 0 });
      const y = this.street.ready(p.x, p.z) ? this.street.ground(p.x, p.z, 0.3) : 0;
      if (y < 0.05 || !this.free(p.x, p.z) || this.indoors(spot, p)) continue;
      const c = this.resident(spot, lead.lateral + lateral, p, y, lead.errands);
      c.way = lead.way.map((w) => ({ ...w }));
      c.timer = Infinity;
      // Yang seragam cukup satu yang membawa tas belanja.
      if (lead.errands?.purpose !== "school" && lead.errands?.purpose !== "pupil" && this.street.random() < 0.6) c.carry = null;
      members.push(c);
    }
    if (members.length > 1) this.bands.form(members);
  }

  /** Munculkan kenalan di sebelahnya; keduanya sudah mengobrol saat terlihat. */
  private accompany(c: Mind, p: Placed): boolean {
    const { net } = this.street;
    const s = c.spot.s + CHAT;
    if (s > net.length(c.spot.edge) - c.corner.cut || this.street.obstacle(c.x, c.z, p.dx, p.dz, CHAT + 0.4)) return false;
    const q = net.at(c.spot, s, c.lateral, { x: 0, z: 0, dx: 0, dz: 0 });
    const y = this.street.ready(q.x, q.z) ? this.street.ground(q.x, q.z, 0.3) : 0;
    if (y < 0.05 || this.indoors({ ...c.spot, s }, q)) return false;
    const o = this.resident({ ...c.spot, s }, c.lateral, q, y, null);
    o.yaw = wrapAngle(c.yaw + Math.PI);
    this.strolling.converse(c, o);
    return true;
  }

  /** Orang yang datang karena permintaan permainan, misalnya penumpang; tidak ikut berganti seperti warga lain. */
  guest(x: number, z: number, face: number, look?: number): Mind | null {
    const { net, random } = this.street;
    const spot = this.looks > 0 ? net.beside(x, z) : null;
    if (!spot) return null;
    const y = this.street.ground(x, z, 0.3);
    const [near] = net.lateral(spot.edge);
    const anyone = walkers(this.looks, null);
    const guest: Mind = {
      id: this.nextId++, look: look ?? anyone[Math.floor(random() * anyone.length)], x, y, z, yaw: face, speed: 0, state: "guest", gesture: null, size: 1,
      spot, lateral: near, shift: 0, pace: 1.2, timer: 2, check: 0, floor: y, corner: net.corner(spot, near), away: { x: 0, z: 0 }, face, goal: null, ...still(),
    };
    this.street.list.push(guest);
    return guest;
  }

  /** Isi tempat yang kosong; orangnya baru muncul di luar pandangan atau dari jauh. Yang tempatnya sudah tidak ada dihilangkan lewat `remove`. */
  keepPosts(posts: readonly Post[], focus: CrowdFocus, remove: (i: number) => void): void {
    const { list, net, random } = this.street;
    const wanted = new Set(posts.map((p) => p.key));
    for (let i = list.length - 1; i >= 0; i--) {
      const { post, x, z } = list[i];
      if (post && !wanted.has(post.key) && Math.hypot(x - focus.x, z - focus.z) > POSTS.hidden) remove(i);
    }
    if (this.looks === 0) return;
    for (const post of posts) {
      if (list.some((c) => c.post?.key === post.key)) continue;
      if (Math.hypot(post.x - focus.x, post.z - focus.z) > POSTS.forget || !this.street.ready(post.x, post.z) || visible(focus, post.x, post.z, POSTS.hidden)) continue;
      const looks = this.cast(post);
      const spot = net.beside(post.x, post.z);
      if (!looks.length || !spot) continue;
      const y = this.street.ground(post.x, post.z, 0.3);
      const [near] = net.lateral(spot.edge);
      const c: Mind = {
        id: this.nextId++, look: this.freshFace(looks, post.x, post.z), x: post.x, y, z: post.z, yaw: post.yaw, speed: 0, state: "post", gesture: null, size: 0.96 + random() * 0.05,
        spot, lateral: near, shift: 0, pace: 1.1, timer: 0, check: random() * 0.3, floor: y, corner: net.corner(spot, near), away: { x: 0, z: 0 }, face: post.yaw, goal: null, ...still(), post, seated: post.seat,
      };
      // Mulai pada saat yang berbeda-beda, supaya tidak semuanya bergerak bersamaan.
      c.busy = random() * 6;
      const { role } = post;
      if (role === "guard" || role === "parking" || role === "ojek") c.outfit = role;
      list.push(c);
      if (role === "seller") this.customers(this.stalls.open(c));
    }
  }

  /** Sebagian gerobak sudah ada pembelinya saat pemain datang. */
  private customers(stall: Stall): void {
    const { random, net } = this.street;
    if (!this.moment || this.moment.rain > WET || random() < 0.35) return;
    for (let i = 0; i < 1 + Math.floor(random() * 2); i++) {
      const at = this.stalls.spot(stall, i);
      const spot = net.beside(at.x, at.z);
      const y = this.street.ready(at.x, at.z) ? this.street.ground(at.x, at.z, 0.3) : 0;
      if (!spot || y < 0.05) return;
      const [near, far] = net.lateral(spot.edge);
      const c = this.resident(spot, (near + far) / 2, { x: at.x, z: at.z, dx: Math.sin(at.yaw), dz: Math.cos(at.yaw) }, y, null);
      if (this.stalls.join(c, stall)) continue;
      this.street.list.pop();
      return;
    }
  }

  private cast(post: Post): readonly number[] {
    if (post.seat) return this.sitters.filter((look) => !CAST[look]?.guard);
    const { role } = post;
    if (role === "guard" || role === "parking" || role === "ojek") return staff(this.looks, role);
    return staff(this.looks, "seller");
  }
}
