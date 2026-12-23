import * as THREE from "three";

export const GUIDE_AHEAD = 170;

/** Panah kuning berulang di aspal ke arah tujuan; memudar di kedua ujung. */
export class GuideLine {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor() {
    this.mesh = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
        uniforms: { uTime: { value: 0 } },
        vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: `uniform float uTime; varying vec2 vUv;
          void main() {
            float s = fract((vUv.y - abs(vUv.x - 0.5) * 1.5) / 4.0 - uTime * 0.55);
            float body = smoothstep(0.42, 0.46, s) * smoothstep(0.74, 0.7, s);
            float ends = smoothstep(5.0, 16.0, vUv.y) * smoothstep(${GUIDE_AHEAD}.0, ${GUIDE_AHEAD - 60}.0, vUv.y);
            gl_FragColor = vec4(1.0, 0.82, 0.13, body * ends * 0.72);
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  set time(seconds: number) {
    this.mesh.material.uniforms.uTime.value = seconds;
  }

  show(line: readonly (readonly number[])[]): void {
    const position: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    let d = 0;
    line.forEach(([x, z], i) => {
      const [px, pz] = line[Math.max(0, i - 1)];
      const [nx, nz] = line[Math.min(line.length - 1, i + 1)];
      if (i) d += Math.hypot(x - px, z - pz);
      const len = Math.hypot(nx - px, nz - pz) || 1;
      const ox = (-(nz - pz) / len) * 0.75;
      const oz = ((nx - px) / len) * 0.75;
      position.push(x + ox, 0.03, z + oz, x - ox, 0.03, z - oz);
      uv.push(0, d, 1, d);
      if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
    });
    this.mesh.geometry.dispose();
    const fresh = new THREE.BufferGeometry();
    fresh.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    fresh.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    fresh.setIndex(index);
    this.mesh.geometry = fresh;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
