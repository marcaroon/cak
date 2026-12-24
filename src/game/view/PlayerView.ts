import * as THREE from "three";
import type { GameSession } from "../core/GameSession";
import { reach } from "../people/limbIk";
import type { PersonModel } from "../people/models";
import { vaultPose } from "../people/acts/poses";
import { PersonRig, type Footed } from "../people/PersonRig";
import { FIXED_DT } from "../vehicle/config";
import type { CarModel } from "./CarModel";

/** Tinggi panggul di klip duduk, dari telapak kaki. */
const CHAIR_HIP = 0.59;
const LOOK_AFTER = 7;
/** Laju merendah dan berdiri lagi, bagian per detik. */
const CROUCH_RATE = 7;

/** Pemain di layar: berjalan, duduk memegang setir, dan peralihan di antaranya. */
export class PlayerView {
  rig: PersonRig;
  private still = 0;
  private idles = 0;
  private reaches = 0;
  private readonly seat = new THREE.Matrix4();
  private readonly seatPosition = new THREE.Vector3();
  private readonly seatTurn = new THREE.Quaternion();
  private readonly scale = new THREE.Vector3();
  private readonly goal = new THREE.Vector3();
  private readonly pole = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private worn: THREE.Object3D | null = null;
  private above = 0;
  private readonly footed: Footed;
  /** Benda di tangan pemain, dipasang sesudah rangkanya digerakkan. */
  hands: ((rig: PersonRig, dt: number) => void) | null = null;
  private readonly eyes = { x: 0, y: 0, z: 0 };

  constructor(model: PersonModel, session: GameSession) {
    this.footed = { ground: (x, z) => session.player.ground(x, z, this.above), turn: 0, wish: session.player.walker.wish };
    this.rig = new PersonRig(model);
    this.rig.shadow = true;
  }

  changeModel(model: PersonModel) {
    this.rig.dispose();
    this.rig = new PersonRig(model);
    this.rig.shadow = true;
  }

  /** Disembunyikan selama menu Karakter memperlihatkan calon penggantinya. */
  set visible(on: boolean) {
    this.rig.root.visible = on;
    if (this.worn) this.worn.visible = on;
  }

  update(dt: number, session: GameSession, car: CarModel): void {
    const { player } = session;
    const { rig } = this;
    const { pose, seated } = player;
    if (session.greeting !== null) {
      player.walker.face(session.greeting);
      session.greeting = null;
      rig.play("wave", 2.2);
    }
    const { acts } = session;
    if (acts.gesture) {
      rig.play(acts.gesture.name, acts.gesture.seconds);
      acts.gesture = null;
    }
    acts.motions = rig.model.motions;
    rig.script = acts.act?.script ?? null;
    if (player.reaches !== this.reaches) {
      this.reaches = player.reaches;
      rig.play("door", 0.75);
    }
    // Orang yang memegang ponsel, jajanan, atau bola tidak melihat sekeliling.
    const busy = acts.phone.screen !== "off" || !!acts.snack || !!acts.court?.holding;
    if (busy && this.still < 0) rig.stop();
    this.still = player.mode === "foot" && player.stride < 0.1 && !busy ? this.still + dt : 0;
    if (this.still > LOOK_AFTER) {
      this.still = -6;
      // Sesekali menepuk debu di baju, selebihnya melihat sekeliling.
      rig.play(this.idles++ % 3 === 2 ? "dust" : "look");
    }
    const { vault, crouched } = player.walker;
    const acting = player.mode === "act";
    rig.crouch += ((player.walking && crouched ? 1 : 0) - rig.crouch) * (1 - Math.exp(-CROUCH_RATE * dt));
    if (rig.crouch < 0.002) rig.crouch = 0;
    rig.seated = seated;
    rig.airborne = player.mode === "foot" && player.walker.airborne;
    this.footed.turn = player.walker.turn;
    this.above = pose.y + 0.6;
    rig.gaze = player.mode === "foot" || acting ? this.sight(session) : null;
    // Selama turun, naik, dan duduk, badan dipandu klip dan kursi.
    rig.move(dt, player.stride, pose, player.walking && !vault ? this.footed : null);
    if (vault) vaultPose(rig, vault, Math.min(1, Math.max(0, (vault.time - (1 - session.alpha) * FIXED_DT) / vault.seconds)));
    if (acting) {
      rig.root.updateMatrixWorld(true);
      acts.act?.pose(rig, dt);
      this.hands?.(rig, dt);
      this.wear(null);
      return;
    }
    if (seated > 0) {
      // Kursi ikut miring bersama bodi; berdiri selalu tegak.
      const { seat } = car.spec;
      car.root.updateMatrixWorld();
      this.seat.makeTranslation(seat.x, seat.y - CHAIR_HIP, seat.z).premultiply(car.frame.matrixWorld);
      this.seat.decompose(this.seatPosition, this.seatTurn, this.scale);
      const k = player.driving ? 1 : seated * seated;
      rig.root.position.y += (this.seatPosition.y - rig.root.position.y) * k;
      if (player.driving) rig.root.position.copy(this.seatPosition);
      rig.root.quaternion.slerp(this.seatTurn, k);
    }
    rig.root.updateMatrixWorld(true);
    if (seated > 0.02) this.hold(car, seated);
    if (player.walking) this.hands?.(rig, dt);
    this.wear(seated > 0.6 ? car.helmet : null);
  }

  /** Pemain memandang warga yang bisa disapa; saat diam ia mengikuti arah kamera. */
  private sight(session: GameSession): { x: number; y: number; z: number } | null {
    const { pose, stride } = session.player;
    const { eyes } = this;
    if (session.acts.phone.screen === "selfie") return session.acts.phone.lens;
    const near = session.people.companion(pose.x, pose.z, pose.yaw);
    if (near) return Object.assign(eyes, { x: near.x, y: near.y + 1.58, z: near.z });
    if (stride > 0.3) return null;
    const { view } = session.viewer;
    return Object.assign(eyes, { x: pose.x + Math.sin(view) * 12, y: pose.y + 1.6, z: pose.z + Math.cos(view) * 12 });
  }

  /** Helm hanya dipakai selama duduk di motor. */
  private wear(helmet: THREE.Object3D | null): void {
    if (helmet !== this.worn) {
      this.worn?.removeFromParent();
      this.worn = helmet;
      if (helmet) this.rig.root.parent?.add(helmet);
    }
    if (!helmet) return;
    const head = this.rig.bone("Head");
    head.updateWorldMatrix(true, false);
    helmet.quaternion.copy(this.rig.root.quaternion);
    helmet.rotateY(Math.PI);
    helmet.position.setFromMatrixPosition(head.matrixWorld);
    helmet.position.add(this.goal.set(0, 0.085, -0.02).applyQuaternion(helmet.quaternion));
  }

  /** Tangan ke setir atau stang, kaki ke pedal atau pijakan. */
  private hold(car: CarModel, seated: number): void {
    const { rig, goal, pole } = this;
    const { seat, bike, peg } = car.spec;
    const base = car.frame.matrixWorld;
    const k = seated * seated;
    const at = (x: number, y: number, z: number) => goal.set(x, y, z).applyMatrix4(base);
    const toward = (x: number, y: number, z: number) => pole.set(x, y, z).transformDirection(base);
    for (const [side, s] of [["L", 1], ["R", -1]] as const) {
      const grip = car.grip(s);
      const foot = peg ? at(s * peg.x, peg.y, peg.z) : at(seat.x + s * 0.11, seat.y - 0.14, seat.z + (s < 0 ? 0.76 : 0.68));
      reach(rig.bone(`${side}Thigh`), rig.bone(`${side}Calf`), rig.bone(`${side}Foot`), foot, bike ? toward(s * 0.35, 0.5, 1) : toward(s * 0.15, 1, 0.2), k);
      reach(rig.bone(`${side}UpperArm`), rig.bone(`${side}Forearm`), rig.bone(`${side}Hand`), grip.applyMatrix4(base), toward(s * 0.7, -1, -0.1), k);
    }
  }

  dispose(): void {
    this.rig.dispose();
  }
}
