import RAPIER from "@dimforge/rapier3d-compat";
import { beforeAll, describe, expect, it } from "vitest";
import { GROUND_GROUPS } from "@/game/core/collisionGroups";
import { RoadGraph } from "@/game/geo/roadGraph";
import { LaneNet } from "@/game/traffic/LaneNet";
import { bend, Path } from "@/game/traffic/Path";
import { ALL_RED, Signals, YELLOW } from "@/game/traffic/Signals";
import { Traffic, type TrafficFocus } from "@/game/traffic/Traffic";
import { FLEET } from "@/game/traffic/fleet";
import { FIXED_DT, SPECS } from "@/game/vehicle/config";
import { graphFile, manifest } from "./realMap";

const graph = new RoadGraph(graphFile);

function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

beforeAll(async () => {
  await RAPIER.init();
});

function createTraffic(x: number, z: number, target: number, seed = 7) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = FIXED_DT;
  world.createCollider(RAPIER.ColliderDesc.cuboid(4000, 1, 4000).setTranslation(0, -1, 0).setCollisionGroups(GROUND_GROUPS));
  world.step();
  const traffic = new Traffic({ rapier: RAPIER, world, graph, file: graphFile, boundary: manifest.boundary, ready: () => true, random: seeded(seed) });
  traffic.target = target;
  const focus: TrafficFocus = { x, z, viewX: 0, viewZ: 1, cars: [], foot: null };
  const run = (seconds: number, each?: () => void) => {
    for (let i = 0; i < seconds / FIXED_DT; i++) {
      traffic.step(FIXED_DT, focus);
      world.step();
      traffic.afterStep(FIXED_DT);
      each?.();
    }
  };
  traffic.fill(focus);
  return { traffic, world, focus, run };
}

describe("lintasan", () => {
  it("menggeser garis ke kiri arah jalan dan menjaga panjangnya", () => {
    const north = new Path(Float32Array.from([0, 0, 0, -50]));
    const left = north.offset(2);
    // Menghadap utara (-Z), kiri adalah barat (-X).
    expect(left.at(10, { x: 0, z: 0, dx: 0, dz: 0 })).toMatchObject({ x: -2, z: -10 });
    expect(left.length).toBeCloseTo(50);
    expect(left.project(-3, -20)).toMatchObject({ s: 20, left: 1 });
  });

  it("kurva simpang menyambung posisi dan arah", () => {
    const c = bend({ x: 0, z: 0, dx: 0, dz: 1 }, { x: 8, z: 8, dx: 1, dz: 0 });
    const end = c.at(c.length, { x: 0, z: 0, dx: 0, dz: 0 });
    expect(Math.hypot(end.x - 8, end.z - 8)).toBeLessThan(0.01);
    expect(end.dx).toBeGreaterThan(0.95);
    // Mendekati seperempat lingkaran berjari-jari 8 m.
    expect(c.length).toBeGreaterThan(11.5);
    expect(c.length).toBeLessThan(13.5);
  });
});

describe("jaringan lajur", () => {
  const net = new LaneNet(graph, graphFile, manifest.boundary);

  it("menempatkan lajur di kiri untuk jalan dua arah dan selalu di dalam aspal", () => {
    for (const lane of net.lanes) {
      const { edge } = lane.link;
      expect(Math.abs(lane.offset)).toBeLessThan(edge.width / 2);
      if (!edge.oneway) expect(lane.offset).toBeGreaterThan(0);
    }
  });

  it("menaati larangan belok dan jalan satu arah", () => {
    for (const l of net.all) {
      if (l.edge.oneway) expect(l.forward).toBe(true);
      for (const t of l.out) {
        expect(t.to.from).toBe(l.to);
        const banned = graphFile.restrictions.some(([kind, from, node, to]) => kind.startsWith("no_") && kind !== "no_u_turn" && from === l.edge.way && node === l.to && to === t.to.edge.way);
        expect(banned).toBe(false);
      }
    }
  });

  it("sebagian besar jaringan utama tersambung", () => {
    const main = net.all.filter((l) => l.rank >= 3);
    expect(main.filter((l) => !l.dead).length / main.length).toBeGreaterThan(0.95);
  });
});

describe("lampu merah", () => {
  const signals = new Signals(graphFile.signals);

  it("tidak pernah memberi hijau pada dua fase sekaligus dan selalu ada jeda kuning", () => {
    const seen = new Map<number, Set<string>>();
    for (let t = 0; t < 240; t += 0.25) {
      signals.time = t;
      const open = new Map<number, number>();
      for (const h of signals.heads) {
        const { color, left } = signals.state(h);
        expect(left).toBeGreaterThan(0);
        (seen.get(h.id) ?? seen.set(h.id, new Set()).get(h.id)!).add(color);
        if (color === "red") continue;
        expect(open.get(h.junction) ?? h.phase).toBe(h.phase);
        open.set(h.junction, h.phase);
      }
    }
    for (const colors of seen.values()) expect(colors.size).toBe(3);
    expect(YELLOW + ALL_RED).toBe(5);
  });

  it("mendeteksi garis henti yang dilewati searah laju", () => {
    const h = signals.heads[0];
    const at = (d: number): [number, number] => [h.x + h.dx * d, h.z + h.dz * d];
    expect(signals.crossed(...at(-0.4), ...at(0.4), () => 6)).toBe(h);
    expect(signals.crossed(...at(0.4), ...at(-0.4), () => 6)).toBeNull();
  });

  it("tidak menghitung garis henti jalan sebelah di simpang serong", () => {
    const h = signals.heads.find((o) => graph.edges[o.edge].name === "Jalan Praban" && Math.hypot(o.x + 279, o.z + 19.45) < 1)!;
    // Motor dari Jalan Baliwerti, 63 derajat dari arah Jalan Praban.
    const [dx, dz] = [-0.717, 0.697];
    expect(signals.crossed(h.x - dx * 0.2, h.z - dz * 0.2, h.x + dx * 0.2, h.z + dz * 0.2, () => 6)).not.toBe(h);
    expect(signals.crossed(h.x - h.dx * 0.2, h.z - h.dz * 0.2, h.x + h.dx * 0.2, h.z + h.dz * 0.2, () => 6)).toBe(h);
  });
});

describe("arus kendaraan di peta asli", () => {
  it("mengalir, menaati lampu, dan tidak saling menembus", () => {
    // Simpang Siola dan Tunjungan.
    const { traffic, run, focus } = createTraffic(-300, 0, 34);
    expect(traffic.movers.length).toBeGreaterThan(25);
    let violations = 0;
    let overlaps = 0;
    let samples = 0;
    let moving = 0;
    let close = 0;
    let tick = 0;
    const travelled = new Map<number, number>();
    const width = (edge: number) => graph.edges[edge].width / 2;
    run(150, () => {
      for (const m of traffic.movers) {
        travelled.set(m.id, (travelled.get(m.id) ?? 0) + m.speed * FIXED_DT);
        const { size } = FLEET[m.kind];
        const f = size.l / 2;
        const [sx, cx] = [Math.sin(m.yaw) * f, Math.cos(m.yaw) * f];
        const h = traffic.signals.crossed(m.previous.x + sx, m.previous.z + cx, m.current.x + sx, m.current.z + cx, width);
        if (h && traffic.signals.state(h).color === "red") violations++;
      }
      if (tick++ % 30) return;
      const list = traffic.movers;
      for (let i = 0; i < list.length; i++) {
        samples++;
        if (list[i].speed > 1) moving++;
        if (Math.hypot(list[i].current.x - focus.x, list[i].current.z - focus.z) < 120) close++;
        for (let j = 0; j < i; j++) {
          const d = Math.hypot(list[i].current.x - list[j].current.x, list[i].current.z - list[j].current.z);
          if (d < (FLEET[list[i].kind].size.w + FLEET[list[j].kind].size.w) / 2 - 0.25) overlaps++;
        }
      }
    });
    const stuck = traffic.movers.filter((m) => m.waited > 60);
    if (process.env.TELEMETRY) {
      const far = [...travelled.values()];
      console.log({ violations, overlaps, samples, moving: moving / samples, close: close / samples, vehicles: travelled.size, metres: far.reduce((a, b) => a + b, 0) / far.length, stuck: stuck.map((m) => [m.kind, m.current.x.toFixed(0), m.current.z.toFixed(0), m.gap.toFixed(1), m.stop.toFixed(1)]) });
    }
    expect(violations).toBe(0);
    expect(overlaps / samples).toBeLessThan(0.02);
    expect(moving / samples).toBeGreaterThan(0.4);
    // Kendaraan yang dihitung tapi jauh di luar pandangan tidak membuat kota terasa ramai.
    expect(close / samples).toBeGreaterThan(0.4);
    expect(stuck.length).toBeLessThan(3);
    expect(traffic.movers.every((m) => Math.hypot(m.current.x - focus.x, m.current.z - focus.z) < 320)).toBe(true);
  }, 60_000);

  it("berhenti di belakang mobil pemain yang diam lalu membunyikan klakson", () => {
    const { traffic, focus, run } = createTraffic(-300, 0, 0);
    traffic.target = 1;
    while (!traffic.movers.length || traffic.movers[0].pieces[0].path.length - traffic.movers[0].s < 40) {
      traffic.clear();
      traffic.fill(focus);
    }
    const m = traffic.movers[0];
    const p = m.pieces[0].path.at(m.s + 32, { x: 0, z: 0, dx: 0, dz: 0 });
    const { edge } = m.pieces[0].lane!.link;
    // Barisan mobil menutup seluruh lebar jalan supaya tidak bisa disalip.
    focus.cars = [-6, -4, -2, 0, 2, 4, 6].map((k) => ({ x: p.x + p.dz * k, z: p.z - p.dx * k, yaw: Math.atan2(p.dx, p.dz), vx: 0, vz: 0, size: SPECS.hatchback.size }));
    let honks = 0;
    run(20, () => {
      honks += traffic.honks.length;
      traffic.honks.length = 0;
    });
    expect(edge.width).toBeLessThan(15);
    expect(m.speed).toBeLessThan(0.05);
    const gap = Math.hypot(m.current.x - p.x, m.current.z - p.z) - FLEET[m.kind].size.l / 2 - SPECS.hatchback.size.l / 2;
    expect(gap).toBeGreaterThan(0.3);
    expect(gap).toBeLessThan(8);
    expect(honks).toBeGreaterThan(0);
  });

  it("terlempar saat ditabrak lalu kembali ke lajur", () => {
    const { traffic, focus, run, world } = createTraffic(-300, 0, 1, 3);
    const m = traffic.movers[0];
    focus.x = m.current.x;
    focus.z = m.current.z;
    run(0.2);
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 40, 0));
    expect(body.isValid()).toBe(true);
    const side = { x: Math.cos(m.yaw), z: -Math.sin(m.yaw) };
    focus.cars = [{ x: m.current.x + side.x * 1.1, z: m.current.z + side.z * 1.1, yaw: m.yaw, vx: -side.x * 6, vz: -side.z * 6, size: SPECS.hatchback.size }];
    run(0.05);
    expect(m.state).toBe("loose");
    focus.cars = [];
    run(9);
    expect(["drive", "rising"]).toContain(m.state);
    expect(1 - 2 * (m.current.qx ** 2 + m.current.qz ** 2)).toBeGreaterThan(0.9);
  });

  it("menampilkan kendaraan parkir terdekat dan melepasnya saat dipinjam", () => {
    const first = graphFile.parked[0];
    const { traffic, run } = createTraffic(first[1] / 100, first[2] / 100, 0);
    run(0.1);
    expect(traffic.parked.length).toBeGreaterThan(3);
    const near = traffic.nearestParked(first[1] / 100, first[2] / 100, 3)!;
    expect(near.kind).toBe(first[0]);
    const before = traffic.parked.length;
    traffic.take(near);
    run(1);
    expect(traffic.parked).not.toContain(near);
    expect(traffic.parked.length).toBeLessThanOrEqual(before);
  });

  it("meminjamkan motor yang sisi naiknya ditempati pemain, bukan motor yang menempel di sebelahnya", () => {
    const first = graphFile.parked.find(([kind]) => kind === "motor")!;
    const { traffic, run } = createTraffic(first[1] / 100, first[2] / 100, 0);
    run(0.1);
    const bikes = traffic.parked.filter((a) => FLEET[a.kind].bike);
    expect(bikes.length).toBeGreaterThan(5);
    expect(new Set(bikes.map((a) => a.kind)).size).toBeGreaterThan(1);
    for (const a of bikes) {
      const out = FLEET[a.kind].size.w / 2 + 0.62;
      expect(traffic.nearestParked(a.current.x + Math.cos(a.yaw) * out, a.current.z - Math.sin(a.yaw) * out, 2.2)).toBe(a);
    }
  });
});
