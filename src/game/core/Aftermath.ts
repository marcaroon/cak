import { useGame } from "@/stores/gameStore";
import type { Citizen, Errand } from "../people/Pedestrians";
import { riderLook } from "../people/models";
import { saveBodywork } from "../progress/bodywork";
import type { Actor, Crash } from "../traffic/Traffic";
import { SPECS } from "../vehicle/config";
import { headingOf } from "../vehicle/ChaseCamera";
import { touchPoint } from "../vehicle/Damage";
import type { GameSession } from "./GameSession";

/** Laju benturan yang melempar pengendara motor, dan yang membuat sopir turun. */
const THROWN = 3.4;
const ANGERED = 3.6;
const CREWS = 4;
/** Umpatan hanya terbaca bila orangnya sedekat ini. */
const EARSHOT = 22;

/** Benturan untuk percikan, pecahan, dan penyok. Arah `n` menuju badan pemain. */
export interface Blow {
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  strength: number;
  actor: Actor | null;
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
    this.strike(crashes[0]?.actor ?? null);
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
  private strike(actor: Actor | null): void {
    const { car, garage, world, camera, player } = this.session;
    if (car.impact < 0.75 || this.spare > 0) return;
    const { blow, impact } = car;
    const n = Math.hypot(blow.x, blow.z) || 1;
    const [nx, nz] = [blow.x / n, blow.z / n];
    const c = car.current;
    const { size } = car.spec;
    const at = touchPoint(world, car.body) ?? { x: c.x - nx * size.w * 0.6, y: c.y + 0.1, z: c.z - nz * size.w * 0.6 };
    this.blows.push({ ...at, nx, nz, strength: impact, actor });
    if (player.driving) camera.jolt(impact);
    const yaw = headingOf(c);
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    const [dx, dz] = [at.x - c.x, at.z - c.z];
    const ride = garage.active;
    const dent = ride.damage.add(cos * dx - sin * dz, at.y - c.y + car.ride, sin * dx + cos * dz, cos * nx - sin * nz, sin * nx + cos * nz, impact);
    if (!dent) return;
    this.spare = 0.1;
    if (ride.seed === null) saveBodywork(car.spec.kind, ride.damage.toJSON());
  }

  /** Lempar pengendara dari motornya. */
  private unseat(actor: Actor, vx: number, vz: number, speed: number): void {
    const { rider, current: c } = actor;
    const heft = Math.min(1, 9 / Math.max(1, Math.hypot(vx, vz)));
    this.dispatch(actor, c.x, c.z, "rider", rider, { vx: vx * heft * 0.75, vy: Math.min(2.6, 1 + speed * 0.1), vz: vz * heft * 0.75, y: 0.45 });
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
    const { size, bike } = SPECS[actor.kind];
    const { yaw, current: c } = actor;
    // Motor dinaiki dari kiri, mobil dari kanan.
    const side = (size.w / 2 + 0.62) * (bike ? 1 : -1);
    const along = bike ? 0 : size.z + size.l * 0.08;
    return { x: c.x + Math.cos(yaw) * side + Math.sin(yaw) * along, z: c.z - Math.sin(yaw) * side + Math.cos(yaw) * along };
  }

  private dispatch(actor: Actor, x: number, z: number, why: "driver" | "rider", rider: Actor["rider"], shove?: { vx: number; vy: number; vz: number; y: number }): void {
    actor.rider = 0;
    if (this.crews.length >= CREWS || this.crews.some((c) => c.actor === actor)) return;
    const { size } = SPECS[actor.kind];
    const { current: c, yaw } = actor;
    const nose = size.l * 0.35;
    const errand: Errand = { ...this.door(actor), done: false, lost: false, look: { x: c.x + Math.sin(yaw) * nose, z: c.z + Math.cos(yaw) * nose } };
    const citizen = this.session.people.alight(x, z, yaw, riderLook(actor.seed, rider || (actor.seed < 0.8 ? 1 : 2)), why, errand, shove);
    if (!citizen) {
      actor.rider = rider;
      return;
    }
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
