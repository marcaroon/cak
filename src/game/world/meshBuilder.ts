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

/**
 * Pengumpul vertex untuk worker. Satu chunk berisi sekitar 300 ribu vertex, jadi
 * datanya langsung ditulis ke larik berukuran tetap yang digandakan saat penuh.
 */
export class MeshBuilder {
  private position = new Float32Array(3 * 1024);
  private normal = new Int8Array(4 * 1024);
  private uv = new Float32Array(2 * 1024);
  private tint = new Uint8Array(4 * 1024);
  private index = new Uint32Array(6 * 1024);
  private small = new Uint8Array(2 * 1024);
  private vertices = 0;
  private indices = 0;
  /** Nomor acak 0..1 untuk vertex berikutnya, supaya tiap bangunan punya noda dan isi sendiri. */
  seed = 0;
  /** Benar untuk benda yang bisa terguling: alasnya ikut digambar karena suatu saat terlihat. */
  closed = false;
  /** Benar untuk benda kecil yang tidak perlu digambar dari jauh, lihat cells.ts. */
  fine = false;

  get vertexCount(): number {
    return this.vertices;
  }

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, color: Rgb, layer: number, shade = 1): number {
    const i = this.vertices++;
    if (i * 3 >= this.position.length) {
      this.position = doubled(this.position);
      this.normal = doubled(this.normal);
      this.uv = doubled(this.uv);
      this.tint = doubled(this.tint);
    }
    const { position, normal, uv, tint } = this;
    position[i * 3] = x;
    position[i * 3 + 1] = y;
    position[i * 3 + 2] = z;
    normal[i * 4] = Math.round(nx * 127);
    normal[i * 4 + 1] = Math.round(ny * 127);
    normal[i * 4 + 2] = Math.round(nz * 127);
    normal[i * 4 + 3] = Math.floor(this.seed * 127);
    uv[i * 2] = u;
    uv[i * 2 + 1] = v;
    tint[i * 4] = color[0] * shade;
    tint[i * 4 + 1] = color[1] * shade;
    tint[i * 4 + 2] = color[2] * shade;
    tint[i * 4 + 3] = layer;
    return i;
  }

  /** Satu angka per segitiga: 1 bila termasuk benda kecil. */
  get details(): Uint8Array {
    return this.small.subarray(0, this.indices / 3);
  }

  /** Semua yang digambar `draw` termasuk benda kecil. */
  detail(draw: () => void): void {
    const before = this.fine;
    this.fine = true;
    draw();
    this.fine = before;
  }

  triangle(a: number, b: number, c: number): void {
    if (this.indices + 3 > this.index.length) {
      this.index = doubled(this.index);
      this.small = doubled(this.small);
    }
    this.small[this.indices / 3] = this.fine ? 1 : 0;
    this.index[this.indices++] = a;
    this.index[this.indices++] = b;
    this.index[this.indices++] = c;
  }

  /** Empat titik berlawanan arah jarum jam dilihat dari depan. `shade` = [bawah, atas]. */
  quad(a: V3, b: V3, c: V3, d: V3, n: V3, uv: readonly [number, number, number, number], color: Rgb, layer: number, shade: readonly [number, number] = [1, 1]): void {
    const [u0, v0, u1, v1] = uv;
    const [nx, ny, nz] = n;
    const i = this.vertex(a[0], a[1], a[2], nx, ny, nz, u0, v0, color, layer, shade[0]);
    this.vertex(b[0], b[1], b[2], nx, ny, nz, u1, v0, color, layer, shade[0]);
    this.vertex(c[0], c[1], c[2], nx, ny, nz, u1, v1, color, layer, shade[1]);
    this.vertex(d[0], d[1], d[2], nx, ny, nz, u0, v1, color, layer, shade[1]);
    this.triangle(i, i + 1, i + 2);
    this.triangle(i, i + 2, i + 3);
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
      this.triangle(a, a + 1, a + 2);
      this.triangle(a + 2, a + 1, a + 3);
    }
    const lid = (y: number, up: 1 | -1) => {
      const centre = this.vertex(cx, y, cz, 0, up, 0, 0.5, 0.5, color, layer, up > 0 ? 1 : 0.7);
      for (const [c, s] of ring) this.vertex(cx + c * r, y, cz + s * r, 0, up, 0, 0.5, 0.5, color, layer, up > 0 ? 1 : 0.7);
      for (let i = 0; i < sides; i++) this.triangle(centre, centre + i + (up > 0 ? 2 : 1), centre + i + (up > 0 ? 1 : 2));
    };
    if (cap) lid(y1, 1);
    if (this.closed && r > 0.05) lid(y0, -1);
  }

  build(): MeshArrays {
    return {
      position: this.position.slice(0, this.vertices * 3),
      normal: this.normal.slice(0, this.vertices * 4),
      uv: this.uv.slice(0, this.vertices * 2),
      tint: this.tint.slice(0, this.vertices * 4),
      index: this.index.slice(0, this.indices),
    };
  }
}

function doubled<T extends Float32Array | Int8Array | Uint8Array | Uint32Array>(old: T): T {
  const next = new (old.constructor as new (length: number) => T)(old.length * 2);
  next.set(old);
  return next;
}
