import { SPECS, type VehicleKind } from "../vehicle/config";

/** Semua kendaraan yang lewat di kota, termasuk yang tidak bisa dikendarai pemain. */
export type FleetKind = VehicleKind | "taxi" | "minibus" | "truck" | "ambulance" | "sport" | "electric" | "ojek" | "becak" | "bicycle";

type Spot = readonly [x: number, y: number, z: number];

/** Sikap duduk di kendaraan roda dua; koordinat kendaraan, ukuran untuk sisi kiri. */
export interface Posture {
  /** Badan ringan di riders.glb, tanpa akhiran jenis kelamin. */
  body: "rider" | "moped" | "sport" | "pedal";
  hip: Spot;
  grip: Spot;
  foot: Spot;
  /** Bungkuk badan, radian. */
  lean: number;
  helmet: boolean;
  /** Sumbu engkol dan panjang lengannya; kaki mengikuti pedalnya. */
  crank?: { y: number; z: number; arm: number; ratio: number };
  /** Geseran badan ringan dari letaknya di model sepeda. */
  shift?: Spot;
}

export type PlateStyle = "none" | "private" | "public" | "electric";

export interface FleetSpec {
  kind: FleetKind;
  label: string;
  size: { w: number; h: number; l: number; z: number };
  mass: number;
  /** `trackFront` atau `trackRear` nol berarti hanya satu roda di sumbu itu. */
  wheel: { radius: number; trackFront: number; trackRear: number; frontZ: number; rearZ: number };
  /** Gaya roda yang dipilih menurut benih. */
  rims: readonly string[];
  /** Geometri di GLB armada; taksi memakai badan sedan, ojek memakai badan motor. */
  model: string;
  /** Dinaiki, bukan dimasuki: motor, sepeda, dan becak. */
  bike: boolean;
  /** Boleh menyelip di antara mobil. */
  weaves: boolean;
  lamps: "pair" | "single" | "none";
  posture: Posture | null;
  /** Letak panggul sopir, dan penumpang yang mungkin ikut. */
  driver: Spot | null;
  guests: readonly Spot[];
  /** Pelengkap yang dipasang di badan: papan taksi, boks antar, muatan. */
  extras: readonly Extra[];
  plate: PlateStyle;
  /** Angka pertama nomor polisi menurut golongan kendaraan. */
  digits: readonly [number, number];
  /** Laju puncak kendaraan lambat, m/detik; mereka menepi ke kiri. */
  slow: number;
  /** Percepatan, rem nyaman, jarak waktu, dan jarak saat berhenti. */
  drive: { accel: number; brake: number; headway: number; gap: number };
  /** Pengali batas laju jalan: nilai dasar dan rentang acaknya. */
  cruise: number;
  /** Tingkat jalan terkecil yang dilewati. */
  minRank: number;
}

export interface Extra {
  part: string;
  at: Spot;
  scale?: Spot;
  /** Proporsi kendaraan yang membawanya. Muatan dalam satu kelompok saling menggantikan. */
  share: number;
}

const SCOOTER: Posture = { body: "rider", hip: [0, 0.9, -0.24], grip: [0.31, 1.055, 0.185], foot: [0.125, 0.42, 0.1], lean: 0, helmet: true };
const MOPED: Posture = { body: "moped", hip: [0, 0.885, -0.24], grip: [0.32, 1.035, 0.165], foot: [0.215, 0.375, -0.03], lean: 0, helmet: true };
const RACE: Posture = { body: "sport", hip: [0, 0.9, -0.26], grip: [0.28, 0.965, 0.275], foot: [0.205, 0.465, -0.34], lean: 0.62, helmet: true };
const PEDAL: Posture = { body: "pedal", hip: [0, 1, -0.24], grip: [0.285, 1.055, 0.125], foot: [0.145, 0.375, -0.08], lean: 0.1, helmet: false, crank: { y: 0.29, z: -0.08, arm: 0.165, ratio: 0.42 } };

const CAR = { accel: 1.9, brake: 2.3, headway: 1.1, gap: 1.7 };
const BIKE = { accel: 2.6, brake: 2.6, headway: 0.75, gap: 1.0 };
const ALLOY = ["wheel", "wheel_cap", "wheel_five"] as const;

type Rest = Partial<Omit<FleetSpec, "kind">>;

/** Kendaraan yang juga bisa dikendarai pemain mengambil ukuran dari spesifikasi fisikanya. */
function drivable(kind: VehicleKind, rest: Rest = {}): FleetSpec {
  const { label, size, mass, wheel, bike, seat } = SPECS[kind];
  return {
    kind, label, size, mass, wheel, rims: ALLOY, model: kind, bike, weaves: bike, lamps: bike ? "single" : "pair", posture: null,
    driver: bike ? null : [seat.x, seat.y, seat.z], guests: [], extras: [], plate: "private", digits: bike ? [2, 6] : [1, 1],
    slow: 0, drive: bike ? BIKE : CAR, cruise: bike ? 1.02 : 0.92, minRank: 0, ...rest,
  };
}

const like = (base: FleetSpec, kind: FleetKind, label: string, rest: Rest): FleetSpec => ({ ...base, kind, label, ...rest });

const MOTOR = drivable("motor", { rims: ["wheel_cast"], posture: SCOOTER });
const SEDAN = drivable("sedan", { rims: ["wheel_five", "wheel_ten"] });
const MINIBUS: FleetSpec = {
  ...drivable("mpv"), kind: "minibus", label: "minibus", model: "minibus", size: { w: 1.72, h: 2.1, l: 4.85, z: 0 }, mass: 1850,
  wheel: { radius: 0.325, trackFront: 0.74, trackRear: 0.74, frontZ: 1.62, rearZ: -1.42 }, rims: ["wheel_cap", "wheel"],
  driver: [-0.38, 0.7, 0.8], guests: [[0.38, 0.7, 0.8], [-0.36, 0.7, -0.35], [0.3, 0.7, -0.35]], drive: { accel: 1.5, brake: 2.2, headway: 1.2, gap: 1.8 }, minRank: 2,
};
const BOXTRUCK = drivable("boxtruck", { rims: ["wheel"], digits: [8, 9], drive: { accel: 1.15, brake: 1.95, headway: 1.35, gap: 2.1 }, cruise: 0.85, minRank: 2 });

export const FLEET: Record<FleetKind, FleetSpec> = {
  motor: MOTOR,
  bebek: drivable("bebek", { rims: ["wheel_wire"], posture: MOPED }),
  sport: like(MOTOR, "sport", "motor sport", {
    model: "sport", size: { w: 0.7, h: 1.12, l: 1.94, z: 0 }, mass: 205, wheel: { radius: 0.3, trackFront: 0, trackRear: 0, frontZ: 0.68, rearZ: -0.66 }, posture: RACE, cruise: 1.12, minRank: 1,
  }),
  electric: like(MOTOR, "electric", "motor listrik", {
    model: "electric", size: { w: 0.76, h: 1.16, l: 1.76, z: 0 }, mass: 170, wheel: { radius: 0.25, trackFront: 0, trackRear: 0, frontZ: 0.6, rearZ: -0.58 },
    posture: { ...SCOOTER, grip: [0.31, 1.045, 0.155], foot: [0.12, 0.4, 0.12] }, plate: "electric", cruise: 0.94,
  }),
  ojek: like(MOTOR, "ojek", "motor", { extras: [{ part: "box_ojek", at: [0, 0.86, -0.77], share: 1 }] }),
  becak: {
    kind: "becak", label: "becak", model: "becak", size: { w: 1.06, h: 1.7, l: 2.4, z: -0.15 }, mass: 175, wheel: { radius: 0.33, trackFront: 0.48, trackRear: 0, frontZ: 0.45, rearZ: -0.98 }, rims: ["wheel_wire"],
    bike: true, weaves: false, lamps: "none", driver: null, guests: [[0.17, 0.75, 0.3], [-0.17, 0.75, 0.3]], extras: [], plate: "none", digits: [0, 0],
    posture: { ...PEDAL, hip: [0, 1.045, -0.635], grip: [0.285, 1.1, -0.27], foot: [0.145, 0.42, -0.475], crank: { y: 0.335, z: -0.475, arm: 0.165, ratio: 0.42 }, shift: [0, 0.045, -0.395] },
    slow: 2.7, drive: { accel: 0.7, brake: 1.6, headway: 1.1, gap: 1.2 }, cruise: 1, minRank: 0,
  },
  bicycle: {
    kind: "bicycle", label: "sepeda", model: "bicycle", size: { w: 0.6, h: 1.06, l: 1.76, z: 0 }, mass: 85, wheel: { radius: 0.33, trackFront: 0, trackRear: 0, frontZ: 0.52, rearZ: -0.52 }, rims: ["wheel_wire"],
    bike: true, weaves: false, lamps: "none", posture: PEDAL, driver: null, guests: [], extras: [], plate: "none", digits: [0, 0],
    slow: 4.2, drive: { accel: 0.9, brake: 1.9, headway: 0.9, gap: 0.9 }, cruise: 1, minRank: 0,
  },
  hatchback: drivable("hatchback"),
  citycar: drivable("citycar", { rims: ["wheel_cap", "wheel_five"] }),
  sedan: SEDAN,
  taxi: like(SEDAN, "taxi", "taksi", { rims: ["wheel_cap"], guests: [[0.36, 0.45, -0.95]], extras: [{ part: "roof_taxi", at: [0, 1.445, -0.28], share: 1 }], plate: "public", cruise: 0.95 }),
  suv: drivable("suv", { rims: ["wheel_six", "wheel_five"] }),
  mpv: drivable("mpv", { rims: ["wheel_five", "wheel_ten", "wheel_cap"], guests: [[0.36, 0.5, -0.1]], extras: [{ part: "roof_rack", at: [0, 1.64, -0.5], share: 0.05 }], drive: { accel: 1.8, brake: 2.2, headway: 1.15, gap: 1.8 } }),
  angkot: drivable("angkot", { rims: ["wheel"], guests: [[0.42, 0.62, -0.35], [-0.42, 0.62, -0.75], [0.34, 0.57, 0.46]], plate: "public", drive: { accel: 1.5, brake: 2.2, headway: 1.0, gap: 1.6 }, minRank: 2 }),
  minibus: MINIBUS,
  ambulance: like(MINIBUS, "ambulance", "ambulans", { guests: [], extras: [{ part: "roof_beacon", at: [0, 2.07, 0.75], share: 1 }], cruise: 1.02, minRank: 0 }),
  pickup: drivable("pickup", {
    rims: ["wheel", "wheel_cap"], digits: [8, 9], drive: { accel: 1.4, brake: 2.1, headway: 1.2, gap: 1.8 }, minRank: 1,
    extras: [{ part: "load_sacks", at: [0, 0.795, -0.94], share: 0.26 }, { part: "load_crates", at: [0, 0.795, -0.94], share: 0.26 }, { part: "load_tarp", at: [0, 0.795, -0.94], share: 0.16 }],
  }),
  boxtruck: BOXTRUCK,
  truck: like(BOXTRUCK, "truck", "truk bak", {
    model: "truck", size: { ...BOXTRUCK.size, h: 2.35 }, mass: 4200, drive: { accel: 0.95, brake: 1.85, headway: 1.45, gap: 2.3 }, cruise: 0.8, minRank: 3,
    extras: [{ part: "load_sand", at: [0, 0.99, -1.15], scale: [1.05, 1.1, 1.62], share: 0.45 }, { part: "load_tarp", at: [0, 0.99, -1.15], scale: [1.05, 1.25, 1.6], share: 0.35 }],
  }),
  bus: drivable("bus", { rims: ["wheel"], digits: [7, 7], plate: "public", guests: [[0.7, 1.35, 1.4], [-0.75, 1.35, 0.6], [0.7, 1.35, -0.3], [-0.75, 1.35, -1.6], [0.7, 1.35, -2.4]], drive: { accel: 1.0, brake: 1.8, headway: 1.4, gap: 2.4 }, cruise: 0.82, minRank: 3 }),
};

export const FLEET_KINDS = Object.keys(FLEET) as FleetKind[];

/** Jenis yang modelnya diunduh sesudah permainan mulai. */
export const RARE: ReadonlySet<FleetKind> = new Set<FleetKind>(["sedan", "taxi", "suv", "minibus", "ambulance", "boxtruck", "truck", "sport", "electric", "becak", "bicycle"]);

/** Kursi penumpang ke-`i` terisi atau tidak, tetap selama kendaraannya ada. */
export function hasGuest(seed: number, i: number): boolean {
  return chance(seed, 20 + i) <= 0.5;
}

export function isDrivable(kind: FleetKind): kind is VehicleKind {
  return Object.hasOwn(SPECS, kind);
}

/**
 * Komposisi per golongan jalan: gang dan perumahan, jalan kolektor, jalan utama.
 * Taksiran. Dasarnya: motor kira-kira 5 dari 6 kendaraan terdaftar di Surabaya, skutik jauh
 * lebih laku daripada bebek dan sport, dan truk besar dibatasi di dalam kota. Porsi mobil
 * dinaikkan karena jumlah yang tampil sedikit. Sumbernya di docs/KENDARAAN.md.
 */
const MIX: Record<FleetKind, readonly [small: number, middle: number, big: number]> = {
  motor: [0.36, 0.35, 0.33], bebek: [0.09, 0.08, 0.06], sport: [0.025, 0.03, 0.035], electric: [0.015, 0.015, 0.015], ojek: [0.055, 0.06, 0.05],
  bicycle: [0.035, 0.012, 0.004], becak: [0.035, 0.012, 0],
  citycar: [0.05, 0.05, 0.045], hatchback: [0.075, 0.075, 0.08], mpv: [0.13, 0.12, 0.125], suv: [0.045, 0.05, 0.055], sedan: [0.02, 0.03, 0.035], taxi: [0.015, 0.025, 0.035],
  angkot: [0.01, 0.045, 0.035], minibus: [0.005, 0.02, 0.025], ambulance: [0.003, 0.006, 0.008],
  pickup: [0.04, 0.035, 0.03], boxtruck: [0.006, 0.022, 0.028], truck: [0, 0.012, 0.02], bus: [0, 0.018, 0.025],
};

/** Peluang tiap jenis di jalan bertingkat `rank`, hanya dari jenis yang modelnya sudah ada. */
export function mixFor(rank: number, has: (kind: FleetKind) => boolean = () => true): [FleetKind, number][] {
  const column = rank >= 5 ? 2 : rank >= 3 ? 1 : 0;
  const list = FLEET_KINDS.filter((k) => rank >= FLEET[k].minRank && has(k)).map((k): [FleetKind, number] => [k, MIX[k][column]]);
  const sum = list.reduce((s, [, share]) => s + share, 0);
  return list.map(([k, share]) => [k, share / sum]);
}

export function pickKind(roll: number, rank: number, has?: (kind: FleetKind) => boolean): FleetKind {
  const list = mixFor(rank, has);
  for (const [kind, share] of list) if ((roll -= share) <= 0) return kind;
  return list[list.length - 1][0];
}

/** Bilangan 0 sampai 1 lain dari benih yang sama; `salt` membedakan kegunaannya. */
export function chance(seed: number, salt: number): number {
  const v = Math.sin(seed * 912.7 + salt * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

/** Pelengkap yang benar-benar dibawa kendaraan dengan benih ini, paling banyak satu. */
export function cargoOf({ extras }: FleetSpec, seed: number): Extra | null {
  let roll = chance(seed, 5);
  for (const e of extras) if ((roll -= e.share) < 0) return e;
  return null;
}

/**
 * Kendaraan parkir di peta hanya mengenal enam jenis. Sebagian diganti jenis sekelas yang sama
 * besarnya, supaya tetap muat di tempatnya dan tetap bisa dipinjam. Benih 0 mempertahankan aslinya.
 */
const PARKED: Partial<Record<VehicleKind, readonly [VehicleKind, number][]>> = {
  motor: [["motor", 0.76], ["bebek", 0.24]],
  hatchback: [["hatchback", 0.58], ["citycar", 0.42]],
  mpv: [["mpv", 0.55], ["suv", 0.25], ["sedan", 0.2]],
};

export function parkedKind(kind: VehicleKind, seed: number): VehicleKind {
  let roll = seed === 0 ? 0 : chance(seed, 9);
  for (const [k, share] of PARKED[kind] ?? []) if ((roll -= share) < 0) return k;
  return kind;
}
