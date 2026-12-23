import * as THREE from "three";

const SIZE = 64;

/**
 * Gumpalan tiga dimensi yang berulang mulus: R gumpal besar, G keriting halus.
 * Dilukis sekali di GPU, satu lapis demi satu lapis.
 */
const PAINT = /* glsl */ `
uniform float uLayer;
vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
float value(vec3 p, float period) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float s = 0.0;
  for (int k = 0; k < 8; k++) {
    vec3 o = vec3(k & 1, (k >> 1) & 1, (k >> 2) & 1);
    vec3 w = mix(1.0 - f, f, o);
    s += hash33(mod(i + o, period)).x * w.x * w.y * w.z;
  }
  return s;
}
float puff(vec3 p, float period) {
  vec3 i = floor(p), f = fract(p);
  float d = 1.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 o = vec3(x, y, z);
    vec3 r = o + hash33(mod(i + o, period) + 17.0) - f;
    d = min(d, dot(r, r));
  }
  return 1.0 - sqrt(d);
}
void main() {
  vec3 p = vec3(gl_FragCoord.xy, uLayer + 0.5) / ${SIZE}.0;
  float base = value(p * 4.0, 4.0) * 0.5 + value(p * 8.0, 8.0) * 0.3 + value(p * 16.0, 16.0) * 0.2;
  float bulge = puff(p * 4.0, 4.0) * 0.6 + puff(p * 8.0, 8.0) * 0.28 + puff(p * 16.0, 16.0) * 0.12;
  float curl = puff(p * 8.0, 8.0) * 0.5 + puff(p * 16.0, 16.0) * 0.32 + value(p * 32.0, 32.0) * 0.18;
  // Direntangkan supaya seluruh rentang 0 sampai 1 terpakai.
  gl_FragColor = vec4(clamp((base * 0.35 + bulge * 0.65 - 0.36) / 0.34, 0.0, 1.0), clamp((curl - 0.25) / 0.45, 0.0, 1.0), clamp((base - 0.28) / 0.44, 0.0, 1.0), 1.0);
}`;

export function createCloudNoise(renderer: THREE.WebGLRenderer): THREE.WebGL3DRenderTarget {
  const target = new THREE.WebGL3DRenderTarget(SIZE, SIZE, SIZE, { depthBuffer: false });
  const { texture } = target;
  texture.format = THREE.RGBAFormat;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping;
  const material = new THREE.ShaderMaterial({
    vertexShader: "void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }", fragmentShader: PAINT, uniforms: { uLayer: { value: 0 } }, depthTest: false, depthWrite: false, toneMapped: false,
  });
  const triangle = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const quad = new THREE.Mesh(triangle, material);
  quad.frustumCulled = false;
  const scene = new THREE.Scene().add(quad);
  const camera = new THREE.Camera();
  const before = renderer.getRenderTarget();
  for (let i = 0; i < SIZE; i++) {
    material.uniforms.uLayer.value = i;
    renderer.setRenderTarget(target, i);
    renderer.render(scene, camera);
  }
  renderer.setRenderTarget(before);
  triangle.dispose();
  material.dispose();
  return target;
}

/** Awan kumulus: lapisan setebal 1,1 km, diterangi matahari dari arah sebenarnya. Satuan kilometer. */
export const CLOUDS = /* glsl */ `
uniform sampler3D uPuffs;
const float DECK = 1.0;
const float THICK = 1.15;
// Tingkat 0 disebut jelas: turunan layar tidak tersedia di dalam perulangan, dan hasilnya awan hilang.
vec4 puffs(vec3 at) { return textureLod(uPuffs, at, 0.0); }
float density(vec3 p, bool fine) {
  float h = (p.y - DECK) / THICK;
  if (h < 0.0 || h > 1.0) return 0.0;
  // Hamparan besar menentukan di mana awan berkumpul; sisanya langit terbuka.
  float field = puffs(vec3(p.xz * 0.085 + 0.57, 0.21)).b * 0.62 + puffs(vec3(p.xz * 0.21 + 0.11, 0.63)).b * 0.38;
  float gate = mix(0.82, 0.02, uClouds);
  float cover = smoothstep(gate - 0.14, gate + 0.12, field) * mix(0.98, 1.12, uClouds);
  if (cover <= 0.0) return 0.0;
  // Dasar rata dan puncak membulat, makin menyatu bila mendung.
  float shape = smoothstep(0.0, 0.09, h) * mix(1.0 - h * h, 1.0 - 0.55 * h, uClouds);
  float body = puffs(p * vec3(0.4, 0.5, 0.4)).r;
  float d = body - 1.0 + cover * shape;
  if (d <= 0.0) return 0.0;
  if (fine) d -= (1.0 - puffs(p * 1.7 + 0.3).g) * 0.26 + (0.6 - puffs(p.zxy * 4.3).g) * 0.15;
  return clamp(d * 7.0, 0.0, 1.0);
}
/** rgb cahaya awan yang sudah dikalikan tutupan, a sisa langit yang tembus. */
vec4 cloudsAlong(vec3 d, float jitter) {
  float from = DECK / d.y;
  float to = min((DECK + THICK) / d.y, from + 9.0);
  float step_ = (to - from) / float(STEPS);
  float t = from + step_ * jitter;
  float clear = 1.0;
  vec3 light = vec3(0.0);
  float mu = dot(d, uKey);
  float phase = 0.72 + 0.5 * pow(max(mu, 0.0), 6.0) + 0.28 * mu * mu;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = d * t;
    float m = density(p, true);
    if (m > 0.0) {
      float toward = 0.0;
      for (int k = 1; k <= 4; k++) toward += density(p + uKey * 0.085 * float(k * k), k < 3) * (0.7 + 0.5 * float(k));
      float sunny = exp(-toward * 0.62) * 0.85 + 0.15 * exp(-toward * 0.1);
      float h = clamp((p.y - DECK) / THICK, 0.0, 1.0);
      vec3 glow = uCloudDark * (0.36 + 0.62 * h) + uCloudLight * sunny * phase * uCloudPower;
      float keep = exp(-m * step_ * 26.0);
      light += glow * clear * (1.0 - keep);
      clear *= keep;
      if (clear < 0.02) break;
    }
    t += step_;
  }
  return vec4(light, clear);
}
`;
