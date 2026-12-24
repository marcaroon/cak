/**
 * Seluruh parameter rasa berkendara. Satuan SI kecuali disebut lain.
 *
 * Naikkan `VEHICLE_CONFIG_ID` setiap kali angka yang memengaruhi waktu tempuh
 * berubah, supaya rekor dan ghost lama tidak dibandingkan dengan mobil baru.
 */
export const VEHICLE_CONFIG_ID = "hatch-3";

export const FIXED_DT = 1 / 60;

export type VehicleKind = "hatchback" | "mpv" | "angkot" | "pickup" | "bus" | "motor";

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

/** Turunan dari mobil utama; hanya angka yang berbeda yang ditulis. */
function variant(change: Change): VehicleSpec {
  const out = { ...VEHICLE } as Record<string, unknown>;
  for (const [key, value] of Object.entries(change)) {
    const base = out[key];
    out[key] = value && typeof value === "object" && !Array.isArray(value) ? { ...(base as object), ...value } : value;
  }
  return out as unknown as VehicleSpec;
}

const DIESEL = [[0, 0.7], [700, 0.8], [1200, 0.98], [1600, 1], [2000, 0.94], [2400, 0.75], [2700, 0]] as const;
const CVT = [[0, 0.75], [2500, 0.9], [5000, 1], [7500, 0.92], [8800, 0.6], [9300, 0]] as const;

export const SPECS: Record<VehicleKind, VehicleSpec> = {
  hatchback: VEHICLE,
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
  motor: variant({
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
    camera: { distance: 0.82, height: 0.92 },
  }),
};

/** Tinggi pusat sasis di atas permukaan datar saat diam. */
export function rideHeight(spec: VehicleSpec): number {
  const sag = 9.81 / ((spec.bike ? 2 : 4) * spec.suspension.stiffness);
  return spec.wheel.radius + spec.suspension.restLength - sag - spec.wheel.mountY;
}
