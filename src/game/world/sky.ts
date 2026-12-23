import * as THREE from "three";
import type { Atmosphere } from "../env/atmosphere";
import { CLOUDS, createCloudNoise } from "./clouds";

const VERTEX = "varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";
const FRAGMENT = /* glsl */ `
varying vec3 vDir;
uniform vec3 uSun;
uniform vec3 uZenith;
uniform vec3 uMiddle;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform vec3 uWarm;
uniform float uWarmPower;
uniform vec3 uCloudLight;
uniform vec3 uCloudDark;
uniform float uClouds;
uniform float uStars;
uniform float uDisc;
uniform vec3 uKey;
uniform float uCloudPower;
#define STEPS 56
${CLOUDS}
float hash(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
void main() {
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  float sun = max(dot(d, uSun), 0.0);
  vec3 sky = mix(uMiddle, uZenith, smoothstep(0.12, 0.75, h));
  sky = mix(uHorizon, sky, smoothstep(0.0, 0.3, h));
  // Sisi langit yang membelakangi matahari lebih dingin dan sedikit lebih gelap.
  float side = dot(normalize(d.xz + 1e-5), normalize(uSun.xz + 1e-5));
  sky *= 1.0 + uWarmPower * 0.32 * side * (1.0 - smoothstep(0.0, 0.55, h));
  sky += uWarm * pow(sun, 7.0) * uWarmPower * (1.0 - h * 0.5);
  if (uStars > 0.0 && d.y > 0.05) {
    vec2 s = d.xz / (d.y + 0.35) * 95.0;
    float star = hash(floor(s));
    sky += vec3(0.8, 0.88, 1.0) * step(0.988, star) * smoothstep(0.32, 0.05, length(fract(s) - 0.5)) * uStars * 0.4 * smoothstep(0.05, 0.5, d.y);
  }
  sky += uWarm * smoothstep(0.9994, 0.9998, sun) * 14.0 * uDisc;
  sky += uWarm * pow(sun, 220.0) * 1.1 * uDisc;
  if (d.y > 0.02) {
    // Tirai awan tipis yang sangat tinggi, lalu gumpalan kumulus di bawahnya.
    vec2 veil = d.xz / (d.y + 0.1);
    float wisp = texture(uPuffs, vec3(veil * vec2(0.05, 0.16) + 0.4, 0.5)).r * texture(uPuffs, vec3(veil * 0.31, 0.2)).r;
    sky = mix(sky, uCloudLight * 0.95 + uWarm * uWarmPower * 0.2, smoothstep(0.25, 0.7, wisp) * 0.3 * smoothstep(0.05, 0.3, d.y));
    vec4 cloud = cloudsAlong(d, hash(gl_FragCoord.xy * 0.37));
    // Awan di cakrawala larut dalam udara lembap.
    float air = 1.0 - exp(-max(DECK / d.y - 1.5, 0.0) / mix(9.0, 6.0, uClouds));
    cloud.rgb = mix(cloud.rgb, sky * (1.0 - cloud.a), air);
    sky = sky * cloud.a + cloud.rgb;
  }
  sky = mix(sky, uGround, smoothstep(0.0, -0.06, d.y));
  gl_FragColor = vec4(sky, 1.0);
}`;

/**
 * Yang dilihat permukaan mengilap: langit tadi, deretan gedung di cakrawala, dan
 * jalan di bawahnya. Tanpa gedung ini mobil memantulkan padang kosong.
 */
const MIRROR = /* glsl */ `
varying vec3 vDir;
uniform samplerCube uSky;
uniform vec3 uGround;
uniform vec3 uWall;
float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
void main() {
  vec3 d = normalize(vDir);
  vec3 sky = textureCube(uSky, vec3(-d.x, max(d.y, 0.004), d.z)).rgb;
  sky = mix(sky, vec3(dot(sky, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.05, 1.0, 0.94), 0.5);
  float turn = atan(d.z, d.x) / 6.2831853 * 34.0;
  float block = floor(turn);
  float roof = 0.1 + 0.3 * hash(block) * hash(block + 7.0) + 0.1 * hash(block + 3.0);
  // Ujung jalan terbuka ke dua arah.
  roof *= smoothstep(0.0, 0.05, abs(fract(turn / 17.0) - 0.5) - 0.03);
  float windows = step(0.35, fract(d.y * 34.0)) * step(0.3, fract(turn * 5.0));
  vec3 wall = uWall * (0.75 + 0.6 * hash(block + 11.0)) * (1.0 - 0.45 * windows);
  sky = mix(sky, wall, smoothstep(0.012, 0.0, d.y - roof));
  gl_FragColor = vec4(mix(sky, uGround, smoothstep(0.004, -0.02, d.y)), 1.0);
}`;

const SIZE = 1024;
/** Tiap sisi langit dipecah menjadi pita setinggi ini supaya pembaruannya tidak tersendat. */
const BAND = 128;
const PER_FACE = SIZE / BAND;
const BANDS = PER_FACE * 6;
/** Langit digambar ulang bila matahari bergeser atau awan berubah sebanyak ini. */
const TURN = 0.0004;
const CHANGE = 0.05;

/**
 * Langit pada cube map yang juga menjadi sumber pantulan. Pembaruan dibagi satu
 * pita per frame ke cube cadangan lalu ditukar, jadi permainan tidak tersendat.
 */
export class Sky {
  readonly texture: { background: THREE.CubeTexture; environment: THREE.Texture | null };
  private readonly targets: THREE.WebGLCubeRenderTarget[];
  private readonly scene = new THREE.Scene();
  private readonly cameras: THREE.PerspectiveCamera[];
  private readonly material: THREE.ShaderMaterial;
  private readonly mesh: THREE.Mesh;
  private readonly pmrem: THREE.PMREMGenerator;
  private environment: THREE.WebGLRenderTarget | null = null;
  private front = 0;
  private band = -1;
  private readonly puffs: THREE.WebGL3DRenderTarget;
  private readonly mirror: THREE.ShaderMaterial;
  private readonly sun = new THREE.Vector3(0, 1, 0);
  private readonly drawn = { sun: new THREE.Vector3(), clouds: -1, light: -1 };

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    const color = () => ({ value: new THREE.Color() });
    this.puffs = createCloudNoise(renderer);
    this.material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
      uniforms: {
        uSun: { value: this.sun }, uZenith: color(), uMiddle: color(), uHorizon: color(), uGround: color(), uWarm: color(), uWarmPower: { value: 0 },
        uCloudLight: color(), uCloudDark: color(), uClouds: { value: 0 }, uStars: { value: 0 }, uDisc: { value: 1 },
        uKey: { value: new THREE.Vector3(0, 1, 0) }, uCloudPower: { value: 1 }, uPuffs: { value: this.puffs.texture },
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
    });
    this.mirror = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false, toneMapped: false, vertexShader: VERTEX, fragmentShader: MIRROR,
      uniforms: { uSky: { value: null }, uGround: color(), uWall: color() },
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), this.material);
    this.scene.add(this.mesh);
    this.targets = [0, 1].map(() => new THREE.WebGLCubeRenderTarget(SIZE, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter }));
    const rig = new THREE.CubeCamera(0.1, 50, this.targets[0]);
    rig.coordinateSystem = renderer.coordinateSystem;
    rig.updateCoordinateSystem();
    rig.updateMatrixWorld(true);
    this.cameras = rig.children as THREE.PerspectiveCamera[];
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.texture = { background: this.targets[0].texture, environment: null };
  }

  /** `cut` menggambar semuanya sekarang; dipakai saat memuat atau mengganti waktu. */
  update(look: Atmosphere, sun: THREE.Vector3, cut: boolean): void {
    if (cut) {
      this.prepare(look, sun);
      for (this.band = 0; this.band < BANDS; this.band++) this.drawBand();
      this.finish();
      return;
    }
    if (this.band >= 0) {
      if (this.band < BANDS) {
        this.drawBand();
        this.band++;
      } else this.finish();
      return;
    }
    const { drawn } = this;
    const light = look.horizon.g + look.zenith.b;
    const moved = 1 - drawn.sun.dot(sun) > TURN && sun.y > -0.3;
    if (moved || Math.abs(drawn.clouds - look.clouds) > CHANGE || Math.abs(drawn.light - light) > CHANGE * Math.max(0.05, drawn.light)) {
      this.prepare(look, sun);
      this.band = 0;
    }
  }

  private prepare(look: Atmosphere, sun: THREE.Vector3): void {
    const u = this.material.uniforms;
    this.sun.copy(sun);
    u.uZenith.value.copy(look.zenith);
    u.uMiddle.value.copy(look.middle);
    u.uHorizon.value.copy(look.horizon);
    u.uWarm.value.copy(look.warm);
    u.uWarmPower.value = look.warmPower;
    u.uCloudLight.value.copy(look.cloudLight);
    u.uCloudDark.value.copy(look.cloudDark);
    u.uClouds.value = look.clouds;
    u.uStars.value = look.stars;
    u.uDisc.value = look.disc;
    u.uKey.value.copy(look.key);
    u.uCloudPower.value = 0.35 + 0.65 * look.disc;
    // Latar di bawah cakrawala menyatu dengan kabut; pantulan nanti melihat tanah.
    u.uGround.value.copy(look.horizon);
    this.mirror.uniforms.uGround.value.copy(look.horizon).multiplyScalar(0.36);
    this.mirror.uniforms.uWall.value.copy(look.horizon).multiplyScalar(0.44);
    this.drawn.sun.copy(sun);
    this.drawn.clouds = look.clouds;
    this.drawn.light = look.horizon.g + look.zenith.b;
  }

  /** Gambar satu pita dari satu sisi kubus. */
  private drawBand(): void {
    const { renderer } = this;
    const target = this.targets[1 - this.front];
    const face = Math.floor(this.band / PER_FACE);
    const before = renderer.getRenderTarget();
    const { autoClear } = renderer;
    renderer.autoClear = false;
    target.scissorTest = true;
    target.scissor.set(0, (this.band % PER_FACE) * BAND, SIZE, BAND);
    renderer.setRenderTarget(target, face);
    renderer.render(this.scene, this.cameras[face]);
    renderer.setRenderTarget(before);
    renderer.autoClear = autoClear;
  }

  private finish(): void {
    this.mirror.uniforms.uSky.value = this.targets[1 - this.front].texture;
    this.mesh.material = this.mirror;
    const next = this.pmrem.fromScene(this.scene, 0, 0.1, 50);
    this.mesh.material = this.material;
    this.front = 1 - this.front;
    this.texture.background = this.targets[this.front].texture;
    this.texture.environment = next.texture;
    this.environment?.dispose();
    this.environment = next;
    this.band = -1;
  }

  dispose(): void {
    for (const t of this.targets) t.dispose();
    this.environment?.dispose();
    this.pmrem.dispose();
    this.puffs.dispose();
    this.mirror.dispose();
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}

