import type { Lane, LaneNet, Link } from "../traffic/LaneNet";
import { bend, Path, type PathPoint } from "../traffic/Path";
import type { RoadEdge } from "./roadGraph";

/** Titik di jaringan jalan umum. */
export interface NetPoint {
  edge: RoadEdge;
  x: number;
  z: number;
}

export interface Guidance {
  path: Path;
  /** Perkiraan lama perjalanan, detik. */
  seconds: number;
}

interface Origin {
  link: Link;
  s: number;
  cost: number;
}

/** Biaya belok dan putar balik dalam detik, supaya rute lurus lebih disukai. */
const TURN_COST = 5;
const U_TURN_COST = 26;
const publicRoad = (e: RoadEdge) => !e.roadClass.startsWith("service");
const point = (): PathPoint => ({ x: 0, z: 0, dx: 0, dz: 0 });

/** Rute tercepat yang mematuhi jalan satu arah dan larangan belok. */
export class Navigator {
  constructor(private readonly net: LaneNet) {}

  locate(x: number, z: number, range = 90, heading?: { dx: number; dz: number }): NetPoint | null {
    const hit = this.net.graph.nearest(x, z, range, publicRoad, heading);
    return hit && { edge: hit.edge, x: hit.x, z: hit.z };
  }

  private sides(p: NetPoint): Link[] {
    return [this.net.links[p.edge.id * 2], this.net.links[p.edge.id * 2 + 1]].filter((l): l is Link => !!l);
  }

  /**
   * Penguji apakah suatu titik bisa dicapai dari `hub` dan kembali lagi. Beberapa
   * ruas terpotong tepi wilayah sehingga hanya bisa dimasuki atau ditinggalkan.
   */
  connected(hub: NetPoint): (p: NetPoint) => boolean {
    const next = (l: Link) => [...l.out.map((t) => t.to), this.net.links[l.id ^ 1]].filter((x): x is Link => !!x);
    const incoming = new Map<number, Link[]>();
    for (const l of this.net.all) for (const to of next(l)) incoming.set(to.id, [...(incoming.get(to.id) ?? []), l]);
    const flood = (step: (l: Link) => Link[]) => {
      const seen = new Set(this.sides(hub).map((l) => l.id));
      const queue = this.sides(hub);
      for (let l = queue.pop(); l; l = queue.pop()) {
        for (const n of step(l)) {
          if (seen.has(n.id)) continue;
          seen.add(n.id);
          queue.push(n);
        }
      }
      return seen;
    };
    const ahead = flood(next);
    const behind = flood((l) => incoming.get(l.id) ?? []);
    return (p) => this.sides(p).some((l) => ahead.has(l.id) && behind.has(l.id));
  }

  /** `heading` adalah arah hadap kendaraan; berangkat ke arah sebaliknya dihitung sebagai putar balik. */
  route(from: NetPoint, to: NetPoint, heading?: { dx: number; dz: number }): Guidance | null {
    const goals = new Map(this.sides(to).map((l) => [l.id, l.lanes[0].path.project(to.x, to.z).s]));
    const costs = new Map<number, number>();
    const before = new Map<number, Link>();
    const open = new Map<number, Link>();
    let best = { cost: Infinity, chain: [] as Link[], origin: null as Origin | null };

    const origins: Origin[] = this.sides(from).map((link) => {
      const { path } = link.lanes[0];
      const { s } = path.project(from.x, from.z);
      const p = path.at(s, point());
      const facing = heading ? p.dx * heading.dx + p.dz * heading.dz : 1;
      return { link, s, cost: facing < -0.2 ? U_TURN_COST : 0 };
    });
    const first = new Map<number, Origin>();
    const relax = (via: Link, link: Link, cost: number, origin?: Origin) => {
      if (cost >= (costs.get(link.id) ?? Infinity)) return;
      costs.set(link.id, cost);
      open.set(link.id, link);
      before.set(link.id, via);
      if (origin) first.set(link.id, origin);
      else first.delete(link.id);
    };
    const leave = (link: Link, at: number, origin?: Origin) => {
      for (const t of link.out) relax(link, t.to, at + (Math.abs(t.angle) > 0.6 ? TURN_COST : 0), origin);
      const back = this.net.links[link.id ^ 1];
      if (back) relax(link, back, at + U_TURN_COST, origin);
    };
    for (const o of origins) {
      const goal = goals.get(o.link.id);
      if (goal !== undefined && goal >= o.s - 4) {
        const cost = o.cost + Math.max(0, goal - o.s) / o.link.speed;
        if (cost < best.cost) best = { cost, chain: [o.link], origin: o };
      }
      leave(o.link, o.cost + (o.link.lanes[0].path.length - o.s) / o.link.speed, o);
    }
    while (open.size) {
      let link: Link | null = null;
      let cost = Infinity;
      for (const l of open.values()) {
        const c = costs.get(l.id)!;
        if (c < cost) [link, cost] = [l, c];
      }
      if (!link || cost >= best.cost) break;
      open.delete(link.id);
      const goal = goals.get(link.id);
      if (goal !== undefined && cost + goal / link.speed < best.cost) best = { cost: cost + goal / link.speed, ...trace(link, before, first) };
      leave(link, cost + link.lanes[0].path.length / link.speed);
    }
    if (!best.origin) return null;
    const end = goals.get(best.chain[best.chain.length - 1].id)!;
    return { path: this.draw(best.chain, best.origin.s, end), seconds: best.cost };
  }

  /** Garis mengikuti lajur yang benar untuk belokan berikutnya. */
  private draw(chain: Link[], start: number, end: number): Path {
    const out: number[] = [];
    const add = (path: Path) => {
      for (let i = 0; i < path.pts.length; i += 2) {
        const n = out.length;
        if (n && Math.hypot(path.pts[i] - out[n - 2], path.pts[i + 1] - out[n - 1]) < 0.05) continue;
        out.push(path.pts[i], path.pts[i + 1]);
      }
    };
    let entry: Lane | null = null;
    chain.forEach((link, i) => {
      const next = chain[i + 1];
      const turn = next && link.out.find((t) => t.to === next);
      const lanes = link.lanes;
      const exit: Lane = turn && turn.angle < -0.6 ? lanes[lanes.length - 1] : turn && Math.abs(turn.angle) <= 0.6 ? (entry ?? lanes[0]) : lanes[0];
      const from = i === 0 ? start : 0;
      const to = i === chain.length - 1 ? Math.max(from + 0.5, end) : exit.path.length;
      add(merge(entry ?? exit, exit, from, to));
      if (!next) return;
      if (turn) {
        const c = this.net.connector(exit, turn);
        add(c.path);
        entry = c.to;
      } else {
        entry = next.lanes[next.lanes.length - 1];
        add(bend(exit.path.at(exit.path.length, point()), entry.path.at(0, point())));
      }
    });
    if (out.length < 4) out.push(out[0] + 0.1, out[1] + 0.1);
    return new Path(Float32Array.from(out));
  }
}

function trace(link: Link, before: Map<number, Link>, first: Map<number, Origin>): { chain: Link[]; origin: Origin } {
  const chain = [link];
  for (let l = link; ; ) {
    const origin = first.get(l.id);
    if (origin) return { chain: [origin.link, ...chain], origin };
    l = before.get(l.id)!;
    chain.unshift(l);
  }
}

/** Pindah lajur perlahan di tengah ruas. */
function merge(a: Lane, b: Lane, from: number, to: number): Path {
  if (a === b) return a.path.slice(from, to);
  const out: number[] = [];
  const p = point();
  const q = point();
  const ratio = b.path.length / a.path.length;
  for (let s = from; ; s = Math.min(to, s + 6)) {
    const t = Math.min(1, Math.max(0, (s - from) / Math.max(1, to - from) / 0.7 - 0.15));
    const k = t * t * (3 - 2 * t);
    a.path.at(s / ratio, p);
    b.path.at(s, q);
    out.push(p.x + (q.x - p.x) * k, p.z + (q.z - p.z) * k);
    if (s >= to) break;
  }
  return new Path(Float32Array.from(out.length < 4 ? [...out, out[0] + 0.1, out[1]] : out));
}
