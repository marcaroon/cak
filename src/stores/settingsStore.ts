import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { isPhone } from "@/lib/device";

export type Quality = "low" | "medium" | "high";
export type CameraDistance = 0 | 1 | 2;
/** "live" mengikuti jam dan cuaca Surabaya saat ini. */
export type TimeChoice = "live" | "morning" | "noon" | "evening" | "night";
export type WeatherChoice = "live" | "clear" | "cloudy" | "rain" | "storm";

export interface Settings {
  quality: Quality;
  volume: number;
  muted: boolean;
  /** Panduan rute saat Kejar Waktu. */
  gps: boolean;
  ghost: boolean;
  camera: CameraDistance;
  /** Kamera ikut terguncang saat kendaraan menabrak. */
  shake: boolean;
  showFps: boolean;
  cleanScreen: boolean;
  time: TimeChoice;
  weather: WeatherChoice;
}

interface SettingsStore extends Settings {
  set(patch: Partial<Settings>): void;
}

export const DEFAULT_SETTINGS: Settings = { quality: "medium", volume: 0.7, muted: false, gps: true, ghost: true, camera: 1, shake: true, showFps: false, cleanScreen: false, time: "live", weather: "live" };

/** Orang yang meminta gerak dikurangi di perangkatnya tidak diberi guncangan sejak awal. */
const calm = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export const useSettings = create<SettingsStore>()(
  persist((set) => ({ ...DEFAULT_SETTINGS, set: (patch) => set(patch) }), {
    name: "surabaya-drive:settings",
    version: 1,
    storage: createJSONStorage(() => localStorage),
    partialize: ({ quality, volume, muted, gps, ghost, camera, shake, showFps, cleanScreen, time, weather }) => ({ quality, volume, muted, gps, ghost, camera, shake, showFps, cleanScreen, time, weather }),
    // Kunjungan pertama dari ponsel mulai di kualitas rendah; pilihan pemain sendiri selalu menang.
    merge: (saved, current) => ({ ...current, shake: !calm(), ...((saved as Partial<Settings> | undefined) ?? (isPhone() ? { quality: "low" } : {})) }),
    // Server tidak punya localStorage; pemuatan dilakukan setelah hidrasi.
    skipHydration: true,
  }),
);
