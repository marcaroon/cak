import * as THREE from "three";
import { CITIZENS } from "./cast";
import type { Outfit } from "./routine";

/** Kotak pada gambar badan, simetris kiri dan kanan: jarak dari tengah, lalu tinggi dari atas. */
type Patch = readonly [d0: number, v0: number, d1: number, v1: number];
interface Cloth {
  top: readonly Patch[];
  bottom: readonly Patch[];
  /** Terang rata-rata kain aslinya; lipatannya dipertahankan terhadap angka ini. */
  tone: readonly [top: number, bottom: number];
  /** Benar bila ada kulit di dalam kotaknya, misalnya lengan pendek. */
  bare: boolean;
  /** Kulit dan rambut digelapkan sejauh ini, untuk model yang aslinya pucat. */
  tan?: number;
}

/** `hem` tepi bawah baju pada gambar; di bawahnya ada sepatu yang tidak ikut diwarnai. */
const man = (sleeve: number, hem: number, top: number, bottom: number, tan = 0): Cloth => ({ top: [[0, 0, 0.19, hem], [0, hem, 0.1, 1], [0.19, 0.42, 0.5, Math.min(0.66, sleeve)], [0.275, 0.42, 0.5, sleeve]], bottom: [[0.195, 0, 0.5, 0.46]], tone: [top, bottom], bare: true, tan });

/** Letak baju dan celana pada gambar tiap model. Model baru cukup ditambah satu baris; yang tidak tercantum tidak diwarnai. */
const CLOTH: Record<string, Cloth> = {
  m1: man(0.6, 0.83, 0.0165, 0.1153),
  m2: man(0.73, 0.84, 0.3252, 0.019),
  m3: man(0.86, 0.76, 0.06, 0.0281),
  m5: man(0.6, 0.85, 0.0223, 0.1017, 1),
  m6: man(0.86, 0.83, 0.0418, 0.0168),
  m7: man(0.84, 0.79, 0.0535, 0.0065, 0.8),
  f1: { top: [[0, 0, 0.17, 1], [0.17, 0.36, 0.5, 0.61]], bottom: [[0.17, 0.61, 0.5, 1]], tone: [0.1187, 0.0721], bare: false },
  f2: { top: [[0, 0, 0.2, 0.28], [0, 0.5, 0.2, 1]], bottom: [[0.2, 0.56, 0.5, 1]], tone: [0.0771, 0.0119], bare: true },
  f3: { top: [[0, 0, 0.17, 0.76]], bottom: [[0.17, 0.56, 0.5, 1]], tone: [0.1903, 0.0427], bare: true },
  f5: { top: [[0, 0, 0.2, 0.75], [0.2, 0.28, 0.5, 0.52]], bottom: [[0.2, 0.55, 0.5, 1]], tone: [0.37, 0.0565], bare: false, tan: 0.5 },
  f6: { top: [[0, 0, 0.17, 0.78], [0.17, 0.28, 0.5, 0.51]], bottom: [[0.2, 0.51, 0.5, 0.77], [0, 0.85, 0.22, 1]], tone: [0.455, 0.0275], bare: true, tan: 0.7 },
};

export interface Dress {
  top: string | null;
  bottom: string | null;
  /** Warna motif batik di atas warna bajunya. */
  weave: string | null;
}

const pick = <T,>(list: readonly T[], id: number, salt: number): T => list[Math.floor(((id * 0.6180339887 + salt * 0.377) % 1) * list.length)];
const SHIRTS = ["#e8e6df", "#3d5a80", "#7d2f35", "#2f5d50", "#d9a441", "#23262b", "#b86b4b", "#8fa3b0", "#5b4a72"];
const TROUSERS = ["#22262d", "#33425a", "#5a5146", "#2f2f31"];
const BATIK: readonly [string, string][] = [["#6b3f22", "#d8b37a"], ["#1f3350", "#c9b48a"], ["#7a2326", "#e0bd78"], ["#24483a", "#d6c08a"]];

/** Pakaian menurut perannya. Pejalan biasa kadang memakai warna lain supaya orang kembar tidak mudah dikenali. */
export function dress(outfit: Outfit | null, id: number): Dress {
  const plain = (top: string | null, bottom: string | null): Dress => ({ top, bottom, weave: null });
  switch (outfit) {
    // Putih dengan bawahan merah, biru, atau abu-abu: SD, SMP, dan SMA.
    case "school": return plain("#f0f0ed", pick(["#8f1f26", "#262d42", "#262d42", "#7d8288", "#7d8288"], id, 1));
    case "koko": return plain(pick(["#efece2", "#dfe6e4", "#cfdccf", "#c9d3df"], id, 2), pick(["#2b2b30", "#23402f", "#3a2430"], id, 3));
    case "office": {
      if ((id * 0.7548776662) % 1 < 0.35) {
        const [top, weave] = pick(BATIK, id, 4);
        return { top, bottom: "#22242a", weave };
      }
      return plain(pick(["#eceff2", "#a9c0d8", "#c8ccd2", "#e3d9c6"], id, 5), pick(["#22242a", "#2b3444"], id, 6));
    }
    case "sweeper": return plain("#e4b01c", "#2b2f36");
    case "parking": return plain("#dd6420", "#25272c");
    case "guard": return plain("#c9b48a", "#3d2c20");
    case "ojek": return plain("#1c8447", null);
    case "sport": return plain(pick(["#d23b3b", "#2a6fc0", "#e8e8e8", "#e08a1e"], id, 7), "#1e2126");
    default: return (id * 0.569840291) % 1 < 0.6 ? plain(pick(SHIRTS, id, 8), id % 3 ? null : pick(TROUSERS, id, 9)) : plain(null, null);
  }
}

interface Dyes {
  uTopAt: { value: THREE.Vector4[] };
  uBottomAt: { value: THREE.Vector4[] };
  uTop: { value: THREE.Vector4 };
  uBottom: { value: THREE.Vector4 };
  uWeave: { value: THREE.Vector4 };
  uCloth: { value: THREE.Vector4 };
  uTan: { value: number };
}
const dyes = new WeakMap<THREE.Material, Dyes>();

const HEAD = `
uniform vec4 uTopAt[4];
uniform float uTan;
uniform vec4 uBottomAt[2];
uniform vec4 uTop, uBottom, uWeave, uCloth;
float clothIn(vec4 r, vec2 p) { vec2 a = step(r.xy, p) * step(p, r.zw); return a.x * a.y; }
vec3 dyed(vec3 cloth, vec3 color, float tone) {
  float s = clamp(dot(cloth, vec3(0.2126, 0.7152, 0.0722)) / tone, 0.3, 1.7);
  return color * (1.0 + (s - 1.0) * 0.65);
}
`;
const BODY = `
#include <map_fragment>
{
  vec2 cell = vec2(vMapUv.x * uCloth.z, vMapUv.y);
  if (uTan > 0.0) {
    vec3 s = diffuseColor.rgb + 0.0001;
    float flesh = smoothstep(1.2, 1.5, s.r / s.g) * (1.0 - smoothstep(3.6, 4.6, s.r / s.g)) * smoothstep(1.1, 1.4, s.g / s.b);
    // Di badan hanya tangannya; celana dan sepatu tidak berwarna kulit.
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.72, 0.62, 0.52), uTan * flesh);
  }
  if (cell.x < 1.0 && uTop.a + uBottom.a > 0.0) {
    vec2 p = vec2(abs(cell.x - 0.5), cell.y);
    vec3 c = diffuseColor.rgb + 0.0001;
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float skin = uCloth.w * smoothstep(1.35, 1.6, c.r / c.g) * (1.0 - smoothstep(3.2, 4.0, c.r / c.g)) * smoothstep(1.25, 1.5, c.g / c.b) * smoothstep(0.03, 0.07, lum);
    float top = max(clothIn(uTopAt[0], p), max(clothIn(uTopAt[1], p), max(clothIn(uTopAt[2], p), clothIn(uTopAt[3], p))));
    float bottom = max(clothIn(uBottomAt[0], p), clothIn(uBottomAt[1], p)) * (1.0 - top);
    // Motif kawung: bulatan yang saling memotong.
    vec2 k = cell * 135.0;
    float motif = smoothstep(0.15, 0.45, abs(cos(k.x) * cos(k.y))) * smoothstep(0.1, 0.35, abs(sin(k.x + k.y)));
    vec3 shirt = mix(uTop.rgb, uWeave.rgb, uWeave.a * motif * 0.7);
    diffuseColor.rgb = mix(diffuseColor.rgb, dyed(c, shirt, uCloth.x), top * uTop.a * (1.0 - skin));
    diffuseColor.rgb = mix(diffuseColor.rgb, dyed(c, uBottom.rgb, uCloth.y), bottom * uBottom.a * (1.0 - skin));
  }
}
`;

/** Bahan warga yang bajunya bisa diganti warna. Semua memakai satu shader; hanya angkanya yang berbeda. */
export function dyeable(material: THREE.MeshStandardMaterial, look: number): THREE.MeshStandardMaterial {
  const cloth = CLOTH[CITIZENS[look].id];
  const none: Patch = [2, 2, 2, 2];
  const at = (list: readonly Patch[] | undefined, n: number) => Array.from({ length: n }, (_, i) => new THREE.Vector4(...(list?.[i] ?? none)));
  const image = material.map?.image as { width: number; height: number } | undefined;
  const uniforms: Dyes = {
    uTopAt: { value: at(cloth?.top, 4) }, uBottomAt: { value: at(cloth?.bottom, 2) },
    uTop: { value: new THREE.Vector4() }, uBottom: { value: new THREE.Vector4() }, uWeave: { value: new THREE.Vector4() },
    uCloth: { value: new THREE.Vector4(cloth?.tone[0] ?? 1, cloth?.tone[1] ?? 1, image ? Math.round(image.width / image.height) : 3, cloth?.bare ? 1 : 0) }, uTan: { value: cloth?.tan ?? 0 },
  };
  dyes.set(material, uniforms);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = HEAD + shader.fragmentShader.replace("#include <map_fragment>", BODY);
  };
  material.customProgramCacheKey = () => "warga";
  return material;
}

const color = new THREE.Color();
export function wear(material: THREE.Material, { top, bottom, weave }: Dress): void {
  const u = dyes.get(material);
  if (!u) return;
  for (const [slot, hex] of [[u.uTop, top], [u.uBottom, bottom], [u.uWeave, weave]] as const) {
    if (hex) color.set(hex);
    slot.value.set(color.r, color.g, color.b, hex ? 1 : 0);
  }
}
