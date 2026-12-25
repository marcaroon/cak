import * as THREE from "three";
import type { MapManifest } from "../geo/mapTypes";
import type { CityLight } from "./CityLight";
import type { Visibility } from "./Visibility";

/** Gedung lebih jauh dari ini tidak masuk peta bayangan yang rinci; bayangannya datang dari SkyShade. */
const SHADOW_RANGE = 105;

export interface LandmarkModels {
  /** Satu berkas per gedung; kuncinya juga menjadi tempat yang bisa diceritakan warga. */
  landmarks: Record<string, THREE.Group>;
  /** Satu berkas berisi banyak fasad; nama simpul = kunci `manifest.facades`. */
  facades: THREE.Group;
}

interface Stand {
  object: THREE.Object3D;
  meshes: THREE.Mesh[];
  box: THREE.Box3;
}

/** Gedung khas yang dimodelkan satu per satu, ditaruh di atas denah OSM-nya. */
export class Landmarks {
  readonly group = new THREE.Group();
  readonly places: { id: string; box: THREE.Box3 }[] = [];
  /** Jumlah gedung khas yang digambar pada frame terakhir. */
  drawn = 0;
  private readonly stands: Stand[] = [];
  /**
   * Three memakai satu bahan bayangan untuk semua benda, dan shadernya bergantung pada
   * benda yang digambar sebelumnya. Dengan bahan sendiri, shader gedung khas selalu sama
   * dan sudah siap sejak pemuatan.
   */
  private readonly shade = new THREE.MeshDepthMaterial();

  constructor({ landmarks, facades }: LandmarkModels, private readonly manifest: Pick<MapManifest, "landmarks" | "facades" | "icons">, private readonly city: CityLight, private readonly noise: THREE.Texture | null = null) {
    for (const [id, model] of Object.entries(landmarks)) {
      const at = manifest.landmarks[id];
      if (at) this.places.push({ id, box: this.place(model.clone(), at) });
    }
    this.placeAll(facades, manifest.facades);
    this.dress(this.group);
  }

  /**
   * Tempat khas di luar Tunjungan, satu simpul per kunci `manifest.icons`. Berkasnya besar dan
   * letaknya jauh dari titik awal, jadi menyusul; `ready` menyusun shadernya sebelum terlihat.
   */
  async add(icons: THREE.Group, ready: (icons: THREE.Group) => Promise<void>): Promise<void> {
    this.dress(icons);
    await ready(icons);
    this.placeAll(icons, this.manifest.icons);
  }

  private placeAll(models: THREE.Group, places: Record<string, [number, number]>): void {
    for (const node of models.children) if (places[node.name]) this.place(node.clone(), places[node.name]);
  }

  private dress(buildings: THREE.Object3D): void {
    buildings.traverse((o) => {
      if (o instanceof THREE.Mesh) o.customDepthMaterial = this.shade;
    });
    finish(buildings, this.noise);
    this.city.apply(buildings);
  }

  private place(object: THREE.Object3D, [x, z]: [number, number]): THREE.Box3 {
    object.position.set(x, 0, z);
    const meshes: THREE.Mesh[] = [];
    object.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.castShadow = o.receiveShadow = true;
      meshes.push(o);
    });
    const box = new THREE.Box3().setFromObject(object);
    this.group.add(object);
    this.stands.push({ object, meshes, box });
    return box;
  }

  /** Dipanggil sesudah semua tembok chunk masuk ke `view`; `reach` 0 bila bayangan dimatikan. */
  cull(view: Visibility, x: number, z: number, reach: number): void {
    this.drawn = 0;
    for (const { object, meshes, box: { min, max } } of this.stands) {
      const seen = view.box(min.x, min.z, max.x, max.z, max.y);
      const casts = reach > 0 && Math.hypot(Math.max(min.x - x, 0, x - max.x), Math.max(min.z - z, 0, z - max.z)) < SHADOW_RANGE;
      object.visible = seen || casts;
      for (const m of meshes) m.castShadow = casts;
      if (seen) this.drawn++;
    }
  }
}

const NIGHT_GLASS = `#include <emissivemap_fragment>
if (uNight > 0.002) {
  vec3 p = cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz;
  vec2 cell = floor(vec2((p.x + p.z) / 2.9, p.y / 3.6));
  float chance = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5);
  totalEmissiveRadiance += vec3(1.0, 0.72, 0.4) * step(p.y < 4.0 ? 0.3 : 1.0 - uLit * 1.2, chance) * (0.3 + 0.4 * fract(chance * 13.0)) * uNight;
}`;
const NIGHT_LAMP = `#include <emissivemap_fragment>
totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.9, 0.74) * uNight * 1.1;`;

/** Bekas hujan, lumut, dan cat yang memudar; tanpa ini gedung khas tampak seperti maket baru. */
const WEATHER = `#include <roughnessmap_fragment>
{
  vec3 p = cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz;
  float level = step(0.7, abs(normalize(cross(dFdx(p), dFdy(p))).y));
  vec4 patchy = texture2D(uNoise, mix(vec2(p.x + p.z, p.y), p.xz, level) / 19.0);
  vec4 runs = texture2D(uNoise, vec2((p.x + p.z) / 2.7, p.y / 34.0));
  float grime = smoothstep(0.5, 0.76, runs.g) * smoothstep(0.32, 0.62, patchy.r) * (1.0 - level);
  float moss = level * smoothstep(0.42, 0.68, patchy.g * 0.6 + patchy.b * 0.4) * step(3.0, p.y);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.58, 0.55, 0.47), grime * 0.55);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.46, 0.47, 0.42), moss * 0.8);
  diffuseColor.rgb *= mix(0.82, 1.06, patchy.a);
}`;

/** Malam hari sebagian jendela menyala; bahan "lamp" (huruf, jam, lentera) menyala seluruhnya. */
function finish(buildings: THREE.Object3D, noise: THREE.Texture | null): void {
  const done = new Set<THREE.Material>();
  buildings.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.MeshStandardMaterial;
    const chunk = m.name === "glass" ? NIGHT_GLASS : m.name === "lamp" ? NIGHT_LAMP : null;
    if (done.has(m)) return;
    done.add(m);
    if (m.name === "glass") m.envMapIntensity = 1.6;
    m.onBeforeCompile = (shader) => {
      if (chunk) shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>", chunk);
      else if (noise) {
        shader.uniforms.uNoise = { value: noise };
        shader.fragmentShader = `uniform sampler2D uNoise;\n${shader.fragmentShader}`.replace("#include <roughnessmap_fragment>", WEATHER);
      }
    };
    m.customProgramCacheKey = () => `landmark-${chunk ? m.name : "wall"}`;
  });
}
