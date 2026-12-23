import { expect, type Page } from "@playwright/test";
import type { GameSession } from "../../src/game/core/GameSession";
import type { ChunkStreamer } from "../../src/game/world/ChunkStreamer";
import type { WeatherReport } from "../../src/lib/weather";
import type { useSettings } from "../../src/stores/settingsStore";

declare global {
  interface Window {
    __surabaya: { session: GameSession; streamer: ChunkStreamer; useSettings: typeof useSettings; autopilot: (topSpeed?: number) => void };
  }
}

/** Kumpulkan error halaman dan berkas yang gagal dimuat. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(`${m.text()} ${m.location().url}`));
  page.on("response", (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
  return errors;
}

export const CLEAR: WeatherReport = { source: "BMKG", at: "2026-01-01T05:00:00Z", label: "Cerah berawan", clouds: 0.45, rain: 0, storm: false, haze: 0, temperature: 31, humidity: 70, wind: { speed: 2, from: 120 } };

/**
 * Kualitas Rendah meringankan GPU yang dipakai beberapa browser sekaligus; tes
 * halaman awal tetap memakai pengaturan bawaan. Pilihan yang sudah ada tidak ditimpa.
 */
export const light = (page: Page) =>
  page.addInitScript(() => {
    const key = "surabaya-drive:settings";
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ state: { quality: "low" }, version: 1 }));
  });

/** Tes tidak boleh bergantung pada cuaca sungguhan atau jam saat tes dijalankan. */
export async function steady(page: Page, report: WeatherReport | null = CLEAR): Promise<void> {
  await page.route("**/api/cuaca", (route) => (report ? route.fulfill({ json: report }) : route.fulfill({ status: 200, body: "rusak" })));
}

export const phase = (page: Page, value: string) => expect(page.getByTestId("play")).toHaveAttribute("data-phase", value, { timeout: 45_000 });

export async function openPlay(page: Page, query = "?uji"): Promise<void> {
  await steady(page);
  await light(page);
  await page.goto(`/play${query}`);
  await phase(page, query.includes("waktu") ? "countdown" : "driving");
}

export const speed = (page: Page) => page.evaluate(() => window.__surabaya.session.car.speed);

/** Percepat simulasi dengan menambah langkah tetap yang sama per frame gambar. */
export async function finishTrial(page: Page, topSpeed: number): Promise<void> {
  await page.evaluate(async (top) => {
    const { session, autopilot } = window.__surabaya;
    autopilot(top);
    const play = document.querySelector('[data-testid="play"]') as HTMLElement;
    const inner = session as unknown as { step(): void };
    const limit = performance.now() + 60_000;
    while (play.dataset.phase !== "finished" && performance.now() < limit) {
      for (let i = 0; i < 24; i++) inner.step();
      await new Promise((r) => requestAnimationFrame(r));
    }
    session.autopilot = null;
  }, topSpeed);
  await phase(page, "finished");
}
