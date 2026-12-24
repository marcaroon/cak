// Bangun semua karakter dan klip animasi: node tools/models/build-people.mjs
import { spawn } from "node:child_process";
import { copyFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const source = path.join(process.env.MODEL_SOURCE || path.join(here, "source"), "rocketbox");
if (!existsSync(source)) {
  console.error("Sumber Rocketbox belum ada di tools/models/source/rocketbox. Daftar berkasnya ada di docs/CREDITS.md.");
  process.exit(2);
}
const NPC = ["--ratio", "0.8", "--cell", "1024", "--normal", "512", "--quality", "80"];
// Warna kulit asli karakter ini jauh lebih pucat daripada kebanyakan warga Surabaya.
const TAN = ["--tan", "0.7"];
// `node tools/models/build-people.mjs warga f4 m5` hanya membangun yang disebut.
const only = process.argv.slice(2);
const JOBS = [
  ["clips"],
  ["warga"],
  ["avatar", "Male_Adult_01", "player", "--cell", "1024", "--normal", "1024"],
  ["avatar", "Male_Adult_09", "m1", ...NPC, ...TAN],
  ["avatar", "Male_Adult_08", "m2", ...NPC, ...TAN],
  ["avatar", "Male_Adult_17", "m3", ...NPC],
  ["avatar", "Male_Adult_15", "m4", ...NPC],
  ["avatar", "Female_Adult_06", "f1", ...NPC, ...TAN],
  ["avatar", "Female_Adult_03", "f2", ...NPC, ...TAN],
  ["avatar", "Female_Adult_08", "f3", ...NPC, ...TAN],
  ["avatar", "Female_Adult_10", "f4", ...NPC, ...TAN],
  ["avatar", "Male_Adult_11", "m5", ...NPC, ...TAN],
  ["avatar", "Female_Adult_05", "f5", ...NPC, ...TAN],
  ["avatar", "Male_Adult_10", "m6", ...NPC, ...TAN],
  ["avatar", "Female_Adult_02", "f6", ...NPC, ...TAN],
  ["avatar", "Security_Male_01", "m7", ...NPC, ...TAN],
].filter((job) => !only.length || only.includes(job[0] === "avatar" ? job[2] : job[0]));
let failed = false;
const work = async () => {
  for (let job = JOBS.shift(); job; job = JOBS.shift()) {
    await new Promise((resolve) => {
      let out = "";
      const p = spawn(process.execPath, [path.join(here, "run-blender.mjs"), "people", ...job], { env: { ...process.env, BLENDER_TIMEOUT: "900000" } });
      p.stdout.on("data", (d) => (out += d));
      p.stderr.on("data", (d) => (out += d));
      p.on("close", (code) => {
        console.log(out.split(/\r?\n/).filter((l) => l && !/INFO|FBX version/.test(l)).join("\n"));
        if (code) {
          failed = true;
          console.error(`GAGAL: ${job.join(" ")}`);
        }
        resolve();
      });
    });
  }
};
// Tiga proses Blender sekaligus: cepat, tetapi tidak menghabiskan memori.
await Promise.all([work(), work(), work()]);
copyFileSync(path.join(source, "LICENSE.md"), path.join(here, "..", "..", "public", "models", "people", "LICENSE.txt"));
process.exit(failed ? 1 : 0);
