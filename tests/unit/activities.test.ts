import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { RoadGraph } from "@/game/geo/roadGraph";
import { Pedestrians, type Citizen, type CrowdFocus } from "@/game/people/Pedestrians";
import { PersonRig } from "@/game/people/PersonRig";
import { wrapAngle } from "@/game/people/Walker";
import { PhoneView } from "@/game/view/PhoneView";
import { readPerson } from "./personHarness";
import { createCity, graphFile, manifest } from "./realMap";

const { spawn } = manifest;
const graph = new RoadGraph(graphFile);
const FOCUS: CrowdFocus = { x: spawn.x, z: spawn.z, viewX: 0, viewZ: 1, player: null, car: { x: 9999, z: 0, yaw: 0, vx: 0, vz: 0 } };

function seeded(seed: number): () => number {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

async function gather(seed: number, target: number): Promise<Pedestrians> {
  const city = await createCity();
  for (const dx of [-90, 0, 90]) for (const dz of [-90, 0, 90]) city.ensure(spawn.x + dx, spawn.z + dz);
  city.world.step();
  const crowd = new Pedestrians(RAPIER, city.world, graph, (x, z) => city.loaded.has(`${Math.floor(x / manifest.chunkSize)}_${Math.floor(z / manifest.chunkSize)}`), seeded(seed));
  crowd.looks = 7;
  crowd.sitters.push(0, 2, 4, 6);
  crowd.target = target;
  return crowd;
}

const partner = (c: Citizen) => (c as unknown as { partner: Citizen | null }).partner;
const run = (crowd: Pedestrians, seconds: number, focus = FOCUS) => {
  for (let i = 0; i < seconds * 60; i++) crowd.update(1 / 60, focus);
};
/** Jalankan sampai ada yang memenuhi syarat; gagal bila tidak pernah ada. */
const until = (crowd: Pedestrians, test: (c: Citizen) => boolean, seconds = 240): Citizen => {
  for (let i = 0; i < seconds * 60; i++) {
    crowd.update(1 / 60, FOCUS);
    const found = crowd.list.find(test);
    if (found) return found;
  }
  throw new Error("Kegiatannya tidak pernah muncul");
};

beforeAll(() => RAPIER.init());

describe("kegiatan warga", () => {
  it("mengobrol berpasangan sambil berhadapan, memotret bangunan, membaca pesan, dan tetap ada yang berjalan", async () => {
    const crowd = await gather(21, 12);
    const sight = { x: spawn.x + 30, z: spawn.z + 20 };
    crowd.sights = [sight];
    const seen = { chat: 0, photo: 0, scroll: 0, walk: 0 };
    const since = new Map<number, number>();
    for (let i = 0; i < 200 * 60; i++) {
      crowd.update(1 / 60, FOCUS);
      if (i % 15) continue;
      expect(crowd.list.length).toBeLessThanOrEqual(13);
      for (const c of crowd.list) {
        if (c.state === "walk") seen.walk++;
        if (c.phone) {
          seen[c.phone]++;
          expect(c.state).toBe("stand");
          if (c.phone === "photo" && c.speed === 0 && Math.abs(c.turn) < 0.01) expect(Math.abs(wrapAngle(c.yaw - Math.atan2(sight.x - c.x, sight.z - c.z)))).toBeLessThan(0.2);
        }
        if (c.state !== "chat") {
          since.delete(c.id);
          continue;
        }
        seen.chat++;
        const o = partner(c)!;
        const start = since.get(c.id) ?? i;
        since.set(c.id, start);
        // Obrolan selalu selesai, dan sesudah berhenti keduanya saling menghadap.
        expect(i - start).toBeLessThan(42 * 60);
        if (i - start < 180) continue;
        expect(partner(o)).toBe(c);
        expect(Math.hypot(o.x - c.x, o.z - c.z)).toBeGreaterThan(0.5);
        expect(Math.hypot(o.x - c.x, o.z - c.z)).toBeLessThan(1.7);
        expect(Math.abs(wrapAngle(c.yaw - Math.atan2(o.x - c.x, o.z - c.z)))).toBeLessThan(0.3);
      }
    }
    for (const [name, count] of Object.entries(seen)) expect(count, name).toBeGreaterThan(20);
    expect(seen.walk).toBeGreaterThan(seen.chat);
  }, 60_000);

  it("yang mengobrol bisa disapa, temannya menunggu, lalu obrolannya berlanjut", async () => {
    const crowd = await gather(21, 12);
    const c = until(crowd, (c) => c.state === "chat");
    const o = partner(c)!;
    const player = { x: c.x + 1, z: c.z + 1 };
    expect(crowd.nearby(player.x, player.z, Math.atan2(-1, -1))).not.toBeNull();
    crowd.greet(c, player, 2);
    run(crowd, 1.5);
    expect([c.state, o.state]).toEqual(["talk", "chat"]);
    run(crowd, 1);
    expect([c.state, o.state]).toEqual(["chat", "chat"]);
  }, 30_000);

  it("menyimpan ponsel saat disapa atau menghindari mobil", async () => {
    const crowd = await gather(4, 12);
    const c = until(crowd, (c) => c.phone !== null && c.speed === 0);
    crowd.greet(c, { x: c.x + 1, z: c.z }, 1);
    expect(c.phone).toBeNull();
    const d = until(crowd, (c) => c.phone !== null && c.speed === 0);
    crowd.update(1 / 60, { ...FOCUS, car: { x: d.x - 6, z: d.z, yaw: Math.PI / 2, vx: 12, vz: 0 } });
    expect([d.state, d.phone]).toEqual(["dodge", null]);
  }, 30_000);

  it("dua orang sebangku kadang membaca pesan dan kadang saling menoleh", async () => {
    const crowd = await gather(8, 0);
    const random = seeded(9);
    let spot = crowd.net.pick(spawn.x, spawn.z, 40, 60, random);
    while (!spot) spot = crowd.net.pick(spawn.x, spawn.z, 40, 60, random);
    const p = crowd.net.at(spot, spot.s, crowd.net.lateral(spot.edge)[0], { x: 0, z: 0, dx: 0, dz: 0 });
    crowd.posts = [0, 0.72].map((s, i) => ({ key: `b${i}`, x: p.x + p.dx * s, z: p.z + p.dz * s, yaw: 0.4, seat: true, idle: true }));
    const seen = { scroll: 0, together: 0, road: 0 };
    for (let i = 0; i < 180; i++) {
      run(crowd, 1);
      for (const c of crowd.list) seen[c.phone === "scroll" ? "scroll" : partner(c) ? "together" : "road"]++;
    }
    expect(crowd.list.map((c) => [c.state, c.seated])).toEqual([["post", true], ["post", true]]);
    for (const [name, count] of Object.entries(seen)) expect(count, name).toBeGreaterThan(10);
  }, 30_000);
});

describe("ponsel di tangan", () => {
  it.each([["m1", "m"], ["f1", "f"]] as const)("tangan %s sampai ke ponsel di depan mata atau dada", async (id, sex) => {
    const rig = new PersonRig(await readPerson(id, sex));
    const phones = new PhoneView(2, () => undefined);
    const yaw = 0.8;
    for (const [use, sides] of [["photo", ["L", "R"]], ["scroll", ["R"]]] as const) {
      for (let i = 0; i < 30; i++) {
        rig.move(1 / 60, 0, { x: 3, y: 0, z: 5, yaw }, null);
        rig.root.updateMatrixWorld(true);
        phones.begin();
        phones.hold(rig, use, yaw, 1);
        phones.end();
      }
      const matrix = new THREE.Matrix4();
      const body = phones.group.children[0] as THREE.InstancedMesh;
      expect(body.count).toBe(1);
      body.getMatrixAt(0, matrix);
      const at = new THREE.Vector3().setFromMatrixPosition(matrix);
      const head = rig.bone("Head").getWorldPosition(new THREE.Vector3());
      const ahead = (at.x - head.x) * Math.sin(yaw) + (at.z - head.z) * Math.cos(yaw);
      expect(ahead).toBeGreaterThan(0.2);
      expect(use === "photo" ? at.y : -at.y).toBeGreaterThan(use === "photo" ? head.y : -head.y);
      for (const side of sides) {
        const hand = rig.bone(`${side}Hand`).getWorldPosition(new THREE.Vector3());
        expect(hand.distanceTo(at)).toBeLessThan(0.17);
        // Sikunya menggantung, bukan terangkat ke samping.
        expect(rig.bone(`${side}Forearm`).getWorldPosition(new THREE.Vector3()).y).toBeLessThan(hand.y);
      }
    }
    phones.dispose();
    rig.dispose();
  });
});
