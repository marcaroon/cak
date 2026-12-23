import type { Gate } from "../geo/mapTypes";

export interface Point2 {
  x: number;
  z: number;
}

export interface Crossing {
  /** Bagian langkah saat garis dilintasi, 0 sampai 1. */
  fraction: number;
  direction: "forward" | "backward";
}

/**
 * Lintasan antarposisi terhadap garis gerbang. Memakai ruas dari posisi lama
 * ke posisi baru, jadi mobil secepat apa pun tidak bisa melompati gerbang.
 */
export function crossGate(gate: Gate, from: Point2, to: Point2): Crossing | null {
  const s0 = (from.x - gate.x) * gate.dx + (from.z - gate.z) * gate.dz;
  const s1 = (to.x - gate.x) * gate.dx + (to.z - gate.z) * gate.dz;
  const forward = s0 < 0 && s1 >= 0;
  const backward = s0 >= 0 && s1 < 0;
  if (!forward && !backward) return null;
  const fraction = s0 / (s0 - s1);
  const x = from.x + (to.x - from.x) * fraction - gate.x;
  const z = from.z + (to.z - from.z) * fraction - gate.z;
  if (Math.abs(x * -gate.dz + z * gate.dx) > gate.halfWidth) return null;
  return { fraction, direction: forward ? "forward" : "backward" };
}
