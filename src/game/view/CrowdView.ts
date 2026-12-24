import * as THREE from "three";
import type { GameSession } from "../core/GameSession";
import type { ActingLibrary } from "../people/acting";
import { CitizenRig } from "../people/CitizenRig";
import type { HandSign } from "../people/citizen";
import { readGait } from "../people/gait";
import { CAST } from "../people/cast";
import { disposePerson, loadActing, loadPerson, type PersonModel } from "../people/models";
import type { MotionLibrary } from "../people/motion";
import { measureStance, PersonRig } from "../people/PersonRig";
import type { ArmUse, Citizen, PhoneUse } from "../people/Pedestrians";
import { dress, dyeable, wear } from "../people/outfits";
import { rage } from "../people/rage";
import { signal, signSide, sweep } from "../people/signs";
import { Tumble } from "../people/Tumble";
import type { Visibility } from "../world/Visibility";
import type { CarryView } from "./CarryView";
import type { PhoneView } from "./PhoneView";

/** Di luar jarak ini animasi cukup dihitung setiap frame kedua. */
const FULL_RATE = 30;
const SHADOW_RANGE = 32;
/** Ponsel terlalu kecil untuk dilihat dari luar jarak ini. */
const PHONE_RANGE = 26;
/** Telapak kaki dan arah pandang dihitung hanya untuk warga sedekat ini. */
const FOOTED = { on: 18, off: 21 };

/** Barang bawaan digambar sampai sejauh ini. */
const CARRY_RANGE = 60;
/** Gaya berjalan yang bergantian dipakai, supaya langkah orang tidak seragam. */
const STRIDES = ["walk2", "walk3", "walkSlow"] as const;
/** Badan cadangan yang disimpan untuk dipakai orang berikutnya. */
const SPARES = 26;

interface Body {
  rig: CitizenRig;
  key: number;
  close: boolean;
  phone: PhoneUse;
  lift: number;
  arms: ArmUse;
  clock: number;
  raise: number;
  sign: HandSign;
  side: "L" | "R";
  wave: number;
  open: number;
  sweep: number;
}

/** Menampilkan warga dari `session.people`. Model diunduh bertahap setelah permainan berjalan. */
export class CrowdView {
  readonly group = new THREE.Group();
  shadows = true;
  /** Dipanggil sekali untuk tiap model yang selesai dimuat. */
  prepare: (person: THREE.Object3D | THREE.Material) => void = () => undefined;
  /** Menyiapkan shader dan tekstur di balik layar sebelum orangnya muncul. */
  rehearse: (person: THREE.Object3D) => Promise<void> = () => Promise.resolve();
  private readonly models: PersonModel[] = [];
  /** Tiap model beserta ragam gaya berjalannya. */
  private readonly variants: PersonModel[][] = [];
  private acting: ActingLibrary | null = null;
  private readonly rigs = new Map<number, Body>();
  private readonly head = new THREE.Vector3();
  private readonly top = new THREE.Vector3();
  private readonly tumble = new Tumble();
  private readonly spare = new Map<number, CitizenRig[]>();
  private frame = 0;
  private closed = false;
  private readonly footed = { ground: (x: number, z: number) => this.session.player.ground(x, z, this.above), turn: 0 };
  private above = 0;

  constructor(private readonly session: GameSession, private readonly motions: MotionLibrary, private readonly phones: PhoneView | null = null, private readonly things: CarryView | null = null) {
    if (phones) this.group.add(phones.group);
    if (things) this.group.add(things.group);
  }

  async load(): Promise<void> {
    // Tanpa gerakan kegiatan pun warga tetap berjalan dan berdiri seperti biasa.
    this.acting = await loadActing().catch((error: unknown) => {
      console.warn("Gerakan warga tidak dimuat:", error);
      return null;
    });
    for (const [look, { id, sex }] of CAST.entries()) {
      const model = await loadPerson(id, sex, this.motions, true);
      if (this.closed) {
        disposePerson(model);
        return;
      }
      const { acting } = this;
      if (acting?.has(sex, "sit") && model.motions.sit) model.motions.sit = acting.motion(sex, "sit", this.legs(model)) ?? model.motions.sit;
      model.scene.traverse((o) => {
        if (o instanceof THREE.SkinnedMesh) dyeable(o.material as THREE.MeshStandardMaterial, look);
      });
      this.prepare(model.scene);
      await this.rehearse(model.scene);
      if (this.closed) {
        disposePerson(model);
        return;
      }
      measureStance(model);
      const styles = [model];
      for (const name of STRIDES) {
        const walk = acting?.motion(sex, name, this.legs(model));
        if (!walk) continue;
        // Satu ragam per frame, supaya tidak ada yang tersendat.
        await new Promise((done) => setTimeout(done, 0));
        const motions = { ...model.motions, walk };
        const style = { scene: model.scene, motions, gait: readGait(model.scene, motions), steps: model.steps };
        measureStance(style);
        styles.push(style);
      }
      if (this.closed) {
        disposePerson(model);
        return;
      }
      this.models.push(model);
      this.variants.push(styles);
      if (sex === "m" || acting?.has(sex, "sit")) this.session.people.sitters.push(this.models.length - 1);
      this.session.people.looks = this.models.length;
    }
  }

  private legs({ scene }: PersonModel): number {
    return scene.getObjectByName("LCalf")!.position.length() + scene.getObjectByName("LFoot")!.position.length();
  }

  /** Badan untuk warga baru: dari cadangan, atau dibuat. */
  private body(look: number, slow: boolean, id: number): Body {
    const styles = this.variants[look];
    const style = slow && styles.length > 3 ? 3 : id % Math.min(3, styles.length);
    const key = look * 8 + style;
    let rig = this.spare.get(key)?.pop();
    if (!rig) {
      rig = new CitizenRig(styles[style], look, this.prepare);
      if (this.acting) rig.learn(this.acting, CAST[look].sex);
    }
    return { rig, key, close: false, phone: "scroll", lift: 0, arms: "point", clock: 0, raise: 0, sign: "halt", side: "R", wave: 0, open: 0, sweep: 0 };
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
    if (this.things) this.things.shadows = this.shadows;
    this.things?.begin();
    for (const c of list) {
      seen.add(c.id);
      let entry = this.rigs.get(c.id);
      if (!entry) {
        entry = this.body(c.look, c.outfit === "sweeper" || c.carry === "shopping", c.id);
        const { rig } = entry;
        wear(rig.cloth, dress(c.outfit, c.id));
        rig.root.scale.setScalar(c.size);
        rig.seated = c.seated ? 1 : 0;
        this.group.add(rig.root);
        this.rigs.set(c.id, entry);
      }
      const { rig } = entry;
      if (c.gesture) {
        rig.play(c.gesture);
        c.gesture = null;
      }
      if (c.flourish) {
        rig.acting?.once(c.flourish);
        c.flourish = null;
      }
      const upset = c.fall !== null || c.arms !== null;
      rig.acting?.set(upset || c.phone ? null : c.act);
      rig.burden = upset ? null : c.brolly ? "umbrella" : c.carry;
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
      if (rig.root.visible && !c.fall && far < CARRY_RANGE) this.equip(c, entry, dt, far < FULL_RATE);
      const raise = c.phone !== null && far < PHONE_RANGE;
      if (c.phone && entry.lift < 0.05) entry.phone = c.phone;
      entry.lift = Math.min(1, Math.max(0, entry.lift + (raise && entry.phone === c.phone ? dt : -dt) * 1.8));
      if (rig.root.visible && entry.lift > 0) this.phones?.hold(rig, entry.phone, c.yaw, THREE.MathUtils.smoothstep(entry.lift, 0, 1));
    }
    this.phones?.end();
    this.things?.end();
    for (const [id, { rig, key }] of this.rigs) {
      if (seen.has(id)) continue;
      this.group.remove(rig.root);
      rig.vacate();
      this.rigs.delete(id);
      const shelf = this.spare.get(key) ?? [];
      let stored = 0;
      for (const list of this.spare.values()) stored += list.length;
      if (stored >= SPARES) rig.dispose();
      else this.spare.set(key, [...shelf, rig]);
    }
  }

  /** Aba-aba tangan dan barang bawaan; dipanggil sesudah rangkanya digerakkan. */
  private equip(c: Citizen, e: Body, dt: number, near: boolean): void {
    const { rig } = e;
    const { things } = this;
    const busy = rig.holding ? "R" : c.carry === "bag" || c.carry === "shopping" ? "L" : null;
    if (c.sign && (e.wave < 0.05 || e.sign === c.sign)) {
      if (e.wave <= 0) e.side = signSide(rig, c.target, c.yaw, busy);
      e.sign = c.sign;
    }
    e.wave = Math.min(1, Math.max(0, e.wave + (c.sign === e.sign ? dt : -dt) * 3.2));
    if (near && e.wave > 0) signal(rig, e.sign, e.side, c.target, c.yaw, e.clock, e.wave);
    if (!things) return;
    if (c.outfit === "koko" && CAST[c.look].sex === "m" && !CAST[c.look].capped) things.hat(rig, "peci");
    if (c.outfit === "sweeper" && !CAST[c.look].capped) things.hat(rig, "caping");
    e.open = Math.min(1, Math.max(0, e.open + (rig.holding === "umbrella" && rig.held > 0.8 ? dt : -dt) * 2.5));
    if (rig.holding === "umbrella" && rig.held > 0.3) things.umbrella(rig, c.id, c.yaw, e.open, THREE.MathUtils.smoothstep(rig.held, 0.3, 1));
    if (rig.holding === "cup" && rig.held > 0.5) things.cup(rig);
    if (rig.holding === "phone" && rig.held > 0.6) this.phones?.ear(rig, c.yaw);
    if (c.carry === "bag" || c.carry === "shopping") things.hang(rig, c.carry, c.id, c.yaw, Math.min(1, c.speed) * Math.sin(e.clock * 5.6) * 0.12);
    if (c.carry === "backpack") things.wear(rig, c.id);
    e.sweep = Math.min(1, Math.max(0, e.sweep + (c.carry === "broom" ? dt : -dt) * 2));
    if (c.carry === "broom") {
      sweep(rig, c.yaw, c.y, e.clock, e.sweep, this.head, this.top);
      things.broom(this.head, this.top);
    }
  }

  dispose(): void {
    this.closed = true;
    this.phones?.dispose();
    this.things?.dispose();
    for (const { rig } of this.rigs.values()) rig.dispose();
    for (const list of this.spare.values()) for (const rig of list) rig.dispose();
    for (const model of this.models) disposePerson(model);
  }
}
