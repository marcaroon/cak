let ahead: Worker[] | null = null;

/**
 * Dua worker penyusun kota. Skripnya kecil tetapi datang berantai, jadi di jaringan lambat
 * dinyalakan sejak awal; bila baru diminta sesudah peta siap, kota menunggu di belakang unduhan lain.
 */
export function warmChunkWorkers(): void {
  if (ahead) return;
  const workers = start();
  ahead = workers;
  for (const worker of workers) {
    worker.onerror = () => {
      // Skripnya gagal dimuat; yang meminta nanti mendapat worker baru.
      if (ahead !== workers) return;
      ahead = null;
      for (const w of workers) w.terminate();
    };
  }
}

/** Worker yang sudah dinyalakan, atau yang baru bila belum ada. Pemakainya yang mematikan. */
export function takeChunkWorkers(): Worker[] {
  const workers = ahead ?? start();
  ahead = null;
  return workers;
}

function start(): Worker[] {
  return [0, 1].map(() => new Worker(new URL("./chunk.worker.ts", import.meta.url), { type: "module" }));
}
