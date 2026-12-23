import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error("E2E_PORT harus berupa nomor port dari 1 sampai 65535.");
}

/**
 * Tes browser berjalan di atas production build (`npm run build` dahulu).
 * Chrome terpasang dipakai supaya WebGL berjalan di GPU. Tanpa GPU, set
 * PW_CHANNEL= (kosong) untuk memakai Chromium bawaan Playwright.
 */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 3,
  reporter: [["list"]],
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://localhost:${PORT}`,
    channel: process.env.PW_CHANNEL ?? "chrome",
    viewport: { width: 1280, height: 720 },
    launchOptions: { args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] },
    trace: "retain-on-failure",
  },
  webServer: { command: `npx next start -p ${PORT}`, url: `http://localhost:${PORT}`, reuseExistingServer: true, timeout: 30_000 },
});
