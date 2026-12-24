import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { ChunkData, FlatMesh } from "@/game/geo/mapTypes";
import { RoadGraph } from "@/game/geo/roadGraph";
import { Signals, SIGNAL_BOX } from "@/game/traffic/Signals";
import { SignalView } from "@/game/view/SignalView";
import { buildChunkGeometry } from "@/game/world/chunkGeometry";
import { FENCE, FURNITURE, HOUSE_BAY, HOUSE_DOOR, KERB_Y, LAMP, LAMP_BULBS, RAISED_Y, SURFACE } from "@/game/world/layers";
import { createPropGeometries } from "@/game/world/propGeometry";
import { SIZE_SOURCES, STREET_SIZES, type SizeName } from "@/game/world/streetSizes";
import config from "../../tools/map/config.json";
import { chunk, graphFile, manifest } from "./realMap";

const flat: FlatMesh = { v: [], i: [] };
const EMPTY: ChunkData = { ...chunk("0_0"), asphalt: flat, paving: flat, sidewalk: flat, ground: flat, green: flat, water: flat, markings: flat, yard: flat, tactile: flat, patches: flat, lids: [], fences: [], kerbs: [], ramps: [], banks: [], buildings: [], trees: [], lamps: [], signs: [], furniture: [], wires: [], footbridges: [] };
const build = (part: Partial<ChunkData>) => buildChunkGeometry({ ...EMPTY, ...part }, manifest.waterLevel);

/** Kotak pembatas titik-titik yang lolos saringan. Benda uji diletakkan di (10, 20) menghadap +X. */
function bounds(position: ArrayLike<number>, keep: (x: number, y: number, z: number) => boolean = () => true) {
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < position.length; i += 3) {
    const at = [position[i] - 10, position[i + 1] - RAISED_Y, position[i + 2] - 20];
    if (!keep(at[0], at[1], at[2])) continue;
    for (let k = 0; k < 3; k++) {
      low[k] = Math.min(low[k], at[k]);
      high[k] = Math.max(high[k], at[k]);
    }
  }
  return { x: high[0] - low[0], y: high[1] - low[1], z: high[2] - low[2], top: high[1], bottom: low[1], front: high[0] };
}
/** Beberapa letak, supaya gulungan kabel atau trafo yang muncul acak tidak menentukan hasil. */
const furniture = (kind: number, keep?: Parameters<typeof bounds>[1]) => bounds(build({ furniture: [[1000, 2000, 0, kind, 1.2]] }).buildings.position, keep);
const fence = (kind: number) => bounds(build({ fences: [[kind, 0.2, 1000, 2000, 1600, 2000]] }).buildings.position).top;

const props = createPropGeometries();
const box = (g: THREE.BufferGeometry) => {
  g.computeBoundingBox();
  return g.boundingBox!;
};
const lamp = (type: number) => box(props.lamps[type]).max.y;
const tree = (type: number) => box(props.trees[type].near).max.y;

const signals = new Signals(graphFile.signals);
const graph = new RoadGraph(graphFile);
const [frames, faces] = new SignalView(signals, graph).group.children as THREE.InstancedMesh[];
/** Kotak gelap di tiang dan di ujung lengan; titik X lokal positif di kiri. */
function signalBox(left: number, right: number) {
  const p = frames.geometry.getAttribute("position");
  const color = frames.geometry.getAttribute("color");
  let low = Infinity;
  for (let i = 0; i < p.count; i++) if (color.getX(i) < 0.02 && p.getX(i) > left && p.getX(i) < right) low = Math.min(low, p.getY(i));
  return low;
}
const lens = () => {
  const m = new THREE.Matrix4();
  faces.getMatrixAt(1, m);
  // Lensa mengisi 0,82 lebar muka lampu.
  return new THREE.Vector3().setFromMatrixScale(m).x * 0.82;
};
const roadside = () => {
  const h = signals.heads[0];
  const width = graph.edges[h.edge].width;
  const p = signals.pole(h, width);
  return (p.x - h.x) * h.dz - (p.z - h.z) * h.dx - width / 2 - SIGNAL_BOX;
};

function kerb() {
  const { position } = build({ kerbs: [[1000, 2000, 2000, 2000]] }).surfaces;
  // Hanya puncak kerb yang lebih tinggi daripada tali airnya.
  let [near, far, top] = [Infinity, -Infinity, 0];
  for (let i = 0; i < position.length; i += 3) {
    top = Math.max(top, position[i + 1]);
    if (position[i + 1] < 0.1) continue;
    near = Math.min(near, position[i + 2]);
    far = Math.max(far, position[i + 2]);
  }
  return { top, width: far - near };
}

function plate() {
  const p = bounds(build({ signs: [[1000, 2000, 0, "Jalan Uji"]] }).buildings.position, (_x, _y, z) => Math.abs(z) > 0.5);
  // Rangkanya menonjol sedikit di sekeliling pelat.
  return { bottom: p.bottom + 0.018, w: p.z - 0.06, h: p.y - 0.036 };
}

function footbridge() {
  const { position } = build({ footbridges: [[0, 2000, 4000, 2000]] }).buildings;
  let low = Infinity;
  for (let i = 0; i < position.length; i += 3) if (position[i] > 1 && position[i] < 41 && Math.abs(position[i + 2] - 20) > 1) low = Math.min(low, position[i + 1]);
  return low;
}

/**
 * Ukuran sebenarnya di game, diukur dari bentuk yang digambar. Ukuran yang
 * dibuat oleh pipeline peta diukur di tools/map/tests/test_sizes.py.
 */
const MEASURED: Partial<Record<SizeName, () => number>> = {
  laneMain: () => Math.max(config.laneWidth.trunk, config.laneWidth.primary, config.laneWidth.secondary),
  laneLocal: () => config.laneWidth.residential,
  kerbHeight: () => kerb().top,
  kerbWidth: () => kerb().width,
  signBottom: () => furniture(FURNITURE.noParking, (x, y) => x < -0.034 && y > 1).bottom,
  signFace: () => furniture(FURNITURE.noParking, (x, y) => x < -0.034 && y > 1).y,
  streetSignBottom: () => plate().bottom,
  streetSignWidth: () => plate().w,
  streetSignHeight: () => plate().h,
  signalLow: () => signalBox(-0.5, 0.5),
  signalHigh: () => signalBox(-4, -3.4),
  signalLens: lens,
  signalSetback: roadside,
  lampStreet: () => lamp(LAMP.street),
  lampStreetArm: () => LAMP_BULBS[LAMP.street][0][0],
  lampArterial: () => lamp(LAMP.arterial),
  lampArterialArm: () => LAMP_BULBS[LAMP.arterial][0][0],
  lampClassic: () => lamp(LAMP.classic),
  lampPark: () => lamp(LAMP.park),
  utilityPole: () => furniture(FURNITURE.utilityPole).top,
  benchHeight: () => furniture(FURNITURE.bench, (x) => Math.abs(x) < 0.1).top,
  benchLength: () => furniture(FURNITURE.bench).z,
  benchDepth: () => furniture(FURNITURE.bench, (_x, y) => y < 0.41).x - 0.036,
  binHeight: () => furniture(FURNITURE.bin).top,
  bollardHeight: () => furniture(FURNITURE.bollard).top,
  shelterLength: () => furniture(FURNITURE.shelter).z,
  shelterDepth: () => furniture(FURNITURE.shelter, (_x, y) => y > 2).x - 0.01,
  shelterHeight: () => furniture(FURNITURE.shelter).top,
  footbridge,
  treeShade: () => tree(0),
  treeTabebuya: () => tree(1),
  treePalm: () => tree(2),
  houseDoorWidth: () => HOUSE_DOOR.w * HOUSE_BAY,
  houseDoorHeight: () => HOUSE_DOOR.h * 3.1,
  fenceBars: () => fence(FENCE.bars),
  fenceWall: () => fence(FENCE.wall),
  fenceHedge: () => fence(FENCE.hedge),
  fenceZinc: () => fence(FENCE.zinc),
  parapet: () => bounds(build({ banks: [[1000, 2000, 2000, 2000]] }).surfaces.position).top + RAISED_Y,
  cartHeight: () => furniture(FURNITURE.cart).top,
  cartLength: () => furniture(FURNITURE.cart, (_x, y) => y > 1.9).z,
  billboardTop: () => furniture(FURNITURE.billboard).top,
};
/** Diukur oleh tes pipeline peta, karena bentuknya dibuat di Python. */
const BY_MAP: SizeName[] = [
  "dashLength", "dashGap", "laneLine", "edgeLine", "centreLine", "stopLine", "laneArrow", "zebraLength", "zebraBar", "zebraGap",
  "carBayWidth", "carBayLength", "motorBayWidth", "motorBayLength", "sidewalkMin", "guidingWidth", "guidingClear", "signSetback",
  "lampSpacing", "lampArterialSpacing", "bollardSetback", "parkPath", "treeSetback", "treeSpacing",
];

describe("tabel ukuran jalan", () => {
  it("setiap ukuran punya sumber atau ditandai taksiran, dan berada di rentangnya", () => {
    for (const [name, s] of Object.entries(STREET_SIZES)) {
      expect(["standar", "kutipan", "cuplikan", "taksiran"], name).toContain(s.basis);
      if (s.basis === "taksiran") expect(s.source, name).toBeUndefined();
      else expect(SIZE_SOURCES[s.source!]?.title, name).toBeTruthy();
      if (s.basis === "standar") expect(s.ref, name).toBeTruthy();
      expect(s.value, name).toBeGreaterThanOrEqual(s.min ?? 0);
      expect(s.value, name).toBeLessThanOrEqual(s.max ?? Infinity);
    }
  });
  it("setiap ukuran dijaga oleh tes", () => {
    const guarded = [...Object.keys(MEASURED), ...BY_MAP, "coneHeight"].sort();
    expect(guarded).toEqual(Object.keys(STREET_SIZES).sort());
  });
  it.each(Object.keys(MEASURED) as SizeName[])("%s di game sama dengan tabel", (name) => {
    const { value, tolerance = 0.015 } = STREET_SIZES[name];
    expect(Math.abs(MEASURED[name]!() - value), `${name}: ${MEASURED[name]!()}`).toBeLessThanOrEqual(tolerance);
  });
  it("kerucut parkir setinggi tabel", () => {
    let top = 0;
    // Kerucut hanya muncul di sebagian rambu.
    for (let k = 0; k < 12; k++) {
      const { position } = build({ furniture: [[1000, 2000 + k * 310, 0, FURNITURE.noParking]] }).buildings;
      for (let i = 0; i < position.length; i += 3) if (position[i] > 10.8) top = Math.max(top, position[i + 1] - RAISED_Y);
    }
    expect(top).toBeCloseTo(STREET_SIZES.coneHeight.value, 2);
  });
  it("trotoar tidak lebih tinggi daripada kerbnya", () => {
    expect(RAISED_Y).toBeLessThan(KERB_Y);
    expect(KERB_Y - RAISED_Y).toBeLessThan(0.03);
  });
  it("tutup bak kontrol rebah di trotoar", () => {
    const { position, tint } = build({ lids: [[1000, 2000, 0.4]] }).surfaces;
    expect(tint[3]).toBe(SURFACE.lid);
    for (let i = 1; i < position.length; i += 3) expect(position[i] - RAISED_Y).toBeLessThan(0.01);
  });
});
