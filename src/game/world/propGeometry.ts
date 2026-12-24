import * as THREE from "three";
import { size } from "./streetSizes";

/** Pengumpul geometri kecil untuk pohon dan lampu: posisi, normal, uv, warna. */
class PropBuilder {
  p: number[] = [];
  n: number[] = [];
  t: number[] = [];
  c: number[] = [];
  i: number[] = [];

  push(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, shade: number | [number, number, number]): number {
    this.p.push(x, y, z);
    this.n.push(nx, ny, nz);
    this.t.push(u, v);
    this.c.push(...(typeof shade === "number" ? [shade, shade, shade] : shade));
    return this.p.length / 3 - 1;
  }

  /** Batang mengerucut di antara dua titik. */
  tube(a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number, sides: number, color: number | [number, number, number], u = 0.1): void {
    const axis = b.clone().sub(a).normalize();
    const x = new THREE.Vector3(1, 0, 0);
    if (Math.abs(axis.x) > 0.9) x.set(0, 0, 1);
    const s = new THREE.Vector3().crossVectors(axis, x).normalize();
    const t = new THREE.Vector3().crossVectors(axis, s);
    const base = this.p.length / 3;
    const len = a.distanceTo(b);
    for (let k = 0; k <= sides; k++) {
      const ang = (k / sides) * Math.PI * 2;
      const d = s.clone().multiplyScalar(Math.cos(ang)).addScaledVector(t, Math.sin(ang));
      const uu = 0.02 + (k / sides) * u;
      this.push(a.x + d.x * ra, a.y + d.y * ra, a.z + d.z * ra, d.x, d.y, d.z, uu, 0, color);
      this.push(b.x + d.x * rb, b.y + d.y * rb, b.z + d.z * rb, d.x, d.y, d.z, uu, Math.min(1, len / 3.2), color);
    }
    for (let k = 0; k < sides; k++) {
      const q = base + k * 2;
      this.i.push(q, q + 2, q + 1, q + 2, q + 3, q + 1);
    }
  }

  box(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, color: [number, number, number]): void {
    const g = new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2);
    const base = this.p.length / 3;
    const pos = g.attributes.position;
    const nor = g.attributes.normal;
    for (let k = 0; k < pos.count; k++) this.push(pos.getX(k) + cx, pos.getY(k) + cy, pos.getZ(k) + cz, nor.getX(k), nor.getY(k), nor.getZ(k), 0, 0, color);
    for (const k of g.index!.array) this.i.push(base + k);
    g.dispose();
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.t, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i);
    g.computeBoundingSphere();
    return g;
  }
}

function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

/** Bidang daun menghadap acak dengan normal membulat dari pusat kanopi. */
function leafCard(b: PropBuilder, centre: THREE.Vector3, at: THREE.Vector3, size: number, rnd: () => number, shade: number): void {
  const e = new THREE.Euler(rnd() * 6.28, rnd() * 6.28, rnd() * 6.28);
  const right = new THREE.Vector3(size / 2, 0, 0).applyEuler(e);
  const up = new THREE.Vector3(0, size / 2, 0).applyEuler(e);
  const base = b.p.length / 3;
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const p = at.clone().addScaledVector(right, sx).addScaledVector(up, sy);
    const n = p.clone().sub(centre).normalize();
    n.y = n.y * 0.7 + 0.45;
    n.normalize();
    b.push(p.x, p.y, p.z, n.x, n.y, n.z, 0.5 + (sx + 1) * 0.25, (sy + 1) / 2, shade);
  }
  b.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

interface CanopySpec {
  height: number;
  radius: number;
  flat: number;
  cards: number;
  size: number;
  seed: number;
  trunk: number;
  /** Banyaknya gumpalan daun; tajuk nyata tidak pernah bulat sempurna. */
  lobes: number;
}

function broadleaf({ height, radius, flat, cards, size, seed, trunk, lobes }: CanopySpec, detailed: boolean): THREE.BufferGeometry {
  const b = new PropBuilder();
  const rnd = seeded(seed);
  const crown = new THREE.Vector3(0, height, 0);
  const fork = new THREE.Vector3((rnd() - 0.5) * 0.4, height * 0.46, (rnd() - 0.5) * 0.4);
  // Pangkal batang melebar di atas akar.
  const foot = fork.clone().multiplyScalar(0.13);
  if (detailed) b.tube(new THREE.Vector3(), foot, trunk * 1.6, trunk * 1.04, 9, 0.9, 0.22);
  b.tube(detailed ? foot : new THREE.Vector3(), fork, trunk * (detailed ? 1.04 : 1), trunk * 0.72, detailed ? 9 : 4, 1, 0.22);
  const clumps = Array.from({ length: lobes }, (_, i) => {
    if (!i) return { at: new THREE.Vector3(0, height + radius * flat * 0.42, 0), r: radius * 0.56 };
    const a = (i / (lobes - 1)) * 6.2832 + rnd() * 0.7;
    const d = radius * (0.5 + rnd() * 0.16);
    return { at: new THREE.Vector3(Math.cos(a) * d, height + (rnd() - 0.55) * radius * flat * 0.7, Math.sin(a) * d), r: radius * (0.42 + rnd() * 0.13) };
  });
  const limbs = detailed ? 5 : 2;
  for (let i = 0; i < limbs; i++) {
    const a = (i / limbs) * 6.28 + rnd();
    b.tube(fork, new THREE.Vector3(Math.cos(a) * radius * 0.55, height * (0.86 + rnd() * 0.16), Math.sin(a) * radius * 0.55), trunk * 0.5, trunk * 0.16, detailed ? 5 : 3, 0.9, 0.2);
  }
  for (let i = 0; i < cards; i++) {
    // Sebaran bola emas di tiap gumpalan supaya merata, lalu diacak sedikit.
    const clump = clumps[i % lobes];
    const j = Math.floor(i / lobes);
    const y = 1 - (2 * (j + 0.5)) / Math.ceil(cards / lobes);
    const r = Math.sqrt(1 - y * y);
    const a = j * 2.39996 + i + rnd() * 0.5;
    const k = clump.r * (0.66 + rnd() * 0.36);
    const at = clump.at.clone().add(new THREE.Vector3(Math.cos(a) * r * k, y * k * (0.45 + flat * 0.55), Math.sin(a) * r * k));
    // Bagian bawah dan dalam tajuk lebih gelap.
    const lift = THREE.MathUtils.clamp((at.y - height) / (radius * flat * 1.6) + 0.5, 0, 1);
    leafCard(b, crown.clone().lerp(clump.at, 0.45), at, size * (0.8 + rnd() * 0.45), rnd, 0.6 + 0.48 * lift + rnd() * 0.12);
  }
  return b.build();
}

function palm(detailed: boolean): THREE.BufferGeometry {
  const b = new PropBuilder();
  const top = new THREE.Vector3(0.1, 8.2, 0);
  b.tube(new THREE.Vector3(), new THREE.Vector3(0, 3, 0), 0.24, 0.27, detailed ? 9 : 5, 1.05, 0.2);
  b.tube(new THREE.Vector3(0, 3, 0), top, 0.27, 0.16, detailed ? 9 : 5, 1.05, 0.2);
  b.tube(top, new THREE.Vector3(0.1, 9.4, 0), 0.17, 0.1, detailed ? 7 : 4, [0.62, 0.86, 0.42], 0.2);
  const fronds = detailed ? 13 : 8;
  const steps = detailed ? 5 : 3;
  for (let f = 0; f < fronds; f++) {
    const a = f * 2.39996;
    const lift = 0.2 + (f / fronds) * 1.05;
    const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    let prev = -1;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const reach = Math.sin(Math.min(1, t) * 1.45) * 3.1;
      const y = 9.35 + lift * t * 2.2 - t * t * 3.1;
      const w = 0.62;
      const shade = 0.8 + t * 0.25;
      const p = (k: number) => b.push(0.1 + dir.x * reach + side.x * w * k, y - Math.abs(k) * 0.16, dir.z * reach + side.z * w * k, dir.x * 0.3 + side.x * k * 0.3, 0.85, dir.z * 0.3 + side.z * k * 0.3, 0.5 + t * 0.49, (k + 1) / 2, shade);
      const row = p(-1);
      p(0);
      p(1);
      if (prev >= 0) for (const o of [0, 1]) b.i.push(prev + o, row + o, prev + o + 1, prev + o + 1, row + o, row + o + 1);
      prev = row;
    }
  }
  return b.build();
}

/** Lampu jalan: tiang galvanis dengan satu lengan sepanjang `arm` ke arah +X lokal, puncaknya setinggi `top`. */
function armLamp(top: number, arm: number, thick: number): THREE.BufferGeometry {
  const b = new PropBuilder();
  const steel: [number, number, number] = [0.42, 0.45, 0.46];
  const at = (x: number, y: number) => new THREE.Vector3(x, y, 0);
  const [bend, tip] = [top - 0.8, arm - 0.3];
  // Jalan besar memakai tiang bertingkat yang makin ramping ke atas.
  const steps = top > 9 ? [0, 0.36, 0.68, 1] : [0, 1];
  for (let i = 0; i + 1 < steps.length; i++) {
    const [r0, r1] = top > 9 ? [thick * (1 - i * 0.18), thick * (1 - i * 0.18)] : [thick, thick * 0.63];
    b.tube(at(0, bend * steps[i]), at(0, bend * steps[i + 1]), r0, r1, 6, steel);
  }
  b.tube(at(0, bend), at(tip * 0.48, top - 0.15), thick * 0.53, thick * 0.47, 5, steel);
  b.tube(at(tip * 0.48, top - 0.15), at(tip, top - 0.05), thick * 0.47, thick * 0.42, 5, steel);
  b.box(arm, top - 0.055, 0, 0.36, 0.055, 0.13, [0.55, 0.57, 0.57]);
  b.box(arm + 0.02, top - 0.12, 0, 0.28, 0.02, 0.1, [0.95, 0.93, 0.85]);
  b.box(0, 0.16, 0, 0.17, 0.16, 0.17, [0.5, 0.5, 0.48]);
  return b.build();
}

/** Lampu taman: tiang ramping dengan satu tudung bundar. */
function parkLamp(): THREE.BufferGeometry {
  const b = new PropBuilder();
  const iron: [number, number, number] = [0.04, 0.055, 0.05];
  const at = (y: number) => new THREE.Vector3(0, y, 0);
  const top = size("lampPark");
  b.box(0, 0.12, 0, 0.13, 0.12, 0.13, [0.5, 0.5, 0.48]);
  b.tube(at(0.24), at(0.8), 0.07, 0.05, 7, iron);
  b.tube(at(0.8), at(top - 0.42), 0.042, 0.036, 6, iron);
  b.tube(at(top - 0.42), at(top - 0.36), 0.05, 0.15, 8, iron);
  b.tube(at(top - 0.36), at(top - 0.12), 0.15, 0.17, 8, [1.05, 0.98, 0.82]);
  b.tube(at(top - 0.12), at(top), 0.27, 0.04, 8, iron);
  return b.build();
}

/** Lampu hias, sekarang hanya di Jalan Tunjungan: tiang hitam beraksen emas, dua lentera di lengan dan satu di puncak. */
function classicLamp(): THREE.BufferGeometry {
  const b = new PropBuilder();
  const iron: [number, number, number] = [0.03, 0.03, 0.03];
  const gold: [number, number, number] = [0.5, 0.33, 0.1];
  const glass: [number, number, number] = [1.05, 0.98, 0.8];
  const v = (x: number, y: number) => new THREE.Vector3(x, y, 0);
  b.box(0, 0.25, 0, 0.2, 0.25, 0.2, iron);
  b.box(0, 0.52, 0, 0.22, 0.03, 0.22, gold);
  b.tube(v(0, 0.55), v(0, 1.1), 0.14, 0.07, 8, iron);
  b.tube(v(0, 1.1), v(0, 1.2), 0.1, 0.1, 8, gold);
  b.tube(v(0, 1.2), v(0, 3.4), 0.06, 0.05, 7, iron);
  b.tube(v(0, 3.4), v(0, 4.55), 0.075, 0.05, 7, gold);
  const lantern = (x: number, y: number) => {
    b.tube(v(x, y - 0.1), v(x, y), 0.05, 0.12, 6, gold);
    b.tube(v(x, y), v(x, y + 0.4), 0.12, 0.19, 6, glass);
    b.tube(v(x, y + 0.4), v(x, y + 0.63), 0.23, 0.03, 6, iron);
  };
  for (const s of [-1, 1]) {
    // Lengan melengkung turun lalu naik ke lentera.
    const arm = [v(0, 3.95), v(s * 0.3, 3.62), v(s * 0.6, 3.6), v(s * 0.75, 3.84)];
    for (let i = 0; i < 3; i++) b.tube(arm[i], arm[i + 1], 0.035, 0.03, 5, gold);
    lantern(s * 0.75, 3.92);
  }
  lantern(0, 4.62);
  return b.build();
}

export interface PropGeometries {
  trees: { near: THREE.BufferGeometry; far: THREE.BufferGeometry }[];
  lamps: THREE.BufferGeometry[];
  dispose(): void;
}

export function createPropGeometries(): PropGeometries {
  const shade = { height: 6.6, radius: 3.5, flat: 0.62, seed: 1777, trunk: 0.23, lobes: 8 };
  const tabebuya = { height: 5.2, radius: 2.4, flat: 0.72, seed: 4242, trunk: 0.13, lobes: 7 };
  const trees = [
    { near: broadleaf({ ...shade, cards: 96, size: 1.95 }, true), far: broadleaf({ ...shade, cards: 24, size: 3.2 }, false) },
    { near: broadleaf({ ...tabebuya, cards: 77, size: 1.32 }, true), far: broadleaf({ ...tabebuya, cards: 21, size: 2.1 }, false) },
    { near: palm(true), far: palm(false) },
  ];
  // Urutannya sama dengan LAMP di layers.ts.
  const lamps = [armLamp(size("lampStreet"), size("lampStreetArm"), 0.095), classicLamp(), armLamp(size("lampArterial"), size("lampArterialArm"), 0.115), parkLamp()];
  return {
    trees,
    lamps,
    dispose() {
      for (const t of trees) {
        t.near.dispose();
        t.far.dispose();
      }
      for (const l of lamps) l.dispose();
    },
  };
}
