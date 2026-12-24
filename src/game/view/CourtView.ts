import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { GameSession } from "../core/GameSession";
import { BALL, COURTS, RIM, type Court, type CourtPlace } from "../people/acts/Court";
import type { Visibility } from "../world/Visibility";

const COLOR = { floor: "#5d7d70", key: "#a4573f", line: "#e9ebe4", pole: "#5c6468", board: "#e8ebea", mark: "#c4472f", rim: "#d95a26" };
const LINE = 0.05;

/** Lantai, garis, tiang, papan, dan ring dalam satu bahan. Sumbu panjang lapangan searah +z. */
function build({ length, width }: CourtPlace): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, color: string, x = 0, y = 0, z = 0) => {
    const flat = (g.index ? g.toNonIndexed() : g).translate(x, y, z);
    const c = new THREE.Color(color);
    flat.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: flat.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3));
    parts.push(flat);
  };
  const plate = (w: number, l: number, color: string, x: number, y: number, z: number) => add(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2), color, x, y, z);
  const ring = (r: number, from: number, to: number, z: number) => add(new THREE.RingGeometry(r - LINE / 2, r + LINE / 2, 40, 1, from, to).rotateX(-Math.PI / 2), COLOR.line, 0, 0.012, z);
  const [w, l] = [width, length];
  plate(w + 2, l + 3, COLOR.floor, 0, 0, 0);
  for (const s of [-1, 1]) {
    plate(LINE, l, COLOR.line, (s * w) / 2, 0.012, 0);
    plate(w, LINE, COLOR.line, 0, 0.012, (s * l) / 2);
    // Daerah bersyarat dan garis lemparan bebas.
    plate(3.6, 5.8, COLOR.key, 0, 0.006, s * (l / 2 - 2.9));
    for (const x of [-1.8, 1.8]) plate(LINE, 5.8, COLOR.line, x, 0.012, s * (l / 2 - 2.9));
    plate(3.6, LINE, COLOR.line, 0, 0.012, s * (l / 2 - 5.8));
    ring(1.8, s > 0 ? 0 : Math.PI, Math.PI, s * (l / 2 - 5.8));
    const reach = Math.min(6.75, w / 2 - 0.6);
    ring(reach, s > 0 ? 0 : Math.PI, Math.PI, s * (l / 2 - RIM.inset));
    for (const x of [-reach, reach]) plate(LINE, RIM.inset, COLOR.line, x, 0.012, s * (l / 2 - RIM.inset / 2));
    const hoop = s * (l / 2 - RIM.inset);
    add(new THREE.CylinderGeometry(0.075, 0.09, 3.5, 10), COLOR.pole, 0, 1.75, hoop + s * RIM.pole);
    add(new THREE.BoxGeometry(0.09, 0.09, RIM.pole - RIM.board), COLOR.pole, 0, 3.4, hoop + (s * (RIM.pole + RIM.board)) / 2);
    add(new THREE.BoxGeometry(1.8, 1.06, 0.035), COLOR.board, 0, RIM.y + 0.38, hoop + s * RIM.board);
    // Kotak bidik di papan.
    const face = hoop + s * (RIM.board - 0.021);
    for (const [x, y, a, b] of [[0, 0.55, 0.62, 0.05], [0, 0.1, 0.62, 0.05], [-0.29, 0.325, 0.05, 0.45], [0.29, 0.325, 0.05, 0.45]]) add(new THREE.BoxGeometry(a, b, 0.006), COLOR.mark, x, RIM.y + y, face);
    add(new THREE.TorusGeometry(RIM.r, 0.018, 7, 22).rotateX(Math.PI / 2), COLOR.rim, 0, RIM.y, hoop);
    add(new THREE.BoxGeometry(0.12, 0.05, RIM.board - RIM.r), COLOR.rim, 0, RIM.y, hoop + (s * (RIM.board + RIM.r)) / 2);
    // Jaring: benang tipis yang bersilang dan menyempit ke bawah.
    for (let k = 0; k < 12; k++) for (const side of [-1, 1]) {
      const [a, b] = [(k / 12) * Math.PI * 2, ((k + side) / 12) * Math.PI * 2];
      const [from, to] = [new THREE.Vector3(Math.cos(a) * RIM.r, 0, Math.sin(a) * RIM.r), new THREE.Vector3(Math.cos(b) * 0.13, -0.42, Math.sin(b) * 0.13)];
      const thread = new THREE.CylinderGeometry(0.004, 0.004, from.distanceTo(to), 3);
      thread.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize()));
      add(thread, COLOR.line, (from.x + to.x) / 2, RIM.y - 0.21, hoop + (from.z + to.z) / 2);
    }
  }
  const merged = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  return merged;
}

/** Lapangan basket terdekat dan bolanya. */
export class CourtView {
  readonly group = new THREE.Group();
  private readonly field: THREE.Mesh;
  private readonly ball: THREE.Mesh;
  private shown: Court | null = null;
  private readonly spin = new THREE.Quaternion();
  private readonly axis = new THREE.Vector3();

  constructor(prepare: (o: THREE.Object3D) => void) {
    this.field = new THREE.Mesh(build(COURTS[0]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL, 20, 14), new THREE.MeshStandardMaterial({ color: "#c2622c", roughness: 0.75 }));
    this.field.castShadow = this.field.receiveShadow = this.ball.castShadow = true;
    this.group.add(this.field, this.ball);
    prepare(this.group);
    this.field.visible = this.ball.visible = false;
  }

  update(session: GameSession, view: Visibility): void {
    const { court } = session.acts;
    if (court && court !== this.shown) {
      this.field.geometry.dispose();
      this.field.geometry = build(court.place);
      this.field.position.set(court.place.x, court.floor + 0.02, court.place.z);
      this.field.rotation.y = court.place.yaw;
    }
    this.shown = court;
    this.field.visible = !!court && view.disc(court.place.x, court.place.z, court.place.length / 2 + 2, court.floor + 4);
    if (!court) {
      this.ball.visible = false;
      return;
    }
    const { previous: a, current: b } = court;
    if (court.holding) {
      const p = court.held(session.player.pose);
      this.ball.position.set(p.x, p.y, p.z);
    } else this.ball.position.set(a.x + (b.x - a.x) * session.alpha, a.y + (b.y - a.y) * session.alpha, a.z + (b.z - a.z) * session.alpha);
    const r = court.body.rotation();
    if (!court.holding) this.ball.quaternion.set(r.x, r.y, r.z, r.w);
    else this.ball.quaternion.premultiply(this.spin.setFromAxisAngle(this.axis.set(1, 0, 0), 0.05));
    this.ball.visible = view.disc(this.ball.position.x, this.ball.position.z, 0.4, this.ball.position.y + 0.3);
  }

  dispose(): void {
    for (const mesh of [this.field, this.ball]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
  }
}
