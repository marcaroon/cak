import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { grab, grabPicture } from "../core/early";
import { PEOPLE } from "../core/firstFiles";
import { ActingLibrary } from "./acting";
import { readGait, type Gait } from "./gait";
import { MotionLibrary, type MotionSet, type Sex } from "./motion";
import { readSteps, type Step } from "./steps";

export { CITIZENS, riderLook } from "./cast";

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
  return retry("animasi", async () => new MotionLibrary(await grab(`${PEOPLE}/clips.bin`)));
}

/** Gerakan kegiatan warga; dimuat sesudah permainan berjalan. */
export function loadActing(): Promise<ActingLibrary> {
  return retry("gerakan warga", async () => new ActingLibrary(await grab(`${PEOPLE}/clips-warga.bin`)));
}

let forPlayer: Promise<MotionLibrary | null> | null = null;

/** Gerakan khusus pemain. Tanpa berkas ini pemain tetap bisa berjalan dengan klip biasa. */
function loadPlayerMotions(): Promise<MotionLibrary | null> {
  return (forPlayer ??= retry("gerak pemain", async () => new MotionLibrary(await grab(`${PEOPLE}/clips-player.bin`))).catch((error) => {
    console.warn(error);
    forPlayer = null;
    return null;
  }));
}

async function texture(name: string, color: boolean): Promise<THREE.Texture> {
  const t = new THREE.Texture(await grabPicture(`${PEOPLE}/${name}.webp`));
  t.needsUpdate = true;
  // UV dari GLB berasal dari kiri atas.
  t.flipY = false;
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4;
  return t;
}

/** `player` menambahkan gerakan khusus pemain di atas klip warga. */
export function loadPerson(id: string, sex: Sex, library: MotionLibrary, bump = false, player = false): Promise<PersonModel> {
  return retry(`karakter ${id}`, async () => {
    const [gltf, map, normalMap, own] = await Promise.all([grab(`${PEOPLE}/${id}.glb`).then((file) => new GLTFLoader().parseAsync(file, "")), texture(id, true), bump ? texture(`${id}-normal`, false) : null, player ? loadPlayerMotions() : null]);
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
