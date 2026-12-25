import { partition } from "./cells";
import type { BuildingData, ChunkData, FlatMesh } from "../geo/mapTypes";
import { addCompressor, addDish, addPipe, addRebar, addServiceDrops, addSideUnits, addUpperDepth, type Anchor, type Face } from "./facadeDetail";
import { addFurniture, signUv } from "./furniture";
import { AD_LAYERS, FACADE, HOUSE_BAY, KERB_Y, LAMP, LIT, MARKING_Y, PARK_PLATE, PLATE, RAISED_Y, SIGN_LAYERS, SIGNS_PER_LAYER, SURFACE, SURFACE_TILE } from "./layers";
import { readSpots } from "../people/acts/spots";
import { addHomeTop, addHomeWall, describeHome } from "./homes";
import { MeshBuilder, WHITE, type MeshArrays, type Rgb } from "./meshBuilder";
import { addPublicForm, publicLook } from "./publicForms";
import { paintSkyline } from "./skyline";
import { size } from "./streetSizes";
import { addFences } from "./yardProps";

export interface ColliderArrays {
  vertices: Float32Array;
  indices: Uint32Array;
}

export interface ChunkGeometry {
  id: string;
  origin: [number, number];
  surfaces: MeshArrays;
  buildings: MeshArrays;
  /** Petak 64 m di dalam `surfaces` dan `buildings`, lihat cells.ts. */
  surfaceCells: Float32Array;
  buildingCells: Float32Array;
  /** Tembok penutup pandangan: ax, az, bx, bz, tinggi. */
  occluders: Float32Array;
  /** Tinggi gedung dan tajuk dilihat dari atas, lihat skyline.ts. */
  skyline: Uint8Array<ArrayBuffer>;
  water: { position: Float32Array; index: Uint32Array } | null;
  /** x, y, z, putaran, skala; satu set per jenis pohon. */
  trees: Float32Array[];
  /** x, y, z, putaran, 1; satu set per jenis lampu, lihat LAMP di layers.ts. */
  lamps: Float32Array[];
  signs: { x: number; z: number; heading: number; name: string; park: boolean }[];
  /** Muka toko yang buka malam: x, z, arah x, arah z, lebar, warna cahaya. */
  shops: Float32Array;
  /** Posisi gerobak makanan: x, z. */
  vendors: Float32Array;
  /** Tempat penjual dan pembeli kaki lima: x, z, arah hadap, 1 bila duduk. */
  posts: Float32Array;
  /** Kursi, lapak, dan halte yang bisa dipakai pemain, lihat people/acts/spots.ts. */
  spots: Float32Array;
  raised: ColliderArrays;
  walls: ColliderArrays;
  /** x, z, jari-jari, tinggi. */
  poles: Float32Array;
  /** Benda di `buildings` yang bisa roboh, lihat looseKinds.ts. */
  props: Float32Array;
}

const CM = 0.01;
const PASTELS: Rgb[] = [
  [236, 228, 208], [244, 240, 230], [226, 214, 186], [214, 222, 206], [205, 218, 222], [238, 214, 184],
  [228, 196, 164], [240, 226, 168], [200, 206, 200], [232, 205, 196], [190, 208, 190], [218, 210, 198],
];
const SHOP_ACCENTS: Rgb[] = [[176, 58, 46], [40, 96, 122], [214, 150, 48], [60, 122, 84], [120, 70, 60], [84, 92, 110], [198, 90, 50], [150, 160, 160]];
const OFFICE_TINTS: Rgb[] = [[214, 216, 214], [196, 202, 206], [222, 212, 194], [180, 188, 192], [206, 196, 182]];
const ROOF_TILES: Rgb[] = [[170, 88, 60], [150, 78, 56], [186, 104, 72], [128, 76, 62], [140, 92, 76]];
const TANKS: Rgb[] = [[224, 120, 40], [40, 92, 160], [210, 210, 205]];
const METAL: Rgb = [92, 98, 100];
const CONCRETE: Rgb = [196, 192, 184];
const ZINC: Rgb = [216, 213, 207];
const GUTTER_TINT: Rgb = [172, 174, 174];

/** Bilangan semu-acak 0..1 yang stabil untuk satu gedung. */
export function pick(seed: number, salt: number): number {
  const v = Math.sin(seed * 9301.7 + salt * 49.297) * 43758.5453;
  return v - Math.floor(v);
}
const choose = <T,>(list: readonly T[], seed: number, salt: number): T => list[Math.floor(pick(seed, salt) * list.length) % list.length];

export function buildChunkGeometry(data: ChunkData, waterLevel: number): ChunkGeometry {
  const surfaces = new MeshBuilder();
  const buildings = new MeshBuilder();
  const walls = new WallSink();
  const raised = new RaisedSink();

  addFlat(surfaces, data.asphalt, 0, SURFACE.asphalt, SURFACE_TILE.asphalt);
  if (data.patches) addFlat(surfaces, data.patches, PATCH_Y, SURFACE.asphalt, SURFACE_TILE.asphalt, PATCH_TINT);
  addFlat(surfaces, data.markings, MARKING_Y, SURFACE.marking, SURFACE_TILE.marking);
  for (const [mesh, layer, tile] of [
    [data.paving, SURFACE.paving, SURFACE_TILE.paving],
    [data.sidewalk, SURFACE.sidewalk, SURFACE_TILE.sidewalk],
    [data.ground, SURFACE.ground, SURFACE_TILE.ground],
    [data.green, SURFACE.grass, SURFACE_TILE.grass],
    [data.yard, SURFACE.yard, SURFACE_TILE.yard],
  ] as const) {
    addFlat(surfaces, mesh, RAISED_Y, layer, tile);
    raised.addFlat(mesh);
  }
  addFlat(surfaces, data.tactile, RAISED_Y + 0.008, SURFACE.tactile, SURFACE_TILE.tactile);
  for (const [x, z, angle] of data.lids ?? []) addLid(surfaces, x * CM, z * CM, angle);
  addLitter(surfaces, data);
  for (const line of data.kerbs) addKerb(surfaces, metres(line));
  for (const line of data.ramps) addRamp(surfaces, raised, metres(line));
  for (const line of data.banks) addParapet(surfaces, walls, metres(line), waterLevel);

  const shops: number[] = [];
  const vendors: number[] = [];
  const posts: number[] = [];
  const occluders: number[] = [];
  const anchors: Anchor[] = [];
  for (const b of data.buildings) addBuilding(buildings, walls, b, shops, occluders, anchors);
  buildings.seed = 0;
  for (const line of data.footbridges) addFootbridge(buildings, walls, metres(line));
  for (const [x, z, heading, , park] of data.signs) (park ? addParkBoard : addSignPost)(buildings, x * CM, z * CM, heading);

  const trees: number[][] = [[], [], []];
  const lamps: number[][] = Object.values(LAMP).map(() => []);
  const poles: number[] = [];
  data.trees.forEach(([x, z, scale, type], i) => {
    trees[type].push(x * CM, RAISED_Y, z * CM, ((i * 2.399) % 6.283) + scale, scale);
    poles.push(x * CM, z * CM, 0.2 * scale, 4);
  });
  for (const [x, z, angle, type] of data.lamps) {
    lamps[type].push(x * CM, RAISED_Y, z * CM, angle, 1);
    poles.push(x * CM, z * CM, 0.1, 5);
  }
  addServiceDrops(buildings, data, anchors);
  const props: number[] = [];
  addFurniture(buildings, data, poles, shops, vendors, posts, props);
  addFences(buildings, data, (ax, az, bx, bz, height) => walls.add(ax, az, bx, bz, 0, height));
  const surfaceMesh = surfaces.build();
  const buildingMesh = buildings.build();
  return {
    id: data.id,
    origin: data.origin,
    surfaceCells: partition(surfaceMesh),
    buildingCells: partition(buildingMesh, buildings.details),
    surfaces: surfaceMesh,
    buildings: buildingMesh,
    occluders: Float32Array.from(occluders),
    skyline: paintSkyline(data),
    water: flatWater(data.water, waterLevel),
    trees: trees.map((t) => Float32Array.from(t)),
    lamps: lamps.map((l) => Float32Array.from(l)),
    signs: data.signs.map(([x, z, heading, name, park]) => ({ x: x * CM, z: z * CM, heading, name, park: park === 1 })),
    shops: Float32Array.from(shops),
    vendors: Float32Array.from(vendors),
    posts: Float32Array.from(posts),
    spots: readSpots(data),
    raised: raised.build(),
    walls: walls.build(),
    poles: Float32Array.from(poles),
    props: Float32Array.from(props),
  };
}

/** Semua buffer yang bisa dipindahkan antar thread tanpa disalin. */
export function transferables(g: ChunkGeometry): ArrayBuffer[] {
  const arrays: ArrayBufferView[] = [g.raised.vertices, g.raised.indices, g.walls.vertices, g.walls.indices, g.poles, g.props, g.shops, g.vendors, g.posts, g.spots, g.surfaceCells, g.buildingCells, g.occluders, g.skyline, ...g.trees, ...g.lamps];
  for (const m of [g.surfaces, g.buildings]) arrays.push(m.position, m.normal, m.uv, m.tint, m.index);
  if (g.water) arrays.push(g.water.position, g.water.index);
  return arrays.map((a) => a.buffer as ArrayBuffer);
}

type Line = [number, number][];

function metres(flat: number[]): Line {
  const out: Line = [];
  for (let i = 0; i + 1 < flat.length; i += 2) out.push([flat[i] * CM, flat[i + 1] * CM]);
  return out;
}

/** Galian yang ditambal: aspal yang lebih baru, jadi lebih gelap. */
const PATCH_Y = 0.005;
const PATCH_TINT: Rgb = [168, 168, 172];

/** Daun kering, dan bunga tabebuya yang rontok. */
const FALLEN: readonly Rgb[][] = [
  [[196, 158, 72], [158, 116, 58], [128, 96, 52], [176, 168, 80], [214, 180, 92]],
  [[250, 188, 206], [244, 160, 188], [255, 214, 224], [196, 158, 72]],
  [[150, 128, 76]],
];
const LEAVES = [17, 22, 3];

/** Daun yang jatuh di sekitar batang, dan yang terkumpul di tali air dekat kerb. */
function addLitter(mesh: MeshBuilder, data: ChunkData): void {
  const kerbs = data.kerbs.map(metres);
  data.trees.forEach(([tx, tz, scale, type], n) => {
    const [x, z] = [tx * CM, tz * CM];
    const seed = ((tx * 0.137 + tz * 0.071) % 7) + n * 0.013;
    // Kerb terdekat membatasi sebaran, supaya daun trotoar tidak melayang di atas aspal.
    let [gap, qx, qz, ux, uz, room] = [Infinity, 0, 0, 1, 0, 0];
    for (const line of kerbs) {
      for (let i = 0; i + 1 < line.length; i++) {
        const [[ax, az], [bx, bz]] = [line[i], line[i + 1]];
        const [dx, dz] = [bx - ax, bz - az];
        const long = Math.hypot(dx, dz);
        if (long < 0.01) continue;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (long * long)));
        const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
        if (d < gap) [gap, qx, qz, ux, uz, room] = [d, ax + dx * t, az + dz * t, dx / long, dz / long, Math.min(t, 1 - t) * long];
      }
    }
    const spread = Math.min(3.3 * scale, gap - 0.3);
    const leaf = (lx: number, y: number, lz: number, k: number) => {
      const a = pick(seed, k + 40) * 6.283;
      const size = (type === 1 ? 0.05 : 0.065) + pick(seed, k + 80) * 0.045;
      const [cx, cz, sx, sz] = [Math.cos(a) * size, Math.sin(a) * size, -Math.sin(a) * size * 0.5, Math.cos(a) * size * 0.5];
      mesh.quad([lx - cx, y, lz - cz], [lx + sx, y + 0.012, lz + sz], [lx + cx, y, lz + cz], [lx - sx, y + 0.004, lz - sz], [0, 1, 0], [0.4, 0.4, 0.44, 0.44], choose(FALLEN[type], seed, k + 120), SURFACE.concrete);
    };
    if (spread > 0.35) for (let k = 0; k < LEAVES[type]; k++) {
      const [a, r] = [pick(seed, k) * 6.283, Math.sqrt(pick(seed, k + 20)) * spread];
      leaf(x + Math.cos(a) * r, RAISED_Y + 0.009, z + Math.sin(a) * r, k);
    }
    if (gap < 2.4 && gap > 0.2 && type < 2) for (let k = 60; k < 69; k++) {
      const along = (pick(seed, k) - 0.5) * 2 * Math.min(room, 3.4);
      const out = 0.08 + pick(seed, k + 20) ** 2 * 0.55;
      leaf(qx + ux * along + ((qx - x) / gap) * out, 0.013, qz + uz * along + ((qz - z) / gap) * out, k);
    }
  });
}

const LID = 0.36;

/** Tutup bak kontrol di trotoar, sejajar dengan kerb. */
function addLid(mesh: MeshBuilder, x: number, z: number, angle: number): void {
  const [c, s] = [Math.cos(angle) * LID, Math.sin(angle) * LID];
  const y = RAISED_Y + 0.006;
  mesh.quad([x - c - s, y, z - s + c], [x + c - s, y, z + s + c], [x + c + s, y, z + s - c], [x - c + s, y, z - s - c], [0, 1, 0], [0.002, 0.002, 0.998, 0.998], WHITE, SURFACE.lid);
}

function addFlat(mesh: MeshBuilder, flat: FlatMesh, y: number, layer: number, tile: number, tint: Rgb = WHITE): void {
  const base = mesh.vertexCount;
  for (let i = 0; i < flat.v.length; i += 2) {
    const x = flat.v[i] * CM;
    const z = flat.v[i + 1] * CM;
    mesh.vertex(x, y, z, 0, 1, 0, x / tile, z / tile, tint, layer);
  }
  for (let i = 0; i < flat.i.length; i += 3) mesh.triangle(base + flat.i[i], base + flat.i[i + 1], base + flat.i[i + 2]);
}

function flatWater(flat: FlatMesh, y: number): ChunkGeometry["water"] {
  if (!flat.i.length) return null;
  const position = new Float32Array((flat.v.length / 2) * 3);
  for (let i = 0; i < flat.v.length / 2; i++) {
    position[i * 3] = flat.v[i * 2] * CM;
    position[i * 3 + 1] = y;
    position[i * 3 + 2] = flat.v[i * 2 + 1] * CM;
  }
  return { position, index: Uint32Array.from(flat.i) };
}

/** Geser garis ke sisi (-dz, dx) sejauh `distance`, dengan sudut disambung rapi. */
export function offsetLine(line: Line, distance: number): Line {
  const normals = line.slice(1).map(([bx, bz], i) => {
    const [ax, az] = line[i];
    const len = Math.hypot(bx - ax, bz - az) || 1;
    return [-(bz - az) / len, (bx - ax) / len] as const;
  });
  const closed = line.length > 3 && line[0][0] === line[line.length - 1][0] && line[0][1] === line[line.length - 1][1];
  return line.map(([x, z], i) => {
    const prev = normals[i - 1] ?? (closed ? normals[normals.length - 1] : normals[0]);
    const next = normals[i] ?? (closed ? normals[0] : normals[normals.length - 1]);
    let nx = prev[0] + next[0];
    let nz = prev[1] + next[1];
    const len = Math.hypot(nx, nz);
    if (len < 1e-3) return [x + next[0] * distance, z + next[1] * distance];
    nx /= len;
    nz /= len;
    const stretch = Math.min(2, 1 / Math.max(0.3, nx * next[0] + nz * next[1]));
    return [x + nx * distance * stretch, z + nz * distance * stretch];
  });
}

const KERB_WIDTH = size("kerbWidth");
/** Tali air beton di antara aspal dan kerb. */
const GUTTER = 0.34;

function addKerb(mesh: MeshBuilder, line: Line): void {
  const back = offsetLine(line, -KERB_WIDTH);
  const edge = offsetLine(line, GUTTER);
  let s = 0;
  let inlet = 4 + (Math.abs(line[0][0] * 7.3 + line[0][1]) % 7);
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, az] = line[i];
    const [bx, bz] = line[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.02) continue;
    const u0 = s / SURFACE_TILE.kerb;
    const u1 = (s + len) / SURFACE_TILE.kerb;
    const nx = -(bz - az) / len;
    const nz = (bx - ax) / len;
    mesh.quad([ax, 0, az], [bx, 0, bz], [bx, KERB_Y, bz], [ax, KERB_Y, az], [nx, 0, nz], [u0, 0, u1, 0.4], WHITE, SURFACE.kerb, [0.7, 1]);
    const [e0, e1] = [edge[i], edge[i + 1]];
    if ((e1[0] - e0[0]) * (bx - ax) + (e1[1] - e0[1]) * (bz - az) > 0) {
      mesh.quad([e0[0], 0.007, e0[1]], [e1[0], 0.007, e1[1]], [bx, 0.007, bz], [ax, 0.007, az], [0, 1, 0], [s / 4, 0, (s + len) / 4, 0.09], GUTTER_TINT, SURFACE.concrete);
    }
    // Lubang air di muka kerb setiap beberapa meter.
    for (; inlet < s + len - 0.4; inlet += 9.5) {
      const t = inlet - s;
      if (t < 0.4) continue;
      const [ix, iz] = [ax + ((bx - ax) / len) * t + nx * 0.004, az + ((bz - az) / len) * t + nz * 0.004];
      const [ux, uz] = [((bx - ax) / len) * 0.28, ((bz - az) / len) * 0.28];
      mesh.quad([ix - ux, 0.01, iz - uz], [ix + ux, 0.01, iz + uz], [ix + ux, 0.095, iz + uz], [ix - ux, 0.095, iz - uz], [nx, 0, nz], [0, 0, 0.1, 0.02], [22, 22, 22], SURFACE.concrete);
    }
    const [cx, cz] = back[i + 1];
    const [dx, dz] = back[i];
    mesh.quad([ax, KERB_Y, az], [bx, KERB_Y, bz], [cx, KERB_Y, cz], [dx, KERB_Y, dz], [0, 1, 0], [u0, 0.4, u1, 0.95], WHITE, SURFACE.kerb);
    s += len;
  }
}

const RAMP_DEPTH = 0.55;

function addRamp(mesh: MeshBuilder, raised: RaisedSink, line: Line): void {
  const toe = offsetLine(line, RAMP_DEPTH);
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, az] = line[i];
    const [bx, bz] = line[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.02) continue;
    const nx = -(bz - az) / len;
    const nz = (bx - ax) / len;
    // Di sudut dalam yang sempit, kaki bidang miring bisa saling bersilangan; satukan saja.
    const [t0, t1] = [toe[i], toe[i + 1]];
    const crossed = (t1[0] - t0[0]) * (bx - ax) + (t1[1] - t0[1]) * (bz - az) < 0;
    const middle: [number, number] = [(t0[0] + t1[0]) / 2, (t0[1] + t1[1]) / 2];
    const p = crossed ? [middle, middle] : [t0, t1];
    mesh.quad([p[0][0], 0.004, p[0][1]], [p[1][0], 0.004, p[1][1]], [bx, RAISED_Y, bz], [ax, RAISED_Y, az], [nx * 0.21, 0.977, nz * 0.21], [0, 0, len / 4, 0.15], WHITE, SURFACE.concrete);
    raised.addQuad([p[0][0], 0, p[0][1]], [p[1][0], 0, p[1][1]], [bx, RAISED_Y, bz], [ax, RAISED_Y, az]);
  }
}

const PARAPET_TOP = size("parapet");
const PARAPET_HALF = 0.14;

function addParapet(mesh: MeshBuilder, walls: WallSink, line: Line, waterLevel: number): void {
  const left = offsetLine(line, PARAPET_HALF);
  const right = offsetLine(line, -PARAPET_HALF);
  const bottom = waterLevel - 0.3;
  let s = 0;
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, az] = line[i];
    const [bx, bz] = line[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.02) continue;
    const nx = -(bz - az) / len;
    const nz = (bx - ax) / len;
    const u = [s / 4, bottom / 4, (s + len) / 4, PARAPET_TOP / 4] as const;
    const [l0, l1, r0, r1] = [left[i], left[i + 1], right[i], right[i + 1]];
    mesh.quad([l0[0], bottom, l0[1]], [l1[0], bottom, l1[1]], [l1[0], PARAPET_TOP, l1[1]], [l0[0], PARAPET_TOP, l0[1]], [nx, 0, nz], u, CONCRETE, SURFACE.concrete, [0.55, 1]);
    mesh.quad([r1[0], bottom, r1[1]], [r0[0], bottom, r0[1]], [r0[0], PARAPET_TOP, r0[1]], [r1[0], PARAPET_TOP, r1[1]], [-nx, 0, -nz], u, CONCRETE, SURFACE.concrete, [0.55, 1]);
    mesh.quad([l0[0], PARAPET_TOP, l0[1]], [l1[0], PARAPET_TOP, l1[1]], [r1[0], PARAPET_TOP, r1[1]], [r0[0], PARAPET_TOP, r0[1]], [0, 1, 0], [s / 4, 0, (s + len) / 4, 0.07], WHITE, SURFACE.concrete);
    walls.add(l0[0], l0[1], l1[0], l1[1], -0.5, 1.6);
    walls.add(r1[0], r1[1], r0[0], r0[1], -0.5, 1.6);
    s += len;
  }
}

interface Facade {
  wall: Rgb;
  accent: Rgb;
  ground: readonly number[];
  upper: number;
  groundHeight: number;
  groundBay: number;
  bay: number;
}

export function describeFacade(b: BuildingData, height: number): Facade {
  const seed = b.k;
  const wall = choose(PASTELS, seed, 1);
  const accent = choose(SHOP_ACCENTS, seed, 2);
  const floor = height / Math.max(1, b.l);
  switch (b.s) {
    case 1: {
      const fronts = [FACADE.shutterGrey, FACADE.shutterColor, FACADE.shopGlass, FACADE.warung, FACADE.shutterHalf, FACADE.arcade];
      const first = Math.floor(pick(seed, 3) * fronts.length);
      return {
        wall, accent,
        ground: [fronts[first], fronts[(first + 2) % 5], fronts[first]],
        upper: choose([FACADE.windowPlain, FACADE.windowAc, FACADE.balcony, FACADE.jalousie, FACADE.roster, FACADE.windowAc, FACADE.arch], seed, 4),
        groundHeight: b.l > 1 ? Math.min(3.8, floor * 1.12) : height,
        groundBay: 4, bay: 3.2,
      };
    }
    case 2:
      return {
        wall: choose(OFFICE_TINTS, seed, 1), accent,
        ground: choose<readonly number[]>([[FACADE.lobby], [FACADE.lobby], [FACADE.shopGlass, FACADE.lobby, FACADE.shopGlass], [FACADE.shopGlass, FACADE.shutterGrey, FACADE.shopGlass], [FACADE.arcade]], seed, 6),
        upper: b.l >= 8 ? choose([FACADE.curtain, FACADE.strip, FACADE.curtain], seed, 4) : choose([FACADE.strip, FACADE.windowAc, FACADE.windowPlain, FACADE.strip], seed, 4),
        groundHeight: b.l > 1 ? Math.min(4.5, floor * 1.25) : height,
        groundBay: 5, bay: 3.6,
      };
    case 3:
      return { wall: choose(OFFICE_TINTS, seed, 1), accent, ground: [FACADE.shopGlass, FACADE.lobby, FACADE.shopGlass, FACADE.blank], upper: FACADE.mallPanel, groundHeight: Math.min(5, height * 0.35), groundBay: 6, bay: 8 };
    case 4:
      return {
        wall: choose(PASTELS.slice(0, 5), seed, 1), accent,
        ground: [pick(seed, 5) < 0.5 ? FACADE.arcade : FACADE.civic], upper: FACADE.civic,
        groundHeight: b.l > 1 ? floor : height, groundBay: 3.6, bay: 3.2,
      };
    default:
      return {
        wall, accent,
        ground: pick(seed, 5) < 0.6 ? [FACADE.houseDoor] : [FACADE.windowPlain, FACADE.garage],
        upper: choose([FACADE.windowPlain, FACADE.jalousie, FACADE.balcony, FACADE.windowAc], seed, 4),
        groundHeight: b.l > 1 ? floor : height, groundBay: HOUSE_BAY, bay: 3.4,
      };
  }
}

const COLLIDER_TOP = 8;
/** Muka toko yang bagian dalamnya terlihat, jadi menerangi trotoar pada malam hari. */
const OPEN_FRONTS = new Set<number>([FACADE.shopGlass, FACADE.warung, FACADE.shutterHalf, FACADE.arcade, FACADE.lobby]);

function addBuilding(mesh: MeshBuilder, walls: WallSink, b: BuildingData, shops: number[], occluders: number[], anchors: Anchor[]): void {
  const height = b.h * CM;
  const base = (b.m ?? 0) * CM;
  const landmark = b.s === 5;
  const pitched = b.p && height < 9 ? b.p : null;
  const eaves = pitched ? height - 0.5 : height;
  const parapet = pitched ? 0 : b.s === 3 ? 1.2 : 0.55;
  const look = publicLook(b, describeFacade(b, eaves));
  const front = new Set(b.f);
  const home = b.a ? describeHome(b) : null;
  mesh.seed = b.k;

  let start = 0;
  b.r.forEach((count, ring) => {
    for (let i = 0; i < count; i++) {
      const a = start + i;
      const c = start + ((i + 1) % count);
      const ax = b.v[a * 2] * CM;
      const az = b.v[a * 2 + 1] * CM;
      const bx = b.v[c * 2] * CM;
      const bz = b.v[c * 2 + 1] * CM;
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.05) continue;
      if (base < 3 && ring === 0) walls.add(bx, bz, ax, az, -0.5, Math.min(height, COLLIDER_TOP));
      if ((!landmark || b.o) && base === 0 && ring === 0 && len > 2 && eaves > 2.5) occluders.push(ax, az, bx, bz, eaves);
      if (home && ring === 0) addHomeWall(mesh, b, home, ax, az, bx, bz, len, i, base, eaves, parapet);
      else if (!landmark) addWall(mesh, b, look, { ax, az, bx, bz, len }, base, eaves, parapet, ring === 0 && front.has(i), i, shops, anchors);
      else if (base === 0 && ring === 0 && front.has(i) && len > 3) spillLandmark(shops, ax, az, bx, bz, len);
    }
    start += count;
  });
  if (landmark) return;

  if (pitched) addPitchedRoof(mesh, pitched, eaves, b.k, home ? 0.28 : 0.45, home?.roof, home?.upper);
  else {
    const metal = b.s === 0 || (b.s === 1 && pick(b.k, 8) < 0.35);
    const layer = home ? FACADE.corrugated : metal ? FACADE.roofMetal : FACADE.roofFlat;
    const v0 = mesh.vertexCount;
    for (let i = 0; i < b.v.length; i += 2) {
      const x = b.v[i] * CM;
      const z = b.v[i + 1] * CM;
      mesh.vertex(x, eaves, z, 0, 1, 0, x / 4, z / 4, metal ? ZINC : WHITE, layer);
    }
    for (let i = 0; i < b.i.length; i += 3) mesh.triangle(v0 + b.i[i], v0 + b.i[i + 1], v0 + b.i[i + 2]);
    if (home) addHomeTop(mesh, b, home, eaves);
    else addRoofClutter(mesh, b, eaves);
    if (!base) addRebar(mesh, b, eaves + parapet - 0.02);
  }
  addPublicForm(mesh, b, eaves, pitched ? eaves + (pitched[3] * CM + 0.45) * 0.56 : eaves + parapet);
}

/** Lantai dasar gedung khas buka sampai malam: cahaya hangat tiap petak di sisi jalan. */
function spillLandmark(shops: number[], ax: number, az: number, bx: number, bz: number, len: number): void {
  const count = Math.max(1, Math.round(len / 5));
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    shops.push(ax + (bx - ax) * t, az + (bz - az) * t, (bz - az) / len, -(bx - ax) / len, len / count, 0);
  }
}

interface Edge {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  len: number;
}

function addWall(mesh: MeshBuilder, b: BuildingData, look: Facade, e: Edge, base: number, top: number, parapet: number, isFront: boolean, side: number, shops: number[], anchors: Anchor[]): void {
  // Normal luar (dz, -dx); dilihat dari luar, titik B ada di kiri.
  const nx = (e.bz - e.az) / e.len;
  const nz = -(e.bx - e.ax) / e.len;
  const n = [nx, 0, nz] as const;
  const at = (t: number): [number, number] => [e.bx + (e.ax - e.bx) * t, e.bz + (e.az - e.bz) * t];
  const strip = (t0: number, t1: number, y0: number, y1: number, uv: readonly [number, number, number, number], color: Rgb, layer: number, shade: readonly [number, number]) => {
    const [x0, z0] = at(t0);
    const [x1, z1] = at(t1);
    mesh.quad([x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0], n, uv, color, layer, shade);
  };
  const tiny = e.len < 1.4;
  // Dinding samping ruko biasanya dinding bersama yang polos.
  const plain = tiny || (!b.u && ((b.s === 1 && !isFront) || (b.s === 0 && pick(b.k, 20 + side) < 0.35)));
  const groundTop = Math.min(top, base + look.groundHeight);
  const face: Face = { mx: (e.ax + e.bx) / 2, mz: (e.az + e.bz) / 2, tx: (e.ax - e.bx) / e.len, tz: (e.az - e.bz) / e.len, nx, nz, len: e.len };
  if (!tiny && base < 1 && b.s < 3 && e.len > 3) addPipe(mesh, face, b.k, side, base, top);

  if (plain) {
    const u = e.len / 4;
    // Sisi panjang yang terbuka diberi jendela jarang supaya tidak jadi tembok raksasa.
    const windows = b.s === 1 && b.l > 1 && e.len > 7 && pick(b.k, 40 + side) < 0.7;
    const split = windows ? groundTop : top + parapet;
    strip(0, 1, base, split, [0, 0, u, (split - base) / 4], look.wall, FACADE.blank, [0.76, windows ? 0.96 : 1]);
    if (windows) {
      strip(0, 1, split, top, [0, 0, Math.max(1, Math.round(e.len / 4.6)), b.l - 1], look.wall, pick(b.k, 41) < 0.5 ? FACADE.windowPlain : FACADE.windowAc, [0.96, 1]);
      strip(0, 1, top, top + parapet, [0, 0, u, parapet / 4], look.wall, FACADE.blank, [0.95, 1]);
      addSideUnits(mesh, face, b.k, side, split, b.l - 1, (top - split) / (b.l - 1));
    }
    return;
  }
  const groundBays = Math.max(1, Math.round(e.len / look.groundBay));
  const trade = isFront && base < 1 && (b.s === 1 || b.s === 2 || b.s === 3);
  /** Buka malam: warung dan toko lebih sering daripada kantor. */
  const open = (layer: number, i: number) => trade && OPEN_FRONTS.has(layer) && pick(b.k, 70 + i + side * 5) < (b.s === 1 ? 0.78 : 0.6);
  const spill = (t: number, width: number, i: number) => {
    const [x, z] = at(t);
    shops.push(x, z, nx, nz, width, pick(b.k, 90 + i) < 0.6 ? 0 : pick(b.k, 91 + i) < 0.6 ? 1 : 2);
  };
  if (look.ground.length === 1) {
    const lit = open(look.ground[0], 0);
    if (lit) spill(0.5, e.len, 0);
    strip(0, 1, base, groundTop, [0, 0, groundBays, 1], look.wall, look.ground[0] + (lit ? LIT : 0), [0.74, 0.96]);
  } else {
    for (let i = 0; i < groundBays; i++) {
      const layer = look.ground[(i + side) % look.ground.length];
      const lit = open(layer, i);
      if (lit) spill((i + 0.5) / groundBays, e.len / groundBays, i);
      strip(i / groundBays, (i + 1) / groundBays, base, groundTop, [0, 0, 1, 1], layer === FACADE.shutterColor || layer === FACADE.garage ? look.accent : look.wall, layer + (lit ? LIT : 0), [0.74, 0.96]);
    }
  }
  if (top > groundTop + 0.2) {
    const bays = Math.max(1, Math.round(e.len / look.bay));
    const rows = Math.max(1, b.s === 3 ? Math.round((top - groundTop) / 8) : b.l - 1);
    strip(0, 1, groundTop, top, [0, 0, bays, rows], look.wall, look.upper, [0.92, 1]);
  }
  if (parapet) strip(0, 1, top, top + parapet, [0, 0.02, e.len / 4, 0.02 + parapet / 4], isFront && b.s === 1 ? look.accent : look.wall, FACADE.blank, [0.95, 1]);
  if (isFront && e.len > 2.8) {
    if (base < 1 && b.s < 3) anchors.push([face.mx + face.tx * e.len * 0.4, Math.min(top - 0.35, 5.9), face.mz + face.tz * e.len * 0.4, nx, nz]);
    addRelief(mesh, b, look, e, n, groundTop, top, side);
    if (!b.u && (b.s === 1 || b.s === 2 || b.s === 3)) addShopFront(mesh, b, look, e, n, groundTop, side, shops);
  }
}

/** Lis lantai, kolom tepi, dan kotak AC supaya muka gedung tidak rata. */
function addRelief(mesh: MeshBuilder, b: BuildingData, look: Facade, e: Edge, n: readonly [number, number, number], groundTop: number, top: number, side: number): void {
  if (b.s === 3 || look.upper === FACADE.curtain || top < groundTop + 1.5) return;
  const tx = (e.ax - e.bx) / e.len;
  const tz = (e.az - e.bz) / e.len;
  const mx = (e.ax + e.bx) / 2;
  const mz = (e.az + e.bz) / 2;
  const rows = Math.max(1, b.l - 1);
  const light: Rgb = [Math.min(255, look.wall[0] + 14), Math.min(255, look.wall[1] + 14), Math.min(255, look.wall[2] + 12)];
  for (let i = b.s === 1 ? 1 : 0; i <= rows; i++) {
    const y = groundTop + ((top - groundTop) * i) / rows;
    const deep = i === rows ? 0.2 : 0.09;
    mesh.box(mx + n[0] * deep, y, mz + n[2] * deep, tx, tz, e.len / 2 + (i === rows ? 0.1 : 0), i === rows ? 0.09 : 0.055, deep, light, FACADE.blank, true);
  }
  if (pick(b.k, 61 + side) < 0.6) {
    for (const t of [-1, 1]) {
      const half = e.len / 2 - 0.16;
      mesh.box(mx + tx * half * t + n[0] * 0.06, (groundTop + top) / 2, mz + tz * half * t + n[2] * 0.06, tx, tz, 0.16, (top - groundTop) / 2, 0.06, light, FACADE.blank);
    }
  }
  const bays = Math.max(1, Math.round(e.len / look.bay));
  const face: Face = { mx, mz, tx, tz, nx: n[0], nz: n[2], len: e.len };
  if (b.s < 3) addUpperDepth(mesh, b, face, look.upper, look.wall, groundTop, rows, bays, (top - groundTop) / rows, side);
  if (b.s === 4 || look.upper === FACADE.windowAc || look.upper === FACADE.balcony) return;
  // Baris terbawah gedung umum dipakai papan namanya.
  for (let r = b.s === 1 || b.u ? 1 : 0; r < rows; r++) {
    for (let i = 0; i < bays; i++) {
      if (pick(b.k, 200 + r * 13 + i * 3 + side) > 0.2) continue;
      addCompressor(mesh, face, ((i + 0.86) / bays - 0.5) * e.len, groundTop + ((top - groundTop) * (r + 0.2)) / rows);
    }
  }
}

/** Kanopi dan papan nama toko di sisi yang menghadap jalan. */
function addShopFront(mesh: MeshBuilder, b: BuildingData, look: Facade, e: Edge, n: readonly [number, number, number], y: number, side: number, shops: number[]): void {
  const tx = (e.ax - e.bx) / e.len;
  const tz = (e.az - e.bz) / e.len;
  const depth = b.s === 2 ? 0.5 : 0.7 + pick(b.k, 11) * 0.5;
  const mx = (e.ax + e.bx) / 2;
  const mz = (e.az + e.bz) / 2;
  const fabric = b.s === 1 && pick(b.k, 15 + side) < 0.4;
  if (fabric) addAwning(mesh, look.accent, mx, mz, tx, tz, n, e.len, y - 0.12);
  else if (b.s === 1 || pick(b.k, 12) < 0.5) {
    mesh.box(mx + n[0] * depth, y - 0.08, mz + n[2] * depth, tx, tz, e.len / 2 - 0.05, 0.07, depth, b.s === 1 ? look.accent : CONCRETE, FACADE.metal, true);
  }
  if (b.s === 3 && e.len > 14) addHoardings(mesh, b, e, n, tx, tz, y, side);
  if (b.s === 2 && pick(b.k, 21) < 0.35) return;
  if (b.s === 1 && b.l > 1 && e.len > 3.4 && pick(b.k, 17 + side) < 0.34) addBladeSign(mesh, b, e, n, tx, tz, y, shops);
  // Satu papan per petak, tidak selalu ada.
  const slots = Math.max(1, Math.floor(e.len / (b.s === 1 ? 5 : b.s === 2 ? 11 : 9)));
  for (let i = 0; i < slots; i++) {
    const r = pick(b.k, 30 + i + side * 7);
    if (r > 0.78) continue;
    const width = Math.min(b.s === 1 ? 4.4 : 5.6, (e.len / slots) * 0.86);
    const height = width / 4;
    const t = (i + 0.5) / slots - 0.5;
    const cx = mx + tx * e.len * t + n[0] * 0.16;
    const cz = mz + tz * e.len * t + n[2] * 0.16;
    // Dinaikkan di atas kanopi pejal, supaya tulisan bawahnya terbaca dari jalan.
    const y0 = y + (fabric ? 0.12 : 0.34);
    const id = Math.floor(pick(b.k, 50 + i + side * 7) * SIGN_LAYERS * SIGNS_PER_LAYER);
    const v0 = (id % SIGNS_PER_LAYER) / SIGNS_PER_LAYER;
    const w = width / 2;
    mesh.quad(
      [cx - tx * w, y0, cz - tz * w], [cx + tx * w, y0, cz + tz * w], [cx + tx * w, y0 + height, cz + tz * w], [cx - tx * w, y0 + height, cz - tz * w],
      n, [0.004, v0 + 0.004, 0.996, v0 + 1 / SIGNS_PER_LAYER - 0.004], WHITE, FACADE.sign + Math.floor(id / SIGNS_PER_LAYER) + (r < 0.55 ? LIT : 0),
    );
    // Tepi atas papan supaya tidak terlihat setipis kertas.
    mesh.quad([cx - tx * w, y0 + height, cz - tz * w], [cx + tx * w, y0 + height, cz + tz * w], [cx + tx * w - n[0] * 0.16, y0 + height, cz + tz * w - n[2] * 0.16], [cx - tx * w - n[0] * 0.16, y0 + height, cz - tz * w - n[2] * 0.16], [0, 1, 0], [0, 0, 1, 0.1], METAL, FACADE.metal);
  }
}

/** Reklame besar di tembok pusat belanja, berbingkai besi dan disorot pada malam hari. */
function addHoardings(mesh: MeshBuilder, b: BuildingData, e: Edge, n: readonly [number, number, number], tx: number, tz: number, y: number, side: number): void {
  const top = b.h * CM;
  const height = Math.min(5, top - y - 2.6);
  if (height < 2.4) return;
  const width = height * 2;
  const count = Math.max(1, Math.floor(e.len / (width * 2.4)));
  for (let i = 0; i < count; i++) {
    if (pick(b.k, 120 + i + side * 11) > 0.7) continue;
    const t = ((i + 0.5) / count - 0.5) * e.len;
    const [cx, cz] = [(e.ax + e.bx) / 2 + tx * t + n[0] * 0.2, (e.az + e.bz) / 2 + tz * t + n[2] * 0.2];
    const y0 = y + 1.7;
    const id = Math.floor(pick(b.k, 130 + i + side * 11) * AD_LAYERS * 2);
    const v0 = (id % 2) / 2;
    const w = width / 2;
    mesh.box(cx - n[0] * 0.08, y0 + height / 2, cz - n[2] * 0.08, tx, tz, w + 0.1, height / 2 + 0.1, 0.07, METAL, FACADE.metal, true);
    mesh.quad([cx - tx * w, y0, cz - tz * w], [cx + tx * w, y0, cz + tz * w], [cx + tx * w, y0 + height, cz + tz * w], [cx - tx * w, y0 + height, cz - tz * w], n, [0.004, v0 + 0.004, 0.996, v0 + 0.496], WHITE, FACADE.ads + Math.floor(id / 2) + LIT);
  }
}

/** Terpal bergaris yang menjorok di depan toko. */
function addAwning(mesh: MeshBuilder, color: Rgb, mx: number, mz: number, tx: number, tz: number, n: readonly [number, number, number], len: number, y: number): void {
  const stripes = Math.max(3, Math.round(len / 0.55));
  const cream: Rgb = [236, 230, 214];
  const [out, drop] = [1.25, 0.5];
  const up = [n[0] * 0.37, 0.93, n[2] * 0.37] as const;
  const at = (t: number, d: number, h: number): [number, number, number] => [mx + tx * t + n[0] * d, h, mz + tz * t + n[2] * d];
  for (let i = 0; i < stripes; i++) {
    const [t0, t1] = [(i / stripes - 0.5) * (len - 0.2), ((i + 1) / stripes - 0.5) * (len - 0.2)];
    const c = i % 2 ? cream : color;
    mesh.quad(at(t0, out, y - drop), at(t1, out, y - drop), at(t1, 0.02, y), at(t0, 0.02, y), up, [0, 0, 0.1, 0.3], c, FACADE.metal);
    mesh.quad(at(t1, out, y - drop - 0.01), at(t0, out, y - drop - 0.01), at(t0, 0.02, y - 0.01), at(t1, 0.02, y - 0.01), [-up[0], -up[1], -up[2]], [0, 0, 0.1, 0.3], c, FACADE.metal, [0.6, 0.6]);
    mesh.quad(at(t0, out, y - drop - 0.2), at(t1, out, y - drop - 0.2), at(t1, out, y - drop), at(t0, out, y - drop), n, [0, 0, 0.1, 0.05], c, FACADE.metal);
  }
}

/** Papan tegak yang menjorok ke jalan, menyala pada malam hari. */
function addBladeSign(mesh: MeshBuilder, b: BuildingData, e: Edge, n: readonly [number, number, number], tx: number, tz: number, y: number, shops: number[]): void {
  const t = (pick(b.k, 18) < 0.5 ? 0.12 : 0.88) - 0.5;
  const [cx, cz] = [(e.ax + e.bx) / 2 + tx * e.len * t, (e.az + e.bz) / 2 + tz * e.len * t];
  const tall = 2.7;
  const wide = tall / 4;
  const y0 = y + 0.75;
  const near = 0.22;
  const { layer, uv } = signUv(Math.floor(pick(b.k, 19) * SIGN_LAYERS * SIGNS_PER_LAYER));
  const at = (d: number, h: number, s: number): [number, number, number] => [cx + n[0] * d + tx * s, h, cz + n[2] * d + tz * s];
  const [x, , z] = at(near + wide / 2, 0, 0);
  mesh.box(x, y0 + tall / 2, z, n[0], n[2], wide / 2 + 0.03, tall / 2 + 0.03, 0.07, METAL, FACADE.metal, true);
  for (const s of [1, -1]) {
    // Tulisan diputar seperempat: dibaca dari bawah ke atas.
    const [d0, d1] = s > 0 ? [near + wide, near] : [near, near + wide];
    const v = mesh.vertexCount;
    const normal = [tx * s, 0, tz * s] as const;
    mesh.vertex(...at(d0, y0, 0.078 * s), ...normal, uv[0], uv[3], WHITE, layer + LIT);
    mesh.vertex(...at(d1, y0, 0.078 * s), ...normal, uv[0], uv[1], WHITE, layer + LIT);
    mesh.vertex(...at(d1, y0 + tall, 0.078 * s), ...normal, uv[2], uv[1], WHITE, layer + LIT);
    mesh.vertex(...at(d0, y0 + tall, 0.078 * s), ...normal, uv[2], uv[3], WHITE, layer + LIT);
    mesh.triangle(v, v + 1, v + 2);
    mesh.triangle(v, v + 2, v + 3);
  }
  shops.push(cx, cz, n[0], n[2], 1.6, 2);
}

function addPitchedRoof(mesh: MeshBuilder, p: readonly number[], y: number, seed: number, over = 0.45, skin: { layer: number; color: Rgb } = { layer: FACADE.roofTile, color: choose(ROOF_TILES, seed, 6) }, wall = choose(PASTELS, seed, 1)): void {
  const cx = p[0] * CM;
  const cz = p[1] * CM;
  const hl = p[2] * CM + over;
  const hw = p[3] * CM + over;
  const ax = Math.cos(p[4]);
  const az = Math.sin(p[4]);
  const wx = -az;
  const wz = ax;
  const rise = hw * (0.5 + pick(seed, 9) * 0.16);
  const hip = pick(seed, 10) < 0.6 ? Math.min(hl - 0.2, hw * 0.95) : 0;
  const color = skin.color;
  const at = (l: number, w: number, h: number): [number, number, number] => [cx + ax * l + wx * w, y + h, cz + az * l + wz * w];
  const slope = Math.hypot(hw, rise);
  const ny = hw / slope;
  const nw = rise / slope;
  const ridge = hl - hip;
  const drop = -0.12;
  for (const s of [1, -1]) {
    const i = mesh.vertexCount;
    const normal = [wx * s * nw, ny, wz * s * nw] as const;
    const pts = [at(-hl * s, hw * s, drop), at(hl * s, hw * s, drop), at(ridge * s, 0, rise), at(-ridge * s, 0, rise)];
    const uv = [[-hl, 0], [hl, 0], [ridge, slope], [-ridge, slope]];
    pts.forEach((q, k) => mesh.vertex(...q, ...normal, uv[k][0] / 2, uv[k][1] / 2, color, skin.layer));
    mesh.triangle(i, i + 1, i + 2);
    mesh.triangle(i, i + 2, i + 3);
  }
  for (const s of [1, -1]) {
    const i = mesh.vertexCount;
    // Ujung: limasan bila hip, pelana berdinding bila tidak.
    const end = hip ? hl : hl - over;
    const len = Math.hypot(hip, rise) || 1;
    const normal = hip ? ([(ax * s * rise) / len, hip / len, (az * s * rise) / len] as const) : ([ax * s, 0, az * s] as const);
    const w = hip ? hw : hw - over;
    const h0 = hip ? drop : 0;
    const h1 = hip ? rise : rise * (w / hw);
    const layer = hip ? skin.layer : FACADE.blank;
    const c = hip ? color : wall;
    mesh.vertex(...at(end * s, w * s, h0), ...normal, -w / 2, 0, c, layer);
    mesh.vertex(...at(end * s, -w * s, h0), ...normal, w / 2, 0, c, layer);
    mesh.vertex(...at(ridge * s - (hip ? 0 : over * s), 0, h1), ...normal, 0, len / 2, c, layer);
    mesh.triangle(i, i + 1, i + 2);
  }
}

/** Tandon air, ciri khas atap di Surabaya. */
function addRoofClutter(mesh: MeshBuilder, b: BuildingData, y: number): void {
  if (b.i.length < 3 || b.s > 2 || pick(b.k, 13) > (b.s === 0 ? 0.3 : 0.6)) return;
  // Titik berat segitiga terbesar pasti berada di dalam denah.
  let best = 0;
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < b.i.length; i += 3) {
    const [p, q, r] = [b.i[i] * 2, b.i[i + 1] * 2, b.i[i + 2] * 2];
    const area = Math.abs((b.v[q] - b.v[p]) * (b.v[r + 1] - b.v[p + 1]) - (b.v[q + 1] - b.v[p + 1]) * (b.v[r] - b.v[p]));
    if (area > best) {
      best = area;
      cx = ((b.v[p] + b.v[q] + b.v[r]) / 3) * CM;
      cz = ((b.v[p + 1] + b.v[q + 1] + b.v[r + 1]) / 3) * CM;
    }
  }
  if (best * CM * CM < 16) return;
  if (b.s === 2) {
    for (let i = 0; i < 3; i++) mesh.box(cx - 1.7, y + 0.45, cz - 1.2 + i * 1.2, 1, 0, 0.45, 0.45, 0.42, [198, 200, 196], FACADE.metal);
  } else if (pick(b.k, 16) < 0.5) {
    // Antena televisi.
    mesh.cylinder(cx + 1.1, y, y + 3.4, cz, 0.025, 4, METAL, FACADE.metal, false);
    for (let i = 0; i < 4; i++) mesh.box(cx + 1.1, y + 2.6 + i * 0.22, cz, 0, 1, 0.55 - i * 0.09, 0.012, 0.012, METAL, FACADE.metal);
  } else addDish(mesh, cx - 1.3, y, cz + 0.4);
  mesh.box(cx, y + 0.5, cz, 1, 0, 0.7, 0.5, 0.7, CONCRETE, FACADE.metal);
  mesh.cylinder(cx, y + 1, y + 2.3, cz, 0.55, 8, choose(TANKS, b.k, 14), FACADE.metal);
}

/** Tengah dek; tebalnya 0,4 m. */
const DECK_Y = size("footbridge") + 0.2;

function addFootbridge(mesh: MeshBuilder, walls: WallSink, line: Line): void {
  const green: Rgb = [58, 112, 86];
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, az] = line[i];
    const [bx, bz] = line[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.3) continue;
    const tx = (bx - ax) / len;
    const tz = (bz - az) / len;
    const mx = (ax + bx) / 2;
    const mz = (az + bz) / 2;
    mesh.box(mx, DECK_Y, mz, tx, tz, len / 2, 0.2, 1.3, CONCRETE, FACADE.metal, true);
    for (const s of [1, -1]) {
      const ox = -tz * 1.25 * s;
      const oz = tx * 1.25 * s;
      mesh.box(mx + ox, DECK_Y + 0.75, mz + oz, tx, tz, len / 2, 0.5, 0.05, green, FACADE.metal);
      mesh.box(mx + ox, DECK_Y + 2.5, mz + oz, tx, tz, len / 2, 0.08, 0.06, green, FACADE.metal);
    }
    mesh.box(mx, DECK_Y + 2.66, mz, tx, tz, len / 2, 0.06, 1.5, [150, 158, 156], FACADE.metal, true);
  }
  for (const [x, z] of [line[0], line[line.length - 1]]) {
    mesh.cylinder(x, 0, DECK_Y + 2.6, z, 0.22, 8, CONCRETE, FACADE.metal, false);
    walls.add(x - 0.22, z, x + 0.22, z, 0, 3);
    walls.add(x + 0.22, z, x - 0.22, z, 0, 3);
  }
}


/** Papan nama taman: tembok batu rendah di atas alas, pelatnya memakai atlas nama. */
function addParkBoard(mesh: MeshBuilder, x: number, z: number, heading: number): void {
  const [tx, tz] = [-Math.sin(heading), Math.cos(heading)];
  const { y, w, h } = PARK_PLATE;
  mesh.box(x, RAISED_Y + 0.1, z, tx, tz, w / 2 + 0.3, 0.1, 0.24, [150, 146, 138], FACADE.blank);
  mesh.box(x, (RAISED_Y + 0.2 + y + h + 0.14) / 2, z, tx, tz, w / 2 + 0.14, (y + h + 0.14 - RAISED_Y - 0.2) / 2, 0.05, [206, 200, 188], FACADE.blank);
}

function addSignPost(mesh: MeshBuilder, x: number, z: number, heading: number): void {
  mesh.cylinder(x, RAISED_Y, PLATE.y + PLATE.h + 0.16, z, 0.04, 6, [150, 154, 152], FACADE.metal);
  // Rangka di belakang pelat nama; pelatnya sendiri memakai atlas terpisah.
  mesh.box(x, PLATE.y + PLATE.h / 2, z, -Math.sin(heading), Math.cos(heading), PLATE.w / 2 + 0.03, PLATE.h / 2 + 0.018, 0.02, METAL, FACADE.metal);
}

/** Dinding tegak dua segitiga; arah tidak penting karena trimesh dua sisi. */
class WallSink {
  private v: number[] = [];
  private i: number[] = [];

  add(ax: number, az: number, bx: number, bz: number, y0: number, y1: number): void {
    const k = this.v.length / 3;
    this.v.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az);
    this.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }

  build(): ColliderArrays {
    return { vertices: Float32Array.from(this.v), indices: Uint32Array.from(this.i) };
  }
}

class RaisedSink {
  private v: number[] = [];
  private i: number[] = [];

  addFlat(flat: FlatMesh): void {
    const k = this.v.length / 3;
    for (let j = 0; j < flat.v.length; j += 2) this.v.push(flat.v[j] * CM, RAISED_Y, flat.v[j + 1] * CM);
    for (const j of flat.i) this.i.push(k + j);
  }

  addQuad(a: readonly number[], b: readonly number[], c: readonly number[], d: readonly number[]): void {
    const k = this.v.length / 3;
    this.v.push(...a, ...b, ...c, ...d);
    this.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }

  build(): ColliderArrays {
    return { vertices: Float32Array.from(this.v), indices: Uint32Array.from(this.i) };
  }
}
