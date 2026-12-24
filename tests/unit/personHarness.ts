import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { readGait } from "@/game/people/gait";
import type { PersonModel } from "@/game/people/models";
import { MotionLibrary, type Sex } from "@/game/people/motion";
import { readSteps } from "@/game/people/steps";

const FOLDER = join(process.cwd(), "public", "models", "people");

function bytes(name: string): ArrayBuffer {
  const file = readFileSync(join(FOLDER, name));
  return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
}

/** Rangka dan klip yang sama dengan yang dipakai game, tanpa tekstur. */
export async function readPerson(id: string, sex: Sex, own = false): Promise<PersonModel> {
  const { scene } = await new GLTFLoader().parseAsync(bytes(`${id}.glb`), "");
  const joint = (name: string) => scene.getObjectByName(name)!;
  const legs = joint("LCalf").position.length() + joint("LFoot").position.length();
  const motions = { ...new MotionLibrary(bytes("clips.bin")).for(sex, legs), ...(own ? new MotionLibrary(bytes("clips-player.bin")).for(sex, legs) : {}) };
  const steps = own ? readSteps(scene, motions) : [];
  return { scene: scene as THREE.Group, motions, gait: readGait(scene, motions), steps };
}
