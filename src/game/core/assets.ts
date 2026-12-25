import type * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { FIRST_MODELS, fetchFirst, modelPath } from "./firstFiles";
import { forgetEarly, grab } from "./early";
import { unpackModel } from "./modelPack";
import { loadWorldMap, type WorldMap } from "../geo/mapSource";
import { loadMotions } from "../people/models";
import { Wardrobe } from "../progress/wardrobe";
import type { MotionLibrary } from "../people/motion";

export interface GameAssets {
  map: WorldMap;
  car: THREE.Group;
  landmarks: Record<string, THREE.Group>;
  facades: THREE.Group;
  wardrobe: Wardrobe;
  motions: MotionLibrary;
}

/** Jumlah bagian yang dilaporkan `onPart`: tiga bagian peta, model wajib, dan pemain. */
export const ASSET_PARTS = 3 + Object.keys(FIRST_MODELS).length + 1;

/** Model GLB dari public/models, dicoba ulang bila jaringan putus sebentar. */
export async function loadModel(name: string): Promise<THREE.Group> {
  const loader = new GLTFLoader();
  let last: unknown;
  for (let i = 0; i < 3; i++) {
    try {
      return (await loader.parseAsync(unpackModel(new Uint8Array(await grab(modelPath(name)))), "")).scene;
    } catch (error) {
      last = error;
      await new Promise((r) => setTimeout(r, 300 * 2 ** i));
    }
  }
  throw new Error(`Gagal memuat model ${name}: ${last instanceof Error ? last.message : last}`);
}

export async function loadAssets(onPart: () => void): Promise<GameAssets> {
  fetchFirst();
  const model = async (name: string) => {
    const scene = await loadModel(name);
    onPart();
    return scene;
  };
  const people = async () => {
    const motions = await loadMotions();
    const wardrobe = await Wardrobe.load(motions);
    onPart();
    return { motions, wardrobe };
  };
  const [map, car, siola, majapahit, facades, { motions, wardrobe }] = await Promise.all([loadWorldMap(onPart), model(FIRST_MODELS.car), model(FIRST_MODELS.siola), model(FIRST_MODELS.majapahit), model(FIRST_MODELS.facades), people()]);
  forgetEarly();
  return { map, car, landmarks: { siola, majapahit }, facades, motions, wardrobe };
}

export function hasWebGL2(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}
