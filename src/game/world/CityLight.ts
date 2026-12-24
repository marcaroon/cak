import * as THREE from "three";
import { LAMP_BULBS, LAMP_POOLS } from "./layers";
import { SHADE_HEAD, SkyShade } from "./SkyShade";

const TEXELS = 512;
/** Lebar daerah yang diterangi, dalam meter. */
const SPAN = 420;
const CELL = SPAN / TEXELS;
const MOVING = 420;

/** Per jenis lampu di layers.ts: lampu jalan putih hangat, lentera keemasan, lampu jalan besar, dan lampu taman. */
export const LAMP_COLORS = [new THREE.Color(1, 0.74, 0.46), new THREE.Color(1, 0.64, 0.3), new THREE.Color(1, 0.8, 0.56), new THREE.Color(1, 0.76, 0.5)] as const;
export const SHOP_COLORS = [new THREE.Color(1, 0.78, 0.5), new THREE.Color(0.86, 0.94, 1), new THREE.Color(1, 0.6, 0.3)] as const;
const HEAD = new THREE.Color(1, 0.94, 0.82);
const TAIL = new THREE.Color(1, 0.06, 0.03);

/** Potongan shader bersama: cahaya lampu kota pada titik mana pun di dunia. */
export const CITY_HEAD = /* glsl */ `
uniform sampler2D uPool;
uniform vec3 uPoolArea;
uniform float uNight;
uniform float uWet;
uniform float uPools;
uniform float uRain;
uniform float uClock;
uniform float uLit;
vec4 poolAt(vec2 xz) {
  vec2 uv = (xz - uPoolArea.xy) * uPoolArea.z + 0.5;
  vec2 edge = smoothstep(vec2(0.5), vec2(0.43), abs(uv - 0.5));
  return texture2D(uPool, uv) * edge.x * edge.y;
}
`;

/** Titik di dunia dan keteduhannya, dihitung sekali sebelum pencahayaan. */
const CITY_PLACE = /* glsl */ `
vec3 cityP = cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz;
vec3 cityFace = (vec4(normal, 0.0) * viewMatrix).xyz;
vec4 cityShade = shadeAt(cityP, cityFace);
float cityDepth = shadeDepth(cityShade, cityP.y);
`;

/**
 * Bayangan matahari: peta bayangan yang rinci di dekat pemain, lalu peta teduh
 * untuk sisanya. Di dekat pemain peta teduh hanya dipakai jauh di dalam bayangan,
 * tempat gedung pembayangnya bisa berada di luar jangkauan peta bayangan.
 */
const CITY_SUN = /* glsl */ `
{
  float farLit = 1.0 - smoothstep(0.1, 1.2, cityDepth);
  #ifndef LAMBERT
  farLit *= treeShade(cityShade, cityP.y);
  #endif
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  vec2 rim = abs(vDirectionalShadowCoord[ 0 ].xy / vDirectionalShadowCoord[ 0 ].w - 0.5) * 2.0;
  farLit = mix(1.0 - smoothstep(2.0, 4.5, cityDepth), farLit, smoothstep(0.84, 0.98, max(rim.x, rim.y)));
  #endif
  directLight.color *= farLit;
}
RE_Direct(`;

const CITY_BODY = /* glsl */ `
#include <lights_fragment_end>
{
  // Sela gedung dan kaki tembok menerima lebih sedikit cahaya langit.
  float open = openness(cityShade, cityP.y);
  float nook = mix(0.72, 1.0, smoothstep(0.0, 0.55, cityP.y + abs(cityFace.y)));
  reflectedLight.indirectDiffuse *= mix(0.2, 1.0, open) * nook;
  reflectedLight.indirectSpecular *= mix(0.25, 1.0, smoothstep(0.05, 0.75, open));
  // Jalan yang tersorot matahari memantulkan cahaya hangat ke tembok dan badan di atasnya.
  float sunny = 1.0 - smoothstep(0.0, 2.0, cityDepth + cityP.y);
  reflectedLight.indirectDiffuse += uBounce * diffuseColor.rgb * sunny * (0.6 - 0.55 * cityFace.y) * exp(-cityP.y / 8.0);
}
if (uNight > 0.002) {
  vec4 pool = poolAt(cityP.xz) * uNight;
  float cityUp = dot(normal, viewMatrix[1].xyz);
  float under = 1.0 - smoothstep(4.0, 9.5, cityP.y);
  float low = 1.0 - smoothstep(0.8, 2.3, cityP.y);
  vec3 lampLight = pool.rgb * under * (0.56 + 0.44 * cityUp) + vec3(1.0, 0.93, 0.8) * pool.a * low * (0.8 - 0.25 * cityUp);
  #ifdef LAMBERT
  reflectedLight.directDiffuse += lampLight * diffuseColor.rgb;
  #else
  // Lampu jalan datang dari atas: sisi tegak bodi mengilap lebih banyak memantul daripada berpendar.
  reflectedLight.directDiffuse += lampLight * material.diffuseContribution * (material.metalness > 0.2 ? 0.62 : 1.0);
  #endif
}
`;

/** Udara lembap di kejauhan, dicampur sebelum kurva film supaya menyatu dengan cakrawala. */
const HAZE = /* glsl */ `
#ifdef USE_FOG
{
  // Warna udaranya diambil dari langit tepat di belakang benda, jadi gedung jauh larut tanpa garis tepi.
  vec3 ray = cityP - cameraPosition;
  float x = length(ray) / fogFar;
  // Puncak gedung tinggi tetap terbaca sebagai siluet jauh di atas atap kota.
  float aloft = smoothstep(16.0, 44.0, cityP.y);
  x = min(x, mix(1.0, 0.78 + 0.17 * smoothstep(1.0, 4.0, x), aloft));
  vec3 air = textureCube(uSkyCube, ray).rgb * uSkyGain;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, air, mix(x * x * x, x, uMist));
}
#endif
#include <tonemapping_fragment>
`;
const HAZE_HEAD = /* glsl */ `
uniform samplerCube uSkyCube;
uniform float uSkyGain;
uniform float uMist;
`;

const POOL_VERTEX = /* glsl */ `
uniform vec3 uArea;
attribute vec4 aPlace;
attribute vec3 aFace;
attribute vec4 aLight;
varying vec2 vQ;
varying vec4 vLight;
varying float vKind;
void main() {
  vQ = position.xy;
  vLight = aLight;
  vKind = aFace.z;
  vec2 along = aFace.xy;
  vec2 across = vec2(along.y, -along.x);
  vec2 at = aPlace.xy + across * position.x * aPlace.z + along * position.y * aPlace.w;
  gl_Position = vec4((at - uArea.xy) * uArea.z * 2.0, 0.0, 1.0);
}`;
const POOL_FRAGMENT = /* glsl */ `
varying vec2 vQ;
varying vec4 vLight;
varying float vKind;
void main() {
  float t = vQ.y * 0.5 + 0.5;
  if (vKind < 0.5) {
    float r = min(1.0, length(vQ));
    float f = 1.0 - r * r;
    gl_FragColor = vec4(vLight.rgb * f * f / (1.0 + 3.0 * r * r) * vLight.a, 0.0);
  } else if (vKind < 1.5) {
    float w = mix(0.24, 1.0, t);
    float f = smoothstep(w, w * 0.25, abs(vQ.x)) * smoothstep(0.0, 0.1, t) * pow(1.0 - t, 1.25);
    gl_FragColor = vec4(0.0, 0.0, 0.0, f * vLight.a);
  } else {
    float f = smoothstep(1.0, 0.45, abs(vQ.x)) * (1.0 - t) * (1.0 - t);
    gl_FragColor = vec4(vLight.rgb * f * vLight.a, 0.0);
  }
}`;

const GLOW_VERTEX = /* glsl */ `
uniform float uNight;
uniform float uWet;
uniform float uMirror;
uniform float uReach;
attribute vec4 aAt;
attribute vec4 aTone;
attribute vec2 aAim;
varying vec2 vQ;
varying vec3 vTone;
void main() {
  vQ = position.xy;
  vec3 c = aAt.xyz;
  vec3 toEye = cameraPosition - c;
  float far = length(toEye);
  float power = aTone.a * uNight * exp(-far / uReach);
  // Lampu kendaraan hanya terlihat dari arah sorotnya.
  if (dot(aAim, aAim) > 0.1) power *= smoothstep(-0.05, 0.75, dot(normalize(toEye.xz), aAim));
  float size = aAt.w * (1.0 + far * 0.007);
  vec4 clip;
  if (uMirror > 0.5) {
    // Bayangan cermin di aspal basah: memanjang tegak, dengan kedalaman titik pantulnya.
    vec4 view = viewMatrix * vec4(c.x, -c.y, c.z, 1.0);
    view.xy += position.xy * vec2(size * 0.62, size * 1.1 + c.y * 0.42);
    clip = projectionMatrix * view;
    // Titik jalan yang dilalui garis pandang ke sudut ini.
    vec3 ray = (vec4(view.xyz, 0.0) * viewMatrix).xyz;
    float k = (cameraPosition.y - 0.05) / max(0.05, -ray.y);
    vec4 at = projectionMatrix * viewMatrix * vec4(cameraPosition + ray * min(k, 1.0) * 0.99, 1.0);
    clip.z = at.z / at.w * clip.w;
    power *= uWet * 0.5 * smoothstep(0.55, 0.12, cameraPosition.y / max(1.0, far));
  } else {
    vec4 view = viewMatrix * vec4(c + normalize(toEye) * 0.35, 1.0);
    view.xy += position.xy * size;
    clip = projectionMatrix * view;
  }
  vTone = aTone.rgb * power;
  gl_Position = power < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : clip;
}`;
const GLOW_FRAGMENT = /* glsl */ `
uniform float uMirror;
varying vec2 vQ;
varying vec3 vTone;
void main() {
  float r = min(1.0, length(vQ));
  float f = uMirror > 0.5 ? pow(1.0 - r, 2.2) * 0.5 : exp(-r * r * 26.0) * 1.7 + pow(1.0 - r, 3.0) * 0.2;
  gl_FragColor = vec4(vTone * f, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/**
 * Kait asli tiap material. Disimpan di luar kelas karena material aset dipakai
 * lagi oleh kota berikutnya; tanpa ini potongan shader di atas terpasang dua kali.
 */
const hooks = new WeakMap<THREE.Material, { inner: THREE.Material["onBeforeCompile"]; key: string }>();
let made = 0;

/** Sisipkan bayangan kota pada cahaya matahari di potongan shader bawaan Three.js. */
function sunlit(chunk: string): string {
  const at = chunk.indexOf("getDirectionalLightInfo");
  return chunk.slice(0, at) + chunk.slice(at).replace("RE_Direct(", CITY_SUN);
}

/** Buffer instance yang diisi berurutan lalu diunggah sebagian. */
class Rows {
  readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly attributes: THREE.InstancedBufferAttribute[];
  count = 0;

  constructor(names: Record<string, number>, readonly capacity: number) {
    this.geometry.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    this.geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.attributes = Object.entries(names).map(([name, size]) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size).setUsage(THREE.DynamicDrawUsage);
      this.geometry.setAttribute(name, a);
      return a;
    });
    this.geometry.instanceCount = 0;
  }

  add(...values: number[]): void {
    if (this.count >= this.capacity) return;
    let i = 0;
    for (const a of this.attributes) {
      for (let k = 0; k < a.itemSize; k++) a.array[this.count * a.itemSize + k] = values[i++];
    }
    this.count++;
  }

  upload(): void {
    this.geometry.instanceCount = this.count;
    if (!this.count) return;
    for (const a of this.attributes) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.count * a.itemSize);
      a.needsUpdate = true;
    }
  }
}

const POOL_ROWS = { aPlace: 4, aFace: 3, aLight: 4 };
const GLOW_ROWS = { aAt: 4, aTone: 4, aAim: 2 };

/** Lampu tetap di satu chunk: lampu jalan serta muka toko yang buka. */
export interface FixedLights {
  origin: readonly [number, number];
  /** x, y, z, sudut, 1 per lampu; satu larik per jenis tiang. */
  lamps: readonly Float32Array[];
  /** x, z, arah x, arah z, lebar, warna per muka toko. */
  shops: Float32Array;
}

/**
 * Cahaya malam kota tanpa menambah sumber cahaya Three.js. Semua lampu dilukis
 * dari atas ke satu tekstur di sekitar pemain, lalu dibaca oleh setiap material.
 * Pendar lampunya sendiri digambar sebagai bidang aditif, sekaligus pantulannya
 * di aspal basah.
 */
export class CityLight {
  readonly group = new THREE.Group();
  readonly shade = new SkyShade();
  readonly uniforms = {
    uPool: { value: null as THREE.Texture | null },
    uPoolArea: { value: new THREE.Vector3(0, 0, 1 / SPAN) },
    uNight: { value: 0 },
    uWet: { value: 0 },
    uPools: { value: 0 },
    uRain: { value: 0 },
    uClock: { value: 0 },
    /** Bagian jendela yang masih menyala; berkurang menjelang larut malam. */
    uLit: { value: 0.4 },
    /** Langit yang sedang tampil dan penguatnya saat kilat. */
    uSkyCube: { value: null as THREE.CubeTexture | null },
    uSkyGain: { value: 1 },
    /** 0 udara bersih, 1 kabut merata seperti saat hujan deras. */
    uMist: { value: 0 },
    ...this.shade.uniforms,
  };
  private readonly target = new THREE.WebGLRenderTarget(TEXELS, TEXELS, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false });
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly poolMaterial: THREE.ShaderMaterial;
  private readonly glowMaterials: THREE.ShaderMaterial[];
  private readonly fixedPool = new Rows(POOL_ROWS, 2600);
  private readonly movingPool = new Rows(POOL_ROWS, MOVING);
  private readonly fixedGlow = new Rows(GLOW_ROWS, 1800);
  private readonly movingGlow = new Rows(GLOW_ROWS, MOVING);
  private readonly mirrors: THREE.Mesh[] = [];
  private readonly patched = new WeakSet<THREE.Material>();
  private readonly id = ++made;
  private readonly reach = { value: 260 };

  constructor() {
    this.uniforms.uPool.value = this.target.texture;
    this.poolMaterial = new THREE.ShaderMaterial({
      vertexShader: POOL_VERTEX, fragmentShader: POOL_FRAGMENT, uniforms: { uArea: this.uniforms.uPoolArea },
      depthTest: false, depthWrite: false, transparent: true,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
    });
    for (const rows of [this.fixedPool, this.movingPool]) this.scene.add(still(new THREE.Mesh(rows.geometry, this.poolMaterial)));
    this.glowMaterials = [0, 1].map((mirror) => new THREE.ShaderMaterial({
      vertexShader: GLOW_VERTEX, fragmentShader: GLOW_FRAGMENT,
      uniforms: { uNight: this.uniforms.uNight, uWet: this.uniforms.uWet, uMirror: { value: mirror }, uReach: this.reach },
      depthWrite: false, transparent: true, blending: THREE.AdditiveBlending,
    }));
    for (const rows of [this.fixedGlow, this.movingGlow]) {
      this.glowMaterials.forEach((material, mirror) => {
        const mesh = still(new THREE.Mesh(rows.geometry, material));
        mesh.renderOrder = 5 - mirror;
        if (mirror) this.mirrors.push(mesh);
        this.group.add(mesh);
      });
    }
  }

  /** Buat material (atau semua material di sebuah objek) menerima cahaya kota. */
  apply(subject: THREE.Material | THREE.Object3D): void {
    if (subject instanceof THREE.Object3D) {
      subject.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) this.apply(m);
      });
      return;
    }
    if (this.patched.has(subject) || !(subject instanceof THREE.MeshStandardMaterial || subject instanceof THREE.MeshLambertMaterial)) return;
    this.patched.add(subject);
    const { inner, key } = hooks.get(subject) ?? { inner: subject.onBeforeCompile, key: subject.customProgramCacheKey() };
    hooks.set(subject, { inner, key });
    subject.onBeforeCompile = (shader, renderer) => {
      inner.call(subject, shader, renderer);
      Object.assign(shader.uniforms, this.uniforms);
      shader.fragmentShader = (CITY_HEAD + SHADE_HEAD + HAZE_HEAD + shader.fragmentShader)
        .replace("#include <lights_fragment_begin>", CITY_PLACE + sunlit(THREE.ShaderChunk.lights_fragment_begin))
        .replace("#include <lights_fragment_end>", CITY_BODY)
        .replace("#include <tonemapping_fragment>", HAZE)
        .replace("#include <fog_fragment>", "");
    };
    subject.customProgramCacheKey = () => `city-${this.id}-${key}`;
    subject.needsUpdate = true;
  }

  /** Susun ulang lampu tetap; dipanggil hanya saat chunk masuk atau keluar. */
  setFixed(chunks: Iterable<FixedLights>): void {
    const { fixedPool: pool, fixedGlow: glow } = this;
    pool.count = glow.count = 0;
    for (const { origin: [ox, oz], lamps, shops } of chunks) {
      lamps.forEach((rows, type) => {
        const c = LAMP_COLORS[type];
        const [reach, radius, power] = LAMP_POOLS[type];
        for (let i = 0; i < rows.length; i += 5) {
          const x = rows[i] + ox;
          const z = rows[i + 2] + oz;
          const dx = Math.cos(rows[i + 3]);
          const dz = Math.sin(rows[i + 3]);
          pool.add(x + dx * reach, z + dz * reach, radius, radius, 0, 1, 0, c.r, c.g, c.b, power);
          for (const [out, y, spread] of LAMP_BULBS[type]) glow.add(x + dx * out, rows[i + 1] + y, z + dz * out, spread, c.r, c.g, c.b, spread < 1 ? 1.1 : 1, 0, 0);
        }
      });
      for (let i = 0; i < shops.length; i += 6) {
        const c = SHOP_COLORS[shops[i + 5]];
        const half = shops[i + 4] / 2;
        const [dx, dz] = [shops[i + 2], shops[i + 3]];
        const reach = 3.6;
        pool.add(shops[i] + ox + dx * reach * 0.9, shops[i + 1] + oz + dz * reach * 0.9, half + 0.9, reach, dx, dz, 2, c.r, c.g, c.b, 0.85);
      }
    }
    pool.upload();
    glow.upload();
  }

  begin(): void {
    this.movingPool.count = this.movingGlow.count = 0;
  }

  /** Lampu depan dan belakang satu kendaraan. `long` memperpanjang sorot pemain. */
  vehicle(x: number, y: number, z: number, yaw: number, size: { w: number; l: number; z: number }, bike: boolean, brake: boolean, long = 1, out = 0): void {
    const dx = Math.sin(yaw);
    const dz = Math.cos(yaw);
    const nose = size.z + size.l / 2;
    const tail = size.z - size.l / 2;
    // Lampu motor ada di setang, di belakang ujung roda depannya.
    const lens = bike ? nose - 0.36 : nose;
    const beam = (bike ? 13 : 17) * long;
    if (y < 1.5) {
      this.movingPool.add(x + dx * (nose + beam), z + dz * (nose + beam), bike ? 2.6 : 4.6, beam, dx, dz, 1, 0, 0, 0, (bike ? 1.7 : 2.6) * long);
      this.movingPool.add(x + dx * (tail - 0.7), z + dz * (tail - 0.7), 2.4, 2.4, 0, 1, 0, TAIL.r, TAIL.g, TAIL.b, brake ? 0.55 : 0.16);
    }
    const side = bike ? 0 : size.w / 2 - 0.24;
    const height = size.l > 7 ? 0.85 : 0.68;
    for (const s of bike ? [0] : [1, -1]) {
      const [ox, oz] = [dz * side * s, -dx * side * s];
      const [front, rear] = s < 0 ? [2, 8] : [1, 4];
      if (!(out & front)) this.movingGlow.add(x + dx * lens + ox, y + (bike ? 0.92 : height), z + dz * lens + oz, bike ? 0.5 : 0.62, HEAD.r, HEAD.g, HEAD.b, 1.1, dx, dz);
      if (!(out & rear)) this.movingGlow.add(x + dx * tail + ox, y + (bike ? 0.72 : height + 0.12), z + dz * tail + oz, brake ? 0.55 : 0.36, TAIL.r, TAIL.g, TAIL.b, brake ? 1.3 : 0.5, -dx, -dz);
    }
  }

  /** Lampu lembut di sekitar satu titik, tanpa pendar. */
  lamp(x: number, z: number, radius: number, power: number): void {
    this.movingPool.add(x, z, radius, radius, 0, 1, 0, HEAD.r, HEAD.g, HEAD.b, power);
  }

  /** Pendar bebas, misalnya lampu lalu lintas. */
  glow(x: number, y: number, z: number, size: number, r: number, g: number, b: number, power: number, dx: number, dz: number): void {
    this.movingGlow.add(x, y, z, size, r, g, b, power, dx, dz);
  }

  /** Lukis peta cahaya di sekitar titik pandang. Dilewati pada siang yang terang. */
  render(renderer: THREE.WebGLRenderer, x: number, z: number, view: number, clarity: number): void {
    const night = this.uniforms.uNight.value;
    this.group.visible = night > 0.01;
    if (!this.group.visible) return;
    this.reach.value = 300 * clarity;
    for (const m of this.mirrors) m.visible = this.uniforms.uWet.value > 0.05;
    this.movingPool.upload();
    this.movingGlow.upload();
    // Digeser per texel supaya tepi cahaya tidak merayap saat bergerak.
    const ahead = SPAN * 0.24;
    this.uniforms.uPoolArea.value.set(Math.round((x + Math.sin(view) * ahead) / CELL) * CELL, Math.round((z + Math.cos(view) * ahead) / CELL) * CELL, 1 / SPAN);
    const before = renderer.getRenderTarget();
    const color = renderer.getClearColor(new THREE.Color());
    const alpha = renderer.getClearAlpha();
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(before);
    renderer.setClearColor(color, alpha);
  }

  dispose(): void {
    this.shade.dispose();
    this.target.dispose();
    this.poolMaterial.dispose();
    for (const m of this.glowMaterials) m.dispose();
    for (const r of [this.fixedPool, this.movingPool, this.fixedGlow, this.movingGlow]) r.geometry.dispose();
  }
}

function still(mesh: THREE.Mesh): THREE.Mesh {
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  return mesh;
}
