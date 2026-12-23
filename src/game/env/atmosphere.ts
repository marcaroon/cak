import * as THREE from "three";

/** Semua angka cahaya untuk satu keadaan langit. */
export interface Atmosphere {
  /** Arah cahaya utama: matahari, atau bulan sesudah gelap. */
  key: THREE.Vector3;
  keyColor: THREE.Color;
  keyPower: number;
  skyFill: THREE.Color;
  groundFill: THREE.Color;
  fillPower: number;
  zenith: THREE.Color;
  middle: THREE.Color;
  horizon: THREE.Color;
  warm: THREE.Color;
  warmPower: number;
  cloudLight: THREE.Color;
  cloudDark: THREE.Color;
  clouds: number;
  stars: number;
  /** Cahaya matahari yang tampak di langit, 0 bila tertutup awan. */
  disc: number;
  exposure: number;
  environment: number;
  /** Pengali jarak pandang kabut. */
  clarity: number;
}

export const createAtmosphere = (): Atmosphere => ({
  key: new THREE.Vector3(0, 1, 0), keyColor: new THREE.Color(), keyPower: 0,
  skyFill: new THREE.Color(), groundFill: new THREE.Color(), fillPower: 0,
  zenith: new THREE.Color(), middle: new THREE.Color(), horizon: new THREE.Color(), warm: new THREE.Color(), warmPower: 0,
  cloudLight: new THREE.Color(), cloudDark: new THREE.Color(), clouds: 0, stars: 0, disc: 1, exposure: 0.9, environment: 1, clarity: 1,
});

type Rgb = [number, number, number];
interface Key {
  alt: number;
  zenith: Rgb;
  middle: Rgb;
  horizon: Rgb;
  sun: Rgb;
  power: number;
  warm: Rgb;
  warmPower: number;
  fill: number;
  exposure: number;
  cloud: Rgb;
  shade: Rgb;
}

/**
 * Warna langit Surabaya menurut tinggi matahari, linear. Siang memutih karena
 * lembap, sore keemasan, malam jingga di cakrawala oleh lampu kota.
 */
const KEYS: Key[] = [
  { alt: -14, zenith: [0.0045, 0.007, 0.017], middle: [0.011, 0.013, 0.026], horizon: [0.05, 0.038, 0.036], sun: [1, 0.4, 0.2], power: 0, warm: [1, 0.4, 0.2], warmPower: 0, fill: 0.5, exposure: 1.18, cloud: [0.045, 0.037, 0.038], shade: [0.012, 0.012, 0.018] },
  { alt: -7, zenith: [0.016, 0.028, 0.075], middle: [0.055, 0.058, 0.12], horizon: [0.26, 0.14, 0.11], sun: [1, 0.4, 0.2], power: 0, warm: [1, 0.36, 0.16], warmPower: 0.12, fill: 0.62, exposure: 1.12, cloud: [0.17, 0.1, 0.12], shade: [0.04, 0.04, 0.075] },
  { alt: -1, zenith: [0.06, 0.11, 0.26], middle: [0.24, 0.24, 0.35], horizon: [0.88, 0.4, 0.17], sun: [1, 0.36, 0.13], power: 0.15, warm: [1, 0.42, 0.14], warmPower: 0.7, fill: 0.62, exposure: 1.04, cloud: [0.85, 0.42, 0.3], shade: [0.2, 0.17, 0.25] },
  { alt: 5, zenith: [0.09, 0.2, 0.43], middle: [0.4, 0.43, 0.52], horizon: [1.05, 0.63, 0.3], sun: [1, 0.52, 0.21], power: 3.2, warm: [1, 0.56, 0.22], warmPower: 0.68, fill: 0.8, exposure: 0.98, cloud: [1.1, 0.66, 0.38], shade: [0.42, 0.36, 0.44] },
  { alt: 14, zenith: [0.1, 0.26, 0.54], middle: [0.37, 0.52, 0.68], horizon: [0.9, 0.74, 0.53], sun: [1, 0.7, 0.41], power: 4.4, warm: [1, 0.74, 0.44], warmPower: 0.4, fill: 0.7, exposure: 0.92, cloud: [1.05, 0.86, 0.66], shade: [0.55, 0.56, 0.62] },
  { alt: 34, zenith: [0.1, 0.27, 0.56], middle: [0.34, 0.54, 0.75], horizon: [0.6, 0.67, 0.7], sun: [1, 0.84, 0.64], power: 4.5, warm: [1, 0.82, 0.56], warmPower: 0.28, fill: 0.68, exposure: 0.9, cloud: [1, 0.96, 0.9], shade: [0.62, 0.67, 0.74] },
  { alt: 62, zenith: [0.13, 0.31, 0.6], middle: [0.42, 0.6, 0.78], horizon: [0.66, 0.74, 0.78], sun: [1, 0.93, 0.8], power: 5, warm: [1, 0.92, 0.76], warmPower: 0.3, fill: 0.68, exposure: 0.85, cloud: [1.05, 1.03, 0.99], shade: [0.68, 0.72, 0.78] },
];

const MOON = new THREE.Vector3(0.42, 0.78, -0.46).normalize();
const MOONLIGHT: Rgb = [0.55, 0.68, 1];
/** Matahari rendah membuat bayangan sepanjang kota; arah cahaya ditahan di ketinggian ini. */
const LOWEST = Math.sin((8 * Math.PI) / 180);

const mix = (out: THREE.Color, a: Rgb, b: Rgb, t: number) => out.setRGB(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
const lerp = THREE.MathUtils.lerp;
const smooth = THREE.MathUtils.smoothstep;
const grey = new THREE.Color();

/** Langit untuk tinggi matahari (derajat) dan cuaca tertentu. */
export function atmosphereAt(out: Atmosphere, sun: THREE.Vector3, altitude: number, sky: { clouds: number; rain: number; haze: number }): Atmosphere {
  let i = 0;
  while (i < KEYS.length - 2 && altitude > KEYS[i + 1].alt) i++;
  const [a, b] = [KEYS[i], KEYS[i + 1]];
  const t = Math.max(0, Math.min(1, (altitude - a.alt) / (b.alt - a.alt)));
  mix(out.zenith, a.zenith, b.zenith, t);
  mix(out.middle, a.middle, b.middle, t);
  mix(out.horizon, a.horizon, b.horizon, t);
  mix(out.keyColor, a.sun, b.sun, t);
  mix(out.warm, a.warm, b.warm, t);
  mix(out.cloudLight, a.cloud, b.cloud, t);
  mix(out.cloudDark, a.shade, b.shade, t);
  const { clouds, rain, haze } = sky;
  const cover = smooth(clouds, 0.35, 0.97);
  const veil = Math.max(cover, haze * 0.75);
  out.clouds = clouds;
  out.keyPower = lerp(a.power, b.power, t) * (1 - 0.93 * veil);
  out.disc = 1 - smooth(veil, 0.2, 0.75);
  out.warmPower = lerp(a.warmPower, b.warmPower, t) * (1 - 0.85 * cover);
  out.fillPower = lerp(a.fill, b.fill, t) * (1 + 0.12 * cover - 0.3 * rain);
  out.exposure = lerp(a.exposure, b.exposure, t);
  out.stars = smooth(-altitude, 7, 13) * (1 - cover);

  // Mendung: biru langit luntur menjadi abu-abu, makin gelap bila hujan.
  const dim = 1 - 0.18 * cover - 0.34 * rain;
  const flatten = (c: THREE.Color, amount: number, lift: number) => {
    const l = (c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722) * lift;
    c.lerp(grey.setRGB(l * 0.95, l, l * 1.06), amount).multiplyScalar(dim);
  };
  flatten(out.zenith, cover * 0.92, 1.75);
  flatten(out.middle, cover * 0.92, 1.12);
  flatten(out.horizon, Math.max(cover * 0.8, haze * 0.5), 0.94);
  flatten(out.cloudLight, cover * 0.75, 0.8);
  flatten(out.cloudDark, cover * 0.6, 0.82);
  out.skyFill.copy(out.middle).lerp(out.horizon, 0.45);
  const top = Math.max(out.skyFill.r, out.skyFill.g, out.skyFill.b, 0.001);
  out.skyFill.multiplyScalar(0.9 / top);
  out.groundFill.setRGB(0.36, 0.28, 0.18).lerp(grey.setRGB(0.3, 0.3, 0.3), cover * 0.6);

  const moon = smooth(-altitude, 5, 9);
  if (altitude > -3.5) out.key.copy(sun);
  else {
    out.key.copy(MOON);
    out.keyColor.setRGB(...MOONLIGHT);
    out.keyPower = 0.34 * moon * (1 - 0.75 * cover);
    out.groundFill.setRGB(0.3, 0.24, 0.2);
  }
  if (out.key.y < LOWEST) {
    const flat = Math.hypot(out.key.x, out.key.z) || 1;
    const k = Math.sqrt(1 - LOWEST * LOWEST) / flat;
    out.key.set(out.key.x * k, LOWEST, out.key.z * k);
  }
  out.environment = 0.95;
  out.clarity = 1 - 0.18 * cover - 0.3 * rain - 0.5 * haze;
  return out;
}
