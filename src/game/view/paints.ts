import type { VehicleKind } from "../vehicle/config";

/** Mobil pemain: hijau, warna yang lekat dengan Surabaya. */
export const OWN_PAINT = "#0f6b43";

/** Putih, hitam, dan perak paling umum di jalan Indonesia. */
const CARS = ["#e8e8e4", "#e8e8e4", "#17191c", "#17191c", "#a9adb1", "#a9adb1", "#5b6066", "#7c1b22", "#1f3d63", "#6b5a45", "#b9b29f"];
const PAINTS: Record<VehicleKind, string[]> = {
  hatchback: [...CARS, "#c2461f", "#d8b22a"],
  mpv: CARS,
  angkot: ["#1f7a4d", "#d9b11f", "#2a62a8", "#9c3a2a", "#e0dcd0"],
  pickup: ["#e9e7e0", "#17191c", "#4b5158", "#2f5d8a"],
  bus: ["#b81f2b", "#b81f2b", "#1d5c8f", "#2c7a4b"],
  motor: ["#17191c", "#17191c", "#e4e4e0", "#8d1a20", "#1f4f94", "#4c5157", "#6d6a3a", "#9a9da1"],
};
/** Jaket pengendara; hijau cukup sering karena banyak ojek daring. */
const JACKETS = ["#1c8a3f", "#1c8a3f", "#1c8a3f", "#23262b", "#23262b", "#39404a", "#2b3f63", "#6d2027", "#7a6a4c", "#8b8f94", "#d8d4c8", "#b4572a"];
const HELMETS = ["#e6e4dd", "#17191c", "#17191c", "#1c8a3f", "#8d1a20", "#3a4d74", "#9a9da1"];

const pick = (list: string[], seed: number, salt: number) => list[Math.floor((((seed * 997.13 + salt * 0.61803) % 1) + 1) % 1 * list.length)];

export const paintOf = (kind: VehicleKind, seed: number) => pick(PAINTS[kind], seed, 1);
export const jacketOf = (seed: number) => pick(JACKETS, seed, 2);
export const helmetOf = (seed: number) => pick(HELMETS, seed, 3);
