import * as THREE from "three";
import type { GameSession } from "../core/GameSession";
import { CITIZENS, disposePerson, loadPerson, type PersonModel } from "../people/models";
import type { MotionLibrary } from "../people/motion";
import { PersonRig } from "../people/PersonRig";
import type { Visibility } from "../world/Visibility";

/** Di luar jarak ini animasi cukup dihitung setiap frame kedua. */
const FULL_RATE = 30;
const SHADOW_RANGE = 32;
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
  private readonly rigs = new Map<number, { rig: PersonRig; look: number; close: boolean }>();
  private readonly spare: PersonRig[][] = CITIZENS.map(() => []);
  private frame = 0;
  private closed = false;
  private readonly footed = { ground: (x: number, z: number) => this.session.player.ground(x, z, this.above), turn: 0 };
  private above = 0;

  constructor(private readonly session: GameSession, private readonly motions: MotionLibrary) {}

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
      this.models.push(model);
      if (sex === "m") this.session.people.sitters.push(this.models.length - 1);
      this.session.people.looks = this.models.length;
    }
  }

  /** Badan lepas dari kerumunan, misalnya penumpang yang sedang dibonceng. */
  person(look: number): PersonRig | null {
    return this.models[look] ? new PersonRig(this.models[look]) : null;
  }

  update(dt: number, camera: THREE.Vector3, view: Visibility): void {
    this.frame++;
    const { list } = this.session.people;
    const seen = new Set<number>();
    for (const c of list) {
      seen.add(c.id);
      let entry = this.rigs.get(c.id);
      if (!entry) {
        const rig = this.spare[c.look].pop() ?? new PersonRig(this.models[c.look]);
        rig.root.scale.setScalar(c.size);
        rig.seated = c.seated ? 1 : 0;
        this.group.add(rig.root);
        entry = { rig, look: c.look, close: false };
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
      entry.close = rig.root.visible && far < (entry.close ? FOOTED.off : FOOTED.on);
      rig.gaze = c.gaze;
      const sit = c.seated ? 1 : 0;
      rig.seated = Math.abs(rig.seated - sit) < 0.02 ? sit : rig.seated + (sit - rig.seated) * Math.min(1, dt * 5);
      this.footed.turn = c.turn;
      this.above = c.y + 0.6;
      if (!rig.root.visible) rig.root.position.set(c.x, c.y, c.z);
      else if (far < FULL_RATE) rig.move(dt, c.speed, c, entry.close ? this.footed : null);
      else {
        rig.root.position.set(c.x, c.y, c.z);
        rig.root.rotation.y = c.yaw;
        if ((this.frame + c.id) % 2 === 0) rig.update(dt * 2, c.speed);
      }
    }
    for (const [id, { rig, look }] of this.rigs) {
      if (seen.has(id)) continue;
      this.group.remove(rig.root);
      this.spare[look].push(rig);
      this.rigs.delete(id);
    }
  }

  dispose(): void {
    this.closed = true;
    for (const { rig } of this.rigs.values()) rig.dispose();
    for (const list of this.spare) for (const rig of list) rig.dispose();
    for (const model of this.models) disposePerson(model);
  }
}
