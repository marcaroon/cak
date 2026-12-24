import * as THREE from "three";
import { Acting, type ActingLibrary } from "./acting";
import type { Act } from "./acts";
import type { PersonModel } from "./models";
import type { Sex } from "./motion";
import { dyeable } from "./outfits";
import { PersonRig } from "./PersonRig";
import type { Carry } from "./routine";

/** Pose lengan untuk tiap barang, dan tangan yang memegangnya. */
const GRIP: Partial<Record<Carry, { act: Act; side: "armL" | "armR" }>> = {
  umbrella: { act: "umbrella", side: "armR" },
  cup: { act: "cup", side: "armR" },
  phone: { act: "call", side: "armR" },
};

/** Rangka warga: gerak dasar dari PersonRig, ditambah kegiatan dan barang bawaannya. */
export class CitizenRig extends PersonRig {
  acting: Acting | null = null;
  /** Barang di tangan yang perlu dipegang dengan pose tertentu. */
  burden: Carry | null = null;
  /** Seberapa jauh barangnya sudah terangkat, 0 sampai 1. */
  held = 0;
  /** Barang yang sedang tampil di tangan; berganti sesudah tangannya turun. */
  holding: Carry | null = null;
  private readonly clean: { bone: THREE.Object3D; pose: THREE.Quaternion }[] = [];
  private pace = 0;
  private clock = Math.random() * 20;

  readonly cloth: THREE.MeshStandardMaterial;
  private quiet = 0;

  constructor(model: PersonModel, look: number, prepare: (material: THREE.Material) => void) {
    super(model);
    let cloth: THREE.MeshStandardMaterial | null = null;
    this.root.traverse((o) => {
      if (!(o instanceof THREE.SkinnedMesh)) return;
      cloth ??= dyeable((o.material as THREE.MeshStandardMaterial).clone(), look);
      o.material = cloth;
    });
    this.cloth = cloth!;
    prepare(this.cloth);
  }

  /** Pasang pustaka gerak yang dimuat belakangan. */
  learn(library: ActingLibrary, sex: Sex): void {
    const bones = library.bones.map((name) => this.bone(name));
    const legs = this.bone("LCalf").position.length() + this.bone("LFoot").position.length();
    this.acting = new Acting(library, sex, legs, bones, this.bone("Pelvis"));
    for (const bone of bones) this.clean.push({ bone, pose: bone.quaternion.clone() });
  }

  override update(dt: number, speed: number): void {
    // Gerak dasar hanya menulis tulang yang berubah, jadi pose bersihnya dikembalikan dulu.
    for (const { bone, pose } of this.clean) bone.quaternion.copy(pose);
    super.update(dt, speed);
    const { acting } = this;
    if (!acting) return;
    for (const { bone, pose } of this.clean) pose.copy(bone.quaternion);
    this.clock += dt;
    this.quiet = Math.min(1, Math.max(0, this.quiet + (this.gesturing || this.airborne ? dt : -dt) * 4));
    this.pace += (Math.min(1, speed / 0.45) - this.pace) * (1 - Math.exp(-8 * dt));
    acting.apply(dt, this.pace < 0.02 ? 0 : this.pace, this.seated, this.quiet);
    const want = this.burden === this.holding && this.burden !== null;
    this.held = Math.min(1, Math.max(0, this.held + (want ? dt : -dt) * 2.4));
    if (this.held <= 0) this.holding = this.burden;
    const pose = this.holding && GRIP[this.holding];
    // Meneguk punya gerak tangannya sendiri.
    if (pose && this.held > 0 && acting.playing !== "sip") acting.hold(pose.act, pose.side, this.clock, this.held);
  }

  override dispose(): void {
    super.dispose();
    this.cloth.dispose();
  }

  /** Kosongkan untuk orang berikutnya yang memakai badan ini. */
  vacate(): void {
    this.acting?.reset();
    this.burden = this.holding = null;
    this.held = 0;
  }
}
