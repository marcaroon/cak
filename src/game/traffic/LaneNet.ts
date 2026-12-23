import type { GraphFile } from "../geo/mapTypes";
import type { RoadEdge, RoadGraph } from "../geo/roadGraph";
import { distanceToBoundary } from "../core/boundary";
import { bend, Path, type PathPoint } from "./Path";

/** Satu arah perjalanan pada satu ruas jalan. */
export interface Link {
  id: number;
  edge: RoadEdge;
  forward: boolean;
  from: number;
  to: number;
  /** Lajur dari tepi kiri ke kanan. */
  lanes: Lane[];
  /** Kecepatan wajar, m/detik. */
  speed: number;
  /** Tingkat jalan; makin besar makin utama. */
  rank: number;
  out: Turn[];
  /** Ujungnya keluar dari wilayah permainan. */
  exit: boolean;
  /** Buntu: dari sini kendaraan tidak bisa berputar kembali ataupun keluar wilayah. */
  dead: boolean;
}

export interface Lane {
  id: number;
  link: Link;
  index: number;
  /** Jarak lajur dari garis tengah, positif ke kiri. */
  offset: number;
  width: number;
  path: Path;
  /** Lampu merah di lajur ini dan jarak garis hentinya dari awal lajur, urut dari hulu. */
  heads: { head: number; s: number }[];
}

export interface Turn {
  from: Link;
  to: Link;
  /** Sudut belok, positif ke kiri. */
  angle: number;
  node: number;
}

/** Lintasan di dalam persimpangan antara dua lajur. */
export interface Connector {
  id: string;
  node: number;
  from: Lane;
  to: Lane;
  path: Path;
  /** Kecepatan nyaman saat melewatinya. */
  speed: number;
  angle: number;
}

const SPEED: Record<string, number> = { trunk: 12, primary: 10.5, secondary: 9.5, tertiary: 8.5, unclassified: 6.5, residential: 5.5, living_street: 4, primary_link: 7, secondary_link: 7, tertiary_link: 6.5 };
const RANK: Record<string, number> = { trunk: 6, primary: 5, secondary: 4, tertiary: 3, unclassified: 2, residential: 1, living_street: 0, primary_link: 3, secondary_link: 3, tertiary_link: 2 };
const LATERAL_ACCEL = 2.3;

const point = (): PathPoint => ({ x: 0, z: 0, dx: 0, dz: 0 });

/** Jaringan lajur untuk kendaraan lain, dibangun dari graf jalan dan larangan belok OSM. */
export class LaneNet {
  readonly links: (Link | null)[] = [];
  readonly lanes: Lane[] = [];
  /** Jumlah ruas yang bertemu di tiap simpul, tanpa jalan servis. */
  private readonly degree = new Map<number, RoadEdge[]>();
  private readonly connectors = new Map<string, Connector>();
  private readonly conflicts = new Map<string, boolean>();

  constructor(readonly graph: RoadGraph, file: Pick<GraphFile, "restrictions" | "signals">, boundary: [number, number][] = []) {
    const edges = graph.edges.filter((e) => !e.roadClass.startsWith("service"));
    for (const e of edges) {
      for (const n of [e.from, e.to]) {
        const list = this.degree.get(n);
        if (list) list.push(e);
        else this.degree.set(n, [e]);
      }
    }
    for (const e of edges) {
      this.links[e.id * 2] = this.link(e, true);
      if (!e.oneway) this.links[e.id * 2 + 1] = this.link(e, false);
    }
    this.connect(file.restrictions);
    this.findDeadEnds(boundary);
    file.signals.heads.forEach(([, , edge, forward, , x, z, angle], head) => {
      const link = this.links[edge * 2 + (forward ? 0 : 1)];
      const [hx, hz, dx, dz] = [x / 100, z / 100, Math.cos(angle), Math.sin(angle)];
      for (const lane of link?.lanes ?? []) {
        // Titik lajur ini memotong garis henti, yang tegak lurus arah jalan di lampu.
        const p = point();
        const from = lane.path.project(hx, hz).s;
        let s = from;
        for (let i = 0; i < 8; i++) {
          lane.path.at(s, p);
          s = Math.min(lane.path.length, Math.max(0, s - ((p.x - hx) * dx + (p.z - hz) * dz)));
        }
        lane.heads.push({ head, s });
      }
    });
    for (const lane of this.lanes) lane.heads.sort((a, b) => a.s - b.s);
  }

  get all(): Link[] {
    return this.links.filter((l): l is Link => !!l);
  }

  /** Persimpangan sungguhan, bukan sekadar sambungan dua ruas. */
  junction(node: number): boolean {
    return (this.degree.get(node)?.length ?? 0) >= 3;
  }

  private link(edge: RoadEdge, forward: boolean): Link {
    const base = new Path(edge.points);
    const line = forward ? base : base.reversed();
    const link: Link = { id: edge.id * 2 + (forward ? 0 : 1), edge, forward, from: forward ? edge.from : edge.to, to: forward ? edge.to : edge.from, lanes: [], speed: SPEED[edge.roadClass] ?? 7, rank: RANK[edge.roadClass] ?? 1, out: [], exit: false, dead: false };
    const width = edge.width / Math.max(1, edge.lanes);
    const count = edge.oneway ? Math.max(1, edge.lanes) : Math.max(1, Math.floor(edge.lanes / 2));
    const start = this.trim(edge, link.from, line, 0);
    const end = this.trim(edge, link.to, line, line.length);
    for (let i = 0; i < count; i++) {
      // Dua arah memakai paruh kiri; jalan sempit hanya bergeser sedikit dari tengah.
      const offset = edge.oneway ? edge.width / 2 - width * (i + 0.5) : edge.lanes >= 2 ? edge.width / 2 - width * (i + 0.5) : edge.width / 4;
      const lane: Lane = { id: this.lanes.length, link, index: i, offset, width: edge.oneway || edge.lanes >= 2 ? width : edge.width / 2, path: line.offset(offset).slice(start, line.length - end), heads: [] };
      this.lanes.push(lane);
      link.lanes.push(lane);
    }
    return link;
  }

  /** Panjang ujung ruas yang diserahkan ke kurva persimpangan. */
  private trim(edge: RoadEdge, node: number, line: Path, at: number): number {
    const here = line.at(at, point());
    let reach = 0.6;
    for (const o of this.degree.get(node) ?? []) {
      if (o === edge) continue;
      const other = new Path(o.points).at(o.from === node ? 0 : Infinity, point());
      const cross = Math.abs(here.dx * other.dz - here.dz * other.dx);
      reach = Math.max(reach, cross > 0.5 ? o.width / 2 + 1.4 : cross > 0.17 ? 2.6 : 0.6);
    }
    return Math.min(reach, line.length * 0.42);
  }

  private connect(restrictions: GraphFile["restrictions"]): void {
    const leaving = new Map<number, Link[]>();
    for (const l of this.all) {
      const list = leaving.get(l.from);
      if (list) list.push(l);
      else leaving.set(l.from, [l]);
    }
    for (const from of this.all) {
      const a = from.lanes[0].path.at(from.lanes[0].path.length, point());
      const only = restrictions.filter(([kind, way, node]) => kind.startsWith("only") && way === from.edge.way && node === from.to).map((r) => r[3]);
      const banned = restrictions.filter(([kind, way, node]) => kind.startsWith("no_") && kind !== "no_u_turn" && way === from.edge.way && node === from.to).map((r) => r[3]);
      const turns: Turn[] = [];
      for (const to of leaving.get(from.to) ?? []) {
        if (to.edge === from.edge || banned.includes(to.edge.way) || (only.length && !only.includes(to.edge.way))) continue;
        const b = to.lanes[0].path.at(0, point());
        const angle = Math.atan2(a.dz * b.dx - a.dx * b.dz, a.dx * b.dx + a.dz * b.dz);
        turns.push({ from, to, angle, node: from.to });
      }
      // Putaran tajam hanya dipakai bila tidak ada jalan lain.
      const usual = turns.filter((t) => Math.abs(t.angle) < 2.5);
      from.out = usual.length ? usual : turns;
    }
  }

  private findDeadEnds(boundary: [number, number][]): void {
    const { all } = this;
    for (const l of all) {
      if (l.out.length) continue;
      const end = l.lanes[0].path.at(l.lanes[0].path.length, point());
      l.exit = boundary.length > 0 && distanceToBoundary(boundary, end.x, end.z) < 45;
      l.dead = !l.exit;
    }
    for (let changed = true; changed; ) {
      changed = false;
      for (const l of all) {
        if (l.dead || l.exit || l.out.some((t) => !t.to.dead)) continue;
        l.dead = changed = true;
      }
    }
  }

  /** Belokan yang wajar dari lajur ini: kiri dari lajur kiri, kanan dari lajur kanan. */
  choices(lane: Lane): Turn[] {
    const { out, lanes } = lane.link;
    if (out.length < 2 || lanes.length < 2) return out;
    const fit = out.filter((t) => (t.angle > 0.6 ? lane.index === 0 : t.angle < -0.6 ? lane.index === lanes.length - 1 : true));
    return fit.length ? fit : out;
  }

  connector(from: Lane, turn: Turn): Connector {
    const n = from.link.lanes.length;
    const m = turn.to.lanes.length;
    let index = turn.angle > 0.6 ? 0 : turn.angle < -0.6 ? m - 1 : n < 2 ? Math.min(from.index, m - 1) : Math.round((from.index * (m - 1)) / (n - 1));
    index = Math.max(0, Math.min(m - 1, index));
    const to = turn.to.lanes[index];
    const id = `${from.id}>${to.id}`;
    let c = this.connectors.get(id);
    if (!c) {
      const a = from.path.at(from.path.length, point());
      const b = to.path.at(0, point());
      const path = bend(a, b);
      const sharp = Math.abs(turn.angle);
      const radius = sharp < 0.12 ? Infinity : path.length / sharp;
      c = { id, node: turn.node, from, to, path, angle: turn.angle, speed: Math.max(2.6, Math.sqrt(LATERAL_ACCEL * radius)) };
      this.connectors.set(id, c);
    }
    return c;
  }

  /** Dua lintasan persimpangan yang saling memotong atau menyatu. */
  conflict(a: Connector, b: Connector): boolean {
    if (a.from === b.from) return false;
    if (a.to === b.to) return true;
    const key = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
    let hit = this.conflicts.get(key);
    if (hit === undefined) {
      hit = false;
      const p = point();
      const q = point();
      for (let s = 0; !hit && s <= a.path.length; s += 1.2) {
        a.path.at(s, p);
        for (let t = 0; t <= b.path.length; t += 1.2) {
          b.path.at(t, q);
          if (Math.hypot(p.x - q.x, p.z - q.z) < 2.1) {
            hit = true;
            break;
          }
        }
      }
      this.conflicts.set(key, hit);
    }
    return hit;
  }
}
