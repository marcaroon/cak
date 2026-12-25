import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { RoadGraph } from "@/game/geo/roadGraph";
import { CELL, partition, readCells } from "@/game/world/cells";
import { FENCE } from "@/game/world/layers";
import { buildChunkGeometry } from "@/game/world/chunkGeometry";
import { Visibility } from "@/game/world/Visibility";
import { chunk, graphFile, manifest } from "./realMap";

function cameraAt(x: number, y: number, z: number, dx: number, dz: number, pitch = -0.05): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.25, 900);
  camera.position.set(x, y, z);
  const n = Math.hypot(dx, dz);
  camera.lookAt(x + dx / n, y + pitch, z + dz / n);
  camera.updateMatrixWorld(true);
  return camera;
}

/** Tembok selebar 40 m di z = 50 yang menghadap kamera di titik asal. */
const wall = (top: number) => Float32Array.from([-20, 50, 20, 50, top]);

describe("yang terlihat kamera", () => {
  it("menyembunyikan yang di belakang, di samping, dan di balik tembok", () => {
    const view = new Visibility();
    view.begin(cameraAt(0, 2, 0, 0, 1));
    view.addWalls(wall(10), 0, 0);
    view.finish();
    expect(view.disc(0, 30, 2, 5)).toBe(true);
    expect(view.disc(0, 90, 2, 5)).toBe(false);
    // Puncaknya menyembul di atas tembok.
    expect(view.disc(0, 90, 2, 30)).toBe(true);
    // Keluar dari ujung tembok.
    expect(view.disc(40, 90, 8, 5)).toBe(true);
    expect(view.disc(0, -30, 2, 5)).toBe(false);
    expect(view.disc(90, 30, 2, 5)).toBe(false);
    expect(view.box(-10, 70, 10, 90, 8)).toBe(false);
    expect(view.box(-10, 40, 10, 90, 8)).toBe(true);
    expect(view.box(-10, -90, 10, -70, 8)).toBe(false);
    // Kamera berada di dalam kotak.
    expect(view.box(-10, -10, 10, 10, 8)).toBe(true);
  });

  it("punggung tembok tidak menutupi, dan kamera yang menunduk curam menampilkan semuanya", () => {
    const view = new Visibility();
    view.begin(cameraAt(0, 2, 0, 0, 1));
    view.addWalls(Float32Array.from([20, 50, -20, 50, 10]), 0, 0);
    view.finish();
    expect(view.disc(0, 90, 2, 5)).toBe(true);
    view.begin(cameraAt(0, 60, 0, 0, 1, -8));
    view.addWalls(wall(10), 0, 0);
    view.finish();
    expect(view.disc(0, 90, 2, 5)).toBe(true);
  });
});

describe("petak kota", () => {
  it("memuat setiap segitiga tepat sekali di dalam kotaknya", () => {
    const data = chunk("0_0");
    const g = buildChunkGeometry(data, manifest.waterLevel);
    for (const [mesh, cells] of [[g.surfaces, g.surfaceCells], [g.buildings, g.buildingCells]] as const) {
      let next = 0;
      for (const c of readCells(cells)) {
        expect(c.start).toBe(next);
        next += c.count;
        for (let i = c.start; i < c.start + c.count; i++) {
          const v = mesh.index[i] * 3;
          if (mesh.position[v] < c.x0 || mesh.position[v] > c.x1 || mesh.position[v + 2] < c.z0 || mesh.position[v + 2] > c.z1 || mesh.position[v + 1] > c.y1) throw new Error("segitiga keluar dari petaknya");
        }
      }
      expect(next).toBe(mesh.index.length);
    }
    // Tersusun ulang, bukan berubah: jumlah tiap titik tetap sama.
    const copy = { ...g.surfaces, index: g.surfaces.index.slice() };
    partition(copy);
    expect([...copy.index].sort((a, b) => a - b)).toEqual([...g.surfaces.index].sort((a, b) => a - b));
    expect(CELL * 4).toBe(manifest.chunkSize);
  });

  it("menaruh benda kecil di ujung petak, sehingga gedung tetap utuh saat dilihat dari jauh", () => {
    const data = chunk("0_-1");
    const sum = (d: ReturnType<typeof chunk>) => {
      let [all, coarse] = [0, 0];
      for (const c of readCells(buildChunkGeometry(d, manifest.waterLevel).buildingCells)) {
        expect(c.coarse).toBeLessThanOrEqual(c.count);
        all += c.count;
        coarse += c.coarse;
      }
      return { all, coarse };
    };
    const bare = { ...data, furniture: [], fences: [] };
    const plain = sum(bare);
    expect(plain.coarse).toBe(plain.all);
    // Deretan pot hilang seluruhnya dari jauh; tembok dan seng tidak.
    const strips = (kinds: number[]) => sum({ ...bare, fences: data.fences.filter((f) => kinds.includes(f[0])) });
    const [pots, walls] = [strips([FENCE.plants]), strips([FENCE.wall, FENCE.zinc])];
    expect(pots.all).toBeGreaterThan(plain.all);
    expect(pots.coarse).toBe(plain.all);
    expect(walls.all).toBeGreaterThan(plain.all);
    expect(walls.coarse).toBe(walls.all);
    const whole = sum(data);
    expect(whole.coarse / whole.all).toBeLessThan(0.6);
  });

  it("tidak pernah menyembunyikan gedung yang terlihat dari jalan, dan benar-benar menghemat", () => {
    const near = manifest.chunks.filter((id) => id.split("_").every((n) => Math.abs(Number(n)) <= 2));
    const built = near.map((id) => buildChunkGeometry(chunk(id), manifest.waterLevel));
    const patches = built.flatMap((g) => [...readCells(g.buildingCells)].map((c) => ({ x0: c.x0 + g.origin[0], z0: c.z0 + g.origin[1], x1: c.x1 + g.origin[0], z1: c.z1 + g.origin[1], top: c.y1 })));
    // Gedung khas digambar oleh modelnya, disaring dengan satu kotak yang memuat gedung dan menaranya.
    const khas = new Map<string, (typeof patches)[number]>();
    for (const id of near) {
      const { origin: [ox, oz], buildings } = chunk(id);
      for (const b of buildings) {
        if (b.s !== 5) continue;
        const [xs, zs] = [0, 1].map((k) => b.v.filter((_, i) => i % 2 === k).map((v) => v / 100 + (k ? oz : ox)));
        const key = b.id.split("^")[0];
        const box = khas.get(key) ?? { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity, top: 0 };
        khas.set(key, { x0: Math.min(box.x0, ...xs), z0: Math.min(box.z0, ...zs), x1: Math.max(box.x1, ...xs), z1: Math.max(box.z1, ...zs), top: Math.max(box.top, b.h / 100) });
      }
    }
    patches.push(...khas.values());
    // Satu array datar, lima angka per tembok: dilewati seluruhnya oleh tiap sinar.
    const walls = new Float64Array(built.reduce((n, g) => n + g.occluders.length, 0));
    let at = 0;
    for (const { occluders: o, origin } of built) for (let i = 0; i < o.length; i++) walls[at++] = o[i] + (i % 5 === 4 ? 0 : origin[(i % 5) % 2]);
    const graph = new RoadGraph(graphFile);
    const view = new Visibility();
    let checked = 0;
    let wrong = 0;
    let shown = 0;
    let framed = 0;
    for (let n = 0; n < 24; n++) {
      const pose = graph.poseOnRoad(((n * 97) % 560) - 280, ((n * 211) % 560) - 280)!;
      const [x, y, z] = [pose.x, 1.6 + (n % 3), pose.z];
      const turn = n * 1.3;
      const [dx, dz] = [pose.dx * Math.cos(turn) - pose.dz * Math.sin(turn), pose.dx * Math.sin(turn) + pose.dz * Math.cos(turn)];
      view.begin(cameraAt(x, y, z, dx, dz));
      const bare = patches.map((p) => view.box(p.x0, p.z0, p.x1, p.z1, p.top));
      for (const g of built) view.addWalls(g.occluders, g.origin[0], g.origin[1]);
      view.finish();
      const seen = patches.map((p) => view.box(p.x0, p.z0, p.x1, p.z1, p.top));
      framed += bare.filter(Boolean).length;
      shown += seen.filter(Boolean).length;
      // Sinar hanya bisa mengenai tembok yang menghadap titik pandang dan tidak seluruhnya di belakangnya.
      const facing: number[] = [];
      for (let i = 0; i < walls.length; i += 5) {
        const [ax, az, bx, bz] = [walls[i] - x, walls[i + 1] - z, walls[i + 2] - x, walls[i + 3] - z];
        if (ax * (bz - az) - az * (bx - ax) < 0 && (ax * dx + az * dz > 0 || bx * dx + bz * dz > 0)) facing.push(i);
      }
      // Tembakkan sinar ke seluruh layar; tembok pertama yang kena harus berada di petak yang digambar.
      for (let c = 0; c < 64; c++) {
        const u = ((c + 0.5) / 32 - 1) * Math.tan((31 * Math.PI) / 180) * (16 / 9);
        const [rx, rz] = [dx + dz * u, dz - dx * u];
        const hits: { t: number; x: number; z: number; top: number }[] = [];
        for (const i of facing) {
          const ax = walls[i];
          const az = walls[i + 1];
          const ex = walls[i + 2] - ax;
          const ez = walls[i + 3] - az;
          const det = rx * ez - rz * ex;
          // Hanya sisi depan tembok yang digambar.
          if (det >= -1e-9) continue;
          const t = ((ax - x) * ez - (az - z) * ex) / det;
          const s = ((ax - x) * rz - (az - z) * rx) / det;
          if (t > 0.3 && s >= 0 && s <= 1) hits.push({ t, x: x + rx * t, z: z + rz * t, top: walls[i + 4] });
        }
        hits.sort((a, b) => a.t - b.t);
        let sky = -Infinity;
        for (const h of hits) {
          const slope = (h.top - y) / h.t;
          if (slope <= sky + 0.004) continue;
          sky = slope;
          checked++;
          const home = patches.findIndex((p, i) => seen[i] && h.x >= p.x0 - 0.05 && h.x <= p.x1 + 0.05 && h.z >= p.z0 - 0.05 && h.z <= p.z1 + 0.05 && p.top >= h.top - 0.05);
          if (home < 0) wrong++;
        }
      }
    }
    expect(checked).toBeGreaterThan(1500);
    expect(wrong).toBe(0);
    // Dibanding hanya menyaring bidang pandang.
    expect(shown).toBeLessThan(framed * 0.6);
    console.log(`petak gedung: ${patches.length * 24} total, ${framed} di bidang pandang, ${shown} digambar, ${checked} sinar`);
  });
});
