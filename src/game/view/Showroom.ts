import type RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { CameraProbe } from "../core/CameraProbe";
import { BLOCK_RAY_GROUPS } from "../core/collisionGroups";
import type { GameSession } from "../core/GameSession";
import type { PersonModel } from "../people/models";
import { PersonRig } from "../people/PersonRig";
import { headingOf } from "../vehicle/ChaseCamera";
import { FLEET } from "../traffic/fleet";
import type { VehicleKind, VehicleSpec } from "../vehicle/config";
import type { CityLight } from "../world/CityLight";

const FOV = 38;
/** Letak subjek di layar: 0 di tengah, 1 di tepi kanan. Sisi kiri dipakai menu. */
const ASIDE = 0.3;
/** Kendaraan lebih lebar daripada orang, jadi digeser lebih jauh dari menunya. */
const CAR_ASIDE = 0.42;
/** Kendaraan yang lebih jauh dari ini tidak diperlihatkan; kotanya mungkin belum dimuat. */
const CAR_RANGE = 60;

interface Spot {
  x: number;
  y: number;
  z: number;
}

interface Shot extends Spot {
  /** Arah dari subjek ke kamera, radian. */
  angle: number;
  distance: number;
  height: number;
  /** Tinggi titik yang dibidik. */
  look: number;
}

interface Obstacle {
  x: number;
  z: number;
  yaw: number;
  size: VehicleSpec["size"];
}

/**
 * Kamera menu Karakter dan Garasi. Subjeknya diperlihatkan langsung di kota,
 * di tempat pemain berada, jadi tidak perlu kanvas dan konteks WebGL kedua.
 */
export class Showroom {
  /** Tempat calon karakter berdiri, untuk bayangan dan cahayanya. */
  readonly feet: Spot = { x: 0, y: 0, z: 0 };
  private rig: PersonRig | null = null;
  private shot: Shot | null = null;
  private turned = 0;
  private wanted = 0;
  private borrowed = false;
  private readonly before = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), fov: FOV };
  private readonly target = new THREE.Vector3();
  private readonly probe: CameraProbe;

  constructor(
    private readonly session: GameSession,
    private readonly root: THREE.Group,
    private readonly city: CityLight,
    private readonly rapier: typeof RAPIER,
    private readonly world: RAPIER.World,
  ) {
    this.probe = new CameraProbe(rapier, world);
  }

  /** Ada calon karakter di depan kamera; pemain yang asli disembunyikan dulu. */
  get dressing(): boolean {
    return this.rig !== null;
  }

  /** Perlihatkan karakter ini, atau kosongkan dengan null. */
  person(model: PersonModel | null): void {
    const fresh = this.rig === null;
    this.rig?.dispose();
    this.rig = null;
    if (!model) {
      this.shot = null;
      return;
    }
    this.rig = new PersonRig(model);
    this.rig.shadow = true;
    this.city.apply(this.rig.root);
    this.root.add(this.rig.root);
    if (!fresh) return;
    this.turned = this.wanted = 0;
    this.shot = this.findPerson();
    Object.assign(this.feet, { x: this.shot.x, y: this.shot.y, z: this.shot.z });
  }

  /** Putar karakter sekian radian. */
  turn(by: number): void {
    this.wanted += by;
  }

  /** Perlihatkan kendaraan milik pemain yang ada di dekat sini, atau kosongkan dengan null. */
  vehicle(kind: VehicleKind | null): void {
    const { garage, viewer } = this.session;
    const ride = kind && garage.rides.find(({ seed, sim }) => seed === null && sim.spec.kind === kind && Math.hypot(sim.current.x - viewer.x, sim.current.z - viewer.z) < CAR_RANGE);
    this.shot = null;
    if (!ride) return;
    const { current: at, spec } = ride.sim;
    const facing = headingOf(at);
    const centre = { x: at.x + Math.sin(facing) * spec.size.z, y: 0, z: at.z + Math.cos(facing) * spec.size.z };
    const distance = spec.size.l * 0.9 + 3.2;
    const others = this.obstacles().filter((o) => o.x !== at.x || o.z !== at.z);
    const shots = [0.62, -0.62, 1.1, -1.1, 2.5, -2.5].map((a): Shot => ({ ...centre, angle: facing + a, distance, height: 1.35, look: 0.62 }));
    this.shot = shots.find((s) => this.clear(s, others)) ?? null;
  }

  /** Pinjam kamera selama ada yang diperlihatkan. Mengembalikan true bila kamera baru dipindah. */
  update(dt: number, camera: THREE.PerspectiveCamera): boolean {
    const { shot, before, rig } = this;
    if (!shot) {
      if (!this.borrowed) return false;
      this.borrowed = false;
      camera.position.copy(before.position);
      camera.quaternion.copy(before.quaternion);
      this.zoom(camera, before.fov);
      return true;
    }
    if (!this.borrowed) {
      this.borrowed = true;
      before.position.copy(camera.position);
      before.quaternion.copy(camera.quaternion);
      before.fov = camera.fov;
    }
    if (rig) {
      this.turned += (this.wanted - this.turned) * (1 - Math.exp(-9 * dt));
      rig.move(dt, 0, { x: shot.x, y: shot.y, z: shot.z, yaw: shot.angle - 0.28 + this.turned }, null);
    }
    this.zoom(camera, FOV);
    const [dx, dz] = [Math.sin(shot.angle), Math.cos(shot.angle)];
    camera.position.set(shot.x + dx * shot.distance, shot.y + shot.height, shot.z + dz * shot.distance);
    // Bidik sedikit ke kiri subjek supaya ia tampil di sisi kanan layar.
    const aside = (camera.aspect > 1.2 ? (rig ? ASIDE : CAR_ASIDE) : 0) * Math.tan((FOV * Math.PI) / 360) * camera.aspect * shot.distance;
    camera.up.set(0, 1, 0);
    camera.lookAt(this.target.set(shot.x - dz * aside, shot.y + shot.look, shot.z + dx * aside));
    return true;
  }

  private zoom(camera: THREE.PerspectiveCamera, fov: number): void {
    if (camera.fov === fov) return;
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }

  // ------------------------------------------------------------ mencari tempat
  /** Di tempat pemain berdiri, atau di samping kendaraannya bila sedang menyetir. */
  private findPerson(): Shot {
    const { player, car, pose } = this.session;
    const others = this.obstacles();
    const shots: Shot[] = [];
    const add = (x: number, z: number, y: number, facing: number, angles: number[]) => {
      for (const distance of [3.5, 2.6]) for (const a of angles) shots.push({ x, y, z, angle: facing + a, distance, height: 1.2, look: 0.9 });
    };
    if (player.mode === "foot") {
      const { x, y, z, yaw } = player.pose;
      add(x, z, y, yaw, [0, 0.5, -0.5, 1, -1, 1.7, -1.7, 2.5, -2.5]);
    } else {
      const facing = headingOf(pose);
      const { w, l, z: middle } = car.spec.size;
      // +X adalah sisi kiri kendaraan, yaitu sisi trotoar.
      for (const [side, along] of [[w / 2 + 0.75, l / 2 + 0.5], [0, l / 2 + 1.5], [-w / 2 - 0.75, l / 2 + 0.5], [w / 2 + 0.9, 0], [0, -l / 2 - 1.5]]) {
        const x = pose.x + Math.cos(facing) * side + Math.sin(facing) * (along + middle);
        const z = pose.z - Math.sin(facing) * side + Math.cos(facing) * (along + middle);
        if (others.some((o) => inside(o, x, z, 0.35)) || this.probe.free({ x: pose.x, y: 1, z: pose.z }, { x, y: 1, z }) < 1) continue;
        add(x, z, player.ground(x, z, pose.y + 0.9), facing, [0.3, -0.3, 0.8, -0.8, 1.5, -1.5]);
      }
      if (!shots.length) add(pose.x + Math.sin(facing) * (l / 2 + 1.5), pose.z + Math.cos(facing) * (l / 2 + 1.5), 0, facing, [0.3]);
    }
    return shots.find((s) => this.clear(s, others)) ?? shots[0];
  }

  private obstacles(): Obstacle[] {
    const { garage, traffic, viewer } = this.session;
    const near = (o: Obstacle) => Math.hypot(o.x - viewer.x, o.z - viewer.z) < CAR_RANGE + 12;
    return [
      ...garage.rides.map(({ sim }) => ({ x: sim.current.x, z: sim.current.z, yaw: headingOf(sim.current), size: sim.spec.size })),
      ...[...(traffic?.movers ?? []), ...(traffic?.parked ?? [])].map((a) => ({ x: a.current.x, z: a.current.z, yaw: a.yaw, size: FLEET[a.kind].size })),
    ].filter(near);
  }

  /** Tidak ada tembok, tiang, kendaraan, atau orang di antara subjek dan kamera. */
  private clear({ x, y, z, angle, distance }: Shot, others: Obstacle[]): boolean {
    const [dx, dz] = [Math.sin(angle), Math.cos(angle)];
    if (this.probe.free({ x, y: y + 1.2, z }, { x: x + dx * distance, y: y + 1.2, z: z + dz * distance }) < 1) return false;
    for (const height of [0.5, 1.4]) {
      const ray = new this.rapier.Ray({ x, y: y + height, z }, { x: dx, y: 0, z: dz });
      if (this.world.castRay(ray, distance, true, undefined, BLOCK_RAY_GROUPS)) return false;
    }
    for (let d = 0.6; d <= distance + 0.3; d += 0.3) {
      const [px, pz] = [x + dx * d, z + dz * d];
      if (others.some((o) => inside(o, px, pz, 0.3)) || this.session.people.list.some((c) => Math.hypot(c.x - px, c.z - pz) < 0.6)) return false;
    }
    return true;
  }

  dispose(): void {
    this.person(null);
  }
}

/** Titik di dalam badan kendaraan yang dilebarkan sejauh `margin`. */
function inside({ x, z, yaw, size }: Obstacle, px: number, pz: number, margin: number): boolean {
  const [dx, dz] = [px - x, pz - z];
  const across = Math.cos(yaw) * dx - Math.sin(yaw) * dz;
  const along = Math.sin(yaw) * dx + Math.cos(yaw) * dz;
  return Math.abs(across) < size.w / 2 + margin && Math.abs(along - size.z) < size.l / 2 + margin;
}
