import * as THREE from "three";
import { reach } from "./limbIk";
import type { ArmUse } from "./Pedestrians";
import type { PersonRig } from "./PersonRig";

const shoulder = new THREE.Vector3();
const toward = new THREE.Vector3();
const goal = new THREE.Vector3();
const pole = new THREE.Vector3();
const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** Tangan kanan orang yang marah: menunjuk, mengepal, atau menggebrak kap. `clock` detik sejak gerak ini dimulai. */
export function rage(rig: PersonRig, use: ArmUse, target: { x: number; y: number; z: number }, yaw: number, clock: number, weight: number): void {
  if (weight <= 0) return;
  const upper = rig.bone("RUpperArm");
  shoulder.setFromMatrixPosition(upper.matrixWorld);
  const [fx, fz] = [Math.sin(yaw), Math.cos(yaw)];
  let clench = 0;
  if (use === "point") {
    toward.set(target.x - shoulder.x, (target.y - shoulder.y) * 0.8, target.z - shoulder.z).normalize();
    // Telunjuknya ditusukkan berulang kali, tidak diam menunjuk.
    const jab = Math.max(0, Math.sin(clock * 9)) ** 2;
    goal.copy(shoulder).addScaledVector(toward, 0.4 + jab * 0.11);
    goal.y += 0.03 - jab * 0.03;
  } else if (use === "fist") {
    const shake = Math.sin(clock * 17);
    goal.set(shoulder.x + fx * (0.24 + shake * 0.05) - fz * 0.07, shoulder.y + 0.26 + shake * 0.035, shoulder.z + fz * (0.24 + shake * 0.05) + fx * 0.07);
    clench = 1;
  } else {
    // Diangkat, lalu dijatuhkan ke kap pada detik ke-0,32.
    const down = smooth((clock - 0.17) / 0.14);
    const top = shoulder.y + 0.24;
    goal.set(shoulder.x + fx * (0.24 + down * 0.17), top + (Math.max(target.y, shoulder.y - 0.5) - top) * down, shoulder.z + fz * (0.24 + down * 0.17));
  }
  // Siku menggantung ke bawah dan sedikit ke luar.
  pole.set(-fz * 0.55 - fx * 0.2, -1, fx * 0.55 - fz * 0.2);
  reach(upper, rig.bone("RForearm"), rig.bone("RHand"), goal, pole, smooth(weight));
  rig.clench(use === "point" ? "point" : "fist", (use === "point" ? 1 : clench) * weight);
}
