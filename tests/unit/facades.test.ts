import { readFileSync } from "node:fs";
import { join } from "node:path";
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { unpackModel } from "@/game/core/modelPack";
import { RoadGraph } from "@/game/geo/roadGraph";
import { buildChunkGeometry } from "@/game/world/chunkGeometry";
import type { CityLight } from "@/game/world/CityLight";
import { Landmarks } from "@/game/world/Landmarks";
import type { Visibility } from "@/game/world/Visibility";
import { chunk, createCity, graphFile, manifest } from "./realMap";

interface Gltf {
  nodes: { name: string; mesh: number }[];
  materials: { name: string }[];
  meshes: { primitives: { attributes: Record<string, number>; indices: number; material: number }[] }[];
  accessors: { bufferView: number; count: number }[];
  bufferViews: { byteOffset: number; byteLength: number }[];
}

const file = Buffer.from(unpackModel(readFileSync(join(process.cwd(), "public", "models", "tunjungan.glb"))));
const size = file.readUInt32LE(12);
const gltf = JSON.parse(file.subarray(20, 20 + size).toString("utf8")) as Gltf;
const blob = file.subarray(28 + size);

/** Titik satu fasad di koordinat kota: x, y, z berurutan. */
function points(name: string): number[] {
  const [x, z] = manifest.facades[name];
  const out: number[] = [];
  for (const { attributes } of gltf.meshes[gltf.nodes.find((n) => n.name === name)!.mesh].primitives) {
    const { bufferView, count } = gltf.accessors[attributes.POSITION];
    const { byteOffset } = gltf.bufferViews[bufferView];
    for (let i = 0; i < count; i++) {
      const at = byteOffset + i * 12;
      out.push(blob.readFloatLE(at) + x, blob.readFloatLE(at + 4), blob.readFloatLE(at + 8) + z);
    }
  }
  return out;
}

const names = Object.keys(manifest.facades);
const buildings = manifest.chunks.flatMap((id) => {
  const { origin, buildings } = chunk(id);
  return buildings.map((b) => ({ ...b, origin }));
});
const graph = new RoadGraph(graphFile);

describe("fasad khas Tunjungan", () => {
  it("punya satu model untuk setiap fasad di peta, tanpa sisa", () => {
    expect(names.length).toBeGreaterThanOrEqual(5);
    expect(gltf.nodes.map((n) => n.name).sort()).toEqual([...names].sort());
    const known = new Set(["plaster", "brick", "tile", "granite", "glass", "lamp"]);
    for (const m of gltf.materials) expect(known.has(m.name)).toBe(true);
    for (const { primitives } of gltf.meshes) for (const p of primitives) expect(p.attributes.COLOR_0).toBeDefined();
    expect(file.length).toBeLessThan(4_000_000);
  });

  it.each(names)("%s berdiri di atas denahnya sendiri", (name) => {
    const b = buildings.find((o) => o.lm === name)!;
    expect(b.s).toBe(5);
    const xs = b.v.filter((_, i) => i % 2 === 0).map((v) => v / 100 + b.origin[0]);
    const zs = b.v.filter((_, i) => i % 2 === 1).map((v) => v / 100 + b.origin[1]);
    const p = points(name);
    let top = 0;
    // Atap dan lis boleh menjorok; Monumen Pers juga menutup gedung tetangganya.
    const margin = name === "monumen_pers" ? 16 : 2.2;
    for (let i = 0; i < p.length; i += 3) {
      expect(p[i + 1]).toBeGreaterThan(-0.05);
      top = Math.max(top, p[i + 1]);
      if (p[i] < Math.min(...xs) - margin || p[i] > Math.max(...xs) + margin || p[i + 2] < Math.min(...zs) - margin || p[i + 2] > Math.max(...zs) + margin)
        throw new Error(`${name} keluar dari denah di ${p.slice(i, i + 3).map((v) => v.toFixed(1))}`);
    }
    expect(top).toBeGreaterThanOrEqual(b.h / 100 - 0.01);
    expect(top).toBeLessThan(b.h / 100 + 17);
  });

  it("tidak menjorok ke badan jalan setinggi kendaraan", () => {
    const seen = new Set<string>();
    for (const name of names) {
      const p = points(name);
      for (let i = 0; i < p.length; i += 3) {
        if (p[i + 1] > 4.5) continue;
        const key = `${Math.round(p[i] * 4)},${Math.round(p[i + 2] * 4)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const hit = graph.nearest(p[i], p[i + 2], 30, (e) => !e.roadClass.startsWith("service"));
        if (hit && hit.distance < hit.edge.width / 2) throw new Error(`${name} menutup ${hit.edge.name} di ${p.slice(i, i + 3).map((v) => v.toFixed(1))}`);
      }
    }
    expect(seen.size).toBeGreaterThan(500);
  });

  it("bisa dilewati di bawah jembatan taman, tetapi tidak menembus gedungnya", async () => {
    const [x, z] = manifest.facades.taman_gantung;
    const road = graph.nearest(x, z, 30, (e) => e.name === "Jalan Tunjungan")!;
    const city = await createCity();
    city.ensure(road.x, road.z);
    city.world.step();
    const { dx, dz } = road;
    const ray = (ox: number, oz: number, ux: number, uz: number, reach: number) => city.world.castRay(new RAPIER.Ray({ x: ox, y: 1.2, z: oz }, { x: ux, y: 0, z: uz }), reach, true);
    for (const side of [-4, 0, 4]) expect(ray(road.x - dx * 30 - dz * side, road.z - dz * 30 + dx * side, dx, dz, 60)).toBeNull();
    const varna = manifest.facades.varna;
    const near = graph.nearest(varna[0], varna[1], 60, (e) => e.name === "Jalan Tunjungan")!;
    city.ensure(near.x, near.z);
    city.world.step();
    const far = Math.hypot(varna[0] - near.x, varna[1] - near.z);
    expect(ray(near.x, near.z, (varna[0] - near.x) / far, (varna[1] - near.z) / far, far)).not.toBeNull();
  });

  it("menutup pandangan hanya bila dindingnya memang tertutup", () => {
    for (const b of buildings.filter((o) => o.s === 5)) if (b.o) expect(b.m ?? 0).toBe(0);
    expect(buildings.find((b) => b.lm === "locaahands")!.o).toBeUndefined();
    expect(buildings.find((b) => b.lm === "taman_gantung")!.o).toBeUndefined();
    const data = chunk("0_1");
    const varna = data.buildings.find((b) => b.lm === "varna")!;
    const alone = buildChunkGeometry({ ...data, buildings: [varna] }, manifest.waterLevel);
    expect(alone.occluders.length / 5).toBeGreaterThanOrEqual(6);
    expect(alone.shops.length).toBeGreaterThan(0);
    const open = buildChunkGeometry({ ...data, buildings: [{ ...varna, o: undefined }] }, manifest.waterLevel);
    expect(open.occluders.length).toBe(0);
  });

  it("hanya digambar bila terlihat atau bayangannya diperlukan", () => {
    const block = (name: string) => {
      const group = new THREE.Group();
      group.name = name;
      group.add(new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), new THREE.MeshStandardMaterial({ name: "glass" })));
      return group;
    };
    const facades = new THREE.Group();
    facades.add(block("varna"), block("tidak_ada_di_peta"));
    const city = { apply: () => {} } as unknown as CityLight;
    const all = new Landmarks({ landmarks: { siola: block("siola") }, facades }, manifest, city);
    expect(all.group.children).toHaveLength(2);
    expect(all.places.map((p) => p.id)).toEqual(["siola"]);
    const [siola, varna] = all.group.children;
    const shadow = (o: THREE.Object3D) => (o.children[0] as THREE.Mesh).castShadow;
    const look = (seen: boolean) => ({ box: () => seen }) as unknown as Visibility;
    const [x, z] = manifest.facades.varna;
    all.cull(look(false), x, z, 0);
    expect([siola.visible, varna.visible, all.drawn]).toEqual([false, false, 0]);
    // Tersembunyi tetapi dekat: bayangannya tetap ada. Yang jauh tidak digambar sama sekali.
    all.cull(look(false), x, z, 55);
    expect([siola.visible, varna.visible, shadow(varna), all.drawn]).toEqual([false, true, true, 0]);
    all.cull(look(true), x, z, 55);
    expect([siola.visible, shadow(siola), all.drawn]).toEqual([true, false, 2]);
  });

  it("tempat khas yang menyusul baru ditaruh sesudah shadernya siap", async () => {
    const icons = new THREE.Group();
    for (const name of ["grahadi", "tidak_ada_di_peta"]) {
      const spot = new THREE.Group();
      spot.name = name;
      spot.add(new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), new THREE.MeshStandardMaterial({ name: "plaster" })));
      icons.add(spot);
    }
    const lit: THREE.Object3D[] = [];
    const city = { apply: (o: THREE.Object3D) => lit.push(o) } as unknown as CityLight;
    const all = new Landmarks({ landmarks: {}, facades: new THREE.Group() }, manifest, city);
    let shown = -1;
    await all.add(icons, async (models) => {
      // Bahan harus sudah lengkap saat shadernya disusun.
      expect(lit).toContain(models);
      shown = all.group.children.length;
    });
    expect(shown).toBe(0);
    expect(all.group.children.map((o) => o.name)).toEqual(["grahadi"]);
    const [x, z] = manifest.icons.grahadi;
    all.cull({ box: () => true } as unknown as Visibility, x, z, 55);
    expect([all.group.children[0].position.toArray(), all.drawn]).toEqual([[x, 0, z], 1]);
  });
});
