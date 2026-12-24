import * as THREE from "three";
import { touches, type Gait } from "./gait";
import { reach } from "./limbIk";

/** Tinggi tanah di titik ini, dalam meter dunia. */
export type Ground = (x: number, z: number) => number;

export interface Stance {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  /** Laju putar dan sisa putaran badan. */
  spin: number;
  turn: number;
  /** Sedang melangkah; bila tidak, kaki diam sampai badan terlalu jauh darinya. */
  striding: boolean;
  phase: number;
  running: boolean;
  /** Condong ke depan dan ke samping, radian. */
  lean: number;
  bank: number;
  /** Panggul diturunkan dan digeser ke belakang, meter: saat jongkok, mengerem, dan mendarat. */
  drop: number;
  back: number;
  /** Tabel menapak dari gerak peralihan; null memakai siklus jalan atau lari. */
  tables: [boolean[], boolean[]] | null;
  /** Bobot jongkok diam: kaki melebar, satu di depan. */
  kneel: number;
  ground: Ground;
}

interface Foot {
  thigh: THREE.Object3D;
  calf: THREE.Object3D;
  foot: THREE.Object3D;
  toe: THREE.Object3D;
  /** held: terkunci di tanah. free: mengayun mengikuti klip. step: melangkah sendiri saat berdiri. */
  state: "held" | "free" | "step";
  /** Bola kaki yang tampil: letak mendatar, arah, dan tinggi di atas `floor`. */
  x: number;
  z: number;
  heading: number;
  lift: number;
  floor: number;
  from: { x: number; z: number; heading: number; lift: number };
  time: number;
  seconds: number;
  arc: number;
  /** Tumit terangkat, radian: `tilt` dari langkah, `heel` karena kaki tertinggal di belakang. */
  tilt: number;
  heel: number;
  /** Dari klip pada frame ini: bola kaki, mata kaki, dan putarannya. */
  ball: THREE.Vector3;
  ankle: THREE.Vector3;
  turn: THREE.Quaternion;
  knee: THREE.Vector3;
  goal: THREE.Vector3;
}

/** Jarak dan putaran dari tempat berdiri yang membuat orang memindahkan kaki. */
const STRAY = 0.15;
const TWIST = 0.6;
/** Kaki yang terkunci ditarik bila klip sudah sejauh ini darinya. */
const SLACK = 0.3;
/** Saat berlari, kaki yang tertinggal diangkat dan baru menapak lagi setelah sedekat ini dengan klipnya. */
const REJOIN = { speed: 2.4, near: 0.07, most: 0.2 };
const CLIMB = 0.32;
const HEEL = 0.95;
const UP = new THREE.Vector3(0, 1, 0);

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const ease = (dt: number, rate: number) => 1 - Math.exp(-rate * dt);
const smooth = (t: number) => t * t * (3 - 2 * t);

/**
 * Menjaga telapak tetap di tanah. Klip animasi hanya tahu lantai datar dan
 * kecepatan tetap; kelas ini mengunci kaki selama menapak, memindahkannya satu
 * per satu saat badan berhenti atau berputar, dan mengikuti tinggi trotoar.
 */
export class Footing {
  private readonly feet: [Foot, Foot];
  private ready = false;
  private height = 0;
  private sag = 0;
  private sway = 0;
  private calm = 0;
  private readonly hip = new THREE.Vector3();
  private readonly pole = new THREE.Vector3();
  private readonly ahead = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Quaternion();
  private readonly tip = new THREE.Quaternion();
  private readonly axis = new THREE.Vector3();

  constructor(private readonly root: THREE.Object3D, private readonly body: THREE.Object3D, bone: (name: string) => THREE.Object3D, private readonly gait: Gait) {
    this.feet = (["L", "R"] as const).map((s) => ({
      thigh: bone(`${s}Thigh`), calf: bone(`${s}Calf`), foot: bone(`${s}Foot`), toe: bone(`${s}Toe0`),
      state: "held", x: 0, z: 0, heading: 0, lift: 0, floor: 0, from: { x: 0, z: 0, heading: 0, lift: 0 }, time: 0, seconds: 0, arc: 0, tilt: 0, heel: 0,
      ball: new THREE.Vector3(), ankle: new THREE.Vector3(), turn: new THREE.Quaternion(), knee: new THREE.Vector3(), goal: new THREE.Vector3(),
    })) as [Foot, Foot];
  }

  /** Lupakan letak kaki, misalnya setelah duduk, melompat, atau berpindah jauh. */
  release(): void {
    this.ready = false;
    this.sag = this.sway = 0;
    this.body.position.set(0, 0, 0);
    this.body.rotation.set(0, 0, 0);
  }

  /** Kaki yang sebaiknya menopang langkah pertama: 0 kiri, 1 kanan. */
  support(s: { yaw: number }): 0 | 1 {
    const [l, r] = this.feet;
    if (l.state === "step") return 1;
    if (r.state === "step") return 0;
    // Kaki yang di belakang melangkah lebih dulu.
    return (l.x - r.x) * Math.sin(s.yaw) + (l.z - r.z) * Math.cos(s.yaw) >= 0 ? 0 : 1;
  }

  /** Kaki kiri dan kanan yang sedang menapak. */
  planted(): [boolean, boolean] {
    return this.feet.map((f) => f.state === "held") as [boolean, boolean];
  }

  /** Seberapa maju bola kaki kiri dan kanan dari badan, meter. */
  spread(s: { x: number; z: number; yaw: number }): [number, number] {
    const [dx, dz] = [Math.sin(s.yaw), Math.cos(s.yaw)];
    return this.feet.map((f) => (f.x - s.x) * dx + (f.z - s.z) * dz) as [number, number];
  }

  /** Dipanggil setelah klip diterapkan. `grip` 0 mengikuti klip sepenuhnya, 1 sepenuhnya di tanah. */
  apply(dt: number, s: Stance, grip: number): void {
    const { root, body, feet } = this;
    body.position.set(0, 0, 0);
    body.rotation.set(0, 0, 0);
    root.updateMatrixWorld(true);
    for (const f of feet) {
      f.ball.setFromMatrixPosition(f.toe.matrixWorld);
      f.ankle.setFromMatrixPosition(f.foot.matrixWorld);
      // Arah tekuk lutut: dari tengah garis panggul ke mata kaki.
      f.knee.setFromMatrixPosition(f.calf.matrixWorld).addScaledVector(this.hip.setFromMatrixPosition(f.thigh.matrixWorld), -0.5).addScaledVector(f.ankle, -0.5);
      f.foot.getWorldQuaternion(f.turn);
    }
    if (!this.ready || Math.hypot(feet[0].x - s.x, feet[0].z - s.z) > 1.6) this.start(s);
    if (s.striding) this.stride(dt, s);
    else this.stand(dt, s);

    // Panggul mengikuti kaki yang lebih rendah; kaki di trotoar menekuk.
    const low = Math.min(feet[0].floor, feet[1].floor);
    const high = Math.max(feet[0].floor, feet[1].floor);
    this.height += (low + (high - low) * 0.3 - this.height) * ease(dt, 11);
    const lifted = feet[0].state === "step" ? -1 : feet[1].state === "step" ? 1 : 0;
    this.sway += (lifted * 0.022 - this.sway) * ease(dt, 9);
    this.place(s, grip);

    let short = 0;
    for (const f of feet) {
      this.raiseHeel(dt, f, s);
      short = Math.max(short, this.shortfall(f));
    }
    // Kaki yang tidak sampai menurunkan panggul, cepat turun dan pelan naik.
    this.sag += (short - this.sag) * ease(dt, short > this.sag ? 18 : 9);
    if (this.sag > 0.001) this.place(s, grip);
    for (const f of feet) this.bend(f, s, grip);
  }

  private start(s: Stance): void {
    for (const f of this.feet) {
      f.state = "held";
      f.x = f.ball.x;
      f.z = f.ball.z;
      f.heading = s.yaw;
      f.lift = Math.max(0, f.ball.y - s.y);
      f.floor = this.floorAt(f, s);
      f.tilt = f.heel = 0;
    }
    this.height = Math.min(this.feet[0].floor, this.feet[1].floor);
    this.ready = true;
  }

  private floorAt(f: Foot, s: Stance, lead = 0): number {
    const dx = Math.sin(f.heading);
    const dz = Math.cos(f.heading);
    // Telapak bertumpu pada titik tertinggi di bawahnya: ujung jari atau tumit.
    const toe = s.ground(f.x + dx * (0.07 + lead), f.z + dz * (0.07 + lead));
    const heel = s.ground(f.x - dx * 0.1, f.z - dz * 0.1);
    return clamp(Math.max(toe, heel), s.y - CLIMB, s.y + CLIMB);
  }

  private hold(f: Foot, s: Stance): void {
    f.state = "held";
    f.floor = this.floorAt(f, s);
  }

  /** Berjalan dan berlari: terkunci selama menapak, mengikuti klip selama mengayun. */
  private stride(dt: number, s: Stance): void {
    const tables = s.tables ?? (s.running ? this.gait.run : this.gait.walk);
    this.calm = 0;
    this.feet.forEach((f, k) => {
      const touch = touches(tables[k], s.phase);
      const raise = f.ball.y - s.y;
      const lost = s.speed > REJOIN.speed && Math.hypot(f.x - f.ball.x, f.z - f.ball.z) > SLACK;
      if (f.state === "held" && touch && !lost) {
        const dx = f.x - f.ball.x;
        const dz = f.z - f.ball.z;
        const far = Math.hypot(dx, dz);
        if (far > SLACK) {
          f.x = f.ball.x + (dx / far) * SLACK;
          f.z = f.ball.z + (dz / far) * SLACK;
        }
        const twist = wrap(f.heading - s.yaw);
        if (Math.abs(twist) > 0.8) f.heading = s.yaw + Math.sign(twist) * 0.8;
        // Klip berhenti mendadak menekan telapaknya sedikit di bawah lantai.
        f.lift += (Math.max(-0.004, raise) - f.lift) * ease(dt, 20);
      } else {
        if (f.state !== "free") {
          f.from.x = f.x - f.ball.x;
          f.from.z = f.z - f.ball.z;
          f.from.heading = wrap(f.heading - s.yaw);
          f.from.lift = f.lift - raise;
          f.time = 0;
        }
        f.state = "free";
        // Selisih dari klip habis sebelum kaki menapak lagi.
        const keep = Math.exp(-(8 + s.speed * 1.5) * dt);
        f.from.x *= keep;
        f.from.z *= keep;
        f.from.heading *= keep;
        f.from.lift *= keep;
        f.x = f.ball.x + f.from.x;
        f.z = f.ball.z + f.from.z;
        f.heading = s.yaw + f.from.heading;
        f.time += dt;
        // Langkah pertama masih bercampur pose berdiri dan bisa menyeret ujung kaki.
        // Makin laju badannya, makin cepat ujungnya lepas dari tanah.
        f.lift = Math.max(Math.min(0.026, f.time * (0.5 + s.speed * 0.7)), raise + f.from.lift);
        const floor = this.floorAt(f, s, 0.05 + s.speed * 0.09);
        f.floor += (floor - f.floor) * ease(dt, floor > f.floor ? 32 : 12);
        if (touch && (s.speed < REJOIN.speed || f.time > REJOIN.most || Math.hypot(f.from.x, f.from.z) < REJOIN.near)) this.hold(f, s);
      }
      f.tilt *= Math.exp(-12 * dt);
    });
  }

  /** Berdiri dan berputar di tempat: kaki diam, lalu dipindahkan satu per satu. */
  private stand(dt: number, s: Stance): void {
    const { feet } = this;
    this.calm = Math.abs(s.turn) < 0.05 && s.speed < 0.05 ? this.calm + dt : 0;
    feet.forEach((f, k) => {
      // Kaki yang sedang mengayun saat badan berhenti langsung mencari tempatnya.
      if (f.state === "free") this.begin(f, k, s);
    });
    const other = feet.find((f) => f.state === "step");
    if (!other || (other.time > other.seconds * 0.72 && Math.abs(s.spin) > 1.5)) {
      const limit = this.calm > 0.25 ? 0.4 : 1;
      let pick = -1;
      let worst = limit;
      feet.forEach((f, k) => {
        if (f.state !== "held") return;
        const spot = this.spot(k, s, 0);
        const twist = Math.abs(wrap(f.heading - s.yaw));
        // Berputar ke kiri dimulai dengan kaki kiri, supaya kaki tidak bersilang.
        const inner = (k === 0) === s.spin > 0 && Math.abs(s.spin) > 0.5 ? 0.25 : 0;
        const need = Math.hypot(f.x - spot.x, f.z - spot.z) / STRAY + twist / TWIST;
        if (need > limit && need + inner > worst) {
          worst = need + inner;
          pick = k;
        }
      });
      if (pick >= 0) this.begin(feet[pick], pick, s);
    }
    feet.forEach((f, k) => {
      if (f.state !== "step") {
        f.lift += (this.gait.rest[k].y - f.lift) * ease(dt, 14);
        return;
      }
      f.time += dt;
      const u = Math.min(1, f.time / f.seconds);
      const spot = this.spot(k, s, f.seconds - f.time);
      const e = smooth(u);
      f.x = f.from.x + (spot.x - f.from.x) * e;
      f.z = f.from.z + (spot.z - f.from.z) * e;
      f.heading = f.from.heading + wrap(spot.heading - f.from.heading) * e;
      const rest = this.gait.rest[k].y;
      f.lift = rest + (f.from.lift - rest) * (1 - e) + Math.sin(Math.PI * u) * f.arc;
      f.tilt = Math.sin(Math.PI * Math.min(1, u * 1.35)) * f.arc * 4.5;
      const floor = this.floorAt(f, s);
      f.floor += (floor - f.floor) * ease(dt, floor > f.floor ? 32 : 14);
      if (u >= 1) {
        f.tilt = 0;
        this.hold(f, s);
      }
    });
  }

  private begin(f: Foot, k: number, s: Stance): void {
    f.state = "step";
    f.time = 0;
    f.from.x = f.x;
    f.from.z = f.z;
    f.from.heading = f.heading;
    f.from.lift = f.lift;
    const spot = this.spot(k, s, 0.25);
    const far = Math.hypot(spot.x - f.x, spot.z - f.z);
    f.seconds = clamp(0.19 + far * 0.3, 0.2, 0.4) / (1 + Math.abs(s.spin) * 0.05);
    f.arc = clamp(0.035 + far * 0.12, 0.035, 0.1) * (f.lift > 0.06 ? 0.35 : 1);
  }

  private readonly at = { x: 0, z: 0, heading: 0 };
  private readonly low = new THREE.Vector3();

  /** Letak bola kaki saat diam, berdiri atau jongkok. */
  private home(k: number, kneel: number): THREE.Vector3 {
    const { rest, kneel: down } = this.gait;
    return down && kneel > 0.01 ? this.low.lerpVectors(rest[k], down[k], kneel) : rest[k];
  }

  /** Tempat kaki ini saat berdiri, diperkirakan `later` detik ke depan. */
  private spot(k: number, s: Stance, later: number): { x: number; z: number; heading: number } {
    const wait = Math.max(0, later);
    const more = s.spin * wait;
    const yaw = s.yaw + (Math.abs(more) > Math.abs(s.turn) ? s.turn : more);
    const rest = this.home(k, s.kneel);
    const size = this.root.scale.x;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    // Rem berhenti kira-kira separuh jarak yang ditempuh pada kecepatan tetap.
    const drift = s.speed * wait * 0.5;
    this.at.x = s.x + (cos * rest.x + sin * rest.z) * size + Math.sin(s.yaw) * drift;
    this.at.z = s.z + (-sin * rest.x + cos * rest.z) * size + Math.cos(s.yaw) * drift;
    this.at.heading = yaw;
    return this.at;
  }

  private place(s: Stance, grip: number): void {
    this.body.position.set(this.sway * grip, (this.height - s.y - this.sag - s.drop) * grip, -s.back * grip);
    this.body.rotation.set(s.lean * grip, 0, s.bank * grip);
    this.root.updateMatrixWorld(true);
  }

  /** Letak mata kaki bila bola kaki berada di tempatnya. */
  private aim(f: Foot, s: Stance): void {
    this.q.setFromAxisAngle(UP, f.heading - s.yaw);
    f.goal.subVectors(f.ankle, f.ball).applyQuaternion(this.q);
    if (f.tilt + f.heel > 0.001) f.goal.applyQuaternion(this.pitch(f));
    f.goal.x += f.x;
    f.goal.y += f.floor + f.lift;
    f.goal.z += f.z;
  }

  /** Tumit terangkat lebih dulu saat melangkah. */
  private pitch(f: Foot): THREE.Quaternion {
    return this.tip.setFromAxisAngle(this.axis.set(Math.cos(f.heading), 0, -Math.sin(f.heading)), f.tilt + f.heel);
  }

  /** Kaki yang tertinggal di belakang bertumpu pada ujungnya, sebelum panggul ikut turun. */
  private raiseHeel(dt: number, f: Foot, s: Stance): void {
    const before = f.heel;
    f.heel = 0;
    this.aim(f, s);
    let need = 0;
    if (f.state === "held") {
      while (need < HEEL && this.shortfall(f) > 0.002) {
        f.heel = need += HEEL / 8;
        this.aim(f, s);
      }
    }
    f.heel = before + (need - before) * ease(dt, need > before ? 30 : 12);
    this.aim(f, s);
  }

  private shortfall(f: Foot): number {
    const hip = this.hip.setFromMatrixPosition(f.thigh.matrixWorld);
    const size = this.root.scale.x;
    const leg = (f.calf.position.length() + f.foot.position.length()) * size * 0.995;
    const flat = Math.hypot(f.goal.x - hip.x, f.goal.z - hip.z);
    const drop = Math.sqrt(Math.max(0.01, leg * leg - flat * flat));
    return clamp(hip.y + this.sag - f.goal.y - drop, 0, 0.16);
  }

  private bend(f: Foot, s: Stance, grip: number): void {
    // Tekukan dari klip, dengan arah kaki sebagai pegangan saat lutut hampir lurus.
    const half = s.yaw + wrap(f.heading - s.yaw) * 0.5;
    this.pole.copy(f.knee).multiplyScalar(6).add(this.ahead.set(Math.sin(half), 0, Math.cos(half)).multiplyScalar(0.5));
    reach(f.thigh, f.calf, f.foot, f.goal, this.pole, grip);
    // IK ikut memutar telapak; kembalikan ke arah di tanah.
    this.q.setFromAxisAngle(UP, f.heading - s.yaw).multiply(f.turn);
    if (f.tilt + f.heel > 0.001) this.q.premultiply(this.pitch(f));
    f.foot.parent!.getWorldQuaternion(this.p).invert().multiply(this.q);
    f.foot.quaternion.slerp(this.p, grip);
    f.foot.updateMatrixWorld(true);
  }
}
