import * as THREE from "three";
import type { BuildingData } from "../geo/mapTypes";
import { describeFacade } from "./chunkGeometry";
import { FACADE } from "./layers";
import { meshAttributes } from "./meshAttributes";
import { MeshBuilder, WHITE, type MeshArrays } from "./meshBuilder";
import { publicLook } from "./publicForms";

const CM = 0.01;
/** Dinding dibuat sedikit lebih ke dalam daripada gedung aslinya, supaya gedung yang rinci selalu menutupinya. */
const SHRINK = 0.45;
/** Di bawah ini gedung jauh tertutup pohon, rumah, dan udara lembap. */
const FOOT = 9;

/**
 * Gedung tinggi seluruh peta dalam satu kali gambar, tetap terlihat di luar
 * jangkauan chunk. Jendelanya memakai lapisan dan jarak yang sama dengan gedung
 * rincinya, jadi peralihannya tidak melompat.
 */
export function buildDistantSkyline(buildings: readonly BuildingData[]): MeshArrays {
  const mesh = new MeshBuilder();
  for (const b of buildings) {
    const top = b.h * CM;
    const look = publicLook(b, describeFacade(b, top));
    const ground = Math.min(top, look.groundHeight);
    const rows = Math.max(1, b.s === 3 ? Math.round((top - ground) / 8) : b.l - 1);
    const foot = Math.max(FOOT, ground);
    const v0 = ((foot - ground) / (top - ground)) * rows;
    mesh.seed = b.k;
    let start = 0;
    for (const count of b.r) {
      for (let i = 0; i < count; i++) {
        const [p, q] = [(start + i) * 2, (start + ((i + 1) % count)) * 2];
        const [ax, az, bx, bz] = [b.v[p] * CM, b.v[p + 1] * CM, b.v[q] * CM, b.v[q + 1] * CM];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 0.8) continue;
        const [nx, nz] = [(bz - az) / len, -(bx - ax) / len];
        const [ox, oz] = [nx * SHRINK, nz * SHRINK];
        const bays = len < 1.4 ? 1 : Math.max(1, Math.round(len / look.bay));
        mesh.quad([bx - ox, foot, bz - oz], [ax - ox, foot, az - oz], [ax - ox, top - 0.3, az - oz], [bx - ox, top - 0.3, bz - oz], [nx, 0, nz], [0, v0, bays, rows], look.wall, len < 1.4 ? FACADE.blank : look.upper);
      }
      start += count;
    }
    const base = mesh.vertexCount;
    for (let i = 0; i < b.v.length; i += 2) mesh.vertex(b.v[i] * CM, top - 0.35, b.v[i + 1] * CM, 0, 1, 0, (b.v[i] * CM) / 4, (b.v[i + 1] * CM) / 4, WHITE, FACADE.roofFlat);
    for (let i = 0; i < b.i.length; i += 3) mesh.triangle(base + b.i[i], base + b.i[i + 1], base + b.i[i + 2]);
  }
  return mesh.build();
}

export function createDistantSkyline(buildings: readonly BuildingData[], material: THREE.Material): THREE.Mesh {
  const arrays = buildDistantSkyline(buildings);
  const geometry = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(meshAttributes(arrays))) geometry.setAttribute(name, attribute);
  geometry.setIndex(new THREE.BufferAttribute(arrays.index, 1));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "Garis langit";
  // Satu mesh untuk seluruh kota: selalu di dalam pandangan, dan tidak masuk peta bayangan.
  mesh.frustumCulled = false;
  return mesh;
}
