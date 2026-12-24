/**
 * Seluruh parameter rasa berkendara. Satuan SI kecuali disebut lain.
 *
 * Naikkan `VEHICLE_CONFIG_ID` setiap kali angka yang memengaruhi waktu tempuh
 * berubah, supaya rekor dan ghost lama tidak dibandingkan dengan mobil baru.
 */
export const VEHICLE_CONFIG_ID = "hatch-3";

export const FIXED_DT = 1 / 60;

/** Kendaraan yang bisa dikendarai pemain. Jenis yang hanya lewat ada di traffic/fleet.ts. */
export type VehicleKind = "hatchback" | "citycar" | "sedan" | "suv" | "mpv" | "angkot" | "pickup" | "boxtruck" | "bus" | "motor" | "bebek";

interface Box {
  x: number;
  y: number;
  z: number;
  offsetY: number;
  offsetZ: number;
}

/** Parameter satu jenis kendaraan. Koordinat lokal: +X kiri, +Y atas, +Z depan. */
export interface VehicleSpec {
  kind: VehicleKind;
  /** Nama di layar. */
  label: string;
  /** Ukuran luar: lebar, tinggi, panjang, dan geseran pusatnya di sumbu Z. */
  size: { w: number; h: number; l: number; z: number };
  mass: number;
  /** Titik berat relatif pusat sasis. */
  centerOfMass: { x: number; y: number; z: number };
  /** Inersia utama: angguk, geleng, guling. */
  inertia: { x: number; y: number; z: number };
  linearDamping: number;
  angularDamping: number;
  chassis: { body: Box; cabin: Box; friction: number; restitution: number };
  wheel: { radius: number; width: number; trackFront: number; trackRear: number; frontZ: number; rearZ: number; mountY: number };
  suspension: { restLength: number; maxTravel: number; stiffness: number; compression: number; relaxation: number; maxForce: number; rollInfluence: number };
  tire: { gripFront: number; gripRear: number; peakSlip: number; slideSlip: number; slideGrip: number; handbrakeGrip: number; cornering: number };
  steering: { maxAngle: number; lateralTarget: number; minAngle: number; turnRate: number; tapRate: number; returnRate: number; counterSteer: number; easeOff: number; scrub: number };
  engine: {
    idleRpm: number;
    redlineRpm: number;
    peakTorque: number;
    torqueCurve: readonly (readonly [number, number])[];
    gears: readonly number[];
    reverseGear: number;
    finalDrive: number;
    efficiency: number;
    shiftTime: number;
    coastBrake: number;
    maxReverseSpeed: number;
  };
  brakes: { maxDeceleration: number; frontBias: number; reverseDelay: number; engageSpeed: number };
  aero: { drag: number; downforce: number; rolling: number };
  drive: "front" | "rear";
  /** Roda dua: sasis dijaga tegak, miringnya hanya tampilan. */
  bike: boolean;
  /** Tempat duduk pengemudi; `y` tinggi panggul dari permukaan jalan. */
  seat: { x: number; y: number; z: number };
  /** Titik berdiri untuk naik. Mobil dari kanan, motor dari kiri. */
  stand: { x: number; z: number };
  standOther: { x: number; z: number };
  /** Ada daun pintu yang bisa dibuka di model. */
  door: boolean;
  /** Pusat setir atau stang, tinggi dari permukaan jalan. */
  helm: { x: number; y: number; z: number; radius: number; lean: number };
  /** Pijakan kaki motor: jarak ke samping, tinggi, dan letak ke depan. */
  peg?: { x: number; y: number; z: number };
  /** Pengali jarak dan tinggi kamera. */
  camera: { distance: number; height: number };
}

export const VEHICLE: VehicleSpec = {
  kind: "hatchback",
  label: "Suro",
  size: { w: 1.74, h: 1.47, l: 3.86, z: 0 },
  mass: 1120,
  /** Titik berat relatif pusat sasis; sedikit ke depan dan rendah agar tidak mudah terguling. */
  centerOfMass: { x: 0, y: -0.24, z: 0.1 },
  /** Inersia utama: angguk, geleng, guling. */
  inertia: { x: 1450, y: 1550, z: 520 },
  linearDamping: 0.01,
  angularDamping: 0.35,

  chassis: {
    /** Setengah ukuran bodi bawah dan kabin untuk collider. */
    body: { x: 0.8, y: 0.3, z: 1.9, offsetY: -0.02, offsetZ: 0 },
    cabin: { x: 0.62, y: 0.27, z: 1.05, offsetY: 0.54, offsetZ: -0.25 },
    friction: 0.18,
    restitution: 0.08,
  },

  wheel: {
    radius: 0.305,
    width: 0.2,
    trackFront: 0.735,
    trackRear: 0.735,
    frontZ: 1.24,
    rearZ: -1.24,
    /** Titik gantung relatif pusat sasis. */
    mountY: 0.02,
  },

  suspension: {
    restLength: 0.32,
    maxTravel: 0.2,
    stiffness: 34,
    compression: 3.6,
    relaxation: 4.4,
    maxForce: 14_000,
    /** 0 = gaya ban tidak membuat bodi miring, 1 = penuh. */
    rollInfluence: 0.32,
  },

  tire: {
    /** Koefisien gesek puncak depan dan belakang. Belakang lebih tinggi supaya stabil. */
    gripFront: 1.06,
    gripRear: 1.14,
    /** Sudut slip saat grip memuncak, radian. */
    peakSlip: 0.13,
    /** Sudut slip saat ban sepenuhnya meluncur, radian. */
    slideSlip: 0.5,
    /** Sisa grip saat meluncur, proporsi dari puncak. */
    slideGrip: 0.8,
    handbrakeGrip: 0.56,
    /** Pengali grip ke samping. Lebih dari satu supaya tikungan kota cukup tajam tanpa membuat rem dan gas ikut lengket. */
    cornering: 1.65,
  },

  steering: {
    maxAngle: 0.61,
    /** Percepatan lateral yang dipakai untuk membatasi sudut di kecepatan tinggi. */
    lateralTarget: 21,
    minAngle: 0.035,
    /** Kecepatan setir bergerak menuju target, radian per detik. */
    turnRate: 4.6,
    /** Proporsi laju itu saat setir baru mulai bergerak dari tengah. */
    tapRate: 0.3,
    returnRate: 5.2,
    /** Bantuan setir lawan saat bagian belakang bergeser, 0 sampai 1. */
    counterSteer: 0.45,
    /** Gas yang diabaikan saat setir ditahan penuh, supaya mobil tidak makin kencang dan melebar di tikungan. */
    easeOff: 0.95,
    /** Perlambatan saat setir ditahan penuh, m/detik². */
    scrub: 4.2,
  },

  engine: {
    idleRpm: 850,
    redlineRpm: 6400,
    peakTorque: 205,
    /** Pasangan rpm dan proporsi torsi puncak. */
    torqueCurve: [
      [0, 0.55],
      [1000, 0.7],
      [2200, 0.9],
      [3600, 1],
      [5000, 0.95],
      [6000, 0.82],
      [6400, 0.6],
      [6800, 0],
    ],
    gears: [3.55, 1.95, 1.32, 0.97, 0.78],
    reverseGear: 3.3,
    finalDrive: 4.06,
    efficiency: 0.9,
    shiftTime: 0.2,
    /** Gaya pengereman mesin saat gas dilepas, newton. */
    coastBrake: 620,
    maxReverseSpeed: 9.5,
  },

  brakes: {
    /** Perlambatan maksimum pedal, g. */
    maxDeceleration: 1.02,
    frontBias: 0.62,
    /** Lama rem ditahan saat hampir berhenti sebelum gigi mundur masuk. */
    reverseDelay: 0.22,
    engageSpeed: 0.6,
  },

  aero: { drag: 0.42, downforce: 0.35, rolling: 0.013 },
  drive: "front",
  bike: false,
  seat: { x: -0.36, y: 0.47, z: -0.06 },
  stand: { x: -1.32, z: -0.42 },
  standOther: { x: 1.32, z: -0.1 },
  door: true,
  helm: { x: -0.36, y: 0.88, z: 0.47, radius: 0.175, lean: 0.42 },
  camera: { distance: 1, height: 1 },
};

type Change = { [K in keyof VehicleSpec]?: VehicleSpec[K] extends object ? Partial<VehicleSpec[K]> : VehicleSpec[K] };

/** Turunan dari mobil utama atau `from`; hanya angka yang berbeda yang ditulis. */
function variant(change: Change, from: VehicleSpec = VEHICLE): VehicleSpec {
  const out = { ...from } as Record<string, unknown>;
  for (const [key, value] of Object.entries(change)) {
    const base = out[key];
    out[key] = value && typeof value === "object" && !Array.isArray(value) ? { ...(base as object), ...value } : value;
  }
  return out as unknown as VehicleSpec;
}

const DIESEL = [[0, 0.7], [700, 0.8], [1200, 0.98], [1600, 1], [2000, 0.94], [2400, 0.75], [2700, 0]] as const;
const CVT = [[0, 0.75], [2500, 0.9], [5000, 1], [7500, 0.92], [8800, 0.6], [9300, 0]] as const;
/** Mesin bebek bergigi: bertenaga di putaran bawah lalu cepat habis. */
const CUB = [[0, 0.8], [2000, 1], [4500, 1], [6500, 0.86], [8000, 0.6], [8600, 0]] as const;

const MOTOR = variant({
  kind: "motor",
  label: "motor",
  size: { w: 0.72, h: 1.2, l: 1.9, z: 0 },
  /** Sudah termasuk pengendara. */
  mass: 185,
  centerOfMass: { y: -0.05, z: 0 },
  inertia: { x: 40, y: 50, z: 20 },
  chassis: { body: { x: 0.26, y: 0.3, z: 0.86, offsetY: 0.02, offsetZ: 0 }, cabin: { x: 0.2, y: 0.3, z: 0.3, offsetY: 0.55, offsetZ: -0.2 } },
  wheel: { radius: 0.285, width: 0.09, trackFront: 0, trackRear: 0, frontZ: 0.64, rearZ: -0.62 },
  suspension: { stiffness: 46, compression: 4.6, relaxation: 5.4, maxForce: 6000, rollInfluence: 0 },
  tire: { gripFront: 1.06, gripRear: 1.12, handbrakeGrip: 0.62, cornering: 1.55 },
  // Jarak rodanya pendek: sudut kecil saja sudah melewati batas ban di 50 km/jam ke atas.
  steering: { maxAngle: 0.62, lateralTarget: 14, minAngle: 0.006, turnRate: 3.6, tapRate: 0.2, returnRate: 6, counterSteer: 0.25, easeOff: 0.75, scrub: 0.4 },
  engine: { idleRpm: 1600, redlineRpm: 9000, peakTorque: 10.6, torqueCurve: CVT, gears: [2.5, 1.9, 1.45, 1.12, 0.86], reverseGear: 1.2, finalDrive: 10.6, shiftTime: 0.05, coastBrake: 95, maxReverseSpeed: 1.6 },
  brakes: { maxDeceleration: 0.92, frontBias: 0.6 },
  aero: { drag: 0.34, downforce: 0 },
  drive: "rear",
  bike: true,
  seat: { x: 0, y: 0.9, z: -0.24 },
  stand: { x: 0.82, z: -0.2 },
  standOther: { x: -0.82, z: -0.2 },
  door: false,
  helm: { x: 0, y: 1.02, z: 0.27, radius: 0.31, lean: 0 },
  peg: { x: 0.125, y: 0.42, z: 0.1 },
  camera: { distance: 0.82, height: 0.92 },
});

/** Bebek berbagi rangka fisika dengan motor matik; roda besar, gigi, dan stangnya yang membedakan. */
const BEBEK = variant({
  kind: "bebek",
  label: "motor bebek",
  size: { w: 0.74, h: 1.18, l: 1.92 },
  mass: 168,
  inertia: { x: 38, y: 45, z: 18 },
  wheel: { radius: 0.3, width: 0.075, frontZ: 0.62, rearZ: -0.6 },
  tire: { gripFront: 1.03, gripRear: 1.1 },
  steering: { turnRate: 3.7, returnRate: 6.4, easeOff: 0.7 },
  engine: { idleRpm: 1400, redlineRpm: 8400, peakTorque: 9.6, torqueCurve: CUB, gears: [2.9, 1.95, 1.4, 1.1], finalDrive: 10.2, shiftTime: 0.14, coastBrake: 125 },
  brakes: { maxDeceleration: 0.84 },
  seat: { y: 0.885 },
  helm: { y: 1, z: 0.25, radius: 0.32 },
  peg: { x: 0.215, y: 0.375, z: -0.03 },
}, MOTOR);

export const SPECS: Record<VehicleKind, VehicleSpec> = {
  hatchback: VEHICLE,
  // Kecil dan ringan: paling lincah di gang, tetapi cepat habis napas di jalan besar.
  citycar: variant({
    kind: "citycar",
    label: "mobil kota",
    size: { w: 1.66, h: 1.56, l: 3.53, z: 0 },
    mass: 860,
    centerOfMass: { y: -0.22, z: 0.12 },
    inertia: { x: 980, y: 1040, z: 400 },
    chassis: { body: { x: 0.76, y: 0.3, z: 1.72, offsetY: -0.02, offsetZ: 0 }, cabin: { x: 0.6, y: 0.31, z: 1.1, offsetY: 0.58, offsetZ: -0.2 } },
    wheel: { radius: 0.285, width: 0.175, trackFront: 0.7, trackRear: 0.7, frontZ: 1.12, rearZ: -1.14 },
    tire: { gripFront: 1.02, gripRear: 1.12, cornering: 1.62 },
    steering: { maxAngle: 0.64, lateralTarget: 20, turnRate: 5, returnRate: 5.6 },
    engine: { peakTorque: 122, finalDrive: 4.7, gears: [3.6, 1.95, 1.3, 0.96, 0.78], coastBrake: 480 },
    aero: { drag: 0.44 },
    seat: { x: -0.34 },
    stand: { x: -1.28, z: -0.36 },
    standOther: { x: 1.28, z: -0.1 },
    helm: { x: -0.34 },
    camera: { distance: 0.96, height: 1.02 },
  }),
  // Panjang, rendah, dan tenang: paling stabil di laju tinggi.
  sedan: variant({
    kind: "sedan",
    label: "sedan",
    size: { w: 1.75, h: 1.47, l: 4.38, z: -0.045 },
    mass: 1190,
    centerOfMass: { y: -0.27, z: 0.08 },
    inertia: { x: 1950, y: 2060, z: 560 },
    chassis: { body: { x: 0.8, y: 0.29, z: 2.15, offsetY: -0.03, offsetZ: -0.045 }, cabin: { x: 0.6, y: 0.27, z: 1.1, offsetY: 0.52, offsetZ: -0.25 } },
    wheel: { radius: 0.31, frontZ: 1.41, rearZ: -1.32 },
    tire: { gripFront: 1.08, gripRear: 1.17, cornering: 1.68 },
    steering: { lateralTarget: 21.5, turnRate: 4.4 },
    engine: { peakTorque: 226, finalDrive: 4, gears: [3.5, 2, 1.36, 1, 0.76] },
    aero: { drag: 0.37, downforce: 0.45 },
    stand: { x: -1.32, z: -0.36 },
    camera: { distance: 1.05, height: 0.98 },
  }),
  // Tinggi dan berat: tarikannya kuat, bodinya lebih mengayun.
  suv: variant({
    kind: "suv",
    label: "SUV",
    size: { w: 1.78, h: 1.76, l: 4.3, z: -0.02 },
    mass: 1520,
    centerOfMass: { y: -0.2, z: 0.08 },
    inertia: { x: 2480, y: 2640, z: 790 },
    chassis: { body: { x: 0.82, y: 0.33, z: 2.1, offsetY: 0.02, offsetZ: -0.02 }, cabin: { x: 0.64, y: 0.33, z: 1.3, offsetY: 0.68, offsetZ: -0.35 } },
    wheel: { radius: 0.35, width: 0.225, trackFront: 0.745, trackRear: 0.745, frontZ: 1.38, rearZ: -1.38 },
    suspension: { stiffness: 30, compression: 3.2, relaxation: 4, maxForce: 18_000, rollInfluence: 0.4 },
    tire: { gripFront: 1.03, gripRear: 1.12 },
    steering: { lateralTarget: 18.5, turnRate: 4.2 },
    engine: { peakTorque: 300, finalDrive: 4.4 },
    aero: { drag: 0.68 },
    drive: "rear",
    seat: { x: -0.37, y: 0.65, z: -0.08 },
    stand: { x: -1.36, z: -0.4 },
    standOther: { x: 1.36, z: -0.1 },
    helm: { x: -0.37, y: 1.04 },
    camera: { distance: 1.08, height: 1.12 },
  }),
  mpv: variant({
    kind: "mpv",
    label: "MPV",
    size: { w: 1.74, h: 1.66, l: 4.28, z: 0 },
    mass: 1330,
    centerOfMass: { y: -0.2, z: 0.08 },
    inertia: { x: 2000, y: 2150, z: 680 },
    chassis: { body: { x: 0.8, y: 0.3, z: 2.1, offsetY: -0.02, offsetZ: 0 }, cabin: { x: 0.64, y: 0.33, z: 1.35, offsetY: 0.6, offsetZ: -0.4 } },
    wheel: { frontZ: 1.42, rearZ: -1.38 },
    steering: { lateralTarget: 19.5 },
    engine: { peakTorque: 215, finalDrive: 4.3 },
    aero: { drag: 0.5 },
    camera: { distance: 1.05, height: 1.05 },
  }),
  angkot: variant({
    kind: "angkot",
    label: "angkot",
    size: { w: 1.6, h: 1.9, l: 3.76, z: 0 },
    mass: 1090,
    centerOfMass: { y: -0.16, z: 0.12 },
    inertia: { x: 1500, y: 1580, z: 600 },
    chassis: { body: { x: 0.74, y: 0.3, z: 1.82, offsetY: 0.02, offsetZ: 0 }, cabin: { x: 0.66, y: 0.42, z: 1.45, offsetY: 0.7, offsetZ: -0.2 } },
    wheel: { radius: 0.275, trackFront: 0.66, trackRear: 0.66, frontZ: 1.22, rearZ: -1.05 },
    tire: { gripFront: 0.98, gripRear: 1.06 },
    steering: { lateralTarget: 18 },
    engine: { peakTorque: 138, finalDrive: 4.6, gears: [3.7, 2.1, 1.38, 1.0, 0.85] },
    aero: { drag: 0.62 },
    drive: "rear",
    seat: { x: -0.34, y: 0.57, z: 0.46 },
    stand: { x: -1.25, z: 0.42 },
    standOther: { x: 1.25, z: 0.42 },
    helm: { x: -0.34, y: 0.95, z: 1.1, radius: 0.184, lean: 1.1 },
    camera: { distance: 1.05, height: 1.15 },
  }),
  pickup: variant({
    kind: "pickup",
    label: "pikap",
    size: { w: 1.7, h: 1.95, l: 4.24, z: -0.03 },
    mass: 1210,
    centerOfMass: { y: -0.18, z: 0.25 },
    inertia: { x: 1850, y: 1950, z: 640 },
    chassis: { body: { x: 0.8, y: 0.32, z: 2.08, offsetY: 0.02, offsetZ: -0.03 }, cabin: { x: 0.68, y: 0.42, z: 0.75, offsetY: 0.74, offsetZ: 1.05 } },
    wheel: { radius: 0.315, trackFront: 0.71, trackRear: 0.71, frontZ: 1.38, rearZ: -1.3 },
    tire: { gripFront: 1, gripRear: 1.07 },
    steering: { lateralTarget: 18.5 },
    engine: { peakTorque: 190, finalDrive: 4.5 },
    aero: { drag: 0.6 },
    drive: "rear",
    seat: { x: -0.36, y: 0.65, z: 0.74 },
    stand: { x: -1.32, z: 0.72 },
    standOther: { x: 1.32, z: 0.72 },
    helm: { x: -0.36, y: 1.02, z: 1.3, radius: 0.184, lean: 1 },
    camera: { distance: 1.1, height: 1.15 },
  }),
  // Mesin diesel yang bertenaga dari bawah, boks tinggi, dan rem yang butuh jarak.
  boxtruck: variant({
    kind: "boxtruck",
    label: "truk boks",
    size: { w: 1.96, h: 2.95, l: 5.98, z: -0.07 },
    mass: 3400,
    centerOfMass: { y: -0.12, z: 0.15 },
    inertia: { x: 11_800, y: 12_300, z: 2900 },
    chassis: { body: { x: 0.92, y: 0.34, z: 2.92, offsetY: 0.08, offsetZ: -0.07 }, cabin: { x: 0.92, y: 0.85, z: 2.55, offsetY: 1.3, offsetZ: -0.3 } },
    wheel: { radius: 0.38, width: 0.24, trackFront: 0.79, trackRear: 0.79, frontZ: 2.05, rearZ: -1.35 },
    suspension: { restLength: 0.34, maxForce: 46_000, rollInfluence: 0.2 },
    tire: { gripFront: 0.95, gripRear: 1.04 },
    steering: { maxAngle: 0.72, lateralTarget: 14.5, turnRate: 3.4, returnRate: 4, scrub: 3.2 },
    engine: { idleRpm: 650, redlineRpm: 2500, peakTorque: 470, torqueCurve: DIESEL, gears: [4.7, 2.7, 1.7, 1.16, 0.84], reverseGear: 4.4, finalDrive: 4.4, shiftTime: 0.26, coastBrake: 1900, maxReverseSpeed: 5.5 },
    brakes: { maxDeceleration: 0.86 },
    aero: { drag: 1.75, downforce: 0 },
    drive: "rear",
    seat: { x: -0.42, y: 1.13, z: 1.66 },
    stand: { x: -1.46, z: 1.72 },
    standOther: { x: 1.46, z: 1.72 },
    helm: { x: -0.42, y: 1.5, z: 2.3, radius: 0.2, lean: 1.15 },
    camera: { distance: 1.42, height: 1.5 },
  }),
  bus: variant({
    kind: "bus",
    label: "bus kota",
    size: { w: 2.46, h: 3.1, l: 9.6, z: -0.1 },
    mass: 8400,
    centerOfMass: { y: -0.1, z: -0.1 },
    inertia: { x: 66_000, y: 68_000, z: 11_000 },
    chassis: { body: { x: 1.14, y: 0.6, z: 4.72, offsetY: 0.1, offsetZ: -0.1 }, cabin: { x: 1.08, y: 0.72, z: 4.5, offsetY: 1.38, offsetZ: -0.15 } },
    wheel: { radius: 0.48, width: 0.3, trackFront: 1.02, trackRear: 1.02, frontZ: 2.72, rearZ: -2.55 },
    suspension: { restLength: 0.4, maxForce: 110_000 },
    tire: { gripFront: 0.86, gripRear: 0.95 },
    steering: { maxAngle: 0.82, lateralTarget: 9, turnRate: 2.4, returnRate: 2.8, scrub: 2.4 },
    engine: { idleRpm: 600, redlineRpm: 2500, peakTorque: 940, torqueCurve: DIESEL, gears: [4.9, 2.85, 1.75, 1.2, 0.9], reverseGear: 4.6, finalDrive: 4.8, shiftTime: 0.35, coastBrake: 4200, maxReverseSpeed: 4 },
    brakes: { maxDeceleration: 0.72 },
    aero: { drag: 3.4, downforce: 0 },
    drive: "rear",
    seat: { x: -0.62, y: 1.1, z: 3.36 },
    stand: { x: -1.75, z: 3.5 },
    standOther: { x: 1.75, z: 3.5 },
    helm: { x: -0.62, y: 1.42, z: 4.02, radius: 0.224, lean: 1.5 },
    camera: { distance: 2.05, height: 2.1 },
  }),
  motor: MOTOR,
  bebek: BEBEK,
};

/** Tinggi pusat sasis di atas permukaan datar saat diam. */
export function rideHeight(spec: VehicleSpec): number {
  const sag = 9.81 / ((spec.bike ? 2 : 4) * spec.suspension.stiffness);
  return spec.wheel.radius + spec.suspension.restLength - sag - spec.wheel.mountY;
}
