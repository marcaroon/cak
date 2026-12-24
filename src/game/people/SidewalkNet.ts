import type { RoadEdge, RoadGraph } from "../geo/roadGraph";
import { wrapAngle } from "./Walker";

/** Kelas jalan yang bertrotoar, dan lebarnya bila peta tidak mencatatnya per ruas. */
const WIDTH: Record<string, number> = { trunk: 3, primary: 3.2, secondary: 2.6, tertiary: 2, unclassified: 1.4, residential: 1.2 };
/** Tiang lampu berdiri 0,9 m dan pohon 1,05 m dari tepi aspal. */
const CLEAR_OF_POLES = 1.95;

/** Posisi di satu sisi jalan. `dir` 1 berarti searah ruas, `side` 1 berarti di kiri arah jalan kaki. */
export interface SidewalkSpot {
  edge: RoadEdge;
  dir: 1 | -1;
  side: 1 | -1;
  /** Jarak dari titik mulai menurut arah jalan kaki. */
  s: number;
}

interface HalfEdge {
  edge: RoadEdge;
  dir: 1 | -1;
}

export interface Placed {
  x: number;
  z: number;
  dx: number;
  dz: number;
}

/** Jaringan trotoar yang diturunkan dari graf jalan. Pejalan kaki berbelok di sudut blok tanpa menyeberang. */
export class SidewalkNet {
  private readonly nodes = new Map<number, HalfEdge[]>();
  private readonly lengths = new Map<number, number>();
  private readonly checked = new Map<string, boolean>();

  constructor(private readonly graph: RoadGraph) {
    for (const edge of graph.edges) {
      if (!(edge.roadClass in WIDTH)) continue;
      const p = edge.points;
      let length = 0;
      for (let i = 2; i < p.length; i += 2) length += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
      this.lengths.set(edge.id, length);
      for (const [node, dir] of [[edge.from, 1], [edge.to, -1]] as const) {
        const list = this.nodes.get(node);
        if (list) list.push({ edge, dir });
        else this.nodes.set(node, [{ edge, dir }]);
      }
    }
  }

  length(edge: RoadEdge): number {
    return this.lengths.get(edge.id) ?? 0;
  }

  /** Rentang jarak dari tepi aspal yang bebas dari tiang dan tembok. */
  lateral(edge: RoadEdge): [number, number] {
    const w = edge.sidewalk || WIDTH[edge.roadClass];
    if (w >= CLEAR_OF_POLES + 0.5) return [CLEAR_OF_POLES, w - 0.45];
    // Trotoar sempit: di antara tiang di dekat kerb dan tembok di sisi lainnya.
    const mid = Math.min(w - 0.5, 1.5);
    return w > 1.7 ? [mid - 0.1, mid] : [w * 0.4, w * 0.45];
  }

  /** Titik di trotoar, `lateral` meter dari tepi aspal. */
  at(spot: SidewalkSpot, s: number, lateral: number, out: Placed): Placed {
    const { edge, dir, side } = spot;
    const p = edge.points;
    const last = p.length / 2 - 1;
    let left = Math.max(0, s);
    let i = 0;
    let ax = 0, az = 0, bx = 0, bz = 0, len = 1;
    for (; i < last; i++) {
      const a = dir > 0 ? i : last - i;
      const b = a + dir;
      ax = p[a * 2];
      az = p[a * 2 + 1];
      bx = p[b * 2];
      bz = p[b * 2 + 1];
      len = Math.hypot(bx - ax, bz - az) || 1e-6;
      if (left <= len || i === last - 1) break;
      left -= len;
    }
    out.dx = (bx - ax) / len;
    out.dz = (bz - az) / len;
    const t = Math.min(left, len);
    const off = side * (edge.width / 2 + lateral);
    out.x = ax + out.dx * t + out.dz * off;
    out.z = az + out.dz * t - out.dx * off;
    return out;
  }

  /** Benar bila sisi ini trotoar luar, bukan median di antara dua jalur berdempetan. */
  usable(spot: SidewalkSpot): boolean {
    const face = spot.dir * spot.side;
    const key = `${spot.edge.id}:${face}`;
    let ok = this.checked.get(key);
    if (ok === undefined) {
      const total = this.length(spot.edge);
      const p: Placed = { x: 0, z: 0, dx: 0, dz: 0 };
      ok = spot.edge.core && total > 6;
      for (const f of [0.35, 0.5, 0.65]) {
        if (!ok) break;
        this.at(spot, total * f, 1.6, p);
        const other = this.graph.nearest(p.x, p.z, 14, (e) => e !== spot.edge && e.roadClass in WIDTH);
        if (other && other.distance < other.edge.width / 2 + 0.5) ok = false;
      }
      this.checked.set(key, ok);
    }
    return ok;
  }

  /** Benar bila titik ini di aspal jalan lain, misalnya saat memotong sudut persimpangan. */
  astride(x: number, z: number, own: RoadEdge): boolean {
    const other = this.graph.nearest(x, z, 14, (e) => e !== own && e.roadClass in WIDTH);
    return !!other && other.distance < other.edge.width / 2 + 0.3;
  }

  private heading({ edge, dir }: HalfEdge, end: boolean): number {
    const p = edge.points;
    const n = p.length / 2;
    const [a, b] = end === dir > 0 ? [n - 2, n - 1] : [0, 1];
    return Math.atan2((p[b * 2] - p[a * 2]) * dir, (p[b * 2 + 1] - p[a * 2 + 1]) * dir);
  }

  /** Sudut belok ke ruas lanjutan; null bila harus putar balik. */
  private onward(spot: SidewalkSpot): { spot: SidewalkSpot; turn: number } | null {
    const node = spot.dir > 0 ? spot.edge.to : spot.edge.from;
    const arrive = this.heading(spot, true);
    let best: HalfEdge | null = null;
    let turn = 0;
    for (const h of this.nodes.get(node) ?? []) {
      if (h.edge === spot.edge) continue;
      // Sudut positif berarti ke kiri karena yaw naik ke arah +X.
      const t = wrapAngle(this.heading(h, false) - arrive);
      if (!best || t * spot.side > turn * spot.side) {
        best = h;
        turn = t;
      }
    }
    if (!best) return null;
    const next: SidewalkSpot = { edge: best.edge, dir: best.dir, side: spot.side, s: 0 };
    return this.usable(next) ? { spot: next, turn } : null;
  }

  turnBack(spot: SidewalkSpot, s: number): SidewalkSpot {
    return { edge: spot.edge, dir: -spot.dir as 1 | -1, side: -spot.side as 1 | -1, s: Math.max(0, this.length(spot.edge) - s) };
  }

  /** Lanjutkan setelah ujung ruas. `cut` adalah jarak yang dipotong di sudut supaya tidak masuk persimpangan. */
  corner(spot: SidewalkSpot, lateral: number): { cut: number; next: SidewalkSpot } {
    const on = this.onward(spot);
    const total = this.length(spot.edge);
    if (!on) return { cut: Math.min(total * 0.4, spot.edge.width / 2 + 2.5), next: { ...this.turnBack(spot, total), s: Math.min(total * 0.4, spot.edge.width / 2 + 2.5) } };
    const between = Math.PI - on.turn * spot.side;
    const d1 = spot.edge.width / 2 + lateral;
    const d2 = on.spot.edge.width / 2 + Math.min(lateral, this.lateral(on.spot.edge)[1]);
    let cut = 0;
    let start = 0;
    if (between < 2.8) {
      cut = Math.min(total * 0.45, Math.max(0, (d2 + d1 * Math.cos(between)) / Math.sin(between)));
      start = Math.min(this.length(on.spot.edge) * 0.45, Math.max(0, (d1 + d2 * Math.cos(between)) / Math.sin(between)));
    }
    return { cut, next: { ...on.spot, s: start } };
  }

  /** Jarak dari simpul ini ke tempat orang memotong mulut jalan `edge`, tepat di belakang sudut trotoarnya; null bila bukan persimpangan. */
  mouth(edge: RoadEdge, start: boolean): number | null {
    const others = (this.nodes.get(start ? edge.from : edge.to) ?? []).filter((h) => h.edge !== edge);
    if (others.length < 2) return null;
    const reach = Math.max(...others.map((h) => h.edge.width / 2 + this.lateral(h.edge)[1])) + 0.8;
    return reach < this.length(edge) * 0.45 ? reach : null;
  }

  /** Geser `spot` ke titik trotoar yang paling dekat dengan (x, z). */
  private align(spot: SidewalkSpot, x: number, z: number): Placed {
    const total = this.length(spot.edge);
    const p: Placed = { x: 0, z: 0, dx: 0, dz: 0 };
    let best = Infinity;
    for (let s = 0; s <= total; s += 4) {
      this.at(spot, s, 1.5, p);
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < best) {
        best = d;
        spot.s = s;
      }
    }
    return this.at(spot, spot.s, 1.5, p);
  }

  /** Trotoar di sisi jalan tempat titik ini berada. */
  beside(x: number, z: number): SidewalkSpot | null {
    const hit = this.graph.nearest(x, z, 30, (e) => this.lengths.has(e.id) && e.core);
    if (!hit) return null;
    const spot: SidewalkSpot = { edge: hit.edge, dir: 1, side: hit.left >= 0 ? 1 : -1, s: 0 };
    if (!this.usable(spot)) return null;
    this.align(spot, x, z);
    return spot;
  }

  /** Trotoar acak pada jarak tertentu dari suatu titik. */
  pick(x: number, z: number, min: number, max: number, random: () => number): SidewalkSpot | null {
    const angle = random() * Math.PI * 2;
    const reach = min + random() * (max - min);
    const hit = this.graph.nearest(x + Math.sin(angle) * reach, z + Math.cos(angle) * reach, 40, (e) => this.lengths.has(e.id) && e.core);
    if (!hit) return null;
    const spot: SidewalkSpot = { edge: hit.edge, dir: random() < 0.5 ? 1 : -1, side: random() < 0.5 ? 1 : -1, s: 0 };
    if (!this.usable(spot)) spot.side = -spot.side as 1 | -1;
    if (!this.usable(spot)) return null;
    const p = this.align(spot, hit.x, hit.z);
    const away = Math.hypot(p.x - x, p.z - z);
    return away >= min * 0.8 && away <= max * 1.25 ? spot : null;
  }
}
