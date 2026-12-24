/**
 * Menjalankan satu perintah berat pada satu waktu di komputer ini, dari worktree
 * mana pun. Tes browser, build, Blender, dan ukur FPS saling mengganggu bila
 * berjalan bersamaan: hasilnya gagal karena lambat, bukan karena kodenya salah.
 *
 *   node tools/giliran.mjs npm run test:e2e
 */
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const LOCK = process.env.GILIRAN ?? join(tmpdir(), "surabaya-drive-giliran");
const command = process.argv.slice(2).join(" ");
if (!command) throw new Error("Tulis perintahnya, misalnya: node tools/giliran.mjs npm run test:e2e");

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
};

/** null bila kunci baru saja dibuat dan pemiliknya belum tertulis. */
const owner = () => {
  try {
    return JSON.parse(readFileSync(join(LOCK, "pemilik.json"), "utf8"));
  } catch {
    return null;
  }
};

function take() {
  try {
    mkdirSync(LOCK);
  } catch {
    return false;
  }
  writeFileSync(join(LOCK, "pemilik.json"), JSON.stringify({ pid: process.pid, command, folder: process.cwd() }));
  return true;
}

let told = "";
let blank = 0;
while (!take()) {
  const now = owner();
  blank = now ? 0 : blank + 1;
  if ((now && !alive(now.pid)) || blank > 10) {
    // Pemiliknya sudah mati. Pindahkan dulu, supaya hanya satu yang membersihkan.
    try {
      const old = `${LOCK}-${process.pid}`;
      renameSync(LOCK, old);
      rmSync(old, { recursive: true, force: true });
    } catch {
      // Sudah dibersihkan proses lain.
    }
    continue;
  }
  const line = now ? `Menunggu giliran: ${now.command} di ${now.folder}` : "";
  if (line && line !== told) console.log((told = line));
  await new Promise((r) => setTimeout(r, 1000));
}

const release = () => {
  if (owner()?.pid === process.pid) rmSync(LOCK, { recursive: true, force: true });
};
process.on("exit", release);
const child = spawn(command, { stdio: "inherit", shell: true });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code) => process.exit(code ?? 1));
