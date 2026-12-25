import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { unpackModel } from "@/game/core/modelPack";
import { RoadGraph } from "@/game/geo/roadGraph";
import { buildChunkGeometry } from "@/game/world/chunkGeometry";
import { buildDistantSkyline } from "@/game/world/distantSkyline";
import { FACADE, FACADE_LAYERS, FENCE, LIT, PUBLIC_SIGN_LAYERS, PUBLIC_SIGNS_PER_LAYER } from "@/game/world/layers";
import { innermost, PUBLIC_SIGNS } from "@/game/world/publicForms";
import { chunk, graphFile, manifest } from "./realMap";

interface Gltf {
  nodes: { name: string; mesh: number }[];
  materials: { name: string }[];
  meshes: { primitives: { attributes: Record<string, number> }[] }[];
  accessors: { bufferView: number; count: number }[];
  bufferViews: { byteOffset: number }[];
}

const file = Buffer.from(unpackModel(readFileSync(join(process.cwd(), "public", "models", "khas.glb"))));
const size = file.readUInt32LE(12);
const gltf = JSON.parse(file.subarray(20, 20 + size).toString("utf8")) as Gltf;
const blob = file.subarray(28 + size);
const names = Object.keys(manifest.icons);
const buildings = manifest.chunks.flatMap((id) => {
  const { origin, buildings } = chunk(id);
  return buildings.map((b) => ({ ...b, origin, chunk: id }));
});

function points(name: string): number[] {
  const [x, z] = manifest.icons[name];
  const out: number[] = [];
  for (const { attributes } of gltf.meshes[gltf.nodes.find((n) => n.name === name)!.mesh].primitives) {
    const { bufferView, count } = gltf.accessors[attributes.POSITION];
    const from = gltf.bufferViews[bufferView].byteOffset;
    for (let i = 0; i < count; i++) out.push(blob.readFloatLE(from + i * 12) + x, blob.readFloatLE(from + i * 12 + 4), blob.readFloatLE(from + i * 12 + 8) + z);
  }
  return out;
}

describe("tempat khas kota", () => {
  it("punya satu model untuk setiap tempat di peta, tanpa sisa", () => {
    expect(names.length).toBeGreaterThanOrEqual(6);
    expect(gltf.nodes.map((n) => n.name).sort()).toEqual([...names].sort());
    const known = new Set(["plaster", "brick", "tile", "granite", "glass", "lamp"]);
    for (const m of gltf.materials) expect(known.has(m.name)).toBe(true);
    for (const { primitives } of gltf.meshes) for (const p of primitives) expect(p.attributes.COLOR_0).toBeDefined();
    expect(file.length).toBeLessThan(8_000_000);
  });

  it.each(names)("%s menutup denahnya dan setinggi datanya", (name) => {
    const b = buildings.find((o) => o.lm === name)!;
    expect(b.s).toBe(5);
    const side = (values: number[], k: number) => [Math.min, Math.max].map((f) => f(...values.filter((_, i) => i % 2 === k).map((v) => v / 100 + b.origin[k])));
    const [[x0, x1], [z0, z1]] = [side(b.v, 0), side(b.v, 1)];
    const p = points(name);
    const box = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < p.length; i++) {
      const k = i % 3;
      box[k * 2] = Math.min(box[k * 2], p[i]);
      box[k * 2 + 1] = Math.max(box[k * 2 + 1], p[i]);
    }
    expect(box[2]).toBeGreaterThan(-0.05);
    // Tiang bendera dan kolam berdiri di halaman, jadi modelnya boleh lebih luas daripada denahnya, tidak lebih sempit.
    expect(box[0]).toBeLessThan(x0 + 1.5);
    expect(box[1]).toBeGreaterThan(x1 - 1.5);
    expect(box[4]).toBeLessThan(z0 + 1.5);
    expect(box[5]).toBeGreaterThan(z1 - 1.5);
    expect(box[3]).toBeGreaterThanOrEqual(b.h / 100 - 0.01);
  });

  it("tidak menjorok ke badan jalan setinggi kendaraan", () => {
    const graph = new RoadGraph(graphFile);
    const seen = new Set<string>();
    for (const name of names) {
      const p = points(name);
      for (let i = 0; i < p.length; i += 3) {
        if (p[i + 1] > 4.5) continue;
        const key = `${Math.round(p[i] * 2)},${Math.round(p[i + 2] * 2)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const hit = graph.nearest(p[i], p[i + 2], 30, (e) => !e.roadClass.startsWith("service"));
        if (hit && hit.distance < hit.edge.width / 2) throw new Error(`${name} menutup ${hit.edge.name} di ${p.slice(i, i + 3).map((v) => v.toFixed(1))}`);
      }
    }
    expect(seen.size).toBeGreaterThan(500);
  });

  it("menara Tunjungan Plaza setinggi aslinya", () => {
    const p = points("tunjungan_plaza");
    const near = (x: number, z: number) => {
      let top = 0;
      for (let i = 0; i < p.length; i += 3) if (Math.hypot(p[i] - x, p[i + 2] - z) < 34) top = Math.max(top, p[i + 1]);
      return top;
    };
    for (const [x, z, height] of [[300, 626, 201], [90, 646, 198.2], [146, 589, 171.7]]) {
      expect(near(x, z)).toBeGreaterThanOrEqual(height);
      expect(near(x, z)).toBeLessThan(height + 9);
    }
  });
});

describe("tinggi dan kegunaan gedung", () => {
  it("kurang dari sepuluh persen gedung yang tingginya hanya taksiran", () => {
    expect(buildings.filter((b) => b.e).length / buildings.length).toBeLessThan(0.1);
  });

  it("garis langit memuat semua gedung tinggi, di tempat dan setinggi gedung aslinya", () => {
    expect(manifest.skyline.length).toBeGreaterThan(60);
    for (const s of manifest.skyline) {
      const b = buildings.find((o) => o.id === s.id)!;
      expect(b.h).toBe(s.h);
      expect(Math.abs(b.v[0] / 100 + b.origin[0] - s.v[0] / 100)).toBeLessThan(0.02);
    }
    const { position, tint, index } = buildDistantSkyline(manifest.skyline);
    expect(position.every(Number.isFinite)).toBe(true);
    for (let i = 3; i < tint.length; i += 4) expect(tint[i]).toBeLessThan(FACADE_LAYERS);
    expect(index.length / 3).toBeLessThan(20_000);
  });

  it("setiap jenis gedung umum di peta punya bentuk tambahan yang sah", () => {
    expect(PUBLIC_SIGNS.length).toBe(PUBLIC_SIGN_LAYERS * PUBLIC_SIGNS_PER_LAYER);
    const uses = new Set(buildings.flatMap((b) => (b.u ? [b.u[0]] : [])));
    expect(uses.size).toBeGreaterThanOrEqual(8);
    for (const use of uses) {
      const b = buildings.find((o) => o.u?.[0] === use && o.u[1] === 1)!;
      const only = (list: typeof b[]) => buildChunkGeometry({ ...chunk(b.chunk), buildings: list }, manifest.waterLevel).buildings;
      const dressed = only([b]);
      const bare = only([{ ...b, u: undefined }]);
      const signs = (m: typeof bare) => m.tint.filter((v, i) => i % 4 === 3 && (v & ~LIT) >= FACADE.publicSign && (v & ~LIT) < FACADE.publicSign + PUBLIC_SIGN_LAYERS).length;
      expect(signs(bare), use).toBe(0);
      expect(signs(dressed), use).toBeGreaterThan(0);
    }
  });

  it("kubah berdiri di dalam denahnya", () => {
    const [x, z, room] = innermost({ v: [0, 0, 1000, 0, 1000, 400, 400, 400, 400, 1000, 0, 1000], r: [6] } as never);
    expect(room).toBeGreaterThan(1.5);
    expect(x < 4 || z < 4).toBe(true);
  });

  it("halaman Grahadi dan Taman Surya berpagar dan gerbangnya terbuka", () => {
    const fences = manifest.chunks.flatMap((id) => chunk(id).fences.filter((f) => f[0] === FENCE.palace).map((f) => ({ f, origin: chunk(id).origin })));
    expect(fences.length).toBeGreaterThan(6);
    const near = (key: string) => fences.filter(({ f, origin }) => Math.hypot(f[2] / 100 + origin[0] - manifest.icons[key][0], f[3] / 100 + origin[1] - manifest.icons[key][1]) < 200);
    for (const key of ["grahadi", "balai_kota"]) expect(near(key).length, key).toBeGreaterThan(2);
  });
});
