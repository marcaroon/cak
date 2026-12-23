import * as THREE from "three";
import type { GameSession } from "../core/GameSession";
import { reach } from "../people/limbIk";
import type { PersonRig } from "../people/PersonRig";
import type { VehicleSpec } from "../vehicle/config";
import type { CarModel } from "./CarModel";
import type { CrowdView } from "./CrowdView";
import { GUIDE_AHEAD, GuideLine } from "./GuideLine";

const PICKUP = new THREE.Color("#ffd021");
const DROP = new THREE.Color("#35d07f");
const RADIUS = 2.6;
/** Tinggi panggul di klip duduk, dari telapak kaki. */
const CHAIR_HIP = 0.59;

/** Tempat duduk penumpang: boncengan, kursi kiri depan, atau bangku bus. */
export function passengerSeat({ seat, bike, kind }: VehicleSpec): { x: number; y: number; z: number } {
  if (bike) return { x: 0, y: seat.y + 0.05, z: seat.z - 0.37 };
  return { x: -seat.x, y: seat.y, z: kind === "bus" ? seat.z - 1.7 : seat.z };
}

/** Penanda tujuan, panah di aspal, penumpang di kendaraan, dan tas antar di motor. */
export class JobView {
  readonly group = new THREE.Group();
  private readonly guide = new GuideLine();
  private readonly marker = new THREE.Group();
  private readonly ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly glow: THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial>;
  private readonly bag: THREE.Group;
  private rider: { rig: PersonRig; look: number; helmet: THREE.Object3D | null } | null = null;
  private wait = 0;
  private readonly seat = new THREE.Matrix4();
  private readonly turn = new THREE.Quaternion();
  private readonly scale = new THREE.Vector3();
  private readonly goal = new THREE.Vector3();
  private readonly pole = new THREE.Vector3();

  constructor(private readonly session: GameSession, private readonly crowd: CrowdView) {
    const ring = new THREE.RingGeometry(RADIUS - 0.16, RADIUS, 48);
    ring.rotateX(-Math.PI / 2);
    this.ring = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    this.ring.position.y = 0.04;
    const column = new THREE.CylinderGeometry(RADIUS, RADIUS, 2.4, 40, 1, true);
    column.translate(0, 1.2, 0);
    this.glow = new THREE.Mesh(
      column,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: { uColor: { value: new THREE.Color() }, uStrength: { value: 0.4 } },
        vertexShader: "varying float vUp; void main() { vUp = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: "uniform vec3 uColor; uniform float uStrength; varying float vUp; void main() { gl_FragColor = vec4(uColor, pow(1.0 - vUp, 2.2) * uStrength); }",
      }),
    );
    this.ring.renderOrder = 2;
    this.glow.renderOrder = 3;
    this.marker.add(this.ring, this.glow);
    this.bag = deliveryBag();
    this.group.add(this.guide.mesh, this.marker);
  }

  update(dt: number, time: number, gps: boolean, car: CarModel): void {
    const { jobs } = this.session;
    const target = jobs?.target ?? null;
    this.marker.visible = !!target;
    this.guide.mesh.visible = !!target && gps && !!jobs?.guide;
    if (jobs && target) {
      const color = jobs.phase === "deliver" ? DROP : PICKUP;
      this.marker.position.set(target.kerb.x, 0, target.kerb.z);
      const beat = 1 + Math.sin(time * 2.6) * 0.05;
      this.ring.scale.set(beat, 1, beat);
      this.ring.material.color.copy(color);
      this.glow.material.uniforms.uColor.value.copy(color);
      this.guide.time = time;
      this.wait -= dt;
      if (jobs.guide && this.wait <= 0) {
        this.wait = 0.15;
        this.guide.show(this.session.ahead(GUIDE_AHEAD));
      }
    }
    const loaded = jobs?.phase === "deliver" ? jobs.job : null;
    this.carry(!!loaded && loaded.kind === "food" && car.spec.bike, car);
    this.seatRider(dt, loaded?.kind === "ride" ? this.session.passenger : null, car);
  }

  private carry(on: boolean, car: CarModel): void {
    if (!on) {
      this.bag.removeFromParent();
      return;
    }
    if (this.bag.parent !== car.frame) car.frame.add(this.bag);
    const { seat } = car.spec;
    this.bag.position.set(0, seat.y - 0.06, seat.z - 0.47);
  }

  private seatRider(dt: number, look: number | null, car: CarModel): void {
    if (this.rider && this.rider.look !== look) {
      this.rider.rig.dispose();
      this.rider.helmet?.removeFromParent();
      this.rider = null;
    }
    if (look === null) return;
    if (!this.rider) {
      const rig = this.crowd.person(look);
      if (!rig) return;
      const helmet = car.spec.bike ? (car.helmet?.clone() ?? null) : null;
      this.group.add(rig.root);
      if (helmet) this.group.add(helmet);
      this.rider = { rig, look, helmet };
    }
    const { rig, helmet } = this.rider;
    const { spec } = car;
    const at = passengerSeat(spec);
    rig.seated = 1;
    rig.shadow = spec.bike;
    rig.update(dt, 0);
    car.root.updateMatrixWorld();
    const base = car.frame.matrixWorld;
    this.seat.makeTranslation(at.x, at.y - CHAIR_HIP, at.z).premultiply(base);
    this.seat.decompose(rig.root.position, this.turn, this.scale);
    rig.root.quaternion.copy(this.turn);
    rig.root.updateMatrixWorld(true);
    if (!spec.bike) return;
    const place = (x: number, y: number, z: number) => this.goal.set(x, y, z).applyMatrix4(base);
    const toward = (x: number, y: number, z: number) => this.pole.set(x, y, z).transformDirection(base);
    for (const [side, s] of [["L", 1], ["R", -1]] as const) {
      reach(rig.bone(`${side}Thigh`), rig.bone(`${side}Calf`), rig.bone(`${side}Foot`), place(s * 0.2, 0.36, at.z + 0.12), toward(s * 0.6, 0.4, 1), 1);
      reach(rig.bone(`${side}UpperArm`), rig.bone(`${side}Forearm`), rig.bone(`${side}Hand`), place(s * 0.17, at.y + 0.2, at.z + 0.27), toward(s, -0.6, -0.3), 1);
    }
    if (!helmet) return;
    const head = rig.bone("Head");
    head.updateWorldMatrix(true, false);
    helmet.quaternion.copy(rig.root.quaternion);
    helmet.rotateY(Math.PI);
    helmet.position.setFromMatrixPosition(head.matrixWorld);
    helmet.position.add(this.goal.set(0, 0.085, -0.02).applyQuaternion(helmet.quaternion));
  }

  /** Tas antar ikut menerima cahaya kota. */
  get props(): THREE.Object3D {
    return this.bag;
  }

  dispose(): void {
    this.rider?.rig.dispose();
    this.guide.dispose();
    this.ring.geometry.dispose();
    this.ring.material.dispose();
    this.glow.geometry.dispose();
    this.glow.material.dispose();
    this.bag.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
  }
}

/** Tas penahan panas berbentuk kotak dengan strip pemantul. */
function deliveryBag(): THREE.Group {
  const bag = new THREE.Group();
  const add = (w: number, h: number, d: number, y: number, color: string, glow = 0) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.7, emissive: color, emissiveIntensity: glow }));
    mesh.position.y = y;
    mesh.castShadow = true;
    bag.add(mesh);
  };
  add(0.44, 0.42, 0.4, 0.23, "#c8541f");
  add(0.45, 0.04, 0.41, 0.3, "#f1ede2", 0.12);
  add(0.46, 0.035, 0.42, 0.45, "#7c3212");
  return bag;
}
