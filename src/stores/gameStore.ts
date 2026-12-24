import type { Greeting } from "@/game/people/dialog";
import type { PhoneScreen } from "@/game/people/acts/Phone";
import type { VehicleKind } from "@/game/vehicle/config";
import { create } from "zustand";

export type GameMode = "free" | "trial";
export type Phase = "loading" | "countdown" | "driving" | "paused" | "finished" | "error";

/** Tombol yang berguna saat ini, misalnya F untuk naik mobil. */
export interface Prompt {
  key: "E" | "F" | "Q" | "P" | "Spasi";
  text: string;
}

export interface Speech {
  id: number;
  title?: string;
  text: string;
  meaning?: string;
  replies?: Greeting["replies"];
}

export interface Hud {
  kmh: number;
  gear: string;
  street: string;
  /** Jam Surabaya dan cuaca yang sedang berlaku. */
  clock: string;
  sky: string;
}

export interface TrialHud {
  time: number;
  checkpoint: number;
  total: number;
  /** Selisih checkpoint terakhir terhadap rekor; null bila belum ada pembanding. */
  delta: number | null;
  toNext: number;
}

/** Pesanan yang sedang dikerjakan. */
export interface JobHud {
  /** Satu kalimat pendek, misalnya "Antar ke Hotel 88". */
  task: string;
  /** Jarak dalam meter; null bila tidak ada yang dituju. */
  toNext: number | null;
  /** Sisa waktu antar dalam detik; null sebelum muatan diambil. */
  left: number | null;
}

export interface TrialResult {
  time: number;
  previousBest: number | null;
  isRecord: boolean;
}

export interface Notice {
  id: number;
  text: string;
  tone: "info" | "good" | "warn";
}

export interface LoadingState {
  done: number;
  total: number;
  label: string;
}

interface GameState {
  mode: GameMode;
  phase: Phase;
  loading: LoadingState;
  error: string | null;
  countdown: number;
  hud: Hud;
  trial: TrialHud | null;
  job: JobHud | null;
  /** Kabar singkat pesanan, tampil di tempat yang sama dengan `job`. */
  jobNote: Notice | null;
  result: TrialResult | null;
  /** Peringatan yang bertahan selama keadaannya berlaku. */
  alert: string | null;
  notice: Notice | null;
  mapOpen: boolean;
  onFoot: boolean;
  garageModels: Partial<Record<VehicleKind, "ready" | "failed">>;
  prompts: Prompt[];
  /** Layar ponsel pemain yang sedang terbuka. */
  phone: PhoneScreen;
  /** Pemain memegang bola basket. */
  ball: boolean;
  /** Menu jeda dibuka langsung di album foto. */
  album: boolean;
  /** Ucapan warga atau keterangan gedung di bagian bawah layar. */
  speech: Speech | null;
  fps: { median: number; p95: number } | null;
  /** Sumber data cuaca langsung; null bila belum atau tidak tersedia. */
  weatherSource: "BMKG" | "Open-Meteo" | null;
}

export const INITIAL_GAME: GameState = {
  mode: "free",
  phase: "loading",
  loading: { done: 0, total: 1, label: "Menyiapkan mesin 3D" },
  error: null,
  countdown: 0,
  hud: { kmh: 0, gear: "1", street: "", clock: "", sky: "" },
  trial: null,
  job: null,
  jobNote: null,
  result: null,
  alert: null,
  notice: null,
  mapOpen: false,
  onFoot: false,
  garageModels: {},
  prompts: [],
  phone: "off",
  ball: false,
  album: false,
  speech: null,
  fps: null,
  weatherSource: null,
};

export const useGame = create<GameState>()(() => INITIAL_GAME);

let noticeId = 0;
export function notify(text: string, tone: Notice["tone"] = "info"): void {
  useGame.setState({ notice: { id: ++noticeId, text, tone } });
}

export function notifyJob(text: string, tone: Notice["tone"] = "info"): void {
  useGame.setState({ jobNote: { id: ++noticeId, text, tone } });
}
