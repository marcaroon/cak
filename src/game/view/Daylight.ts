import * as THREE from "three";
import type { Environment } from "../env/Environment";
import { atmosphereAt, createAtmosphere } from "../env/atmosphere";
import type { CityLight } from "../world/CityLight";
import { filmColor } from "../world/film";
import type { QualityProfile } from "../world/quality";
import { Sky } from "../world/sky";
import { Rain } from "./Rain";

/** Pergeseran arah cahaya yang memicu pembaruan kamera bayangan, sekitar 0,25 derajat. */
const SHADOW_TURN = 1e-5;

/** Matahari, bulan, langit, kabut, hujan, dan kilat; semuanya mengikuti `Environment`. */
export class Daylight {
  readonly group = new THREE.Group();
  /**
   * Dipasang langsung di scene, bukan di kelompok kota yang disembunyikan selama memuat.
   * Jumlah lampu ikut menentukan shader, termasuk shader bayangan. Bila lampunya hilang
   * dan muncul lagi, semua shader itu disusun ulang tepat saat permainan mulai.
   */
  private readonly lights = new THREE.Group();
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
    renderer.toneMapping = THREE.CustomToneMapping;
    this.sky = new Sky(renderer);
    this.rain = new Rain(city);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.05;
    this.lights.add(this.sun, this.sun.target, this.fill);
    this.group.add(this.rain.mesh);
    scene.add(this.lights);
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
    filmColor(look.horizon, look.exposure, fog.color);
    if (env.flash) fog.color.offsetHSL(0, 0, env.flash * 0.12);
    fog.near = q.viewDistance * 0.3 * look.clarity * look.clarity;
    fog.far = q.viewDistance * 0.98 * Math.min(1, look.clarity + 0.12);

    const u = city.uniforms;
    u.uSkyCube.value = this.sky.texture.background;
    u.uSkyGain.value = scene.backgroundIntensity;
    u.uMist.value = Math.min(1, (1 - look.clarity) * 1.6);
    u.uBounce.value.copy(look.keyColor).multiplyScalar(look.keyPower * Math.max(0, look.key.y) * 0.3);
    u.uNight.value = env.night;
    u.uWet.value = env.wet;
    u.uPools.value = env.pools;
    u.uRain.value = env.sky.rain;
    // Sesudah pukul 22 makin banyak jendela yang padam.
    const late = env.hour < 5 ? 1 : THREE.MathUtils.smoothstep(env.hour, 21.5, 24);
    u.uLit.value = 0.46 - 0.3 * late;

    if (cut || 1 - this.key.dot(look.key) > SHADOW_TURN) {
      this.key.copy(look.key);
      this.right.set(0, 1, 0).cross(this.key).normalize();
      this.up.crossVectors(this.key, this.right).normalize();
    }
    city.shade.update(this.renderer, look.key, viewer.x, viewer.z, cut);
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
    this.scene.remove(this.lights);
    this.scene.background = this.scene.environment = null;
    this.scene.fog = null;
  }
}
