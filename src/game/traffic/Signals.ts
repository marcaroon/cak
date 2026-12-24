import type { SignalFile } from "../geo/mapTypes";
import { size } from "../world/streetSizes";

export type SignalColor = "red" | "yellow" | "green";

export interface SignalHead {
  id: number;
  junction: number;
  phase: number;
  edge: number;
  forward: boolean;
  /** Garis henti di garis tengah jalan. */
  x: number;
  z: number;
  /** Arah datangnya kendaraan, vektor satuan. */
  dx: number;
  dz: number;
}

export interface SignalState {
  color: SignalColor;
  /** Detik sampai warna berikutnya; dipakai penghitung mundur. */
  left: number;
}

export const YELLOW = 3;
export const ALL_RED = 2;
/** Setengah lebar kotak lampu, supaya tepi kotaknya yang berjarak menurut aturan, bukan tiangnya. */
export const SIGNAL_BOX = 0.21;
const POLE_GAP = size("signalSetback") + SIGNAL_BOX;

/** Lampu lalu lintas berfase tetap. Posisi dari OSM, pembagian waktunya aturan permainan. */
export class Signals {
  readonly heads: SignalHead[];
  time = 0;
  private readonly cycles: number[];

  constructor(private readonly file: SignalFile) {
    this.heads = file.heads.map(([junction, phase, edge, forward, , x, z, angle], id) => ({ id, junction, phase, edge, forward: forward === 1, x: x / 100, z: z / 100, dx: Math.cos(angle), dz: Math.sin(angle) }));
    this.cycles = file.junctions.map((j) => j.green.reduce((sum, g) => sum + g + YELLOW + ALL_RED, 0) + j.red);
  }

  advance(dt: number): void {
    this.time += dt;
  }

  state(head: SignalHead): SignalState {
    const { green } = this.file.junctions[head.junction];
    const cycle = this.cycles[head.junction];
    // Tiap simpang digeser agar tidak semua hijau bersamaan.
    const now = (this.time + head.junction * 17.3) % cycle;
    let start = 0;
    for (let i = 0; i < head.phase; i++) start += green[i] + YELLOW + ALL_RED;
    const t = (now - start + cycle) % cycle;
    if (t < green[head.phase]) return { color: "green", left: green[head.phase] - t };
    if (t < green[head.phase] + YELLOW) return { color: "yellow", left: green[head.phase] + YELLOW - t };
    return { color: "red", left: cycle - t };
  }

  /** Letak tiang: tepi kiri jalan, sedikit sesudah garis henti. */
  pole(head: SignalHead, roadWidth: number): { x: number; z: number } {
    const left = roadWidth / 2 + POLE_GAP;
    return { x: head.x + head.dz * left + head.dx * 0.8, z: head.z - head.dx * left + head.dz * 0.8 };
  }

  /** Lampu yang garis hentinya dilewati saat bergerak dari a ke b, searah lajunya. */
  crossed(ax: number, az: number, bx: number, bz: number, halfWidth: (edge: number) => number): SignalHead | null {
    for (const h of this.heads) {
      const before = (ax - h.x) * h.dx + (az - h.z) * h.dz;
      const after = (bx - h.x) * h.dx + (bz - h.z) * h.dz;
      if (before >= 0 || after < 0 || after - before > 5) continue;
      // Garis henti jalan sebelah di simpang serong bukan garis untuk arah ini.
      if (after - before < 0.6 * Math.hypot(bx - ax, bz - az)) continue;
      if (Math.abs((bx - h.x) * h.dz - (bz - h.z) * h.dx) < halfWidth(h.edge)) return h;
    }
    return null;
  }
}
