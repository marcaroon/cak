import type RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { CameraProbe } from "../core/CameraProbe";
import type { CameraDistance } from "@/stores/settingsStore";
import { wrapAngle, type FootPose } from "./Walker";

const DISTANCE: Record<CameraDistance, number> = { 0: 2.4, 1: 3.4, 2: 4.8 };
const SHOULDER = 0.42;
const EYE = 1.42;
/** Turunnya kamera saat pemain jongkok atau duduk, meter. */
const LOWER = 0.42;
const FOV = 56;
const PITCH = { min: -0.55, max: 1.1, rest: 0.17 };
/** Setelah selama ini tanpa gerakan tetikus, kamera ikut arah jalan. */
const IDLE_LOOK = 1.6;
/** Laju kamera bergeser dari balik papan, rad/detik; cukup pelan supaya tidak memusingkan. */
const SIDLE = 0.8;

const damp = (a: number, b: number, rate: number, dt: number) => a + (b - a) * (1 - Math.exp(-rate * dt));

/** Kamera di atas bahu. Tetikus atau geseran jari memutar pandangan; tanpa itu kamera menyusul perlahan. */
export class FootCamera {
  preset: CameraDistance = 1;
  yaw = 0;
  pitch = PITCH.rest;
  private quiet = 0;
  private distance = DISTANCE[1];
  private clearance = 1;
  private height = 0;
  private bob = 0;
  private low = 0;
  /** Pengali jarak dan geseran bahu; kendaraan yang ditumpangi butuh kamera yang lebih jauh. */
  reach = 1;
  private room = 1;
  /** Bagian garis pandang yang bebas dari benda tipis yang bukan tembok fisika, misalnya papan halte. */
  veil: ((from: THREE.Vector3Like, to: THREE.Vector3Like) => number) | null = null;
  private readonly probe: CameraProbe;
  private readonly target = new THREE.Vector3();

  constructor(rapier: typeof RAPIER, world: RAPIER.World) {
    this.probe = new CameraProbe(rapier, world);
  }

  snap(pose: FootPose, yaw = pose.yaw): void {
    this.yaw = yaw;
    this.pitch = PITCH.rest;
    this.quiet = 0;
    this.clearance = 1;
    this.height = pose.y;
    this.room = this.reach;
  }

  look(dx: number, dy: number): void {
    if (dx === 0 && dy === 0) return;
    this.yaw = wrapAngle(this.yaw - dx);
    this.pitch = Math.min(PITCH.max, Math.max(PITCH.min, this.pitch + dy));
    this.quiet = 0;
  }

  /** `sunk` 0 berdiri sampai 1 jongkok atau duduk. */
  update(dt: number, camera: THREE.PerspectiveCamera, pose: FootPose, speed: number, sunk = 0): void {
    this.quiet += dt;
    this.distance = damp(this.distance, DISTANCE[this.preset], 5, dt);
    this.height = damp(this.height, pose.y, 9, dt);
    this.low = damp(this.low, sunk * LOWER, 4, dt);
    this.room = damp(this.room, this.reach, 2.5, dt);
    if (this.quiet > IDLE_LOOK && speed > 0.4) {
      // Hanya menyusul saat berjalan menjauh atau menyamping, tidak saat menghadap kamera.
      const behind = wrapAngle(pose.yaw - this.yaw);
      const ease = Math.min(1, (this.quiet - IDLE_LOOK) / 1.5);
      this.yaw = wrapAngle(this.yaw + Math.sin(behind) * ease * (0.7 + speed * 0.28) * dt);
      this.pitch = damp(this.pitch, PITCH.rest, 0.6 * ease, dt);
    }
    this.bob = damp(this.bob, Math.min(1, speed / 4), 4, dt);

    const cosP = Math.cos(this.pitch);
    const dir = { x: Math.sin(this.yaw) * cosP, y: -Math.sin(this.pitch), z: Math.cos(this.yaw) * cosP };
    // Bahu kanan: kebalikan dari sumbu kiri (cos, -sin).
    const aside = SHOULDER / Math.max(1, this.room);
    const side = { x: -Math.cos(this.yaw) * aside, z: Math.sin(this.yaw) * aside };
    const head = { x: pose.x, y: this.height + EYE - this.low, z: pose.z };
    const reach = (this.distance + this.bob * 0.5) * this.room;
    const to = { x: head.x + side.x - dir.x * reach, y: Math.max(this.height + 0.25, head.y - dir.y * reach), z: head.z + side.z - dir.z * reach };
    const seen = this.veil?.(head, to) ?? 1;
    // Duduk membelakangi papan: mundur tidak mungkin, jadi kamera bergeser pelan ke samping.
    if (seen < 0.5 && sunk > 0) this.yaw = wrapAngle(this.yaw + (Math.sin(this.yaw - pose.yaw) < 0 ? -1 : 1) * SIDLE * dt);
    const open = Math.min(this.probe.free(head, to, 0.18, 0.12), sunk > 0 ? 1 : seen);
    this.clearance = open < this.clearance ? open : damp(this.clearance, open, 3, dt);
    const k = this.clearance;
    camera.position.set(head.x + (to.x - head.x) * k, head.y + (to.y - head.y) * k, head.z + (to.z - head.z) * k);
    this.target.set(camera.position.x + dir.x * 10, camera.position.y + dir.y * 10, camera.position.z + dir.z * 10);
    camera.up.set(0, 1, 0);
    camera.lookAt(this.target);
    if (Math.abs(camera.fov - FOV) > 0.01) {
      camera.fov = FOV;
      camera.updateProjectionMatrix();
    }
  }
}
