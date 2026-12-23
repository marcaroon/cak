import * as THREE from "three";
import { TALLEST, TILE } from "./skyline";

/** Banyaknya petak per sisi. Petak berulang seperti ubin, jadi kota yang lebih luas pun muat. */
const SLOTS = 8;
const SIZE = SLOTS * TILE;
/** Satu petak dikerjakan dalam beberapa potong supaya tidak ada gambar yang tersendat. */
const STRIPS = 2;
/** Pergeseran arah matahari yang memicu perhitungan ulang, sekitar 0,6 derajat. */
const TURN = 5e-5;

/** Dipasang ke semua material oleh CityLight; membaca peta yang dibuat kelas di bawah. */
export const SHADE_HEAD = /* glsl */ `
uniform sampler2D uShade;
uniform vec3 uBounce;
vec4 shadeAt(vec3 at, vec3 face) { return texture2D(uShade, (at.xz + face.xz * 1.1) / ${SIZE}.0); }
/** Selisih tinggi bayangan terhadap titik ini, dikurangi galat pembulatannya: positif berarti di dalam bayangan gedung. */
float shadeDepth(vec4 shade, float y) { return shade.r * (shade.r * ${TALLEST}.0 - 1.2) - y; }
float treeShade(vec4 shade, float y) { return 1.0 - 0.8 * shade.g * (1.0 - smoothstep(2.6, 5.5, y)); }
/** Bagian langit yang terlihat, 0 sampai 1. */
float openness(vec4 shade, float y) {
  return y < 8.0 ? mix(shade.b, shade.a, max(y, 0.0) / 8.0) : 1.0 - (1.0 - shade.a) * exp(-(y - 8.0) / 9.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uMass;
uniform vec3 uSun;
vec2 massAt(vec2 at) {
  vec2 m = texture2D(uMass, at / ${SIZE}.0).rg;
  return vec2(m.r * m.r * ${TALLEST}.0, m.g);
}
void main() {
  vec2 at = gl_FragCoord.xy;
  // Berjalan ke arah matahari: gedung setinggi h pada jarak t membayangi sampai h - t tan(alt).
  float top = 0.0;
  float t = 1.0;
  for (int i = 0; i < 44; i++) {
    top = max(top, massAt(at + uSun.xy * t).x - t * uSun.z);
    t = t * 1.07 + 0.6;
  }
  float leaves = massAt(at + uSun.xy * min(50.0, 5.5 / uSun.z)).y;
  // Langit yang tertutup gedung dilihat dari tanah dan dari ketinggian delapan meter.
  float low = 0.0;
  float high = 0.0;
  float crown = massAt(at).y;
  for (int i = 0; i < 10; i++) {
    float a = (float(i) + 0.5) * 0.6283185;
    vec2 dir = vec2(cos(a), sin(a));
    vec2 slope = vec2(0.0);
    float d = 1.1;
    for (int k = 0; k < 6; k++) {
      vec2 m = massAt(at + dir * d);
      slope = max(slope, vec2(m.x, m.x - 8.0) / d);
      if (k < 2) crown += m.y;
      d *= 1.95;
    }
    low += 1.0 / (1.0 + slope.x * slope.x);
    high += 1.0 / (1.0 + slope.y * slope.y);
  }
  low *= 0.1 * (1.0 - 0.5 * crown / 21.0);
  gl_FragColor = vec4(sqrt(clamp(top / ${TALLEST}.0, 0.0, 1.0)), leaves, low, high * 0.1);
}`;

interface Tile {
  cx: number;
  cz: number;
  data: Uint8Array<ArrayBuffer> | null;
  /** Potongan yang belum dihitung ulang. */
  left: number;
}

/**
 * Peta teduh kota. Dari peta tinggi gedung dihitung, untuk tiap meter persegi,
 * setinggi apa bayangan matahari menjangkau dan seberapa terbuka langitnya.
 * Tiap material cukup membaca satu texel, jadi bayangan gedung sampai ke
 * kejauhan dan sela gedung yang teduh hampir tidak menambah kerja GPU.
 */
export class SkyShade {
  readonly uniforms: { uShade: { value: THREE.Texture }; uBounce: { value: THREE.Color } };
  private readonly mass = new THREE.DataTexture(new Uint8Array(SIZE * SIZE * 2), SIZE, SIZE, THREE.RGFormat);
  private readonly target = new THREE.WebGLRenderTarget(SIZE, SIZE, { depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  private readonly tiles = new Map<string, Tile>();
  private readonly material: THREE.ShaderMaterial;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly quad: THREE.Mesh;
  private readonly sun = new THREE.Vector3(0, 1, 0);
  private started = false;

  constructor() {
    const { mass } = this;
    mass.wrapS = mass.wrapT = THREE.RepeatWrapping;
    mass.minFilter = mass.magFilter = THREE.LinearFilter;
    mass.needsUpdate = true;
    this.uniforms = { uShade: { value: this.target.texture }, uBounce: { value: new THREE.Color(0, 0, 0) } };
    this.material = new THREE.ShaderMaterial({
      vertexShader: "void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }", fragmentShader: FRAGMENT,
      uniforms: { uMass: { value: mass }, uSun: { value: new THREE.Vector3(0, 0, 1) } }, depthTest: false, depthWrite: false,
    });
    const triangle = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad = new THREE.Mesh(triangle, this.material);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  /** Chunk baru masuk; tetangganya ikut dihitung ulang karena saling membayangi. */
  put(cx: number, cz: number, data: Uint8Array<ArrayBuffer>): void {
    this.tiles.set(`${cx}_${cz}`, { cx, cz, data, left: STRIPS });
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const near = this.tiles.get(`${cx + i}_${cz + j}`);
        if (near) near.left = STRIPS;
      }
    }
  }

  drop(cx: number, cz: number): void {
    this.tiles.delete(`${cx}_${cz}`);
  }

  /** `sun` arah menuju cahaya utama. `whole` menyelesaikan semuanya sekarang, untuk saat memuat. */
  update(renderer: THREE.WebGLRenderer, sun: THREE.Vector3, x: number, z: number, whole: boolean): void {
    if (1 - this.sun.dot(sun) > TURN) {
      this.sun.copy(sun);
      for (const t of this.tiles.values()) t.left = STRIPS;
    }
    const flat = Math.hypot(sun.x, sun.z) || 1e-4;
    const slope = Math.max(0.1, sun.y) / flat;
    this.material.uniforms.uSun.value.set(sun.x / flat, sun.z / flat, slope);
    const away = (t: Tile) => Math.hypot((t.cx + 0.5) * TILE - x, (t.cz + 0.5) * TILE - z);
    const waiting = [...this.tiles.values()].filter((t) => t.left > 0).sort((a, b) => away(a) - away(b));
    if (!waiting.length) return;
    this.upload(renderer);
    const before = renderer.getRenderTarget();
    const { autoClear } = renderer;
    renderer.autoClear = false;
    if (!this.started) {
      this.started = true;
      const color = renderer.getClearColor(new THREE.Color());
      const alpha = renderer.getClearAlpha();
      // Yang belum dihitung dianggap terang dan terbuka.
      renderer.setClearColor(0x0000ff, 1);
      renderer.setRenderTarget(this.target);
      renderer.clear();
      renderer.setClearColor(color, alpha);
    }
    this.target.texture.generateMipmaps = false;
    this.target.scissorTest = true;
    const jobs = whole ? waiting : waiting.slice(0, 1);
    for (const [n, tile] of jobs.entries()) {
      while (tile.left > 0) {
        tile.left--;
        const height = TILE / STRIPS;
        const area = [wrap(tile.cx) * TILE, wrap(tile.cz) * TILE + tile.left * height, TILE, height] as const;
        this.target.viewport.set(...area);
        this.target.scissor.set(...area);
        // Mipmap cukup dibuat sekali sesudah potongan terakhir.
        this.target.texture.generateMipmaps = n === jobs.length - 1 && (!whole || tile.left === 0);
        renderer.setRenderTarget(this.target);
        renderer.render(this.scene, this.camera);
        if (!whole) break;
      }
    }
    renderer.setRenderTarget(before);
    renderer.autoClear = autoClear;
  }

  private upload(renderer: THREE.WebGLRenderer): void {
    for (const tile of this.tiles.values()) {
      if (!tile.data) continue;
      const source = new THREE.DataTexture(tile.data, TILE, TILE, THREE.RGFormat);
      renderer.copyTextureToTexture(source, this.mass, null, new THREE.Vector2(wrap(tile.cx) * TILE, wrap(tile.cz) * TILE));
      source.dispose();
      tile.data = null;
    }
  }

  dispose(): void {
    this.mass.dispose();
    this.target.dispose();
    this.material.dispose();
    this.quad.geometry.dispose();
  }
}

const wrap = (c: number) => ((c % SLOTS) + SLOTS) % SLOTS;
