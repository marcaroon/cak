import type { RoadEdge } from "../geo/roadGraph";
import type { SidewalkNet, SidewalkSpot } from "./SidewalkNet";

/** Zebra cross: ruas dan jaraknya dari awal ruas, meter. */
export interface Zebra {
  edge: number;
  s: number;
}

/** Yang dilakukan setibanya di titik ini: menyeberang ke `over`, atau berhenti karena sudah sampai. */
export interface Waypoint {
  spot: SidewalkSpot;
  over: SidewalkSpot | null;
}

export interface Journey {
  /** Arah berangkat; bisa berbalik dari arah hadapnya sekarang. */
  start: SidewalkSpot;
  points: Waypoint[];
}

interface Node {
  spot: SidewalkSpot;
  cost: number;
  back: Node | null;
  /** Titik yang menghasilkan simpul ini; null untuk belokan di sudut blok. */
  via: Waypoint | null;
}

/** Menyeberang terasa lebih jauh daripada berjalan, karena harus menunggu. */
const CROSSING = 10;
const LATERAL = 2;

const same = (a: SidewalkSpot, b: SidewalkSpot) => a.edge === b.edge && a.dir * a.side === b.dir * b.side;

/** Jalan selebar ini masih dipotong di mulutnya tanpa zebra cross, seperti mulut gang dan jalan kampung. */
const NARROW = 9;

/** Tempat menyeberang yang kedua ujungnya trotoar biasa, dikelompokkan per ruas: zebra cross, dan mulut jalan kecil di persimpangan. */
export function crossingPlaces(net: SidewalkNet, edges: readonly RoadEdge[], zebras: readonly Zebra[]): Map<number, number[]> {
  const out = new Map<number, number[]>();
  const add = (edge: RoadEdge | undefined, s: number | null) => {
    if (!edge || s === null || !net.length(edge)) return;
    if (net.usable({ edge, dir: 1, side: 1, s }) && net.usable({ edge, dir: 1, side: -1, s })) out.set(edge.id, [...(out.get(edge.id) ?? []), s]);
  };
  for (const { edge, s } of zebras) add(edges[edge], s);
  for (const edge of edges) {
    if (edge.width > NARROW || !net.length(edge)) continue;
    add(edge, net.mouth(edge, true));
    const far = net.mouth(edge, false);
    add(edge, far === null ? null : net.length(edge) - far);
  }
  return out;
}

/**
 * Jalan terpendek menyusuri trotoar dari `from` ke dekat (x, z), lewat sudut blok
 * dan tempat menyeberang. Null bila tidak terjangkau dalam `most` meter.
 */
export function journey(net: SidewalkNet, crossings: ReadonlyMap<number, readonly number[]>, from: SidewalkSpot, x: number, z: number, most = 520): Journey | null {
  const goal = net.beside(x, z);
  if (!goal) return null;
  const open: Node[] = [];
  const push = (spot: SidewalkSpot, cost: number, back: Node | null, via: Waypoint | null) => {
    if (cost <= most) open.push({ spot, cost, back, via });
  };
  push(from, 0, null, null);
  push(net.turnBack(from, from.s), 1, null, null);
  const done = new Set<string>();
  while (open.length) {
    let pick = 0;
    for (let i = 1; i < open.length; i++) if (open[i].cost < open[pick].cost) pick = i;
    const node = open.splice(pick, 1)[0];
    if (node.via && !node.via.over) {
      const points: Waypoint[] = [];
      let first = node;
      for (let n: Node | null = node; n; n = n.back) {
        if (n.via) points.unshift(n.via);
        first = n;
      }
      return { start: first.spot, points };
    }
    const { spot } = node;
    const key = `${spot.edge.id}:${spot.dir}:${spot.side}:${Math.round(spot.s)}`;
    if (done.has(key)) continue;
    done.add(key);
    const total = net.length(spot.edge);
    const along = (s: number) => (spot.dir > 0 ? s : total - s);
    if (same(spot, goal)) {
      const s = goal.dir === spot.dir ? goal.s : total - goal.s;
      const via = { spot: { ...spot, s }, over: null };
      if (s >= spot.s - 0.5) push(via.spot, node.cost + Math.max(0, s - spot.s), node, via);
    }
    for (const at of crossings.get(spot.edge.id) ?? []) {
      const s = along(at);
      if (s < spot.s) continue;
      const cost = node.cost + s - spot.s + CROSSING;
      const over: SidewalkSpot = { edge: spot.edge, dir: spot.dir, side: -spot.side as 1 | -1, s };
      const here = { ...spot, s };
      push(over, cost, node, { spot: here, over });
      const back = net.turnBack(over, s);
      push(back, cost, node, { spot: here, over: back });
    }
    const { cut, next } = net.corner(spot, LATERAL);
    // Ujung buntu mengembalikan orangnya ke jalan yang sama; itu bukan jalan maju.
    if (total - cut >= spot.s - 1 && next.edge !== spot.edge) push(next, node.cost + Math.max(0, total - cut - spot.s), node, null);
  }
  return null;
}
