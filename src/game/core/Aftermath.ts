import { useGame } from "@/stores/gameStore";
import type { Citizen, Errand } from "../people/Pedestrians";
import { riderLook } from "../people/models";
import { saveBodywork } from "../progress/bodywork";
import { FLEET } from "../traffic/fleet";
import type { Actor, Crash } from "../traffic/Traffic";
import { headingOf } from "../vehicle/ChaseCamera";
import { bruise, shatters, touchPoint, type BodySize, type Dent } from "../vehicle/Damage";
import { RAISED_Y } from "../world/layers";
import { LOOSE, LOOSE_KINDS } from "../world/looseKinds";
import type { Knock } from "../world/LooseProps";
import type { GameSession } from "./GameSession";

/** Laju benturan yang melempar pengendara motor, dan yang membuat sopir turun. */
const THROWN = 3.4;
const ANGERED = 3.6;
const CREWS = 4;
/** Umpatan hanya terbaca bila orangnya sedekat ini. */
const EARSHOT = 22;

/** Benturan untuk percikan dan pecahan. Arah `n` menuju badan pemain. */
export interface Blow {
  x: number;
  y: number;
  z: number;
  /** Tinggi jalan di bawahnya. */
  floor: number;
  nx: number;
  nz: number;
  strength: number;
  /** Kecepatan mobil pemain, yang ikut membawa serpihannya. */
  vx: number;
  vz: number;
  /** Kendaraan warga yang ditabrak; null untuk tembok, tiang, dan kendaraan sendiri. */
  actor: Actor | null;
  /** Lampu yang baru pecah pada benturan ini, dari kedua kendaraan. */
  glass: ("front" | "rear")[];
  /** Warna isi yang berhamburan bila yang ditabrak benda jalan; tanpa percikan. */
  litter?: readonly string[];
}

const PLASTIC = ["#cc2c28", "#245cb4", "#248c54", "#e8e4d8"];
const LITTER: Partial<Record<number, readonly string[]>> = {
  [LOOSE.pot]: ["#a8583a", "#8a4630", "#4a3424", "#6f8a44"],
  [LOOSE.planter]: ["#b8b2a4", "#4a3424", "#6f8a44", "#d8567a"],
  [LOOSE.bins]: ["#d8d4c8", "#8a7a5c", "#3f6f9a", "#c8b070"],
  [LOOSE.cart]: ["#e8dcc0", "#d8a848", "#b03a2c", "#7a9a48", "#f0ece0"],
  [LOOSE.rack]: ["#d84a3c", "#e2b646", "#4676ac", "#ece8dc"],
  [LOOSE.crate]: PLASTIC,
};

/** Lampu yang pecah oleh penyok ini. */
function lampsOf(size: BodySize, dent: Dent): ("front" | "rear")[] {
  const at = (front: 1 | -1) => shatters(size, dent, front, 1) || shatters(size, dent, front, -1);
  return [...(at(1) ? (["front"] as const) : []), ...(at(-1) ? (["rear"] as const) : [])];
}

interface Crew {
  actor: Actor;
  citizen: Citizen;
  errand: Errand;
  rider: Actor["rider"];
}

/** Akibat benturan: siapa yang jatuh, marah, atau turun dari kendaraannya, dan bekas yang tertinggal. */
export class Aftermath {
  /** Benturan sejak frame terakhir; penampil membaca lalu mengosongkannya. */
  readonly blows: Blow[] = [];
  private readonly crews: Crew[] = [];
  private readonly angry: { crash: Crash; wait: number }[] = [];
  private quiet = 0;
  private spoken = -1;
  private spare = 0;

  constructor(private readonly session: GameSession) {}

  reset(): void {
    this.blows.length = this.angry.length = 0;
    this.spare = 0.5;
  }

  /** Sesudah dunia fisika maju. */
  step(dt: number): void {
    const { traffic } = this.session;
    const crashes = traffic?.crashes.splice(0) ?? [];
    this.spare = Math.max(0, this.spare - dt);
    this.strike();
    for (const knock of this.session.loose?.knocks.splice(0) ?? []) this.scatter(knock);
    for (const crash of crashes) {
      const { actor, speed } = crash;
      if (actor.rider && speed > THROWN) this.unseat(actor, crash.vx, crash.vz, speed);
      else if (actor.id > 0 && !actor.rider && speed > ANGERED) this.angry.push({ crash, wait: 40 });
    }
    // Motor yang rebah menjatuhkan pengendaranya walau senggolannya pelan.
    for (const m of traffic?.movers ?? []) {
      const { current: c } = m;
      if (m.state === "loose" && m.rider && 1 - 2 * (c.qx * c.qx + c.qz * c.qz) < 0.76) this.unseat(m, (c.x - m.previous.x) / dt, (c.z - m.previous.z) / dt, 2);
    }
    for (let i = this.angry.length - 1; i >= 0; i--) {
      const a = this.angry[i];
      a.wait -= dt;
      const { actor } = a.crash;
      const waiting = a.wait > 0 && actor.state === "loose" && traffic!.movers.some((m) => m === actor);
      if (waiting && actor.rest < 0.7) continue;
      this.angry.splice(i, 1);
      if (waiting) this.emerge(actor);
    }
  }

  /** Bekas di bodi mobil pemain, percikan, dan guncangan kamera. */
  private strike(): void {
    const { car, garage, world, camera, player } = this.session;
    if (car.impact < 0.3 || this.spare > 0) return;
    const { blow, impact } = car;
    const n = Math.hypot(blow.x, blow.z) || 1;
    const [nx, nz] = [blow.x / n, blow.z / n];
    const c = car.current;
    const { size } = car.spec;
    const at = touchPoint(world, car.body) ?? { x: c.x - nx * size.w * 0.6, y: c.y + 0.1, z: c.z - nz * size.w * 0.6 };
    const actor = this.struck(at);
    // Gesekan pelan ke tembok tidak berbekas; motor yang ringan tetap terasa walau mobilnya hampir tidak tertahan.
    if (!actor && impact < 0.75) return;
    if (player.driving) camera.jolt(impact);
    const theirs = actor ? Math.min(11, (impact * car.spec.mass) / FLEET[actor.kind].mass) : 0;
    const mine = Math.max(impact, theirs * 0.42);
    const glass: Blow["glass"] = [];
    if (actor) {
      const { size: s } = FLEET[actor.kind];
      const [asin, acos] = [Math.sin(actor.yaw), Math.cos(actor.yaw)];
      const [ax, az] = [at.x - actor.current.x, at.z - actor.current.z];
      const fresh = bruise(s, actor.dent, acos * ax - asin * az, at.y - actor.current.y, asin * ax + acos * az, asin * nz - acos * nx, -asin * nx - acos * nz, theirs);
      if (fresh && fresh !== actor.dent) glass.push(...lampsOf(s, fresh));
      actor.dent = fresh;
    }
    const v = car.body.linvel();
    this.blows.push({ ...at, floor: c.y - car.ride, nx, nz, strength: impact, vx: v.x, vz: v.z, actor, glass });
    // Tanpa penampil, misalnya di tes, daftar ini tidak boleh tumbuh terus.
    if (this.blows.length > 12) this.blows.shift();
    const yaw = headingOf(c);
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    const [dx, dz] = [at.x - c.x, at.z - c.z];
    const ride = garage.active;
    const whole = ([[1, 1], [1, -1], [-1, 1], [-1, -1]] as const).filter(([front, side]) => !ride.damage.broken(front, side));
    const dent = ride.damage.add(cos * dx - sin * dz, at.y - c.y + car.ride, sin * dx + cos * dz, cos * nx - sin * nz, sin * nx + cos * nz, mine);
    if (!dent) return;
    for (const [front, side] of whole) if (ride.damage.broken(front, side)) glass.push(front === 1 ? "front" : "rear");
    this.spare = 0.1;
    if (ride.seed === null) saveBodywork(car.spec.kind, ride.damage.toJSON());
  }

  /** Benda jalan roboh: bunyi, isi yang berhamburan, laju yang berkurang, dan pemilik yang marah. */
  private scatter(k: Knock): void {
    const { car, camera, audio, player, viewer, people } = this.session;
    const kind = LOOSE_KINDS[k.kind];
    const near = Math.max(0, 1 - Math.hypot(k.x - viewer.x, k.z - viewer.z) / 45);
    audio.clatter(kind.sound, near * Math.min(1, 0.25 + k.speed / 16) * Math.min(1, 0.5 + kind.mass / 60));
    if (k.by === 0) {
      const v = car.body.linvel();
      const keep = car.spec.mass / (car.spec.mass + kind.mass);
      car.body.setLinvel({ x: v.x * keep, y: v.y, z: v.z * keep }, true);
      if (player.driving) camera.jolt(Math.min(3.2, k.speed * (1 - keep) * 2.4 + 0.25));
    }
    const litter = LITTER[k.kind];
    if (litter && k.speed > 1.5) {
      const n = Math.hypot(k.vx, k.vz) || 1;
      this.blows.push({ x: k.x, y: Math.min(k.y, 1.1), z: k.z, floor: RAISED_Y, nx: -k.vx / n, nz: -k.vz / n, strength: Math.min(9, k.speed), vx: k.vx, vz: k.vz, actor: null, glass: [], litter });
      if (this.blows.length > 12) this.blows.shift();
    }
    this.session.closeStall(k.kind, k.x, k.z);
    if (k.kind === LOOSE.cart || k.kind === LOOSE.becak || k.kind === LOOSE.rack) people.wreck(k.x, k.z, k.kind === LOOSE.cart ? 4 : 7);
  }

  /** Kendaraan warga yang disentuh di titik ini. */
  private struck(at: { x: number; z: number }): Actor | null {
    const { traffic } = this.session;
    for (const list of [traffic?.movers ?? [], traffic?.parked ?? []]) {
      for (const a of list) {
        if (a.state !== "loose") continue;
        const { size } = FLEET[a.kind];
        const [dx, dz] = [at.x - a.current.x, at.z - a.current.z];
        const across = Math.cos(a.yaw) * dx - Math.sin(a.yaw) * dz;
        const along = Math.sin(a.yaw) * dx + Math.cos(a.yaw) * dz - size.z;
        if (Math.abs(across) < size.w / 2 + 0.3 && Math.abs(along) < size.l / 2 + 0.3) return a;
      }
    }
    return null;
  }

  /** Lempar pengendara dari motornya. */
  private unseat(actor: Actor, vx: number, vz: number, speed: number): void {
    const { rider, current: c } = actor;
    const heft = 0.8 * Math.min(1, 9 / Math.max(1, Math.hypot(vx, vz)));
    // Terlempar serong ke samping motornya, bukan lurus di depan mobil yang menabrak.
    const side = (actor.seed < 0.5 ? 1 : -1) * (1.2 + speed * 0.12);
    const [sx, sz] = [Math.cos(actor.yaw) * side, -Math.sin(actor.yaw) * side];
    this.dispatch(actor, c.x, c.z, "rider", rider, { vx: vx * heft + sx, vy: Math.min(2.6, 1 + speed * 0.1), vz: vz * heft + sz, y: 0.45 });
  }

  /** Sopir turun lewat pintu kanan untuk memeriksa mobilnya. */
  private emerge(actor: Actor): void {
    const { viewer } = this.session;
    const { current: c } = actor;
    if (Math.hypot(c.x - viewer.x, c.z - viewer.z) > 34 || 1 - 2 * (c.qx * c.qx + c.qz * c.qz) < 0.7) return;
    const at = this.door(actor);
    this.dispatch(actor, at.x, at.z, "driver", 0);
  }

  private door(actor: Actor): { x: number; z: number } {
    const { size, bike } = FLEET[actor.kind];
    const { yaw, current: c } = actor;
    // Motor dinaiki dari kiri, mobil dari kanan.
    const side = (size.w / 2 + 0.62) * (bike ? 1 : -1);
    const along = bike ? 0 : size.z + size.l * 0.08;
    return { x: c.x + Math.cos(yaw) * side + Math.sin(yaw) * along, z: c.z - Math.sin(yaw) * side + Math.cos(yaw) * along };
  }

  private dispatch(actor: Actor, x: number, z: number, why: "driver" | "rider", rider: Actor["rider"], shove?: { vx: number; vy: number; vz: number; y: number }): void {
    // Saat terlalu banyak orang di jalan, pengendaranya tetap di motor; kalau tidak, ia hilang.
    if (this.crews.length >= CREWS || this.crews.some((c) => c.actor === actor)) return;
    actor.rider = 0;
    const { size } = FLEET[actor.kind];
    const { current: c, yaw } = actor;
    const nose = size.l * 0.35;
    const errand: Errand = { ...this.door(actor), done: false, lost: false, look: { x: c.x + Math.sin(yaw) * nose, z: c.z + Math.cos(yaw) * nose } };
    const citizen = this.session.people.alight(x, z, yaw, riderLook(actor.seed, rider || (actor.seed < 0.8 ? 1 : 2)), why, errand, shove);
    if (!citizen) {
      actor.rider = rider;
      return;
    }
    if (FLEET[actor.kind].posture?.helmet) citizen.helmet = actor.seed;
    actor.vacant = true;
    this.crews.push({ actor, citizen, errand, rider });
  }

  /** Tiap frame: umpatan, suara, dan awak yang kembali ke kendaraannya. */
  frame(dt: number): void {
    const { people, audio, car, camera, viewer, player } = this.session;
    this.quiet -= dt;
    for (const e of people.events.splice(0)) {
      const near = Math.max(0, 1 - Math.hypot(e.who.x - viewer.x, e.who.z - viewer.z) / 40);
      if (e.kind === "shout") this.shout(e.who, e.line);
      else if (e.kind === "slam") audio.bang(0.5 * near);
      else if (e.kind === "bump") audio.bang(0.16 * near);
      else {
        audio.body(near * Math.min(1, 0.45 + e.speed / 18));
        if (!player.driving || Math.hypot(e.who.x - car.current.x, e.who.z - car.current.z) > 5) continue;
        camera.jolt(Math.min(3, e.speed * 0.28));
        // Badan orang menahan mobil sedikit, dan motor lebih terasa.
        const v = car.body.linvel();
        const keep = car.spec.mass / (car.spec.mass + 72);
        car.body.setLinvel({ x: v.x * keep, y: v.y, z: v.z * keep }, true);
      }
    }
    for (let i = this.crews.length - 1; i >= 0; i--) {
      const { actor, citizen, errand, rider } = this.crews[i];
      const present = this.session.traffic?.movers.some((m) => m === actor && m.state === "loose");
      const here = people.list.some((c) => c === citizen);
      if (present && here && !errand.done) {
        Object.assign(errand, this.door(actor));
        continue;
      }
      this.crews.splice(i, 1);
      actor.vacant = false;
      if (!present) {
        errand.lost = true;
        continue;
      }
      actor.rider = rider;
      if (here) people.dismiss(citizen);
    }
  }

  private shout(who: Citizen, line: { text: string; meaning?: string }): void {
    const { viewer } = this.session;
    if (this.quiet > 0 || Math.hypot(who.x - viewer.x, who.z - viewer.z) > EARSHOT) return;
    // Obrolan dan keterangan yang sedang dibaca tidak disela.
    const { speech } = useGame.getState();
    if (speech && speech.id !== this.spoken) return;
    this.spoken = this.session.say({ text: line.text, meaning: line.meaning }, 2.8);
    this.quiet = 1.6;
  }
}
