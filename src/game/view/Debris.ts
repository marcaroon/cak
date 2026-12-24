import * as THREE from "three";
import type { Blow } from "../core/Aftermath";
import type { CityLight } from "../world/CityLight";
import { CITY_HEAD } from "../world/CityLight";

const PUFFS = 128;
const SHARDS = 140;
const GRAVITY = 9.8;
/** Serpihan menghilang pelan setelah selama ini, detik. */
const LINGER = 45;

interface Shard {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  floor: number;
  size: number;
  thin: number;
  spin: number;
  rate: number;
  axis: THREE.Vector3;
  age: number;
  resting: boolean;
}

const LENS = { front: ["#dfe8ec", "#c3ced4", "#f4f7f8"], rear: ["#a3140d", "#c62015", "#d87412"] };
const PLASTIC = ["#0d0e10", "#16181b"];

/** Percikan, debu, dan pecahan dari tabrakan. Dua draw call, dan nol bila jalan bersih. */
export class Debris {
  readonly group = new THREE.Group();
  private readonly puffs: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly from = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4);
  private readonly speed = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4);
  private readonly look = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 2), 2);
  private readonly pieces: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly shards: (Shard | null)[] = Array.from({ length: SHARDS }, () => null);
  private nextPuff = 0;
  private nextShard = 0;
  private clock = 0;
  private until = 0;
  private readonly matrix = new THREE.Matrix4();
  private readonly turn = new THREE.Quaternion();
  private readonly at = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly color = new THREE.Color();
  private readonly flat = new THREE.Vector3(0, 1, 0);

  constructor(city: CityLight) {
    const quad = new THREE.InstancedBufferGeometry();
    quad.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    quad.setIndex([0, 1, 2, 0, 2, 3]);
    quad.setAttribute("aFrom", this.from);
    quad.setAttribute("aSpeed", this.speed);
    quad.setAttribute("aLook", this.look);
    quad.instanceCount = PUFFS;
    this.look.array.fill(0);
    this.from.array.fill(-100);
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      // Warna sudah dikalikan alfanya: percikan menambah cahaya, debu menutupi.
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      premultipliedAlpha: true,
      uniforms: { ...city.uniforms, uNow: { value: 0 }, uSky: { value: new THREE.Color() } },
      vertexShader: `${CITY_HEAD}
        attribute vec4 aFrom;
        attribute vec4 aSpeed;
        attribute vec2 aLook;
        uniform float uNow;
        uniform vec3 uSky;
        varying vec2 vAt;
        varying vec3 vGlow;
        varying float vVeil;
        void main() {
          float age = (uNow - aFrom.w) / max(0.01, aSpeed.w);
          float t = uNow - aFrom.w;
          vAt = position.xy;
          if (age < 0.0 || age >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          vec3 p;
          if (aLook.y < 0.5) {
            // Percikan: garis yang melengkung jatuh dan memantul sekali.
            p = aFrom.xyz + aSpeed.xyz * t - vec3(0.0, 4.9 * t * t, 0.0);
            vec3 v = aSpeed.xyz - vec3(0.0, 9.8 * t, 0.0);
            p.y = abs(p.y - 0.02) + 0.02;
            vec3 eye = cameraPosition - p;
            vec3 across = normalize(cross(v, eye));
            p += v * position.y * (0.01 + 0.016 * (1.0 - age)) + across * position.x * (0.005 + length(eye) * 0.0011) * aLook.x;
            vGlow = mix(vec3(9.0, 5.2, 1.7), vec3(4.0, 0.9, 0.12), age) * (1.0 - age * age);
            vVeil = 0.0;
          } else {
            // Debu: awan yang mengembang lalu menipis.
            float slow = (1.0 - exp(-3.0 * t)) / 3.0;
            p = aFrom.xyz + aSpeed.xyz * slow + vec3(0.0, 0.25 * t, 0.0);
            vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
            vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
            p += (right * position.x + up * position.y) * aLook.x * (0.35 + 0.65 * sqrt(age));
            vec4 pool = poolAt(p.xz) * uNight;
            vGlow = vec3(0.62, 0.56, 0.48) * (uSky * 0.9 + pool.rgb * 0.35 + vec3(1.0, 0.94, 0.82) * pool.a * 0.3);
            vVeil = 0.5 * smoothstep(0.0, 0.08, age) * (1.0 - age) * (1.0 - age);
          }
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        varying vec2 vAt; varying vec3 vGlow; varying float vVeil;
        void main() {
          float r = vVeil > 0.0 ? length(vAt) : abs(vAt.x);
          float soft = vVeil > 0.0 ? smoothstep(1.0, 0.0, r) : (1.0 - r) * (1.0 - vAt.y * vAt.y);
          float veil = vVeil > 0.0 ? vVeil * soft : 0.0;
          gl_FragColor = vec4(vGlow, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor = vVeil > 0.0 ? vec4(gl_FragColor.rgb * veil, veil) : vec4(gl_FragColor.rgb * soft, 0.0);
        }`,
    });
    this.puffs = new THREE.Mesh(quad, material);
    this.puffs.frustumCulled = false;
    this.puffs.renderOrder = 5;
    this.puffs.visible = false;

    // Pecahan pipih bersudut; bentuk akhirnya berasal dari skala dan putaran tiap keping.
    const chip = new THREE.BufferGeometry();
    chip.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, 0, -0.35, 0.42, 0, -0.5, 0.5, 0.06, 0.3, -0.2, -0.04, 0.5], 3));
    chip.setIndex([0, 2, 1, 0, 3, 2]);
    chip.computeVertexNormals();
    const skin = new THREE.MeshStandardMaterial({ roughness: 0.28, metalness: 0.1, side: THREE.DoubleSide });
    this.pieces = new THREE.InstancedMesh(chip, skin, SHARDS);
    this.pieces.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(SHARDS * 3), 3);
    this.pieces.frustumCulled = false;
    this.pieces.receiveShadow = true;
    this.pieces.visible = false;
    this.matrix.makeScale(0, 0, 0);
    for (let i = 0; i < SHARDS; i++) this.pieces.setMatrixAt(i, this.matrix);
    city.apply(skin);
    this.group.add(this.puffs, this.pieces);
  }

  /** `paint` cat mobil pemain, `other` cat kendaraan yang ditabrak. */
  burst(blow: Blow, paint: string, other: string | null): void {
    const { strength: s, nx, nz } = blow;
    const hard = Math.min(1, s / 9);
    // Semburan menjauhi mobil pemain dan melebar di sepanjang bidang sentuh.
    const spray = (out: number, wide: number) => {
      const [a, b] = [Math.random() * out, (Math.random() - 0.5) * 2 * wide];
      return { x: -nx * a - nz * b, z: -nz * a + nx * b };
    };
    const { litter } = blow;
    if (litter) {
      for (let i = 0; i < 5; i++) {
        const v = spray(1, 1.4);
        this.puff(blow, v.x + blow.vx * 0.35, 0.3 + Math.random() * 0.7, v.z + blow.vz * 0.35, 0.7 + Math.random() * 0.7, 0.4 + hard * 0.5, 1);
      }
      for (let i = Math.round(7 + hard * 12); i > 0; i--) {
        const v = spray(1.6, 2.4);
        this.shed(blow, v.x + blow.vx * (0.5 + Math.random() * 0.7), 0.9 + Math.random() * (1.2 + hard * 2.2), v.z + blow.vz * (0.5 + Math.random() * 0.7), 0.05 * (0.5 + Math.random()), 0.6, litter[Math.floor(Math.random() * litter.length)]);
      }
      return;
    }
    for (let i = Math.round(6 + hard * 34); i > 0; i--) {
      const v = spray(3, 5 + hard * 4);
      this.puff(blow, v.x + blow.vx * 0.45, 0.6 + Math.random() * (2 + hard * 3), v.z + blow.vz * 0.45, 0.28 + Math.random() * 0.4, 1, 0);
    }
    for (let i = Math.round(2 + hard * 7); i > 0; i--) {
      const v = spray(1, 1.6);
      this.puff(blow, v.x + blow.vx * 0.3, 0.2 + Math.random() * 0.6, v.z + blow.vz * 0.3, 0.8 + Math.random() * 0.9, 0.45 + Math.random() * 0.4 + hard * 0.5, 1);
    }
    const throwOut = (colors: string[], count: number, size: number, thin: number) => {
      for (let i = 0; i < count; i++) {
        const v = spray(2.4, 2.6);
        this.shed(blow, v.x + blow.vx * (0.2 + Math.random() * 0.5), 0.8 + Math.random() * (1.4 + hard * 2), v.z + blow.vz * (0.2 + Math.random() * 0.5), size * (0.5 + Math.random()), thin, colors[Math.floor(Math.random() * colors.length)]);
      }
    };
    for (const lamp of blow.glass) throwOut(LENS[lamp], 16, 0.05, 0.6);
    if (s > 2) {
      throwOut([paint, ...(other ? [other, other] : [])], Math.round(2 + hard * 8), 0.035, 0.7);
      throwOut(PLASTIC, Math.round(hard * 9), 0.085, 0.5);
    }
  }

  private puff(at: Blow, vx: number, vy: number, vz: number, life: number, size: number, dust: 0 | 1): void {
    const i = this.nextPuff;
    this.nextPuff = (i + 1) % PUFFS;
    this.from.setXYZW(i, at.x, at.y, at.z, this.clock);
    this.speed.setXYZW(i, vx, vy, vz, life);
    this.look.setXY(i, size, dust);
    this.until = Math.max(this.until, this.clock + life);
    this.from.needsUpdate = this.speed.needsUpdate = this.look.needsUpdate = true;
  }

  private shed(at: Blow, vx: number, vy: number, vz: number, size: number, thin: number, color: string): void {
    const i = this.nextShard;
    this.nextShard = (i + 1) % SHARDS;
    const axis = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    this.shards[i] = { x: at.x, y: at.y, z: at.z, vx, vy, vz, floor: at.floor + 0.012, size, thin, spin: Math.random() * 6, rate: 8 + Math.random() * 16, axis, age: 0, resting: false };
    this.pieces.setColorAt(i, this.color.set(color));
    this.pieces.instanceColor!.needsUpdate = true;
  }

  update(dt: number, sky: THREE.Color): void {
    this.clock += dt;
    const { uniforms } = this.puffs.material;
    uniforms.uNow.value = this.clock;
    uniforms.uSky.value.copy(sky);
    this.puffs.visible = this.clock < this.until;
    let alive = false;
    let moved = false;
    this.shards.forEach((s, i) => {
      if (!s) return;
      alive = true;
      s.age += dt;
      const fade = Math.min(1, (LINGER - s.age) / 1.5);
      if (fade <= 0) {
        this.shards[i] = null;
        this.matrix.makeScale(0, 0, 0);
      } else if (s.resting && fade === 1) return;
      else {
        if (!s.resting) this.fall(s, dt);
        const size = s.size * fade;
        this.turn.setFromAxisAngle(s.resting ? this.flat : s.axis, s.spin);
        this.matrix.compose(this.at.set(s.x, s.y, s.z), this.turn, this.scale.set(size, size, size * s.thin));
      }
      this.pieces.setMatrixAt(i, this.matrix);
      moved = true;
    });
    this.pieces.visible = alive;
    if (moved) this.pieces.instanceMatrix.needsUpdate = true;
  }

  private fall(s: Shard, dt: number): void {
    s.vy -= GRAVITY * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.z += s.vz * dt;
    s.spin += s.rate * dt;
    if (s.y > s.floor || s.vy > 0) return;
    s.y = s.floor;
    s.vy *= -0.32;
    s.vx *= 0.62;
    s.vz *= 0.62;
    s.rate *= 0.6;
    if (s.vy < 0.35 && Math.hypot(s.vx, s.vz) < 0.5) s.resting = true;
    else if (s.vy < 0.35) s.vy = 0.3;
  }

  dispose(): void {
    this.puffs.geometry.dispose();
    this.puffs.material.dispose();
    this.pieces.geometry.dispose();
    this.pieces.material.dispose();
    this.pieces.dispose();
  }
}
