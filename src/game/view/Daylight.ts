import * as THREE from "three";
import type { Environment } from "../env/Environment";
import { atmosphereAt, createAtmosphere } from "../env/atmosphere";
import type { CityLight } from "../world/CityLight";
import type { QualityProfile } from "../world/quality";
import { Sky } from "../world/sky";
import { Rain } from "./Rain";

/** Kurva ACES yang sama dengan Three.js, untuk mencocokkan warna kabut dengan langit. */
function displayColor(c: THREE.Color, exposure: number, out: THREE.Color): THREE.Color {
  const k = exposure / 0.6;
  const [r, g, b] = [c.r * k, c.g * k, c.b * k];
  const i = [0.59719 * r + 0.35458 * g + 0.04823 * b, 0.076 * r + 0.90834 * g + 0.01566 * b, 0.0284 * r + 0.13383 * g + 0.83777 * b];
  const f = i.map((v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081));
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  return out.setRGB(
    clamp(1.60475 * f[0] - 0.53108 * f[1] - 0.07367 * f[2]),
    clamp(-0.10208 * f[0] + 1.10813 * f[1] - 0.00605 * f[2]),
    clamp(-0.00327 * f[0] - 0.07276 * f[1] + 1.07602 * f[2]),
  );
}

/** Pergeseran arah cahaya yang memicu pembaruan kamera bayangan, sekitar 0,25 derajat. */
const SHADOW_TURN = 1e-5;

/** Matahari, bulan, langit, kabut, hujan, dan kilat; semuanya mengikuti `Environment`. */
export class Daylight {
  readonly group = new THREE.Group();
  readonly look = createAtmosphere();
  private readonly sky: Sky;
  private readonly sun = new THREE.DirectionalLight("#ffffff", 1);
  private readonly fill = new THREE.HemisphereLight("#ffffff", "#ffffff", 1);
  private readonly fog = new THREE.Fog("#ffffff", 1, 1000);
  private readonly rain: Rain;
  private readonly key = new THREE.Vector3(0, 1, 0);
  private readonly right = new THREE.Vector3(1, 0, 0);
  private readonly up = new THREE.Vector3(0, 0, 1);
  private readonly centre = new THREE.Vector3();
  private quality: QualityProfile | null = null;
  private cuts = -1;

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly scene: THREE.Scene, private readonly env: Environment, private readonly city: CityLight) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.sky = new Sky(renderer);
    this.rain = new Rain(city);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.05;
    this.group.add(this.sun, this.sun.target, this.fill, this.rain.mesh);
    scene.fog = this.fog;
  }

  applyQuality(q: QualityProfile): void {
    this.quality = q;
    const on = q.shadowMap > 0;
    const { shadow } = this.sun;
    this.sun.castShadow = on;
    this.renderer.shadowMap.enabled = on;
    if (!on) return;
    const c = shadow.camera;
    c.left = c.bottom = -q.shadowRange;
    c.right = c.top = q.shadowRange;
    c.near = 10;
    c.far = 420;
    c.updateProjectionMatrix();
    shadow.mapSize.setScalar(q.shadowMap);
    shadow.map?.dispose();
    shadow.map = null;
  }

  /** `dt` nol saat dijeda: cahaya tetap digambar, hujan berhenti. */
  update(dt: number, camera: THREE.Vector3, viewer: { x: number; z: number; view: number }): void {
    const { env, look, city, scene, fill, sun, fog } = this;
    const q = this.quality!;
    atmosphereAt(look, env.sun, env.altitude, env.sky);
    const cut = this.cuts !== env.cuts;
    this.cuts = env.cuts;
    this.sky.update(look, env.sun, cut);
    scene.background = this.sky.texture.background;
    scene.environment = this.sky.texture.environment;
    scene.environmentIntensity = look.environment * (1 + env.flash * 1.6);
    scene.backgroundIntensity = 1 + env.flash * 2.2;
    this.renderer.toneMappingExposure = look.exposure;

    sun.color.copy(look.keyColor);
    sun.intensity = look.keyPower;
    fill.color.copy(look.skyFill);
    fill.groundColor.copy(look.groundFill);
    fill.intensity = look.fillPower + env.flash * 1.8;
    displayColor(look.horizon, look.exposure, fog.color);
    if (env.flash) fog.color.offsetHSL(0, 0, env.flash * 0.12);
    fog.near = q.viewDistance * 0.3 * look.clarity * look.clarity;
    fog.far = q.viewDistance * 0.98 * Math.min(1, look.clarity + 0.12);

    const u = city.uniforms;
    u.uNight.value = env.night;
    u.uWet.value = env.wet;
    u.uRain.value = env.sky.rain;
    // Sesudah pukul 22 makin banyak jendela yang padam.
    const late = env.hour < 5 ? 1 : THREE.MathUtils.smoothstep(env.hour, 21.5, 24);
    u.uLit.value = 0.46 - 0.3 * late;

    if (cut || 1 - this.key.dot(look.key) > SHADOW_TURN) {
      this.key.copy(look.key);
      this.right.set(0, 1, 0).cross(this.key).normalize();
      this.up.crossVectors(this.key, this.right).normalize();
    }
    this.placeSun(viewer, q);
    this.rain.update(dt, camera, env.sky.rain, env.weather.wind, look.horizon, env.flash, q.shadowMap ? 1 : 0.55);
  }

  /** Geser kamera bayangan per texel supaya tepi bayangan tidak berdenyut saat bergerak. */
  private placeSun({ x, z, view }: { x: number; z: number; view: number }, q: QualityProfile): void {
    const { centre, right, up, sun } = this;
    centre.set(x + Math.sin(view) * q.shadowRange * 0.45, 0, z + Math.cos(view) * q.shadowRange * 0.45);
    const texel = q.shadowMap ? (q.shadowRange * 2) / q.shadowMap : 1;
    const a = centre.dot(right);
    const b = centre.dot(up);
    centre.addScaledVector(right, Math.round(a / texel) * texel - a).addScaledVector(up, Math.round(b / texel) * texel - b);
    sun.target.position.copy(centre);
    sun.position.copy(centre).addScaledVector(this.key, 210);
  }

  dispose(): void {
    this.sky.dispose();
    this.rain.dispose();
    this.sun.dispose();
    this.scene.background = this.scene.environment = null;
    this.scene.fog = null;
  }
}
