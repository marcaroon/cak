import * as THREE from "three";
import { interpolate } from "../core/GameSession";
import { reach } from "../people/limbIk";
import { riderLook } from "../people/models";
import type { PersonRig } from "../people/PersonRig";
import type { Citizen } from "../people/Pedestrians";
import { FLEET } from "../traffic/fleet";
import type { Actor, Traffic } from "../traffic/Traffic";
import type { Pose } from "../vehicle/VehicleSim";
import type { CrowdView } from "./CrowdView";
import { ownGeometry } from "./FleetView";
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
  private readonly bow = new THREE.Quaternion();
  private readonly at = new THREE.Vector3();
  private readonly one = new THREE.Vector3(1, 1, 1);
  private readonly goal = new THREE.Vector3();
  private readonly pole = new THREE.Vector3();
  private readonly tint = new Map<string, THREE.Material>();
  /** Helm yang dipakai pengendara yang sedang turun atau terlempar dari motornya. */
  private readonly worn = new Map<number, THREE.Mesh>();
  /** Putaran helm terhadap tulang kepala, per rupa. */
  private readonly grip = new Map<number, THREE.Quaternion>();

  constructor(private readonly crowd: CrowdView, private readonly prepare: (material: THREE.Material) => void) {}

  /** Helm rinci dari model motor; sebelum tersedia, semua pengendara memakai versi ringan. */
  wear(helmet: THREE.Object3D | undefined): void {
    helmet?.updateMatrixWorld(true);
    helmet?.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const geometry = ownGeometry(o.geometry as THREE.BufferGeometry);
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

  update(traffic: Traffic | null, alpha: number, eye: THREE.Vector3, citizens: readonly Citizen[]): void {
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
    this.follow(citizens);
  }

  /** Helm tetap di kepala pengendara yang terlempar, ikut berputar bersama badannya. */
  private follow(citizens: readonly Citizen[]): void {
    for (const [id, helmet] of this.worn) {
      if (citizens.some((c) => c.id === id && c.helmet !== null)) continue;
      this.group.remove(helmet);
      this.worn.delete(id);
    }
    for (const c of citizens) {
      if (c.helmet === null || !this.helmetParts.length) continue;
      let helmet = this.worn.get(c.id);
      if (!helmet) {
        helmet = this.shape();
        this.paint(helmet, c.helmet);
        this.worn.set(c.id, helmet);
        this.group.add(helmet);
      }
      const rig = this.crowd.rigOf(c.id);
      const grip = this.grip.get(c.look);
      helmet.visible = !!rig && !!grip;
      if (!rig || !grip) continue;
      const head = rig.bone("Head");
      head.updateWorldMatrix(true, false);
      helmet.quaternion.setFromRotationMatrix(this.seat.extractRotation(head.matrixWorld)).multiply(grip);
      helmet.position.setFromMatrixPosition(head.matrixWorld).add(this.goal.set(0, 0.085, -0.02).applyQuaternion(helmet.quaternion));
    }
  }

  private shape(): THREE.Mesh {
    const helmet = new THREE.Mesh();
    for (const { geometry } of this.helmetParts) helmet.add(new THREE.Mesh(geometry));
    return helmet;
  }

  private paint(helmet: THREE.Mesh, seed: number): void {
    const color = helmetOf(seed);
    this.helmetParts.forEach((p, i) => {
      const part = helmet.children[i] as THREE.Mesh;
      part.material = p.paint ? this.painted(p.material, color) : p.material;
      part.castShadow = part.receiveShadow = true;
    });
  }

  private mount(a: Actor): Seat | null {
    const look = riderLook(a.seed, a.rider === 2 ? 2 : 1);
    const k = this.spare.findIndex((s) => s.look === look);
    let s: Seat | undefined = k >= 0 ? this.spare.splice(k, 1)[0] : undefined;
    if (!s) {
      const rig = this.crowd.person(look);
      if (!rig) return null;
      rig.seated = 1;
      s = { rig, look, helmet: this.shape(), used: true };
    }
    this.paint(s.helmet, a.seed);
    s.helmet.visible = FLEET[a.kind].posture?.helmet ?? false;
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

  private ride(a: Actor, { rig, helmet, look }: Seat, alpha: number): void {
    const { pose, base, goal, pole } = this;
    interpolate(a.previous, a.current, alpha, pose);
    base.compose(this.at.set(pose.x, pose.y, pose.z), this.turn.set(pose.qx, pose.qy, pose.qz, pose.qw), this.one);
    const { hip, grip, foot: rest, lean, crank } = FLEET[a.kind].posture!;
    const pedal = crank ? a.spin * crank.ratio : 0;
    rig.shadow = this.shadows;
    rig.update(0.016, 0);
    this.seat.makeTranslation(hip[0], hip[1] - CHAIR_HIP, hip[2]).premultiply(base);
    this.seat.decompose(rig.root.position, rig.root.quaternion, this.at);
    if (lean) this.stoop(rig, lean);
    rig.root.updateMatrixWorld(true);
    const at = (x: number, y: number, z: number) => goal.set(x, y, z).applyMatrix4(base);
    const toward = (x: number, y: number, z: number) => pole.set(x, y, z).transformDirection(base);
    for (const [side, s] of [["L", 1], ["R", -1]] as const) {
      // Saat berhenti di lampu merah satu kaki turun menahan motor.
      const down = s === 1 && a.speed < 0.4 && !FLEET[a.kind].wheel.trackFront;
      // Kaki kanan mengikuti pedal kanan, kaki kiri setengah putaran di belakangnya.
      const foot = down
        ? at(0.34, 0.09, 0.02)
        : crank
          ? at(s * rest[0], crank.y + 0.085 + s * crank.arm * Math.sin(pedal), crank.z - 0.045 - s * crank.arm * Math.cos(pedal))
          : at(s * rest[0], rest[1], rest[2]);
      reach(rig.bone(`${side}Thigh`), rig.bone(`${side}Calf`), rig.bone(`${side}Foot`), foot, toward(s * (down ? 0.6 : 0.35), 0.5, 1), 1);
      reach(rig.bone(`${side}UpperArm`), rig.bone(`${side}Forearm`), rig.bone(`${side}Hand`), at(s * grip[0], grip[1], grip[2]), toward(s * 0.7, -1, -0.1), 1);
    }
    const head = rig.bone("Head");
    head.updateWorldMatrix(true, false);
    helmet.quaternion.copy(rig.root.quaternion);
    helmet.rotateY(Math.PI);
    helmet.position.setFromMatrixPosition(head.matrixWorld);
    helmet.position.add(goal.set(0, 0.085, -0.02).applyQuaternion(helmet.quaternion));
    if (!this.grip.has(look)) this.grip.set(look, new THREE.Quaternion().setFromRotationMatrix(this.seat.extractRotation(head.matrixWorld)).invert().multiply(helmet.quaternion));
  }

  /** Bungkukkan badan dari pinggang; kepala diangkat kembali supaya tetap memandang jalan. */
  private stoop(rig: PersonRig, lean: number): void {
    const across = this.pole.set(1, 0, 0).applyQuaternion(rig.root.quaternion);
    for (const [name, share] of [["Spine", 0.3], ["Spine1", 0.4], ["Spine2", 0.3], ["Head", -0.72]] as const) {
      const bone = rig.bone(name) as THREE.Object3D | undefined;
      if (!bone?.parent) continue;
      bone.parent.updateWorldMatrix(true, false);
      const frame = this.turn.setFromRotationMatrix(this.seat.extractRotation(bone.parent.matrixWorld)).invert();
      bone.quaternion.premultiply(this.bow.setFromAxisAngle(this.at.copy(across).applyQuaternion(frame), lean * share));
    }
  }

  dispose(): void {
    for (const s of [...this.seats.values(), ...this.spare]) s.rig.dispose();
    for (const g of this.shell) g.dispose();
    for (const m of [...this.helmetParts.map((p) => p.material), ...this.tint.values()]) m.dispose();
  }
}
