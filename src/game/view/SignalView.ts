import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { RoadGraph } from "../geo/roadGraph";
import { SIGNAL_BOX, type Signals } from "../traffic/Signals";
import type { CityLight } from "../world/CityLight";
import { size } from "../world/streetSizes";

const ARM = 3.65;
/** Setengah tinggi kotak lampu. */
const BOX = 0.56;
/** Titik tengah kotak di atas jalan dan di tiang; aturan menghitung dari sisi bawah kotaknya. */
const HIGH = size("signalHigh") + BOX;
const LOW = size("signalLow") + BOX;
/** Ujung tiang dan tinggi lengan. */
const TOP = HIGH + 0.77;
/** Lensa mengisi 0,82 lebar muka lampu, lihat FACE_SHADER. */
const FACE = { w: size("signalLens") / 0.82, h: 1.02 };
const COUNTER = 0.42;

/** Tiang, lengan, dan kotak lampu; muka lampu digambar satu shader dengan penghitung mundur. */
export class SignalView {
  readonly group = new THREE.Group();
  readonly night = { value: 0 };
  private readonly frames: THREE.InstancedMesh;
  private readonly faces: THREE.InstancedMesh;
  private readonly state: THREE.InstancedBufferAttribute;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly glow: THREE.ShaderMaterial;
  private last = "";

  constructor(private readonly signals: Signals, private readonly graph: RoadGraph) {
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: string) => {
      const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z);
      return paint(g, color);
    };
    // Lokal: +Z arah laju kendaraan, +X kiri. Muka lampu menghadap -Z ke pengemudi yang datang.
    const steel = "#c9b53a";
    const dark = "#14161a";
    const frame = mergeGeometries([
      paint(new THREE.CylinderGeometry(0.075, 0.1, TOP, 8).translate(0, TOP / 2, 0), steel),
      paint(new THREE.CylinderGeometry(0.045, 0.06, ARM, 6).rotateZ(Math.PI / 2).translate(-ARM / 2, HIGH + 0.6, 0), steel),
      box(SIGNAL_BOX * 2, BOX * 2, 0.2, -ARM + 0.1, HIGH, -0.04, dark),
      box(0.5, 0.46, 0.16, -ARM + 0.62, HIGH + 0.3, -0.03, dark),
      box(SIGNAL_BOX * 2, BOX * 2, 0.2, 0, LOW, -0.16, dark),
      box(0.34, 0.5, 0.3, 0, 0.25, 0, "#8d8f8c"),
    ])!;
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.15 });
    const n = signals.heads.length;
    this.frames = new THREE.InstancedMesh(frame, this.material, Math.max(1, n));
    this.frames.castShadow = this.frames.receiveShadow = true;

    this.glow = new THREE.ShaderMaterial({
      uniforms: { uNight: this.night },
      vertexShader: `attribute vec3 aState; varying vec2 vUv; varying vec3 vState;
        void main() { vUv = uv; vState = aState; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: FACE_SHADER,
    });
    const plane = new THREE.PlaneGeometry(1, 1).rotateY(Math.PI);
    this.state = new THREE.InstancedBufferAttribute(new Float32Array(n * 9), 3).setUsage(THREE.DynamicDrawUsage);
    plane.setAttribute("aState", this.state);
    this.faces = new THREE.InstancedMesh(plane, this.glow, Math.max(1, n * 3));

    const m = new THREE.Matrix4();
    const local = new THREE.Matrix4();
    signals.heads.forEach((h, i) => {
      const p = signals.pole(h, graph.edges[h.edge].width);
      m.makeRotationY(Math.atan2(h.dx, h.dz)).setPosition(p.x, 0, p.z);
      this.frames.setMatrixAt(i, m);
      const place = (k: number, x: number, y: number, z: number, w: number, height: number) => {
        local.makeScale(w, height, 1).setPosition(x, y, z);
        this.faces.setMatrixAt(i * 3 + k, local.premultiply(m));
      };
      place(0, -ARM + 0.1, HIGH, -0.145, FACE.w, FACE.h);
      place(1, 0, LOW, -0.265, FACE.w, FACE.h);
      place(2, -ARM + 0.62, HIGH + 0.3, -0.115, COUNTER, COUNTER * 0.86);
    });
    this.frames.count = n;
    this.faces.count = n * 3;
    this.frames.computeBoundingSphere();
    this.faces.computeBoundingSphere();
    this.group.add(this.frames, this.faces);
  }

  /** `flashing` untuk mode kuning berkedip saat jalan ditutup bagi lalu lintas. */
  update(clock: number, flashing: boolean): void {
    const blink = clock % 1 < 0.55;
    const values = this.signals.heads.map((h) => {
      if (flashing) return [blink ? 1 : -1, 0];
      const { color, left } = this.signals.state(h);
      return [color === "red" ? 0 : color === "yellow" ? 1 : 2, color === "yellow" ? 0 : Math.min(99, Math.ceil(left))];
    });
    const key = values.join();
    if (key === this.last) return;
    this.last = key;
    values.forEach(([lamp, left], i) => {
      for (let k = 0; k < 3; k++) this.state.setXYZ(i * 3 + k, lamp, left, k === 2 ? 1 : 0);
    });
    this.state.needsUpdate = true;
  }

  /** Pendar lampu yang menyala, terlihat dari arah pengemudi. */
  shine(city: CityLight, near: (x: number, z: number) => boolean): void {
    const TONES = [[1, 0.08, 0.04], [1, 0.6, 0.08], [0.1, 1, 0.45]];
    this.signals.heads.forEach((h, i) => {
      if (!near(h.x, h.z)) return;
      const lamp = this.state.getX(i * 3);
      if (lamp < 0) return;
      const [r, g, b] = TONES[lamp];
      const p = this.signals.pole(h, this.graph.edges[h.edge].width);
      const drop = (1 - lamp) * 0.34;
      // Lengan menjorok ke kanan tiang, di atas jalan.
      city.glow(p.x - h.dz * (ARM - 0.1), HIGH + drop, p.z + h.dx * (ARM - 0.1), 0.85, r, g, b, 0.75, -h.dx, -h.dz);
      city.glow(p.x, LOW + drop, p.z, 0.6, r, g, b, 0.6, -h.dx, -h.dz);
    });
  }

  dispose(): void {
    this.frames.geometry.dispose();
    this.frames.dispose();
    this.faces.geometry.dispose();
    this.faces.dispose();
    this.material.dispose();
    this.glow.dispose();
  }
}

function paint(g: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const c = new THREE.Color(color);
  const n = g.getAttribute("position").count;
  const data = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(data, i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(data, 3));
  return g;
}

/** Tiga lampu bulat, atau angka dua digit dengan tujuh ruas. */
const FACE_SHADER = /* glsl */ `
uniform float uNight;
varying vec2 vUv;
varying vec3 vState;
float bar(vec2 p, vec2 a, vec2 b) {
  vec2 d = b - a;
  float t = clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0);
  return 1.0 - smoothstep(0.055, 0.085, length(p - a - d * t));
}
float digit(vec2 p, int n) {
  // Bit: atas, kiri atas, kanan atas, tengah, kiri bawah, kanan bawah, bawah.
  int bits[10] = int[10](119, 36, 93, 109, 46, 107, 123, 37, 127, 111);
  int b = bits[n];
  float v = 0.0;
  if ((b & 1) != 0) v = max(v, bar(p, vec2(0.12, 0.92), vec2(0.42, 0.92)));
  if ((b & 2) != 0) v = max(v, bar(p, vec2(0.06, 0.86), vec2(0.06, 0.56)));
  if ((b & 4) != 0) v = max(v, bar(p, vec2(0.48, 0.86), vec2(0.48, 0.56)));
  if ((b & 8) != 0) v = max(v, bar(p, vec2(0.12, 0.5), vec2(0.42, 0.5)));
  if ((b & 16) != 0) v = max(v, bar(p, vec2(0.06, 0.44), vec2(0.06, 0.14)));
  if ((b & 32) != 0) v = max(v, bar(p, vec2(0.48, 0.44), vec2(0.48, 0.14)));
  if ((b & 64) != 0) v = max(v, bar(p, vec2(0.12, 0.08), vec2(0.42, 0.08)));
  return v;
}
void main() {
  vec3 colors[3] = vec3[3](vec3(1.0, 0.07, 0.03), vec3(1.0, 0.62, 0.05), vec3(0.08, 1.0, 0.42));
  int lamp = int(vState.x + 0.5);
  vec3 c = vec3(0.012);
  if (vState.z > 0.5) {
    if (vState.y > 0.5 && vState.x >= 0.0) {
      int n = int(vState.y + 0.5);
      vec2 p = vec2(vUv.x * 1.5 - 0.16, vUv.y * 1.24 - 0.12);
      float v = n > 9 ? digit(p, n / 10) : 0.0;
      v = max(v, digit(p - vec2(0.66, 0.0), n % 10));
      c = mix(c, colors[lamp] * 1.7, v);
    }
  } else {
    float row = floor((1.0 - vUv.y) * 3.0);
    vec2 q = vec2(vUv.x - 0.5, fract(vUv.y * 3.0) - 0.5);
    // Lensa bundar walau tiap petaknya tidak persegi.
    float disc = 1.0 - smoothstep(0.38, 0.44, length(q * vec2(1.0, ${(FACE.h / 3 / FACE.w).toFixed(3)})));
    bool on = vState.x >= 0.0 && int(row) == lamp;
    vec3 lampColor = colors[int(row)];
    // Butiran LED terlihat dari dekat.
    float dots = 0.8 + 0.2 * cos(q.x * 60.0) * cos(q.y * 60.0);
    c = mix(c, lampColor * (on ? 1.9 * dots + uNight : 0.05), disc);
  }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
