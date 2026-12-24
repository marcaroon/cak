import type { GraphFile } from "./mapTypes";

export interface RoadEdge {
  id: number;
  /** Nomor way OSM asal, dipakai larangan belok. */
  way: number;
  name: string;
  roadClass: string;
  from: number;
  to: number;
  oneway: boolean;
  lanes: number;
  width: number;
  /** Lebar trotoar di tiap sisi, meter; 0 bila peta tidak mencatatnya. */
  sidewalk: number;
  core: boolean;
  /** x0, z0, x1, z1, ... dalam meter. */
  points: Float32Array;
}

export interface RoadHit {
  edge: RoadEdge;
  distance: number;
  /** Titik terdekat di garis tengah. */
  x: number;
  z: number;
  /** Arah edge dari `from` ke `to`, vektor satuan. */
  dx: number;
  dz: number;
  /** Positif bila titik berada di kiri arah edge. */
  left: number;
}

export interface RoadPose {
  x: number;
  z: number;
  /** Arah hadap mobil, vektor satuan. */
  dx: number;
  dz: number;
}

const CELL = 40;

/** Graf jalan dengan indeks petak untuk pencarian ruas terdekat setiap langkah. */
export class RoadGraph {
  readonly edges: RoadEdge[];
  private readonly cells = new Map<string, number[]>();
  private readonly segments: { edge: number; i: number }[] = [];

  constructor(file: GraphFile) {
    this.edges = file.edges.map((e, id) => ({
      id,
      way: e.w,
      name: file.names[e.n],
      roadClass: e.c,
      from: e.a,
      to: e.b,
      oneway: e.o === 1,
      lanes: e.l,
      width: e.wd,
      sidewalk: e.sw ?? 0,
      core: e.k === 1,
      points: Float32Array.from(e.p, (v) => v / 100),
    }));
    for (const edge of this.edges) {
      for (let i = 0; i + 3 < edge.points.length; i += 2) this.index(edge.id, i);
    }
  }

  private index(edge: number, i: number): void {
    const p = this.edges[edge].points;
    const ref = this.segments.push({ edge, i }) - 1;
    const x0 = Math.floor(Math.min(p[i], p[i + 2]) / CELL);
    const x1 = Math.floor(Math.max(p[i], p[i + 2]) / CELL);
    const z0 = Math.floor(Math.min(p[i + 1], p[i + 3]) / CELL);
    const z1 = Math.floor(Math.max(p[i + 1], p[i + 3]) / CELL);
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const key = `${x},${z}`;
        const list = this.cells.get(key);
        if (list) list.push(ref);
        else this.cells.set(key, [ref]);
      }
    }
  }

  /**
   * Ruas terdekat. Bila `heading` diberikan, ruas yang searah diutamakan supaya
   * jalur berlawanan yang berdempetan tidak salah pilih.
   */
  nearest(x: number, z: number, maxDistance = 60, filter?: (e: RoadEdge) => boolean, heading?: { dx: number; dz: number }): RoadHit | null {
    const rings = Math.ceil(maxDistance / CELL);
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    let best: RoadHit | null = null;
    let bestScore = maxDistance;
    for (let ring = 0; ring <= rings; ring++) {
      if (best && bestScore < (ring - 1) * CELL) break;
      for (let ix = cx - ring; ix <= cx + ring; ix++) {
        for (let iz = cz - ring; iz <= cz + ring; iz++) {
          if (Math.max(Math.abs(ix - cx), Math.abs(iz - cz)) !== ring) continue;
          for (const ref of this.cells.get(`${ix},${iz}`) ?? []) {
            const seg = this.segments[ref];
            const edge = this.edges[seg.edge];
            if (filter && !filter(edge)) continue;
            const p = edge.points;
            const ax = p[seg.i];
            const az = p[seg.i + 1];
            const sx = p[seg.i + 2] - ax;
            const sz = p[seg.i + 3] - az;
            const len2 = sx * sx + sz * sz;
            if (len2 === 0) continue;
            const t = Math.min(1, Math.max(0, ((x - ax) * sx + (z - az) * sz) / len2));
            const px = ax + sx * t;
            const pz = az + sz * t;
            const distance = Math.hypot(x - px, z - pz);
            const len = Math.sqrt(len2);
            const dx = sx / len;
            const dz = sz / len;
            let score = distance;
            if (heading) {
              const along = dx * heading.dx + dz * heading.dz;
              score += (edge.oneway ? 1 - along : 1 - Math.abs(along)) * 2.5;
            }
            if (score < bestScore) {
              bestScore = score;
              best = { edge, distance, x: px, z: pz, dx, dz, left: (x - px) * dz - (z - pz) * dx };
            }
          }
        }
      }
    }
    return best;
  }

  /** Pose aman di lajur kiri yang searah dengan `heading` bila memungkinkan. */
  poseOnRoad(x: number, z: number, heading?: { dx: number; dz: number }): RoadPose | null {
    const hit = this.nearest(x, z, 400, (e) => e.core && !e.roadClass.startsWith("service"), heading);
    if (!hit) return null;
    const { edge } = hit;
    const forward = edge.oneway || !heading || hit.dx * heading.dx + hit.dz * heading.dz >= 0;
    const dx = forward ? hit.dx : -hit.dx;
    const dz = forward ? hit.dz : -hit.dz;
    const lane = edge.width / Math.max(1, edge.lanes);
    // Lalu lintas kiri: dua arah memakai paruh kiri, satu arah memakai lajur di dekat posisi asal.
    let left: number;
    if (!edge.oneway) left = edge.lanes >= 2 ? lane / 2 : Math.min(1, edge.width / 4);
    else {
      const half = edge.width / 2 - lane / 2;
      left = Math.max(-half, Math.min(half, hit.left));
    }
    return { x: hit.x + dz * left, z: hit.z - dx * left, dx, dz };
  }
}
