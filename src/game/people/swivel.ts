/**
 * Laju putar badan (rad/detik) menuju arah tujuan: dipercepat dari diam, lalu
 * direm supaya berhenti tepat di sasaran. `turn` adalah sisa putaran.
 */
export function swivel(spin: number, turn: number, dt: number, top: number, push: number): number {
  const left = Math.abs(turn);
  const want = Math.sign(turn) * Math.min(top, Math.sqrt(2 * push * left) * 0.8, left * 14);
  const next = spin + Math.min(push * dt, Math.max(-push * dt, want - spin));
  // Langkah terakhir tidak boleh melewati sasaran.
  return next * turn > 0 && Math.abs(next * dt) > left ? turn / dt : next;
}
