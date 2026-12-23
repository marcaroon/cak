import * as THREE from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import type { Motion, MotionSet } from "./motion";

const SAMPLES = 48;
/** Bola kaki dianggap menapak di bawah tinggi ini dan selama hampir diam terhadap tanah. */
const TOUCH = 0.034;
const DRIFT = 0.4;

export interface Gait {
  /** Kaki kiri lalu kanan: menapak atau tidak di tiap contoh fase. */
  walk: [boolean[], boolean[]];
  run: [boolean[], boolean[]];
  /** Letak bola kaki saat berdiri diam, terhadap root. */
  rest: [THREE.Vector3, THREE.Vector3];
  /** Fase berjalan ketika kaki ini menopang tepat di tempatnya berdiri; langkah pertama dimulai dari sini. */
  start: [number, number];
}

/** Baca dari klip kapan tiap kaki menapak, supaya kaki bisa dikunci ke tanah tepat pada saat itu. */
export function readGait(scene: THREE.Object3D, motions: MotionSet): Gait {
  const body = clone(scene);
  const root = new THREE.Group().add(body);
  const mixer = new THREE.AnimationMixer(body);
  const balls = [body.getObjectByName("LToe0")!, body.getObjectByName("RToe0")!];
  const sample = (motion: Motion, count: number) => {
    const action = mixer.clipAction(motion.clip).play();
    const rows = Array.from({ length: count }, (_, i) => {
      action.time = (i / count) * motion.seconds;
      mixer.update(0);
      root.updateMatrixWorld(true);
      return balls.map((b) => new THREE.Vector3().setFromMatrixPosition(b.matrixWorld));
    });
    action.stop();
    return rows;
  };
  const cycle = (motion: Motion) => {
    const rows = sample(motion, SAMPLES);
    const step = motion.seconds / SAMPLES;
    const touch = [0, 1].map((k) =>
      rows.map((row, i) => {
        const drift = (rows[(i + 1) % SAMPLES][k].z - rows[(i + SAMPLES - 1) % SAMPLES][k].z) / (2 * step) + motion.speed;
        return row[k].y < TOUCH && Math.abs(drift) < motion.speed * DRIFT;
      }),
    ) as [boolean[], boolean[]];
    return { rows, touch };
  };
  const rest = sample(motions.breathe!, 1)[0] as [THREE.Vector3, THREE.Vector3];
  const walk = cycle(motions.walk!);
  const start = [0, 1].map((k) => {
    let best = 0;
    let gap = Infinity;
    walk.rows.forEach((row, i) => {
      const d = Math.abs(row[k].z - rest[k].z);
      if (walk.touch[k][i] && d < gap) [best, gap] = [i, d];
    });
    return best / SAMPLES;
  }) as [number, number];
  const run = cycle(motions.run!);
  mixer.stopAllAction();
  mixer.uncacheRoot(body);
  return { walk: walk.touch, run: run.touch, rest, start };
}

export function touches(table: boolean[], phase: number): boolean {
  return table[Math.floor(phase * SAMPLES) % SAMPLES];
}
