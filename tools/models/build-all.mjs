// Bangun ulang semua model kendaraan dan landmark, tiga Blender sekaligus.
//   npm run models:build
import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const runner = path.join(path.dirname(fileURLToPath(import.meta.url)), "run-blender.mjs");
const jobs = [
  ...["hatchback", "citycar", "sedan", "suv", "mpv", "angkot", "pickup", "boxtruck", "bus", "traffic"].map((name) => ["cars", name]),
  ["motor", "detail"],
  ...["bebek", "traffic", "people"].map((name) => ["bikes", name]),
  ["landmarks"],
  ["facades"],
  ["icons"],
];
let failed = 0;
const next = async () => {
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    const started = Date.now();
    const child = spawn(process.execPath, [runner, ...job], { stdio: ["ignore", "pipe", "pipe"] });
    let log = "";
    child.stdout.on("data", (d) => (log += d));
    child.stderr.on("data", (d) => (log += d));
    const code = await new Promise((done) => child.on("close", done));
    console.log(`${code === 0 ? "ok   " : "GAGAL"} ${job.join(" ")} (${Math.round((Date.now() - started) / 1000)} dtk)`);
    if (code !== 0) {
      failed++;
      console.log(log);
    }
  }
};
await Promise.all([next(), next(), next()]);
// Kecilkan semua GLB kendaraan; aman diulang pada berkas yang sudah kecil.
const models = path.join(path.dirname(runner), "../../public/models");
const files = [path.join(models, "hatchback.glb"), ...readdirSync(path.join(models, "vehicles")).filter((f) => f.endsWith(".glb")).map((f) => path.join(models, "vehicles", f))];
const packed = spawn(process.execPath, [path.join(path.dirname(runner), "pack-glb.mjs"), ...files], { stdio: "inherit" });
if ((await new Promise((done) => packed.on("close", done))) !== 0) failed++;
// Kemas semuanya supaya kecil saat diunduh. Penumpang motor justru membesar, jadi dibiarkan.
const sent = [...["khas", "tunjungan", "siola", "majapahit"].map((name) => path.join(models, `${name}.glb`)), ...files.filter((f) => !path.basename(f).startsWith("riders"))];
const squeezed = spawn(process.execPath, [path.join(path.dirname(runner), "squeeze-glb.mjs"), ...sent], { stdio: "inherit" });
if ((await new Promise((done) => squeezed.on("close", done))) !== 0) failed++;
process.exit(failed ? 1 : 0);
