import type { PaintKind, PaintRequest, PaintResponse } from "./paint.worker";

export const NOISE_SIZE = 256;
export const SURFACE_SIZE = 512;

/** Pembagian kerja dua worker; keduanya selesai hampir bersamaan. */
const SHARES: PaintKind[][] = [["facade"], ["surface", "noise", "homes"]];

type Pixels = Uint8Array<ArrayBuffer>;

export interface PaintJobs {
  readonly facadeSize: number;
  readonly done: Record<PaintKind, Promise<Pixels>>;
  cancel(): void;
}

let ahead: PaintJobs | null = null;

/** Sisi dinding dalam piksel; perangkat lemah memakai setengahnya. */
export function facadePixels(sharp: boolean): number {
  return sharp ? 512 : 256;
}

/**
 * Mulai melukis selagi peta dan model masih diunduh. Sesudah itu thread utama dan
 * kartu grafis sibuk menyusun shader, dan worker yang baru dibuat ikut tertahan.
 */
export function paintAhead(facadeSize: number): void {
  if (ahead?.facadeSize === facadeSize) return;
  dropPaint();
  ahead = startPaint(facadeSize);
}

/** Batalkan lukisan yang tidak jadi dipakai, misalnya karena pemain keluar saat memuat. */
export function dropPaint(): void {
  ahead?.cancel();
  ahead = null;
}

/** Lukisan yang sudah dimulai `paintAhead`, atau yang baru bila belum ada. */
export function takePaint(facadeSize: number): PaintJobs {
  const jobs = ahead?.facadeSize === facadeSize ? ahead : startPaint(facadeSize);
  if (ahead !== jobs) ahead?.cancel();
  ahead = null;
  return jobs;
}

function startPaint(facadeSize: number): PaintJobs {
  const sizes: Record<PaintKind, number> = { facade: facadeSize, homes: facadeSize, surface: SURFACE_SIZE, noise: NOISE_SIZE };
  const done = {} as Record<PaintKind, Promise<Pixels>>;
  const settle = new Map<PaintKind, { resolve(data: Pixels): void; reject(error: unknown): void }>();
  for (const kind of SHARES.flat()) {
    done[kind] = new Promise((resolve, reject) => settle.set(kind, { resolve, reject }));
    // Kegagalan dilaporkan oleh yang memakai hasilnya.
    done[kind].catch(() => undefined);
  }
  // Bila worker tidak bisa memakai canvas, gambarnya dibuat di sini.
  const here = async (kind: PaintKind) => {
    const { paintFacades, paintHomes } = await import("./facadeTextures");
    const { paintSurfaces } = await import("./surfaceTextures");
    const { paintNoise } = await import("./pen");
    return { surface: paintSurfaces, facade: paintFacades, homes: paintHomes, noise: paintNoise }[kind](sizes[kind]);
  };
  const workers = SHARES.map((kinds) => {
    const worker = new Worker(new URL("./paint.worker.ts", import.meta.url), { type: "module" });
    const left = new Set(kinds);
    const finish = (kind: PaintKind, data: Pixels | Promise<Pixels>) => {
      left.delete(kind);
      Promise.resolve(data).then(settle.get(kind)!.resolve, settle.get(kind)!.reject);
      if (!left.size) worker.terminate();
    };
    worker.onmessage = ({ data }: MessageEvent<PaintResponse>) => finish(data.kind, "data" in data ? data.data : here(data.kind));
    worker.onerror = () => {
      for (const kind of [...left]) finish(kind, here(kind));
    };
    for (const kind of kinds) worker.postMessage({ kind, size: sizes[kind] } satisfies PaintRequest);
    return worker;
  });
  return { facadeSize, done, cancel: () => workers.forEach((w) => w.terminate()) };
}
