import type RAPIER from "@dimforge/rapier3d-compat";
import { BLOCK_RAY_GROUPS, FEET_RAY_GROUPS, PERSON_GROUPS } from "../core/collisionGroups";

interface Spot {
  x: number;
  y: number;
  z: number;
}

/** Satu lintasan melangkahi pagar. Titiknya setinggi telapak kaki. */
export interface Vault {
  from: Spot;
  to: Spot;
  yaw: number;
  /** Tinggi puncak pagar di dunia, dan titik tangan bertumpu di atasnya. */
  top: number;
  hand: Spot;
  /** Bagian lintasan saat badan berada tepat di atas pagar, 0 sampai 1. */
  middle: number;
  /** Panjang lintasan mendatar dan setengah tebal pagar, meter. */
  length: number;
  half: number;
  time: number;
  seconds: number;
  /** Laju saat mulai dan sesudah mendarat, m/detik. */
  speed: number;
}

/** Tinggi penghalang yang bisa dilewati. Di bawahnya cukup dilangkahi biasa. */
export const VAULT = { low: 0.34, high: 1.56, thick: 1.05, reach: 0.4 } as const;
const RADIUS = 0.27;
/** Tinggi panggul saat berdiri, dan jaraknya dari puncak pagar saat lewat. */
const HIP = 0.92;
const CLEAR = 0.22;
/** Badan mulai naik dan selesai turun sejauh ini dari pagar, meter. */
const HOP = 0.85;
const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/**
 * Cari penghalang rendah di depan `at`. Mengembalikan null bila terlalu tinggi,
 * terlalu tebal, tidak ada tempat mendarat, atau di baliknya air.
 */
export function findVault(rapier: typeof RAPIER, world: RAPIER.World, at: Spot & { yaw: number }, speed: number, self: RAPIER.Collider): Vault | null {
  const [dx, dz] = [Math.sin(at.yaw), Math.cos(at.yaw)];
  const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: dx, y: 0, z: dz });
  const cast = (from: number, y: number, length: number, sign: 1 | -1 = 1, aside = 0): number | null => {
    ray.origin = { x: at.x + dx * from + dz * aside, y: at.y + y, z: at.z + dz * from - dx * aside };
    ray.dir = { x: dx * sign, y: 0, z: dz * sign };
    return world.castRay(ray, length, true, undefined, BLOCK_RAY_GROUPS)?.timeOfImpact ?? null;
  };
  const reach = RADIUS + VAULT.reach + speed * 0.17;
  const near = cast(0, VAULT.low, reach);
  if (near === null) return null;
  // Puncaknya: tinggi pertama yang sinarnya lewat tanpa halangan.
  let top = 0;
  for (let y = VAULT.low; y <= VAULT.high + 0.061; y += 0.06) {
    if (cast(0, y, near + 0.35) !== null) continue;
    top = y - 0.03;
    break;
  }
  if (!top) return null;
  // Sisi jauhnya dicari dari arah sebaliknya.
  const beyond = near + VAULT.thick + 0.2;
  const back = cast(beyond, VAULT.low, beyond - near + 0.05, -1);
  if (back === null || back < 0.15) return null;
  const far = beyond - back;
  if (far - near > VAULT.thick) return null;
  const land = far + RADIUS + 0.26 + Math.min(0.5, speed * 0.1);
  // Ruang untuk badan di atas pagar dan di tempat mendarat, di tengah maupun kedua bahu.
  for (const aside of [0, 0.24, -0.24]) {
    if (cast(0, top + 0.5, land + RADIUS, 1, aside) !== null || cast(far + 0.04, 0.6, land - far + RADIUS, 1, aside) !== null) return null;
  }
  const to = { x: at.x + dx * land, y: 0, z: at.z + dz * land };
  const ground = (x: number, z: number) => {
    const down = new rapier.Ray({ x, y: at.y + top + 0.3, z }, { x: 0, y: -1, z: 0 });
    const hit = world.castRay(down, 4, true, undefined, FEET_RAY_GROUPS);
    return hit ? at.y + top + 0.3 - hit.timeOfImpact : null;
  };
  const floor = ground(to.x, to.z);
  if (floor === null || Math.abs(floor - at.y) > 0.6) return null;
  to.y = floor;
  const space = new rapier.Capsule(0.45, RADIUS - 0.03);
  if (world.intersectionWithShape({ x: to.x, y: floor + 0.95, z: to.z }, { x: 0, y: 0, z: 0, w: 1 }, space, undefined, PERSON_GROUPS, self)) return null;
  const middle = (near + far) / 2;
  const [mx, mz] = [at.x + dx * middle, at.z + dz * middle];
  return {
    from: { x: at.x, y: at.y, z: at.z }, to, yaw: at.yaw, top: at.y + top, half: Math.max(0.13, (far - near) / 2), middle: middle / land, length: land,
    // Tangan kanan bertumpu di puncaknya.
    hand: { x: mx - dz * 0.22, y: at.y + top, z: mz + dx * 0.22 },
    // Yang tinggi dipanjat lebih lama; yang rendah dilangkahi sambil lalu.
    time: 0, seconds: Math.max(0.55, 0.46 + top * 0.32 + land * 0.1 - speed * 0.035), speed: Math.max(speed, 1.2),
  };
}

/** Bagian lintasan mendatar yang sudah dilalui: lajunya menyambung dengan sebelum dan sesudahnya. */
export function progress(v: Vault, u: number): number {
  const t = clamp01(u);
  const slope = Math.min(2.4, (v.speed * v.seconds) / v.length);
  return (t * t * t - 2 * t * t + t) * slope + (3 - 2 * t) * t * t + (t * t * t - t * t) * slope;
}

/** Seberapa tinggi di atas tanah pada bagian lintasan ini: 0 di kedua ujung, 1 tepat di atas pagar. */
function hop(v: Vault, along: number, reach: number): number {
  const off = Math.max(0, Math.abs(along - v.middle) * v.length - v.half);
  const room = (along < v.middle ? v.middle : 1 - v.middle) * v.length - v.half;
  return smooth(1 - clamp01(off / Math.max(0.1, Math.min(reach, room))));
}

/** Letak telapak (akar badan) pada bagian `u` dari waktunya. */
export function vaultAt(v: Vault, u: number): Spot {
  const along = progress(v, u);
  const base = v.from.y + (v.to.y - v.from.y) * along;
  const need = Math.max(0.1, v.top - base - (HIP - CLEAR));
  return { x: v.from.x + (v.to.x - v.from.x) * along, y: base + need * hop(v, along, HOP), z: v.from.z + (v.to.z - v.from.z) * along };
}

/** Letak bola kaki pada bagian `u`: kaki `lead` lebih dulu, yang lain menyusul. `aside` meter ke kiri. */
export function vaultFoot(v: Vault, u: number, lead: boolean, aside: number): Spot {
  const [a, b] = lead ? [0, 0.78] : [0.26, 1];
  const t = smooth(clamp01((progress(v, u) - a) / (b - a)));
  const [dx, dz] = [Math.sin(v.yaw), Math.cos(v.yaw)];
  const base = v.from.y + (v.to.y - v.from.y) * t;
  const over = hop(v, t, 0.6);
  // Kedua kaki mengayun lewat kiri, sisi yang tidak dipakai bertumpu.
  const out = aside + over * 0.16;
  return { x: v.from.x + (v.to.x - v.from.x) * t + dz * out, y: base + Math.max(0.05, v.top + 0.12 - base) * over, z: v.from.z + (v.to.z - v.from.z) * t - dx * out };
}
