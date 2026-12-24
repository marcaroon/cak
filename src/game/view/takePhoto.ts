import type * as THREE from "three";
import { notify } from "@/stores/gameStore";
import type { GameSession } from "../core/GameSession";
import { addPhoto } from "../progress/album";
import { useGame } from "@/stores/gameStore";

const WIDEST = 1280;

/** Simpan yang sedang terlihat lensa ponsel ke album di perangkat ini. */
export function takePhoto(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, session: GameSession): void {
  session.audio.clatter("plastic", 0.35);
  const { hud } = useGame.getState();
  // Isi kanvas hanya berlaku sampai peramban menggambar, jadi disalin saat ini juga.
  gl.render(scene, camera);
  const from = gl.domElement;
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, WIDEST / from.width);
  [canvas.width, canvas.height] = [Math.round(from.width * scale), Math.round(from.height * scale)];
  canvas.getContext("2d")!.drawImage(from, 0, 0, canvas.width, canvas.height);
  canvas.toBlob((blob) => {
    const saved = blob ? addPhoto({ at: Date.now(), place: hud.street, clock: hud.clock, blob }) : Promise.resolve(false);
    void saved.then((ok) => (ok ? notify("Tersimpan di album", "good") : notify("Foto gagal disimpan", "warn")));
  }, "image/jpeg", 0.88);
}
