/**
 * Foto banyak tempat sekaligus dari game, untuk membandingkan sebelum dan sesudah.
 * Server dinyalakan sendiri lalu dimatikan lagi, jadi aman dijalankan lewat antrean:
 *
 *   node tools/giliran.mjs node tools/capture-places.mjs tempat.json folder-hasil [--port 3117] [--only nama,nama] [--dev]
 *
 * Isi tempat.json: [{ "name", "from": [x, y, z], "to": [x, y, z], "time"?, "weather"?, "wait"?, "car"?: [x, z, dx, dz], "run"? }]
 * Tanpa --dev dipakai production build yang sudah ada (`npm run build`).
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const [list, folder] = args;
const port = option("port", process.env.E2E_PORT ?? "3117");
const only = option("only", "").split(",").filter(Boolean);
const quality = option("quality", "high");
const [width, height] = option("size", "1600x900").split("x").map(Number);
const places = JSON.parse(readFileSync(list, "utf8")).filter((p) => !only.length || only.some((o) => p.name.includes(o)));
mkdirSync(folder, { recursive: true });

const server = spawn("npx", ["next", args.includes("--dev") ? "dev" : "start", "-p", port], { shell: true, stdio: "ignore" });
const stop = () => {
  // Di Windows, mematikan shell saja meninggalkan servernya.
  if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(server.pid), "/t", "/f"], { stdio: "ignore" });
  else server.kill("SIGTERM");
};
process.on("exit", stop);
const base = `http://localhost:${port}`;
for (let i = 0; ; i++) {
  if (await fetch(base).then((r) => r.ok, () => false)) break;
  if (i > 90) throw new Error("Server tidak menyala");
  await new Promise((r) => setTimeout(r, 1000));
}

const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width, height } });
const problems = new Set();
page.on("pageerror", (e) => problems.add(String(e)));
page.on("console", (m) => m.type() === "error" && problems.add(m.text()));
await page.addInitScript((q) => localStorage.setItem("surabaya-drive:settings", JSON.stringify({ state: { quality: q, muted: true, time: "noon", weather: "clear" }, version: 1 })), quality);
await page.goto(`${base}/play?uji`);
await page.waitForSelector('[data-phase="driving"]', { timeout: 120_000 });
await page.waitForFunction(() => window.__surabaya.session.available.size >= 5 && window.__surabaya.session.people.list.length >= 3, null, { timeout: 90_000 }).catch(() => console.warn("Warga belum lengkap"));
await page.addStyleTag({ content: '[data-testid="hud"], main > a, nextjs-portal { display: none !important }' });
for (const p of places) {
  await page.evaluate(async ({ from, to, car, time, weather, run }) => {
    const { session, photo, streamer, useSettings } = window.__surabaya;
    useSettings.getState().set({ time: time ?? "noon", weather: weather ?? "clear" });
    const [x, z, dx, dz] = car ?? [from[0], from[2], 0, 1];
    session.teleport({ x, z, dx, dz });
    photo.from = from;
    photo.to = to;
    const limit = performance.now() + 20_000;
    let calm = 0;
    while (calm < 20 && performance.now() < limit) {
      await new Promise((r) => requestAnimationFrame(r));
      calm = streamer.stats.pending ? 0 : calm + 1;
    }
    if (run) await new Function("s", run)(window.__surabaya);
  }, p);
  await page.waitForTimeout(p.wait ?? 2500);
  await page.screenshot({ path: join(folder, `${p.name}.jpg`), type: "jpeg", quality: 88 });
  console.log(p.name);
}
if (problems.size) console.log("Masalah di konsol:", [...problems].slice(0, 10));
// Tutup lewat protokol Chrome; `taskkill` bisa sangat lama di sebagian mesin Windows.
await (await browser.newBrowserCDPSession()).send("Browser.close").catch(() => {});
stop();
process.reallyExit(0);
