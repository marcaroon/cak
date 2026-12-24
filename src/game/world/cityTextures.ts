import * as THREE from "three";
import { FACADE, FACADE_LAYERS, SURFACE_LAYERS } from "./layers";
import type { PaintKind, PaintRequest, PaintResponse } from "./paint.worker";

const NOISE_SIZE = 256;
const SURFACE_SIZE = 512;

export interface CityTextures {
  surface: THREE.DataArrayTexture;
  facade: THREE.DataArrayTexture;
  noise: THREE.DataTexture;
  /** Selesai setelah semua gambar sampai dari worker. */
  ready: Promise<void>;
  dispose(): void;
}

function repeating<T extends THREE.Texture>(t: T, anisotropy: number): T {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  return t;
}

/**
 * Tekstur jalan, dinding, dan derau. Menggambarnya butuh beberapa detik, jadi
 * dikerjakan di dua worker selama peta dan fisika disiapkan. Bila worker tidak
 * bisa memakai canvas, gambarnya dibuat di sini.
 */
export function createCityTextures(anisotropy: number, facadeSize: number): CityTextures {
  const surface = repeating(new THREE.DataArrayTexture(null, SURFACE_SIZE, SURFACE_SIZE, SURFACE_LAYERS), anisotropy);
  const facade = repeating(new THREE.DataArrayTexture(null, facadeSize, facadeSize, FACADE_LAYERS), anisotropy);
  surface.colorSpace = facade.colorSpace = THREE.SRGBColorSpace;
  const noise = repeating(new THREE.DataTexture(null, NOISE_SIZE, NOISE_SIZE), 1);
  const targets: Record<PaintKind, { texture: THREE.DataArrayTexture | THREE.DataTexture; size: number }> = {
    surface: { texture: surface, size: SURFACE_SIZE }, facade: { texture: facade, size: facadeSize }, homes: { texture: facade, size: facadeSize }, noise: { texture: noise, size: NOISE_SIZE },
  };
  let closed = false;
  const workers: Worker[] = [];
  const parts: { facade?: Uint8Array<ArrayBuffer>; homes?: Uint8Array<ArrayBuffer> } = {};
  const fill = (kind: PaintKind, data: Uint8Array<ArrayBuffer>) => {
    if (closed) return;
    if (kind === "facade" || kind === "homes") {
      // Dua worker mengisi satu tekstur; dikirim ke kartu grafis sekali saja, setelah keduanya sampai.
      parts[kind] = data;
      if (!parts.facade || !parts.homes) return;
      parts.facade.set(parts.homes, FACADE.homeDoor * facadeSize * facadeSize * 4);
      data = parts.facade;
    }
    (targets[kind].texture.image as { data: Uint8Array | null }).data = data;
    targets[kind].texture.needsUpdate = true;
  };
  const here = async (kind: PaintKind) => {
    const { paintFacades, paintHomes } = await import("./facadeTextures");
    const { paintSurfaces } = await import("./surfaceTextures");
    const { paintNoise } = await import("./pen");
    fill(kind, { surface: paintSurfaces, facade: paintFacades, homes: paintHomes, noise: paintNoise }[kind](targets[kind].size));
  };
  const paint = (kinds: PaintKind[]) =>
    new Promise<void>((resolve, reject) => {
      const worker = new Worker(new URL("./paint.worker.ts", import.meta.url), { type: "module" });
      workers.push(worker);
      const left = new Set(kinds);
      const settle = (kind: PaintKind) => {
        left.delete(kind);
        if (left.size) return;
        worker.terminate();
        resolve();
      };
      worker.onmessage = ({ data }: MessageEvent<PaintResponse>) => {
        if ("data" in data) {
          fill(data.kind, data.data);
          settle(data.kind);
        } else here(data.kind).then(() => settle(data.kind), reject);
      };
      worker.onerror = () => {
        worker.terminate();
        Promise.all([...left].map(here)).then(() => resolve(), reject);
      };
      for (const kind of kinds) worker.postMessage({ kind, size: targets[kind].size } satisfies PaintRequest);
    });
  return {
    surface, facade, noise,
    ready: Promise.all([paint(["facade"]), paint(["surface", "noise", "homes"])]).then(() => undefined),
    dispose() {
      closed = true;
      for (const w of workers) w.terminate();
      for (const { texture } of Object.values(targets)) texture.dispose();
    },
  };
}
