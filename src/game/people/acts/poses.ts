import * as THREE from "three";
import { reach } from "../limbIk";
import type { PersonRig } from "../PersonRig";
import { vaultFoot, type Vault } from "../vault";

const goal = new THREE.Vector3();
const pole = new THREE.Vector3();
const spot = new THREE.Vector3();
const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

export type Side = "L" | "R";

/** Titik di ruang badan (x kiri, y atas, z depan) menjadi titik dunia. */
function local(rig: PersonRig, x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
  return rig.root.localToWorld(out.set(x, y, z));
}

/** Tangan menjangkau `at` (dunia); siku jatuh ke bawah dan sedikit ke luar. */
export function hand(rig: PersonRig, side: Side, at: THREE.Vector3, weight: number, elbow: readonly [number, number, number] = [0.5, -1, -0.25]): void {
  if (weight <= 0) return;
  const s = side === "L" ? 1 : -1;
  pole.set(elbow[0] * s, elbow[1], elbow[2]).transformDirection(rig.root.matrixWorld);
  reach(rig.bone(`${side}UpperArm`), rig.bone(`${side}Forearm`), rig.bone(`${side}Hand`), at, pole, weight);
}

/** Mata kaki ke titik di ruang badan; lutut menunjuk ke `knee`. */
export function foot(rig: PersonRig, side: Side, at: THREE.Vector3, weight: number, knee: readonly [number, number, number] = [0.15, 0.3, 1]): void {
  if (weight <= 0) return;
  const s = side === "L" ? 1 : -1;
  pole.set(knee[0] * s, knee[1], knee[2]).transformDirection(rig.root.matrixWorld);
  reach(rig.bone(`${side}Thigh`), rig.bone(`${side}Calf`), rig.bone(`${side}Foot`), at, pole, weight);
}

const turn = new THREE.Quaternion();
const world = new THREE.Quaternion();
const above = new THREE.Quaternion();
const tip = new THREE.Vector3();

/** Arahkan jari kaki ke `way` (arah di ruang badan), misalnya rata dengan lantai atau menekan tembok. */
export function toes(rig: PersonRig, side: Side, way: readonly [number, number, number], weight: number): void {
  if (weight <= 0) return;
  const bone = rig.bone(`${side}Foot`);
  tip.setFromMatrixPosition(rig.bone(`${side}Toe0`).matrixWorld).sub(spot.setFromMatrixPosition(bone.matrixWorld)).normalize();
  turn.setFromUnitVectors(tip, pole.set(...way).transformDirection(rig.root.matrixWorld));
  bone.getWorldQuaternion(world);
  bone.parent!.getWorldQuaternion(above).invert();
  bone.quaternion.slerp(above.multiply(turn).multiply(world), Math.min(1, weight));
  bone.updateMatrixWorld(true);
}

/** Bertumpu tangan kanan di puncak pagar sementara kedua kaki mengayun lewat satu per satu. */
export function vaultPose(rig: PersonRig, v: Vault, u: number): void {
  const into = smooth(clamp01(Math.min(u / 0.16, (1 - u) / 0.14)));
  rig.root.updateMatrixWorld(true);
  const height = clamp01((v.top - v.from.y - 0.3) / 0.8);
  // Badan rebah ke tangan yang bertumpu, kepala tetap melihat ke depan.
  for (const [name, pitch, roll] of [["Pelvis", 0.55, -0.14], ["Spine", 0.34, -0.1], ["Spine1", 0.34, -0.1], ["Neck", -0.4, 0.1], ["Head", -0.4, 0.1]] as const) rig.tilt(name, pitch * into * height, roll * into * height);
  // Tangan menjangkau sejak awal, selagi bahu masih di atas pagar, lalu lepas saat badan sudah lewat.
  const lean = smooth(clamp01(Math.min(u / 0.14, (0.68 - u) / 0.24))) * clamp01((v.top - v.from.y - 0.32) / 0.2);
  hand(rig, "R", goal.set(v.hand.x, v.hand.y + 0.04, v.hand.z), lean, [0.9, 0.1, -0.6]);
  for (const [side, lead] of [["L", true], ["R", false]] as const) {
    const at = vaultFoot(v, u, lead, side === "L" ? 0.1 : -0.1);
    // Mata kaki berada di atas dan sedikit di belakang bola kaki.
    goal.set(at.x - Math.sin(v.yaw) * 0.16, at.y + 0.09, at.z - Math.cos(v.yaw) * 0.16);
    foot(rig, side, goal, into, [0.5, 0.7, 1]);
    toes(rig, side, [0, -0.25, 1], into);
  }
}

export { local, spot };
