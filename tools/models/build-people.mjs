// Bangun semua karakter dan klip animasi: node tools/models/build-people.mjs
import { spawn } from "node:child_process";
import { copyFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const source = path.join(here, "source", "rocketbox");
if (!existsSync(source)) {
  console.error("Sumber Rocketbox belum ada di tools/models/source/rocketbox. Daftar berkasnya ada di docs/CREDITS.md.");
  process.exit(2);
}
const NPC = ["--ratio", "0.55", "--cell", "512"];
const JOBS = [
  ["clips"],
  ["avatar", "Male_Adult_01", "player", "--cell", "1024", "--normal"],
  ["avatar", "Male_Adult_09", "m1", ...NPC],
  ["avatar", "Male_Adult_08", "m2", ...NPC],
  ["avatar", "Male_Adult_17", "m3", ...NPC],
  ["avatar", "Male_Adult_15", "m4", ...NPC],
  ["avatar", "Female_Adult_06", "f1", ...NPC],
  ["avatar", "Female_Adult_03", "f2", ...NPC],
  ["avatar", "Female_Adult_08", "f3", ...NPC],
];
let failed = false;
const work = async () => {
  for (let job = JOBS.shift(); job; job = JOBS.shift()) {
    await new Promise((resolve) => {
      let out = "";
      const p = spawn(process.execPath, [path.join(here, "run-blender.mjs"), "people", ...job]);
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
