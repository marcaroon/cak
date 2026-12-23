export interface PathPoint {
  x: number;
  z: number;
  /** Arah jalan, vektor satuan. */
  dx: number;
  dz: number;
}

/** Garis berurutan dengan panjang kumulatif, dalam meter. */
export class Path {
  readonly length: number;
  private readonly cum: Float32Array;

  constructor(readonly pts: Float32Array) {
    this.cum = new Float32Array(pts.length / 2);
    for (let i = 1; i < this.cum.length; i++) this.cum[i] = this.cum[i - 1] + Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]);
    this.length = this.cum[this.cum.length - 1];
  }

  private segment(s: number): number {
    let lo = 0;
    let hi = this.cum.length - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.cum[mid] <= s) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  /** Titik pada jarak `s`; di luar ujung garis diperpanjang lurus. */
  at(s: number, out: PathPoint): PathPoint {
    const { pts, cum } = this;
    const i = this.segment(s);
    const ax = pts[i * 2];
    const az = pts[i * 2 + 1];
    const len = cum[i + 1] - cum[i] || 1e-6;
    out.dx = (pts[i * 2 + 2] - ax) / len;
    out.dz = (pts[i * 2 + 3] - az) / len;
    out.x = ax + out.dx * (s - cum[i]);
    out.z = az + out.dz * (s - cum[i]);
    return out;
  }

  /** Jarak di sepanjang garis untuk titik terdekat, beserta simpangan ke kiri. */
  project(x: number, z: number): { s: number; left: number; distance: number } {
    const { pts, cum } = this;
    let best = { s: 0, left: 0, distance: Infinity };
    for (let i = 0; i + 1 < cum.length; i++) {
      const ax = pts[i * 2];
      const az = pts[i * 2 + 1];
      const len = cum[i + 1] - cum[i];
      if (len < 1e-6) continue;
      const dx = (pts[i * 2 + 2] - ax) / len;
      const dz = (pts[i * 2 + 3] - az) / len;
      const t = Math.min(len, Math.max(0, (x - ax) * dx + (z - az) * dz));
      const distance = Math.hypot(x - ax - dx * t, z - az - dz * t);
      if (distance < best.distance) best = { s: cum[i] + t, left: (x - ax) * dz - (z - az) * dx, distance };
    }
    return best;
  }

  /** Salinan yang digeser ke kiri sejauh `offset`, dengan sudut disambung rapi. */
  offset(offset: number): Path {
    const { pts } = this;
    const n = pts.length / 2;
    const out = new Float32Array(pts.length);
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1);
      const b = Math.min(n - 1, i + 1);
      const [ax, az] = unit(pts[i * 2] - pts[a * 2], pts[i * 2 + 1] - pts[a * 2 + 1]);
      const [bx, bz] = unit(pts[b * 2] - pts[i * 2], pts[b * 2 + 1] - pts[i * 2 + 1]);
      const [dx, dz] = unit(ax + bx, az + bz);
      // Di tikungan, titik sudut menjauh supaya lebar lajur tetap; dibatasi untuk belokan tajam.
      const cos = i === 0 || i === n - 1 ? 1 : Math.max(0.6, dx * bx + dz * bz);
      out[i * 2] = pts[i * 2] + (dz * offset) / cos;
      out[i * 2 + 1] = pts[i * 2 + 1] - (dx * offset) / cos;
    }
    return new Path(out);
  }

  /** Potongan antara dua jarak. */
  slice(from: number, to: number): Path {
    const p: PathPoint = { x: 0, z: 0, dx: 0, dz: 0 };
    const out: number[] = [];
    this.at(from, p);
    out.push(p.x, p.z);
    for (let i = 0; i < this.cum.length; i++) if (this.cum[i] > from + 0.05 && this.cum[i] < to - 0.05) out.push(this.pts[i * 2], this.pts[i * 2 + 1]);
    this.at(to, p);
    out.push(p.x, p.z);
    return new Path(Float32Array.from(out));
  }

  reversed(): Path {
    const n = this.pts.length / 2;
    return new Path(Float32Array.from({ length: n * 2 }, (_, k) => this.pts[(n - 1 - (k >> 1)) * 2 + (k & 1)]));
  }
}

function unit(x: number, z: number): [number, number] {
  const n = Math.hypot(x, z);
  return n < 1e-9 ? [0, 0] : [x / n, z / n];
}

/** Kurva halus dari ujung satu lajur ke awal lajur berikutnya. */
export function bend(a: PathPoint, b: PathPoint): Path {
  const reach = Math.hypot(b.x - a.x, b.z - a.z);
  const dot = a.dx * b.dx + a.dz * b.dz;
  // Belokan siku butuh lengan 0,55 agar mendekati busur lingkaran.
  const arm = reach * (0.34 + 0.08 * (1 - dot));
  const x1 = a.x + a.dx * arm;
  const z1 = a.z + a.dz * arm;
  const x2 = b.x - b.dx * arm;
  const z2 = b.z - b.dz * arm;
  const steps = Math.max(2, Math.min(14, Math.ceil(reach / 1.6)));
  const pts = new Float32Array((steps + 1) * 2);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const [c0, c1, c2, c3] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    pts[i * 2] = c0 * a.x + c1 * x1 + c2 * x2 + c3 * b.x;
    pts[i * 2 + 1] = c0 * a.z + c1 * z1 + c2 * z2 + c3 * b.z;
  }
  return new Path(pts);
}
