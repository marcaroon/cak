import * as THREE from "three";

const S = new THREE.Vector3();
const E = new THREE.Vector3();
const W = new THREE.Vector3();
const axis = new THREE.Vector3();
const bend = new THREE.Vector3();
const elbow = new THREE.Vector3();
const goal = new THREE.Vector3();
const from = new THREE.Vector3();
const to = new THREE.Vector3();
const turn = new THREE.Quaternion();
const world = new THREE.Quaternion();
const parent = new THREE.Quaternion();

function aim(bone: THREE.Object3D, a: THREE.Vector3, tip: THREE.Vector3, target: THREE.Vector3): void {
  turn.setFromUnitVectors(from.subVectors(tip, a).normalize(), to.subVectors(target, a).normalize());
  bone.getWorldQuaternion(world);
  bone.parent!.getWorldQuaternion(parent);
  bone.quaternion.copy(parent.invert().multiply(turn).multiply(world));
  bone.updateMatrixWorld(true);
}

/** Dua ruas lengan atau kaki menjangkau `target`; sikunya menekuk ke arah `pole`. */
export function reach(upper: THREE.Object3D, lower: THREE.Object3D, end: THREE.Object3D, target: THREE.Vector3, pole: THREE.Vector3, weight: number): void {
  if (weight <= 0) return;
  upper.getWorldPosition(S);
  lower.getWorldPosition(E);
  end.getWorldPosition(W);
  const a = S.distanceTo(E);
  const b = E.distanceTo(W);
  goal.lerpVectors(W, target, Math.min(1, weight));
  axis.subVectors(goal, S);
  const d = Math.min(Math.max(axis.length(), Math.abs(a - b) + 0.01), (a + b) * 0.998);
  axis.normalize();
  goal.copy(S).addScaledVector(axis, d);
  const along = (a * a - b * b + d * d) / (2 * d);
  bend.copy(pole).addScaledVector(axis, -pole.dot(axis)).normalize();
  elbow.copy(S).addScaledVector(axis, along).addScaledVector(bend, Math.sqrt(Math.max(0, a * a - along * along)));
  aim(upper, S, E, elbow);
  lower.getWorldPosition(E);
  end.getWorldPosition(W);
  aim(lower, E, W, goal);
}
