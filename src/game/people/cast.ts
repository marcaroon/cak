import type { Sex } from "./motion";
import type { Purpose } from "./routine";

export interface CastMember {
  id: string;
  sex: Sex;
  /** Berseragam satpam sejak dari modelnya, jadi tidak muncul sebagai pejalan kaki. */
  guard?: boolean;
  /** Sudah bertopi sejak dari modelnya. */
  capped?: boolean;
  /** Bergamis atau berabaya; tidak dipilih untuk urusan yang berseragam. */
  robed?: boolean;
  /** Pantas dipilih lebih dulu untuk urusan ini. */
  suits?: readonly Purpose[];
}

/** Warga yang berjalan di trotoar; dimuat berurutan setelah permainan dimulai. */
export const CAST: readonly CastMember[] = [
  { id: "m1", sex: "m", suits: ["sweep", "school", "pupil", "jog", "hangout"] },
  { id: "f1", sex: "f", suits: ["school", "pupil", "hangout", "mosque", "work", "home", "lunch"] },
  { id: "m2", sex: "m", suits: ["sweep", "school", "pupil", "hangout", "work", "home", "lunch", "mosque"] },
  { id: "f2", sex: "f", suits: ["hangout", "sightsee"] },
  { id: "m3", sex: "m", capped: true, suits: ["hangout", "sightsee"] },
  { id: "f3", sex: "f", suits: ["sweep", "market", "shopped", "school", "pupil"] },
  { id: "m4", sex: "m", capped: true, robed: true, suits: ["mosque"] },
  { id: "f4", sex: "f", robed: true, suits: ["mosque", "market", "shopped"] },
  { id: "m5", sex: "m", suits: ["sweep", "work", "home", "lunch", "mosque", "school", "pupil"] },
  { id: "f5", sex: "f", suits: ["work", "home", "lunch"] },
  { id: "m6", sex: "m", suits: ["sweep", "jog", "hangout", "mosque"] },
  { id: "f6", sex: "f", suits: ["work", "home", "lunch", "market", "school", "pupil"] },
  { id: "m7", sex: "m", guard: true, capped: true },
];

/**
 * Tujuh warga pertama: wajahnya sudah dicocokkan dengan helm, jadi dipakai juga
 * oleh pengendara, dan bisa dipilih pemain di Garasi (`appearance.ts`).
 */
export const CITIZENS: readonly { id: string; sex: Sex }[] = CAST.slice(0, 7).map(({ id, sex }) => ({ id, sex }));

/** Wajah pengendara atau sopir; tetap sama setiap kali orangnya terlihat. `sex` 1 laki-laki, 2 perempuan. */
export function riderLook(seed: number, sex: 1 | 2): number {
  const fitting = CITIZENS.map((_, i) => i).filter((i) => (CITIZENS[i].sex === "m") === (sex === 1));
  return fitting[Math.floor(((seed * 613.7) % 1) * fitting.length)];
}

const all = (looks: number, fits: (c: CastMember) => boolean) => Array.from({ length: Math.min(looks, CAST.length) }, (_, i) => i).filter((i) => fits(CAST[i]));

/** Model yang boleh dipakai pejalan kaki dengan urusan ini, dari `looks` model yang sudah dimuat. */
export function walkers(looks: number, purpose: Purpose | null): number[] {
  const uniform = purpose === "sweep" || purpose === "jog" || purpose === "work" || purpose === "home" || purpose === "lunch";
  const anyone = all(looks, (c) => !c.guard && !(uniform && c.robed));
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
  return all(looks, (c) => !c.guard && !c.robed && (trade === "seller" || c.sex === "m"));
}
