import * as THREE from "three";
import { interpolate } from "../core/GameSession";
import { reach } from "../people/limbIk";
import { CITIZENS } from "../people/models";
import type { PersonRig } from "../people/PersonRig";
import type { Actor, Traffic } from "../traffic/Traffic";
import { SPECS } from "../vehicle/config";
import type { Pose } from "../vehicle/VehicleSim";
import type { CrowdView } from "./CrowdView";
import { helmetOf } from "./paints";

/** Pengendara terdekat memakai tubuh warga yang rinci; sisanya cukup model ringan dari FleetView. */
const COUNT = 6;
const RANGE = { on: 26, off: 30 };
/** Tinggi panggul di klip duduk, dari telapak kaki. */
const CHAIR_HIP = 0.59;

interface Seat {
  rig: PersonRig;
  look: number;
  helmet: THREE.Mesh;
  used: boolean;
}

export class RiderView {
  readonly group = new THREE.Group();
  shadows = true;
  private readonly seats = new Map<number, Seat>();
  private readonly spare: Seat[] = [];
  private shell: THREE.BufferGeometry[] = [];
  private helmetParts: { geometry: THREE.BufferGeometry; material: THREE.Material; paint: boolean }[] = [];
  private readonly pose: Pose = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
  private readonly base = new THREE.Matrix4();
  private readonly seat = new THREE.Matrix4();
  private readonly turn = new THREE.Quaternion();
  private readonly at = new THREE.Vector3();
  private readonly one = new THREE.Vector3(1, 1, 1);
  private readonly goal = new THREE.Vector3();
  private readonly pole = new THREE.Vector3();
  private readonly tint = new Map<string, THREE.Material>();

  constructor(private readonly crowd: CrowdView, private readonly prepare: (material: THREE.Material) => void) {}

  /** Helm rinci dari model motor; sebelum tersedia, semua pengendara memakai versi ringan. */
  wear(helmet: THREE.Object3D | undefined): void {
    helmet?.updateMatrixWorld(true);
    helmet?.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const geometry = (o.geometry as THREE.BufferGeometry).clone();
      const material = (o.material as THREE.Material).clone();
      this.prepare(material);
      this.shell.push(geometry);
      this.helmetParts.push({ geometry, material, paint: material.name === "helmet" || material.name === "paint" });
    });
  }

  /** Benar bila tubuh rinci menggantikan pengendara ringan milik kendaraan ini. */
  holds(a: Actor): boolean {
    return this.seats.has(a.id);
  }

  update(traffic: Traffic | null, alpha: number, eye: THREE.Vector3): void {
    for (const s of this.seats.values()) s.used = false;
    if (traffic && this.helmetParts.length) {
      const near = traffic.movers
        .filter((a) => a.rider)
        .map((a) => ({ a, d: Math.hypot(a.current.x - eye.x, a.current.z - eye.z) }))
        .filter(({ a, d }) => d < (this.seats.has(a.id) ? RANGE.off : RANGE.on))
        .sort((p, q) => p.d - q.d)
        .slice(0, COUNT);
      for (const { a } of near) {
        const s = this.seats.get(a.id) ?? this.mount(a);
        if (!s) continue;
        s.used = true;
        this.ride(a, s, alpha);
      }
    }
    for (const [id, s] of this.seats) {
      if (s.used) continue;
      this.seats.delete(id);
      // Dilepas dari kota supaya puluhan tulangnya tidak ikut dihitung tiap frame.
      this.group.remove(s.rig.root, s.helmet);
      this.spare.push(s);
    }
  }

  private mount(a: Actor): Seat | null {
    const fitting = CITIZENS.map((_, i) => i).filter((i) => (CITIZENS[i].sex === "m") === (a.rider === 1));
    const look = fitting[Math.floor(((a.seed * 613.7) % 1) * fitting.length)];
    const k = this.spare.findIndex((s) => s.look === look);
    let s: Seat | undefined = k >= 0 ? this.spare.splice(k, 1)[0] : undefined;
    if (!s) {
      const rig = this.crowd.person(look);
      if (!rig) return null;
      rig.seated = 1;
      const helmet = new THREE.Mesh();
      for (const { geometry } of this.helmetParts) helmet.add(new THREE.Mesh(geometry));
      s = { rig, look, helmet, used: true };
    }
    const color = helmetOf(a.seed);
    this.helmetParts.forEach((p, i) => {
      const part = s.helmet.children[i] as THREE.Mesh;
      part.material = p.paint ? this.painted(p.material, color) : p.material;
      part.castShadow = part.receiveShadow = true;
    });
    this.group.add(s.rig.root, s.helmet);
    this.seats.set(a.id, s);
    return s;
  }

  private painted(source: THREE.Material, color: string): THREE.Material {
    let m = this.tint.get(color);
    if (!m) {
      m = source.clone();
      (m as THREE.MeshStandardMaterial).color.set(color);
      this.prepare(m);
      this.tint.set(color, m);
    }
    return m;
  }

  private ride(a: Actor, { rig, helmet }: Seat, alpha: number): void {
    const { pose, base, goal, pole } = this;
    interpolate(a.previous, a.current, alpha, pose);
    base.compose(this.at.set(pose.x, pose.y, pose.z), this.turn.set(pose.qx, pose.qy, pose.qz, pose.qw), this.one);
    const { seat, helm } = SPECS.motor;
    rig.shadow = this.shadows;
    rig.update(0.016, 0);
    this.seat.makeTranslation(seat.x, seat.y - CHAIR_HIP, seat.z).premultiply(base);
    this.seat.decompose(rig.root.position, rig.root.quaternion, this.at);
    rig.root.updateMatrixWorld(true);
    const at = (x: number, y: number, z: number) => goal.set(x, y, z).applyMatrix4(base);
    const toward = (x: number, y: number, z: number) => pole.set(x, y, z).transformDirection(base);
    for (const [side, s] of [["L", 1], ["R", -1]] as const) {
      // Saat berhenti di lampu merah satu kaki turun menahan motor.
      const down = s === 1 && a.speed < 0.4;
      const foot = down ? at(0.34, 0.09, 0.02) : at(s * 0.125, 0.42, 0.1);
      reach(rig.bone(`${side}Thigh`), rig.bone(`${side}Calf`), rig.bone(`${side}Foot`), foot, toward(s * (down ? 0.6 : 0.35), 0.5, 1), 1);
      reach(rig.bone(`${side}UpperArm`), rig.bone(`${side}Forearm`), rig.bone(`${side}Hand`), at(s * helm.radius, helm.y + 0.035, helm.z - 0.085), toward(s * 0.7, -1, -0.1), 1);
    }
    const head = rig.bone("Head");
    head.updateWorldMatrix(true, false);
    helmet.quaternion.copy(rig.root.quaternion);
    helmet.rotateY(Math.PI);
    helmet.position.setFromMatrixPosition(head.matrixWorld);
    helmet.position.add(goal.set(0, 0.085, -0.02).applyQuaternion(helmet.quaternion));
  }

  dispose(): void {
    for (const s of [...this.seats.values(), ...this.spare]) s.rig.dispose();
    for (const g of this.shell) g.dispose();
    for (const m of [...this.helmetParts.map((p) => p.material), ...this.tint.values()]) m.dispose();
  }
}
