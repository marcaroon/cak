import { readFileSync } from "node:fs";
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { RoadGraph } from "@/game/geo/roadGraph";
import { ActingLibrary } from "@/game/people/acting";
import { CitizenRig } from "@/game/people/CitizenRig";
import type { Mind } from "@/game/people/citizen";
import { Pedestrians, type CrowdFocus, type Post } from "@/game/people/Pedestrians";
import { roleAt } from "@/game/people/workplaces";
import { readPerson } from "./personHarness";
import { createCity, graphFile, manifest } from "./realMap";

const { spawn } = manifest;
const graph = new RoadGraph(graphFile);
const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

async function gather(seed: number, target: number, at = spawn) {
  const city = await createCity();
  for (const dx of [-90, 0, 90]) for (const dz of [-90, 0, 90]) city.ensure(at.x + dx, at.z + dz);
  city.world.step();
  const crowd = new Pedestrians(RAPIER, city.world, graph, (x, z) => city.loaded.has(`${Math.floor(x / manifest.chunkSize)}_${Math.floor(z / manifest.chunkSize)}`), seeded(seed));
  crowd.looks = 13;
  crowd.sitters.push(...Array.from({ length: 12 }, (_, i) => i));
  crowd.settle(graphFile);
  crowd.target = target;
  const focus: CrowdFocus = { x: at.x, z: at.z, viewX: 0, viewZ: 1, player: null, car: { x: 9999, z: 0, yaw: 0, vx: 0, vz: 0 } };
  const run = (seconds: number, each: (c: Mind) => void = () => undefined) => {
    for (let i = 0; i < seconds * 60; i++) {
      crowd.update(1 / 60, focus);
      if (i % 10 === 0) crowd.list.forEach(each);
    }
  };
  return { crowd, focus, run };
}

beforeAll(() => RAPIER.init());

describe("kegiatan menurut tempat dan cuaca", () => {
  it("berjalan berombongan, menyeberang sampai seberang, dan jumlahnya tidak melebihi jatah", async () => {
    // Dalam tiga menit rata-rata hanya satu atau dua orang yang menyeberang, jadi dilihat empat kelompok.
    let across = 0;
    for (const seed of [5, 6, 7, 8]) {
      const { crowd, run } = await gather(seed, 12);
      crowd.moment = { hour: 12, rain: 0 };
      let band = 0;
      let most = 0;
      const crossing = new Map<number, number>();
      const arrived = new Set<number>();
      for (let i = 0; i < 180; i++) {
        run(1, (c) => {
          if (c.band) band++;
          if (c.state === "cross" && c.cross?.out) crossing.set(c.id, (crossing.get(c.id) ?? 0) + 1);
          else if (crossing.has(c.id) && c.state === "walk") arrived.add(c.id);
        });
        most = Math.max(most, crowd.list.filter((c) => !c.post).length);
      }
      across += arrived.size;
      expect(band).toBeGreaterThan(60);
      expect(most).toBeLessThanOrEqual(12);
      // Tidak ada yang tertinggal di tengah jalan: menyeberang paling lama 40 detik.
      for (const times of crossing.values()) expect(times).toBeLessThan(240);
    }
    expect(across).toBeGreaterThan(1);
  }, 60_000);

  it("saat hujan yang berpayung tetap berjalan dan yang lain berteduh sampai reda", async () => {
    const { crowd, run } = await gather(9, 12);
    crowd.moment = { hour: 12, rain: 0 };
    run(20);
    crowd.moment = { hour: 12, rain: 0.8 };
    let sheltered = 0;
    let brolly = 0;
    run(40, (c) => {
      if (c.state === "shelter" && !c.arrived) {
        sheltered++;
        expect(c.brolly).toBe(false);
      }
      if (c.brolly && c.state === "walk") brolly++;
    });
    expect(sheltered).toBeGreaterThan(30);
    expect(brolly).toBeGreaterThan(30);
    crowd.moment = { hour: 12, rain: 0 };
    run(5);
    expect(crowd.list.filter((c) => (c.state === "shelter" && !c.arrived) || c.brolly)).toHaveLength(0);
  }, 60_000);

  it("antrean di gerobak dilayani satu per satu, lalu pergi membawa belanjaan", async () => {
    const { crowd, focus, run } = await gather(12, 10);
    crowd.moment = { hour: 12, rain: 0 };
    const random = seeded(4);
    let spot = crowd.net.pick(focus.x, focus.z, 36, 60, random);
    while (!spot || crowd.net.lateral(spot.edge)[1] - crowd.net.lateral(spot.edge)[0] < 0.8) spot = crowd.net.pick(focus.x, focus.z, 36, 60, random);
    const p = crowd.net.at(spot, spot.s, crowd.net.lateral(spot.edge)[1], { x: 0, z: 0, dx: 0, dz: 0 });
    crowd.posts = [{ key: "gerobak", x: p.x, z: p.z, yaw: Math.atan2(-p.dz * spot.side, p.dx * spot.side), seat: false, role: "seller" } satisfies Post];
    let queued = 0;
    let served = 0;
    run(240, (c) => {
      if (c.state === "queue") queued++;
      if (c.act === "serve") served++;
    });
    expect(queued).toBeGreaterThan(30);
    expect(served).toBeGreaterThan(20);
    for (const c of crowd.list) if (c.queue) expect(c.queue.stall.line[c.queue.place]).toBe(c);
  }, 60_000);

  it("pekerja datang dari data peta dan hanya pada jam kerjanya", async () => {
    // Di Siola ada juru parkir, satpam, dan pangkalan ojek yang berdekatan.
    const at = { ...spawn, x: 95, z: 95 };
    const working = async (hour: number, rain = 0) => {
      const { crowd, run } = await gather(3, 0, at);
      crowd.staff = 4;
      crowd.moment = { hour, rain };
      run(3);
      expect(crowd.list.length).toBeLessThanOrEqual(4);
      return crowd.list.map((c) => c.post?.role);
    };
    const noon = await working(12);
    for (const role of ["parking", "guard", "ojek"]) expect(noon).toContain(role);
    expect(new Set(await working(3))).toEqual(new Set(["guard"]));
    expect(await working(12, 0.8)).not.toContain("ojek");
  }, 30_000);

  it("peran di tempat jualan dibaca dari letaknya terhadap gerobak", () => {
    const carts = [{ x: 0, z: 0 }];
    expect(roleAt(-0.62, -0.42, false, 0, carts)).toBe("seller");
    expect(roleAt(-0.75, 1.15, false, 0, carts)).toBeNull();
    expect(roleAt(-1, 0.6, true, 0, carts)).toBe("guest");
    expect(roleAt(9, 0, true, 0, carts)).toBe("diner");
    expect(roleAt(9, 0, false, 0, carts)).toBe("cook");
    expect(roleAt(0, 0, true, 2, carts)).toBe("stop");
    expect(roleAt(0, 0, true, 1, carts)).toBeUndefined();
  });
});

describe("gerak kegiatan", () => {
  it("berganti kegiatan tanpa sentakan dan kembali persis ke gerak dasar", async () => {
    const buffer = readFileSync("public/models/people/clips-warga.bin");
    const library = new ActingLibrary(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer);
    const rig = new CitizenRig(await readPerson("m2", "m"), 2, () => undefined);
    rig.learn(library, "m");
    const hand = rig.bone("RHand");
    const last = new THREE.Vector3();
    const now = new THREE.Vector3();
    let fastest = 0;
    const play = (seconds: number) => {
      for (let i = 0; i < seconds * 60; i++) {
        rig.update(1 / 60, 0);
        rig.root.updateMatrixWorld(true);
        now.setFromMatrixPosition(hand.matrixWorld);
        if (last.lengthSq()) fastest = Math.max(fastest, now.distanceTo(last) * 60);
        last.copy(now);
      }
    };
    play(1);
    for (const act of ["tell", "hear", "argue", null, "wait"] as const) {
      rig.acting!.set(act);
      play(0.3);
      rig.acting!.once("laugh");
      play(2.5);
    }
    // Tangan orang yang bersemangat bergerak cepat, tetapi tidak meloncat.
    expect(fastest).toBeLessThan(4.5);
    rig.vacate();
    rig.update(0, 0);
    const plain = rig.bone("LUpperArm").quaternion.clone();
    rig.update(0, 0);
    expect(rig.bone("LUpperArm").quaternion.angleTo(plain)).toBeLessThan(1e-3);
    rig.dispose();
  });
});
