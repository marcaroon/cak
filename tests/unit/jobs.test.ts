import { beforeEach, describe, expect, it, vi } from "vitest";
import { distanceToBoundary } from "@/game/core/boundary";
import { Navigator } from "@/game/geo/Navigator";
import { RoadGraph } from "@/game/geo/roadGraph";
import { Jobs, mealAt, STOP_RADIUS, type Courier, type JobEvent } from "@/game/jobs/Jobs";
import { addTrip, readLedger } from "@/game/jobs/ledger";
import { LaneNet } from "@/game/traffic/LaneNet";
import { FIXED_DT } from "@/game/vehicle/config";
import { graphFile, manifest } from "./realMap";

const graph = new RoadGraph(graphFile);
const net = new LaneNet(graph, graphFile, manifest.boundary);
const navigator = new Navigator(net);
const reachable = navigator.connected(navigator.locate(manifest.spawn.x, manifest.spawn.z)!);
const places = graphFile.places.map(([kind, name, x, z]) => ({ kind, name, x: x / 100, z: z / 100 }));

function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 2 ** 32;
  };
}

function setup(seed = 3, vehicle: Courier["vehicle"] = "hatchback") {
  const events: JobEvent[] = [];
  const jobs = new Jobs(navigator, places, (s) => s.edge.core && distanceToBoundary(manifest.boundary, s.x, s.z) > 30 && reachable(s), (e) => events.push(e), seeded(seed));
  const { spawn } = manifest;
  const me: Courier = { x: spawn.x, z: spawn.z, dx: spawn.dx, dz: spawn.dz, vx: 0, vz: 0, impact: 0, vehicle, hour: 12 };
  const run = (seconds: number) => {
    for (let i = 0; i < seconds / FIXED_DT; i++) {
      jobs.step(FIXED_DT, me);
      me.impact = 0;
    }
  };
  const goTo = (p: { x: number; z: number }) => {
    me.x = p.x;
    me.z = p.z;
    jobs.jump();
  };
  return { jobs, events, me, run, goTo };
}

describe("Navigator", () => {
  const jobs = setup().jobs;

  it("membuang sedikit saja tempat yang tidak terjangkau", () => {
    console.log(`titik henti: ${jobs.stops.length} dari ${places.length} tempat`);
    expect(jobs.stops.length).toBeGreaterThan(places.length * 0.75);
    for (const kind of ["food", "market", "hotel", "public"]) expect(jobs.stops.some((s) => s.kind === kind), kind).toBe(true);
  });

  it("menemukan rute antara semua pasangan titik henti dari sampel nyata", () => {
    const random = seeded(11);
    const any = () => jobs.stops[Math.floor(random() * jobs.stops.length)];
    for (let i = 0; i < 120; i++) {
      const [a, b] = [any(), any()];
      if (a === b) continue;
      const g = navigator.route(a, b);
      expect(g, `${a.name} ke ${b.name}`).not.toBeNull();
      const { path } = g!;
      const start = path.at(0, { x: 0, z: 0, dx: 0, dz: 0 });
      expect(Math.hypot(start.x - a.x, start.z - a.z)).toBeLessThan(a.edge.width / 2 + 6);
      const end = path.at(path.length, { x: 0, z: 0, dx: 0, dz: 0 });
      expect(Math.hypot(end.x - b.x, end.z - b.z)).toBeLessThan(b.edge.width / 2 + 6);
      // Tidak ada lompatan: jarak antartitik garis selalu masuk akal.
      expect(path.length).toBeGreaterThanOrEqual(Math.hypot(end.x - start.x, end.z - start.z) - 1);
    }
  });

  it("tidak pernah melawan arus di jalan satu arah", () => {
    const random = seeded(5);
    let checked = 0;
    for (let i = 0; i < 60; i++) {
      const [a, b] = [jobs.stops[Math.floor(random() * jobs.stops.length)], jobs.stops[Math.floor(random() * jobs.stops.length)]];
      const g = a !== b && navigator.route(a, b);
      if (!g) continue;
      const p = { x: 0, z: 0, dx: 0, dz: 0 };
      for (let s = 4; s < g.path.length - 4; s += 15) {
        g.path.at(s, p);
        // Ruas yang benar-benar dilalui: garis tengahnya dekat dan sejajar.
        const hit = graph.nearest(p.x, p.z, 8, (e) => e.oneway && !e.roadClass.startsWith("service"));
        if (!hit || Math.abs(hit.left) > hit.edge.width / 2 - 0.3) continue;
        const along = hit.dx * p.dx + hit.dz * p.dz;
        if (Math.abs(along) < 0.95) continue;
        const both = graph.nearest(p.x, p.z, 8, (e) => e !== hit.edge && !e.roadClass.startsWith("service"));
        if (both && both.distance < both.edge.width / 2 + 1) continue;
        // Putar balik lewat celah median sah selama terjadi di dalam simpang.
        const { points } = hit.edge;
        if ([0, points.length - 2].some((k) => Math.hypot(points[k] - p.x, points[k + 1] - p.z) < 25)) continue;
        checked++;
        expect(along, `${hit.edge.name} di ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`).toBeGreaterThan(0);
      }
    }
    expect(checked).toBeGreaterThan(200);
  });
});

describe("Jobs", () => {
  it("menawarkan pesanan dari tempat nyata dengan jarak dan ongkos wajar", () => {
    for (let seed = 1; seed <= 25; seed++) {
      const { jobs, events, run } = setup(seed);
      jobs.start();
      run(0.1);
      expect(events[0]?.type, `benih ${seed}`).toBe("offer");
      const { job } = jobs;
      expect(places.some((p) => p.name === job!.from.name) && places.some((p) => p.name === job!.to.name)).toBe(true);
      expect(job!.metres).toBeGreaterThan(300);
      expect(job!.metres).toBeLessThan(3050);
      expect(job!.pay % 500).toBe(0);
      expect(job!.pay).toBeGreaterThan(8000);
      expect(jobs.guide!.length).toBeGreaterThan(20);
    }
  });

  it("menyelesaikan pesanan makanan: ambil, antar, dibayar dengan tip", () => {
    const { jobs, events, run, goTo } = setup(4, "pickup");
    jobs.start();
    run(0.1);
    const job = jobs.job!;
    expect(job.kind).toBe("food");
    expect(job.cargo).toBe("makan siang");
    goTo(job.from.kerb);
    run(1);
    expect(jobs.phase).toBe("deliver");
    expect(jobs.target).toBe(job.to);
    goTo(job.to.kerb);
    run(1);
    const done = events.at(-1)!;
    expect(done).toMatchObject({ type: "done", result: { pay: job.pay, stars: 5, late: false } });
    expect((done as Extract<JobEvent, { type: "done" }>).result.tip).toBeGreaterThan(0);
    // Pesanan berikutnya datang sendiri setelah jeda.
    run(6);
    expect(jobs.job).not.toBeNull();
  });

  it("penumpang naik dulu sebelum diantar dan batal bila ditinggal", () => {
    const { jobs, me, run, goTo } = setup(2, "bus");
    jobs.start();
    run(0.1);
    const job = jobs.job!;
    expect(job.kind).toBe("ride");
    goTo(job.from.kerb);
    run(1);
    expect(jobs.phase).toBe("boarding");
    goTo({ x: me.x + STOP_RADIUS + 12, z: me.z });
    run(0.1);
    expect(jobs.phase).toBe("pickup");
    goTo(job.from.kerb);
    run(1);
    jobs.aboard = true;
    run(0.1);
    expect(jobs.phase).toBe("deliver");
  });

  it("mengemudi halus menjaga muatan, rem mendadak dan benturan merusaknya", () => {
    const { jobs, events, me, run, goTo } = setup(4, "pickup");
    jobs.start();
    run(0.1);
    goTo(jobs.job!.from.kerb);
    run(1);
    const accelerate = (a: number, seconds: number) => {
      for (let i = 0; i < seconds / FIXED_DT; i++) {
        me.vx += a * FIXED_DT;
        jobs.step(FIXED_DT, me);
      }
    };
    accelerate(2.5, 5);
    accelerate(-3, 4);
    expect(jobs.care).toBe(1);
    accelerate(4, 3);
    accelerate(-9, 1.4);
    expect(jobs.care).toBeLessThan(0.75);
    expect(jobs.care).toBeGreaterThan(0.3);
    expect(events.some((e) => e.type === "shaken")).toBe(true);
    for (let i = 0; i < 4; i++) {
      me.impact = 9;
      jobs.step(FIXED_DT, me);
    }
    expect(events.at(-1)!.type).toBe("lost");
    expect(jobs.job).toBeNull();
    expect(jobs.on).toBe(true);
  });

  it("terlambat dan menerobos lampu merah menurunkan bintang", () => {
    const { jobs, events, run, goTo } = setup(4, "pickup");
    jobs.start();
    run(0.1);
    const job = jobs.job!;
    goTo(job.from.kerb);
    run(1);
    jobs.fine();
    jobs.left = -5;
    goTo(job.to.kerb);
    run(1);
    expect(events.at(-1)).toMatchObject({ type: "done", result: { tip: 0, late: true, stars: 3.7 } });
  });

  it("menghitung ulang rute saat pemain menyimpang", () => {
    const { jobs, run, goTo } = setup(8);
    jobs.start();
    run(0.1);
    const before = jobs.guide;
    const other = jobs.stops.find((s) => jobs.guide!.project(s.x, s.z).distance > 120)!;
    goTo(other);
    run(2);
    expect(jobs.guide).not.toBe(before);
    expect(jobs.guide!.project(other.x, other.z).distance).toBeLessThan(12);
  });

  it("menyebut hidangan sesuai jam", () => {
    expect([7, 12, 16, 19, 1].map(mealAt)).toEqual(["sarapan", "makan siang", "jajanan sore", "makan malam", "camilan malam"]);
  });
});

describe("catatan penghasilan", () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  });

  it("menjumlahkan perjalanan dan tahan terhadap data rusak", () => {
    addTrip(12000, 5);
    expect(addTrip(9000, 4)).toEqual({ trips: 2, earned: 21000, stars: 9 });
    store.set("surabaya-drive:narik", '{"trips":"x"}');
    expect(readLedger()).toEqual({ trips: 0, earned: 0, stars: 0 });
    store.set("surabaya-drive:narik", "{rusak");
    expect(readLedger().trips).toBe(0);
  });
});
