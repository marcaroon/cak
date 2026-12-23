import * as THREE from "three";
import { CITY_HEAD, type CityLight } from "../world/CityLight";

const BOX = new THREE.Vector3(30, 15, 30);
const FALL = 9.5;

/** Garis hujan di sekitar kamera, satu draw call. Letaknya terikat pada dunia, bukan pada kamera. */
export class Rain {
  readonly mesh: THREE.Mesh;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly material: THREE.ShaderMaterial;
  private readonly velocity = new THREE.Vector3();
  private readonly shift = new THREE.Vector3();
  private readonly last = new THREE.Vector3();

  constructor(city: CityLight, private readonly capacity = 5200) {
    const seeds = new Float32Array(capacity * 4);
    // Deret acak tetap agar hasilnya sama setiap kali.
    let s = 7;
    for (let i = 0; i < seeds.length; i++) seeds[i] = (s = (s * 16807) % 2147483647) / 2147483647;
    this.geometry.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    this.geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.geometry.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 4));
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { ...city.uniforms, uShift: { value: this.shift }, uStreak: { value: new THREE.Vector3() }, uSky: { value: new THREE.Color() }, uFlash: { value: 0 } },
      vertexShader: `${CITY_HEAD}
        uniform vec3 uShift;
        uniform vec3 uStreak;
        uniform vec3 uSky;
        uniform float uFlash;
        attribute vec4 aSeed;
        varying float vEnd;
        varying float vFade;
        varying vec3 vLight;
        const vec3 BOX = vec3(${BOX.x.toFixed(1)}, ${BOX.y.toFixed(1)}, ${BOX.z.toFixed(1)});
        void main() {
          vec3 speed = vec3(1.0, 0.8 + aSeed.w * 0.4, 1.0);
          vec3 p = mod(aSeed.xyz * BOX + uShift * speed - cameraPosition, BOX) - BOX * vec3(0.5, 0.42, 0.5) + cameraPosition;
          vec3 streak = uStreak * (0.7 + aSeed.w * 0.6);
          vec3 q = p - streak * position.y;
          vec3 eye = cameraPosition - q;
          float far = length(eye);
          vec3 side = normalize(cross(streak, eye));
          q += side * position.x * (0.0035 + far * 0.00042);
          vEnd = position.y;
          vFade = smoothstep(0.7, 2.6, far) * (1.0 - smoothstep(11.0, 15.0, far)) * step(0.02, p.y);
          vec4 pool = poolAt(p.xz) * uNight;
          vLight = uSky * (1.0 + uFlash * 3.0) + (pool.rgb * (1.0 - smoothstep(6.0, 9.0, p.y)) * 0.5 + vec3(1.0, 0.94, 0.82) * pool.a * (1.0 - smoothstep(1.0, 2.6, p.y)) * 0.8);
          gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.0);
        }`,
      fragmentShader: `
        varying float vEnd; varying float vFade; varying vec3 vLight;
        void main() {
          gl_FragColor = vec4(vLight, vFade * 0.34 * sin(vEnd * 3.14159));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
  }

  update(dt: number, camera: THREE.Vector3, rain: number, wind: { speed: number; from: number }, sky: THREE.Color, flash: number, detail: number): void {
    const u = this.material.uniforms;
    const moved = this.velocity.copy(camera).sub(this.last);
    this.last.copy(camera);
    this.mesh.visible = rain > 0.02;
    if (!this.mesh.visible || dt <= 0) return;
    this.geometry.instanceCount = Math.round(this.capacity * Math.min(1, 0.25 + rain * 0.85) * detail);
    const a = (wind.from * Math.PI) / 180;
    // Angin "dari" barat bertiup ke timur; Z dunia menunjuk ke selatan.
    const vx = -Math.sin(a) * wind.speed * 0.8;
    const vz = Math.cos(a) * wind.speed * 0.8;
    for (const [axis, v, size] of [["x", vx, BOX.x], ["y", -FALL, BOX.y], ["z", vz, BOX.z]] as const) this.shift[axis] = (this.shift[axis] + v * dt) % (size * 5);
    // Garis condong menurut laju kamera, seperti dilihat dari dalam kendaraan.
    if (moved.length() > 3) moved.set(0, 0, 0);
    moved.divideScalar(dt);
    u.uStreak.value.set(vx - moved.x * 0.7, -FALL - moved.y * 0.4, vz - moved.z * 0.7).multiplyScalar(0.05);
    u.uSky.value.copy(sky).multiplyScalar(1.15);
    u.uFlash.value = flash;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
