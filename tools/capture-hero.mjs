/**
 * Ambil gambar latar halaman awal dari game yang sedang berjalan.
 *
 *   node tools/capture-hero.mjs [http://localhost:3000] [salinan.png] [noon|evening|night]
 *
 * Memakai Chrome terpasang agar gambar berasal dari GPU, bukan perender perangkat lunak.
 */
import { chromium } from "@playwright/test";

const base = process.argv[2] ?? "http://localhost:3000";
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.addInitScript((time) => localStorage.setItem("surabaya-drive:settings", JSON.stringify({ state: { quality: "high", muted: true, time, weather: "clear" }, version: 1 })), process.argv[4] ?? "evening");
await page.goto(`${base}/play?uji`);
await page.waitForSelector('[data-phase="driving"]', { timeout: 60_000 });
const gpu = await page.evaluate(async () => {
  const { session, photo, gl } = window.__surabaya;
  session.car.place(17.2, 37.5, 0.45124, 0.8924);
  photo.from = [16.6, 1.35, 47.5];
  photo.to = [16.2, 5.2, 20];
  document.querySelectorAll('[data-testid="hud"], main > a, nextjs-portal').forEach((e) => (e.style.display = "none"));
  await new Promise((r) => setTimeout(r, 4000));
  const ctx = gl.getContext();
  return ctx.getParameter(ctx.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
});
console.log(gpu);
const png = await page.screenshot({ type: "png" });
const webp = await page.evaluate(async (data) => {
  const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
  const canvas = new OffscreenCanvas(image.width, image.height);
  canvas.getContext("2d").drawImage(image, 0, 0);
  const blob = await canvas.convertToBlob({ type: "image/webp", quality: 0.82 });
  return Array.from(new Uint8Array(await blob.arrayBuffer()));
}, png.toString("base64"));
const { writeFileSync } = await import("node:fs");
writeFileSync(new URL("../public/images/tunjungan.webp", import.meta.url), Buffer.from(webp));
if (process.argv[3]) writeFileSync(process.argv[3], png);
console.log(`tunjungan.webp ${(webp.length / 1024).toFixed(0)} KB`);
// Tutup lewat protokol Chrome; `taskkill` bisa sangat lama di sebagian mesin Windows.
await (await browser.newBrowserCDPSession()).send("Browser.close").catch(() => {});
process.reallyExit(0);
