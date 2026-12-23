import type { RouteData } from "../geo/mapTypes";

export interface RouteProgress {
  /** Jarak sepanjang rute, meter, dengan acuan yang sama seperti `Gate.s`. */
  s: number;
  offset: number;
  dx: number;
  dz: number;
}

/** Posisi pemain di sepanjang garis rute. Pencarian dibatasi ke ruas checkpoint aktif karena rute melewati jalan yang sama dua kali. */
export class RouteTracker {
  /** Jarak tiap titik, memakai acuan yang sama dengan `s` pada gerbang. */
  private readonly at: number[];

  constructor(private readonly route: RouteData) {
    const { path } = route;
    this.at = [route.start.s];
    for (let i = 1; i < path.length; i++) this.at.push(this.at[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  }

  get end(): [number, number] {
    return this.route.path[this.route.path.length - 1];
  }

  locate(x: number, z: number, nextCheckpoint: number): RouteProgress {
    const { path, checkpoints, start } = this.route;
    const from = (nextCheckpoint > 0 ? checkpoints[nextCheckpoint - 1].s : start.s) - 60;
    const to = checkpoints[Math.min(nextCheckpoint, checkpoints.length - 1)].s + 40;
    let best: RouteProgress = { s: from, offset: Infinity, dx: 0, dz: 1 };
    for (let i = 0; i + 1 < path.length; i++) {
      if (this.at[i + 1] < from || this.at[i] > to) continue;
      const len = this.at[i + 1] - this.at[i];
      if (len === 0) continue;
      const dx = (path[i + 1][0] - path[i][0]) / len;
      const dz = (path[i + 1][1] - path[i][1]) / len;
      const t = Math.min(len, Math.max(0, (x - path[i][0]) * dx + (z - path[i][1]) * dz));
      const offset = Math.hypot(x - path[i][0] - dx * t, z - path[i][1] - dz * t);
      if (offset < best.offset) best = { s: this.at[i] + t, offset, dx, dz };
    }
    return best;
  }

  /** Titik-titik rute dari jarak `s0` sampai `s1`. */
  slice(s0: number, s1: number): [number, number][] {
    const { path } = this.route;
    const out: [number, number][] = [];
    for (let i = 0; i + 1 < path.length; i++) {
      const a = this.at[i];
      const b = this.at[i + 1];
      if (b <= s0 || a >= s1 || a === b) continue;
      const point = (s: number): [number, number] => {
        const t = (s - a) / (b - a);
        return [path[i][0] + (path[i + 1][0] - path[i][0]) * t, path[i][1] + (path[i + 1][1] - path[i][1]) * t];
      };
      if (!out.length) out.push(point(Math.max(a, s0)));
      out.push(point(Math.min(b, s1)));
    }
    return out;
  }
}
