import * as THREE from "three";
import { MOST_DENTS, type Dent } from "../vehicle/Damage";

/** Penyok dalam koordinat satu mesh: letak dan jari-jari, lalu arah dorongan mendatar dan kedalamannya. */
export interface DentUniforms {
  uDents: { value: number };
  uDentSpot: { value: THREE.Vector4[] };
  uDentPush: { value: THREE.Vector3[] };
}

export const dentUniforms = (): DentUniforms => ({
  uDents: { value: 0 },
  uDentSpot: { value: Array.from({ length: MOST_DENTS }, () => new THREE.Vector4()) },
  uDentPush: { value: Array.from({ length: MOST_DENTS }, () => new THREE.Vector3()) },
});

/**
 * Lekukan digambar per piksel, karena panel pintu hanya beberapa segitiga.
 * `sink` adalah dalamnya lekukan dalam meter dan `scar` tebalnya goresan.
 */
export const DENT_HEAD = /* glsl */ `
float dentGrain(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec4 h = fract(sin(vec4(dot(i, vec2(12.99, 78.23)), dot(i + vec2(1.0, 0.0), vec2(12.99, 78.23)), dot(i + vec2(0.0, 1.0), vec2(12.99, 78.23)), dot(i + vec2(1.0), vec2(12.99, 78.23)))) * 43758.5453);
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}
void dentAt(vec3 p, vec4 spot, vec3 push, inout float sink, inout float scar) {
  vec3 d = p - spot.xyz;
  float q = dot(d, d) / (spot.w * spot.w);
  if (q >= 1.0) return;
  float w = (1.0 - q) * (1.0 - q);
  // Sumbu mendatar mengikuti bodi, lalu digoyang supaya lipatannya tidak berbaris rapi.
  vec2 salt = spot.xz * 3.7;
  vec2 s = vec2(d.x * push.y - d.z * push.x, d.y);
  s += 0.09 * vec2(dentGrain(s * 5.0 + salt), dentGrain(s.yx * 5.0 - salt)) - 0.045;
  // Pelat yang remuk: cekungan lebar dengan beberapa bubungan tajam.
  vec2 t = mat2(0.82, 0.57, -0.57, 0.82) * s;
  float fold = abs(dentGrain(t * vec2(3.2, 5.5) + salt) * 2.0 - 1.0);
  float crease = abs(dentGrain(t.yx * vec2(8.0, 5.0) + salt.yx) * 2.0 - 1.0);
  sink += push.z * w * (0.6 + 0.8 * fold + 0.28 * crease);
  // Goresan halus di bercak yang bergesekan, dan cat yang rontok sampai cat dasarnya.
  float rub = smoothstep(0.5, 0.8, dentGrain(s * vec2(3.0, 7.0) + salt.yx) + w * 0.2);
  float line = dentGrain(vec2(s.x * 2.0 + s.y * 22.0, s.y * 260.0 + s.x * 30.0) + salt);
  float chip = smoothstep(0.86, 0.9, dentGrain(t * vec2(13.0, 21.0) + salt) * 0.8 + dentGrain(t * 47.0) * 0.2 + w * 0.12);
  scar = max(scar, max(rub * smoothstep(0.62, 0.9, line) * 0.75, chip) * min(1.0, push.z * 14.0) * smoothstep(0.04, 0.4, w));
}
vec3 dentNormal(vec3 at, vec3 n, float sink, float face) {
  vec3 sx = dFdx(at);
  vec3 sy = dFdy(at);
  vec3 r1 = cross(sy, n);
  vec3 r2 = cross(n, sx);
  float det = dot(sx, r1) * face;
  return normalize(abs(det) * n + sign(det) * (dFdx(sink) * r1 + dFdy(sink) * r2));
}
`;

/** Cat terkelupas sampai cat dasar abu-abu, dan logam di goresan paling dalam. */
export const DENT_SCAR = /* glsl */ `
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.05), vec3(0.24, 0.245, 0.25), smoothstep(0.3, 0.85, scar)), scar * 0.8);
  roughnessFactor = mix(roughnessFactor, 0.72, max(scar, min(0.5, sink * 6.0)));
`;

/** Lampu dan pelat nomor lebih kaku supaya tidak tertelan bodi; bagian dalam mundur lebih jauh supaya tidak menembusnya. */
const GIVE: Record<string, number> = { paint: 0.6, glass: 0.6, interior: 1.2 };
const STIFF = 0.15;
/** Benda kaku bergerak serempak per petak seukuran pelat nomor, supaya tulisannya tidak tenggelam di pelatnya. */
const TILE = { across: 0.56, up: 0.25 };
const snap = (v: number, size: number) => Math.round(v / size) * size;

/** Bagian mesh yang ikut penyok. `origin` adalah letak mesh di dalam model yang menghadap -Z. */
export interface Panel {
  mesh: THREE.Mesh;
  origin: THREE.Vector3;
  uniforms: DentUniforms | null;
}

const spot = new THREE.Vector3();

/** Tekan ulang permukaan dari bentuk aslinya. Geometri asli dipakai bersama, jadi hanya letak titiknya yang disalin. */
export function press(panel: Panel, source: THREE.BufferGeometry, dents: readonly Dent[]): void {
  const { mesh, origin, uniforms } = panel;
  if (uniforms) {
    uniforms.uDents.value = dents.length;
    dents.forEach((d, i) => {
      uniforms.uDentSpot.value[i].set(-d.x - origin.x, d.y - origin.y, -d.z - origin.z, d.radius);
      uniforms.uDentPush.value[i].set(-d.nx, -d.nz, d.depth);
    });
  }
  if (!dents.length) {
    if (mesh.geometry !== source) mesh.geometry.dispose();
    mesh.geometry = source;
    return;
  }
  const from = source.getAttribute("position");
  const give = GIVE[(mesh.material as THREE.Material).name] ?? STIFF;
  const rigid = give < 0.5;
  if (mesh.geometry === source) {
    const copy = new THREE.BufferGeometry();
    copy.setIndex(source.index);
    for (const [name, attribute] of Object.entries(source.attributes)) copy.setAttribute(name, name === "position" ? new THREE.Float32BufferAttribute(from.count * 3, 3) : attribute);
    copy.boundingSphere = source.boundingSphere;
    copy.boundingBox = source.boundingBox;
    copy.groups = source.groups;
    mesh.geometry = copy;
  }
  const to = mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < from.count; i++) {
    let [x, z] = [from.getX(i), from.getZ(i)];
    const y = from.getY(i);
    spot.set(-x - origin.x, y + origin.y, -z - origin.z);
    if (rigid) spot.set(snap(spot.x, TILE.across), snap(spot.y, TILE.up), spot.z);
    for (const d of dents) {
      const q = ((spot.x - d.x) ** 2 + (spot.y - d.y) ** 2 + (spot.z - d.z) ** 2) / (d.radius * d.radius);
      if (q >= 1) continue;
      const w = give * d.depth * (1 - q) * (1 - q);
      x -= d.nx * w;
      z -= d.nz * w;
    }
    to.setXYZ(i, x, y, z);
  }
  to.needsUpdate = true;
}
