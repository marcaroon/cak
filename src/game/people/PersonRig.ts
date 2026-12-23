import * as THREE from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import type { PersonModel } from "./models";
import type { Motion, MotionName } from "./motion";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const FADE = 5;
/** Fase klip lari saat kedua kaki lepas dari tanah; dipakai waktu melompat. */
const AIR_PHASE = 0.33;

type Base = "breathe" | "walk" | "run" | "sit";

/** Satu orang di layar: rangka, campuran gerak, dan satu isyarat. */
export class PersonRig {
  readonly root = new THREE.Group();
  /** 0 berdiri, 1 duduk. */
  seated = 0;
  airborne = false;
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<MotionName, { action: THREE.AnimationAction; motion: Motion }>();
  private readonly bones = new Map<string, THREE.Object3D>();
  private readonly mesh: THREE.SkinnedMesh;
  private phase = Math.random();
  private rest = Math.random() * 3;
  private air = 0;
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

  update(dt: number, speed: number): void {
    const walk = this.actions.get("walk")!.motion;
    const run = this.actions.get("run")!.motion;
    const breathe = this.actions.get("breathe")!.motion;
    const hurry = clamp01((speed - walk.speed * 1.35) / (run.speed - walk.speed * 1.35));
    const moving = clamp01(speed / 0.55);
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
    this.mixer.update(0);
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixer.getRoot());
    this.mesh.skeleton.dispose();
    this.root.removeFromParent();
  }
}
