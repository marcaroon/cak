import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cargoOf, FLEET, FLEET_KINDS, isDrivable, mixFor, parkedKind, pickKind, RARE, type FleetKind } from "@/game/traffic/fleet";
import { SPECS, type VehicleKind } from "@/game/vehicle/config";
import { BLANK, CELL_COUNT, CELL_ROOM } from "@/game/view/liveries";
import { artOf, dustOf, paintOf, plateOf } from "@/game/view/paints";

/** Nama benda di satu GLB armada. */
const names = (file: string) => {
  const bytes = readFileSync(`public/models/vehicles/${file}.glb`);
  return (JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString("utf8")) as { nodes: { name: string }[] }).nodes.map((n) => n.name);
};
const FIRST = new Set(["traffic", "bikes", "riders"].flatMap(names));
const ALL = new Set([...FIRST, ...["traffic-rare", "bikes-rare", "riders-rare"].flatMap(names)]);
const SEEDS = Array.from({ length: 400 }, (_, i) => (i * 0.6180339887) % 1);
const share = (rank: number, kinds: FleetKind[]) => mixFor(rank).reduce((s, [k, v]) => s + (kinds.includes(k) ? v : 0), 0);

describe("jenis kendaraan", () => {
  it("memuat sekurangnya enam belas jenis yang terlihat berbeda", () => {
    expect(FLEET_KINDS.length).toBeGreaterThanOrEqual(16);
    expect(new Set(FLEET_KINDS.map((k) => FLEET[k].model + FLEET[k].extras.map((e) => e.part).join())).size).toBeGreaterThanOrEqual(16);
  });

  it.each(FLEET_KINDS)("%s punya model dekat, model jauh, roda, dan pelengkapnya", (kind) => {
    const { model, rims, extras, posture } = FLEET[kind];
    const has = RARE.has(kind) ? ALL : FIRST;
    for (const name of [model, `${model}_far`, ...(posture ? [`${posture.body}_m`, `${posture.body}_m_far`] : [])]) expect(has.has(name), name).toBe(true);
    // Muatan dan gaya roda boleh menyusul; roda biasa dipakai selama itu.
    for (const name of [...rims, ...extras.map((e) => e.part)]) expect(ALL.has(name), name).toBe(true);
    if (!RARE.has(kind)) for (const e of extras) if (e.share === 1) expect(FIRST.has(e.part), e.part).toBe(true);
  });

  it("jenis yang bisa dikendarai punya model rinci dan ukuran yang sama dengan fisikanya", () => {
    for (const kind of Object.keys(SPECS) as VehicleKind[]) {
      expect(isDrivable(kind)).toBe(true);
      expect(FLEET[kind].size).toEqual(SPECS[kind].size);
      expect(existsSync(kind === "hatchback" ? "public/models/hatchback.glb" : `public/models/vehicles/${kind}.glb`), kind).toBe(true);
    }
    for (const kind of ["taxi", "becak", "ambulance"] as const) expect(isDrivable(kind)).toBe(false);
  });
});

describe("komposisi menurut golongan jalan", () => {
  it("menjumlah satu dan motor selalu terbanyak", () => {
    for (let rank = 0; rank <= 6; rank++) {
      const mix = mixFor(rank);
      expect(mix.reduce((s, [, v]) => s + v, 0)).toBeCloseTo(1);
      expect(share(rank, ["motor", "bebek", "sport", "electric", "ojek"])).toBeGreaterThan(0.45);
    }
  });

  it("truk dan bus hanya di jalan besar, sepeda dan becak lebih sering di jalan kecil", () => {
    expect(share(1, ["bus", "truck", "boxtruck", "minibus", "angkot"])).toBe(0);
    expect(share(5, ["bus", "truck", "boxtruck"])).toBeGreaterThan(0.05);
    expect(share(5, ["becak"])).toBe(0);
    expect(share(1, ["becak", "bicycle"])).toBeGreaterThan(share(4, ["becak", "bicycle"]) * 2);
  });

  it("hanya memilih jenis yang modelnya sudah diunduh", () => {
    const has = (k: FleetKind) => !RARE.has(k);
    for (const roll of SEEDS) for (const rank of [0, 3, 6]) expect(RARE.has(pickKind(roll, rank, has))).toBe(false);
    const seen = new Set(SEEDS.map((roll) => pickKind(roll, 4)));
    expect(seen.size).toBeGreaterThan(14);
  });
});

describe("kendaraan parkir", () => {
  it("berganti jenis sekelas tanpa menjadi lebih panjang dari tempatnya", () => {
    const seen = new Set<string>();
    for (const kind of ["motor", "hatchback", "mpv", "angkot", "pickup"] as const) {
      expect(parkedKind(kind, 0)).toBe(kind);
      for (const seed of SEEDS) {
        const other = parkedKind(kind, seed);
        seen.add(other);
        expect(isDrivable(other)).toBe(true);
        expect(SPECS[other].size.l).toBeLessThan(SPECS[kind].size.l + 0.15);
        expect(SPECS[other].size.w).toBeLessThan(SPECS[kind].size.w + 0.1);
      }
    }
    for (const kind of ["bebek", "citycar", "suv", "sedan"]) expect(seen).toContain(kind);
  });
});

describe("warna, stiker, dan pelat", () => {
  it("semua petak gambar muat di atlas", () => {
    expect(CELL_COUNT).toBeLessThanOrEqual(CELL_ROOM);
    expect(CELL_COUNT).toBeLessThan(BLANK);
  });

  it("mobil pribadi paling banyak putih, hitam, dan abu-abu, dan warnanya tetap untuk benih yang sama", () => {
    const calm = SEEDS.filter((s) => ["#ebebe7", "#17191c", "#a9adb1", "#5b6066"].includes(paintOf("mpv", s))).length / SEEDS.length;
    expect(calm).toBeGreaterThan(0.7);
    expect(calm).toBeLessThan(0.95);
    for (const kind of FLEET_KINDS) for (const s of SEEDS.slice(0, 20)) {
      expect(paintOf(kind, s)).toMatch(/^#[0-9a-f]{6}$/);
      expect(paintOf(kind, s)).toBe(paintOf(kind, s));
      expect(dustOf(kind, s)).toBeLessThanOrEqual(1);
    }
  });

  it("angkutan umum berpelat kuning, kendaraan listrik bertanda biru, sepeda dan becak tanpa pelat", () => {
    for (const s of SEEDS) {
      for (const kind of ["taxi", "angkot", "bus"] as const) expect(plateOf(kind, s) % 10).toBe(2);
      expect(plateOf("electric", s) % 10).toBe(3);
      expect(plateOf("bicycle", s) % 10).toBe(0);
      expect(plateOf("mpv", s)).toBe(11);
      expect(Math.floor(plateOf("motor", s) / 10)).toBeGreaterThanOrEqual(2);
      expect(Math.floor(plateOf("motor", s) / 10)).toBeLessThanOrEqual(6);
      expect(plateOf("bus", s)).toBe(72);
    }
  });

  it("angkot memakai warna, kode, dan jurusan trayek yang sama", () => {
    const pairs = new Map<string, Set<number>>();
    for (const s of SEEDS) pairs.set(paintOf("angkot", s), (pairs.get(paintOf("angkot", s)) ?? new Set()).add(artOf("angkot", s)));
    expect(pairs.size).toBe(4);
    for (const arts of pairs.values()) expect(arts.size).toBe(1);
  });

  it("ojek selalu membawa boks dan taksi selalu berpapan atap", () => {
    for (const s of SEEDS) {
      expect(cargoOf(FLEET.ojek, s)?.part).toBe("box_ojek");
      expect(cargoOf(FLEET.taxi, s)?.part).toBe("roof_taxi");
    }
    const loaded = SEEDS.filter((s) => cargoOf(FLEET.pickup, s)).length / SEEDS.length;
    expect(loaded).toBeGreaterThan(0.5);
    expect(loaded).toBeLessThan(0.85);
  });
});
