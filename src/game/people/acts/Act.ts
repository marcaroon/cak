import type { MotionName, MotionSet } from "../motion";
import type { Guide } from "../OnFoot";
import type { Citizen } from "../Pedestrians";
import type { PersonRig } from "../PersonRig";

/** Tombol yang berlaku selama kegiatan, dan yang terjadi bila ditekan. */
export interface Offer {
  key: "E" | "F" | "Q" | "P" | "Spasi";
  text: string;
  /** Warga yang dituju, bila ada. */
  citizen?: Citizen;
  run(): void;
}

/** Satu kegiatan yang memegang badan pemain dari awal sampai selesai. */
export interface Act extends Guide {
  /** Badannya sudah lepas dari kegiatan ini. */
  readonly over: boolean;
  /** Klip yang sedang dipandu waktunya; dibaca rangka. */
  readonly script: { name: MotionName; time: number; weight: number } | null;
  /** 0 berdiri, 1 duduk; menurunkan kamera. */
  readonly sunk: number;
  /** Tangan boleh memegang ponsel atau jajanan. */
  readonly free: boolean;
  offers(): Offer[];
  /** Pemain ingin berhenti: menggerakkan kaki, atau menekan tombol selesai. */
  leave(): void;
  /** Dipanggil sesudah klip dan letak badan dipasang, untuk tangan dan kaki. */
  pose(rig: PersonRig, dt: number): void;
}

export const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Jarak maju akar klip pada detik `time`; 0 bila klipnya tidak ada. */
export function trailAt(motions: MotionSet | null, name: MotionName, time: number): number {
  const motion = motions?.[name];
  const trail = motion?.trail;
  if (!motion || !trail) return 0;
  const last = trail.length / 3 - 1;
  const f = Math.min(last, Math.max(0, (time / motion.seconds) * last));
  const i = Math.min(last - 1, Math.floor(f));
  return trail[i * 3] + (trail[i * 3 + 3] - trail[i * 3]) * (f - i);
}
