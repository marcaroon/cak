/**
 * Antrean untuk tes dan perintah berat, dipakai bersama oleh semua worktree di
 * komputer ini. Hanya satu yang berjalan, urut menurut waktu mendaftar. Bila
 * berjalan bersamaan, tes browser gagal karena lambat, bukan karena kodenya salah.
 *
 *   node tools/giliran.mjs npm run test:e2e
 *   node tools/giliran.mjs --daftar          siapa yang berjalan dan menunggu
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const HOME = process.env.GILIRAN ?? join(tmpdir(), "surabaya-drive-giliran");
const QUEUE = join(HOME, "antre");
const LOCK = join(HOME, "berjalan");
mkdirSync(QUEUE, { recursive: true });

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
};
const read = (file) => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
};
const describe = (t) => `${t.command} di ${t.folder}`;

/** Nomor antrean yang pemiliknya masih hidup, terlama di depan. */
function waiting() {
  const list = [];
  for (const name of readdirSync(QUEUE).sort()) {
    const ticket = read(join(QUEUE, name));
    if (ticket && alive(ticket.pid)) list.push({ name, ...ticket });
    else if (ticket) rmSync(join(QUEUE, name), { force: true });
  }
  return list;
}

const command = process.argv.slice(2).join(" ");
if (!command) throw new Error("Tulis perintahnya, misalnya: node tools/giliran.mjs npm run test:e2e");
if (command === "--daftar") {
  const now = read(join(LOCK, "pemilik.json"));
  console.log(now && alive(now.pid) ? `Berjalan: ${describe(now)}` : "Tidak ada yang berjalan.");
  waiting().forEach((t, i) => console.log(`${i + 1}. ${describe(t)}`));
  process.exit(0);
}

const me = { pid: process.pid, command, folder: process.cwd() };
const ticket = `${Date.now()}-${String(process.pid).padStart(7, "0")}.json`;
writeFileSync(join(QUEUE, `${ticket}.tmp`), JSON.stringify(me));
renameSync(join(QUEUE, `${ticket}.tmp`), join(QUEUE, ticket));

let child = null;
const stop = () => {
  // Di Windows, mematikan shell saja meninggalkan server dan Chrome miliknya.
  if (!child?.pid) return;
  if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore" });
  else child.kill("SIGTERM");
};
process.on("exit", () => {
  rmSync(join(QUEUE, ticket), { force: true });
  if (read(join(LOCK, "pemilik.json"))?.pid === process.pid) rmSync(LOCK, { recursive: true, force: true });
});
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => {
    stop();
    process.exit(130);
  });
}

function take() {
  try {
    mkdirSync(LOCK);
  } catch {
    return false;
  }
  writeFileSync(join(LOCK, "pemilik.json"), JSON.stringify(me));
  return true;
}

let told = "";
let blank = 0;
for (;;) {
  const now = read(join(LOCK, "pemilik.json"));
  const ahead = waiting().findIndex((t) => t.name === ticket);
  if (ahead === 0 && take()) break;
  // Kunci tanpa pemilik baru saja dibuat, atau pembuatnya mati sebelum sempat menulis namanya.
  blank = now ? 0 : blank + 1;
  if (ahead === 0 && ((now && !alive(now.pid)) || blank > 10)) {
    rmSync(LOCK, { recursive: true, force: true });
    blank = 0;
    continue;
  }
  const line = `Menunggu giliran, ${Math.max(0, ahead)} di depan. Sedang berjalan: ${now ? describe(now) : "-"}`;
  if (line !== told) console.log((told = line));
  await new Promise((r) => setTimeout(r, 1000));
}
rmSync(join(QUEUE, ticket), { force: true });

child = spawn(command, { stdio: "inherit", shell: true });
child.on("exit", (code) => process.exit(code ?? 1));
