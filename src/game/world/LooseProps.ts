import type RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { PROP_GROUPS } from "../core/collisionGroups";
import { LOOSE_FIELDS, LOOSE_KINDS } from "./looseKinds";
import type { MeshArrays } from "./meshBuilder";

/** Badan fisika yang hidup bersamaan; yang paling lama terbaring dilepas dan tinggal gambarnya. */
const MOST_BODIES = 44;
const CELL = 8;
const UP = new THREE.Vector3(0, 1, 0);

/** Kendaraan yang bisa merobohkan benda. Kecepatan dalam m/detik, `half` setengah lebar dan panjang. */
export interface Ram {
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  half: { x: number; z: number };
  /** Pusat badan terhadap titik (x, z), searah panjangnya. */
  shift?: number;
  /** Pengemudinya menekan gas walau tertahan. */
  pushing?: boolean;
}

export interface Knock {
  kind: number;
  x: number;
  y: number;
  z: number;
  /** Laju kendaraan saat menyentuhnya. */
  speed: number;
  vx: number;
  vz: number;
  mass: number;
  /** Urutan kendaraan penabrak di daftar yang diberikan. */
  by: number;
}

/** Satu chunk yang benda lepasnya bisa disentuh. */
export interface Plot {
  origin: readonly [number, number];
  props: Float32Array;
  mesh: MeshArrays;
  fallen: Set<number>;
  /** Hapus penghalang tetap milik tiang `first` sampai `first + count`. */
  free(first: number, count: number): void;
  /** Vertex `first` sampai `first + count` berubah; benda kini di (x, z) dengan jari-jari `reach`. */
  touch(first: number, count: number, x: number, z: number, reach: number, top: number, from: { x: number; z: number }): void;
}

interface Piece {
  plot: Plot;
  first: number;
  count: number;
  body: RAPIER.RigidBody | null;
  /** Vertex dan arahnya dalam bingkai benda. */
  points: Float32Array;
  facing: Float32Array;
  reach: number;
  from: { x: number; z: number };
  previous: { p: THREE.Vector3; q: THREE.Quaternion };
  current: { p: THREE.Vector3; q: THREE.Quaternion };
  /** Masih perlu ditulis ulang ke buffer. */
  moving: boolean;
}

/**
 * Benda jalan yang roboh saat ditabrak. Gambarnya tetap berada di buffer chunk:
 * yang bergerak hanya vertex miliknya, jadi tidak ada draw call atau material baru.
 */
export class LooseProps {
  /** Yang roboh sejak dikosongkan pembaca. */
  readonly knocks: Knock[] = [];
  private readonly plots = new Map<Plot, Map<number, number[]>>();
  private readonly pieces: Piece[] = [];
  private pressed = 0;
  private readonly p = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();

  constructor(private readonly rapier: typeof RAPIER, private readonly world: RAPIER.World, private readonly random: () => number = Math.random) {}

  get count(): number {
    return this.pieces.length;
  }

  add(plot: Plot): void {
    const grid = new Map<number, number[]>();
    for (let i = 0; i < plot.props.length; i += LOOSE_FIELDS) {
      const key = keyOf(plot.props[i + 2], plot.props[i + 3]);
      const list = grid.get(key);
      if (list) list.push(i);
      else grid.set(key, [i]);
    }
    this.plots.set(plot, grid);
  }

  remove(plot: Plot): void {
    this.plots.delete(plot);
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      if (this.pieces[i].plot !== plot) continue;
      this.retire(this.pieces[i]);
      this.pieces.splice(i, 1);
    }
  }

  /** Sebelum dunia fisika maju: robohkan yang akan disentuh kendaraan pada langkah ini. */
  beforeStep(dt: number, rams: readonly Ram[]): void {
    let pressing = false;
    rams.forEach((ram, by) => {
      const speed = Math.hypot(ram.vx, ram.vz);
      if (speed < 0.15 && !ram.pushing) return;
      const reach = 0.05 + speed * dt * 1.6;
      const [sin, cos] = [Math.sin(ram.yaw), Math.cos(ram.yaw)];
      const cx = ram.x + sin * (ram.shift ?? 0);
      const cz = ram.z + cos * (ram.shift ?? 0);
      const wide = Math.hypot(ram.half.x, ram.half.z) + reach;
      for (const [plot, grid] of this.plots) {
        const [lx, lz] = [cx - plot.origin[0], cz - plot.origin[1]];
        for (let gx = Math.floor((lx - wide) / CELL); gx <= Math.floor((lx + wide) / CELL); gx++) {
          for (let gz = Math.floor((lz - wide) / CELL); gz <= Math.floor((lz + wide) / CELL); gz++) {
            for (const at of grid.get(gx * 4096 + gz) ?? []) {
              if (plot.fallen.has(at)) continue;
              const [x, z, angle, hf, hs] = plot.props.subarray(at + 2, at + 7);
              const [dx, dz] = [x - lx, z - lz];
              if (!overlap(dx, dz, sin, cos, ram.half.x + reach, ram.half.z + reach, angle, hf, hs)) continue;
              const kind = LOOSE_KINDS[plot.props[at + 9]];
              // Benda yang sedang ditinggalkan tidak ikut terseret.
              const closing = (ram.vx * dx + ram.vz * dz) / (Math.hypot(dx, dz) || 1);
              if (speed >= kind.topple && closing > 0) this.topple(plot, at, ram, speed, by);
              else if (ram.pushing && speed < kind.topple) {
                // Tertahan tetapi gas tetap diinjak: bendanya didorong sampai roboh.
                pressing = true;
                if (this.pressed > 0.35) this.topple(plot, at, { ...ram, vx: ram.vx + sin * 1.2, vz: ram.vz + cos * 1.2 }, 1.2, by);
              }
            }
          }
        }
      }
    });
    this.pressed = pressing ? this.pressed + dt : 0;
  }

  /** Sesudah dunia fisika maju. */
  afterStep(): void {
    for (const piece of this.pieces) {
      const { body, previous, current } = piece;
      if (!body) continue;
      const still = body.isSleeping();
      if (still && previous.p.equals(current.p) && previous.q.equals(current.q)) continue;
      previous.p.copy(current.p);
      previous.q.copy(current.q);
      const [t, r] = [body.translation(), body.rotation()];
      current.p.set(t.x, t.y, t.z);
      current.q.set(r.x, r.y, r.z, r.w);
      piece.moving = true;
      // Jatuh keluar dunia, misalnya ke sungai.
      if (t.y < -12) this.retire(piece);
    }
  }

  /** Tiap frame: tulis pose terbaru ke buffer chunk. */
  draw(alpha: number): void {
    for (const piece of this.pieces) {
      if (!piece.moving) continue;
      const { plot, first, count, points, facing, previous, current, reach, from } = piece;
      const { position, normal } = plot.mesh;
      const p = this.p.lerpVectors(previous.p, current.p, alpha);
      const q = this.q.slerpQuaternions(previous.q, current.q, alpha);
      const [ox, oz] = plot.origin;
      for (let i = 0; i < count; i++) {
        const v = this.v.fromArray(points, i * 3).applyQuaternion(q);
        const o = (first + i) * 3;
        position[o] = v.x + p.x - ox;
        position[o + 1] = v.y + p.y;
        position[o + 2] = v.z + p.z - oz;
        const n = this.v.fromArray(facing, i * 3).applyQuaternion(q);
        const k = (first + i) * 4;
        normal[k] = Math.round(n.x * 127);
        normal[k + 1] = Math.round(n.y * 127);
        normal[k + 2] = Math.round(n.z * 127);
      }
      plot.touch(first, count, p.x, p.z, reach, p.y + reach, from);
      // Pose akhir sudah tertulis bila benda berhenti dan tidak ada sisa interpolasi.
      if (previous.p.equals(current.p) && previous.q.equals(current.q)) piece.moving = false;
    }
  }

  private topple(plot: Plot, at: number, ram: Ram, speed: number, by: number): void {
    const [first, count, x, z, angle, , , pole, poles, what] = plot.props.subarray(at, at + LOOSE_FIELDS);
    plot.fallen.add(at);
    plot.free(pole, poles);
    const kind = LOOSE_KINDS[what];
    const { rapier, world } = this;
    // Kotak terkecil dalam bingkai benda: sumbu X ke arah depannya.
    const turn = new THREE.Quaternion().setFromAxisAngle(UP, -angle);
    const back = turn.clone().invert();
    const points = new Float32Array(count * 3);
    const facing = new Float32Array(count * 3);
    const box = new THREE.Box3();
    const { position, normal } = plot.mesh;
    for (let i = 0; i < count; i++) {
      const o = (first + i) * 3;
      this.v.set(position[o] - x, position[o + 1], position[o + 2] - z).applyQuaternion(back);
      box.expandByPoint(this.v);
      this.v.toArray(points, i * 3);
      const k = (first + i) * 4;
      this.v.set(normal[k] / 127, normal[k + 1] / 127, normal[k + 2] / 127).applyQuaternion(back).toArray(facing, i * 3);
    }
    const middle = box.getCenter(new THREE.Vector3());
    const half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5).max(this.v.set(0.03, 0.03, 0.03));
    for (let i = 0; i < count; i++) for (const [k, c] of [middle.x, middle.y, middle.z].entries()) points[i * 3 + k] -= c;
    const p = middle.clone().applyQuaternion(turn).add(this.v.set(x + plot.origin[0], 0, z + plot.origin[1]));
    const wide = Math.max(half.x, half.z);
    // Terdorong sedikit lebih cepat daripada kendaraannya, melompat, dan berputar ke arah laju.
    const light = 1 - Math.min(0.75, kind.mass / 160);
    const v = { x: ram.vx * (0.72 + 0.4 * light), y: Math.min(4.2, (0.5 + speed * 0.22) * (0.25 + light)), z: ram.vz * (0.72 + 0.4 * light) };
    const spin = Math.min(9, speed * 0.75) / Math.max(0.6, half.y * 1.6);
    const n = speed || 1;
    const body = world.createRigidBody(
      rapier.RigidBodyDesc.dynamic()
        .setTranslation(p.x, p.y + 0.02, p.z)
        .setRotation(turn)
        .setLinvel(v.x, v.y, v.z)
        .setAngvel({ x: (ram.vz / n) * spin, y: (this.random() - 0.5) * 5 * light, z: (-ram.vx / n) * spin })
        .setLinearDamping(0.15)
        .setAngularDamping(0.7)
        // Kendaraan tidak terangkat atau tersangkut oleh benda yang tergencet di kolongnya.
        .setDominanceGroup(-1)
        .setCcdEnabled(true),
    );
    const shape = kind.shape === "round" ? rapier.ColliderDesc.cylinder(half.y, wide * 0.95) : kind.shape === "cone" ? rapier.ColliderDesc.cone(half.y, wide * 0.9) : rapier.ColliderDesc.cuboid(half.x, half.y, half.z);
    world.createCollider(shape.setMass(kind.mass).setFriction(0.65).setRestitution(0.22).setCollisionGroups(PROP_GROUPS), body);
    const pose = () => ({ p: p.clone(), q: turn.clone() });
    this.pieces.push({ plot, first, count, body, points, facing, reach: half.length(), from: { x: p.x, z: p.z }, previous: pose(), current: pose(), moving: true });
    this.knocks.push({ kind: what, x: p.x, y: p.y, z: p.z, speed, vx: ram.vx, vz: ram.vz, mass: kind.mass, by });
    if (this.knocks.length > 40) this.knocks.shift();
    let live = 0;
    for (let i = this.pieces.length - 1; i >= 0; i--) if (this.pieces[i].body && ++live > MOST_BODIES) this.retire(this.pieces[i]);
  }

  /** Lepas badan fisikanya; gambarnya tetap di tempat terakhir. */
  private retire(piece: Piece): void {
    if (!piece.body) return;
    this.world.removeRigidBody(piece.body);
    piece.body = null;
    piece.previous.p.copy(piece.current.p);
    piece.previous.q.copy(piece.current.q);
  }
}

function keyOf(x: number, z: number): number {
  return Math.floor(x / CELL) * 4096 + Math.floor(z / CELL);
}

/** Dua persegi berputar bertindih? (dx, dz) pusat benda terhadap kendaraan; `angle` arah depan benda. */
function overlap(dx: number, dz: number, sin: number, cos: number, hx: number, hz: number, angle: number, hf: number, hs: number): boolean {
  const [fx, fz] = [Math.cos(angle), Math.sin(angle)];
  // Sumbu kendaraan: samping (cos, -sin) dan depan (sin, cos).
  const along = (ax: number, az: number, own: number) => Math.abs(dx * ax + dz * az) <= own + hf * Math.abs(fx * ax + fz * az) + hs * Math.abs(-fz * ax + fx * az);
  if (!along(cos, -sin, hx) || !along(sin, cos, hz)) return false;
  const across = (ax: number, az: number, own: number) => Math.abs(dx * ax + dz * az) <= own + hx * Math.abs(cos * ax - sin * az) + hz * Math.abs(sin * ax + cos * az);
  return across(fx, fz, hf) && across(-fz, fx, hs);
}
