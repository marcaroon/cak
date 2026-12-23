import * as THREE from "three";
import type { CityLight } from "./CityLight";
import { FACADE, LIT, SURFACE } from "./layers";
import { createFacadeTexture, createFoliageTexture, createStreetSignAtlas, createSurfaceTexture, type StreetSignAtlas } from "./textures";

const VERTEX_HEAD = /* glsl */ `
attribute vec4 tint;
varying vec2 vLayerUv;
varying vec3 vTint;
varying vec3 vSurfacePos;
flat varying float vLayer;
flat varying float vOpen;
`;

const VERTEX_BODY = /* glsl */ `
vLayerUv = uv;
vTint = pow(tint.rgb, vec3(2.2));
vLayer = floor(tint.a * 255.0 + 0.5);
vOpen = step(${LIT}.0, vLayer);
vLayer -= vOpen * ${LIT}.0;
vSurfacePos = (modelMatrix * vec4(position, 1.0)).xyz;
`;

const FRAGMENT_HEAD = /* glsl */ `
uniform sampler2DArray uLayers;
varying vec2 vLayerUv;
varying vec3 vTint;
varying vec3 vSurfacePos;
flat varying float vLayer;
flat varying float vOpen;
float hash21(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float valueNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
}
`;

const SURFACE_COLOR = /* glsl */ `
vec4 texel = texture(uLayers, vec3(vLayerUv, vLayer));
float macro = valueNoise(vSurfacePos.xz * 0.055) * 0.6 + valueNoise(vSurfacePos.xz * 0.31) * 0.4;
diffuseColor.rgb = texel.rgb * vTint * mix(0.8, 1.16, macro);
if (vLayer == ${SURFACE.asphalt}.0) {
  // Tambalan galian dan tutup lubang got, disebar acak tanpa pengulangan ubin.
  vec2 plot = floor(vSurfacePos.xz / 13.0);
  float lot = hash21(plot + 1.3);
  vec2 q = fract(vSurfacePos.xz / 13.0) - 0.5 - (vec2(hash21(plot + 4.1), hash21(plot + 8.9)) - 0.5) * 0.5;
  float lean = lot * 6.283;
  q = mat2(cos(lean), sin(lean), -sin(lean), cos(lean)) * q * 13.0;
  vec2 halfSize = vec2(0.5 + 1.5 * fract(lot * 7.0), 0.35 + 0.6 * fract(lot * 13.0));
  vec2 inset = halfSize - abs(q);
  float patched = step(lot, 0.42) * smoothstep(0.0, 0.03, min(inset.x, inset.y));
  float seam = step(lot, 0.42) * smoothstep(0.07, 0.0, abs(min(inset.x, inset.y))) * step(-0.07, min(inset.x, inset.y));
  diffuseColor.rgb *= mix(1.0, 0.74, patched) * (1.0 - 0.35 * seam);
  float lid = length(q);
  if (lot > 0.88 && lid < 0.42) {
    float bars = step(0.5, fract((q.x + q.y) * 9.0)) * step(0.5, fract((q.x - q.y) * 9.0));
    diffuseColor.rgb = lid > 0.36 ? vec3(0.028) : mix(vec3(0.075, 0.068, 0.06), vec3(0.03), bars);
  }
}
// Aspal basah: lebih gelap, dengan genangan di cekungan yang memantulkan langit.
float wetUp = uWet * smoothstep(0.6, 0.95, dot(normalize(vNormal), viewMatrix[1].xyz));
float soft = vLayer == ${SURFACE.grass}.0 ? 0.25 : vLayer == ${SURFACE.ground}.0 ? 0.6 : 1.0;
mat2 turn = mat2(0.8, 0.6, -0.6, 0.8);
vec2 pp = turn * vSurfacePos.xz;
float hollow = valueNoise(pp * 0.17 + 5.0) * 0.55 + valueNoise(turn * pp * 0.43) * 0.28 + valueNoise(pp * 1.3) * 0.17;
float puddle = smoothstep(0.44, 0.76, hollow + uWet * 0.06) * wetUp * soft;
diffuseColor.rgb *= mix(1.0, mix(0.62, 0.42, puddle), wetUp);
`;

const RIPPLE = /* glsl */ `
vec2 ripple(vec2 p) {
  vec2 cell = floor(p);
  float life = fract(uClock * 1.4 + hash21(cell));
  vec2 d = fract(p) - 0.5 - (vec2(hash21(cell + 7.1), hash21(cell + 3.3)) - 0.5) * 0.4;
  float r = length(d);
  float front = r - life * 0.42;
  return d / max(r, 0.001) * sin(front * 46.0) * smoothstep(0.08, 0.0, abs(front)) * (1.0 - life);
}
`;

/** Riak tetes hujan pada genangan, hanya di dekat kamera. */
const SURFACE_NORMAL = /* glsl */ `
#include <normal_fragment_maps>
{
  // Butiran aspal dan nat ubin ikut menangkap cahaya miring di dekat kamera.
  float grainFade = (1.0 - smoothstep(4.0, 20.0, length(vViewPosition))) * (1.0 - 0.8 * wetUp);
  if (grainFade > 0.01) {
    float height = texel.r + texel.g;
    vec3 sx = dFdx(vSurfacePos), sy = dFdy(vSurfacePos);
    vec3 up = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
    vec3 r1 = cross(sy, up), r2 = cross(up, sx);
    float det = dot(sx, r1);
    vec3 slope = sign(det) * (dFdx(height) * r1 + dFdy(height) * r2);
    vec3 bent = normalize(abs(det) * up - slope * 0.012 * grainFade);
    normal = normalize((viewMatrix * vec4(bent, 0.0)).xyz);
  }
}
if (uRain * wetUp > 0.01) {
  float close = 1.0 - smoothstep(12.0, 26.0, length(vViewPosition));
  vec2 drop = (ripple(vSurfacePos.xz * 2.3) + ripple(vSurfacePos.xz * 3.1 + 11.7)) * close * wetUp * mix(0.05, 0.3, puddle) * smoothstep(0.0, 0.4, uRain);
  normal = normalize(normal + (viewMatrix * vec4(drop.x, 0.0, drop.y, 0.0)).xyz);
}
`;

/** Cahaya lampu kota memanjang di aspal basah ke arah mata. */
const SURFACE_SHINE = /* glsl */ `
#include <lights_fragment_end>
if (uNight * wetUp > 0.002) {
  vec3 toEye = cameraPosition - vSurfacePos;
  vec2 away = -normalize(toEye.xz + 0.0001);
  vec3 streak = poolAt(vSurfacePos.xz + away * 5.0).rgb * 0.55 + poolAt(vSurfacePos.xz + away * 12.0).rgb * 0.45;
  float graze = pow(1.0 - clamp(toEye.y / max(length(toEye), 0.01), 0.0, 1.0), 3.0);
  reflectedLight.directSpecular += streak * uNight * wetUp * soft * mix(0.05, 0.22, puddle) * graze;
}
// Separuh langit di jalan kota tertutup gedung, jadi pantulannya tidak seterang langit terbuka.
reflectedLight.indirectSpecular *= mix(1.0, 0.5, wetUp);
`;

const FACADE_COLOR = /* glsl */ `
vec4 texel = texture(uLayers, vec3(vLayerUv, vLayer));
float paint = clamp(texel.a * 2.0 - 1.0, 0.0, 1.0);
float glass = clamp(1.0 - texel.a * 2.0, 0.0, 1.0);
float pane = hash21(floor(vLayerUv) + floor(vSurfacePos.xz * 0.02) * 7.0);
vec3 glassColor = texel.rgb * mix(0.55, 1.5, pane);
glassColor = mix(glassColor, vec3(0.34, 0.31, 0.25), step(0.74, pane) * 0.55);
diffuseColor.rgb = mix(texel.rgb, glassColor, glass) * mix(vec3(1.0), vTint, paint);
// Kusam tipis yang tidak berulang per ubin, lebih pekat di dekat atap.
float grime = valueNoise(vec2(dot(vSurfacePos.xz, vec2(0.7, 0.7)), vSurfacePos.y * 0.35)) * 0.6 + valueNoise(vSurfacePos.xz * 0.9 + vSurfacePos.y * vec2(0.15, 0.1)) * 0.4;
diffuseColor.rgb *= mix(0.87, 1.05, grime);
`;

/** Malam: jendela menyala acak, isi toko yang buka terlihat, dan papan nama berpendar. */
const FACADE_GLOW = /* glsl */ `
#include <emissivemap_fragment>
if (uNight > 0.002) {
  float fine = vLayer == ${FACADE.curtain}.0 || vLayer == ${FACADE.strip}.0 ? 3.0 : 1.0;
  vec2 cell = floor(vLayerUv * fine) + floor(vSurfacePos.xz * 0.02) * 7.0;
  float chance = hash21(cell + 3.7);
  float kind = hash21(cell * 1.7 + 9.1);
  vec3 bulb = kind < 0.6 ? vec3(1.0, 0.66, 0.34) : kind < 0.84 ? vec3(1.0, 0.86, 0.66) : vec3(0.74, 0.9, 1.0);
  // Ruang di balik kaca: plafon terang, siluet perabot di bawah.
  vec2 inside = fract(vLayerUv);
  float shelf = 0.14 + 0.34 * hash21(vec2(floor(vLayerUv.x * 6.0) + chance * 40.0, floor(vLayerUv.y)));
  float room = mix(0.3, 1.0, smoothstep(shelf - 0.02, shelf + 0.02, inside.y)) * mix(0.5, 1.1, inside.y) * (0.75 + 0.25 * valueNoise(vLayerUv * vec2(9.0, 5.0) + chance * 40.0));
  if (vLayer >= ${FACADE.sign}.0) totalEmissiveRadiance += texel.rgb * vOpen * uNight * 0.95;
  else if (vOpen > 0.5) totalEmissiveRadiance += (texel.rgb * (1.0 - paint) * 1.9 + bulb * glass * room * 0.42) * vec3(1.0, 0.88, 0.7) * uNight;
  else totalEmissiveRadiance += bulb * glass * room * step(1.0 - uLit, chance) * (0.3 + 0.7 * fract(chance * 17.0)) * uNight * 0.62;
}
`;

/** Material standar yang mengambil warna dari texture array berdasarkan atribut `tint`. */
function layeredMaterial(kind: "surface" | "facade", map: THREE.DataArrayTexture): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLayers = { value: map };
    shader.vertexShader = (VERTEX_HEAD + shader.vertexShader).replace("#include <begin_vertex>", `#include <begin_vertex>\n${VERTEX_BODY}`);
    if (kind === "surface") {
      // Marka sedikit didekatkan ke kamera agar tidak berkedip dengan aspal di kejauhan.
      shader.vertexShader = shader.vertexShader.replace(
        "#include <project_vertex>",
        `#include <project_vertex>\nif (vLayer == ${SURFACE.marking}.0) gl_Position.z -= 4e-6 * gl_Position.w;`,
      );
    }
    shader.fragmentShader = (FRAGMENT_HEAD + (kind === "surface" ? RIPPLE : "") + shader.fragmentShader)
      .replace("#include <normal_fragment_maps>", kind === "surface" ? SURFACE_NORMAL : "#include <normal_fragment_maps>")
      .replace("#include <lights_fragment_end>", kind === "surface" ? SURFACE_SHINE : "#include <lights_fragment_end>")
      .replace("#include <emissivemap_fragment>", kind === "facade" ? FACADE_GLOW : "#include <emissivemap_fragment>")
      .replace("#include <map_fragment>", kind === "surface" ? SURFACE_COLOR : FACADE_COLOR)
      .replace("#include <roughnessmap_fragment>", `float roughnessFactor = ${kind === "surface" ? "mix(texel.a, mix(0.42, 0.045, puddle), wetUp * soft)" : "mix(0.86, 0.14, glass)"};`)
      .replace("#include <metalnessmap_fragment>", `float metalnessFactor = ${kind === "surface" ? "0.0" : "glass * 0.35"};`);
  };
  material.customProgramCacheKey = () => `layered-${kind}`;
  return material;
}

function foliageMaterial(kind: "shade" | "tabebuya" | "palm", time: { value: number }): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ map: createFoliageTexture(kind), alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = `uniform float uTime;\n${shader.vertexShader}`.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
      float swayPhase = instanceMatrix[3][0] * 0.35 + instanceMatrix[3][2] * 0.21;
      float swayAmount = smoothstep(2.0, 9.0, position.y) * 0.09;
      transformed.x += sin(uTime * 1.3 + swayPhase + position.y * 0.4) * swayAmount;
      transformed.z += cos(uTime * 1.05 + swayPhase * 1.7 + position.x * 0.5) * swayAmount;
      #endif`,
    );
    // Normal kanopi dibuat membulat; jangan dibalik untuk sisi belakang daun.
    shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;");
  };
  material.customProgramCacheKey = () => "foliage";
  return material;
}

function waterMaterial(time: { value: number }): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ color: "#4a4b30", roughness: 0.2, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = `varying vec3 vWaterPos;\n${shader.vertexShader}`.replace("#include <begin_vertex>", "#include <begin_vertex>\nvWaterPos = (modelMatrix * vec4(position, 1.0)).xyz;");
    shader.fragmentShader = `uniform float uTime;\nvarying vec3 vWaterPos;\n${shader.fragmentShader}`.replace(
      "#include <normal_fragment_begin>",
      `vec2 wp = vWaterPos.xz;
      vec3 ripple = normalize(vec3(
        sin(wp.x * 1.7 + wp.y * 0.9 + uTime * 0.9) * 0.035 + sin(wp.x * 4.3 - wp.y * 3.1 + uTime * 1.6) * 0.02,
        1.0,
        cos(wp.y * 1.9 - wp.x * 0.7 + uTime * 0.7) * 0.035 + cos(wp.y * 5.1 + wp.x * 2.3 + uTime * 1.9) * 0.02));
      vec3 normal = normalize((viewMatrix * vec4(ripple, 0.0)).xyz);
      vec3 nonPerturbedNormal = normal;`,
    ).replace(
      "#include <lights_fragment_end>",
      // Air Kali Mas keruh, jadi pantulan langitnya jauh lebih lemah daripada air jernih.
      "#include <lights_fragment_end>\nreflectedLight.indirectSpecular *= 0.3;",
    );
  };
  material.customProgramCacheKey = () => "water";
  return material;
}

export interface WorldMaterials {
  surface: THREE.MeshStandardMaterial;
  facade: THREE.MeshStandardMaterial;
  water: THREE.MeshStandardMaterial;
  /** Berurutan sesuai jenis pohon di berkas chunk. */
  trees: THREE.MeshLambertMaterial[];
  lamp: THREE.MeshStandardMaterial;
  street: THREE.MeshStandardMaterial;
  signs: StreetSignAtlas;
  time: { value: number };
  dispose(): void;
}

export function createWorldMaterials(streetNames: string[], anisotropy: number, city: CityLight): WorldMaterials {
  const time = { value: 0 };
  const surfaceMap = createSurfaceTexture(anisotropy);
  const facadeMap = createFacadeTexture(anisotropy);
  const signs = createStreetSignAtlas(streetNames, anisotropy);
  const materials = {
    surface: layeredMaterial("surface", surfaceMap),
    facade: layeredMaterial("facade", facadeMap),
    water: waterMaterial(time),
    trees: [foliageMaterial("shade", time), foliageMaterial("tabebuya", time), foliageMaterial("palm", time)],
    lamp: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.2 }),
    street: new THREE.MeshStandardMaterial({ map: signs.texture, roughness: 0.6, emissive: "#ffffff", emissiveMap: signs.texture, emissiveIntensity: 0.12 }),
  };
  for (const m of [materials.surface, materials.facade, materials.water, ...materials.trees, materials.lamp, materials.street]) city.apply(m);
  return {
    ...materials,
    signs,
    time,
    dispose() {
      for (const m of [materials.surface, materials.facade, materials.water, materials.lamp, materials.street, ...materials.trees]) m.dispose();
      for (const t of [surfaceMap, facadeMap, signs.texture, ...materials.trees.map((m) => m.map)]) t?.dispose();
    },
  };
}
