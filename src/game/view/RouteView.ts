import * as THREE from "three";
import type { Gate } from "../geo/mapTypes";
import type { GameSession } from "../core/GameSession";
import { GUIDE_AHEAD, GuideLine } from "./GuideLine";

const NEXT = new THREE.Color("#ffd021");
const LATER = new THREE.Color("#ffffff");
const FINISH = new THREE.Color("#35d07f");
const HEIGHT = 4.2;

function curtainMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color() }, uTime: { value: 0 }, uStrength: { value: 1 } },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform vec3 uColor; uniform float uTime; uniform float uStrength; varying vec2 vUv;
      void main() {
        float fade = pow(1.0 - vUv.y, 1.7);
        float edge = smoothstep(0.03, 0.0, abs(vUv.x - 0.5) - 0.47);
        float bars = 0.75 + 0.25 * sin(vUv.y * 22.0 - uTime * 4.0);
        gl_FragColor = vec4(uColor, fade * bars * uStrength * edge);
      }`,
  });
}

/** Gerbang tembus pandang untuk satu checkpoint. */
class GateView {
  readonly group = new THREE.Group();
  private readonly curtain: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly posts: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>[];

  constructor() {
    const plane = new THREE.PlaneGeometry(1, HEIGHT);
    plane.translate(0, HEIGHT / 2, 0);
    this.curtain = new THREE.Mesh(plane, curtainMaterial());
    this.curtain.renderOrder = 3;
    const post = new THREE.CylinderGeometry(0.09, 0.09, HEIGHT, 8);
    post.translate(0, HEIGHT / 2, 0);
    this.posts = [0, 1].map(() => new THREE.Mesh(post, new THREE.MeshBasicMaterial({ transparent: true })));
    this.group.add(this.curtain, ...this.posts);
  }

  set(gate: Gate | undefined, color: THREE.Color, strength: number, time: number): void {
    this.group.visible = !!gate;
    if (!gate) return;
    this.group.position.set(gate.x, 0, gate.z);
    this.group.rotation.y = Math.atan2(gate.dx, gate.dz);
    this.curtain.scale.x = gate.halfWidth * 2;
    this.posts.forEach((p, i) => {
      p.position.x = gate.halfWidth * (i ? 1 : -1);
      p.material.color.copy(color);
      p.material.opacity = Math.min(1, strength + 0.25);
    });
    const u = this.curtain.material.uniforms;
    u.uColor.value.copy(color);
    u.uTime.value = time;
    u.uStrength.value = strength * 0.62;
  }

  dispose(): void {
    this.curtain.geometry.dispose();
    this.curtain.material.dispose();
    this.posts[0].geometry.dispose();
    for (const p of this.posts) p.material.dispose();
  }
}

/** Gerbang checkpoint dan garis panduan di aspal. */
export class RouteView {
  readonly group = new THREE.Group();
  private readonly gates = [new GateView(), new GateView()];
  private readonly guide = new GuideLine();
  private wait = 0;

  constructor(private readonly session: GameSession) {
    this.group.add(this.guide.mesh, ...this.gates.map((g) => g.group));
  }

  update(dt: number, time: number, gps: boolean, active: boolean): void {
    const { trial, route } = this.session;
    this.group.visible = !!trial && active;
    if (!trial || !active) return;
    const pulse = 0.85 + Math.sin(time * 3) * 0.15;
    const last = trial.total - 1;
    this.gates[0].set(route.checkpoints[trial.next], trial.next === last ? FINISH : NEXT, pulse, time);
    this.gates[1].set(route.checkpoints[trial.next + 1], trial.next + 1 === last ? FINISH : LATER, 0.28, time);
    this.guide.mesh.visible = gps;
    this.guide.time = time;
    this.wait -= dt;
    if (!gps || this.wait > 0) return;
    this.wait = 0.15;
    this.rebuildGuide(trial.next);
  }

  private rebuildGuide(next: number): void {
    const { tracker, pose } = this.session;
    const { s } = tracker.locate(pose.x, pose.z, next);
    this.guide.show(tracker.slice(s, s + GUIDE_AHEAD));
  }

  dispose(): void {
    for (const g of this.gates) g.dispose();
    this.guide.dispose();
  }
}
