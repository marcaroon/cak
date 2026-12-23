import * as THREE from "three";
import type { Atmosphere } from "../env/atmosphere";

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
uniform float uNeutral;
float hash(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 6; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; }
  return s;
}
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
  if (d.y > 0.005) {
    vec2 p = d.xz / (d.y + 0.16) * 1.15;
    float base = fbm(p + vec2(3.1, 7.7));
    float low = 0.66 - 0.2 * uClouds - 0.41 * uClouds * uClouds;
    float cover = smoothstep(low, low + 0.24, base) * smoothstep(0.0, mix(0.16, 0.05, uClouds), d.y);
    float lit = fbm(p + uSun.xz * 0.22 + vec2(3.1, 7.7));
    vec3 cloud = mix(uCloudLight, uCloudDark, smoothstep(0.42, 0.78, lit));
    // Awan hujan bergumpal gelap dalam skala besar.
    cloud *= mix(1.0, 0.74 + 0.5 * noise(p * 0.7 + 4.0), smoothstep(0.7, 1.0, uClouds));
    cloud += uWarm * pow(sun, 5.0) * uWarmPower * 1.2;
    sky = mix(sky, cloud, cover * mix(0.86, 0.97, uClouds));
  }
  sky += uWarm * smoothstep(0.9994, 0.9998, sun) * 14.0 * uDisc;
  sky += uWarm * pow(sun, 220.0) * 1.1 * uDisc;
  sky = mix(sky, uGround, smoothstep(0.0, -0.06, d.y));
  // Cahaya sekitar kota lebih netral daripada birunya langit karena dipantulkan gedung.
  sky = mix(sky, vec3(dot(sky, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.05, 1.0, 0.94), uNeutral);
  gl_FragColor = vec4(sky, 1.0);
}`;

const SIZE = 1024;
/** Langit digambar ulang bila matahari bergeser atau awan berubah sebanyak ini. */
const TURN = 0.0004;
const CHANGE = 0.05;

/**
 * Langit pada cube map yang juga menjadi sumber pantulan. Pembaruan dibagi satu
 * sisi per frame ke cube cadangan lalu ditukar, jadi permainan tidak tersendat.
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
  private face = -1;
  private readonly sun = new THREE.Vector3(0, 1, 0);
  private readonly drawn = { sun: new THREE.Vector3(), clouds: -1, light: -1 };

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    const color = () => ({ value: new THREE.Color() });
    this.material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
      uniforms: {
        uSun: { value: this.sun }, uZenith: color(), uMiddle: color(), uHorizon: color(), uGround: color(), uWarm: color(), uWarmPower: { value: 0 },
        uCloudLight: color(), uCloudDark: color(), uClouds: { value: 0 }, uStars: { value: 0 }, uDisc: { value: 1 }, uNeutral: { value: 0 },
      },
      vertexShader: "varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: FRAGMENT,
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
      for (this.face = 0; this.face < 6; this.face++) this.drawFace();
      this.finish();
      return;
    }
    if (this.face >= 0) {
      if (this.face < 6) {
        this.drawFace();
        this.face++;
      } else this.finish();
      return;
    }
    const { drawn } = this;
    const light = look.horizon.g + look.zenith.b;
    const moved = 1 - drawn.sun.dot(sun) > TURN && sun.y > -0.3;
    if (moved || Math.abs(drawn.clouds - look.clouds) > CHANGE || Math.abs(drawn.light - light) > CHANGE * Math.max(0.05, drawn.light)) {
      this.prepare(look, sun);
      this.face = 0;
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
    // Latar di bawah cakrawala menyatu dengan kabut; pantulan nanti melihat tanah.
    u.uGround.value.copy(look.horizon);
    u.uNeutral.value = 0;
    this.drawn.sun.copy(sun);
    this.drawn.clouds = look.clouds;
    this.drawn.light = look.horizon.g + look.zenith.b;
  }

  private drawFace(): void {
    const { renderer } = this;
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(this.targets[1 - this.front], this.face);
    renderer.render(this.scene, this.cameras[this.face]);
    renderer.setRenderTarget(before);
  }

  private finish(): void {
    const u = this.material.uniforms;
    u.uGround.value.multiplyScalar(0.42).lerp(new THREE.Color(0, 0, 0), 0.05);
    u.uNeutral.value = 0.6;
    const next = this.pmrem.fromScene(this.scene, 0, 0.1, 50);
    this.front = 1 - this.front;
    this.texture.background = this.targets[this.front].texture;
    this.texture.environment = next.texture;
    this.environment?.dispose();
    this.environment = next;
    this.face = -1;
  }

  dispose(): void {
    for (const t of this.targets) t.dispose();
    this.environment?.dispose();
    this.pmrem.dispose();
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}

