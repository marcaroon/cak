import * as THREE from "three";
import type { GameSession } from "../core/GameSession";
import { hand, local } from "../people/acts/poses";
import type { SnackShape } from "../people/acts/snacks";
import type { PersonRig } from "../people/PersonRig";
import { PhoneView } from "./PhoneView";

const COLORS = { glass: "#cfdde0", china: "#efece4", wood: "#b98d57", paper: "#d8c49b", steel: "#a9adb0", straw: "#d8493c" };

/** Tangan pemain saat memegang ponsel, jajanan, dan bola basket. */
export class HeldView {
  readonly group = new THREE.Group();
  private readonly phone: PhoneView;
  private readonly shapes: Record<SnackShape, THREE.Group>;
  private readonly filling = new THREE.MeshStandardMaterial({ roughness: 0.6 });
  private readonly spoon: THREE.Mesh;
  private readonly made: (THREE.BufferGeometry | THREE.Material)[] = [];
  private scroll = 0;
  private selfie = 0;
  private aim = 0;
  private clock = 0;
  private readonly mouth = new THREE.Vector3();
  private readonly rest = new THREE.Vector3();
  private readonly at = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();

  constructor(private readonly session: GameSession, prepare: (o: THREE.Material | THREE.Object3D) => void) {
    this.phone = new PhoneView(1, prepare);
    const materials = Object.fromEntries(Object.entries(COLORS).map(([k, color]) => [k, new THREE.MeshStandardMaterial({ color, roughness: 0.45 })])) as Record<keyof typeof COLORS, THREE.MeshStandardMaterial>;
    this.made.push(this.filling, ...Object.values(materials));
    const part = (group: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      this.made.push(geometry);
      group.add(mesh);
      return mesh;
    };
    const [cup, bowl, stick, wrap] = [0, 0, 0, 0].map(() => new THREE.Group());
    part(cup, new THREE.CylinderGeometry(0.036, 0.028, 0.105, 14), this.filling);
    part(cup, new THREE.CylinderGeometry(0.038, 0.036, 0.022, 14), materials.glass, 0, 0.056);
    part(cup, new THREE.CylinderGeometry(0.004, 0.004, 0.17, 6), materials.straw, 0.012, 0.055, 0.005).rotation.z = -0.16;
    part(bowl, new THREE.CylinderGeometry(0.075, 0.036, 0.055, 18), materials.china);
    part(bowl, new THREE.CylinderGeometry(0.068, 0.068, 0.006, 18), this.filling, 0, 0.026);
    part(stick, new THREE.CylinderGeometry(0.0025, 0.0025, 0.2, 5), materials.wood);
    for (const y of [0.03, 0.058, 0.086]) part(stick, new THREE.SphereGeometry(0.017, 8, 6), this.filling, 0, y);
    part(wrap, new THREE.CylinderGeometry(0.036, 0.022, 0.08, 9), materials.paper);
    part(wrap, new THREE.SphereGeometry(0.032, 9, 7), this.filling, 0, 0.042);
    this.shapes = { cup, bowl, stick, wrap };
    this.spoon = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.004, 0.15), materials.steel);
    this.made.push(this.spoon.geometry);
    this.group.add(...Object.values(this.shapes), this.spoon, this.phone.group);
    prepare(this.group);
    for (const child of Object.values(this.shapes)) child.traverse((o) => (o.castShadow = true));
    this.begin();
  }

  begin(): void {
    this.phone.begin();
    for (const shape of Object.values(this.shapes)) shape.visible = false;
    this.spoon.visible = false;
  }

  end(): void {
    this.phone.end();
  }

  update(rig: PersonRig, dt: number): void {
    const { acts, player } = this.session;
    const { phone, snack, court } = acts;
    this.clock += dt;
    const toward = (from: number, on: boolean, rate = 7) => from + ((on ? 1 : 0) - from) * (1 - Math.exp(-rate * dt));
    this.scroll = toward(this.scroll, phone.screen === "home");
    this.selfie = toward(this.selfie, phone.screen === "selfie", 14);
    this.aim = toward(this.aim, !!court && (court.charge !== null || court.follow > 0), 16);
    if (this.scroll > 0.02) this.phone.hold(rig, "scroll", player.pose.yaw, this.scroll);
    if (this.selfie > 0.02) this.pose(rig, phone.style, phone.lens);
    if (snack && phone.screen === "off") this.eat(rig, snack.snack.shape, snack.snack.color, snack.weight, snack.lift);
    if (court && (court.holding || this.aim > 0.02)) this.ball(rig);
  }

  /** Tangan kiri memegang ponsel, tangan kanan bergaya. */
  private pose(rig: PersonRig, style: number, lens: THREE.Vector3): void {
    const { at, selfie } = this;
    // Pergelangan di luar bingkai, di kiri bawah lensa, supaya lengan tidak menutupi wajah.
    this.turn.copy(rig.root.quaternion);
    hand(rig, "L", at.copy(lens).add(this.offset(0.24, -0.24, -0.04)), selfie, [0.8, -1, 0]);
    if (style === 0) return;
    const wave = style === 2 ? Math.sin(this.clock * 7) * 0.05 : 0;
    hand(rig, "R", local(rig, -0.29 + wave, 1.52, 0.22, at), selfie, [0.7, -1, 0.1]);
    rig.clench(style === 1 ? "peace" : "open", selfie);
  }

  private eat(rig: PersonRig, shape: SnackShape, color: string, weight: number, lift: number): void {
    const { mouth, rest, at, turn } = this;
    this.filling.color.set(color);
    mouth.setFromMatrixPosition(rig.bone("Head").matrixWorld);
    turn.copy(rig.root.quaternion);
    const [dx, dz] = [Math.sin(this.session.player.pose.yaw), Math.cos(this.session.player.pose.yaw)];
    mouth.set(mouth.x + dx * 0.15, mouth.y + 0.035, mouth.z + dz * 0.15);
    const chest = rig.bone("Spine2").getWorldPosition(rest).y - rig.root.position.y;
    const item = this.shapes[shape];
    item.visible = weight > 0.4;
    if (shape === "bowl") {
      // Mangkuk di tangan kiri, sendok bolak-balik ke mulut.
      local(rig, 0.06, chest - 0.08, 0.33, item.position);
      item.quaternion.copy(turn);
      hand(rig, "L", at.copy(item.position).add(this.offset(0.05, -0.05, -0.03)), weight);
      this.spoon.position.copy(item.position).setY(item.position.y + 0.07).lerp(mouth, lift);
      this.spoon.quaternion.copy(turn);
      this.spoon.visible = item.visible;
      hand(rig, "R", at.copy(this.spoon.position).add(this.offset(-0.05, -0.03, -0.07 * (1 - lift))), weight, [0.8, -1, 0]);
      rig.clench("fist", weight * 0.7);
      return;
    }
    // Gelas dimiringkan ke mulut; tusukan dan bungkusan cukup didekatkan.
    const tall = shape === "stick" ? 0.07 : 0.05;
    local(rig, -0.14, chest - 0.1, 0.31, item.position).lerp(at.copy(mouth).setY(mouth.y - tall), lift);
    item.quaternion.copy(turn);
    item.rotateX(-(shape === "cup" ? 0.55 : 0.25) * lift);
    hand(rig, "R", at.copy(item.position).add(this.offset(-0.045, shape === "stick" ? -0.09 : -0.03, -0.045)), weight, [0.8, -1, 0]);
    rig.clench("fist", weight * 0.6);
  }

  private readonly shift = new THREE.Vector3();
  /** Selisih di ruang badan menjadi selisih dunia. */
  private offset(x: number, y: number, z: number): THREE.Vector3 {
    return this.shift.set(x, y, z).applyQuaternion(this.turn);
  }

  private ball(rig: PersonRig): void {
    const court = this.session.acts.court!;
    const { at, aim } = this;
    if (court.holding && court.charge === null) {
      const p = court.inHand();
      // Telapak mengikuti bola yang naik dan menunggunya saat bola di bawah.
      hand(rig, "R", local(rig, p.x - 0.01, Math.max(0.78, p.y + 0.13), p.z - 0.06, at), 1 - aim, [0.6, -0.4, -0.8]);
    }
    if (aim < 0.02) return;
    const p = court.charge !== null ? court.inHand() : { x: -0.06, y: 2.05, z: 0.36 };
    hand(rig, "R", local(rig, p.x - 0.1, p.y - 0.07, p.z - 0.05, at), aim, [0.6, -0.2, 0.8]);
    hand(rig, "L", local(rig, p.x + 0.12, p.y - 0.03, p.z - 0.02, at), aim, [0.6, -0.2, 0.8]);
  }

  dispose(): void {
    this.phone.dispose();
    for (const thing of this.made) thing.dispose();
  }
}
