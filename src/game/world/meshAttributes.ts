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

/**
 * Lepas salinan di RAM begitu larik ini diunggah ke kartu grafis. Hanya untuk data
 * yang tidak pernah diubah atau dibaca lagi. Bila konteks WebGL hilang, halaman
 * dimuat ulang, jadi salinannya memang tidak diperlukan.
 */
export function uploadOnce<T extends THREE.BufferAttribute | THREE.InterleavedBufferAttribute>(attribute: T): T {
  if (attribute instanceof THREE.BufferAttribute) {
    attribute.onUpload(function (this: THREE.BufferAttribute) {
      this.array = this.array.slice(0, 0) as THREE.TypedArray;
    });
  }
  return attribute;
}
