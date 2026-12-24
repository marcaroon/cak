export interface MeshArrays {
  position: Float32Array;
  /** Empat byte per vertex: arah, lalu nomor acak bangunannya (0..127). */
  normal: Int8Array;
  uv: Float32Array;
  /** RGB warna cat, A nomor lapisan texture array. */
  tint: Uint8Array;
  index: Uint32Array;
}

export type Rgb = readonly [number, number, number];
export const WHITE: Rgb = [255, 255, 255];

type V3 = readonly [number, number, number];

/** Pengumpul vertex sederhana untuk worker. */
export class MeshBuilder {
  private position: number[] = [];
  private normal: number[] = [];
  private uv: number[] = [];
  private tint: number[] = [];
  private index: number[] = [];
  /** Nomor acak 0..1 untuk vertex berikutnya, supaya tiap bangunan punya noda dan isi sendiri. */
  seed = 0;
  /** Benar untuk benda yang bisa terguling: alasnya ikut digambar karena suatu saat terlihat. */
  closed = false;

  get vertexCount(): number {
    return this.position.length / 3;
  }

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, color: Rgb, layer: number, shade = 1): number {
    this.position.push(x, y, z);
    this.normal.push(Math.round(nx * 127), Math.round(ny * 127), Math.round(nz * 127), Math.floor(this.seed * 127));
    this.uv.push(u, v);
    this.tint.push(color[0] * shade, color[1] * shade, color[2] * shade, layer);
    return this.position.length / 3 - 1;
  }

  triangle(a: number, b: number, c: number): void {
    this.index.push(a, b, c);
  }

  /** Empat titik berlawanan arah jarum jam dilihat dari depan. `shade` = [bawah, atas]. */
  quad(a: V3, b: V3, c: V3, d: V3, n: V3, uv: readonly [number, number, number, number], color: Rgb, layer: number, shade: readonly [number, number] = [1, 1]): void {
    const [u0, v0, u1, v1] = uv;
    const i = this.vertex(...a, ...n, u0, v0, color, layer, shade[0]);
    this.vertex(...b, ...n, u1, v0, color, layer, shade[0]);
    this.vertex(...c, ...n, u1, v1, color, layer, shade[1]);
    this.vertex(...d, ...n, u0, v1, color, layer, shade[1]);
    this.index.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  /** Balok terorientasi. (ax, az) sumbu panjang satuan; lebar tegak lurus terhadapnya. */
  box(cx: number, cy: number, cz: number, ax: number, az: number, hl: number, hy: number, hw: number, color: Rgb, layer: number, bottom = false): void {
    const wx = -az;
    const wz = ax;
    const p = (l: number, y: number, w: number): V3 => [cx + ax * hl * l + wx * hw * w, cy + hy * y, cz + az * hl * l + wz * hw * w];
    const side = (l0: number, w0: number, l1: number, w1: number, nx: number, nz: number, len: number) =>
      this.quad(p(l0, -1, w0), p(l1, -1, w1), p(l1, 1, w1), p(l0, 1, w0), [nx, 0, nz], [0, 0, len / 4, hy / 2], color, layer);
    side(-1, 1, 1, 1, wx, wz, hl * 2);
    side(1, -1, -1, -1, -wx, -wz, hl * 2);
    side(1, 1, 1, -1, ax, az, hw * 2);
    side(-1, -1, -1, 1, -ax, -az, hw * 2);
    this.quad(p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1), [0, 1, 0], [0, 0, hl / 2, hw / 2], color, layer);
    if (bottom || this.closed) this.quad(p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1), [0, -1, 0], [0, 0, hl / 2, hw / 2], color, layer, [0.6, 0.6]);
  }

  /** Tabung tegak dengan tutup atas. */
  cylinder(cx: number, y0: number, y1: number, cz: number, r: number, sides: number, color: Rgb, layer: number, cap = true): void {
    const ring = Array.from({ length: sides + 1 }, (_, i) => {
      const a = (i / sides) * Math.PI * 2;
      return [Math.cos(a), Math.sin(a)] as const;
    });
    const base = this.vertexCount;
    for (const [c, s] of ring) {
      this.vertex(cx + c * r, y0, cz + s * r, c, 0, s, 0.5, 0.5, color, layer, 0.85);
      this.vertex(cx + c * r, y1, cz + s * r, c, 0, s, 0.5, 0.5, color, layer);
    }
    for (let i = 0; i < sides; i++) {
      const a = base + i * 2;
      this.index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
    const lid = (y: number, up: 1 | -1) => {
      const centre = this.vertex(cx, y, cz, 0, up, 0, 0.5, 0.5, color, layer, up > 0 ? 1 : 0.7);
      for (const [c, s] of ring) this.vertex(cx + c * r, y, cz + s * r, 0, up, 0, 0.5, 0.5, color, layer, up > 0 ? 1 : 0.7);
      for (let i = 0; i < sides; i++) this.index.push(centre, centre + i + (up > 0 ? 2 : 1), centre + i + (up > 0 ? 1 : 2));
    };
    if (cap) lid(y1, 1);
    if (this.closed && r > 0.05) lid(y0, -1);
  }

  build(): MeshArrays {
    return {
      position: Float32Array.from(this.position),
      normal: Int8Array.from(this.normal),
      uv: Float32Array.from(this.uv),
      tint: Uint8Array.from(this.tint),
      index: Uint32Array.from(this.index),
    };
  }
}
