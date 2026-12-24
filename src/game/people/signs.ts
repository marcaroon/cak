import * as THREE from "three";
import type { HandSign } from "./citizen";
import { reach } from "./limbIk";
import type { PersonRig } from "./PersonRig";

const shoulder = new THREE.Vector3();
const toward = new THREE.Vector3();
const goal = new THREE.Vector3();
const pole = new THREE.Vector3();
const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** Tangan yang dipakai: yang sesisi dengan sasarannya, kecuali tangan itu sedang memegang barang. */
export function signSide(rig: PersonRig, target: { x: number; z: number }, yaw: number, busy: "L" | "R" | null): "L" | "R" {
  if (busy) return busy === "L" ? "R" : "L";
  const { x, z } = rig.root.position;
  return (target.x - x) * Math.cos(yaw) - (target.z - z) * Math.sin(yaw) > 0 ? "L" : "R";
}

/** Aba-aba tangan: menahan kendaraan sambil menyeberang, atau memanggil dan menahan mobil di tempat parkir. */
export function signal(rig: PersonRig, sign: HandSign, side: "L" | "R", target: { x: number; y: number; z: number }, yaw: number, clock: number, weight: number): void {
  if (weight <= 0) return;
  const upper = rig.bone(`${side}UpperArm`);
  shoulder.setFromMatrixPosition(upper.matrixWorld);
  const [fx, fz] = [Math.sin(yaw), Math.cos(yaw)];
  // Arah kiri badan; kanan sebaliknya.
  const out = side === "L" ? 1 : -1;
  const [ox, oz] = [fz * out, -fx * out];
  toward.set(target.x - shoulder.x, 0, target.z - shoulder.z).normalize();
  // Sasaran di seberang badan tidak dijangkau dengan lengan yang menyilang dada.
  const across = toward.x * ox + toward.z * oz;
  if (across < 0.15) toward.addScaledVector(goal.set(ox, 0, oz), 0.15 - across).normalize();
  if (sign === "halt") {
    // Telapak menghadap kendaraan, sedikit di bawah bahu, digoyang pelan.
    goal.copy(shoulder).addScaledVector(toward, 0.47);
    goal.y += -0.13 + Math.sin(clock * 6.5) * 0.03;
  } else if (sign === "stop") {
    goal.copy(shoulder).addScaledVector(toward, 0.4);
    goal.y += 0.2;
  } else {
    // Memanggil: lengan bawah mengayun dari depan ke arah dada.
    const swing = 0.5 - 0.5 * Math.cos(clock * 7.5);
    goal.set(shoulder.x + fx * (0.44 - swing * 0.2) + ox * 0.12, shoulder.y - 0.16 + swing * 0.2, shoulder.z + fz * (0.44 - swing * 0.2) + oz * 0.12);
  }
  pole.set(ox * 0.6 - fx * 0.2, -1, oz * 0.6 - fz * 0.2);
  reach(upper, rig.bone(`${side}Forearm`), rig.bone(`${side}Hand`), goal, pole, smooth(weight));
}

const grip = { top: new THREE.Vector3(), low: new THREE.Vector3() };

/**
 * Menyapu: kedua tangan memegang gagang sapu yang berayun di depan badan.
 * Mengisi `head` dengan titik sapunya menyentuh tanah dan `top` dengan ujung gagangnya.
 */
export function sweep(rig: PersonRig, yaw: number, floor: number, clock: number, weight: number, head: THREE.Vector3, top: THREE.Vector3): void {
  const { x, z } = rig.root.position;
  const [fx, fz] = [Math.sin(yaw), Math.cos(yaw)];
  const [lx, lz] = [fz, -fx];
  // Ayunan cepat ke kiri, lalu kembali lebih pelan sambil sedikit terangkat.
  const t = (clock * 0.62) % 1;
  const stroke = t < 0.4 ? smooth(t / 0.4) : 1 - smooth((t - 0.4) / 0.6);
  const lift = t < 0.4 ? 0 : Math.sin(((t - 0.4) / 0.6) * Math.PI) * 0.06;
  const aside = -0.34 + stroke * 0.62;
  head.set(x + fx * 0.78 + lx * aside, floor + 0.02 + lift, z + fz * 0.78 + lz * aside);
  top.set(x + fx * 0.2 + lx * (-0.1 - aside * 0.22), floor + 1.27, z + fz * 0.2 + lz * (-0.1 - aside * 0.22));
  if (weight <= 0) return;
  grip.top.lerpVectors(head, top, 0.93);
  grip.low.lerpVectors(head, top, 0.66);
  for (const [side, at, out] of [["R", grip.top, -1], ["L", grip.low, 1]] as const) {
    pole.set(lx * out * 0.7 - fx * 0.3, -0.9, lz * out * 0.7 - fz * 0.3);
    goal.copy(at);
    goal.y += 0.03;
    reach(rig.bone(`${side}UpperArm`), rig.bone(`${side}Forearm`), rig.bone(`${side}Hand`), goal, pole, smooth(weight));
  }
}
