import type RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { CameraProbe } from "../core/CameraProbe";
import type { CameraDistance } from "@/stores/settingsStore";
import type { Pose } from "./VehicleSim";

interface Preset {
  distance: number;
  height: number;
  look: number;
}

const PRESETS: Record<CameraDistance, Preset> = {
  0: { distance: 4.6, height: 1.55, look: 1.0 },
  1: { distance: 5.9, height: 2.05, look: 1.05 },
  2: { distance: 8.6, height: 3.1, look: 1.1 },
};
const BASE_FOV = 58;
/**
 * Putaran kamera saat berbelok, dalam radian. Selisih kecil nyaris diabaikan supaya
 * setir kiri-kanan tidak mengayun layar; di atas `edge` kamera menyusul lebih cepat
 * supaya jalan yang dituju tidak keluar dari pandangan.
 */
const TURN = { rest: 3, moving: 2.4, soft: 0.3, calm: 1.6, edge: 0.3, chase: 3, most: 2.6, ease: 7 };

const damp = (a: number, b: number, rate: number, dt: number) => a + (b - a) * (1 - Math.exp(-rate * dt));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export interface CameraSubject {
  pose: Pose;
  speed: number;
  /** Kecepatan dunia mendatar. */
  vx: number;
  vz: number;
  steer: number;
  /** Pengali jarak dan tinggi untuk kendaraan ini. */
  scale: { distance: number; height: number };
}

/**
 * Kamera orang ketiga. Arah mengikuti campuran hadap mobil dan arah gerak
 * dengan peredaman, tanpa ikut miring atau bergetar, agar tidak memusingkan.
 * Di tikungan mobilnya berputar lebih dulu di layar, lalu kameranya menyusul.
 */
export class ChaseCamera {
  preset: CameraDistance = 1;
  private yaw = 0;
  private distance = PRESETS[1].distance;
  private height = PRESETS[1].height;
  private look = PRESETS[1].look;
  private clearance = 1;
  private groundY = 0;
  private fov = BASE_FOV;
  private lead = 0;
  /** Laju putar kamera, radian per detik; dihaluskan supaya layar tidak tersentak. */
  private spin = 0;
  /** Tertinggal saat menekan gas, maju saat mengerem, meter. */
  private surge = 0;
  private lastSpeed = 0;
  /** Guncangan ringan saat terbentur; 0 mematikannya. */
  shake = 1;
  private tremor = 0;
  private clock = 0;
  private readonly target = new THREE.Vector3();
  private readonly probe: CameraProbe;

  constructor(rapier: typeof RAPIER, world: RAPIER.World) {
    this.probe = new CameraProbe(rapier, world);
  }

  snap(pose: Pose, scale = { distance: 1, height: 1 }): void {
    this.yaw = headingOf(pose);
    this.spin = 0;
    this.clearance = 1;
    this.groundY = pose.y;
    this.lead = this.surge = this.lastSpeed = this.tremor = 0;
    const p = PRESETS[this.preset];
    this.distance = p.distance * scale.distance;
    this.height = p.height * scale.height;
    this.look = p.look * scale.height;
  }

  /** `strength` adalah perubahan kecepatan akibat benturan, m/detik. */
  jolt(strength: number): void {
    this.tremor = Math.min(1, Math.max(this.tremor, strength / 7) + strength * 0.02);
  }

  /** Putar kamera ke arah yang masih berselisih `off`. */
  private follow(off: number, travel: number, dt: number): void {
    const size = Math.abs(off);
    const pull = size * (size / (size + TURN.soft)) * (TURN.rest + Math.min(TURN.moving, travel * 0.1));
    const cap = Math.min(TURN.most, TURN.calm + Math.max(0, size - TURN.edge) * TURN.chase);
    this.spin = damp(this.spin, Math.sign(off) * Math.min(cap, pull), TURN.ease, dt);
    this.yaw = wrap(this.yaw + this.spin * dt);
  }

  update(dt: number, camera: THREE.PerspectiveCamera, { pose, speed, vx, vz, steer, scale }: CameraSubject): void {
    const p = PRESETS[this.preset];
    this.distance = damp(this.distance, p.distance * scale.distance, 5, dt);
    this.height = damp(this.height, p.height * scale.height, 5, dt);
    this.look = damp(this.look, p.look * scale.height, 5, dt);

    const heading = headingOf(pose);
    let desired = heading;
    const travel = Math.hypot(vx, vz);
    if (speed > 3 && travel > 3) {
      const slip = wrap(Math.atan2(vx, vz) - heading);
      if (Math.abs(slip) < 1.2) desired = heading + slip * 0.45;
    }
    this.follow(wrap(desired - this.yaw), travel, dt);
    // Redam getaran suspensi, tetap ikuti bila benar-benar naik atau turun.
    this.groundY = damp(this.groundY, pose.y, 7, dt);
    this.lead = damp(this.lead, steer * Math.min(1, travel / 14) * 0.35, 1.6, dt);

    const fast = Math.min(1, Math.max(0, travel - 8) / 34);
    const push = dt > 0 ? Math.min(5, Math.max(-10, (speed - this.lastSpeed) / dt)) : 0;
    this.lastSpeed = speed;
    this.surge = damp(this.surge, push * 0.045, 3.2, dt);
    const reach = this.distance + fast * 1.1 + this.surge * scale.distance;
    const dirX = Math.sin(this.yaw);
    const dirZ = Math.cos(this.yaw);

    const from = { x: pose.x, y: this.groundY + this.look, z: pose.z };
    const to = { x: pose.x - dirX * reach, y: this.groundY + this.height, z: pose.z - dirZ * reach };
    const open = this.probe.free(from, to);
    // Mendekat seketika saat terhalang, menjauh perlahan setelah bebas.
    this.clearance = open < this.clearance ? open : damp(this.clearance, open, 2.2, dt);
    const k = this.clearance;
    camera.position.set(from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k + (1 - k) * 0.5, from.z + (to.z - from.z) * k);

    const ahead = 2.4 + fast * 5;
    this.target.set(pose.x + dirX * ahead + dirZ * this.lead, this.groundY + this.look * 0.72, pose.z + dirZ * ahead - dirX * this.lead);
    camera.up.set(0, 1, 0);
    camera.lookAt(this.target);
    this.tremor *= Math.exp(-6.5 * dt);
    if (this.tremor > 0.01 && this.shake > 0) {
      // Tiga gelombang yang tidak seirama: terasa terbentur, bukan bergetar seperti mesin.
      this.clock += dt;
      const t = this.clock * 34;
      const k = this.tremor * this.shake;
      camera.rotateX(Math.sin(t) * 0.016 * k);
      camera.rotateY(Math.sin(t * 0.83 + 1.7) * 0.012 * k);
      camera.rotateZ(Math.sin(t * 0.61 + 0.6) * 0.014 * k);
    }

    this.fov = damp(this.fov, BASE_FOV + fast * 13, 3, dt);
    if (Math.abs(camera.fov - this.fov) > 0.01) {
      camera.fov = this.fov;
      camera.updateProjectionMatrix();
    }
  }
}

export function headingOf(p: Pose): number {
  return Math.atan2(2 * (p.qx * p.qz + p.qw * p.qy), 1 - 2 * (p.qx * p.qx + p.qy * p.qy));
}
