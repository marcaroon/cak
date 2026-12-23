import * as THREE from "three";

const SIZE = 0.78;

/** Bayangan sentuh lembut di bawah kaki; satu draw call untuk semua orang. */
export class FootShadows {
  readonly mesh: THREE.InstancedMesh;
  private readonly at = new THREE.Matrix4();

  constructor(limit: number) {
    const geometry = new THREE.PlaneGeometry(SIZE, SIZE);
    geometry.rotateX(-Math.PI / 2);
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      vertexShader: "varying vec2 vUv; void main() { vUv = uv - 0.5; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }",
      fragmentShader: "varying vec2 vUv; void main() { float d = max(0.0, 1.0 - length(vUv) * 2.0); gl_FragColor = vec4(0.0, 0.0, 0.0, 0.62 * d * d * (3.0 - 2.0 * d)); }",
    });
    this.mesh = new THREE.InstancedMesh(geometry, material, limit);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.count = 0;
  }

  begin(): void {
    this.mesh.count = 0;
  }

  add(x: number, y: number, z: number): void {
    if (this.mesh.count >= this.mesh.instanceMatrix.count) return;
    this.mesh.setMatrixAt(this.mesh.count++, this.at.makeTranslation(x, y + 0.012, z));
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
