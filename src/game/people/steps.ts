import * as THREE from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { SAMPLES, TOUCH } from "./gait";
import type { Motion, MotionName, MotionSet } from "./motion";

/** Gerak peralihan pemain: sekali jalan, dengan jejak akar yang dicocokkan ke perpindahan sebenarnya. */
export interface Step {
  name: MotionName;
  kind: "start" | "stop" | "turn";
  seconds: number;
  /** Jarak maju dan putaran akar pada tiap contoh, `SAMPLES + 1` buah. */
  go: Float32Array;
  turn: Float32Array;
  /** Kaki kiri lalu kanan: menapak atau tidak. */
  touch: [boolean[], boolean[]];
  /** Letak bola kaki terhadap akar pada tiap contoh: maju kiri, maju kanan. */
  feet: Float32Array;
}

const MIRRORED: Partial<Record<MotionName, MotionName>> = { walkStart: "walkStartR", walkStop: "walkStopR", runStart: "runStartR", runStop: "runStopR" };
const KINDS: [MotionName, Step["kind"]][] = [
  ["walkStart", "start"], ["walkStartR", "start"], ["runStart", "start"], ["runStartR", "start"],
  ["walkStop", "stop"], ["walkStopR", "stop"], ["runStop", "stop"], ["runStopR", "stop"],
  ["turnLeft90", "turn"], ["turnRight90", "turn"], ["turnLeft180", "turn"], ["turnRight180", "turn"],
];
/** Kaki yang menapak hampir tidak bergerak terhadap tanah, m/detik. */
const DRIFT = 0.55;

const other = (name: string) => (name[0] === "L" ? `R${name.slice(1)}` : name[0] === "R" ? `L${name.slice(1)}` : name);

/** Cermin kiri-kanan satu klip. Putaran tiap tulang dihitung terhadap pose dasarnya, jadi sumbu tulang kiri dan kanan boleh berbeda. */
export function mirror(scene: THREE.Object3D, motion: Motion, name: string): Motion {
  const tracks = motion.clip.tracks;
  const turns = new Map(tracks.filter((t) => t.name.endsWith(".quaternion")).map((t) => [t.name.slice(0, -11), t.values]));
  const hips = tracks.find((t) => t.name === "Pelvis.position")!;
  const frames = hips.times.length;
  scene.updateMatrixWorld(true);
  const bones: THREE.Object3D[] = [];
  scene.traverse((o) => turns.has(o.name) && bones.push(o));
  const rest = new Map(bones.map((b) => [b.name, b.getWorldQuaternion(new THREE.Quaternion())]));
  const out = new Map(bones.map((b) => [b.name, new Float32Array(frames * 4)]));
  const [world, flipped] = [new Map<string, THREE.Quaternion>(), new Map<string, THREE.Quaternion>()];
  for (const b of bones) {
    world.set(b.name, new THREE.Quaternion());
    flipped.set(b.name, new THREE.Quaternion());
  }
  const above = (b: THREE.Object3D, table: Map<string, THREE.Quaternion>) => table.get(b.parent!.name) ?? b.parent!.getWorldQuaternion(new THREE.Quaternion());
  const q = new THREE.Quaternion();
  for (let f = 0; f < frames; f++) {
    for (const b of bones) world.get(b.name)!.copy(above(b, world)).multiply(q.fromArray(turns.get(b.name)!, f * 4));
    for (const b of bones) {
      const pair = other(b.name);
      q.copy(world.get(pair)!).multiply(rest.get(pair)!.clone().invert());
      // Cermin terhadap bidang tengah badan: x berbalik tanda.
      flipped.get(b.name)!.set(q.x, -q.y, -q.z, q.w).multiply(rest.get(b.name)!);
    }
    for (const b of bones) q.copy(above(b, flipped)).invert().multiply(flipped.get(b.name)!).normalize().toArray(out.get(b.name)!, f * 4);
  }
  for (const values of out.values()) for (let i = 4; i < values.length; i += 4) {
    if (values[i] * values[i - 4] + values[i + 1] * values[i - 3] + values[i + 2] * values[i - 2] + values[i + 3] * values[i - 1] < 0) for (let k = 0; k < 4; k++) values[i + k] *= -1;
  }
  const place = Float32Array.from(hips.values, (v, i) => (i % 3 === 0 ? -v : v));
  const made = [new THREE.VectorKeyframeTrack("Pelvis.position", hips.times, place), ...[...out].map(([bone, values]) => new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, hips.times, values))];
  return { ...motion, clip: new THREE.AnimationClip(name, motion.seconds, made), trail: motion.trail?.map((v, i) => (i % 3 === 0 ? v : -v)) };
}

/** Lengkapi klip pemain dengan cerminannya, lalu baca kapan tiap kaki menapak. */
export function readSteps(scene: THREE.Object3D, motions: MotionSet): Step[] {
  for (const [name, twin] of Object.entries(MIRRORED) as [MotionName, MotionName][]) if (motions[name]) motions[twin] = mirror(scene, motions[name], twin);
  const body = clone(scene);
  const root = new THREE.Group().add(body);
  const mixer = new THREE.AnimationMixer(body);
  const balls = [body.getObjectByName("LToe0")!, body.getObjectByName("RToe0")!];
  const at = new THREE.Vector3();
  const steps = KINDS.flatMap(([name, kind]): Step[] => {
    const motion = motions[name];
    if (!motion?.trail) return [];
    const { trail, seconds } = motion;
    const last = trail.length / 3 - 1;
    const read = (i: number, k: number) => {
      const f = (i / SAMPLES) * last;
      const a = Math.min(last - 1, Math.floor(f));
      return trail[a * 3 + k] + (trail[a * 3 + 3 + k] - trail[a * 3 + k]) * (f - a);
    };
    const action = mixer.clipAction(motion.clip).play();
    const go = new Float32Array(SAMPLES + 1);
    const turn = new Float32Array(SAMPLES + 1);
    const feet = new Float32Array((SAMPLES + 1) * 2);
    const spots = [0, 1].map(() => new Float32Array((SAMPLES + 1) * 3));
    for (let i = 0; i <= SAMPLES; i++) {
      action.time = Math.min(seconds - 1e-4, (i / SAMPLES) * seconds);
      mixer.update(0);
      root.updateMatrixWorld(true);
      [go[i], turn[i]] = [read(i, 0), read(i, 2)];
      const side = read(i, 1);
      balls.forEach((b, k) => {
        at.setFromMatrixPosition(b.matrixWorld);
        feet[i * 2 + k] = at.z;
        const [c, s] = [Math.cos(turn[i]), Math.sin(turn[i])];
        spots[k].set([side + at.x * c + at.z * s, at.y, go[i] - at.x * s + at.z * c], i * 3);
      });
    }
    action.stop();
    const gap = (2 * seconds) / SAMPLES;
    const touch = spots.map((p) => Array.from({ length: SAMPLES }, (_, i) => {
      const [a, b] = [Math.max(0, i - 1) * 3, Math.min(SAMPLES, i + 1) * 3];
      return p[i * 3 + 1] < TOUCH && Math.hypot(p[b] - p[a], p[b + 2] - p[a + 2]) / gap < DRIFT;
    })) as [boolean[], boolean[]];
    return [{ name, kind, seconds, go, turn, touch, feet }];
  });
  mixer.stopAllAction();
  mixer.uncacheRoot(body);
  return steps;
}

/** Nilai dalam tabel pada bagian `u` dari klip. */
export function sample(table: Float32Array, u: number): number {
  const f = Math.min(1, Math.max(0, u)) * SAMPLES;
  const a = Math.min(SAMPLES - 1, Math.floor(f));
  return table[a] + (table[a + 1] - table[a]) * (f - a);
}

/** Bagian klip saat tabelnya mencapai `value`, dicari dari `from`. Tabel dianggap terus bertambah menurut `sign`. */
export function seek(table: Float32Array, value: number, from: number, sign = 1): number {
  let u = Math.floor(Math.min(1, Math.max(0, from)) * SAMPLES);
  while (u < SAMPLES && table[u + 1] * sign < value * sign) u++;
  if (u >= SAMPLES) return 1;
  const [a, b] = [table[u] * sign, table[u + 1] * sign];
  return Math.max(from, (u + (b > a ? Math.min(1, Math.max(0, (value * sign - a) / (b - a))) : 1)) / SAMPLES);
}
