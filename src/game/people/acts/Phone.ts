import * as THREE from "three";
import { useGame } from "@/stores/gameStore";
import type { GameSession } from "../../core/GameSession";
import { CameraProbe } from "../../core/CameraProbe";
import { wrapAngle } from "../Walker";
import type { SessionOptions } from "../../core/GameSession";
import type { Offer } from "./Act";

export type PhoneScreen = "off" | "home" | "camera" | "selfie";
/** Gaya swafoto, urutannya sama dengan yang dibaca `HeldView`. */
export const SELFIE_STYLES = ["santai", "dua jari", "melambai"] as const;

const EYE = 1.56;
const FOV = { camera: 50, selfie: 56 };
/** Letak lensa swafoto terhadap kepala: ke depan, ke kiri, naik. */
const ARM = { ahead: 0.64, left: 0.2, up: 0.1 };

/** Ponsel pemain: daftar kecil, kamera belakang, dan swafoto. */
export class Phone {
  screen: PhoneScreen = "off";
  style = 0;
  /** Diminta memotret; penampil mengambil gambarnya sesudah dunia digambar. */
  shutter = false;
  /** Letak lensa swafoto, untuk lengan dan arah mata. */
  readonly lens = new THREE.Vector3();
  /** Lama layar ini terbuka, detik. */
  time = 0;
  private readonly probe: CameraProbe;
  private readonly head = new THREE.Vector3();
  private readonly to = new THREE.Vector3();

  constructor(private readonly s: GameSession, options: SessionOptions) {
    this.probe = new CameraProbe(options.rapier, options.world);
  }

  /** Pemain sedang melihat lewat kamera ponselnya. */
  get framing(): boolean {
    return this.screen === "camera" || this.screen === "selfie";
  }

  show(screen: PhoneScreen): void {
    if (screen === this.screen) return;
    const { s } = this;
    // Dari kamera belakang, badan masih berputar ke arah pandang; lensa langsung menunggu di sana.
    const facing = this.screen === "camera" && s.player.mode === "foot" ? s.footCamera.yaw : s.player.pose.yaw;
    this.screen = screen;
    this.time = 0;
    this.shutter = false;
    s.input.clickActs = this.framing;
    // Swafoto berganti dalam satu potongan; memutar kamera setengah lingkaran membuat pusing.
    s.cutCamera(screen !== "selfie");
    if (screen === "selfie") s.footCamera.snap(s.player.pose, facing);
    useGame.setState({ phone: screen });
  }

  toggle(): void {
    this.show(this.screen === "off" ? "home" : "off");
  }

  /** Pilihan di daftar ponsel, dari atas. */
  pick(i: number): void {
    if (this.screen !== "home") return;
    if (i === 0) this.show("camera");
    else if (i === 1) this.show("selfie");
    else if (i === 2) {
      this.show("off");
      this.s.openAlbum();
    } else if (i === 3) {
      this.show("off");
      this.s.act("map");
    } else {
      this.show("off");
      this.s.act("work");
    }
  }

  offers(): Offer[] {
    if (!this.framing) return [];
    const selfie = this.screen === "selfie";
    const list: Offer[] = [
      { key: "E", text: "Jepret", run: () => (this.shutter = true) },
      { key: "Q", text: selfie ? "Kamera belakang" : "Swafoto", run: () => this.show(selfie ? "camera" : "selfie") },
    ];
    if (selfie) list.push({ key: "F", text: "Ganti gaya", run: () => (this.style = (this.style + 1) % SELFIE_STYLES.length) });
    list.push({ key: "P", text: "Simpan ponsel", run: () => this.show("off") });
    return list;
  }

  /** Letakkan kamera permainan di lensa ponsel. */
  aim(dt: number, camera: THREE.PerspectiveCamera, sunk: number): void {
    this.time += dt;
    const { head, to, lens, s } = this;
    const { pose } = s.player;
    const { yaw, pitch } = s.footCamera;
    head.set(pose.x, pose.y + EYE - sunk * 0.42, pose.z);
    if (this.screen === "camera") {
      const flat = Math.cos(pitch);
      to.set(head.x + Math.sin(yaw) * flat * 0.45, head.y - Math.sin(pitch) * 0.45, head.z + Math.cos(yaw) * flat * 0.45);
      const free = this.probe.free(head, to, 0.12, 0.05);
      camera.position.lerpVectors(head, to, free);
      to.sub(head).normalize().multiplyScalar(10).add(camera.position);
    } else {
      // Yang berdiri ikut berputar menghadap lensa; yang duduk hanya bisa menoleh.
      const turn = s.player.mode === "foot" ? yaw : pose.yaw + Math.min(0.6, Math.max(-0.6, wrapAngle(yaw - pose.yaw)));
      const [dx, dz] = [Math.sin(turn), Math.cos(turn)];
      const up = ARM.up + Math.min(0.3, Math.max(-0.35, pitch * 0.5));
      lens.set(head.x + dx * ARM.ahead + dz * ARM.left, head.y + up, head.z + dz * ARM.ahead - dx * ARM.left);
      const free = this.probe.free(head, lens, 0.05, 0.5);
      lens.lerpVectors(head, lens, free);
      camera.position.copy(lens);
      to.set(head.x - dz * 0.05, head.y + 0.02, head.z + dx * 0.05);
    }
    camera.up.set(0, 1, 0);
    camera.lookAt(to);
    const fov = FOV[this.screen === "selfie" ? "selfie" : "camera"];
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }
}
