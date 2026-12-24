import type * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { loadWorldMap, type WorldMap } from "../geo/mapSource";
import { loadMotions } from "../people/models";
import { Wardrobe } from "../progress/wardrobe";
import type { MotionLibrary } from "../people/motion";

export interface GameAssets {
  map: WorldMap;
  car: THREE.Group;
  landmarks: Record<string, THREE.Group>;
  facades: THREE.Group;
  icons: THREE.Group;
  wardrobe: Wardrobe;
  motions: MotionLibrary;
}

const MODELS = { car: "hatchback", siola: "siola", majapahit: "majapahit", facades: "tunjungan", icons: "khas" } as const;
/** Jumlah bagian yang dilaporkan `onPart`: tiga bagian peta, lima model, dan pemain. */
export const ASSET_PARTS = 9;

/** Model GLB dari public/models, dicoba ulang bila jaringan putus sebentar. */
export async function loadModel(name: string): Promise<THREE.Group> {
  const loader = new GLTFLoader();
  let last: unknown;
  for (let i = 0; i < 3; i++) {
    try {
      return (await loader.loadAsync(`/models/${name}.glb`)).scene;
    } catch (error) {
      last = error;
      await new Promise((r) => setTimeout(r, 300 * 2 ** i));
    }
  }
  throw new Error(`Gagal memuat model ${name}: ${last instanceof Error ? last.message : last}`);
}

export async function loadAssets(onPart: () => void): Promise<GameAssets> {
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
  const [map, car, siola, majapahit, facades, icons, { motions, wardrobe }] = await Promise.all([loadWorldMap(onPart), model(MODELS.car), model(MODELS.siola), model(MODELS.majapahit), model(MODELS.facades), model(MODELS.icons), people()]);
  return { map, car, landmarks: { siola, majapahit }, facades, icons, motions, wardrobe };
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
