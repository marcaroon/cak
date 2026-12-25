import * as THREE from "three";
import type { CityLight } from "./CityLight";
import { FACADE, LIT, SURFACE } from "./layers";
import { createCityTextures } from "./cityTextures";
import { facadePixels } from "./paintJobs";
import { createFoliageTexture, createStreetSignAtlas, type StreetSignAtlas } from "./textures";

const VERTEX_HEAD = /* glsl */ `
attribute vec4 tint;
attribute float seed;
flat varying vec3 vFace;
flat varying float vSeed;
varying vec2 vLayerUv;
varying vec3 vTint;
varying vec3 vSurfacePos;
flat varying float vLayer;
flat varying float vOpen;
`;

const VERTEX_BODY = /* glsl */ `
vLayerUv = uv;
vFace = normal;
vSeed = seed;
vTint = pow(tint.rgb, vec3(2.2));
vLayer = floor(tint.a * 255.0 + 0.5);
vOpen = step(${LIT}.0, vLayer);
vLayer -= vOpen * ${LIT}.0;
vSurfacePos = (modelMatrix * vec4(position, 1.0)).xyz;
`;

const FRAGMENT_HEAD = /* glsl */ `
uniform sampler2DArray uLayers;
uniform sampler2D uNoise;
flat varying vec3 vFace;
flat varying float vSeed;
varying vec2 vLayerUv;
varying vec3 vTint;
varying vec3 vSurfacePos;
flat varying float vLayer;
flat varying float vOpen;
float hash21(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
// Relief semu dari terang-gelap tekstur, supaya nat, bilah, dan kusen menangkap cahaya miring.
vec3 bumped(vec3 normal, float height, float amount) {
  vec3 sx = dFdx(vSurfacePos), sy = dFdy(vSurfacePos);
  vec3 up = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
  vec3 r1 = cross(sy, up), r2 = cross(up, sx);
  float det = dot(sx, r1);
  vec3 slope = sign(det) * (dFdx(height) * r1 + dFdy(height) * r2);
  return normalize((viewMatrix * vec4(normalize(abs(det) * up - slope * amount), 0.0)).xyz);
}
`;

const SURFACE_COLOR = /* glsl */ `
vec4 texel = texture(uLayers, vec3(vLayerUv, vLayer));
float eyeFar = length(vViewPosition);
vec4 wide = texture(uNoise, vSurfacePos.xz / 74.0);
vec4 mid = texture(uNoise, vSurfacePos.zx / 13.0 + 0.37);
float macro = wide.r * 0.6 + mid.g * 0.4;
// Butiran halus di dekat kamera, tempat satu ubin tekstur terlalu kasar.
float closeUp = 1.0 - smoothstep(5.0, 26.0, eyeFar);
if (closeUp > 0.01) {
  vec4 fine = texture(uNoise, vSurfacePos.xz * 1.7);
  float grit = vLayer == ${SURFACE.asphalt}.0 ? texture(uNoise, vSurfacePos.zx * 6.3 + 0.21).b + texture(uNoise, vSurfacePos.xz * 14.0).g - 1.0 : 0.0;
  texel.rgb *= 1.0 + ((fine.b - 0.5) * 0.22 + grit * 0.36 * (1.0 - smoothstep(3.0, 14.0, eyeFar))) * closeUp;
}
diffuseColor.rgb = texel.rgb * vTint * mix(0.74, 1.2, macro);
// Ubin dan tanah pucat memantul berlebihan di bawah matahari tegak; aspal dan marka tetap.
if (vLayer == ${SURFACE.sidewalk}.0 || vLayer == ${SURFACE.paving}.0 || vLayer == ${SURFACE.yard}.0 || vLayer == ${SURFACE.ground}.0 || vLayer == ${SURFACE.concrete}.0) diffuseColor.rgb *= vec3(0.74, 0.725, 0.7);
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
  // Retak menjalar di bagian yang tua, dan noda oli serta debu yang mengumpul.
  float worn = smoothstep(0.5, 0.66, wide.g);
  float vein = abs(mid.r - 0.5) + abs(texture(uNoise, vSurfacePos.xz / 4.1).a - 0.5) * 0.35;
  diffuseColor.rgb *= 1.0 - 0.55 * worn * (1.0 - patched) * smoothstep(0.022, 0.004, vein) * (1.0 - smoothstep(18.0, 60.0, eyeFar));
  diffuseColor.rgb *= 1.0 - 0.17 * smoothstep(0.62, 0.8, mid.a);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.175, 0.14), 0.22 * smoothstep(0.52, 0.8, wide.a));
  float lid = length(q);
  if (lot > 0.88 && lid < 0.42) {
    float bars = step(0.5, fract((q.x + q.y) * 9.0)) * step(0.5, fract((q.x - q.y) * 9.0));
    diffuseColor.rgb = lid > 0.36 ? vec3(0.028) : mix(vec3(0.075, 0.068, 0.06), vec3(0.03), bars);
  }
} else if (vLayer == ${SURFACE.ground}.0) {
  // Halaman kota: tanah padat, bekas lantai semen, dan rumput liar di sela-selanya.
  float ragged = (mid.b - 0.5) * 0.16;
  vec3 slab = texture(uLayers, vec3(vSurfacePos.xz / 4.0, ${SURFACE.concrete}.0)).rgb * mix(0.46, 0.7, mid.g);
  float paved = smoothstep(0.47, 0.5, wide.b * 0.35 + wide.r * 0.65 + ragged);
  diffuseColor.rgb = mix(diffuseColor.rgb * vec3(0.8, 0.74, 0.66), slab, paved);
  vec3 weed = texture(uLayers, vec3(vSurfacePos.xz / 3.0, ${SURFACE.grass}.0)).rgb * mix(0.45, 0.8, mid.r);
  weed = mix(vec3(dot(weed, vec3(0.3, 0.6, 0.1))), weed, 0.72);
  float tuft = smoothstep(0.55, 0.62, mid.a * 0.6 + wide.g * 0.4 + ragged) * (1.0 - paved * 0.8);
  diffuseColor.rgb = mix(diffuseColor.rgb, weed, tuft);
  diffuseColor.rgb *= 1.0 - 0.3 * smoothstep(0.03, 0.0, abs(paved - 0.5) - 0.4) * paved;
} else if (vLayer == ${SURFACE.grass}.0) {
  // Rumput lapangan: hijau tua bercampur kekuningan, dengan bagian yang gundul terinjak.
  float lum = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
  diffuseColor.rgb = mix(vec3(lum), diffuseColor.rgb, 0.66) * mix(vec3(0.5, 0.56, 0.42), vec3(0.86, 0.76, 0.5), smoothstep(0.35, 0.7, wide.b * 0.6 + mid.r * 0.4));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.155, 0.1), 0.7 * smoothstep(0.62, 0.74, wide.g * 0.55 + mid.a * 0.45));
} else if (vLayer == ${SURFACE.yard}.0 || vLayer == ${SURFACE.sidewalk}.0 || vLayer == ${SURFACE.paving}.0) {
  // Lumut dan noda di sela ubin, ubin yang pernah diganti, serta tetesan oli.
  float grubby = smoothstep(0.5, 0.75, mid.r * 0.6 + wide.a * 0.4);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.66, 0.66, 0.58), grubby * 0.75);
  diffuseColor.rgb *= 1.0 - 0.35 * smoothstep(0.66, 0.74, mid.a);
}
// Aspal basah: lebih gelap, dengan genangan di cekungan yang memantulkan langit.
float facingUp = smoothstep(0.6, 0.95, dot(normalize(vNormal), viewMatrix[1].xyz));
float wetUp = uWet * facingUp;
float soft = vLayer == ${SURFACE.grass}.0 ? 0.25 : vLayer == ${SURFACE.ground}.0 ? 0.6 : 1.0;
float puddle = 0.0;
if (uPools * facingUp > 0.001) {
  vec2 pp = mat2(0.8, 0.6, -0.6, 0.8) * vSurfacePos.xz;
  float hollow = texture(uNoise, pp / 24.0 + 0.13).r * 0.62 + mid.a * 0.24 + texture(uNoise, pp / 9.0).g * 0.14;
  // Selama mengering, genangan menyusut ke cekungan terdalam dengan tepi yang tetap lembap.
  float shrink = (1.0 - uPools) * 0.17;
  puddle = smoothstep(0.47 + shrink, 0.66 + shrink * 0.6, hollow + uPools * 0.05) * facingUp * soft * smoothstep(0.0, 0.12, uPools);
  float rim = smoothstep(0.4 + shrink, 0.52 + shrink, hollow + uPools * 0.05) * soft * smoothstep(0.0, 0.2, uPools);
  diffuseColor.rgb *= mix(1.0, mix(0.62, 0.42, puddle), max(wetUp, facingUp * rim * 0.8));
  wetUp = max(wetUp, puddle);
}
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
    normal = bumped(normal, texel.r + texel.g, (vLayer == ${SURFACE.asphalt}.0 ? 0.006 : 0.012) * grainFade);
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

/**
 * Ruangan semu di balik kaca: sinar pandang diteruskan ke dalam kotak di belakang
 * dinding, lalu diwarnai dengan gambar isi ruangan. Tidak ada geometri tambahan.
 */
const ROOM = /* glsl */ `
vec4 roomAt(vec2 cell, vec3 ray, vec3 size, float kind, float lod) {
  vec3 d = ray / size;
  d.xy += vec2(d.x < 0.0 ? -1e-4 : 1e-4, d.y < 0.0 ? -1e-4 : 1e-4);
  vec3 reach = vec3((step(0.0, d.xy) - cell) / d.xy, 1.0 / max(d.z, 1e-3));
  float t = min(reach.z, min(reach.x, reach.y));
  vec3 at = vec3(cell, 0.0) + d * t;
  vec3 c;
  if (t == reach.z) c = textureLod(uLayers, vec3(at.xy, ${FACADE.inside}.0 + kind), lod).rgb;
  else if (t == reach.x) c = textureLod(uLayers, vec3(at.z * 0.96 + 0.02, at.y, ${FACADE.inside}.0 + kind), lod).rgb * 0.82;
  else if (d.y < 0.0) c = vec3(0.36, 0.31, 0.25) * (0.8 + 0.2 * step(0.04, fract(at.x * 8.0)) * step(0.04, fract(at.z * 8.0)));
  else c = mix(vec3(0.62, 0.6, 0.55), vec3(1.6, 1.5, 1.3), step(abs(at.x - 0.5), 0.17) * step(abs(at.z - 0.5), 0.035));
  return vec4(c, at.z);
}
`;

const FACADE_COLOR = /* glsl */ `
vec4 texel = texture(uLayers, vec3(vLayerUv, vLayer));
vec2 spread = fwidth(vLayerUv);
float paint = clamp(texel.a * 2.0 - 1.0, 0.0, 1.0);
float glass = clamp(1.0 - texel.a * 2.0, 0.0, 1.0);
vec3 toEye = cameraPosition - vSurfacePos;
float eyeFar = length(toEye);
bool upright = abs(vFace.y) < 0.3;
// Arah kanan bila dinding dilihat dari luar.
vec2 rightward = vec2(vFace.z, -vFace.x);
float along = dot(vSurfacePos.xz, rightward);
// Tiap gedung dicat pada tahun dan dengan kaleng yang berbeda.
vec3 coat = vec3(fract(vSeed * 31.0), fract(vSeed * 57.0), fract(vSeed * 83.0)) - 0.5;
vec3 plain = texel.rgb * mix(vec3(1.0), vTint * (1.0 + coat.x * 0.22 + coat.yzx * vec3(0.09, 0.05, 0.12)), paint);
// Kaca duduk lebih dalam daripada tembok: ambang atas dan kusen samping membayanginya.
float reveal = 0.0;
if (glass > 0.5 && upright && eyeFar < 90.0) {
  float lod = log2(max(1.0, max(spread.x, spread.y) * 512.0));
  float lintel = step(0.3, textureLod(uLayers, vec3(vLayerUv + vec2(0.0, 0.032), vLayer), lod).a);
  float jamb = step(0.3, textureLod(uLayers, vec3(vLayerUv - vec2(0.016, 0.0), vLayer), lod).a);
  reveal = max(lintel, jamb * 0.6) * (1.0 - smoothstep(45.0, 90.0, eyeFar));
}
bool homely = vLayer >= ${FACADE.homeDoor}.0 && vLayer < ${FACADE.plank}.0;
bool airy = vLayer == ${FACADE.warung}.0 || vLayer == ${FACADE.shutterHalf}.0 || vLayer == ${FACADE.arcade}.0 || vLayer == ${FACADE.garage}.0;
float glazed = airy ? 0.0 : glass;
vec3 room = vec3(0.0);
float roomDepth = 0.5;
vec2 cellId = floor(vLayerUv) + floor(vSeed * 97.0);
float habit = hash21(cellId + 2.7);
if (glass > 0.02 && upright && (vLayer < ${FACADE.metal}.0 || homely)) {
  bool office = vLayer == ${FACADE.lobby}.0 || vLayer == ${FACADE.strip}.0 || vLayer == ${FACADE.curtain}.0 || vLayer == ${FACADE.mallPanel}.0;
  bool shop = airy || vLayer == ${FACADE.shopGlass}.0;
  float kind = office ? 4.0
    : vLayer == ${FACADE.warung}.0 ? (habit < 0.6 ? 0.0 : 1.0)
    : vLayer == ${FACADE.shutterHalf}.0 ? (habit < 0.5 ? 5.0 : 0.0)
    : vLayer == ${FACADE.shopGlass}.0 ? (habit < 0.65 ? 2.0 : 0.0)
    : vLayer == ${FACADE.arcade}.0 ? (habit < 0.5 ? 1.0 : 2.0)
    : vLayer == ${FACADE.garage}.0 ? 5.0 : 3.0;
  vec3 size = shop ? vec3(4.0, 3.6, 4.4) : office ? vec3(3.6, 3.6, 5.0) : homely ? vec3(1.9, 1.8, 3.0) : vec3(3.3, 3.2, 3.4);
  vec2 cell = fract(vLayerUv);
  // Jauh dari kamera ruangan tinggal beberapa piksel, jadi cukup warnanya.
  float nearby = 1.0 - smoothstep(55.0, 80.0, eyeFar);
  room = vec3(0.3, 0.28, 0.25) * (0.7 + 0.6 * habit);
  if (nearby > 0.0) {
    vec3 ray = vec3(-dot(toEye.xz, rightward), -toEye.y, dot(toEye, vFace)) / eyeFar;
    vec4 seen = roomAt(cell, ray, size, kind, log2(max(1.0, max(spread.x, spread.y) * 512.0)));
    room = mix(room, seen.rgb, nearby);
    roomDepth = mix(0.5, seen.a, nearby);
  }
  if (kind == 3.0) {
    // Tirai: sebagian terbuka, sebagian tersibak, sebagian tertutup rapat.
    float slit = habit < 0.3 ? 1.0 : habit < 0.72 ? 0.05 + 0.2 * fract(habit * 9.0) : 0.0;
    float drape = step(slit, abs(cell.x - 0.5)) * step(0.0, 0.99 - slit);
    float tone = fract(habit * 17.0);
    vec3 cloth = tone < 0.4 ? vec3(0.8, 0.74, 0.6) : tone < 0.6 ? vec3(0.42, 0.52, 0.44) : tone < 0.78 ? vec3(0.62, 0.32, 0.27) : vec3(0.68, 0.72, 0.74);
    float folds = 0.8 + 0.2 * sin(cell.x * 95.0) * (1.0 - smoothstep(14.0, 40.0, eyeFar));
    room = mix(room, cloth * folds, drape);
    roomDepth = mix(roomDepth, 0.0, drape);
  } else if (office && vLayer != ${FACADE.lobby}.0) {
    float blind = step(0.86 - 0.5 * step(0.35, habit) * fract(habit * 7.0), cell.y);
    room = mix(room, vec3(0.66, 0.65, 0.6) * (0.86 + 0.14 * step(0.5, fract(cell.y * 60.0))), blind);
    roomDepth = mix(roomDepth, 0.0, blind);
  }
}
// Cuaca tropis: lelehan hujan, lembap di kaki tembok, dan plester yang lepas dari batanya.
if (upright) {
  vec4 patchy = texture(uNoise, vec2(along, vSurfacePos.y) / 23.0 + vSeed);
  vec4 runs = texture(uNoise, vec2(along / 3.1, vSurfacePos.y / 38.0) + vSeed * 3.0);
  float age = 0.35 + 0.65 * fract(vSeed * 13.0);
  float exposed = vLayer < ${FACADE.metal}.0 || vLayer == ${FACADE.brick}.0 || vLayer >= ${FACADE.homeDoor}.0 && vLayer < ${FACADE.notice}.0 ? 1.0 : 0.25;
  float runoff = smoothstep(0.5, 0.74, runs.g) * smoothstep(0.34, 0.62, patchy.r);
  float damp = smoothstep(1.5, 0.1, vSurfacePos.y - 0.45 * patchy.b) * smoothstep(0.3, 0.6, patchy.g);
  plain *= mix(vec3(1.0), vec3(0.56, 0.54, 0.48), runoff * age * 0.62 * exposed);
  plain *= mix(vec3(1.0), vec3(0.5, 0.52, 0.42), damp * 0.72 * exposed);
  plain *= mix(0.86, 1.07, patchy.a);
  if (vLayer == ${FACADE.blank}.0 && paint > 0.5) {
    float bare = smoothstep(0.0, 0.02, patchy.r + (texture(uNoise, vec2(along, vSurfacePos.y) / 5.0).b - 0.5) * 0.22 - mix(0.82, 0.69, age)) * step(0.45, age);
    vec3 brick = texture(uLayers, vec3(along / 2.0, vSurfacePos.y / 2.0, ${FACADE.brick}.0)).rgb;
    plain = mix(plain, mix(brick, vec3(0.3, 0.25, 0.2), 0.3) * 0.95, bare);
  }
} else if (vFace.y > 0.0) {
  // Atap: lumut dan genteng yang menghitam.
  vec4 moss = texture(uNoise, vSurfacePos.xz / 17.0 + vSeed);
  plain *= mix(vec3(0.62, 0.64, 0.55), vec3(1.08), smoothstep(0.32, 0.6, moss.r * 0.7 + moss.b * 0.3));
}
// Siang hari isi ruangan jauh lebih gelap daripada jalan di luarnya.
vec3 indoors = room * (airy ? mix(0.6, 0.2, roomDepth) : mix(0.62, 0.2, sqrt(roomDepth)) * mix(0.62, 1.0, uNight));
diffuseColor.rgb = mix(plain, indoors, glass) * (1.0 - 0.6 * reveal);
`;

/** Kaca memantul licin; dinding dan bilah pintu menangkap cahaya miring di dekat kamera. */
const FACADE_NORMAL = /* glsl */ `
#include <normal_fragment_maps>
{
  float relief = 1.0 - smoothstep(6.0, 30.0, eyeFar);
  if (relief > 0.01) normal = mix(bumped(normal, dot(texel.rgb, vec3(0.5)) * (1.0 - glass), 0.022 * relief), normal, glazed);
}
`;

/** Kaca jendela berlapis memantulkan langit dan gedung seberang lebih kuat daripada kaca polos. */
const FACADE_SHINE = /* glsl */ `
#include <lights_fragment_end>
reflectedLight.indirectSpecular *= mix(1.0, mix(3.4, 1.4, uNight), glazed) * (1.0 - 0.7 * reveal);
`;

/** Malam: jendela menyala acak, isi toko yang buka terlihat, dan papan nama berpendar. */
const FACADE_GLOW = /* glsl */ `
#include <emissivemap_fragment>
if (uNight > 0.002) {
  float chance = hash21(cellId * 1.3 + 3.7);
  float mood = hash21(cellId * 1.7 + 9.1);
  vec3 bulb = mood < 0.6 ? vec3(1.0, 0.66, 0.34) : mood < 0.84 ? vec3(1.0, 0.86, 0.66) : vec3(0.74, 0.9, 1.0);
  if (vLayer >= ${FACADE.sign}.0 && vLayer < ${FACADE.brick}.0 || vLayer >= ${FACADE.banner}.0 && !homely) totalEmissiveRadiance += texel.rgb * vOpen * uNight * 0.95;
  else if (vOpen > 0.5) totalEmissiveRadiance += mix(texel.rgb * (1.0 - paint) * 0.8, room * bulb * mix(1.5, 1.0, roomDepth), glass) * vec3(1.0, 0.9, 0.74) * uNight;
  else totalEmissiveRadiance += room * bulb * glass * step(1.0 - uLit, chance) * (0.3 + 0.7 * fract(chance * 17.0)) * uNight * 1.1;
}
`;

/** Material standar yang mengambil warna dari texture array berdasarkan atribut `tint`. */
function layeredMaterial(kind: "surface" | "facade", map: THREE.DataArrayTexture, noise: THREE.Texture): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLayers = { value: map };
    shader.uniforms.uNoise = { value: noise };
    shader.vertexShader = (VERTEX_HEAD + shader.vertexShader).replace("#include <begin_vertex>", `#include <begin_vertex>\n${VERTEX_BODY}`);
    if (kind === "surface") {
      // Marka sedikit didekatkan ke kamera agar tidak berkedip dengan aspal di kejauhan.
      shader.vertexShader = shader.vertexShader.replace(
        "#include <project_vertex>",
        `#include <project_vertex>\nif (vLayer == ${SURFACE.marking}.0 || vLayer == ${SURFACE.tactile}.0 || vLayer == ${SURFACE.lid}.0) gl_Position.z -= 4e-6 * gl_Position.w;\nelse if ((vLayer == ${SURFACE.concrete}.0 || vLayer == ${SURFACE.asphalt}.0) && position.y > 0.001 && position.y < 0.02) gl_Position.z -= 2e-6 * gl_Position.w;`,
      );
    }
    shader.fragmentShader = (FRAGMENT_HEAD + (kind === "surface" ? RIPPLE : ROOM) + shader.fragmentShader)
      .replace("#include <normal_fragment_maps>", kind === "surface" ? SURFACE_NORMAL : FACADE_NORMAL)
      .replace("#include <lights_fragment_end>", kind === "surface" ? SURFACE_SHINE : FACADE_SHINE)
      .replace("#include <emissivemap_fragment>", kind === "facade" ? FACADE_GLOW : "#include <emissivemap_fragment>")
      .replace("#include <map_fragment>", kind === "surface" ? SURFACE_COLOR : FACADE_COLOR)
      .replace("#include <roughnessmap_fragment>", `float roughnessFactor = ${kind === "surface" ? "mix(texel.a, mix(0.42, 0.045, puddle), wetUp * soft)" : "mix(0.86, 0.1, glazed)"};`)
      .replace("#include <metalnessmap_fragment>", `float metalnessFactor = ${kind === "surface" ? "0.0" : "glazed * 0.1"};`);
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
      // Tidak ada dua pohon yang hijaunya sama.
      float breed = fract(sin(swayPhase * 91.7) * 4375.5);
      vColor.rgb *= mix(vec3(0.74, 0.8, 0.72), vec3(1.08, 1.0, 0.86), breed);
      #endif`,
    );
    // Matahari di balik tajuk menembus daun.
    if (kind !== "palm") shader.fragmentShader = shader.fragmentShader.replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
    #if NUM_DIR_LIGHTS > 0
    float through = pow(max(dot(-geometryViewDir, directLight.direction), 0.0), 3.0) + 0.12;
    reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * vec3(1.05, 1.0, 0.45) * through * 0.4;
    #endif`);
    // Normal kanopi dibuat membulat; jangan dibalik untuk sisi belakang daun.
    shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;");
  };
  material.customProgramCacheKey = () => (kind === "palm" ? "foliage-palm" : "foliage");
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
  /** Derau empat kanal yang berulang mulus, untuk noda dan cuaca. */
  noise: THREE.Texture;
  /** Tekstur jalan dan dinding sudah selesai digambar. */
  ready: Promise<void>;
  dispose(): void;
}

/** `sharp` memakai tekstur dinding 512 px; tanpa itu 256 px untuk perangkat lemah. */
export function createWorldMaterials(streetNames: string[], anisotropy: number, city: CityLight, sharp = true): WorldMaterials {
  const time = { value: 0 };
  const painted = createCityTextures(anisotropy, facadePixels(sharp));
  const signs = createStreetSignAtlas(streetNames, anisotropy);
  const materials = {
    surface: layeredMaterial("surface", painted.surface, painted.noise),
    facade: layeredMaterial("facade", painted.facade, painted.noise),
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
    noise: painted.noise,
    ready: painted.ready,
    dispose() {
      for (const m of [materials.surface, materials.facade, materials.water, materials.lamp, materials.street, ...materials.trees]) m.dispose();
      for (const t of [painted, signs.texture, ...materials.trees.map((m) => m.map)]) t?.dispose();
    },
  };
}
