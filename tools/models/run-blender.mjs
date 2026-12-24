// Jalankan skrip pembuat model di Blender mode latar.
//   node tools/models/run-blender.mjs cars hatchback [--preview folder]
// Lokasi Blender: variabel BLENDER_PATH, lalu lokasi umum, lalu PATH.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const [name, ...rest] = process.argv.slice(2);
const script = path.join(here, `${name}.py`);
if (!name || !existsSync(script)) {
  console.error("Pakai: node tools/models/run-blender.mjs <" + readdirSync(here).filter((f) => f.endsWith(".py") && !["common.py", "footprint.py", "facade_kit.py"].includes(f)).map((f) => f.slice(0, -3)).join("|") + ">");
  process.exit(2);
}
const candidates = [process.env.BLENDER_PATH, "D:/Blender/blender.exe", "/Applications/Blender.app/Contents/MacOS/Blender", "/usr/bin/blender"];
const root = "C:/Program Files/Blender Foundation";
if (existsSync(root)) for (const d of readdirSync(root).reverse()) candidates.push(path.join(root, d, "blender.exe"));
const exe = candidates.find((c) => c && existsSync(c)) ?? "blender";
const run = spawnSync(exe, ["--background", "--factory-startup", "--python-use-system-env", "--python-exit-code", "1", "--python", script, "--", ...rest], {
  env: { ...process.env, PYTHONPATH: path.join(here, "shim") },
  encoding: "utf8",
  timeout: Number(process.env.BLENDER_TIMEOUT) || 240_000,
});
const noise = /^(Blender |TBBmalloc|\s*$|Fra:|Saved:|Time:|\d\d:\d\d\.\d+ +(render|blend|bmesh))/;
process.stdout.write(`${run.stdout ?? ""}\n${run.stderr ?? ""}`.split(/\r?\n/).filter((l) => !noise.test(l)).join("\n") + "\n");
if (run.error) console.error(run.error.message);
process.exit(run.status ?? 1);
