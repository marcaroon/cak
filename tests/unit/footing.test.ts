import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { FEET_RAY_GROUPS } from "@/game/core/collisionGroups";
import type { PersonModel } from "@/game/people/models";
import { PersonRig } from "@/game/people/PersonRig";
import { Walker, type WalkInput } from "@/game/people/Walker";
import { FIXED_DT } from "@/game/vehicle/config";
import { readPerson } from "./personHarness";
import { createCity, manifest } from "./realMap";

const STILL: WalkInput = { x: 0, y: 0, run: false, jump: false };
const AHEAD: WalkInput = { x: 0, y: 1, run: false, jump: false };
const RUN: WalkInput = { ...AHEAD, run: true };
/** Bola kaki serendah ini berarti telapak menekan tanah, meter. */
const PRESSED = 0.016;
/** Tinggi bola kaki saat telapak rata. */
const SOLE = 0.006;

type Part = [seconds: number, input: WalkInput, heading: number, face?: number];

const { spawn } = manifest;
const yaw = Math.atan2(spawn.dx, spawn.dz);
let model: PersonModel;

/** Mainkan gerakan dengan badan dan jalan asli, lalu ukur kedua kakinya tiap frame. */
async function play(parts: Part[]) {
  const city = await createCity();
  city.ensure(spawn.x, spawn.z);
  city.car.place(spawn.x + spawn.dx * 300, spawn.z + spawn.dz * 300, spawn.dx, spawn.dz);
  const walker = new Walker(RAPIER, city.world);
  walker.active = true;
  walker.place(spawn.x, 0, spawn.z, yaw);
  city.world.step();
  const ground = (x: number, z: number) => {
    const from = walker.current.y + 0.6;
    const hit = city.world.castRay(new RAPIER.Ray({ x, y: from, z }, { x: 0, y: -1, z: 0 }), 3, true, undefined, FEET_RAY_GROUPS);
    return hit ? from - hit.timeOfImpact : 0;
  };
  const rig = new PersonRig(model);
  const last = [new THREE.Vector3(), new THREE.Vector3()];
  const at = new THREE.Vector3();
  const result = { slide: 0, sink: 0, end: walker.current, gap: 0 };
  let first = true;
  for (const [seconds, input, heading, face] of parts) {
    if (face !== undefined) walker.face(face);
    for (let i = 0; i < seconds / FIXED_DT; i++) {
      walker.beforeStep(FIXED_DT, input, heading);
      city.world.step();
      walker.afterStep();
      city.ensure(walker.current.x, walker.current.z);
      rig.move(FIXED_DT, walker.pace, walker.current, { ground, turn: walker.turn });
      rig.root.updateMatrixWorld(true);
      result.gap = 0;
      ["LToe0", "RToe0"].forEach((bone, k) => {
        at.setFromMatrixPosition(rig.bone(bone).matrixWorld);
        const height = at.y - ground(at.x, at.z);
        result.sink = Math.max(result.sink, SOLE - height);
        result.gap = Math.max(result.gap, height);
        if (!first && height < PRESSED) result.slide += Math.hypot(at.x - last[k].x, at.z - last[k].z);
        last[k].copy(at);
      });
      first = false;
    }
  }
  return result;
}

beforeAll(async () => {
  await RAPIER.init();
  model = await readPerson("player", "m");
}, 20000);

describe("telapak kaki pemain", () => {
  // Sebelum telapak dikunci, gerakan yang sama meluncur 81 sampai 103 cm.
  it.each<[string, Part[]]>([
    ["berjalan lalu berhenti", [[0.5, STILL, yaw], [2.1, AHEAD, yaw], [1.2, STILL, yaw]]],
    ["berlari lalu berhenti", [[0.5, STILL, yaw], [2.4, RUN, yaw], [1.4, STILL, yaw]]],
    ["berbalik lalu berjalan", [[0.5, STILL, yaw], [1.6, AHEAD, yaw + Math.PI * 0.98]]],
    ["berputar di tempat", [[0.5, STILL, yaw], [1.6, STILL, yaw, yaw + 2.2]]],
  ])("tidak meluncur saat %s", async (_, parts) => {
    const { slide, sink } = await play(parts);
    expect(slide).toBeLessThan(0.18);
    expect(sink).toBeLessThan(0.02);
  });

  it("menapak di atas trotoar, tidak menembusnya", async () => {
    const { sink, end, gap } = await play([[0.3, STILL, yaw], [9, AHEAD, yaw + Math.PI / 2], [1, STILL, yaw + Math.PI / 2]]);
    expect(end.y).toBeGreaterThan(0.1);
    expect(sink).toBeLessThan(0.02);
    expect(gap).toBeLessThan(0.03);
  });
});

describe("jeda", () => {
  it("pose tidak bergeser selama permainan dijeda", () => {
    const rig = new PersonRig(model);
    rig.gaze = { x: 1.5, y: 1.2, z: 1.5 };
    rig.play("listen");
    const still = (dt: number) => rig.move(dt, 0, { x: 0, y: 0, z: 0, yaw: 0 }, { ground: () => 0, turn: 0 });
    const pose = () => ["Spine2", "Neck", "Head", "LUpperArm", "RHand", "LThigh", "RFoot"].map((name) => rig.bone(name).getWorldQuaternion(new THREE.Quaternion()));
    for (let i = 0; i < 90; i++) still(FIXED_DT);
    still(0);
    const before = pose();
    // Lima detik di menu jeda: gambar jalan terus, waktunya berhenti.
    for (let i = 0; i < 300; i++) still(0);
    pose().forEach((now, k) => expect(now.angleTo(before[k])).toBeLessThan(0.01));
  });
});

describe("arah pandang", () => {
  const head = (gaze: { x: number; y: number; z: number } | null) => {
    const rig = new PersonRig(model);
    rig.gaze = gaze;
    for (let i = 0; i < 90; i++) rig.move(FIXED_DT, 0, { x: 0, y: 0, z: 0, yaw: 0 }, { ground: () => 0, turn: 0 });
    rig.root.updateMatrixWorld(true);
    const turn = rig.bone("Head").getWorldQuaternion(new THREE.Quaternion());
    return { rig, turn };
  };
  /** Putaran kepala terhadap pose yang sama tanpa sasaran, sekitar sumbu tegak. */
  const aside = (gaze: { x: number; y: number; z: number }) => {
    const front = new THREE.Vector3(0, 0, 1).applyQuaternion(head(gaze).turn.multiply(head(null).turn.invert()));
    return Math.atan2(front.x, front.z);
  };

  it("kepala menoleh ke orang di samping", () => {
    expect(aside({ x: 3, y: 1.6, z: 3 })).toBeCloseTo(Math.PI / 4, 1);
    expect(aside({ x: -3, y: 1.6, z: 3 })).toBeCloseTo(-Math.PI / 4, 1);
  });

  it("leher tidak berputar melewati batas dan tidak menoleh ke belakang", () => {
    expect(Math.abs(aside({ x: 3, y: 1.6, z: -0.6 }))).toBeLessThan(1.3);
    expect(Math.abs(aside({ x: 0.2, y: 1.6, z: -3 }))).toBeLessThan(0.05);
  });
});
