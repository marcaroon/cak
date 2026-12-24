import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { readGait, type Gait } from "./gait";
import { MotionLibrary, type MotionSet, type Sex } from "./motion";
import { readSteps, type Step } from "./steps";

const BASE = "/models/people";
/** Warga yang berjalan di trotoar; dimuat setelah permainan dimulai. */
export const CITIZENS: readonly { id: string; sex: Sex }[] = [
  { id: "m1", sex: "m" }, { id: "f1", sex: "f" }, { id: "m2", sex: "m" }, { id: "f2", sex: "f" }, { id: "m3", sex: "m" }, { id: "f3", sex: "f" }, { id: "m4", sex: "m" },
];

/** Wajah pengendara atau sopir; tetap sama setiap kali orangnya terlihat. `sex` 1 laki-laki, 2 perempuan. */
export function riderLook(seed: number, sex: 1 | 2): number {
  const fitting = CITIZENS.map((_, i) => i).filter((i) => (CITIZENS[i].sex === "m") === (sex === 1));
  return fitting[Math.floor(((seed * 613.7) % 1) * fitting.length)];
}

export interface PersonModel {
  scene: THREE.Group;
  motions: MotionSet;
  gait: Gait;
  /** Mulai, berhenti, dan berbalik; hanya pemain yang memilikinya. */
  steps: Step[];
}

async function retry<T>(what: string, load: () => Promise<T>): Promise<T> {
  let last: unknown;
  for (let i = 0; i < 3; i++) {
    try {
      return await load();
    } catch (error) {
      last = error;
      await new Promise((r) => setTimeout(r, 300 * 2 ** i));
    }
  }
  throw new Error(`Gagal memuat ${what}: ${last instanceof Error ? last.message : last}`);
}

export function loadMotions(): Promise<MotionLibrary> {
  return retry("animasi", async () => {
    const response = await fetch(`${BASE}/clips.bin`);
    if (!response.ok) throw new Error(String(response.status));
    return new MotionLibrary(await response.arrayBuffer());
  });
}

let forPlayer: Promise<MotionLibrary | null> | null = null;

/** Gerakan khusus pemain. Tanpa berkas ini pemain tetap bisa berjalan dengan klip biasa. */
function loadPlayerMotions(): Promise<MotionLibrary | null> {
  return (forPlayer ??= retry("gerak pemain", async () => {
    const response = await fetch(`${BASE}/clips-player.bin`);
    if (!response.ok) throw new Error(String(response.status));
    return new MotionLibrary(await response.arrayBuffer());
  }).catch((error) => {
    console.warn(error);
    forPlayer = null;
    return null;
  }));
}

async function texture(name: string, color: boolean): Promise<THREE.Texture> {
  const t = await new THREE.TextureLoader().loadAsync(`${BASE}/${name}.webp`);
  // UV dari GLB berasal dari kiri atas.
  t.flipY = false;
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4;
  return t;
}

/** `player` menambahkan gerakan khusus pemain di atas klip warga. */
export function loadPerson(id: string, sex: Sex, library: MotionLibrary, bump = false, player = false): Promise<PersonModel> {
  return retry(`karakter ${id}`, async () => {
    const [gltf, map, normalMap, own] = await Promise.all([new GLTFLoader().loadAsync(`${BASE}/${id}.glb`), texture(id, true), bump ? texture(`${id}-normal`, false) : null, player ? loadPlayerMotions() : null]);
    const material = new THREE.MeshStandardMaterial({ map, normalMap, roughness: 0.82, metalness: 0, alphaTest: 0.45, side: THREE.DoubleSide, envMapIntensity: 0.9 });
    const { scene } = gltf;
    scene.traverse((o) => {
      if (!(o instanceof THREE.SkinnedMesh)) return;
      (o.material as THREE.Material).dispose();
      o.material = material;
      o.receiveShadow = true;
      o.geometry.computeBoundingSphere();
      // Ruang gerak lengan dan langkah di luar pose diam.
      const sphere = o.geometry.boundingSphere!.clone();
      sphere.radius *= 1.25;
      o.boundingSphere = sphere;
    });
    const joint = (name: string) => scene.getObjectByName(name)!;
    const legs = joint("LCalf").position.length() + joint("LFoot").position.length();
    const motions = { ...library.for(sex, legs), ...own?.for(sex, legs) };
    const steps = own ? readSteps(scene, motions) : [];
    return { scene, motions, gait: readGait(scene, motions), steps };
  });
}

export function disposePerson(model: PersonModel): void {
  model.scene.traverse((o) => {
    if (!(o instanceof THREE.SkinnedMesh)) return;
    const m = o.material as THREE.MeshStandardMaterial;
    m.map?.dispose();
    m.normalMap?.dispose();
    m.dispose();
    o.geometry.dispose();
  });
}
