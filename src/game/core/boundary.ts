/** Jarak bertanda ke tepi area: positif di dalam, negatif di luar. */
export function distanceToBoundary(boundary: readonly (readonly [number, number])[], x: number, z: number): number {
  let inside = false;
  let best = Infinity;
  for (let i = 0, j = boundary.length - 1; i < boundary.length; j = i++) {
    const [ax, az] = boundary[j];
    const [bx, bz] = boundary[i];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
    const sx = bx - ax;
    const sz = bz - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * sx + (z - az) * sz) / (sx * sx + sz * sz || 1)));
    best = Math.min(best, Math.hypot(x - ax - sx * t, z - az - sz * t));
  }
  return inside ? best : -best;
}
