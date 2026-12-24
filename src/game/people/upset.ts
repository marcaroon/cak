import { BODY, drop, HALF_CAR, UPSET, type CarThreat, type Citizen, type CitizenState, type CrowdFocus, type Mind } from "./citizen";
import type { Line } from "./dialog";
import { Ragdoll } from "./Ragdoll";
import type { Street } from "./street";
import { Outbursts, type Grievance } from "./temper";

const DODGE_TIME = 1.25;
/** Laju mendekat (m/detik) yang membuat orang terhuyung, dan yang menjatuhkannya. */
const CONTACT = { nudge: 0.8, knock: 3.2 };
/** Lama terpaku sebelum menghindar, menurut kesibukannya: paling cepat dan paling lambat. */
const FLINCH = { alert: [0.1, 0.28], chat: [0.22, 0.42], phone: [0.32, 0.58], seated: [0.4, 0.7] } as const;
const RISE_TIME = 2.2;
/** Penonton mendekat sampai jarak ini, dan paling banyak sebanyak ini. */
const CROWD = { range: 19, most: 5 };
export const WATCH_FROM = 4.6;
/** Badan yang boleh disimulasikan bersamaan. */
const FALLS = 5;

/** Kaget, tersenggol, jatuh, marah, dan menonton: semua yang terjadi bila kendaraan atau pemain mengganggu warga. */
export class Upset {
  private readonly outbursts: Outbursts;

  constructor(private readonly street: Street) {
    this.outbursts = new Outbursts(street.random);
  }

  /** Badan yang sedang jatuh ikut dalam langkah fisika; `cars` hanya dihitung bila ada yang sedang tergeletak. */
  beforeStep(dt: number, cars: () => CarThreat[]): void {
    let around: CarThreat[] | null = null;
    for (const { fall } of this.street.list) {
      if (!fall?.live) continue;
      around ??= cars();
      for (const car of around) fall.sweep({ ...car, half: car.half ?? HALF_CAR });
      fall.beforeStep(dt);
    }
  }

  afterStep(dt: number): void {
    for (const c of this.street.list) c.fall?.afterStep(dt);
  }

  /** Lompat menjauh bila mobil akan melintas terlalu dekat dalam satu detik. */
  watchCar(c: Mind, car: CarThreat): void {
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
    const flip = this.street.obstacle(c.x, c.z, uz * s, -ux * s, 2.2) === "wall" ? -1 : 1;
    c.away.x = uz * s * flip + ux * 0.15;
    c.away.z = -ux * s * flip + uz * 0.15;
    // Yang sibuk atau membelakangi mobil terlambat sadar, dan bisa benar-benar tertabrak.
    const [quick, slow] = FLINCH[c.seated ? "seated" : c.phone ? "phone" : c.state === "chat" || c.state === "talk" ? "chat" : "alert"];
    const behind = Math.sin(c.yaw) * ux + Math.cos(c.yaw) * uz > 0.3 ? 0.1 : 0;
    c.flinch = quick + (slow - quick) * this.street.random() + behind;
    c.scare = speed;
    if (c.state === "rant" && c.why !== "close") c.grudge = c.why;
    drop(c);
    c.state = "dodge";
    c.timer = DODGE_TIME + c.flinch;
  }

  /** Buat orang ini marah selama `seconds`. */
  provoke(c: Mind, why: Grievance, seconds: number): void {
    drop(c);
    c.state = "rant";
    c.why = why;
    c.grudge = null;
    c.timer = seconds;
    c.chase = why === "close" || why === "bump" ? 0 : 5;
    c.hush = 0.15 + this.street.random() * 0.4;
    c.fidget = why === "nudge" ? 0 : 0.5;
    if (why === "nudge") c.arms = "slam";
    c.astray ||= why !== "bump" && why !== "close";
  }

  /** Memaki, menunjuk, dan mengejar beberapa langkah. Mengembalikan arah hadap dan laju yang diinginkan. */
  rant(c: Mind, dt: number, focus: CrowdFocus): [number, number] {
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
      } else this.street.resume(c, 25 + this.street.random() * 30);
      return [face, 0];
    }
    c.hush -= dt;
    if (c.hush <= 0) {
      c.hush = 3 + this.street.random() * 1.6;
      this.street.events.push({ kind: "shout", who: c, line: this.outbursts.next(c.why) });
    }
    c.fidget -= dt;
    if (c.arms === "slam" && c.fidget <= -0.32) {
      if (c.fidget + dt > -0.32) this.street.events.push({ kind: "slam", who: c });
      if (c.fidget < -0.95) c.fidget = 0;
    }
    if (c.fidget <= 0 && !(c.arms === "slam" && c.fidget > -0.95 && c.fidget !== 0)) {
      const roll = this.street.random();
      c.fidget = 1.3 + this.street.random() * 1.1;
      c.arms = roll < 0.45 ? "point" : roll < 0.75 ? "fist" : null;
      if (!c.arms) c.gesture = "shrug";
    }
    c.chase -= dt;
    const near = own ? 1.5 : player ? 1.5 : 1.1;
    if (c.chase <= 0 || d < near || d > 26) return [face, 0];
    const way = player ? this.toward(c, at) : face;
    return this.street.obstacle(c.x, c.z, Math.sin(way), Math.cos(way), 0.8) ? [face, 0] : [way, 2.7];
  }

  /** Arah menuju satu titik dengan memutari kendaraan yang menghalangi. */
  toward(c: Mind, goal: { x: number; z: number }): number {
    for (const car of this.street.cars) {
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
    this.street.events.push({ kind: "hit", who: c, speed: closing, nx, nz });
    this.gather(c);
  }

  /** `clear` untuk yang sudah berada di tengah kendaraan: badannya hanya mengenal tanah dan tembok. */
  throw(c: Mind, vx: number, vy: number, vz: number, top: number, clear = false): void {
    drop(c);
    c.fall?.free();
    c.fall = new Ragdoll(this.street.rapier, this.street.world, c, { vx, vy, vz, top }, (this.street.random() - 0.5) * 4, clear);
    c.state = "fall";
    c.timer = 7;
    c.rise = 0;
    c.speed = c.spin = c.turn = 0;
    c.gaze = null;
    c.astray = true;
    c.carry = null;
    c.brolly = false;
    // Terlalu banyak badan sekaligus memberatkan fisika; yang paling lama jatuh dibekukan dulu.
    const live = this.street.list.filter((o) => o.fall?.live);
    if (live.length > FALLS) live[0].fall!.free();
  }

  /** Tergeletak, lalu bangun. */
  recover(c: Mind, dt: number, focus: CrowdFocus): void {
    const body = c.fall!;
    if (c.state === "fall") {
      const hip = body.part("pelvis");
      c.x = hip.x;
      c.z = hip.z;
      c.y = c.floor = this.street.ground(c.x, c.z, Math.min(c.y, hip.y));
      if (body.live) {
        if (body.rest < 0.35 && c.timer > 0) return;
        body.free();
        c.timer = 0.4 + this.street.random() * 1.1;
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
      const spot = this.street.net.beside(c.x, c.z);
      if (spot) {
        c.spot = spot;
        c.corner = this.street.net.corner(spot, c.lateral);
      }
    }
    this.provoke(c, c.why, 8 + this.street.random() * 5);
  }

  /** Orang di sekitar kejadian mendekat, menonton, dan merekam. */
  gather(victim: Mind): void {
    const seen = this.street.list
      .filter((c) => c !== victim && (c.state === "walk" || c.state === "stand" || c.state === "chat"))
      .map((c) => ({ c, d: Math.hypot(c.x - victim.x, c.z - victim.z) }))
      .filter(({ d }) => d < CROWD.range)
      .sort((a, b) => a.d - b.d)
      .slice(0, CROWD.most);
    seen.forEach(({ c }, i) => {
      drop(c);
      c.state = "watch";
      c.timer = 9 + this.street.random() * 6;
      // Titik yang ditonton ikut bergerak bersama korbannya.
      c.target = victim.target = { x: victim.x, y: victim.floor + 0.7, z: victim.z };
      if (i === 0) this.street.events.push({ kind: "shout", who: c, line: this.outbursts.next("witness") });
    });
  }

  /** Tersenggol pelan: terhuyung, lalu menggebrak kap atau mengomel. */
  nudge(c: Mind, nx: number, nz: number, why: Grievance): void {
    if (UPSET.has(c.state)) return;
    drop(c);
    c.state = "stagger";
    c.why = why;
    c.timer = 0.55;
    c.away.x = nx;
    c.away.z = nz;
    c.target.x = c.x - nx;
    c.target.z = c.z - nz;
    c.target.y = c.floor + 1.2;
    this.street.events.push({ kind: "bump", who: c });
  }

  /** Lapak di titik ini diterjang: pemiliknya, atau orang terdekat, marah dan mengejar. */
  wreck(x: number, z: number, range: number): Citizen | null {
    let owner: Mind | null = null;
    let least = range;
    for (const c of this.street.list) {
      if (UPSET.has(c.state) || c.state === "guest" || c.fall) continue;
      const d = Math.hypot(c.x - x, c.z - z) + (c.post ? 0 : 1.5);
      if (d >= least) continue;
      least = d;
      owner = c;
    }
    if (owner?.state === "dodge") owner.grudge = "stall";
    else if (owner) this.provoke(owner, "stall", 9 + this.street.random() * 5);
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
  giveWay(c: Mind, player: { x: number; z: number }, pace: number): void {
    const dx = c.x - player.x;
    const dz = c.z - player.z;
    const d = Math.hypot(dx, dz);
    if (d >= BODY || d < 0.01) return;
    if (pace > 3 && c.state !== "guest" && c.state !== "talk" && !c.seated) this.nudge(c, dx / d, dz / d, "bump");
    // Bila di belakangnya ada pagar atau pot, ia menyingkir ke samping.
    for (const turn of [0, 0.8, -0.8, 1.5, -1.5]) {
      const [ux, uz] = [(dx * Math.cos(turn) - dz * Math.sin(turn)) / d, (dx * Math.sin(turn) + dz * Math.cos(turn)) / d];
      if (this.street.obstacle(c.x, c.z, ux, uz, 0.35)) continue;
      const lean = dx * ux + dz * uz;
      const step = Math.sqrt(lean * lean + BODY * BODY - d * d) - lean;
      c.x += ux * step;
      c.z += uz * step;
      return;
    }
  }

  /** Warga tidak pernah berada di dalam badan mobil: didorong keluar, terhuyung, atau terlempar. */
  meetCar(c: Mind, car: CarThreat): void {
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
