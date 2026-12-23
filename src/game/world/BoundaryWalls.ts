import type RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { WALL_GROUPS } from "../core/collisionGroups";
import type { MapManifest } from "../geo/mapTypes";
import { FACADE } from "./layers";
import { MeshBuilder, type Rgb } from "./meshBuilder";

const ORANGE: Rgb = [226, 92, 28];
const CREAM: Rgb = [240, 236, 226];
const BLOCK = 2;
const CURTAIN_HEIGHT = 5;

/** Tepi wilayah yang bisa dimainkan: barier di jalan, dinding fisika, dan tirai peringatan saat didekati. */
export class BoundaryWalls {
  readonly group = new THREE.Group();
  private readonly colliders: RAPIER.Collider[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly curtain: THREE.ShaderMaterial;

  constructor(rapier: typeof RAPIER, private readonly world: RAPIER.World, manifest: MapManifest, facade: THREE.Material) {
    const { boundary, barriers } = manifest;
    const area = boundary.reduce((sum, [x, z], i) => {
      const [nx, nz] = boundary[(i + 1) % boundary.length];
      return sum + x * nz - nx * z;
    }, 0);
    const position: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    let s = 0;
    boundary.forEach(([ax, az], i) => {
      const [bx, bz] = boundary[(i + 1) % boundary.length];
      const len = Math.hypot(bx - ax, bz - az);
      const dx = (bx - ax) / len;
      const dz = (bz - az) / len;
      const out = area > 0 ? 1 : -1;
      const nx = dz * out;
      const nz = -dx * out;
      this.colliders.push(
        world.createCollider(
          rapier.ColliderDesc.cuboid(len / 2 + 1, 6, 0.5)
            .setTranslation((ax + bx) / 2 + nx * 0.5, 5, (az + bz) / 2 + nz * 0.5)
            .setRotation({ x: 0, y: Math.sin(Math.atan2(-dz, dx) / 2), z: 0, w: Math.cos(Math.atan2(-dz, dx) / 2) })
            .setCollisionGroups(WALL_GROUPS)
            .setFriction(0.1),
        ),
      );
      const base = position.length / 3;
      position.push(ax, 0, az, bx, 0, bz, bx, CURTAIN_HEIGHT, bz, ax, CURTAIN_HEIGHT, az);
      uv.push(s, 0, s + len, 0, s + len, CURTAIN_HEIGHT, s, CURTAIN_HEIGHT);
      index.push(base, base + 1, base + 2, base, base + 2, base + 3);
      s += len;
    });

    const blocks = new MeshBuilder();
    for (const [ax, az, bx, bz] of barriers) {
      const len = Math.hypot(bx - ax, bz - az);
      const count = Math.max(1, Math.floor(len / BLOCK));
      const dx = (bx - ax) / len;
      const dz = (bz - az) / len;
      for (let i = 0; i < count; i++) {
        const t = ((i + 0.5) / count) * len;
        const x = ax + dx * t;
        const z = az + dz * t;
        const color = i % 2 ? CREAM : ORANGE;
        blocks.box(x, 0.2, z, dx, dz, len / count / 2 - 0.05, 0.2, 0.3, color, FACADE.metal);
        blocks.box(x, 0.65, z, dx, dz, len / count / 2 - 0.12, 0.28, 0.14, color, FACADE.metal);
      }
    }
    const m = blocks.build();
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(m.position, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(m.normal, 4, true));
    g.setAttribute("uv", new THREE.BufferAttribute(m.uv, 2));
    g.setAttribute("tint", new THREE.BufferAttribute(m.tint, 4, true));
    g.setIndex(new THREE.BufferAttribute(m.index, 1));
    const wall = new THREE.Mesh(g, facade);
    wall.receiveShadow = true;

    const c = new THREE.BufferGeometry();
    c.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    c.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    c.setIndex(index);
    this.curtain = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { uCar: { value: new THREE.Vector3() } },
      vertexShader: "varying vec2 vUv; varying vec3 vPos; void main() { vUv = uv; vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `uniform vec3 uCar; varying vec2 vUv; varying vec3 vPos;
        void main() {
          float near = smoothstep(42.0, 6.0, distance(vPos.xz, uCar.xz));
          float stripe = smoothstep(0.46, 0.5, abs(fract((vUv.x + vUv.y) / 3.0) - 0.5) + 0.23);
          float fade = 1.0 - smoothstep(1.0, ${CURTAIN_HEIGHT}.0, vUv.y);
          gl_FragColor = vec4(1.0, 0.44, 0.12, near * fade * mix(0.08, 0.42, stripe));
        }`,
    });
    const curtain = new THREE.Mesh(c, this.curtain);
    curtain.frustumCulled = false;
    curtain.renderOrder = 4;
    this.geometries.push(g, c);
    this.group.add(wall, curtain);
  }

  update(x: number, y: number, z: number): void {
    this.curtain.uniforms.uCar.value.set(x, y, z);
  }

  dispose(): void {
    for (const c of this.colliders) this.world.removeCollider(c, false);
    for (const g of this.geometries) g.dispose();
    this.curtain.dispose();
  }
}
