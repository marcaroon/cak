import type { GraphFile } from "../geo/mapTypes";
import type { RoadGraph } from "../geo/roadGraph";
import type { Post, PostRole } from "./citizen";
import type { Destination, Moment } from "./routine";
import type { SidewalkNet } from "./SidewalkNet";

interface Workplace extends Post {
  role: PostRole;
  /** Jam kerja. */
  from: number;
  to: number;
}

/** Motor parkir dianggap satu kelompok bila sedekat ini, dan pantas dijaga bila sebanyak ini. */
const ROW = { gap: 1.6, least: 4 };
/** Dua juru parkir, atau dua pangkalan ojek, tidak lebih dekat dari ini. */
const APART = { parking: 55, ojek: 70, guard: 30 };
/** Pengemudi ojek mangkal di dekat tempat yang ramai sejauh ini. */
const BUSY = 75;

/** Banyaknya pekerja dibanding penjual kaki lima yang diizinkan kualitas grafis. */
export const STAFF = 0.5;

const CUSTOM = /pasar|mall?|plaza|electronic|siola|hotel|warung|toffee/i;

/**
 * Tempat orang bekerja, dibaca dari data peta: juru parkir dari jajaran motor di
 * tepi trotoar, satpam dari hotel dan kantor, dan pangkalan ojek dari motor yang
 * diparkir di dekat pasar, hotel, dan tempat makan. Peta yang diperluas ikut terisi sendiri.
 */
export function workplaces(file: GraphFile, graph: RoadGraph, net: SidewalkNet, places: readonly Destination[]): Workplace[] {
  const out: Workplace[] = [];
  const spaced = (role: keyof typeof APART, x: number, z: number) => !out.some((w) => w.role === role && Math.hypot(w.x - x, w.z - z) < APART[role]);

  const bikes = file.parked.filter(([kind]) => kind === "motor").map(([, x, z]) => ({ x: x / 100, z: z / 100 }));
  const cells = new Map<string, number[]>();
  const cell = (x: number, z: number) => `${Math.floor(x / 4)},${Math.floor(z / 4)}`;
  bikes.forEach((b, i) => cells.set(cell(b.x, b.z), [...(cells.get(cell(b.x, b.z)) ?? []), i]));
  const seen = new Set<number>();
  for (let i = 0; i < bikes.length; i++) {
    if (seen.has(i)) continue;
    seen.add(i);
    const row = [bikes[i]];
    for (let k = 0; k < row.length; k++) {
      for (let dx = -4; dx <= 4; dx += 4) for (let dz = -4; dz <= 4; dz += 4) for (const j of cells.get(cell(row[k].x + dx, row[k].z + dz)) ?? []) {
        if (seen.has(j) || Math.hypot(bikes[j].x - row[k].x, bikes[j].z - row[k].z) > ROW.gap) continue;
        seen.add(j);
        row.push(bikes[j]);
      }
    }
    if (row.length < ROW.least) continue;
    const [x, z] = [row.reduce((n, b) => n + b.x, 0) / row.length, row.reduce((n, b) => n + b.z, 0) / row.length];
    const hit = graph.nearest(x, z, 14, (e) => e.core && net.length(e) > 0);
    // Hanya jajaran di tepi trotoar; motor di halaman dijaga pemiliknya.
    if (!hit || Math.abs(hit.distance - hit.edge.width / 2 - 1) > 0.7) continue;
    const side = hit.left >= 0 ? 1 : -1;
    const along = row.map((b) => (b.x - hit.x) * hit.dx + (b.z - hit.z) * hit.dz);
    const place = (s: number, off: number) => ({ x: hit.x + hit.dx * s + hit.dz * side * (hit.edge.width / 2 + off), z: hit.z + hit.dz * s - hit.dx * side * (hit.edge.width / 2 + off) });
    // Menghadap jalan, membelakangi gedung.
    const yaw = Math.atan2(-hit.dz * side, hit.dx * side);
    const key = `${Math.round(x * 10)}_${Math.round(z * 10)}`;
    const busy = places.some((p) => CUSTOM.test(p.name) && Math.hypot(p.x - x, p.z - z) < BUSY);
    if (busy && spaced("ojek", x, z)) {
      const from = Math.min(...along) - 0.75;
      for (const [n, s, off] of [[0, from, 1.15], [1, from - 0.95, 1.35]] as const) {
        const at = place(s, off);
        // Dua pengemudi berhadapan supaya bisa mengobrol sambil menunggu.
        out.push({ key: `ojek/${key}/${n}`, ...at, yaw: yaw + (n ? -0.9 : 0.9), seat: false, role: "ojek", from: 5.5, to: 23 });
      }
    } else if (spaced("parking", x, z)) out.push({ key: `parkir/${key}`, ...place(Math.max(...along) + 0.95, 0.75), yaw, seat: false, role: "parking", from: 7, to: 22 });
  }

  for (const p of places) {
    if (p.kind !== "hotel" && p.kind !== "office" && p.kind !== "public" && !/mall?|plaza|electronic|siola/i.test(p.name)) continue;
    const spot = net.beside(p.x, p.z);
    if (!spot || !spaced("guard", p.x, p.z)) continue;
    const at = net.at(spot, spot.s, net.lateral(spot.edge)[1] + 0.1, { x: 0, z: 0, dx: 0, dz: 0 });
    // Gedung yang jauh dari trotoar dijaga di posnya sendiri, bukan di pinggir jalan.
    if (Math.hypot(at.x - p.x, at.z - p.z) > 45) continue;
    out.push({ key: `satpam/${p.name}`, x: at.x, z: at.z, yaw: Math.atan2(-at.dz * spot.side, at.dx * spot.side), seat: false, role: "guard", from: 0, to: 24 });
  }
  return out;
}

/**
 * Peran orang di tempat jualan, dari letaknya terhadap gerobak. `role` undefined
 * untuk bangku taman, dan null untuk tempat berdiri pembeli: antreannya diisi stalls.ts.
 */
export function roleAt(x: number, z: number, seat: boolean, idle: number, carts: Iterable<{ x: number; z: number }>): PostRole | null | undefined {
  if (idle) return idle === 2 ? "stop" : undefined;
  let near = Infinity;
  for (const cart of carts) near = Math.min(near, Math.hypot(cart.x - x, cart.z - z));
  if (seat) return near < 1.5 ? "guest" : "diner";
  return near < 0.9 ? "seller" : near < 1.6 ? null : "cook";
}

/** Yang sedang bekerja di sekitar titik ini, terdekat lebih dulu; pengemudi ojek berteduh saat hujan. */
export function onDuty(all: readonly Workplace[], x: number, z: number, range: number, most: number, { hour, rain }: Moment): Post[] {
  return all.map((w) => ({ w, d: Math.hypot(w.x - x, w.z - z) })).filter(({ w, d }) => d < range && !(rain > 0.25 && w.role === "ojek") && hour >= w.from && hour < w.to).sort((a, b) => a.d - b.d).slice(0, most).map(({ w }) => w);
}
