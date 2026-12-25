import { readFileSync } from "node:fs";
import { join } from "node:path";
import RAPIER from "@dimforge/rapier3d-compat";
import { beforeAll, describe, expect, it } from "vitest";
import { distanceToBoundary } from "@/game/core/boundary";
import { RoadGraph } from "@/game/geo/roadGraph";
import { pickLine, PLACES } from "@/game/people/dialog";
import { MotionLibrary } from "@/game/people/motion";
import { OnFoot } from "@/game/people/OnFoot";
import { Pedestrians, type CrowdFocus } from "@/game/people/Pedestrians";
import { SidewalkNet } from "@/game/people/SidewalkNet";
import { Walker, wrapAngle, type WalkInput } from "@/game/people/Walker";
import { FIXED_DT } from "@/game/vehicle/config";
import { NEUTRAL_INPUT } from "@/game/vehicle/driverInput";
import { createCity, graphFile, manifest } from "./realMap";

const STILL: WalkInput = { x: 0, y: 0, run: false, jump: false };
const AHEAD: WalkInput = { x: 0, y: 1, run: false, jump: false };
const RUN: WalkInput = { ...AHEAD, run: true };
const spawn = manifest.spawn;
const yaw = Math.atan2(spawn.dx, spawn.dz);

function seeded(seed: number): () => number {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

beforeAll(() => RAPIER.init());

describe("berjalan kaki di peta asli", () => {
  async function walkerAt(x: number, z: number, heading: number) {
    const city = await createCity();
    city.ensure(x, z);
    city.car.place(x + spawn.dx * 300, z + spawn.dz * 300, spawn.dx, spawn.dz);
    const walker = new Walker(RAPIER, city.world);
    walker.active = true;
    walker.place(x, 0, z, heading);
    city.world.step();
    const step = (input: WalkInput, dir: number, seconds: number) => {
      let low = Infinity;
      let high = -Infinity;
      for (let i = 0; i < seconds * 60; i++) {
        city.ensure(walker.current.x, walker.current.z);
        walker.beforeStep(FIXED_DT, input, dir);
        city.world.step();
        walker.afterStep();
        low = Math.min(low, walker.current.y);
        high = Math.max(high, walker.current.y);
      }
      return { low, high };
    };
    return { walker, step };
  }

  it("telapak tetap di permukaan jalan saat diam dan berjalan", async () => {
    const { walker, step } = await walkerAt(spawn.x, spawn.z, yaw);
    const still = step(STILL, yaw, 4);
    const moving = step(RUN, yaw, 5);
    expect(Math.min(still.low, moving.low)).toBeGreaterThan(-0.015);
    expect(Math.max(still.high, moving.high)).toBeLessThan(0.03);
    expect(walker.speed).toBeCloseTo(4.3, 1);
    expect(Math.hypot(walker.current.x - spawn.x, walker.current.z - spawn.z)).toBeGreaterThan(18);
  });

  it("naik ke trotoar tanpa melompat lalu tertahan tembok gedung", async () => {
    const { walker, step } = await walkerAt(spawn.x, spawn.z, yaw);
    const side = yaw + Math.PI / 2;
    step(AHEAD, side, 25);
    expect(walker.current.y).toBeGreaterThan(0.1);
    expect(walker.current.y).toBeLessThan(0.16);
    const stop = { ...walker.current };
    step(RUN, side, 2);
    expect(Math.hypot(walker.current.x - stop.x, walker.current.z - stop.z)).toBeLessThan(6);
    const last = { ...walker.current };
    step(RUN, side, 3);
    expect(Math.hypot(walker.current.x - last.x, walker.current.z - last.z)).toBeLessThan(1.5);
  });

  it("melompat setinggi lutut lalu mendarat lagi", async () => {
    const { walker, step } = await walkerAt(spawn.x, spawn.z, yaw);
    step(STILL, yaw, 0.3);
    const up = step({ ...STILL, jump: true }, yaw, 1.5);
    expect(up.high).toBeGreaterThan(0.4);
    expect(up.high).toBeLessThan(0.8);
    expect(walker.grounded).toBe(true);
    expect(Math.abs(walker.current.y)).toBeLessThan(0.03);
  });

  it("gerak mengikuti layar: kanan pada kamera berarti kanan pemain", async () => {
    const { walker, step } = await walkerAt(spawn.x, spawn.z, yaw);
    step({ x: 1, y: 0, run: false, jump: false }, yaw, 1.5);
    const dx = walker.current.x - spawn.x;
    const dz = walker.current.z - spawn.z;
    // Kiri adalah (cos, -sin); kanan kebalikannya.
    expect(dx * -Math.cos(yaw) + dz * Math.sin(yaw)).toBeGreaterThan(1);
    expect(Math.abs(wrapAngle(walker.current.yaw - (yaw - Math.PI / 2)))).toBeLessThan(0.05);
  });
});

describe("naik dan turun mobil", () => {
  async function parked() {
    const city = await createCity();
    city.ensure(spawn.x, spawn.z);
    city.car.place(spawn.x, spawn.z, spawn.dx, spawn.dz);
    const player = new OnFoot(RAPIER, city.world, city.car);
    const step = (input: WalkInput, dir: number, seconds: number, driver = { ...NEUTRAL_INPUT, handbrake: true }) => {
      for (let i = 0; i < Math.round(seconds * 60); i++) {
        city.car.beforeStep(FIXED_DT, driver);
        player.beforeStep(FIXED_DT, input, dir);
        city.world.step();
        city.car.afterStep();
        player.afterStep();
      }
    };
    step(STILL, yaw, 1);
    return { city, player, step };
  }

  it("turun lewat pintu kanan dan pintunya menutup sendiri", async () => {
    const { player, step, city } = await parked();
    expect(player.leave()).toBeNull();
    step(STILL, yaw, 0.5);
    expect(player.mode).toBe("leaving");
    expect(player.door).toBeGreaterThan(0.9);
    step(STILL, yaw, 1.2);
    expect(player.mode).toBe("foot");
    expect(player.door).toBe(0);
    const { x, z } = city.car.current;
    const right = (player.walker.current.x - x) * -Math.cos(yaw) + (player.walker.current.z - z) * Math.sin(yaw);
    expect(right).toBeGreaterThan(1.1);
    expect(right).toBeLessThan(1.6);
  });

  it("berjalan memutari mobil dari sisi kiri lalu duduk", async () => {
    const { player, step, city } = await parked();
    player.leave();
    step(STILL, yaw, 1.6);
    // Pindah ke sisi kiri mobil.
    const { x, z } = city.car.current;
    player.walker.place(x + Math.cos(yaw) * 2, 0, z - Math.sin(yaw) * 2, yaw);
    step(STILL, yaw, 0.2);
    expect(player.canBoard).toBe(true);
    expect(player.board()).toBe(true);
    let took = 0;
    while (player.mode !== "car" && took < 9) {
      step(STILL, yaw, 0.1);
      took += 0.1;
    }
    expect(player.mode).toBe("car");
    expect(took).toBeLessThan(8);
    expect(player.door).toBeLessThan(0.05);
  });

  it("badan mobil tidak bisa ditembus dan tidak terdorong pejalan kaki", async () => {
    const { player, step, city } = await parked();
    player.leave();
    step(STILL, yaw, 1.6);
    const before = { ...city.car.current };
    // Berjalan lurus ke kiri, menabrak sisi kanan mobil.
    step(RUN, yaw + Math.PI / 2, 2);
    const { x, z } = city.car.current;
    expect(Math.hypot(x - before.x, z - before.z)).toBeLessThan(0.05);
    const side = (player.walker.current.x - x) * -Math.cos(yaw) + (player.walker.current.z - z) * Math.sin(yaw);
    expect(side).toBeGreaterThan(0.95);
  });

  it("saat melaju, permintaan turun menunggu mobil berhenti", async () => {
    const { player, step, city } = await parked();
    step(STILL, yaw, 2, { ...NEUTRAL_INPUT, forward: 1 });
    expect(city.car.speed).toBeGreaterThan(4);
    expect(player.leave()).toBeNull();
    expect(player.mode).toBe("car");
    expect(player.stopping).toBe(true);
    // Permainan mengerem untuk pemain selama `stopping`; pintu baru boleh terbuka setelah berhenti.
    let waited = 0;
    while (player.driving && waited < 5) {
      const { speed } = city.car;
      expect(player.door).toBe(0);
      step(STILL, yaw, 1 / 60, { ...NEUTRAL_INPUT, backward: speed > 0.5 ? 1 : 0, handbrake: speed < 4 });
      waited += 1 / 60;
    }
    expect(player.mode).toBe("leaving");
    expect(Math.abs(city.car.speed)).toBeLessThan(0.8);
    expect(waited).toBeLessThan(3);
  });

  it("jauh dari mobil tidak bisa naik", async () => {
    const { player, step } = await parked();
    player.leave();
    step(STILL, yaw, 1.6);
    step(RUN, yaw, 3);
    expect(player.canBoard).toBe(false);
    expect(player.board()).toBe(false);
  });
});

describe("warga di trotoar", () => {
  const graph = new RoadGraph(graphFile);
  // Titik uji tersebar di koridor: awal, tengah rute, dan tepi.
  const places = [[33, 75], [336, 380], [620, 520]] as const;

  it.each(places)("berjalan di trotoar sekitar %i, %i tanpa masuk gedung atau jalan", async (px, pz) => {
    const city = await createCity();
    for (const dx of [-90, 0, 90]) for (const dz of [-90, 0, 90]) city.ensure(px + dx, pz + dz);
    city.car.place(px + 400, pz, 1, 0);
    city.world.step();
    const crowd = new Pedestrians(RAPIER, city.world, graph, (x, z) => city.loaded.has(`${Math.floor(x / manifest.chunkSize)}_${Math.floor(z / manifest.chunkSize)}`), seeded(7));
    crowd.looks = 7;
    crowd.target = 12;
    const focus: CrowdFocus = { x: px, z: pz, viewX: 0, viewZ: 1, player: null, car: { x: px + 400, z: pz, yaw: 0, vx: 0, vz: 0 } };
    let samples = 0;
    let road = 0;
    let walked = 0;
    let trapped = 0;
    const before = new Map<number, { x: number; z: number }>();
    for (let i = 0; i < 60 * 60; i++) {
      crowd.update(1 / 60, focus);
      if (i % 30) continue;
      for (const c of crowd.list) {
        samples++;
        if (c.y < 0.06) road++;
        expect(distanceToBoundary(manifest.boundary, c.x, c.z)).toBeGreaterThan(-4);
        const old = before.get(c.id);
        if (old) walked += Math.hypot(c.x - old.x, c.z - old.z);
        before.set(c.id, { x: c.x, z: c.z });
        // Di dalam gedung, sinar ke empat arah langsung mengenai sisi belakang tembok.
        const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([ux, uz]) => {
          const hit = city.world.castRay(new RAPIER.Ray({ x: c.x, y: 1, z: c.z }, { x: ux, y: 0, z: uz }), 0.12, true, undefined, (0b1000 << 16) | 0b10);
          return hit !== null;
        });
        if (near.length) trapped++;
      }
    }
    expect(crowd.list.length).toBeGreaterThanOrEqual(6);
    expect(samples).toBeGreaterThan(600);
    // Mulut gang dan jalan masuk memang aspal; sisanya harus trotoar.
    expect(road / samples).toBeLessThan(0.14);
    expect(trapped / samples).toBeLessThan(0.02);
    expect(walked / (samples / 2)).toBeGreaterThan(0.5);
  }, 30_000);

  it.each([[336, 300, 0], [620, 520, 0], [33, 75, 6], [-300, 330, 6]])("memutari pohon, gerobak, dan motor parkir sekitar %i, %i", async (px, pz, bikesAtLeast) => {
    const city = await createCity();
    for (const dx of [-90, 0, 90]) for (const dz of [-90, 0, 90]) city.ensure(px + dx, pz + dz);
    city.car.place(px + 400, pz, 1, 0);
    const net = new SidewalkNet(graph);
    // Motor melintang di trotoar yang lebar, dengan celah di sisi gedung.
    const parked = graph.edges.flatMap((edge) => {
      const wide = net.lateral(edge)[1];
      if (!(edge.roadClass in { secondary: 1, primary: 1, tertiary: 1 }) || wide < 2.4 || net.length(edge) < 40) return [];
      return ([1, -1] as const).flatMap((side) => [12, 28].flatMap((s) => {
        const spot = { edge, dir: 1 as const, side, s };
        const p = net.at(spot, s, 2.2, { x: 0, z: 0, dx: 0, dz: 0 });
        return net.usable(spot) && Math.hypot(p.x - px, p.z - pz) < 130 ? [{ x: p.x, z: p.z, yaw: Math.atan2(p.dx, p.dz) + Math.PI / 2, vx: 0, vz: 0, half: { x: 0.36, z: 0.95 } }] : [];
      }));
    });
    city.world.step();
    const crowd = new Pedestrians(RAPIER, city.world, graph, (x, z) => city.loaded.has(`${Math.floor(x / manifest.chunkSize)}_${Math.floor(z / manifest.chunkSize)}`), seeded(11));
    crowd.looks = 7;
    crowd.target = 14;
    const focus: CrowdFocus = { x: px, z: pz, viewX: 0, viewZ: 1, player: null, car: { x: px + 400, z: pz, yaw: 0, vx: 0, vz: 0 }, parked: () => parked };
    const body = new RAPIER.Capsule(0.35, 0.12);
    let [samples, inside, bikes, closest] = [0, 0, 0, Infinity];
    // Berbalik arah di ruas yang sama: wajar sesekali di ujung buntu, tetapi tidak bolak-balik di satu titik.
    const ways = new Map<number, { edge: number; dir: number; turns: number }>();
    for (let i = 0; i < 60 * 60; i++) {
      crowd.update(1 / 60, focus);
      if (i % 10) continue;
      for (const c of crowd.list) {
        if (c.state !== "walk") continue;
        samples++;
        const { spot } = c as unknown as { spot: { edge: { id: number }; dir: number } };
        const way = ways.get(c.id) ?? { edge: spot.edge.id, dir: spot.dir, turns: 0 };
        if (way.edge === spot.edge.id && way.dir !== spot.dir) way.turns++;
        ways.set(c.id, { ...way, edge: spot.edge.id, dir: spot.dir });
        city.world.intersectionsWithShape({ x: c.x, y: 0.85, z: c.z }, { x: 0, y: 0, z: 0, w: 1 }, body, () => (inside++, false), undefined, (0b1000 << 16) | 0b10);
        for (const p of parked) {
          const [dx, dz] = [c.x - p.x, c.z - p.z];
          const across = Math.abs(Math.cos(p.yaw) * dx - Math.sin(p.yaw) * dz) - p.half.x;
          const along = Math.abs(Math.sin(p.yaw) * dx + Math.cos(p.yaw) * dz) - p.half.z;
          closest = Math.min(closest, Math.hypot(dx, dz));
          if (Math.max(across, along) < 0.05) bikes++;
        }
      }
    }
    expect(samples).toBeGreaterThan(1500);
    // Uji ini hanya berarti bila ada yang benar-benar lewat di dekat motornya.
    expect(parked.length).toBeGreaterThanOrEqual(bikesAtLeast);
    if (bikesAtLeast) expect(closest).toBeLessThan(1.6);
    expect(bikes / samples).toBeLessThan(0.001);
    expect(inside / samples).toBeLessThan(0.004);
    expect(Math.max(...[...ways.values()].map((w) => w.turns))).toBeLessThan(4);
  }, 60_000);

  it.each([[336, 300], [33, 75], [-300, 330]])("tidak menunggu terus di depan pemain yang berdiri di jalurnya sekitar %i, %i", async (px, pz) => {
    const city = await createCity();
    for (const dx of [-90, 0, 90]) for (const dz of [-90, 0, 90]) city.ensure(px + dx, pz + dz);
    city.car.place(px + 400, pz, 1, 0);
    city.world.step();
    const crowd = new Pedestrians(RAPIER, city.world, graph, (x, z) => city.loaded.has(`${Math.floor(x / manifest.chunkSize)}_${Math.floor(z / manifest.chunkSize)}`), seeded(23));
    crowd.looks = 7;
    crowd.target = 14;
    const focus: CrowdFocus = { x: px, z: pz, viewX: 0, viewZ: 1, player: null, car: { x: px + 400, z: pz, yaw: 0, vx: 0, vz: 0 } };
    for (let i = 0; i < 60 * 8; i++) crowd.update(1 / 60, focus);
    let [met, longest] = [0, 0];
    for (let round = 0; round < 14; round++) {
      const walkers = crowd.list.filter((c) => c.state === "walk" && c.speed > 0.5);
      const c = walkers[round % Math.max(1, walkers.length)];
      if (!c) {
        for (let i = 0; i < 60 * 4; i++) crowd.update(1 / 60, focus);
        continue;
      }
      // Pemain berdiri diam tepat di depannya.
      focus.player = { x: c.x + Math.sin(c.yaw) * 2.6, z: c.z + Math.cos(c.yaw) * 2.6 };
      let held = 0;
      for (let i = 0; i < 60 * 14; i++) {
        crowd.update(1 / 60, focus);
        const waiting = c.state === "walk" && c.speed < 0.12 && Math.hypot(c.x - focus.player.x, c.z - focus.player.z) < 1.3;
        held = waiting ? held + 1 / 60 : 0;
        if (held > 0.05 && held < 0.07) met++;
        longest = Math.max(longest, held);
      }
      focus.player = null;
    }
    expect(met).toBeGreaterThan(0);
    expect(longest).toBeLessThan(4);
  }, 60_000);

  it("setiap jalan inti yang bertrotoar bisa memunculkan warga", () => {
    const net = new SidewalkNet(graph);
    const random = seeded(5);
    const roads = graph.edges.filter((e) => e.core && net.length(e) >= 20);
    expect(roads.length).toBeGreaterThan(150);
    const empty = roads.filter((e) => {
      const m = Math.floor(e.points.length / 4) * 2;
      return !Array.from({ length: 60 }).some(() => net.pick(e.points[m], e.points[m + 1], 22, 74, random));
    });
    expect(empty.map((e) => e.name || e.roadClass)).toEqual([]);
  });

  it("menghindar dari mobil yang datang dan tidak pernah berada di dalam mobil", async () => {
    const city = await createCity();
    city.ensure(spawn.x, spawn.z);
    city.world.step();
    const crowd = new Pedestrians(RAPIER, city.world, graph, () => true, seeded(3));
    crowd.looks = 7;
    crowd.target = 1;
    const focus: CrowdFocus = { x: spawn.x, z: spawn.z, viewX: 0, viewZ: 1, player: null, car: { x: 9999, z: 0, yaw: 0, vx: 0, vz: 0 } };
    for (let i = 0; i < 600 && !crowd.list.length; i++) crowd.update(1 / 60, focus);
    const c = crowd.list[0];
    const dir = c.yaw + Math.PI;
    const v = 14;
    // Mobil melaju lurus ke arah warga.
    const car = { x: c.x - Math.sin(dir) * 20, z: c.z - Math.cos(dir) * 20, yaw: dir, vx: Math.sin(dir) * v, vz: Math.cos(dir) * v };
    let dodged = false;
    for (let i = 0; i < 150; i++) {
      car.x += car.vx / 60;
      car.z += car.vz / 60;
      crowd.update(1 / 60, { ...focus, car });
      dodged ||= c.state === "dodge";
      const dx = c.x - car.x;
      const dz = c.z - car.z;
      const lx = Math.abs(Math.cos(dir) * dx - Math.sin(dir) * dz);
      const lz = Math.abs(Math.sin(dir) * dx + Math.cos(dir) * dz);
      expect(lx > 0.9 || lz > 2).toBe(true);
    }
    expect(dodged).toBe(true);
  });

  it("penjual dan pembeli tinggal di tempatnya, menghindar bila perlu, lalu kembali", async () => {
    const city = await createCity();
    for (const dx of [-90, 0, 90]) for (const dz of [-90, 0, 90]) city.ensure(spawn.x + dx, spawn.z + dz);
    city.world.step();
    const crowd = new Pedestrians(RAPIER, city.world, graph, () => true, seeded(5));
    crowd.looks = 7;
    crowd.sitters.push(0, 2, 4, 6);
    crowd.target = 0;
    const random = seeded(9);
    let spot = crowd.net.pick(spawn.x, spawn.z, 40, 60, random);
    while (!spot) spot = crowd.net.pick(spawn.x, spawn.z, 40, 60, random);
    const [near, far] = crowd.net.lateral(spot.edge);
    const p = crowd.net.at(spot, spot.s, (near + far) / 2, { x: 0, z: 0, dx: 0, dz: 0 });
    const at = { x: p.x, z: p.z };
    crowd.posts = [{ key: "a", ...at, yaw: 1, seat: false }, { key: "b", x: at.x + p.dx * 2, z: at.z + p.dz * 2, yaw: -1, seat: true }];
    const focus: CrowdFocus = { x: spawn.x, z: spawn.z, viewX: 0, viewZ: 1, player: null, car: { x: 9999, z: 0, yaw: 0, vx: 0, vz: 0 } };
    const run = (seconds: number, f = focus) => {
      for (let i = 0; i < seconds * 60; i++) crowd.update(1 / 60, f);
    };
    run(20);
    expect(crowd.list.map((c) => c.state)).toEqual(["post", "post"]);
    const [seller, guest] = crowd.list;
    expect(Math.hypot(seller.x - at.x, seller.z - at.z)).toBeLessThan(0.1);
    expect(seller.yaw).toBeCloseTo(1, 1);
    expect([seller.seated, guest.seated]).toEqual([false, true]);
    expect(crowd.sitters).toContain(guest.look);
    // Yang duduk disapa tanpa memutar badannya.
    crowd.greet(guest, { x: guest.x + 1, z: guest.z }, 1);
    run(0.5);
    expect(guest.seated).toBe(true);
    expect(guest.yaw).toBeCloseTo(-1, 1);
    run(1);
    expect(guest.state).toBe("post");
    // Terdorong pergi: kembali ke gerobaknya.
    seller.x += p.dx * -1.5;
    seller.z += p.dz * -1.5;
    run(8);
    expect(Math.hypot(seller.x - at.x, seller.z - at.z)).toBeLessThan(0.45);
    // Gerobaknya sudah jauh: orangnya ikut hilang.
    crowd.posts = [];
    run(1);
    expect(crowd.list.length).toBe(0);
  });

  it("disapa dari dekat, berhenti, menoleh, lalu berjalan lagi", async () => {
    const city = await createCity();
    city.ensure(spawn.x, spawn.z);
    city.world.step();
    const crowd = new Pedestrians(RAPIER, city.world, graph, () => true, seeded(11));
    crowd.looks = 7;
    crowd.target = 1;
    const focus: CrowdFocus = { x: spawn.x, z: spawn.z, viewX: 0, viewZ: 1, player: null, car: { x: 9999, z: 0, yaw: 0, vx: 0, vz: 0 } };
    for (let i = 0; i < 600 && !crowd.list.length; i++) crowd.update(1 / 60, focus);
    const c = crowd.list[0];
    const me = { x: c.x + 1.4, z: c.z };
    expect(crowd.nearby(me.x + 5, me.z, -Math.PI / 2)).toBeNull();
    expect(crowd.nearby(me.x, me.z, -Math.PI / 2)).toBe(c);
    crowd.greet(c, me, 2);
    for (let i = 0; i < 90; i++) crowd.update(1 / 60, { ...focus, player: me });
    expect(c.state).toBe("talk");
    expect(c.speed).toBeLessThan(0.05);
    expect(Math.abs(wrapAngle(c.yaw - Math.atan2(me.x - c.x, me.z - c.z)))).toBeLessThan(0.1);
    for (let i = 0; i < 90; i++) crowd.update(1 / 60, focus);
    expect(c.state).toBe("walk");
    // Pemain yang berjalan menembus warga membuat warga mundur, bukan tertembus.
    for (let i = 0; i < 30; i++) {
      me.x = c.x + 0.4 - i * 0.01;
      me.z = c.z;
      crowd.update(1 / 60, { ...focus, player: me });
      expect(Math.hypot(c.x - me.x, c.z - me.z)).toBeGreaterThan(0.5);
    }
  });
});

describe("animasi dan dialog", () => {
  it("klip memuat semua gerakan dengan rotasi satuan dan langkah yang wajar", () => {
    const file = readFileSync(join(process.cwd(), "public", "models", "people", "clips.bin"));
    const library = new MotionLibrary(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
    for (const sex of ["m", "f"] as const) {
      const set = library.for(sex, 0.86);
      for (const name of ["walk", "run", "breathe", "wave", "sit"] as const) {
        const { clip, seconds } = set[name]!;
        expect(seconds).toBeGreaterThan(0.4);
        const turn = clip.tracks.find((t) => t.name === "LThigh.quaternion")!;
        for (let i = 0; i < turn.values.length; i += 4) expect(Math.hypot(...turn.values.slice(i, i + 4))).toBeCloseTo(1, 2);
      }
      expect(set.walk!.speed).toBeGreaterThan(1);
      expect(set.run!.speed).toBeGreaterThan(set.walk!.speed * 1.8);
    }
  });

  it("setiap ucapan punya arti dan sesekali menyebut nama jalan", () => {
    const lines = Array.from({ length: 24 }, (_, i) => pickLine(i, "Jalan Tunjungan"));
    expect(lines.every((l) => l.text && l.meaning)).toBe(true);
    expect(lines.some((l) => l.text.includes("Tunjungan"))).toBe(true);
    expect(new Set(lines.map((l) => l.text)).size).toBeGreaterThan(6);
    expect(Object.keys(PLACES).sort()).toEqual(Object.keys(manifest.landmarks).sort());
  });
});
