/**
 * Foto tempat khas dan garis langit dari permainan yang sudah dibangun.
 *
 *   npm run build
 *   node tools/capture-places.mjs folder [nama,nama] [noon|evening|night] [medium|high]
 *
 * Menyalakan servernya sendiri di E2E_PORT (bawaan 3112), memotret, lalu mematikannya.
 */
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const [folder = "foto", only, time = "noon", quality = "medium"] = process.argv.slice(2);
const port = process.env.E2E_PORT ?? "3112";
const root = "public/maps/surabaya-pusat";
const { version } = JSON.parse(readFileSync(`${root}/latest.json`, "utf8"));
const { icons } = JSON.parse(readFileSync(`${root}/${version}/manifest.json`, "utf8"));
const config = JSON.parse(readFileSync("tools/map/config.json", "utf8"));
/** Titik di depan gedung: u ke kanan, v ke arah muka, dalam meter. */
const front = (key, u, v, y) => {
  const a = ((config.icons[key].angle ?? 0) * Math.PI) / 180;
  return [icons[key][0] + u * Math.cos(a) + v * Math.sin(a), y, icons[key][1] - u * Math.sin(a) + v * Math.cos(a)];
};
const VIEWS = {
  grahadi: { from: front("grahadi", -8, 74, 3), to: front("grahadi", 6, 0, 5) },
  balai_kota: { from: front("balai_kota", -18, 88, 4), to: front("balai_kota", 2, 0, 7) },
  balai_pemuda: { from: [866, 4, 906], to: [896, 8, 879] },
  bambu_runcing: { from: front("bambu_runcing", 10, 27, 2.2), to: front("bambu_runcing", 0, 0, 8) },
  pasar_genteng: { from: [336, 4, 288], to: [392, 8, 300] },
  pasar_genteng_muka: { from: [446, 5, 329], to: [396, 8, 303] },
  tunjungan_plaza: { from: [430, 4, 560], to: [230, 62, 640] },
  basuki_rahmat: { from: [452, 3, 850], to: [380, 24, 760] },
  langit_tunjungan: { from: [16.6, 2.2, 47.5], to: [60, 22, 260] },
  langit_yos_sudarso: { from: [960, 6, 700], to: [300, 70, 640] },
  langit_selatan: { from: [790, 3, 1210], to: [420, 60, 780] },
  dari_atas: { from: [980, 140, 1050], to: [330, 40, 650] },
  bg_junction: { from: [-300, 6, 34], to: [-372, 27, -40] },
  jw_marriott: { from: [-176, 6, 352], to: [-256, 48, 412] },
  masjid_peneleh: { from: [178, 17, -338], to: [150, 6, -311] },
  ...JSON.parse(process.env.VIEWS ?? "{}"),
};
const wanted = only && only !== "semua" ? only.split(",") : Object.keys(VIEWS);
mkdirSync(folder, { recursive: true });

const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", port], { stdio: "ignore" });
let code = 0;
try {
  for (let i = 0; ; i++) {
    if (await fetch(`http://localhost:${port}`).then((r) => r.ok, () => false)) break;
    if (i > 60) throw new Error("server tidak menyala");
    await new Promise((r) => setTimeout(r, 500));
  }
  const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on("pageerror", (e) => console.log("GALAT", String(e)));
  page.on("console", (m) => m.type() === "error" && console.log("GALAT", m.text()));
  await page.addInitScript((state) => localStorage.setItem("surabaya-drive:settings", JSON.stringify({ state, version: 1 })), { quality, muted: true, time, weather: "clear" });
  await page.goto(`http://localhost:${port}/play?uji`);
  await page.waitForSelector('[data-phase="driving"]', { timeout: 60_000 });
  for (const name of wanted) {
    const { from, to } = VIEWS[name];
    const drawn = await page.evaluate(async ({ from, to }) => {
      const { session, streamer, photo, gl } = window.__surabaya;
      document.querySelectorAll('[data-testid="hud"], main > a, nextjs-portal').forEach((e) => (e.style.display = "none"));
      session.car.place(from[0], from[2], 0, 1);
      photo.from = from;
      photo.to = to;
      const limit = performance.now() + 15_000;
      let same = 0;
      for (let last = -1; same < 6 && performance.now() < limit; ) {
        await new Promise((r) => setTimeout(r, 300));
        same = streamer.version === last ? same + 1 : 0;
        last = streamer.version;
      }
      return { calls: gl.info.render.calls, triangles: gl.info.render.triangles };
    }, { from, to });
    await page.screenshot({ path: path.join(folder, `${name}-${time}.png`) });
    console.log(name, JSON.stringify(drawn));
  }
  await (await browser.newBrowserCDPSession()).send("Browser.close").catch(() => {});
} catch (error) {
  console.error(String(error));
  code = 1;
} finally {
  server.kill();
}
process.reallyExit(code);
