import * as THREE from "three";
import { FACADE, FACADE_LAYERS, SURFACE_LAYERS } from "./layers";
import { NOISE_SIZE, SURFACE_SIZE, takePaint } from "./paintJobs";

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

/** Tekstur jalan, dinding, dan derau, dilukis dua worker (paintJobs.ts). */
export function createCityTextures(anisotropy: number, facadeSize: number): CityTextures {
  const surface = repeating(new THREE.DataArrayTexture(null, SURFACE_SIZE, SURFACE_SIZE, SURFACE_LAYERS), anisotropy);
  const facade = repeating(new THREE.DataArrayTexture(null, facadeSize, facadeSize, FACADE_LAYERS), anisotropy);
  surface.colorSpace = facade.colorSpace = THREE.SRGBColorSpace;
  const noise = repeating(new THREE.DataTexture(null, NOISE_SIZE, NOISE_SIZE), 1);
  const jobs = takePaint(facadeSize);
  let closed = false;
  const fill = (texture: THREE.DataArrayTexture | THREE.DataTexture, data: Uint8Array) => {
    if (closed) return;
    (texture.image as { data: Uint8Array | null }).data = data;
    texture.needsUpdate = true;
  };
  const { done } = jobs;
  return {
    surface, facade, noise,
    ready: Promise.all([
      done.surface.then((data) => fill(surface, data)),
      done.noise.then((data) => fill(noise, data)),
      // Dua worker mengisi satu tekstur; dikirim ke kartu grafis sekali saja, setelah keduanya sampai.
      Promise.all([done.facade, done.homes]).then(([data, homes]) => {
        data.set(homes, FACADE.homeDoor * facadeSize * facadeSize * 4);
        fill(facade, data);
      }),
    ]).then(() => undefined),
    dispose() {
      closed = true;
      jobs.cancel();
      for (const texture of [surface, facade, noise]) texture.dispose();
    },
  };
}
