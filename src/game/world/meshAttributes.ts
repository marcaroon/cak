import * as THREE from "three";
import type { MeshArrays } from "./meshBuilder";

/** Atribut GPU dari hasil MeshBuilder. Byte keempat normal dibaca shader sebagai `seed`. */
export function meshAttributes(m: MeshArrays): Record<string, THREE.BufferAttribute | THREE.InterleavedBufferAttribute> {
  const facing = new THREE.InterleavedBuffer(m.normal, 4);
  return {
    position: new THREE.BufferAttribute(m.position, 3),
    normal: new THREE.InterleavedBufferAttribute(facing, 3, 0, true),
    seed: new THREE.InterleavedBufferAttribute(facing, 1, 3, true),
    uv: new THREE.BufferAttribute(m.uv, 2),
    tint: new THREE.BufferAttribute(m.tint, 4, true),
  };
}
