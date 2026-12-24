import type { Sex } from "./motion";
import type { Purpose } from "./routine";

export interface CastMember {
  id: string;
  sex: Sex;
  /** Berseragam satpam sejak dari modelnya, jadi tidak muncul sebagai pejalan kaki. */
  guard?: boolean;
  /** Pantas dipilih lebih dulu untuk urusan ini. */
  suits?: readonly Purpose[];
}

/** Warga yang berjalan di trotoar; dimuat berurutan setelah permainan dimulai. */
export const CITIZENS: readonly CastMember[] = [
  { id: "m1", sex: "m", suits: ["school", "pupil", "jog", "hangout"] },
  { id: "f1", sex: "f", suits: ["school", "pupil", "hangout"] },
  { id: "m2", sex: "m", suits: ["school", "pupil", "hangout"] },
  { id: "f2", sex: "f", suits: ["hangout", "sightsee"] },
  { id: "m3", sex: "m", suits: ["mosque", "work", "home"] },
  { id: "f3", sex: "f", suits: ["market", "shopped"] },
  { id: "m4", sex: "m", suits: ["mosque", "work", "home"] },
  { id: "f4", sex: "f", suits: ["mosque", "market", "shopped"] },
  { id: "m5", sex: "m", suits: ["work", "home", "lunch", "mosque", "school", "pupil"] },
  { id: "f5", sex: "f", suits: ["work", "home", "lunch"] },
  { id: "m6", sex: "m", suits: ["jog", "hangout"] },
  { id: "f6", sex: "f", suits: ["work", "home", "lunch", "market", "school", "pupil"] },
  { id: "m7", sex: "m", guard: true },
];

/** Pengendara dan sopir hanya memakai wajah pertama, yang sudah dicocokkan dengan helmnya. */
const RIDERS = 7;

/** Wajah pengendara atau sopir; tetap sama setiap kali orangnya terlihat. `sex` 1 laki-laki, 2 perempuan. */
export function riderLook(seed: number, sex: 1 | 2): number {
  const fitting = CITIZENS.slice(0, RIDERS).map((_, i) => i).filter((i) => (CITIZENS[i].sex === "m") === (sex === 1));
  return fitting[Math.floor(((seed * 613.7) % 1) * fitting.length)];
}

const all = (looks: number, fits: (c: CastMember) => boolean) => Array.from({ length: Math.min(looks, CITIZENS.length) }, (_, i) => i).filter((i) => fits(CITIZENS[i]));

/** Model yang boleh dipakai pejalan kaki dengan urusan ini, dari `looks` model yang sudah dimuat. */
export function walkers(looks: number, purpose: Purpose | null): number[] {
  const anyone = all(looks, (c) => !c.guard);
  const suited = purpose ? all(looks, (c) => !c.guard && !!c.suits?.includes(purpose)) : [];
  // Dua wajah saja terlalu mudah dikenali sebagai orang kembar.
  return suited.length >= 3 ? suited : purpose === "mosque" ? all(looks, (c) => !c.guard && (c.sex === "m" || c.id === "f4")) : anyone;
}

export type Trade = "guard" | "parking" | "ojek" | "seller";

/** Model untuk orang yang bekerja. Satpam memakai modelnya sendiri begitu selesai dimuat. */
export function staff(looks: number, trade: Trade): number[] {
  if (trade === "guard") {
    const uniformed = all(looks, (c) => !!c.guard);
    if (uniformed.length) return uniformed;
  }
  return all(looks, (c) => !c.guard && (trade === "seller" || c.sex === "m"));
}
