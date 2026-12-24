import * as THREE from "three";
import type { GameSession } from "../core/GameSession";
import { CITIZENS, disposePerson, loadPerson, type PersonModel } from "../people/models";
import type { MotionLibrary } from "../people/motion";
import { measureStance, PersonRig } from "../people/PersonRig";
import type { ArmUse, PhoneUse } from "../people/Pedestrians";
import { rage } from "../people/rage";
import { Tumble } from "../people/Tumble";
import type { Visibility } from "../world/Visibility";
import type { PhoneView } from "./PhoneView";

/** Di luar jarak ini animasi cukup dihitung setiap frame kedua. */
const FULL_RATE = 30;
const SHADOW_RANGE = 32;
/** Ponsel terlalu kecil untuk dilihat dari luar jarak ini. */
const PHONE_RANGE = 26;
/** Telapak kaki dan arah pandang dihitung hanya untuk warga sedekat ini. */
const FOOTED = { on: 18, off: 21 };

/** Menampilkan warga dari `session.people`. Model diunduh bertahap setelah permainan berjalan. */
export class CrowdView {
  readonly group = new THREE.Group();
  shadows = true;
  /** Dipanggil sekali untuk tiap model yang selesai dimuat. */
  prepare: (person: THREE.Object3D) => void = () => undefined;
  /** Menyiapkan shader dan tekstur di balik layar sebelum orangnya muncul. */
  rehearse: (person: THREE.Object3D) => Promise<void> = () => Promise.resolve();
  private readonly models: PersonModel[] = [];
  private readonly rigs = new Map<number, { rig: PersonRig; look: number; close: boolean; phone: PhoneUse; lift: number; arms: ArmUse; clock: number; raise: number }>();
  private readonly tumble = new Tumble();
  private readonly spare: PersonRig[][] = CITIZENS.map(() => []);
  private frame = 0;
  private closed = false;
  private readonly footed = { ground: (x: number, z: number) => this.session.player.ground(x, z, this.above), turn: 0 };
  private above = 0;

  constructor(private readonly session: GameSession, private readonly motions: MotionLibrary, private readonly phones: PhoneView | null = null) {
    if (phones) this.group.add(phones.group);
  }

  async load(): Promise<void> {
    for (const { id, sex } of CITIZENS) {
      const model = await loadPerson(id, sex, this.motions, true);
      if (this.closed) {
        disposePerson(model);
        return;
      }
      this.prepare(model.scene);
      await this.rehearse(model.scene);
      if (this.closed) {
        disposePerson(model);
        return;
      }
      measureStance(model);
      this.models.push(model);
      if (sex === "m") this.session.people.sitters.push(this.models.length - 1);
      this.session.people.looks = this.models.length;
    }
  }

  /** Badan lepas dari kerumunan, misalnya penumpang yang sedang dibonceng. */
  person(look: number): PersonRig | null {
    return this.models[look] ? new PersonRig(this.models[look]) : null;
  }

  /** Badan warga ini bila sedang tergambar. */
  rigOf(id: number): PersonRig | null {
    const rig = this.rigs.get(id)?.rig;
    return rig?.root.parent ? rig : null;
  }

  update(dt: number, camera: THREE.Vector3, view: Visibility): void {
    this.frame++;
    const { list } = this.session.people;
    const seen = new Set<number>();
    this.phones?.begin();
    for (const c of list) {
      seen.add(c.id);
      let entry = this.rigs.get(c.id);
      if (!entry) {
        const rig = this.spare[c.look].pop() ?? new PersonRig(this.models[c.look]);
        rig.root.scale.setScalar(c.size);
        rig.seated = c.seated ? 1 : 0;
        this.group.add(rig.root);
        entry = { rig, look: c.look, close: false, phone: "scroll", lift: 0, arms: "point", clock: 0, raise: 0 };
        this.rigs.set(c.id, entry);
      }
      const { rig } = entry;
      if (c.gesture) {
        rig.play(c.gesture);
        c.gesture = null;
      }
      const far = Math.hypot(c.x - camera.x, c.z - camera.z);
      rig.shadow = this.shadows && far < SHADOW_RANGE;
      // Warga yang tertutup gedung tidak digambar dan tidak dianimasikan.
      rig.root.visible = far < 10 || view.disc(c.x, c.z, 0.8, c.y + 2.1);
      // Yang tak terlihat dilepas dari kota supaya tulangnya tidak ikut dihitung.
      if (rig.root.visible !== (rig.root.parent !== null)) {
        if (rig.root.visible) this.group.add(rig.root);
        else this.group.remove(rig.root);
      }
      entry.close = rig.root.visible && far < (entry.close ? FOOTED.off : FOOTED.on);
      rig.gaze = c.gaze;
      const sit = c.seated ? 1 : 0;
      rig.seated = Math.abs(rig.seated - sit) < 0.02 ? sit : rig.seated + (sit - rig.seated) * Math.min(1, dt * 5);
      const stoop = c.state === "rant" ? 0.07 : c.state === "stagger" ? -0.17 : 0;
      rig.stoop += (stoop - rig.stoop) * Math.min(1, dt * 9);
      rig.limp = c.limp;
      this.footed.turn = c.turn;
      this.above = c.y + 0.6;
      if (!rig.root.visible) rig.root.position.set(c.x, c.y, c.z);
      else if (c.fall) {
        // Klip dibekukan pada saat tertabrak, lalu badannya mengambil alih dalam sekejap.
        const weight = this.tumble.read(c, this.session.alpha);
        rig.move(c.state === "rise" ? dt : 0, 0, c, null);
        rig.drape(this.tumble.parts, this.tumble.feet, weight);
      } else if (far < FULL_RATE) rig.move(dt, c.speed, c, entry.close ? this.footed : null);
      else {
        rig.root.position.set(c.x, c.y, c.z);
        rig.root.rotation.y = c.yaw;
        if ((this.frame + c.id) % 2 === 0) rig.update(dt * 2, c.speed);
      }
      if (c.arms && (entry.raise < 0.05 || entry.arms === c.arms)) {
        if (entry.arms !== c.arms || entry.raise <= 0) entry.clock = 0;
        entry.arms = c.arms;
      }
      entry.clock += dt;
      entry.raise = Math.min(1, Math.max(0, entry.raise + (c.arms === entry.arms ? dt : -dt) * 5));
      if (rig.root.visible && entry.raise > 0 && far < FULL_RATE && !c.fall) rage(rig, entry.arms, c.target, c.yaw, entry.clock, entry.raise);
      const raise = c.phone !== null && far < PHONE_RANGE;
      if (c.phone && entry.lift < 0.05) entry.phone = c.phone;
      entry.lift = Math.min(1, Math.max(0, entry.lift + (raise && entry.phone === c.phone ? dt : -dt) * 1.8));
      if (rig.root.visible && entry.lift > 0) this.phones?.hold(rig, entry.phone, c.yaw, THREE.MathUtils.smoothstep(entry.lift, 0, 1));
    }
    this.phones?.end();
    for (const [id, { rig, look }] of this.rigs) {
      if (seen.has(id)) continue;
      this.group.remove(rig.root);
      this.spare[look].push(rig);
      this.rigs.delete(id);
    }
  }

  dispose(): void {
    this.closed = true;
    this.phones?.dispose();
    for (const { rig } of this.rigs.values()) rig.dispose();
    for (const list of this.spare) for (const rig of list) rig.dispose();
    for (const model of this.models) disposePerson(model);
  }
}
