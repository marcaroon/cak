import * as THREE from "three";

/** Jenuh, kontras, dan sedikit pergeseran warna: bayangan ke biru, sorotan ke hangat. */
const GRADE = { saturation: 1.14, contrast: 0.3, shadow: [-0.006, 0.001, 0.012], light: [0.014, 0.004, -0.014] } as const;
const glsl = (v: readonly number[]) => `vec3(${v.map((n) => n.toFixed(4)).join(", ")})`;

THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  "vec3 CustomToneMapping( vec3 color ) { return color; }",
  /* glsl */ `
vec3 CustomToneMapping( vec3 color ) {
  color = ACESFilmicToneMapping( color );
  color = max( mix( vec3( dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ) ), color, ${GRADE.saturation.toFixed(3)} ), 0.0 );
  vec3 g = sqrt( color );
  g = mix( g, g * g * ( 3.0 - 2.0 * g ), ${GRADE.contrast.toFixed(3)} );
  float tone = dot( g, vec3( 0.3333 ) );
  g += mix( ${glsl(GRADE.shadow)}, ${glsl(GRADE.light)}, tone ) * smoothstep( 0.0, 0.12, tone );
  g = saturate( g );
  return g * g;
}`,
);

const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** Kurva film yang sama dengan shader di atas, untuk warna yang dihitung di luar GPU. */
export function filmColor(c: THREE.Color, exposure: number, out: THREE.Color): THREE.Color {
  const k = exposure / 0.6;
  const [r, g, b] = [c.r * k, c.g * k, c.b * k];
  const i = [0.59719 * r + 0.35458 * g + 0.04823 * b, 0.076 * r + 0.90834 * g + 0.01566 * b, 0.0284 * r + 0.13383 * g + 0.83777 * b];
  const f = i.map((v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081));
  const aces = [1.60475 * f[0] - 0.53108 * f[1] - 0.07367 * f[2], -0.10208 * f[0] + 1.10813 * f[1] - 0.00605 * f[2], -0.00327 * f[0] - 0.07276 * f[1] + 1.07602 * f[2]].map(clamp);
  const grey = 0.2126 * aces[0] + 0.7152 * aces[1] + 0.0722 * aces[2];
  const s = aces.map((v) => Math.sqrt(Math.max(0, grey + (v - grey) * GRADE.saturation))).map((v) => v + (v * v * (3 - 2 * v) - v) * GRADE.contrast);
  const tone = (s[0] + s[1] + s[2]) / 3;
  const weight = THREE.MathUtils.smoothstep(tone, 0, 0.12);
  const [x, y, z] = s.map((v, n) => clamp(v + (GRADE.shadow[n] + (GRADE.light[n] - GRADE.shadow[n]) * tone) * weight) ** 2);
  return out.setRGB(x, y, z);
}
