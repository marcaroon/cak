import type { Citizen } from "./Pedestrians";
import { PARTS, rotate, STRIDE, type Part } from "./Ragdoll";

/**
 * Pose kunci saat bangun. Angkanya condong tiap ruas ke depan dari posisi
 * berdiri, radian: badan, dada, kepala, paha, betis, lengan atas, lengan bawah,
 * lalu telapak terhadap betis. `hip` adalah tinggi panggul dari tanah.
 */
interface Key {
  hip: number;
  pelvis: number;
  chest: number;
  head: number;
  thigh: readonly [number, number];
  calf: readonly [number, number];
  arm: readonly [number, number];
  forearm: readonly [number, number];
  foot: readonly [number, number];
}

/** Duduk sambil bertumpu ke belakang, untuk yang jatuh telentang. */
const SIT: Key = { hip: 0.13, pelvis: -0.45, chest: 0.05, head: 0.25, thigh: [-1.95, -2.05], calf: [-0.85, -0.75], arm: [0.75, 0.6], forearm: [0.35, 0.1], foot: [0.25, 0.2] };
/** Merangkak, untuk yang jatuh tengkurap. */
const CRAWL: Key = { hip: 0.49, pelvis: 1.15, chest: 1.2, head: 0.75, thigh: [-0.1, 0.12], calf: [1.5, 1.6], arm: [-0.15, 0.05], forearm: [-0.2, -0.1], foot: [1.2, 1.2] };
/** Berlutut satu kaki, tangan menekan lutut. */
const KNEEL: Key = { hip: 0.5, pelvis: 0.35, chest: 0.7, head: 0.35, thigh: [-1.42, -0.12], calf: [0.22, 1.42], arm: [-0.55, -0.1], forearm: [-1.25, -0.5], foot: [-0.15, 1.05] };

const LIMP: readonly [number, number] = [0.35, 0.35];
const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

type Quat = { x: number; y: number; z: number; w: number };

function blend(out: Float32Array, at: number, a: Quat, b: Quat, t: number): void {
  const sign = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w < 0 ? -1 : 1;
  const q = [a.x + (b.x * sign - a.x) * t, a.y + (b.y * sign - a.y) * t, a.z + (b.z * sign - a.z) * t, a.w + (b.w * sign - a.w) * t];
  const n = Math.hypot(...q) || 1;
  for (let i = 0; i < 4; i++) out[at + i] = q[i] / n;
}

const quatAt = (list: Float32Array, at: number): Quat => ({ x: list[at], y: list[at + 1], z: list[at + 2], w: list[at + 3] });

function lean(key: Key, part: Part): number {
  const side = part[0] === "L" ? 0 : 1;
  if (part === "pelvis" || part === "chest" || part === "head") return key[part];
  if (part.endsWith("UpperArm")) return key.arm[side];
  if (part.endsWith("Forearm")) return key.forearm[side];
  return part.endsWith("Thigh") ? key.thigh[side] : key.calf[side];
}

/** Pose ruas di ruang dunia untuk orang yang jatuh atau sedang bangun. */
export class Tumble {
  /** Letak panggul lalu rotasi tiap ruas, susunannya sama dengan `Ragdoll.pose`. */
  readonly parts = new Float32Array(PARTS.length * STRIDE);
  /** Tekukan mata kaki kiri dan kanan. */
  readonly feet: [number, number] = [LIMP[0], LIMP[1]];

  /** Isi pose saat ini. Mengembalikan seberapa besar pose ini menggantikan klip gerak, 0 sampai 1. */
  read(c: Citizen, alpha: number): number {
    const { fall } = c;
    if (!fall) return 0;
    const { parts, feet } = this;
    for (let i = 0; i < PARTS.length; i++) {
      const k = i * STRIDE;
      for (let a = 0; a < 3; a++) parts[k + a] = fall.previous[k + a] + (fall.pose[k + a] - fall.previous[k + a]) * alpha;
      blend(parts, k + 3, quatAt(fall.previous, k + 3), quatAt(fall.pose, k + 3), alpha);
    }
    [feet[0], feet[1]] = LIMP;
    if (c.state !== "rise") return smooth(fall.time / 0.14);
    const face = rotate(quatAt(parts, 3), 0, 0, 1)[1] > 0;
    this.mix(c, face ? SIT : CRAWL, smooth(c.rise / 0.34));
    this.mix(c, KNEEL, smooth((c.rise - 0.36) / 0.3));
    return 1 - smooth((c.rise - 0.68) / 0.32);
  }

  private mix(c: Citizen, key: Key, t: number): void {
    if (t <= 0) return;
    const { parts, feet } = this;
    const [sy, cy] = [Math.sin(c.yaw / 2), Math.cos(c.yaw / 2)];
    PARTS.forEach((part, i) => {
      const a = lean(key, part) / 2;
      const k = i * STRIDE + 3;
      // Putar hadap dulu, lalu condong terhadap sumbu kiri-kanan badan.
      blend(parts, k, quatAt(parts, k), { x: cy * Math.sin(a), y: sy * Math.cos(a), z: -sy * Math.sin(a), w: cy * Math.cos(a) }, t);
    });
    parts[0] += (c.x - parts[0]) * t;
    parts[1] += (c.y + key.hip * c.size - parts[1]) * t;
    parts[2] += (c.z - parts[2]) * t;
    feet[0] += (key.foot[0] - feet[0]) * t;
    feet[1] += (key.foot[1] - feet[1]) * t;
  }
}
