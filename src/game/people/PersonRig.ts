import * as THREE from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { Footing, type Ground, type Stance } from "./Footing";
import type { PersonModel } from "./models";
import type { Motion, MotionName } from "./motion";
import { PARTS, STRIDE as FIELDS, type Part } from "./Ragdoll";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const FADE = 5;
/** Fase klip lari saat kedua kaki lepas dari tanah; dipakai waktu melompat. */
const AIR_PHASE = 0.33;
/** Mulai dan berhenti melangkah pada laju ini, m/detik; selisihnya mencegah bolak-balik. */
const STRIDE = { on: 0.42, off: 0.34 };
/** Batas leher: menoleh, menunduk, dan mendongak, radian. Di luar `turn` orang tidak menoleh ke belakang. */
const NECK = { yaw: 1.2, down: 0.5, up: 0.45, turn: 2.1 };
/** Jari kanan selain ibu jari; ruas pertamanya yang paling banyak menekuk saat mengepal. */
const FINGERS = [1, 2, 3, 4].flatMap((n) => ["", "1", "2"].map((k) => `RFinger${n}${k}`));
/** Tulang yang diputar lagi sesudah klip: menoleh, menapak, memegang setir dan stang, serta jatuh. */
const ADJUSTED = ["Pelvis", "Spine", "Spine1", "Spine2", "Neck", "Head", ...FINGERS, ...["L", "R"].flatMap((s) => ["Thigh", "Calf", "Foot", "Toe0", "UpperArm", "Forearm", "Hand"].map((name) => s + name))];
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const UP = new THREE.Vector3(0, 1, 0);
const SIDEWAYS = new THREE.Vector3(1, 0, 0);
const CURL = new THREE.Vector3(0, 0, 1);

/** Tulang yang mengikuti ruas badan jatuh, dari pangkal ke ujung; yang di antara dua ruas mengambil tengahnya. */
const DRAPE: readonly [bone: string, from: Part, to: Part, share: number][] = [
  ["Pelvis", "pelvis", "pelvis", 0], ["Spine", "pelvis", "pelvis", 0], ["Spine1", "pelvis", "chest", 0.5], ["Spine2", "chest", "chest", 0], ["Neck", "chest", "head", 0.5], ["Head", "head", "head", 0],
  ...(["L", "R"] as const).flatMap((s): [string, Part, Part, number][] => (["UpperArm", "Forearm", "Thigh", "Calf"] as const).map((n) => [`${s}${n}`, `${s}${n}`, `${s}${n}`, 0])),
];

/** Putaran tulang saat berdiri diam menghadap +Z, satu set per model. */
const standing = new WeakMap<PersonModel, Map<string, THREE.Quaternion>>();

/** Siapkan sebelum orangnya muncul, supaya tabrakan pertama tidak menunggu. */
export function measureStance(model: PersonModel): Map<string, THREE.Quaternion> {
  let turns = standing.get(model);
  if (turns) return turns;
  turns = new Map();
  const rig = new PersonRig(model);
  rig.update(0, 0);
  rig.root.updateMatrixWorld(true);
  for (const name of [...DRAPE.map(([bone]) => bone), "LFoot", "RFoot"]) turns.set(name, rig.bone(name).getWorldQuaternion(new THREE.Quaternion()));
  rig.dispose();
  standing.set(model, turns);
  return turns;
}

/** Yang diketahui game tentang orang ini; tanpa ini rangka hanya memutar klip. */
export interface Footed {
  ground: Ground;
  /** Sisa putaran badan menuju arah tujuan, radian. */
  turn: number;
}

type Base = "breathe" | "walk" | "run" | "sit";

/** Satu orang di layar: rangka, campuran gerak, dan satu isyarat. */
export class PersonRig {
  readonly root = new THREE.Group();
  /** 0 berdiri, 1 duduk. */
  seated = 0;
  airborne = false;
  /** Titik dunia yang dilihat; null memandang ke depan. */
  gaze: { x: number; y: number; z: number } | null = null;
  /** Condong tambahan ke depan, radian: positif saat marah, negatif saat terhuyung. */
  stoop = 0;
  /** Pincang, 0 sampai 1. */
  limp = 0;
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<MotionName, { action: THREE.AnimationAction; motion: Motion }>();
  private readonly bones = new Map<string, THREE.Object3D>();
  /** Pose dari klip saja, sebelum tulangnya diputar lagi. */
  private readonly clip: { bone: THREE.Object3D; pose: THREE.Quaternion }[];
  private readonly hip = new THREE.Vector3();
  private readonly mesh: THREE.SkinnedMesh;
  private phase = Math.random();
  private rest = Math.random() * 3;
  private air = 0;
  private moving = 0;
  private striding = false;
  private grip = 0;
  private lastSpeed = 0;
  private lastYaw: number | null = null;
  private spin = 0;
  private lean = 0;
  private bank = 0;
  private readonly head = { yaw: 0, pitch: 0, yawRate: 0, pitchRate: 0 };
  private readonly footing: Footing;
  private readonly stance: Stance = { x: 0, y: 0, z: 0, yaw: 0, speed: 0, spin: 0, turn: 0, striding: false, phase: 0, running: false, lean: 0, bank: 0, ground: () => 0 };
  private readonly at = new THREE.Vector3();
  private readonly axis = new THREE.Vector3();
  private readonly delta = new THREE.Quaternion();
  private readonly nod = new THREE.Quaternion();
  private readonly above = new THREE.Quaternion();
  private gesture: { name: MotionName; time: number; until: number; weight: number } | null = null;

  constructor(readonly model: PersonModel) {
    const body = clone(model.scene) as THREE.Group;
    this.root.add(body);
    let mesh: THREE.SkinnedMesh | null = null;
    body.traverse((o) => {
      if (o instanceof THREE.SkinnedMesh) mesh = o;
      this.bones.set(o.name, o);
    });
    this.mesh = mesh!;
    this.mixer = new THREE.AnimationMixer(body);
    for (const [name, motion] of Object.entries(model.motions) as [MotionName, Motion][]) {
      const action = this.mixer.clipAction(motion.clip);
      // Waktu diatur sendiri agar langkah kaki selalu cocok dengan kecepatan.
      action.setEffectiveTimeScale(0);
      action.setEffectiveWeight(0);
      action.play();
      this.actions.set(name, { action, motion });
    }
    this.clip = ADJUSTED.map((name) => ({ bone: this.bone(name), pose: this.bone(name).quaternion.clone() }));
    this.hip.copy(this.bone("Pelvis").position);
    this.footing = new Footing(this.root, body, (name) => this.bone(name), model.gait);
  }

  set shadow(on: boolean) {
    this.mesh.castShadow = on;
  }

  bone(name: string): THREE.Object3D {
    return this.bones.get(name)!;
  }

  /** Mainkan isyarat sekali; `seconds` memotong klip yang lebih panjang. */
  play(name: MotionName, seconds = Infinity): void {
    const entry = this.actions.get(name);
    if (!entry) return;
    if (this.gesture) this.set(this.gesture.name, 0);
    this.gesture = { name, time: 0, until: Math.min(seconds, entry.motion.seconds), weight: 0 };
  }

  stop(): void {
    if (this.gesture) this.gesture.until = Math.min(this.gesture.until, this.gesture.time);
  }

  get gesturing(): boolean {
    return this.gesture !== null && this.gesture.time < this.gesture.until;
  }

  private set(name: MotionName, weight: number, time?: number): void {
    const entry = this.actions.get(name);
    if (!entry) return;
    entry.action.enabled = weight > 0.001;
    entry.action.setEffectiveWeight(weight);
    if (time !== undefined) entry.action.time = time;
  }

  /**
   * Letakkan orangnya, lalu gerakkan. `footed` diisi untuk orang yang dekat:
   * telapaknya dijaga di tanah dan kepalanya mengikuti `gaze`.
   */
  move(dt: number, speed: number, at: { x: number; y: number; z: number; yaw: number }, footed: Footed | null): void {
    this.root.position.set(at.x, at.y, at.z);
    this.root.rotation.set(0, at.yaw, 0);
    this.sense(dt, speed, at.yaw);
    const wasStriding = this.striding;
    this.striding = speed > (this.striding ? STRIDE.off : STRIDE.on);
    if (footed && this.striding && !wasStriding && this.moving < 0.3) this.phase = this.model.gait.start[this.footing.support(at)];
    this.update(dt, speed);
    const planted = footed !== null && this.seated < 0.02 && !this.airborne;
    this.grip = clamp01(this.grip + (planted ? dt * 9 : -dt * 9));
    if (!footed || this.grip <= 0) {
      this.footing.release();
      if (!footed) this.grip = 0;
    } else {
      const { stance: s } = this;
      Object.assign(s, { x: at.x, y: at.y, z: at.z, yaw: at.yaw, speed, spin: this.spin, turn: footed.turn, striding: this.striding, phase: this.phase, running: this.hurry > 0.5, lean: this.lean + this.stoop + this.limp * 0.05, bank: this.bank + this.hobble(), ground: footed.ground });
      this.footing.apply(dt, s, this.grip);
    }
    if (footed) this.look(dt, at.yaw, footed.turn);
  }

  /** Orang pincang menjatuhkan badannya ke kaki yang sehat pada tiap langkah kedua. */
  private hobble(): number {
    return this.striding ? this.limp * 0.11 * Math.max(0, Math.sin(this.phase * Math.PI * 2)) : 0;
  }

  /**
   * Timpa pose klip dengan badan yang jatuh: letak panggul dan rotasi tiap ruas
   * di ruang dunia, susunannya sama dengan `Ragdoll.pose`. `weight` 1 sepenuhnya jatuh.
   */
  drape(parts: Float32Array, feet: readonly [number, number], weight: number): void {
    const rest = measureStance(this.model);
    const { root, delta, nod, above, at } = this;
    root.updateMatrixWorld(true);
    const pelvis = this.bone("Pelvis");
    pelvis.position.lerp(pelvis.parent!.worldToLocal(at.set(parts[0], parts[1], parts[2])), weight);
    const turn = (name: string, q: THREE.Quaternion) => {
      const bone = this.bone(name);
      bone.parent!.getWorldQuaternion(above);
      bone.quaternion.slerp(above.invert().multiply(q), weight);
      bone.updateWorldMatrix(false, false);
    };
    for (const [name, from, to, share] of DRAPE) {
      delta.fromArray(parts, PARTS.indexOf(from) * FIELDS + 3);
      if (share) delta.slerp(nod.fromArray(parts, PARTS.indexOf(to) * FIELDS + 3), share);
      turn(name, delta.multiply(rest.get(name)!));
    }
    for (const [i, calf, foot] of [[0, "LCalf", "LFoot"], [1, "RCalf", "RFoot"]] as const) {
      delta.fromArray(parts, PARTS.indexOf(calf) * FIELDS + 3).multiply(nod.setFromAxisAngle(SIDEWAYS, feet[i])).multiply(rest.get(foot)!);
      turn(foot, delta);
    }
    pelvis.updateMatrixWorld(true);
  }

  /** Tekuk jari kanan: mengepal, atau menyisakan telunjuk untuk menunjuk. */
  clench(shape: "fist" | "point", amount: number): void {
    if (amount <= 0) return;
    FINGERS.forEach((name, i) => {
      if (shape === "point" && i < 3) return;
      this.bone(name).quaternion.multiply(this.nod.setFromAxisAngle(CURL, (i % 3 === 0 ? 1.25 : 1.45) * amount));
    });
    this.bone("RHand").updateMatrixWorld(true);
  }

  /** Percepatan dan putaran badan, dihaluskan, untuk condong seperti orang sungguhan. */
  private sense(dt: number, speed: number, yaw: number): void {
    if (dt <= 0) return;
    const k = 1 - Math.exp(-18 * dt);
    const spin = this.lastYaw === null ? 0 : wrap(yaw - this.lastYaw) / dt;
    this.lastYaw = yaw;
    this.spin += (Math.min(12, Math.max(-12, spin)) - this.spin) * k;
    const push = (speed - this.lastSpeed) / dt;
    this.lastSpeed = speed;
    const slow = 1 - Math.exp(-9 * dt);
    this.lean += (Math.min(0.1, Math.max(-0.12, push * 0.014)) - this.lean) * slow;
    this.bank += (Math.min(0.13, Math.max(-0.13, -speed * this.spin * 0.011)) - this.bank) * slow;
  }

  /** Kepala, leher, dan sedikit punggung menoleh ke `gaze`, atau mendahului badan yang berputar. */
  private look(dt: number, facing: number, turn: number): void {
    const { head, gaze } = this;
    let yaw = 0;
    let pitch = 0;
    if (gaze) {
      this.at.setFromMatrixPosition(this.bone("Head").matrixWorld);
      const dx = gaze.x - this.at.x;
      const dz = gaze.z - this.at.z;
      const side = wrap(Math.atan2(dx, dz) - facing);
      if (Math.abs(side) < NECK.turn) {
        yaw = Math.min(NECK.yaw, Math.max(-NECK.yaw, side));
        pitch = Math.min(NECK.up, Math.max(-NECK.down, Math.atan2(gaze.y - this.at.y - 0.09, Math.hypot(dx, dz))));
      }
    } else if (Math.abs(turn) > 0.15) yaw = Math.min(0.8, Math.max(-0.8, turn * 0.55));
    // Pegas teredam kritis: mulai dan berhenti menoleh tanpa sentakan.
    for (const [angle, rate, goal] of [["yaw", "yawRate", yaw], ["pitch", "pitchRate", pitch]] as const) {
      const w = 9;
      const e = Math.exp(-w * dt);
      const gap = head[angle] - goal;
      const mix = (head[rate] + w * gap) * dt;
      head[rate] = (head[rate] - w * mix) * e;
      head[angle] = goal + (gap + mix) * e;
    }
    // Isyarat menengok punya gerak kepala sendiri.
    const free = 1 - (this.gesture?.name === "look" ? this.gesture.weight : 0);
    if (Math.abs(head.yaw) + Math.abs(head.pitch) < 0.005 || free <= 0) return;
    for (const [name, share, tilt] of [["Spine2", 0.16, 0], ["Neck", 0.34, 0.4], ["Head", 0.5, 0.6]] as const) {
      const bone = this.bone(name);
      const toward = facing + head.yaw;
      this.delta.setFromAxisAngle(UP, head.yaw * share * free);
      this.delta.premultiply(this.nod.setFromAxisAngle(this.axis.set(Math.cos(toward), 0, -Math.sin(toward)), -head.pitch * tilt * free));
      // Putaran dalam ruang dunia dipindahkan ke ruang induk tulang.
      bone.parent!.getWorldQuaternion(this.above);
      bone.quaternion.premultiply(this.above.clone().invert().multiply(this.delta).multiply(this.above));
    }
    this.bone("Spine2").updateMatrixWorld(true);
  }

  private hurry = 0;

  update(dt: number, speed: number): void {
    const walk = this.actions.get("walk")!.motion;
    const run = this.actions.get("run")!.motion;
    const breathe = this.actions.get("breathe")!.motion;
    const hurry = (this.hurry += (clamp01((speed - walk.speed * 1.35) / (run.speed - walk.speed * 1.35)) - this.hurry) * (1 - Math.exp(-14 * dt)));
    // Lengan dan pinggul menyusul kaki, tidak berhenti dalam satu frame.
    const moving = (this.moving += (clamp01(speed / 0.55) - this.moving) * (1 - Math.exp(-10 * dt)));
    const stride = walk.speed * walk.seconds * (1 - hurry) + run.speed * run.seconds * hurry;
    this.phase = (this.phase + (dt * speed) / stride) % 1;
    this.rest = (this.rest + dt) % breathe.seconds;
    this.air += ((this.airborne ? 1 : 0) - this.air) * (1 - Math.exp(-14 * dt));

    let solo = 0;
    const g = this.gesture;
    if (g) {
      g.time += dt;
      const ending = g.time > g.until - 0.25;
      g.weight = clamp01(g.weight + (ending ? -dt : dt) * FADE);
      if (ending && g.weight <= 0) {
        this.set(g.name, 0);
        this.gesture = null;
      } else {
        // Berjalan membatalkan isyarat secara halus.
        solo = g.weight * (1 - moving);
        this.set(g.name, solo * (1 - this.seated), Math.min(g.time, this.actions.get(g.name)!.motion.seconds - 0.01));
      }
    }
    const upright = (1 - this.seated) * (1 - solo);
    const ground = upright * (1 - this.air);
    const weights: Record<Base, number> = {
      breathe: ground * (1 - moving),
      walk: ground * moving * (1 - hurry),
      run: ground * moving * hurry + upright * this.air,
      sit: this.seated,
    };
    this.set("breathe", weights.breathe, this.rest);
    this.set("walk", weights.walk, this.phase * walk.seconds);
    this.set("run", weights.run, (this.phase * (1 - this.air) + AIR_PHASE * this.air) * run.seconds);
    this.set("sit", weights.sit, this.rest);
    // Mixer tidak menulis ulang pose yang tidak berubah, misalnya selama jeda.
    // Tanpa ini putaran tambahannya menumpuk tiap frame dan badannya melintir.
    const pelvis = this.bone("Pelvis");
    for (const { bone, pose } of this.clip) bone.quaternion.copy(pose);
    pelvis.position.copy(this.hip);
    this.mixer.update(0);
    for (const { bone, pose } of this.clip) pose.copy(bone.quaternion);
    this.hip.copy(pelvis.position);
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixer.getRoot());
    this.mesh.skeleton.dispose();
    this.root.removeFromParent();
  }
}
