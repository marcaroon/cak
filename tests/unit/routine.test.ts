import { describe, expect, it } from "vitest";
import { RoadGraph } from "@/game/geo/roadGraph";
import { crossingPlaces, journey } from "@/game/people/journey";
import { options, plan, PRAYERS, REACH, type Destination, type Purpose } from "@/game/people/routine";
import { SidewalkNet } from "@/game/people/SidewalkNet";
import { graphFile } from "./realMap";

function seeded(seed: number): () => number {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

const places: Destination[] = graphFile.places.map(([kind, name, x, z]) => ({ kind, name, x: x / 100, z: z / 100 }));
const graph = new RoadGraph(graphFile);
const net = new SidewalkNet(graph);
const painted = graphFile.crossings.map(([edge, s]) => ({ edge, s: s / 100 }));
const zebras = crossingPlaces(net, graph.edges, painted);

describe("jadwal warga", () => {
  /** Urusan yang mungkin pada jam ini di dekat suatu tempat. */
  const doing = (hour: number, near: RegExp, rain = 0): Set<Purpose> => {
    const at = places.find((p) => near.test(p.name))!;
    return new Set(options({ hour, rain }, at.x, at.z, places).map((o) => o.habit.purpose));
  };

  it("berbeda menurut jam dan tempat", () => {
    const market = /Pasar Genteng/;
    expect(doing(6.4, market)).toContain("market");
    expect(doing(6.4, market)).toContain("sweep");
    expect(doing(11.6, market)).toContain("lunch");
    expect(doing(19.5, market)).toContain("hangout");
    expect(doing(2, market)).toEqual(new Set(["stroll"]));
    const school = /SMP Muhammadiyah 2/;
    expect(doing(6.4, school)).toContain("school");
    expect(doing(13, school)).toContain("pupil");
    expect(doing(19.5, school)).not.toContain("pupil");
  });

  it("orang menuju masjid menjelang waktu salat, dan gereja tidak ikut dianggap masjid", () => {
    for (const hour of PRAYERS) expect(doing(hour - 0.1, /Masjid Genteng/)).toContain("mosque");
    expect(doing(9, /Masjid Genteng/)).not.toContain("mosque");
    const random = seeded(4);
    const at = places.find((p) => /Masjid Genteng/.test(p.name))!;
    let gone = 0;
    for (let i = 0; i < 300; i++) {
      const e = plan({ hour: 11.4, rain: 0 }, at.x, at.z, places, random);
      if (e.purpose !== "mosque") continue;
      gone++;
      expect(e.goal!.name).toMatch(/Masjid/);
      expect(Math.hypot(e.goal!.x - at.x, e.goal!.z - at.z)).toBeLessThan(REACH);
    }
    expect(gone).toBeGreaterThan(20);
  });

  it("saat hujan orang yang hanya jalan-jalan jauh berkurang", () => {
    const at = places.find((p) => /Tunjungan Electronic/.test(p.name))!;
    const share = (rain: number) => {
      const random = seeded(8);
      let n = 0;
      for (let i = 0; i < 400; i++) if (["sightsee", "hangout", "jog"].includes(plan({ hour: 19.5, rain }, at.x, at.z, places, random).purpose)) n++;
      return n / 400;
    };
    expect(share(0.6)).toBeLessThan(share(0) * 0.5);
  });
});

describe("perjalanan di trotoar", () => {
  it("menemukan jalan ke tempat di sekitarnya dan jalan lebar hanya diseberangi di zebra cross", () => {
    const random = seeded(2);
    let found = 0;
    let tried = 0;
    let crossed = 0;
    let slowest = 0;
    for (const p of places.filter((p) => net.beside(p.x, p.z))) {
      for (let i = 0; i < 4; i++) {
        const from = net.pick(p.x, p.z, 40, 250, random);
        if (!from) continue;
        tried++;
        const start = performance.now();
        const way = journey(net, zebras, from, p.x, p.z);
        slowest = Math.max(slowest, performance.now() - start);
        if (!way) continue;
        found++;
        expect(way.points.filter((w) => !w.over)).toHaveLength(1);
        const end = way.points[way.points.length - 1];
        expect(end.over).toBeNull();
        for (const { spot, over } of way.points) {
          if (!over) continue;
          crossed++;
          expect(over.edge).toBe(spot.edge);
          expect(over.dir * over.side).toBe(-spot.dir * spot.side);
          const s = spot.dir > 0 ? spot.s : net.length(spot.edge) - spot.s;
          expect(zebras.get(spot.edge.id)!.some((z) => Math.abs(z - s) < 0.01)).toBe(true);
          if (spot.edge.width > 9) expect(painted.some((z) => z.edge === spot.edge.id && Math.abs(z.s - s) < 0.01)).toBe(true);
        }
      }
    }
    expect(found / tried).toBeGreaterThan(0.4);
    expect(crossed).toBeGreaterThan(5);
    expect(slowest).toBeLessThan(25);
  });
});
