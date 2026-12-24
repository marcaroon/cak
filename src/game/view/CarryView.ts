import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { reach } from "../people/limbIk";
import { measureStance, type PersonRig } from "../people/PersonRig";

type Prop = "bag" | "shopping" | "backpack" | "umbrella" | "broom" | "cup" | "peci" | "caping";

const DARK = "#2b2b2d";
const BAGS = ["#5a3d28", "#1f2126", "#7a2f2f", "#2f4a5c", "#8a7a5c"];
const PACKS = ["#22324a", "#2a2c30", "#6b2a33", "#33502f", "#5a4a7a"];
const SACKS = ["#d9dde0", "#c9352f", "#2c2f33", "#3f79b5"];
const CANOPIES = ["#1d2a44", "#a3262c", "#1f5a46", "#2a2a2c", "#c28a1e", "#6a4a86"];

const pick = (list: readonly string[], id: number) => list[Math.floor(((id * 0.7548776662) % 1) * list.length)];

/** Warna dasar disimpan di titik; warna tiap barang mengalikan bagian yang putih. */
function tinted(geometry: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const plain = geometry.index ? geometry.toNonIndexed() : geometry;
  if (plain !== geometry) geometry.dispose();
  plain.deleteAttribute("uv");
  const c = new THREE.Color(color);
  const n = plain.attributes.position.count;
  plain.setAttribute("color", new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3));
  return plain;
}

function merged(...parts: [THREE.BufferGeometry, string][]): THREE.BufferGeometry {
  const list = parts.map(([g, color]) => tinted(g, color));
  const out = mergeGeometries(list);
  for (const g of list) g.dispose();
  return out;
}

const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/** Tas jinjing: titik nol di pegangannya. */
function bag(): THREE.BufferGeometry {
  const loop = (z: number) => new THREE.TorusGeometry(0.075, 0.008, 5, 10, Math.PI).scale(1, 1.35, 1).translate(0, -0.1, z);
  return merged([box(0.31, 0.23, 0.09, 0, -0.215), "#ffffff"], [box(0.316, 0.02, 0.096, 0, -0.105), "#c8c8c8"], [loop(0.032), "#b0b0b0"], [loop(-0.032), "#b0b0b0"]);
}

/** Kresek: mengembung di bawah dan mengerucut ke pegangannya. */
function shopping(): THREE.BufferGeometry {
  const body = new THREE.LatheGeometry([[0.004, -0.37], [0.075, -0.365], [0.115, -0.31], [0.12, -0.24], [0.085, -0.15], [0.035, -0.08], [0.012, -0.01]].map(([r, y]) => new THREE.Vector2(r, y)), 9).scale(1.15, 1, 0.72);
  return merged([body, "#ffffff"]);
}

/** Ransel: titik nol di tulang punggung atas, bagian belakangnya ke arah -z. */
function backpack(): THREE.BufferGeometry {
  const pack = new THREE.CapsuleGeometry(0.135, 0.17, 3, 10).scale(1.05, 1, 0.62).translate(0, -0.1, -0.21);
  const pocket = new THREE.CapsuleGeometry(0.09, 0.07, 2, 8).scale(1.05, 0.9, 0.5).translate(0, -0.17, -0.29);
  const strap = (s: number) => new THREE.TorusGeometry(0.125, 0.014, 4, 9, Math.PI * 1.05).scale(1.05, 1.05, 1.6).rotateY(-Math.PI / 2).rotateZ(s * 0.06).translate(s * 0.115, 0, -0.045);
  return merged([pack, "#ffffff"], [pocket, "#d2d2d2"], [strap(1), "#8a8a8a"], [strap(-1), "#8a8a8a"]);
}

/** Payung: titik nol di genggaman, gagang ke atas. */
function umbrella(): THREE.BufferGeometry {
  const ribs = 8;
  const rows: [number, number][] = [[0.004, 0.88], [0.2, 0.845], [0.38, 0.77], [0.52, 0.655]];
  const at = (r: number, k: number, y: number) => {
    const a = (k / (ribs * 2)) * Math.PI * 2;
    // Kain melengkung ke dalam di antara dua jari-jari.
    const slack = k % 2 ? 0.93 : 1;
    return [Math.cos(a) * r * slack, y + (k % 2 && r > 0.3 ? 0.018 : 0), Math.sin(a) * r * slack];
  };
  const points: number[] = [];
  for (let i = 0; i < rows.length - 1; i++) for (let k = 0; k < ribs * 2; k++) {
    const [a, b, c, d] = [at(rows[i][0], k, rows[i][1]), at(rows[i][0], k + 1, rows[i][1]), at(rows[i + 1][0], k, rows[i + 1][1]), at(rows[i + 1][0], k + 1, rows[i + 1][1])];
    points.push(...a, ...b, ...c, ...b, ...d, ...c);
  }
  const cloth = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  cloth.computeVertexNormals();
  const pole = new THREE.CylinderGeometry(0.006, 0.006, 0.95, 6).translate(0, 0.42, 0);
  const handle = new THREE.CylinderGeometry(0.014, 0.014, 0.12, 7);
  cloth.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((points.length / 3) * 2), 2));
  return merged([cloth, "#ffffff"], [pole, "#8d9094"], [handle, DARK]);
}

/** Sapu lidi bergagang: titik nol di tanah, gagang ke atas sepanjang 1,3 meter. */
function broom(): THREE.BufferGeometry {
  const lidi = new THREE.CylinderGeometry(0.022, 0.085, 0.44, 9).translate(0, 0.21, 0);
  const tie = new THREE.CylinderGeometry(0.03, 0.036, 0.05, 9).translate(0, 0.37, 0);
  const stick = new THREE.CylinderGeometry(0.012, 0.013, 0.95, 6).translate(0, 0.86, 0);
  return merged([lidi, "#6f5530"], [tie, "#a3262c"], [stick, "#a98a58"]);
}

/** Es teh dalam gelas plastik; titik nol di genggaman. */
function cup(): THREE.BufferGeometry {
  return merged(
    [new THREE.CylinderGeometry(0.04, 0.029, 0.1, 10).translate(0, 0.012, 0), "#a8622a"],
    [new THREE.CylinderGeometry(0.042, 0.042, 0.012, 10).translate(0, 0.068, 0), "#e8eef0"],
    [new THREE.CylinderGeometry(0.0035, 0.0035, 0.09, 5).rotateZ(0.18).translate(-0.008, 0.11, 0), "#d8433c"],
  );
}

/** Peci dan caping: titik nol di tulang kepala, puncaknya ke atas. */
const peci = () => merged([new THREE.CylinderGeometry(0.093, 0.099, 0.085, 16).scale(0.92, 1, 1.12).translate(0, 0.187, 0.012), "#151517"]);
const caping = () => merged([new THREE.ConeGeometry(0.27, 0.17, 18, 1, true).translate(0, 0.225, 0.012), "#c9a86a"], [new THREE.ConeGeometry(0.268, 0.168, 18, 1, true).scale(1, 1, 1).translate(0, 0.221, 0.012), "#8d7446"]);

interface Batch {
  mesh: THREE.InstancedMesh;
  count: number;
}

/** Barang yang dibawa warga. Satu gambar untuk tiap jenis barang, berapa pun pembawanya. */
export class CarryView {
  readonly group = new THREE.Group();
  private readonly batches: Record<Prop, Batch>;
  private readonly material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0, side: THREE.DoubleSide });
  private readonly matrix = new THREE.Matrix4();
  private readonly at = new THREE.Vector3();
  private readonly tip = new THREE.Vector3();
  private readonly goal = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly spin = new THREE.Quaternion();
  private readonly one = new THREE.Vector3(1, 1, 1);
  private readonly size = new THREE.Vector3();
  private readonly euler = new THREE.Euler(0, 0, 0, "YXZ");
  private readonly color = new THREE.Color();

  constructor(most: number, prepare: (material: THREE.Material) => void) {
    prepare(this.material);
    const make = { bag, shopping, backpack, umbrella, broom, cup, peci, caping };
    this.batches = Object.fromEntries(
      Object.entries(make).map(([name, build]) => {
        const mesh = new THREE.InstancedMesh(build(), this.material, most);
        mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(most * 3).fill(1), 3);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false;
        mesh.receiveShadow = true;
        this.group.add(mesh);
        return [name, { mesh, count: 0 }];
      }),
    ) as unknown as Record<Prop, Batch>;
    this.end();
  }

  set shadows(on: boolean) {
    for (const { mesh } of Object.values(this.batches)) mesh.castShadow = on;
  }

  begin(): void {
    for (const batch of Object.values(this.batches)) batch.count = 0;
  }

  end(): void {
    for (const batch of Object.values(this.batches)) {
      const { mesh, count } = batch;
      mesh.count = count;
      mesh.visible = count > 0;
      if (!count) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    }
  }

  /** Tas atau kresek yang tergantung di tangan kiri, sedikit berayun saat berjalan. */
  hang(rig: PersonRig, what: "bag" | "shopping", id: number, yaw: number, sway: number): void {
    this.palm(rig, "L");
    this.turn.setFromEuler(this.euler.set(sway, yaw + Math.PI / 2, 0));
    this.put(what, pick(what === "bag" ? BAGS : SACKS, id));
  }

  wear(rig: PersonRig, id: number): void {
    this.follow(rig, "Spine2");
    this.put("backpack", pick(PACKS, id));
  }

  hat(rig: PersonRig, what: "peci" | "caping"): void {
    this.follow(rig, "Head");
    this.put(what, "#ffffff");
  }

  /** Payung tegak di atas tangan kanan, condong sedikit ke depan; `open` 0 sampai 1. */
  umbrella(rig: PersonRig, id: number, yaw: number, open: number, lift: number): void {
    // Tangannya setinggi dada di depan bahu, supaya kainnya berada di atas kepala.
    const upper = rig.bone("RUpperArm");
    this.at.setFromMatrixPosition(upper.matrixWorld);
    this.goal.set(this.at.x + Math.sin(yaw) * 0.25 + Math.cos(yaw) * 0.05, this.at.y - 0.13, this.at.z + Math.cos(yaw) * 0.25 - Math.sin(yaw) * 0.05);
    this.up.set(-Math.cos(yaw) * 0.35, -1, Math.sin(yaw) * 0.35);
    reach(upper, rig.bone("RForearm"), rig.bone("RHand"), this.goal, this.up, lift);
    this.palm(rig, "R");
    // Gagangnya miring ke kepala supaya kainnya menaungi badan.
    this.tip.setFromMatrixPosition(rig.bone("Head").matrixWorld);
    this.up.set((this.tip.x - this.at.x) * 0.75, 0.9, (this.tip.z - this.at.z) * 0.75).normalize();
    this.turn.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, this.up).multiply(this.spin.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw));
    // Tepi kain tidak lebih rendah dari ubun-ubun, setinggi apa pun orangnya.
    const tall = Math.max(1, (this.tip.y + 0.27 - this.at.y) / 0.655);
    this.put("umbrella", pick(CANOPIES, id), this.size.set(0.12 + 0.95 * open, tall, 0.12 + 0.95 * open));
  }

  cup(rig: PersonRig): void {
    this.palm(rig, "R");
    // Tetap tegak selama tidak diminum.
    this.turn.identity();
    this.put("cup", "#ffffff");
  }

  broom(head: THREE.Vector3, top: THREE.Vector3): void {
    this.at.copy(head);
    this.turn.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, this.up.subVectors(top, head).normalize());
    this.put("broom", "#ffffff");
  }

  /** Titik genggam: di antara pergelangan dan pangkal jari. */
  private palm(rig: PersonRig, side: "L" | "R"): void {
    this.at.setFromMatrixPosition(rig.bone(`${side}Hand`).matrixWorld);
    this.tip.setFromMatrixPosition(rig.bone(`${side}Finger2`).matrixWorld);
    this.at.lerp(this.tip, 0.92);
  }

  /** Ikuti putaran tulang ini terhadap pose berdirinya. */
  private follow(rig: PersonRig, bone: string): void {
    const b = rig.bone(bone);
    this.at.setFromMatrixPosition(b.matrixWorld);
    b.getWorldQuaternion(this.turn).multiply(this.spin.copy(measureStance(rig.model).get(bone)!).invert());
  }

  private put(what: Prop, color: string, size = this.one): void {
    const batch = this.batches[what];
    const { mesh } = batch;
    if (batch.count >= mesh.instanceMatrix.count) return;
    mesh.setMatrixAt(batch.count, this.matrix.compose(this.at, this.turn, size));
    mesh.setColorAt(batch.count++, this.color.set(color));
  }

  dispose(): void {
    for (const { mesh } of Object.values(this.batches)) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.material.dispose();
  }
}
