import type RAPIER from "@dimforge/rapier3d-compat";

/** Satu bekas benturan di bodi, dalam koordinat kendaraan: +Z depan, +X kiri, y dari permukaan jalan. */
export interface Dent {
  x: number;
  y: number;
  z: number;
  /** Arah dorongan ke dalam bodi, mendatar dan bernilai satu. */
  nx: number;
  nz: number;
  depth: number;
  radius: number;
}

/** Penyok yang diingat; benturan baru di tempat yang sama memperdalam yang lama. */
const MOST = 14;
const DEEPEST = 0.17;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Bekas tabrakan satu kendaraan. `version` berubah setiap ada bekas baru atau setelah diperbaiki. */
export class Damage {
  readonly dents: Dent[] = [];
  version = 0;

  constructor(private readonly size: { w: number; h: number; l: number; z: number }) {}

  /** Catat benturan di titik lokal. `strength` adalah perubahan kecepatan, m/detik. */
  add(x: number, y: number, z: number, nx: number, nz: number, strength: number): Dent | null {
    if (strength < 1.1) return null;
    const { size } = this;
    const n = Math.hypot(nx, nz) || 1;
    const depth = clamp((strength - 0.8) * 0.019, 0.012, 0.13);
    const radius = clamp(0.24 + strength * 0.035, 0.26, 0.62);
    // Titik sentuh fisika memakai kotak; tarik ke permukaan bodi yang sebenarnya.
    const at = { x: clamp(x, -size.w / 2, size.w / 2), y: clamp(y, 0.28, size.h * 0.8), z: clamp(z, size.z - size.l / 2, size.z + size.l / 2) };
    this.version++;
    const old = this.dents.find((d) => Math.hypot(d.x - at.x, d.y - at.y, d.z - at.z) < 0.34 && d.nx * nx + d.nz * nz > 0);
    if (old) {
      old.depth = Math.min(DEEPEST, old.depth + depth * 0.45);
      old.radius = Math.max(old.radius, radius);
      return old;
    }
    const dent = { ...at, nx: nx / n, nz: nz / n, depth, radius };
    if (this.dents.length >= MOST) this.dents.splice(this.dents.reduce((least, d, i, all) => (d.depth < all[least].depth ? i : least), 0), 1);
    this.dents.push(dent);
    return dent;
  }

  repair(): void {
    if (!this.dents.length) return;
    this.dents.length = 0;
    this.version++;
  }

  /** Ongkos ketok magic, dibulatkan ke ribuan. */
  get cost(): number {
    const sum = this.dents.reduce((total, d) => total + 3 + d.depth * 90, 0);
    return Math.ceil(sum) * 1000;
  }

  /** Lampu di sudut ini pecah. `front` 1 depan, -1 belakang; `side` 1 kiri, -1 kanan. */
  broken(front: 1 | -1, side: 1 | -1): boolean {
    const { size } = this;
    const [lx, lz] = [side * size.w * 0.36, size.z + (front * size.l) / 2];
    return this.dents.some((d) => d.depth > 0.05 && Math.hypot(d.x - lx, d.z - lz) < d.radius + 0.12);
  }

  toJSON(): number[][] {
    return this.dents.map((d) => [d.x, d.y, d.z, d.nx, d.nz, d.depth, d.radius].map((v) => Math.round(v * 1000) / 1000));
  }

  load(saved: unknown): void {
    if (!Array.isArray(saved)) return;
    const { size } = this;
    for (const row of saved.slice(0, MOST)) {
      if (!Array.isArray(row) || row.length !== 7 || !row.every(Number.isFinite)) continue;
      const [x, y, z, nx, nz, depth, radius] = row as number[];
      this.dents.push({ x: clamp(x, -size.w / 2, size.w / 2), y: clamp(y, 0, size.h), z: clamp(z, -size.l, size.l), nx, nz, depth: clamp(depth, 0, DEEPEST), radius: clamp(radius, 0.1, 0.62) });
    }
    if (this.dents.length) this.version++;
  }
}

/** Titik sentuh rata-rata badan ini dengan apa pun selain permukaan jalan, di ruang dunia. */
export function touchPoint(world: RAPIER.World, body: RAPIER.RigidBody): { x: number; y: number; z: number } | null {
  const at = { x: 0, y: 0, z: 0 };
  let count = 0;
  for (let i = 0; i < body.numColliders(); i++) {
    const mine = body.collider(i);
    world.contactPairsWith(mine, (other) => {
      world.contactPair(mine, other, (manifold) => {
        // Permukaan datar di kolong bukan benturan.
        if (Math.abs(manifold.normal().y) > 0.6) return;
        for (let k = 0; k < manifold.numSolverContacts(); k++) {
          const p = manifold.solverContactPoint(k);
          if (!p) continue;
          at.x += p.x;
          at.y += p.y;
          at.z += p.z;
          count++;
        }
      });
    });
  }
  return count ? { x: at.x / count, y: at.y / count, z: at.z / count } : null;
}
