/**
 * Ukur performa production build di Chrome terpasang.
 *
 *   npm run build
 *   npx next start -p 3100        (terminal lain)
 *   npm run perf -- [--quality low|medium|high] [--seconds 65] [--size 1920x1080] [--headed]
 *                   [--mode free|waktu] [--time noon|evening|night] [--weather clear|rain|storm]
 *
 * Mobil dikemudikan otomatis sepanjang rute Kejar Waktu lewat fisika yang sama
 * dengan pemain. Mode free menyertakan lalu lintas, warga, dan kendaraan parkir;
 * mobil yang tertahan antrean dipindahkan ke depan supaya seluruh rute terukur. Yang dicatat: waktu antar frame dari requestAnimationFrame,
 * draw call, segitiga, jumlah chunk, dan byte yang diunduh dengan cache kosong.
 */
import { cpus, release, totalmem } from "node:os";
import { chromium } from "@playwright/test";

const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const base = option("url", "http://localhost:3100");
const quality = option("quality", "medium");
const seconds = Number(option("seconds", "65"));
const mode = option("mode", "free");
const time = option("time", "noon");
const weather = option("weather", "clear");
const [width, height] = option("size", "1920x1080").split("x").map(Number);
const headless = !args.includes("--headed");

const browser = await chromium.launch({
  channel: "chrome",
  headless,
  args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: { width, height } });
await page.addInitScript((state) => localStorage.setItem("surabaya-drive:settings", JSON.stringify({ state, version: 1 })), { quality, muted: true, time, weather });

// Ukuran di kabel setelah kompresi, termasuk berkas yang diambil Web Worker.
let bytes = 0;
const files = [];
page.on("requestfinished", async (request) => {
  const { responseBodySize, responseHeadersSize } = await request.sizes().catch(() => ({ responseBodySize: 0, responseHeadersSize: 0 }));
  bytes += responseBodySize + responseHeadersSize;
  files.push(new URL(request.url()).pathname);
});

const opened = Date.now();
await page.goto(`${base}/play?${mode === "waktu" ? "mode=waktu&" : ""}uji`);
await page.waitForSelector('[data-phase="countdown"], [data-phase="driving"]', { timeout: 60_000 });
const readyMs = Date.now() - opened;
const initialBytes = bytes;
await page.waitForSelector('[data-phase="driving"]', { timeout: 15_000 });

if (mode !== "waktu") {
  // Ukur keadaan penuh: warga dan semua kendaraan selesai dimuat lebih dulu.
  await page.waitForFunction(() => window.__surabaya.session.available.size >= 5 && window.__surabaya.session.people.list.length >= 3, null, { timeout: 60_000 }).catch(() => console.warn("Warga belum lengkap"));
}
const result = await page.evaluate(async (duration) => {
  const { session, streamer, gl, autopilot } = window.__surabaya;
  autopilot(22);
  const frames = [];
  const hitches = [];
  let calls = 0;
  let triangles = 0;
  let chunks = 0;
  const start = performance.now();
  const gate = session.route.start;
  const free = !session.trial;
  let held = 0;
  let hops = 0;
  let metres = 0;
  let before = { x: session.pose.x, z: session.pose.z };
  let vehicles = 0;
  const { tracker } = session;
  const { checkpoints } = session.route;
  const locate = tracker.locate.bind(tracker);
  let leg = 0;
  if (free) {
    // Tanpa Kejar Waktu tidak ada penghitung checkpoint, jadi bagian rute dilacak di sini.
    session.teleport(gate);
    tracker.locate = (x, z) => {
      const p = locate(x, z, leg);
      if (p.s > checkpoints[leg].s - 2 && p.offset < 20) {
        if (leg < checkpoints.length - 1) leg++;
        else {
          leg = 0;
          session.teleport(gate);
        }
      }
      return p;
    };
  }
  await new Promise((done) => {
    let last = start;
    const tick = (now) => {
      if (now > last) frames.push(now - last);
      if (now - last > 33.4) hitches.push(`${((now - start) / 1000).toFixed(1)} dtk: ${Math.round(now - last)} ms, program ${gl.info.programs.length}`);
      last = now;
      calls = Math.max(calls, gl.info.render.calls);
      triangles = Math.max(triangles, gl.info.render.triangles);
      chunks = Math.max(chunks, streamer.stats.live);
      const { x, z } = session.pose;
      const moved = Math.hypot(x - before.x, z - before.z);
      if (moved < 5) metres += moved;
      before = { x, z };
      if (free) {
        vehicles = Math.max(vehicles, session.traffic.movers.length + session.traffic.parked.length);
        held = Math.abs(session.car.speed) < 1.5 ? held + 1 : 0;
        if (held > 150) {
          // Titik rute 45 m di depan.
          held = 0;
          hops++;
          const { s } = session.tracker.locate(x, z, 0);
          const [[ax, az], [bx, bz]] = session.tracker.slice(s + 45, s + 47);
          const n = Math.hypot(bx - ax, bz - az) || 1;
          session.teleport({ x: ax, z: az, dx: (bx - ax) / n, dz: (bz - az) / n });
        }
      }
      if (now - start < duration * 1000) requestAnimationFrame(tick);
      else done();
    };
    requestAnimationFrame(tick);
  });
  const sorted = [...frames].sort((a, b) => a - b);
  const at = (q) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];
  const context = gl.getContext();
  return {
    gpu: context.getParameter(context.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL),
    canvas: `${gl.domElement.width}x${gl.domElement.height}`,
    frames: frames.length,
    medianMs: at(0.5),
    p95Ms: at(0.95),
    p99Ms: at(0.99),
    worstMs: sorted[sorted.length - 1],
    over33ms: frames.filter((f) => f > 33.4).length,
    hitches,
    metres,
    hops,
    vehicles,
    people: session.people.list.length,
    maxDrawCalls: calls,
    maxTriangles: triangles,
    maxLiveChunks: chunks,
    heapMb: performance.memory ? performance.memory.usedJSHeapSize / 1e6 : null,
    geometries: gl.info.memory.geometries,
    textures: gl.info.memory.textures,
  };
}, seconds);

const round = (v) => (typeof v === "number" ? Math.round(v * 100) / 100 : v);
console.log(JSON.stringify({
  device: `${cpus()[0].model.trim()}, ${Math.round(totalmem() / 2 ** 30)} GB, Windows ${release()}`,
  browser: `Chrome ${browser.version()}${headless ? " (headless, GPU aktif)" : ""}`,
  quality,
  mode,
  look: `${time}, ${weather}`,
  viewport: `${width}x${height}`,
  readyMs,
  initialMb: round(initialBytes / 1e6),
  sessionMb: round(bytes / 1e6),
  requests: files.length,
  chunkFiles: files.filter((f) => f.startsWith("/maps/") && f.includes("/chunks/")).length,
  medianFps: round(1000 / result.medianMs),
  ...Object.fromEntries(Object.entries(result).map(([k, v]) => [k, round(v)])),
}, null, 2));
// Tutup lewat protokol Chrome; `taskkill` bisa sangat lama di sebagian mesin Windows.
await (await browser.newBrowserCDPSession()).send("Browser.close").catch(() => {});
process.reallyExit(0);
