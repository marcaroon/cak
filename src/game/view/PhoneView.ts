import * as THREE from "three";
import type { PhoneUse } from "../people/Pedestrians";
import { reach } from "../people/limbIk";
import type { PersonRig } from "../people/PersonRig";

/** Letak ponsel terhadap kepala: naik, ke depan, ke kanan (meter), lalu miring ke belakang (radian). */
const HOLD: Record<PhoneUse, { up: number; ahead: number; right: number; tilt: number }> = {
  photo: { up: 0.07, ahead: 0.4, right: 0, tilt: 0 },
  scroll: { up: -0.25, ahead: 0.28, right: 0.05, tilt: 0.85 },
};
const SIZE = { w: 0.076, h: 0.158, d: 0.009 };

/** Ponsel di tangan warga, dan lengan yang memegangnya. */
export class PhoneView {
  readonly group = new THREE.Group();
  private readonly body: THREE.InstancedMesh;
  private readonly screen: THREE.InstancedMesh;
  private count = 0;
  private readonly head = new THREE.Vector3();
  private readonly at = new THREE.Vector3();
  private readonly goal = new THREE.Vector3();
  private readonly pole = new THREE.Vector3();
  private readonly ahead = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly euler = new THREE.Euler(0, 0, 0, "YXZ");
  private readonly size = new THREE.Vector3();
  private readonly matrix = new THREE.Matrix4();

  constructor(private readonly most: number, prepare: (material: THREE.Material) => void) {
    const shell = new THREE.MeshStandardMaterial({ color: "#16181b", roughness: 0.3, metalness: 0.4 });
    prepare(shell);
    // Layarnya menghadap pemegangnya, yaitu ke arah -z.
    const face = new THREE.PlaneGeometry(SIZE.w * 0.9, SIZE.h * 0.93).rotateY(Math.PI).translate(0, 0, -SIZE.d / 2 - 0.001);
    this.body = new THREE.InstancedMesh(new THREE.BoxGeometry(SIZE.w, SIZE.h, SIZE.d), shell, most);
    this.screen = new THREE.InstancedMesh(face, new THREE.MeshBasicMaterial({ color: "#8fa6b8" }), most);
    for (const mesh of [this.body, this.screen]) {
      mesh.frustumCulled = false;
      this.group.add(mesh);
    }
    this.end();
  }

  begin(): void {
    this.count = 0;
  }

  /** Angkat tangan orang ini sejauh `weight` (0 sampai 1) dan letakkan ponselnya. Dipanggil sesudah rangkanya digerakkan. */
  hold(rig: PersonRig, use: PhoneUse, yaw: number, weight: number): void {
    if (weight <= 0 || this.count >= this.most) return;
    const { at, goal, pole, ahead, right, up } = this;
    const h = HOLD[use];
    ahead.set(Math.sin(yaw), 0, Math.cos(yaw));
    right.set(-Math.cos(yaw), 0, Math.sin(yaw));
    this.head.setFromMatrixPosition(rig.bone("Head").matrixWorld);
    // Miring: bagian atas ponsel menjauh dari badan. Foto diambil mendatar.
    this.turn.setFromEuler(this.euler.set(h.tilt, yaw, use === "photo" ? Math.PI / 2 : 0));
    up.set(0, 1, 0).applyQuaternion(this.turn);
    at.copy(this.head).addScaledVector(ahead, h.ahead).addScaledVector(right, h.right);
    at.y += h.up;
    const arm = (side: "L" | "R", out: number) => {
      // Pergelangan berada di bawah dan sedikit di belakang ponsel; jari menutup sisanya.
      goal.copy(at).addScaledVector(right, out).addScaledVector(ahead, -0.045);
      goal.y -= use === "photo" ? 0.085 : 0.09;
      pole.copy(right).multiplyScalar(side === "R" ? 0.5 : -0.5).addScaledVector(ahead, -0.25);
      pole.y = -1;
      reach(rig.bone(`${side}UpperArm`), rig.bone(`${side}Forearm`), rig.bone(`${side}Hand`), goal, pole, weight);
    };
    arm("R", use === "photo" ? 0.085 : 0.02);
    if (use === "photo") arm("L", -0.085);
    // Ponsel baru terlihat setelah tangannya hampir sampai.
    const shown = THREE.MathUtils.smoothstep(weight, 0.55, 0.8);
    if (shown <= 0) return;
    this.matrix.compose(at, this.turn, this.size.setScalar(shown));
    this.body.setMatrixAt(this.count, this.matrix);
    this.screen.setMatrixAt(this.count++, this.matrix);
  }

  /** Ponsel di telinga; lengannya sudah diangkat oleh gerak menelepon. */
  ear(rig: PersonRig, yaw: number): void {
    if (this.count >= this.most) return;
    const { at, head, up, right } = this;
    at.setFromMatrixPosition(rig.bone("RFinger2").matrixWorld);
    head.setFromMatrixPosition(rig.bone("Head").matrixWorld);
    right.set(-Math.cos(yaw), 0, Math.sin(yaw));
    // Di antara telapak dan telinga, bagian bawahnya ke arah mulut.
    up.copy(head).addScaledVector(right, 0.085);
    up.y += 0.06;
    at.lerp(up, 0.5);
    this.turn.setFromEuler(this.euler.set(-0.45, yaw + Math.PI / 2, 0));
    this.matrix.compose(at, this.turn, this.size.setScalar(1));
    this.body.setMatrixAt(this.count, this.matrix);
    this.screen.setMatrixAt(this.count++, this.matrix);
  }

  end(): void {
    for (const mesh of [this.body, this.screen]) {
      mesh.count = this.count;
      mesh.visible = this.count > 0;
      mesh.instanceMatrix.needsUpdate = this.count > 0;
    }
  }

  dispose(): void {
    for (const mesh of [this.body, this.screen]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    }
  }
}
