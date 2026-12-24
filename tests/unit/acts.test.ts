import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import RAPIER from "@dimforge/rapier3d-compat";
import { beforeAll, describe, expect, it } from "vitest";
import { GROUND_GROUPS, WALL_GROUPS } from "@/game/core/collisionGroups";
import { Acts } from "@/game/people/acts/Acts";
import { COURTS, Court, loft } from "@/game/people/acts/Court";
import { findWall } from "@/game/people/acts/Lean";
import { MENU, offerLine } from "@/game/people/acts/snacks";
import { snub } from "@/game/people/acts/attitude";
import { panelGap, SPOT, SPOT_FIELDS } from "@/game/people/acts/spots";
import { buildChunkGeometry } from "@/game/world/chunkGeometry";
import { chunk, graphFile, manifest, version } from "./realMap";
import { RoadGraph } from "@/game/geo/roadGraph";
import { Signals } from "@/game/traffic/Signals";
import { Traffic } from "@/game/traffic/Traffic";
import { SERVICES } from "@/game/people/acts/Ride";
import { SPECS } from "@/game/vehicle/config";

beforeAll(() => RAPIER.init());

const DT = 1 / 60;
function yard(): RAPIER.World {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = DT;
  world.createCollider(RAPIER.ColliderDesc.cuboid(60, 1, 60).setTranslation(0, -1, 0).setCollisionGroups(GROUND_GROUPS));
  return world;
}

/** Jarak tegak terkecil dari `y` ke segitiga yang menutupi titik (x, z), dengan kelonggaran 8 cm ke samping. */
function seatGap(mesh: { position: Float32Array; index?: ArrayLike<number> | null }, x: number, z: number, y: number): number {
  const { position: p, index } = mesh;
  const corner = (k: number) => (index ? index[k] : k) * 3;
  let least = Infinity;
  for (let k = 0; k < (index ? index.length : p.length / 3); k += 3) {
    const [a, b, c] = [corner(k), corner(k + 1), corner(k + 2)];
    if (Math.abs(p[a + 1] - y) > 0.2 || Math.abs(p[a] - x) > 4 || Math.abs(p[a + 2] - z) > 4) continue;
    const area = (p[b] - p[a]) * (p[c + 2] - p[a + 2]) - (p[c] - p[a]) * (p[b + 2] - p[a + 2]);
    if (Math.abs(area) < 1e-5) continue;
    for (const [ox, oz] of [[0, 0], [0.08, 0], [-0.08, 0], [0, 0.08], [0, -0.08]]) {
      const [px, pz] = [x + ox - p[a], z + oz - p[a + 2]];
      const v = (px * (p[c + 2] - p[a + 2]) - (p[c] - p[a]) * pz) / area;
      const w = ((p[b] - p[a]) * pz - px * (p[b + 2] - p[a + 2])) / area;
      if (v < 0 || w < 0 || v + w > 1) continue;
      least = Math.min(least, Math.abs(p[a + 1] + v * (p[b + 1] - p[a + 1]) + w * (p[c + 1] - p[a + 1]) - y));
    }
  }
  return least;
}

describe("tempat duduk dan lapak dari peta", () => {
  it("tiap kursi berada tepat di atas dudukan yang digambar", () => {
    let seats = 0;
    const menus = new Set<number>();
    for (const id of manifest.chunks.filter((_, i) => i % 5 === 0)) {
      const g = buildChunkGeometry(chunk(id), manifest.waterLevel);
      const points = [...Object.values(g) as unknown[]].flatMap((v) => (v && typeof v === "object" && "position" in v ? [v as { position: Float32Array; index?: ArrayLike<number> | null }] : []));
      expect(points.length).toBeGreaterThan(0);
      for (let i = 0; i < g.spots.length; i += SPOT_FIELDS) {
        const [kind, x, z, , a] = g.spots.subarray(i, i + SPOT_FIELDS);
        if (kind === SPOT.stall) {
          menus.add(a);
          expect(MENU[a], `papan ${a}`).toBeDefined();
          expect(offerLine(a, 0)?.replies).toHaveLength(2);
        }
        if (kind !== SPOT.seat) continue;
        seats++;
        // Bidang dudukan tepat di bawah kursi, bukan sudut terdekatnya: bangku halte satu papan sepanjang 2,6 m.
        let least = Infinity;
        for (const mesh of points) least = Math.min(least, seatGap(mesh, x, z, a + 0.12));
        expect(least, `kursi di ${id}`).toBeLessThan(0.05);
      }
    }
    expect(seats).toBeGreaterThan(20);
    expect(menus.size).toBeGreaterThan(3);
    expect(existsSync(join("public", "maps", "surabaya-pusat", version)) && readdirSync("src/game/people/acts").length).toBeGreaterThan(5);
  });
});

describe("papan halte dan kamera", () => {
  const stop = { kind: SPOT.stop, x: 10, z: 20, yaw: 0, a: 0, b: 1 };
  const head = { x: 10.4, y: 1.4, z: 20 };
  it("menahan kamera di depan papan, dan bebas dari samping", () => {
    const k = panelGap(stop, 0, head, { x: 10.4, y: 1.7, z: 16.6 });
    expect(20 - 3.4 * k).toBeGreaterThan(18.8);
    expect(k).toBeGreaterThan(0.25);
    expect(panelGap(stop, 0, head, { x: 13.8, y: 1.7, z: 20 })).toBe(1);
    expect(panelGap(stop, 0, head, { x: 10.4, y: 1.7, z: 23.4 })).toBe(1);
    expect(panelGap(stop, 0, { x: 10, y: 1, z: 26 }, { x: 10, y: 6, z: 14 })).toBe(1);
  });
});

describe("bersandar", () => {
  const wall = (world: RAPIER.World, w: number, h: number) => {
    world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, 0.1).setTranslation(0, h / 2, 1).setCollisionGroups(WALL_GROUPS));
    world.step();
  };
  const at = { x: 0, y: 0, z: 0.3, yaw: 0 };
  it("memilih tembok datar dan menghadap keluar", () => {
    const world = yard();
    wall(world, 4, 3);
    const found = findWall(RAPIER, world, at)!;
    expect(found.z).toBeCloseTo(0.9, 2);
    expect(Math.cos(found.yaw)).toBeCloseTo(-1, 3);
  });
  it.each([["tiang", 0.3, 3], ["pagar rendah", 4, 1]])("menolak %s", (_, w, h) => {
    const world = yard();
    wall(world, w, h);
    expect(findWall(RAPIER, world, at)).toBeNull();
  });
});

describe("basket", () => {
  const play = (hold: number, random: () => number) => {
    const world = yard();
    const court = new Court(RAPIER, world, { x: 0, z: 0, yaw: 0, length: 28, width: 15 }, 0, random, () => {});
    const pose = { x: 0.6, y: 0, z: 7, yaw: 0 };
    court.grab();
    for (let i = 0; i < 260; i++) {
      court.steer(DT, { x: 0, y: 0, run: false, jump: i * DT < hold }, pose, 0, 0, () => {});
      world.step();
      court.afterStep();
    }
    return court;
  };
  it("lemparan yang pas masuk ring, yang tergesa meleset", () => {
    expect(play(0.5, () => 0.5).made).toBe(1);
    const rushed = play(0.03, () => 0.98);
    expect([rushed.tries, rushed.made]).toEqual([1, 0]);
  });
  it("lengkungnya melewati atas ring", () => {
    const v = loft({ x: 0, y: 2, z: 0 }, { x: 0, y: 3.05, z: 6 });
    expect(2 + (v.y * v.y) / (2 * 9.81)).toBeGreaterThan(3.7);
  });
  it("lapangannya berasal dari peta dan berukuran wajar", () => {
    expect(COURTS).toHaveLength(5);
    for (const c of COURTS) expect(c.length / c.width).toBeGreaterThan(1.5);
  });
});

describe("tombol menyapa", () => {
  /** Pemain di titik nol, seorang warga 1,5 m di depannya, dan bangku yang baru terlihat lebih dekat. */
  function scene() {
    const world = yard();
    const citizen = { x: 0, y: 0, z: 1.5, yaw: Math.PI, state: "walk", seated: false };
    const greeted: unknown[] = [];
    const walked: unknown[] = [];
    let seats: { x: number; z: number }[] = [];
    const current = { x: 0, y: 0, z: 0, yaw: 0 };
    const session = {
      footCamera: {}, mode: "free", talking: false, canDrive: false, traffic: null, viewer: current,
      player: { mode: "foot", driving: false, pose: current, walker: { current, grounded: true, speed: 0 }, walkTo: (...a: unknown[]) => walked.push(a) },
      people: { list: [citizen], nearby: () => (citizen.z < 2.6 ? citizen : null), open: () => citizen.state === "walk" },
      placeNear: () => null, greetCitizen: (c: unknown) => greeted.push(c),
    };
    const streamer = { spotsNear: (_x: number, _z: number, _r: number, kind: number) => (kind === SPOT.seat ? seats : []), solid: () => false };
    const acts = new Acts(session as never, { rapier: RAPIER, world, streamer } as never);
    const wait = (seconds: number) => { for (let t = 0; t < seconds; t += DT) acts.step(DT); };
    const text = () => acts.prompts().map((p) => p.text);
    return { acts, citizen, greeted, walked, wait, text, bench: () => (seats = [{ x: 0.6, z: 0, yaw: 0, a: 0.458, b: 0, kind: SPOT.seat } as never]) };
  }

  it("tetap menyapa bila petunjuknya baru saja berganti menjadi duduk", () => {
    const s = scene();
    s.wait(0.3);
    expect(s.text()).toContain("Sapa");
    s.bench();
    s.wait(0.22);
    s.acts.press("E");
    expect(s.greeted).toEqual([s.citizen]);
    expect(s.walked).toEqual([]);
  });

  it("duduk bila petunjuk duduk sudah cukup lama terbaca", () => {
    const s = scene();
    s.wait(0.3);
    s.text();
    s.bench();
    s.wait(0.22);
    expect(s.text()).toEqual(["Duduk"]);
    s.wait(0.5);
    s.acts.press("E");
    expect(s.greeted).toEqual([]);
    expect(s.walked).toHaveLength(1);
  });

  it("tidak menyapa warga yang sudah jauh atau sedang terjatuh", () => {
    for (const gone of [{ z: 5 }, { state: "fall" }]) {
      const s = scene();
      s.wait(0.3);
      expect(s.text()).toContain("Sapa");
      s.bench();
      Object.assign(s.citizen, gone);
      s.acts.press("E");
      expect(s.greeted).toEqual([]);
    }
  });
});

describe("sikap", () => {
  it("ketus selalu bisa dimintai maaf dan tidak menyebut pagi di malam hari", () => {
    for (let i = 0; i < 12; i++) {
      const line = snub(i, 20, false);
      expect(line.text).not.toMatch(/isuk/i);
      expect(line.replies).toHaveLength(2);
      expect(line.replies.every((r) => r.meaning)).toBe(true);
    }
  });
});

describe("angkot", () => {
  it("datang dipanggil, menepi di dekat penumpang, lalu jalan lagi", () => {
    const world = yard();
    const graph = new RoadGraph(graphFile);
    const traffic = new Traffic({ rapier: RAPIER, world, graph, file: graphFile, signals: new Signals(graphFile.signals), boundary: manifest.boundary, ready: () => true, random: (() => { let n = 7; return () => (n = (n * 16807) % 2147483647) / 2147483647; })() });
    const { x, z } = manifest.spawn;
    const pose = graph.poseOnRoad(x, z, manifest.spawn)!;
    const width = graph.nearest(pose.x, pose.z, 30)!.edge.width;
    // Penumpang di trotoar kiri.
    const at = { x: pose.x + pose.dz * width * 0.5, z: pose.z - pose.dx * width * 0.5 };
    const focus = { x: at.x, z: at.z, viewX: pose.dx, viewZ: pose.dz, cars: [], foot: at };
    traffic.target = 30;
    traffic.fill(focus);
    const run = (seconds: number, until: () => boolean) => {
      for (let i = 0; i < seconds * 60; i++) {
        traffic.step(DT, focus);
        world.step();
        traffic.afterStep(DT);
        if (until()) return true;
      }
      return false;
    };
    let next = null as ReturnType<Traffic["coming"]>;
    let wait = 0;
    expect(run(70, () => {
      if (wait-- <= 0) wait = traffic.bring("angkot", at.x, at.z) ? 900 : 60;
      return !!(next = traffic.coming(at.x, at.z, ["angkot"]));
    })).toBe(true);
    const angkot = next!;
    traffic.call(angkot, at.x, at.z);
    expect(run(40, () => angkot.speed < 0.1 && angkot.hail!.missed === false && Math.hypot(angkot.current.x - at.x, angkot.current.z - at.z) < 7)).toBe(true);
    const from = { ...angkot.current };
    // Penumpangnya sudah di dalam, tidak lagi berdiri di jalan.
    Object.assign(focus, { foot: null });
    traffic.resume(angkot, true);
    expect(run(40, () => Math.hypot(angkot.current.x - from.x, angkot.current.z - from.z) > 20)).toBe(true);
    expect(SERVICES.angkot.fare).toBeGreaterThan(0);
    expect(SPECS.angkot).toBeDefined();
  });
});
