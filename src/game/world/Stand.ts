import { FACADE, RAISED_Y } from "./layers";
import type { MeshBuilder, Rgb } from "./meshBuilder";

const STEEL: Rgb = [128, 134, 136];
const DARK: Rgb = [38, 40, 42];
const pick = (seed: number, salt: number) => {
  const v = Math.sin(seed * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/**
 * Bingkai lokal satu benda: `f` mengarah ke jalan, `s` menyusuri trotoar.
 * Semua ukuran dalam meter dari permukaan trotoar.
 */
export class Stand {
  readonly fx: number;
  readonly fz: number;

  constructor(readonly mesh: MeshBuilder, readonly x: number, readonly z: number, angle: number, readonly y = RAISED_Y) {
    this.fx = Math.cos(angle);
    this.fz = Math.sin(angle);
  }

  at(f: number, y: number, s: number): [number, number, number] {
    return [this.x + this.fx * f - this.fz * s, this.y + y, this.z + this.fz * f + this.fx * s];
  }

  /** Balok dengan setengah ukuran (depan, tinggi, samping). */
  box(f: number, y: number, s: number, hf: number, hy: number, hs: number, color: Rgb, layer: number = FACADE.metal): void {
    const [x, cy, z] = this.at(f, y, s);
    this.mesh.box(x, cy, z, this.fx, this.fz, hf, hy, hs, color, layer, y - hy > 0.25);
  }

  post(f: number, s: number, y0: number, y1: number, r: number, color: Rgb, sides = 6): void {
    const [x, , z] = this.at(f, 0, s);
    this.mesh.cylinder(x, this.y + y0, this.y + y1, z, r, sides, color, FACADE.metal);
  }

  /** Bidang dua sisi; titik sudut (f, y, s) berurutan melingkar. */
  sheet(points: [number, number, number][], color: Rgb, layer: number = FACADE.metal, uv: [number, number, number, number] = [0, 0, 0.5, 0.5], back = true): void {
    const p = points.map((q) => this.at(...q)) as [number, number, number][];
    const u = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]];
    const v = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.hypot(n[0], n[1], n[2]) || 1;
    const normal = [n[0] / len, n[1] / len, n[2] / len] as const;
    this.mesh.quad(p[0], p[1], p[2], p[3], normal, uv, color, layer);
    if (back) this.mesh.quad(p[1], p[0], p[3], p[2], [-normal[0], -normal[1], -normal[2]], uv, color, layer);
  }

  /** Roda pipih yang menggelinding searah `f` (`along`) atau searah `s`. */
  wheel(f: number, s: number, r: number, along = true): void {
    const sides = 10;
    const rim = (a: number, k: number, w: number): [number, number, number] => (along ? [f + Math.cos(a) * r * k, r + Math.sin(a) * r * k, s + w] : [f + w, r + Math.sin(a) * r * k, s + Math.cos(a) * r * k]);
    for (let i = 0; i < sides; i++) {
      const [a, b] = [(i / sides) * 6.2832, ((i + 1) / sides) * 6.2832];
      this.sheet([rim(a, 1, 0), rim(b, 1, 0), rim(b, 0.84, 0), rim(a, 0.84, 0)], DARK);
      this.sheet([rim(a, 1, -0.025), rim(b, 1, -0.025), rim(b, 1, 0.025), rim(a, 1, 0.025)], DARK, FACADE.metal, undefined, false);
      if (i % 2 === 0) this.sheet([rim(a, 0.84, 0), rim(a + 0.05, 0.84, 0), rim(a + 0.3, 0.06, 0), rim(a, 0.06, 0)], STEEL);
    }
  }

  /** Semak atau buah: bola bersudut kasar. */
  blob(f: number, y: number, s: number, r: number, color: Rgb, squash = 0.8, layer: number = FACADE.metal): void {
    const { mesh } = this;
    const base = mesh.vertexCount;
    const rows = 4;
    const sides = 7;
    for (let j = 0; j <= rows; j++) {
      const e = (j / rows - 0.5) * Math.PI;
      for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        const [nf, ny, ns] = [Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)];
        // Kedua kutub harus satu titik agar kulitnya tertutup.
        const wobble = j === 0 || j === rows ? r : r * (0.88 + 0.24 * pick(i % sides, j + r));
        const [x, py, z] = this.at(f + nf * wobble, y + ny * wobble * squash, s + ns * wobble);
        mesh.vertex(x, py, z, this.fx * nf - this.fz * ns, ny, this.fz * nf + this.fx * ns, (i / sides) * 1.6, (j / rows) * 0.9, color, layer, 0.62 + 0.38 * (j / rows));
      }
    }
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < sides; i++) {
        const k = base + j * (sides + 1) + i;
        mesh.triangle(k, k + sides + 1, k + 1);
        mesh.triangle(k + 1, k + sides + 1, k + sides + 2);
      }
    }
  }
}
