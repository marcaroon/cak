// Bangun ulang semua model kendaraan dan landmark, tiga Blender sekaligus.
//   npm run models:build
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const runner = path.join(path.dirname(fileURLToPath(import.meta.url)), "run-blender.mjs");
const jobs = [
  ...["hatchback", "mpv", "angkot", "pickup", "bus", "traffic"].map((name) => ["cars", name]),
  ["motor", "detail"],
  ["motor", "traffic"],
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
process.exit(failed ? 1 : 0);
