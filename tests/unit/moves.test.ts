import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { GROUND_GROUPS, WALL_GROUPS } from "@/game/core/collisionGroups";
import type { PersonModel } from "@/game/people/models";
import { vaultPose } from "@/game/people/acts/poses";
import { PersonRig } from "@/game/people/PersonRig";
import { mirror } from "@/game/people/steps";
import { WALK, Walker, type WalkInput } from "@/game/people/Walker";
import { FIXED_DT } from "@/game/vehicle/config";
import { readPerson } from "./personHarness";

const STILL: WalkInput = { x: 0, y: 0, run: false, jump: false };
const AHEAD: WalkInput = { ...STILL, y: 1 };
const RUN: WalkInput = { ...AHEAD, run: true };
let model: PersonModel;

/** Lantai datar kosong dengan pejalan di titik nol yang menghadap +Z. */
function yard() {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = FIXED_DT;
  world.createCollider(RAPIER.ColliderDesc.cuboid(200, 1, 200).setTranslation(0, -1, 0).setCollisionGroups(GROUND_GROUPS));
  const walker = new Walker(RAPIER, world);
  walker.active = true;
  walker.place(0, 0, 0, 0);
  world.step();
  const step = (input: WalkInput, seconds: number, each?: () => void) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      walker.beforeStep(FIXED_DT, input, 0);
      world.step();
      walker.afterStep();
      each?.();
    }
  };
  /** Selembar tembok tipis seperti pagar di peta. */
  const fence = (z: number, height: number, half = 4) => {
    const quad = new Float32Array([-half, 0, z, half, 0, z, half, height, z, -half, height, z]);
    world.createCollider(RAPIER.ColliderDesc.trimesh(quad, new Uint32Array([0, 1, 2, 0, 2, 3])).setCollisionGroups(WALL_GROUPS));
    world.step();
  };
  const block = (x: number, y: number, z: number, hx: number, hy: number, hz: number, groups = WALL_GROUPS) => {
    world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setCollisionGroups(groups));
    world.step();
  };
  return { world, walker, step, fence, block };
}

beforeAll(async () => {
  await RAPIER.init();
  model = await readPerson("player", "m", true);
}, 20000);

describe("laju", () => {
  it("lari kencang lebih cepat dari lari biasa, dan jongkok lebih pelan dari berjalan", () => {
    const { walker, step } = yard();
    step({ ...RUN, sprint: true }, 4);
    expect(walker.speed).toBeCloseTo(WALK.sprint, 1);
    step({ ...AHEAD, sprint: true }, 3);
    expect(walker.speed).toBeCloseTo(WALK.walk, 1);
    step({ ...AHEAD, crouch: true }, 2);
    expect(walker.crouched).toBe(true);
    expect(walker.speed).toBeCloseTo(WALK.crouch, 1);
  });

  it("naik tangga lebih pelan, turun dengan laju biasa, dan tidak tersangkut", () => {
    const { walker, step, block } = yard();
    for (let i = 0; i < 12; i++) block(0, (i + 1) * 0.08, 2 + i * 0.3 + 5, 2, (i + 1) * 0.08, 5, GROUND_GROUPS);
    step(AHEAD, 1);
    let least = Infinity;
    let ground = 0;
    step(RUN, 2.6, () => {
      if (walker.current.y > 0.3 && walker.current.y < 1.7) least = Math.min(least, walker.speed);
      ground = Math.max(ground, walker.current.y);
    });
    expect(ground).toBeCloseTo(1.92, 1);
    expect(least).toBeGreaterThan(1.2);
    expect(least).toBeLessThan(WALK.run * 0.9);
  });
});

describe("tepi trotoar", () => {
  /** Trotoar di peta: selembar permukaan 14 cm di atas aspal, tanpa muka tegak, tepinya di z = 0. */
  const pavement = () => {
    const y = yard();
    const sheet = new Float32Array([-9, 0.14, 0, 9, 0.14, 0, 9, 0.14, 9, -9, 0.14, 9]);
    y.world.createCollider(RAPIER.ColliderDesc.trimesh(sheet, new Uint32Array([0, 1, 2, 0, 2, 3]), RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES).setCollisionGroups(GROUND_GROUPS));
    y.world.step();
    return y;
  };

  // Dulu badan yang bertumpu di bibir trotoar dianggap melayang: laju jatuhnya menumpuk dan menahan langkahnya.
  it("naik dari jarak, arah, dan laju berapa pun tanpa tersangkut atau tampak jatuh", () => {
    const { world, walker } = pavement();
    const failed: string[] = [];
    for (const back of [0.02, 0.06, 0.1, 0.14, 0.18, 0.22, 0.26, 0.4]) for (const heading of [-0.9, 0, 0.5]) for (const size of [0.45, 0.7, 1]) for (const facing of [heading, heading + 2.6]) {
      walker.place(0, 0, -back, facing);
      let fell = false;
      for (let i = 0; i < 240; i++) {
        walker.beforeStep(FIXED_DT, { ...STILL, y: size }, heading);
        world.step();
        walker.afterStep();
        fell ||= walker.airborne;
      }
      const { y, z } = walker.current;
      if (fell || z < 0.4 || Math.abs(y - 0.14) > 0.01) failed.push(`${back} m, arah ${heading}, laju ${size}, hadap ${facing}: z ${z.toFixed(2)}, y ${y.toFixed(3)}${fell ? ", jatuh" : ""}`);
    }
    expect(failed).toEqual([]);
  });

  it("turun pelan tidak tampak jatuh", () => {
    const { walker, step } = pavement();
    walker.place(0, 0.14, 0.5, Math.PI);
    let fell = false;
    for (let i = 0; i < 240; i++) step({ ...STILL, y: -0.45 }, FIXED_DT, () => (fell ||= walker.airborne));
    expect(walker.current.z).toBeLessThan(-0.5);
    expect(walker.current.y).toBeCloseTo(0, 2);
    expect(fell).toBe(false);
  });

  it("melompat ke tembok tidak dianggap menapak di udara", () => {
    const { walker, step, block } = yard();
    block(0, 2, 1.4, 4, 2, 1);
    let top = 0;
    step({ ...AHEAD, jump: true }, 0.7, () => {
      top = Math.max(top, walker.current.y);
      if (walker.current.y > 0.05) expect(walker.grounded).toBe(false);
    });
    expect(top).toBeGreaterThan(0.4);
  });

  it("menyusuri kerb tidak menaikinya", () => {
    const { walker, step } = pavement();
    walker.place(-3, 0, -0.3, Math.PI / 2);
    for (let i = 0; i < 180; i++) step({ ...STILL, x: -1, y: 0.1 }, FIXED_DT);
    expect(walker.current.x).toBeGreaterThan(0);
    expect(walker.current.y).toBeLessThan(0.02);
  });
});

describe("melangkahi pagar", () => {
  it.each([["pagar hidup sambil berjalan", 1.15, AHEAD, 1], ["teralis sambil berlari", 1.5, RUN, 0.45], ["pot rendah", 0.5, AHEAD, 1]] as const)("%s", (_, height, input, seconds) => {
    const { walker, step, fence } = yard();
    fence(3.2, height);
    let near = false;
    step(input, 4, () => (near ||= walker.overcome() !== null));
    // Tanpa melompat, pagarnya tetap menahan.
    expect(walker.current.z).toBeLessThan(3.2);
    expect(near).toBe(true);
    void seconds;
    let top = 0;
    step({ ...input, jump: true }, 0.1);
    expect(walker.vault).not.toBeNull();
    expect(walker.airborne).toBe(false);
    step({ ...input, jump: true }, 1.6, () => (top = Math.max(top, walker.current.y)));
    expect(walker.vault).toBeNull();
    expect(walker.current.z).toBeGreaterThan(3.7);
    expect(walker.current.y).toBeCloseTo(0, 1);
    expect(top).toBeLessThan(height);
  });

  it("menolak tembok tinggi, gedung, dan tempat mendarat yang terhalang", () => {
    for (const build of [
      (y: ReturnType<typeof yard>) => y.fence(1, 1.75),
      (y: ReturnType<typeof yard>) => y.block(0, 0.6, 4, 4, 0.6, 3),
      (y: ReturnType<typeof yard>) => (y.fence(1, 1), y.fence(1.6, 3)),
    ]) {
      const y = yard();
      build(y);
      y.step(AHEAD, 1.5);
      expect(y.walker.overcome()).toBeNull();
      y.step({ ...AHEAD, jump: true }, 1);
      expect(y.walker.vault).toBeNull();
      expect(y.walker.current.z).toBeLessThan(1);
    }
  });

  it("badan melewati pagar tanpa menembusnya dan tangannya menyentuh puncaknya", () => {
    const { walker, step, fence } = yard();
    fence(3, 1.15);
    step(AHEAD, 2.5);
    const rig = new PersonRig(model);
    const p = new THREE.Vector3();
    const at = (name: string) => p.setFromMatrixPosition(rig.bone(name).matrixWorld);
    let [hip, hold, lowest] = [Infinity, Infinity, Infinity];
    step({ ...AHEAD, jump: true }, 1.3, () => {
      const v = walker.vault;
      rig.move(FIXED_DT, walker.speed, walker.current, null);
      if (!v) return;
      vaultPose(rig, v, v.time / v.seconds);
      if (Math.abs(at("Pelvis").z - 3) < 0.13) hip = Math.min(hip, p.y);
      hold = Math.min(hold, at("RHand").distanceTo(new THREE.Vector3(v.hand.x, v.hand.y, v.hand.z)));
      for (const name of ["LToe0", "RToe0", "LFoot", "RFoot"]) if (Math.abs(at(name).z - 3) < 0.08) lowest = Math.min(lowest, p.y);
    });
    expect(hip).toBeGreaterThan(1.3);
    expect(hold).toBeLessThan(0.08);
    expect(lowest).toBeGreaterThan(1.12);
  });
});

describe("jongkok", () => {
  it("menurunkan kepala tanpa mengangkat telapak", () => {
    const rig = new PersonRig(model);
    const p = new THREE.Vector3();
    const measure = () => {
      for (let i = 0; i < 90; i++) rig.move(FIXED_DT, 0, { x: 0, y: 0, z: 0, yaw: 0 }, { ground: () => 0, turn: 0 });
      rig.root.updateMatrixWorld(true);
      return { head: p.setFromMatrixPosition(rig.bone("Head").matrixWorld).y, toe: p.setFromMatrixPosition(rig.bone("LToe0").matrixWorld).y };
    };
    const tall = measure();
    rig.crouch = 1;
    const low = measure();
    expect(tall.head - low.head).toBeGreaterThan(0.38);
    expect(Math.abs(low.toe - tall.toe)).toBeLessThan(0.02);
  });
});

describe("mulai, berhenti, dan berbalik", () => {
  it("cermin klip menukar kiri dan kanan tepat di bidang tengah badan", () => {
    const { scene, motions } = model;
    const twin = mirror(scene, motions.walkStart!, "uji");
    const pose = (clip: THREE.AnimationClip, time: number) => {
      const mixer = new THREE.AnimationMixer(scene);
      mixer.clipAction(clip).play().time = time;
      mixer.update(0);
      scene.updateMatrixWorld(true);
      const read = (name: string) => new THREE.Vector3().setFromMatrixPosition(scene.getObjectByName(name)!.matrixWorld);
      const out = Object.fromEntries(["LHand", "RHand", "LFoot", "RFoot", "LToe0", "RToe0", "Head"].map((n) => [n, read(n)]));
      mixer.stopAllAction();
      mixer.uncacheRoot(scene);
      return out;
    };
    for (const t of [0.05, 0.4, 0.7]) {
      const [a, b] = [pose(motions.walkStart!.clip, t), pose(twin.clip, t)];
      for (const [name, pair] of [["LHand", "RHand"], ["RFoot", "LFoot"], ["LToe0", "RToe0"], ["Head", "Head"]]) {
        const want = a[name].clone().setX(-a[name].x);
        expect(b[pair].distanceTo(want), `${name} pada ${t}`).toBeLessThan(0.02);
      }
    }
  });

  const quarter = Math.PI / 2;
  it.each<[string, string[], [number, WalkInput, number][], number?]>([
    ["berjalan", ["walkStart", "walkStop"], [[0.5, STILL, 0], [2.1, AHEAD, 0], [1.4, STILL, 0]]],
    ["berlari", ["runStart", "runStop"], [[0.5, STILL, 0], [2.3, RUN, 0], [1.6, STILL, 0]]],
    ["berhenti di langkah lain", ["walkStart", "walkStop"], [[0.5, STILL, 0], [1.75, AHEAD, 0], [1.4, STILL, 0]]],
    ["berputar seperempat lalu berjalan", ["turnLeft90"], [[0.5, STILL, 0], [1.8, AHEAD, quarter]]],
    // Awal langkah yang dulu membuat kakinya meluncur 37 cm sesudah berputar.
    ["berputar lalu berjalan dari awal langkah terburuk", ["turnLeft90"], [[0.5, STILL, 0], [1.8, AHEAD, quarter]], 0.8],
    ["berbalik lalu berjalan", ["turnRight180"], [[0.5, STILL, 0], [1.8, AHEAD, -Math.PI * 0.97]]],
  ])("%s memakai klipnya sendiri tanpa meluncur", (_, names, parts, start) => {
    const { world, walker } = yard();
    const chance = start === undefined ? null : vi.spyOn(Math, "random").mockReturnValue(start);
    const rig = new PersonRig(model);
    chance?.mockRestore();
    const used = new Set<string>();
    const [at, last] = [new THREE.Vector3(), [new THREE.Vector3(), new THREE.Vector3()]];
    let [slide, sink, jerk, first] = [0, 0, 0, true];
    const hip = new THREE.Vector3();
    const before = new THREE.Vector3();
    for (const [seconds, input, heading] of parts) for (let i = 0; i < seconds * 60; i++) {
      walker.beforeStep(FIXED_DT, input, heading);
      world.step();
      walker.afterStep();
      rig.move(FIXED_DT, walker.pace, walker.current, { ground: () => 0, turn: walker.turn, wish: walker.wish });
      if (rig.passage) used.add(rig.passage.replace(/(Start|Stop)R$/, "$1"));
      rig.root.updateMatrixWorld(true);
      ["LToe0", "RToe0"].forEach((bone, k) => {
        at.setFromMatrixPosition(rig.bone(bone).matrixWorld);
        sink = Math.max(sink, 0.006 - at.y);
        if (!first && at.y < 0.016) slide += Math.hypot(at.x - last[k].x, at.z - last[k].z);
        last[k].copy(at);
      });
      hip.setFromMatrixPosition(rig.bone("Pelvis").matrixWorld);
      if (!first) jerk = Math.max(jerk, Math.abs(hip.y - before.y));
      before.copy(hip);
      first = false;
    }
    for (const name of names) expect([...used]).toContain(name);
    expect(slide).toBeLessThan(0.22);
    expect(sink).toBeLessThan(0.025);
    // Panggul tidak melompat saat klip berganti, meter per frame.
    expect(jerk).toBeLessThan(0.03);
  });
});
