import { describe, expect, it } from "vitest";
import { distanceToBoundary } from "@/game/core/boundary";
import { FixedStepper } from "@/game/core/FixedStepper";
import { AdaptiveResolution, FrameStats } from "@/game/core/frameStats";
import { interpolate } from "@/game/core/GameSession";
import type { ChunkData } from "@/game/geo/mapTypes";
import { RoadGraph } from "@/game/geo/roadGraph";
import type { Pose } from "@/game/vehicle/VehicleSim";
import { buildChunkGeometry, offsetLine } from "@/game/world/chunkGeometry";
import { chunkDistance, planChunks, type ChunkRect } from "@/game/world/chunkPlan";
import { AD_LAYERS, BANNER_LAYERS, FACADE, FACADE_LAYERS, FURNITURE, LIT, SIGN_LAYERS, SURFACE_LAYERS, SURFACE_TILE } from "@/game/world/layers";
import type { MeshArrays } from "@/game/world/meshBuilder";
import { formatDelta, formatDistance, formatTime } from "@/lib/format";
import { chunk, graphFile, manifest, route } from "./realMap";

const rects: ChunkRect[] = manifest.chunks.map((id) => {
  const [cx, cz] = id.split("_").map(Number);
  const s = manifest.chunkSize;
  return { id, x0: cx * s, z0: cz * s, x1: (cx + 1) * s, z1: (cz + 1) * s };
});

describe("rencana streaming", () => {
  it("memuat chunk tempat mobil berada lebih dahulu", () => {
    const { load, keep } = planChunks(rects, { x: 100, z: 100, vx: 0, vz: 0 }, 400);
    expect(load[0]).toBe("0_0");
    expect(load.every((id) => keep.has(id))).toBe(true);
  });
  it("menyertakan wilayah di depan mobil yang melaju", () => {
    const still = planChunks(rects, { x: 100, z: 100, vx: 0, vz: 0 }, 300).load;
    const moving = planChunks(rects, { x: 100, z: 100, vx: 0, vz: 40 }, 300).load;
    expect(moving.length).toBeGreaterThan(still.length);
    expect(moving).toContain("0_2");
  });
  it("punya jarak lepas yang lebih jauh dari jarak muat agar tidak bolak-balik", () => {
    const at = { x: 100, z: 100, vx: 0, vz: 0 };
    const { load, keep } = planChunks(rects, at, 300);
    expect(keep.size).toBeGreaterThan(load.length);
    for (const r of rects) if (chunkDistance(r, at.x, at.z) < 300) expect(keep.has(r.id)).toBe(true);
  });
});

/** `flags` adalah bit tambahan yang sah pada nomor lapisan, misalnya LIT untuk muka yang menyala malam. */
function checkMesh(m: MeshArrays, layers: number, flags = 0) {
  const count = m.position.length / 3;
  expect(m.position.every(Number.isFinite)).toBe(true);
  expect(m.uv.every(Number.isFinite)).toBe(true);
  expect(m.normal.length).toBe(count * 4);
  expect(m.tint.length).toBe(count * 4);
  for (let i = 3; i < m.tint.length; i += 4) if ((m.tint[i] & ~flags) >= layers) throw new Error(`lapisan ${m.tint[i]} tidak ada`);
  let flipped = 0;
  for (let i = 0; i < m.index.length; i += 3) {
    const [a, b, c] = [m.index[i], m.index[i + 1], m.index[i + 2]];
    if (Math.max(a, b, c) >= count) throw new Error("indeks di luar jangkauan");
    const p = (k: number, o: number) => m.position[k * 3 + o];
    const u = [0, 1, 2].map((o) => p(b, o) - p(a, o));
    const v = [0, 1, 2].map((o) => p(c, o) - p(a, o));
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const area = Math.hypot(...n);
    if (area < 1e-4) continue;
    if ((n[0] * m.normal[a * 4] + n[1] * m.normal[a * 4 + 1] + n[2] * m.normal[a * 4 + 2]) / area / 127 < 0.2) {
      flipped++;
      if (process.env.TELEMETRY) console.log(a, [a, b, c].map((k) => [p(k, 0), p(k, 1), p(k, 2)]), [...m.normal.subarray(a * 4, a * 4 + 4)], m.tint[a * 4 + 3], area);
    }
  }
  // Segitiga yang menghadap ke dalam tidak akan terlihat di layar.
  expect(flipped).toBe(0);
}

describe("geometri chunk asli", () => {
  it.each(["0_0", "-1_-2", "2_-1", "1_1", "0_2"])("chunk %s valid dan semua sisi menghadap ke luar", (id) => {
    const g = buildChunkGeometry(chunk(id), manifest.waterLevel);
    checkMesh(g.surfaces, SURFACE_LAYERS);
    checkMesh(g.buildings, FACADE_LAYERS, LIT);
    expect(g.raised.indices.length % 3).toBe(0);
    expect(g.walls.indices.length).toBeGreaterThan(0);
    expect([...g.trees, ...g.lamps].every((a) => a.length % 5 === 0)).toBe(true);
  });
  it("tulisan papan dan reklame tidak pernah tercermin", () => {
    let checked = 0;
    for (const id of ["0_0", "-1_-2", "2_-1", "1_1", "0_2"]) {
      const { uv, tint, index } = buildChunkGeometry(chunk(id), manifest.waterLevel).buildings;
      for (let i = 0; i < index.length; i += 3) {
        const layer = tint[index[i] * 4 + 3] & ~LIT;
        const written = (layer >= FACADE.sign && layer < FACADE.sign + SIGN_LAYERS) || (layer >= FACADE.ads && layer < FACADE.ads + AD_LAYERS) || (layer >= FACADE.banner && layer < FACADE.banner + BANNER_LAYERS) || (layer >= FACADE.mural && layer < FACADE.paver);
        if (!written) continue;
        const [a, b, c] = [index[i] * 2, index[i + 1] * 2, index[i + 2] * 2];
        // Sudut disusun berlawanan jarum jam dari depan, jadi luas UV yang negatif berarti cermin.
        if ((uv[b] - uv[a]) * (uv[c + 1] - uv[a + 1]) - (uv[c] - uv[a]) * (uv[b + 1] - uv[a + 1]) < 0) throw new Error(`Tulisan tercermin di chunk ${id}, lapisan ${layer}`);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(200);
  });
  it("setiap jenis perabot jalan punya bentuk yang benar dan tiang yang bisa ditabrak", () => {
    const empty: ChunkData = { ...chunk("0_0"), asphalt: { v: [], i: [] }, paving: { v: [], i: [] }, sidewalk: { v: [], i: [] }, ground: { v: [], i: [] }, green: { v: [], i: [] }, water: { v: [], i: [] }, markings: { v: [], i: [] }, yard: { v: [], i: [] }, tactile: { v: [], i: [] }, fences: [], kerbs: [], ramps: [], banks: [], buildings: [], trees: [], lamps: [], signs: [], furniture: [], wires: [], footbridges: [] };
    for (const [name, kind] of Object.entries(FURNITURE)) {
      const g = buildChunkGeometry({ ...empty, furniture: [[1000, 2000, 0.7, kind, 1.6]] }, manifest.waterLevel);
      checkMesh(g.buildings, FACADE_LAYERS, LIT);
      expect(g.buildings.index.length, name).toBeGreaterThan(30);
      expect(g.poles.length, name).toBeGreaterThanOrEqual(4);
      expect(g.vendors.length, name).toBe(kind === FURNITURE.cart ? 2 : 0);
      // Penjual dan pembeli selalu ada di gerobak dan tenda, sejangkauan tangan darinya.
      const trade = kind === FURNITURE.cart || kind === FURNITURE.tent;
      const rest = ({ [FURNITURE.bench]: 1, [FURNITURE.stopSign]: 1, [FURNITURE.shelter]: 2, [FURNITURE.chairs]: 1 } as Record<number, number>)[kind] ?? 0;
      if (!rest) expect(g.posts.length > 0, name).toBe(trade);
      // Di bangku, rambu bus, dan halte orangnya kadang ada, dan selalu ditandai sedang bersantai.
      let people = 0;
      for (let k = 0; k < 12; k++) {
        const { posts } = buildChunkGeometry({ ...empty, furniture: [[1000 + k * 300, 2000, 0.7, kind, 1.6]] }, manifest.waterLevel);
        people += posts.length / 4;
        for (let i = 0; i < posts.length; i += 4) {
          expect(Math.hypot(posts[i] - 10 - k * 3, posts[i + 1] - 20), name).toBeLessThan(2.2);
          expect(posts[i + 3] >> 1, name).toBe(rest);
        }
      }
      expect(people > 0, name).toBe(trade || rest > 0);
      if (rest) expect(people, name).toBeLessThan(36);
      // Benda berada di tempatnya, di atas trotoar, dan tidak lebih lebar dari wajarnya.
      const { position } = g.buildings;
      for (let i = 0; i < position.length; i += 3) {
        expect(Math.hypot(position[i] - 10, position[i + 2] - 20)).toBeLessThan(4.4);
        expect(position[i + 1]).toBeGreaterThan(0);
        expect(position[i + 1]).toBeLessThan(9);
      }
    }
    const wire = buildChunkGeometry({ ...empty, wires: [[0, 0, 3000, 0]] }, manifest.waterLevel);
    checkMesh(wire.buildings, FACADE_LAYERS);
    // Kabel melendut tetapi tetap di atas kendaraan tertinggi.
    for (let i = 1; i < wire.buildings.position.length; i += 3) expect(wire.buildings.position[i]).toBeGreaterThan(5);
  });
  it("ukuran ubin tekstur membagi habis ukuran chunk", () => {
    for (const tile of Object.values(SURFACE_TILE)) expect(manifest.chunkSize % tile).toBe(0);
  });
  it("menggeser garis ke sisi aspal", () => {
    expect(offsetLine([[0, 0], [10, 0]], 1)).toEqual([[0, 1], [10, 1]]);
    const corner = offsetLine([[0, 0], [10, 0], [10, 10]], 1);
    expect(corner[1][0]).toBeCloseTo(9, 6);
    expect(corner[1][1]).toBeCloseTo(1, 6);
  });
});

describe("graf jalan", () => {
  const graph = new RoadGraph(graphFile);
  it("mengenali Jalan Tunjungan di titik awal", () => {
    expect(graph.nearest(manifest.spawn.x, manifest.spawn.z, 30)?.edge.name).toBe("Jalan Tunjungan");
  });
  it("pose pemulihan searah jalan satu arah walau mobil menghadap balik", () => {
    const { x, z, dx, dz } = manifest.spawn;
    const pose = graph.poseOnRoad(x + 6, z, { dx: -dx, dz: -dz })!;
    expect(pose.dx * dx + pose.dz * dz).toBeGreaterThan(0.95);
  });
  it("pose pemulihan selalu berada di dalam badan jalan inti", () => {
    for (const g of route.checkpoints) {
      const pose = graph.poseOnRoad(g.x + 25, g.z - 18, g)!;
      const hit = graph.nearest(pose.x, pose.z, 40)!;
      expect(hit.distance).toBeLessThan(hit.edge.width / 2);
      expect(distanceToBoundary(manifest.boundary, pose.x, pose.z)).toBeGreaterThan(0);
    }
  });
});

describe("langkah tetap", () => {
  it("jumlah langkah mengikuti waktu, bukan jumlah frame", () => {
    for (const fps of [30, 60, 144]) {
      const s = new FixedStepper(1 / 60);
      let n = 0;
      for (let i = 0; i < fps * 2; i++) s.advance(1 / fps, () => n++);
      expect(Math.abs(n - 120)).toBeLessThanOrEqual(1);
    }
  });
  it("jeda panjang tidak menghasilkan lonjakan simulasi", () => {
    const s = new FixedStepper(1 / 60, 5);
    let n = 0;
    s.advance(30, () => n++);
    expect(n).toBe(5);
    s.advance(1 / 60, () => n++);
    expect(n).toBe(6);
  });
});

describe("pembantu", () => {
  it("jarak ke batas bertanda", () => {
    const square: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10]];
    expect(distanceToBoundary(square, 5, 2)).toBeCloseTo(2);
    expect(distanceToBoundary(square, 12, 5)).toBeCloseTo(-2);
  });
  it("interpolasi pose mengambil putaran terpendek", () => {
    const a: Pose = { x: 0, y: 0, z: 0, qx: 0, qy: 0.1, qz: 0, qw: Math.sqrt(0.99) };
    const b: Pose = { x: 2, y: 0, z: 0, qx: 0, qy: -0.1, qz: 0, qw: -Math.sqrt(0.99) };
    const out = { ...a };
    interpolate(a, b, 0.5, out);
    expect(out.x).toBe(1);
    expect(Math.abs(out.qy)).toBeCloseTo(0.1, 6);
  });
  it("resolusi turun saat frame lambat dan tidak bereaksi pada satu lonjakan", () => {
    const steady = new AdaptiveResolution(0.7);
    for (let i = 0; i < 600; i++) steady.update(i === 300 ? 0.2 : 1 / 60);
    expect(steady.scale).toBe(1);
    // Prosesor yang kewalahan: resolusi turun sebentar, ternyata percuma, lalu gambarnya kembali tajam.
    const busy = new AdaptiveResolution(0.5);
    const seen = new Set<number>();
    for (let i = 0; i < 30 * 40; i++) {
      busy.update(0.033);
      seen.add(busy.scale);
    }
    expect(Math.min(...seen)).toBeCloseTo(0.7);
    expect(busy.scale).toBe(1);
    // Kartu grafis yang kewalahan: lebih sedikit piksel memang lebih cepat, jadi dipertahankan.
    const heavy = new AdaptiveResolution(0.5);
    for (let i = 0; i < 30 * 40; i++) heavy.update(Math.max(0.0165, 0.04 * heavy.scale ** 2));
    expect(heavy.scale).toBeLessThan(0.76);
    const slow = new AdaptiveResolution(0.7);
    for (let i = 0; i < 600; i++) slow.update(1 / 32);
    expect(slow.scale).toBe(0.7);
  });
  it("median dan P95", () => {
    const s = new FrameStats();
    for (let i = 1; i <= 100; i++) s.push(i);
    expect(s.summary()).toMatchObject({ medianMs: 51, p95Ms: 96 });
  });
  it("format angka Indonesia", () => {
    expect(formatTime(83.456)).toBe("1:23,46");
    expect(formatTime(59.999)).toBe("1:00,00");
    expect(formatDelta(-1.234)).toBe("−1,23");
    expect(formatDelta(0.5)).toBe("+0,50");
    expect(formatDistance(1540)).toBe("1,5 km");
    expect(formatDistance(148)).toBe("150 m");
  });
});
