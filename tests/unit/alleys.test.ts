import { describe, expect, it } from "vitest";
import type { BuildingData, ChunkData } from "@/game/geo/mapTypes";
import { GLYPHS } from "@/game/world/alleyProps";
import { buildChunkGeometry } from "@/game/world/chunkGeometry";
import { FACADE, FACADE_LAYERS, FENCE, FURNITURE, GLYPH_GRID, LIT, RAISED_Y } from "@/game/world/layers";
import type { MeshArrays } from "@/game/world/meshBuilder";
import { chunk, manifest } from "./realMap";

const flat = { v: [], i: [] };
const EMPTY: ChunkData = { ...chunk("0_0"), asphalt: flat, paving: flat, sidewalk: flat, ground: flat, green: flat, water: flat, markings: flat, yard: flat, tactile: flat, fences: [], kerbs: [], ramps: [], banks: [], buildings: [], trees: [], lamps: [], signs: [], furniture: [], wires: [], footbridges: [] };
const build = (data: Partial<ChunkData>) => buildChunkGeometry({ ...EMPTY, ...data }, manifest.waterLevel);

/** Nomor lapisan sah, angka terhingga, dan setiap segitiga searah normalnya. */
function sound(m: MeshArrays): void {
  expect([...m.position, ...m.uv].every(Number.isFinite)).toBe(true);
  for (let i = 3; i < m.tint.length; i += 4) expect(m.tint[i] & ~LIT).toBeLessThan(FACADE_LAYERS);
  let flipped = 0;
  for (let i = 0; i < m.index.length; i += 3) {
    const [a, b, c] = [m.index[i], m.index[i + 1], m.index[i + 2]];
    const p = (k: number, j: number) => m.position[k * 3 + j];
    const [u, v] = [[0, 1, 2].map((j) => p(b, j) - p(a, j)), [0, 1, 2].map((j) => p(c, j) - p(a, j))];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const area = Math.hypot(n[0], n[1], n[2]);
    if (area > 1e-6 && (n[0] * m.normal[a * 4] + n[1] * m.normal[a * 4 + 1] + n[2] * m.normal[a * 4 + 2]) / area / 127 < 0.2) flipped++;
  }
  expect(flipped).toBe(0);
}

/** Rumah 6 x 8 m di belakang garis z = 0; gangnya di sisi z positif. Cincin berlawanan jarum jam seperti hasil export.py. */
const home = (character: number, levels: number, seed: number, pitched: boolean): BuildingData => ({
  id: "rumah", r: [4], v: [0, 0, 0, -800, 600, -800, 600, 0], i: [0, 2, 1, 0, 3, 2], h: levels * 310 + 60, s: 0, l: levels, k: seed, a: [character, 3, 35, 0],
  ...(pitched ? { p: [300, -400, 400, 300, Math.PI / 2] as [number, number, number, number, number] } : {}),
});

describe("rumah kampung", () => {
  it("berpintu dan berjendela di sisi gang untuk semua watak", () => {
    for (const character of [0, 1, 2]) for (const levels of [1, 2]) for (let k = 0; k < 8; k++) {
      const { buildings: m } = build({ buildings: [home(character, levels, 0.03 + k * 0.121, k % 2 === 0)] });
      sound(m);
      const seen = new Set<number>();
      for (let i = 0; i < m.tint.length; i += 4) {
        const layer = m.tint[i + 3] & ~LIT;
        if (layer >= FACADE.homeDoor && layer < FACADE.plank) {
          seen.add(layer < FACADE.homeWindow ? 0 : 1);
          // Pintu berada di muka rumah dan menghadap gang.
          if (layer < FACADE.homeWindow) expect(m.position[(i / 4) * 3 + 2]).toBeGreaterThan(0);
        }
      }
      expect([...seen].sort()).toEqual([0, 1]);
    }
  });
  it("tidak menjorok sampai menghalangi gang", () => {
    for (let k = 0; k < 24; k++) {
      const { position } = build({ buildings: [home(k % 3, 2, 0.02 + k * 0.04, true)] }).buildings;
      for (let i = 0; i < position.length; i += 3) if (position[i + 1] < 2.2) expect(position[i + 2]).toBeLessThan(0.36);
    }
  });
});

describe("isi gang", () => {
  const strips: [string, number, number[]][] = [["selokan", FENCE.drain, []], ["teras tua", FENCE.porch, [180, 40, 0]], ["teras padat", FENCE.porch, [150, 60, 1]], ["teras perumahan", FENCE.porch, [280, 50, 2]], ["kanopi", FENCE.canopy, [70]], ["tanaman", FENCE.plants, []], ["tembok", FENCE.screen, []], ["kabel", FENCE.cable, [580, 580]], ["kabel rumah", FENCE.cable, [560, 480]]];
  it.each(strips)("%s menghadap ke luar dan tidak melewati ukurannya", (_, kind, extra) => {
    for (let k = 0; k < 14; k++) {
      const g = build({ fences: [[kind, 0.03 + k * 0.069, 1000, 1000, 1520, 1000, ...extra]] });
      sound(g.buildings);
      const { position } = g.buildings;
      expect(position.length).toBeGreaterThan(0);
      const depth = kind === FENCE.porch || kind === FENCE.canopy ? extra[0] / 100 + 0.45 : 0.75;
      for (let i = 0; i < position.length; i += 3) {
        expect(position[i]).toBeGreaterThan(9.3);
        expect(position[i]).toBeLessThan(15.9);
        expect(position[i + 1]).toBeGreaterThan(RAISED_Y - 0.01);
        // Sisi (-dz, dx) garisnya adalah sisi gang.
        expect(position[i + 2]).toBeGreaterThan(10 - 0.85);
        expect(position[i + 2]).toBeLessThan(10 + depth);
      }
    }
  });
  it("kabel rendah tetap di atas kepala orang dan atap motor", () => {
    const { position } = build({ fences: [[FENCE.cable, 0.4, 0, 0, 4400, 0, 580, 580], [FENCE.cable, 0.7, 0, 0, 900, 500, 560, 300]] }).buildings;
    for (let i = 1; i < position.length; i += 3) expect(position[i]).toBeGreaterThan(2.4);
  });
  it("paving bercat menyambung di tikungan dan menghadap ke atas", () => {
    // Belok 40 derajat di (10, 0): ujung ruas pertama harus sama dengan pangkal ruas kedua.
    const bend = (40 * Math.PI) / 180;
    const [ex, ez] = [Math.round((10 + 10 * Math.cos(bend)) * 100), Math.round(10 * Math.sin(bend) * 100)];
    const { buildings: m } = build({ fences: [[FENCE.paint, 0.4, 0, 0, 1000, 0, 120, 0, 20, 0], [FENCE.paint, 0.4, 1000, 0, ex, ez, 120, 20, 0, 1000]] });
    sound(m);
    for (let i = 1; i < m.normal.length; i += 4) expect(m.normal[i]).toBe(127);
    const at = (k: number) => [m.position[k * 3], m.position[k * 3 + 2]];
    for (const [a, b] of [[1, 4], [2, 7]]) expect(Math.hypot(at(a)[0] - at(b)[0], at(a)[1] - at(b)[1])).toBeLessThan(0.02);
  });
  it("nama gapura tertulis di kedua sisi dan tidak tercermin", () => {
    const { buildings: m } = build({ furniture: [[1000, 1000, 0.6, FURNITURE.gateway, 1.7, "PENELEH GANG VII"]] });
    sound(m);
    let letters = 0;
    for (let i = 0; i < m.index.length; i += 3) {
      const k = m.index[i];
      if ((m.tint[k * 4 + 3] & ~LIT) !== FACADE.glyph) continue;
      const [a, b, c] = [m.index[i] * 2, m.index[i + 1] * 2, m.index[i + 2] * 2];
      expect((m.uv[b] - m.uv[a]) * (m.uv[c + 1] - m.uv[a + 1]) - (m.uv[c] - m.uv[a]) * (m.uv[b + 1] - m.uv[a + 1])).toBeGreaterThan(0);
      letters++;
    }
    // Dua segitiga per huruf ditambah papannya, di dua sisi.
    expect(letters).toBe(("PENELEHGANGVII".length + 1) * 4);
  });
  it("semua huruf nama gapura di peta ada di tekstur", () => {
    expect(GLYPHS.length).toBeLessThan(GLYPH_GRID ** 2);
    let named = 0;
    for (const id of manifest.chunks) for (const [, , , kind, , name] of chunk(id).furniture) {
      if (kind !== FURNITURE.gateway || !name) continue;
      named++;
      for (const c of name) if (c !== " ") expect(GLYPHS).toContain(c);
    }
    expect(named).toBeGreaterThan(20);
  });
});
