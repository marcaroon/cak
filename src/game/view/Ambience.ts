import * as THREE from "three";
import { FLEET, type FleetKind } from "../traffic/fleet";
import type { WheelState } from "../vehicle/VehicleSim";
import { CITY_HEAD, type CityLight } from "../world/CityLight";
import { RAISED_Y } from "../world/layers";

/**
 * Yang bergerak kecil-kecil di kota: asap knalpot, debu, asap ban, daun yang
 * gugur, dan merpati. Tiga draw call, dan nol bila tidak ada yang terjadi.
 */

const PUFFS = 220;
const LEAVES = 40;
/** Merpati terbang berputar, dan yang mematuk di trotoar atau taman. */
export const SKY_BIRDS = 14;
export const GROUND_BIRDS = 9;
const BIRDS = SKY_BIRDS + GROUND_BIRDS;
/** Merpati di tanah terbang bila didekati sejauh ini. */
const SHY = 6.5;
const NEAR = 45;

/** Kendaraan seperti yang dibutuhkan knalpotnya. */
export interface Tailpipe {
  kind: FleetKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  size: { w: number; l: number; z: number };
}

export interface Tree {
  x: number;
  z: number;
  scale: number;
  /** 0 peneduh, 1 tabebuya, 2 palem. */
  type: number;
}

export interface Surroundings {
  camera: THREE.Vector3;
  viewer: { x: number; y: number; z: number };
  sky: THREE.Color;
  night: number;
  wet: number;
  rain: number;
  wind: { speed: number; from: number };
  traffic: readonly Tailpipe[];
  /** Kendaraan pemain; null bila sedang berjalan kaki. */
  car: { pipe: Tailpipe; throttle: number; wheels: readonly WheelState[] } | null;
  /** Pohon dalam jarak tertentu dari pemain. */
  trees: (reach: number) => Tree[];
  /** Jarak ke tepi aspal dan arah menjauhinya; null bila tidak ada jalan di dekatnya. */
  offRoad: (x: number, z: number) => { gap: number; dx: number; dz: number } | null;
}

/** Kepekatan, terangnya, dan banyaknya asap per detik saat menarik gas. Aspal sekitar 0,3, jadi asapnya harus lebih terang (bensin) atau lebih gelap (solar) supaya terlihat. */
type Fume = readonly [veil: number, tone: number, rate: number];
const [PETROL, OLD_PETROL, DIESEL, HEAVY, BIKE]: Fume[] = [[0.1, 0.8, 1.2], [0.36, 0.8, 5], [0.4, 0.09, 6], [0.36, 0.09, 12], [0.14, 0.8, 1.6]];
/** Yang bertenaga listrik atau dikayuh tidak berasap. */
const SMOKE: Partial<Record<FleetKind, Fume>> = {
  hatchback: PETROL, citycar: PETROL, sedan: PETROL, taxi: PETROL, suv: PETROL, mpv: PETROL, ambulance: PETROL, angkot: OLD_PETROL,
  minibus: DIESEL, pickup: DIESEL, boxtruck: DIESEL, truck: HEAVY, bus: HEAVY, motor: BIKE, bebek: BIKE, sport: BIKE, ojek: BIKE,
};
const LITTER = [["#8a7a2c", "#6f5a24", "#93732f", "#5f6a2a"], ["#e6a5bd", "#f0c3cf", "#d98aa8", "#8a7a2c"]];

interface Bird {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** 0 berdiri dengan sayap terlipat, 1 terbang. */
  fly: number;
  phase: number;
  vx: number;
  vy: number;
  vz: number;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Kawanan merpati: satu berputar di atas kota, satu mematuk di bawah pohon sampai ada yang mendekat. */
export class Flock {
  readonly birds: Bird[] = Array.from({ length: BIRDS }, (_, i) => ({ x: 0, y: -50, z: 0, yaw: 0, fly: 1, phase: i * 1.7, vx: 0, vy: 0, vz: 0 }));
  /** `away` belum ada kawanan di tanah, `rest` mematuk, `flee` terbang pergi. */
  state: "away" | "rest" | "flee" = "away";
  private wait = 1;
  private clock = 0;
  private readonly centre = { x: NaN, z: NaN, r: 24, h: 30 };

  constructor(private readonly random: () => number = Math.random) {}

  update(dt: number, viewer: { x: number; z: number }, trees: () => Tree[], offRoad: Surroundings["offRoad"]): void {
    this.clock += dt;
    this.circle(dt, viewer);
    const ground = this.birds.slice(SKY_BIRDS);
    if (this.state === "away") {
      this.wait -= dt;
      if (this.wait <= 0) this.land(ground, viewer, trees(), offRoad);
      return;
    }
    if (this.state === "rest") {
      const far = Math.min(...ground.map((b) => Math.hypot(b.x - viewer.x, b.z - viewer.z)));
      if (far > 75) this.leave(3);
      else if (far < SHY) {
        this.state = "flee";
        this.wait = 6;
        for (const b of ground) {
          const d = Math.max(0.5, Math.hypot(b.x - viewer.x, b.z - viewer.z));
          const turn = Math.atan2((b.x - viewer.x) / d, (b.z - viewer.z) / d) + (this.random() - 0.5) * 1.3;
          const pace = 3.5 + this.random() * 2.5;
          Object.assign(b, { vx: Math.sin(turn) * pace, vz: Math.cos(turn) * pace, vy: 2.6 + this.random() * 1.6 });
        }
      } else for (const b of ground) if (this.random() < dt * 0.35) b.yaw += (this.random() - 0.5) * 1.6;
      return;
    }
    this.wait -= dt;
    for (const b of ground) {
      b.fly = Math.min(1, b.fly + dt * 7);
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      const hurry = 1 + dt * 0.5;
      b.vx *= hurry;
      b.vz *= hurry;
      b.yaw += wrap(Math.atan2(b.vx, b.vz) - b.yaw) * Math.min(1, dt * 9);
    }
    if (this.wait <= 0) this.leave(10 + this.random() * 14);
  }

  private leave(wait: number): void {
    this.state = "away";
    this.wait = wait;
    for (const b of this.birds.slice(SKY_BIRDS)) b.y = -50;
  }

  private land(ground: Bird[], viewer: { x: number; z: number }, trees: Tree[], offRoad: Surroundings["offRoad"]): void {
    this.wait = 2;
    const far = trees.filter((t) => Math.hypot(t.x - viewer.x, t.z - viewer.z) > 15);
    const tree = far[Math.floor(this.random() * far.length)];
    if (!tree) return;
    const road = offRoad(tree.x, tree.z);
    // Di trotoar sempit burungnya di sisi yang jauh dari aspal; di taman melingkari pohonnya.
    const street = road !== null && road.gap < 5;
    const away = road ? Math.atan2(road.dx, road.dz) : 0;
    for (const b of ground) {
      const a = street ? away + (this.random() - 0.5) * 2.4 : this.random() * 6.28;
      const r = street ? 0.4 + this.random() * 0.7 : 1 + this.random() * 2.4;
      Object.assign(b, { x: tree.x + Math.sin(a) * r, y: RAISED_Y, z: tree.z + Math.cos(a) * r, yaw: this.random() * 6.28, fly: 0, vx: 0, vy: 0, vz: 0 });
    }
    this.state = "rest";
  }

  private circle(dt: number, viewer: { x: number; z: number }): void {
    const { centre } = this;
    if (!(Math.hypot(centre.x - viewer.x, centre.z - viewer.z) < 150)) {
      const a = this.random() * 6.28;
      const d = Number.isNaN(centre.x) ? 50 : 120;
      Object.assign(centre, { x: viewer.x + Math.sin(a) * d, z: viewer.z + Math.cos(a) * d, r: 17 + this.random() * 12, h: 24 + this.random() * 12 });
    }
    for (let i = 0; i < SKY_BIRDS; i++) {
      const b = this.birds[i];
      const lag = (i % 5) * 0.07 + i * 0.028;
      const r = centre.r + Math.sin(this.clock * 0.31 + i) * 1.6 + (i % 4) * 1.1;
      const t = this.clock * 0.36 - lag;
      const [x, z] = [centre.x + Math.cos(t) * r + Math.sin(t * 0.37) * 9, centre.z + Math.sin(t) * r];
      if (dt > 0 && b.y > 0) b.yaw = Math.atan2(x - b.x, z - b.z);
      Object.assign(b, { x, z, y: centre.h + Math.sin(t * 1.7) * 3 + Math.sin(i * 2.3 + this.clock * 0.8) * 0.7, fly: 1 });
    }
  }
}

/** Jarak dari paruh ke ekor, tinggi sumbu, jari-jari, dan terangnya: paruh, kepala, leher, dada, badan, pangkal ekor. */
const BODY = [[0.185, 0.2, 0.004, 0.9], [0.155, 0.21, 0.026, 0.62], [0.125, 0.212, 0.03, 0.62], [0.095, 0.185, 0.03, 0.5], [0.045, 0.14, 0.055, 0.78], [-0.03, 0.125, 0.06, 1.05], [-0.1, 0.13, 0.036, 1.15], [-0.14, 0.135, 0.012, 1]] as const;

/** Badan bulat, ekor, kaki, dan dua sayap; `aWing` jarak dari badan, negatif di kiri; `aShade` terang bulunya. */
function birdShape(): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  const at: number[] = [];
  const wing: number[] = [];
  const shade: number[] = [];
  const index: number[] = [];
  /** Titik: x, y, z, jarak sayap, terang. */
  const add = (points: [number, number, number, number, number][], faces: number[]) => {
    const base = wing.length;
    for (const [x, y, z, w, light] of points) {
      at.push(x, y, z);
      wing.push(w);
      shade.push(light);
    }
    index.push(...faces.map((f) => f + base));
  };
  const sides = 6;
  const ring: [number, number, number, number, number][] = [];
  const skin: number[] = [];
  BODY.forEach(([z, y, r, light], j) => {
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      ring.push([Math.sin(a) * r, y + Math.cos(a) * r, z, 0, light * (0.78 + 0.32 * Math.cos(a))]);
      if (!j) continue;
      const [b, n] = [(j - 1) * sides, (k + 1) % sides];
      skin.push(b + k, b + n, b + sides + k, b + n, b + sides + n, b + sides + k);
    }
  });
  add(ring, skin);
  // Ekor melebar dengan ujung gelap.
  add([[0.012, 0.142, -0.12, 0, 1], [-0.012, 0.142, -0.12, 0, 1], [0.034, 0.125, -0.215, 0, 0.35], [-0.034, 0.125, -0.215, 0, 0.35]], [0, 1, 2, 1, 3, 2]);
  for (const s of [1, -1]) {
    add([[0.022 * s, 0.08, 0.004, 0, 1.5], [0.022 * s, 0.08, -0.008, 0, 1.5], [0.022 * s, 0, 0.022, 0, 1.5], [0.03 * s, 0, 0.004, 0, 1.5]], [0, 1, 2, 1, 3, 2]);
    add([[0.03 * s, 0.17, 0.07, 0.05 * s, 1.1], [0.03 * s, 0.17, -0.09, 0.05 * s, 1.1], [0.17 * s, 0.17, 0.08, 0.5 * s, 1], [0.17 * s, 0.17, -0.08, 0.5 * s, 0.6], [0.34 * s, 0.17, -0.05, s, 0.4]], [0, 1, 2, 1, 3, 2, 2, 3, 4]);
  }
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute("aWing", new THREE.Float32BufferAttribute(wing, 1));
  g.setAttribute("aShade", new THREE.Float32BufferAttribute(shade, 1));
  g.setIndex(index);
  return g;
}

const BLEND = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, premultipliedAlpha: true } as const;

export class Ambience {
  readonly group = new THREE.Group();
  readonly flock: Flock;
  private readonly from = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 4).fill(-100), 4);
  private readonly speed = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4);
  private readonly look = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4);
  private readonly puffs: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly drop = new THREE.InstancedBufferAttribute(new Float32Array(LEAVES * 4).fill(-100), 4);
  private readonly hue = new THREE.InstancedBufferAttribute(new Float32Array(LEAVES * 4), 4);
  private readonly leaves: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly pose = new THREE.InstancedBufferAttribute(new Float32Array(BIRDS * 4), 4);
  private readonly beat = new THREE.InstancedBufferAttribute(new Float32Array(BIRDS * 2), 2);
  private readonly birds: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly color = new THREE.Color();
  private clock = 0;
  private smokeUntil = 0;
  private leafUntil = 0;
  private nextPuff = 0;
  private nextLeaf = 0;
  private nearby: Tree[] = [];
  private refresh = 0;

  constructor(city: CityLight, private readonly random: () => number = Math.random) {
    this.flock = new Flock(random);
    const shared = { ...city.uniforms, uNow: { value: 0 }, uSky: { value: new THREE.Color() }, uWind: { value: new THREE.Vector2() } };
    const quad = () => {
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      return g;
    };
    const smoke = quad();
    smoke.setAttribute("aFrom", this.from);
    smoke.setAttribute("aSpeed", this.speed);
    smoke.setAttribute("aLook", this.look);
    smoke.instanceCount = PUFFS;
    this.puffs = new THREE.Mesh(smoke, new THREE.ShaderMaterial({
      ...BLEND,
      uniforms: shared,
      vertexShader: `${CITY_HEAD}
        attribute vec4 aFrom; attribute vec4 aSpeed; attribute vec4 aLook;
        uniform float uNow; uniform vec3 uSky; uniform vec2 uWind;
        varying vec2 vAt; varying vec3 vLight; varying float vVeil;
        void main() {
          float t = uNow - aFrom.w;
          float age = t / max(0.01, aSpeed.w);
          vAt = position.xy;
          if (age < 0.0 || age >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          float slow = (1.0 - exp(-2.6 * t)) / 2.6;
          vec3 p = aFrom.xyz + aSpeed.xyz * slow + vec3(uWind.x, 0.3, uWind.y) * t * min(1.0, t);
          vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          float size = aLook.x * (0.25 + 0.75 * sqrt(age));
          p += right * position.x * size + up * position.y * size;
          vec4 pool = poolAt(p.xz) * uNight;
          vec3 tone = mix(vec3(1.0, 0.86, 0.68), vec3(1.0), aLook.w) * aLook.y;
          vLight = tone * (uSky + pool.rgb * 0.4 + vec3(1.0, 0.94, 0.82) * pool.a * 0.35);
          vVeil = aLook.z * smoothstep(0.0, 0.1, age) * pow(1.0 - age, 1.3) * smoothstep(0.8, 2.4, length(cameraPosition - p));
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        varying vec2 vAt; varying vec3 vLight; varying float vVeil;
        void main() {
          float veil = vVeil * smoothstep(1.0, 0.0, length(vAt));
          gl_FragColor = vec4(vLight, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * veil, veil);
        }`,
    }));

    const leaf = quad();
    leaf.setAttribute("aFrom", this.drop);
    leaf.setAttribute("aHue", this.hue);
    leaf.instanceCount = LEAVES;
    this.leaves = new THREE.Mesh(leaf, new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: shared,
      vertexShader: `${CITY_HEAD}
        attribute vec4 aFrom; attribute vec4 aHue;
        uniform float uNow; uniform vec3 uSky; uniform vec2 uWind;
        varying vec2 vAt; varying vec3 vLight;
        void main() {
          float t = uNow - aFrom.w;
          float age = t / max(0.01, aHue.w);
          vAt = position.xy;
          if (age < 0.0 || age >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          float phase = aFrom.w * 7.0 + aFrom.x;
          vec3 p = aFrom.xyz;
          p.y = mix(aFrom.y, ${(RAISED_Y + 0.02).toFixed(3)}, age);
          p.xz += uWind * t * 0.55 + vec2(sin(t * 1.9 + phase), cos(t * 1.5 + phase * 1.3)) * 0.5 * min(1.0, t);
          // Daun berayun dan berputar selama jatuh.
          float spin = t * 2.4 + phase, tilt = sin(t * 3.1 + phase) * 1.1;
          vec3 along = vec3(cos(spin), sin(tilt) * 0.6, sin(spin));
          vec3 across = vec3(-sin(spin), sin(tilt + 1.4) * 0.5, cos(spin));
          float size = 0.075 * smoothstep(1.0, 0.96, age);
          p += along * position.x * size + across * position.y * size * 0.5;
          vec4 pool = poolAt(p.xz) * uNight;
          vLight = aHue.rgb * (uSky * 1.1 + pool.rgb * 0.5);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        varying vec2 vAt; varying vec3 vLight;
        void main() {
          if (abs(vAt.y) > 1.0 - vAt.x * vAt.x) discard;
          gl_FragColor = vec4(vLight * (0.8 + 0.3 * step(0.12, abs(vAt.y))), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));

    const shape = birdShape();
    shape.setAttribute("aPose", this.pose);
    shape.setAttribute("aBeat", this.beat);
    shape.instanceCount = BIRDS;
    this.birds = new THREE.Mesh(shape, new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: shared,
      vertexShader: `${CITY_HEAD}
        attribute float aWing; attribute float aShade; attribute vec4 aPose; attribute vec2 aBeat;
        uniform float uNow; uniform vec3 uSky;
        varying vec3 vLight;
        void main() {
          if (aPose.y < -10.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          vec3 p = position;
          float open = aBeat.x;
          // Mengepak beberapa kali, lalu melayang sebentar.
          float glide = smoothstep(-0.2, 0.5, sin(uNow * 0.9 + aBeat.y));
          float flap = sin(uNow * 21.0 + aBeat.y * 5.0) * mix(0.16, 1.0, glide) * open;
          float reach = abs(aWing);
          p.y += flap * reach * 0.2 + reach * 0.05 * open;
          // Sayap terlipat menempel di sisi badan.
          if (reach > 0.0) {
            p.x = mix(sign(aWing) * (0.052 + reach * 0.012), p.x, open);
            p.y = mix(0.165 - max(0.0, position.z) * 0.2 - step(0.0, position.z) * 0.02 - reach * 0.03, p.y, open);
          }
          p.z = mix(position.z * 0.9 - reach * 0.1, position.z, open);
          // Di tanah kepalanya turun naik mematuk.
          float peck = (1.0 - open) * smoothstep(0.35, 0.9, sin(uNow * (2.2 + fract(aBeat.y) * 1.6) + aBeat.y * 9.0));
          p.y -= peck * max(0.0, position.z - 0.03) * 1.15 * step(0.1, position.y);
          float s = sin(aPose.w), c = cos(aPose.w);
          p = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c) + aPose.xyz;
          float shade = mix(0.2, 0.42, fract(aBeat.y * 0.37)) * aShade;
          vec4 pool = poolAt(p.xz) * uNight;
          vLight = vec3(0.92, 0.96, 1.05) * shade * (uSky + pool.rgb * 0.4 * step(aPose.y, 6.0));
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        varying vec3 vLight;
        void main() {
          gl_FragColor = vec4(vLight, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    for (const mesh of [this.puffs, this.leaves, this.birds]) {
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.group.add(mesh);
    }
    this.puffs.renderOrder = 5;
  }

  update(dt: number, at: Surroundings): void {
    this.clock += dt;
    const { uniforms } = this.puffs.material;
    uniforms.uNow.value = this.clock;
    uniforms.uSky.value.copy(at.sky);
    // Arah angin sama dengan hujan: "dari" barat bertiup ke timur.
    const wind = (at.wind.from * Math.PI) / 180;
    uniforms.uWind.value.set(-Math.sin(wind), Math.cos(wind)).multiplyScalar(at.wind.speed * 0.22);
    if (dt > 0) {
      this.refresh -= dt;
      if (this.refresh <= 0) {
        this.refresh = 0.7;
        this.nearby = at.trees(NEAR);
      }
      this.exhaust(dt, at);
      this.foliage(dt, at);
      this.fly(dt, at);
    }
    this.puffs.visible = this.clock < this.smokeUntil;
    this.leaves.visible = this.clock < this.leafUntil;
  }

  private exhaust(dt: number, at: Surroundings): void {
    const { camera, car, wet } = at;
    const puff = (p: Tailpipe, [veil, shade, rate]: Fume, effort: number, thick = 1) => {
      if (this.random() > rate * effort * dt) return;
      const [dx, dz] = [Math.sin(p.yaw), Math.cos(p.yaw)];
      const back = p.size.z - p.size.l / 2 - 0.05;
      const side = p.size.w * -0.3;
      const tone = shade * (0.85 + this.random() * 0.3);
      const big = p.kind === "bus" || p.kind === "truck" ? 1.7 : FLEET[p.kind].bike ? 0.55 : 0.85;
      this.puff(p.x + dx * back + dz * side, p.y + 0.3, p.z + dz * back - dx * side, dx * (p.speed * 0.5 - 0.9), 0.25, dz * (p.speed * 0.5 - 0.9), 0.9 + this.random() * 0.8, big, tone, veil * thick, 1);
    };
    for (const p of at.traffic) {
      if (Math.abs(p.x - camera.x) > NEAR || Math.abs(p.z - camera.z) > NEAR) continue;
      const fume = SMOKE[p.kind];
      if (!fume) continue;
      // Paling pekat saat baru berjalan dari lampu merah.
      const effort = p.speed < 0.3 ? 0.35 : p.speed < 6 ? 1.4 : 0.5;
      puff(p, fume, effort, p.speed < 6 ? 1 : 0.8);
    }
    if (!car) return;
    const { pipe, throttle, wheels } = car;
    const fume = SMOKE[pipe.kind];
    if (fume) puff(pipe, fume, 0.6 + throttle * 3 * Math.max(0.25, 1 - pipe.speed / 14));
    const dry = Math.max(0, 1 - wet * 3);
    if (!dry) return;
    for (const w of wheels) {
      if (!w.grounded) continue;
      const { x, y, z } = w.contact;
      const drift = () => (this.random() - 0.5) * 1.2;
      if (w.slip > 0.35 && y < RAISED_Y * 0.6 && this.random() < w.slip * 26 * dt) this.puff(x, y + 0.1, z, drift(), 0.4, drift(), 0.7 + this.random() * 0.8, 1.1, 0.85, 0.2 * dry, 1);
      if (w.front && !FLEET[pipe.kind].bike) continue;
      // Tanah, rumput, dan trotoar berdebu; aspal hanya sedikit.
      const loose = y > RAISED_Y * 0.6;
      const pace = Math.max(0, pipe.speed - (loose ? 3 : 9));
      if (this.random() < pace * (loose ? 2.2 : 0.35) * dt) this.puff(x, y + 0.08, z, drift(), 0.35, drift(), 0.8 + this.random() * 0.9, loose ? 1.4 : 1.1, 0.52, (loose ? 0.42 : 0.07) * dry, 0);
    }
  }

  private puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, tone: number, veil: number, grey: 0 | 1): void {
    const i = this.nextPuff;
    this.nextPuff = (i + 1) % PUFFS;
    this.from.setXYZW(i, x, y, z, this.clock);
    this.speed.setXYZW(i, vx, vy, vz, life);
    this.look.setXYZW(i, size, tone, veil, grey);
    this.smokeUntil = Math.max(this.smokeUntil, this.clock + life);
    this.from.needsUpdate = this.speed.needsUpdate = this.look.needsUpdate = true;
  }

  private foliage(dt: number, at: Surroundings): void {
    const trees = this.nearby;
    if (!trees.length || this.random() > dt * Math.min(7, 0.4 * trees.length) * (0.6 + at.wind.speed * 0.15)) return;
    const tree = trees[Math.floor(this.random() * trees.length)];
    if (tree.type === 2) return;
    const i = this.nextLeaf;
    this.nextLeaf = (i + 1) % LEAVES;
    const [a, r] = [this.random() * 6.28, Math.sqrt(this.random()) * 2.4 * tree.scale];
    const height = (3.6 + this.random() * 2.4) * tree.scale;
    const life = height / (0.9 + this.random() * 0.5);
    const hues = LITTER[tree.type];
    this.color.set(hues[Math.floor(this.random() * hues.length)]);
    this.drop.setXYZW(i, tree.x + Math.cos(a) * r, height, tree.z + Math.sin(a) * r, this.clock);
    this.hue.setXYZW(i, this.color.r, this.color.g, this.color.b, life);
    this.leafUntil = Math.max(this.leafUntil, this.clock + life);
    this.drop.needsUpdate = this.hue.needsUpdate = true;
  }

  private fly(dt: number, at: Surroundings): void {
    this.birds.visible = at.night < 0.55 && at.rain < 0.12;
    if (!this.birds.visible) return;
    this.flock.update(dt, at.viewer, () => this.nearby, at.offRoad);
    this.flock.birds.forEach((b, i) => {
      this.pose.setXYZW(i, b.x, b.y, b.z, b.yaw);
      this.beat.setXY(i, b.fly, b.phase);
    });
    this.pose.needsUpdate = this.beat.needsUpdate = true;
  }

  dispose(): void {
    for (const mesh of [this.puffs, this.leaves, this.birds]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
