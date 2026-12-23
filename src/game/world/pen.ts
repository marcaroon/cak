import * as THREE from "three";

export const TINTED = 255;
export const PLAIN = 128;
export const GLASS = 0;

export function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Canvas warna dan canvas topeng yang digambar bersamaan. */
export class Pen {
  readonly color: CanvasRenderingContext2D;
  readonly mask: CanvasRenderingContext2D;
  readonly rnd: () => number;

  constructor(readonly size: number, seed: number) {
    const make = () => {
      const c = document.createElement("canvas");
      c.width = c.height = size;
      return c.getContext("2d", { willReadFrequently: true })!;
    };
    this.color = make();
    this.mask = make();
    this.rnd = random(seed);
  }

  /** Koordinat 0..1, y dari atas. */
  rect(x: number, y: number, w: number, h: number, color: string, mask = PLAIN): void {
    const s = this.size;
    this.color.fillStyle = color;
    this.color.fillRect(x * s, y * s, w * s, h * s);
    this.mask.fillStyle = `rgb(${mask},${mask},${mask})`;
    this.mask.fillRect(x * s, y * s, w * s, h * s);
  }

  path(points: [number, number][], color: string, mask = PLAIN): void {
    const s = this.size;
    for (const [ctx, style] of [[this.color, color], [this.mask, `rgb(${mask},${mask},${mask})`]] as const) {
      ctx.fillStyle = style;
      ctx.beginPath();
      points.forEach(([x, y], i) => (i ? ctx.lineTo(x * s, y * s) : ctx.moveTo(x * s, y * s)));
      ctx.fill();
    }
  }

  arch(x: number, y: number, w: number, h: number, color: string, mask = PLAIN): void {
    const s = this.size;
    for (const [ctx, style] of [[this.color, color], [this.mask, `rgb(${mask},${mask},${mask})`]] as const) {
      ctx.fillStyle = style;
      ctx.beginPath();
      ctx.moveTo(x * s, (y + h) * s);
      ctx.lineTo(x * s, (y + w / 2) * s);
      ctx.arc((x + w / 2) * s, (y + w / 2) * s, (w / 2) * s, Math.PI, 0);
      ctx.lineTo((x + w) * s, (y + h) * s);
      ctx.fill();
    }
  }

  /** Noda halus yang menyambung di tepi ubin. */
  blotches(count: number, r0: number, r1: number, colors: string[], alpha: number): void {
    const s = this.size;
    const c = this.color;
    for (let i = 0; i < count; i++) {
      const x = this.rnd() * s;
      const y = this.rnd() * s;
      const r = (r0 + this.rnd() * (r1 - r0)) * s;
      c.globalAlpha = alpha * (0.4 + this.rnd() * 0.6);
      const color = colors[Math.floor(this.rnd() * colors.length)];
      for (const ox of [-s, 0, s]) {
        for (const oy of [-s, 0, s]) {
          if (x + ox + r < 0 || x + ox - r > s || y + oy + r < 0 || y + oy - r > s) continue;
          const g = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
          g.addColorStop(0, color);
          // "transparent" berarti hitam bening dan meninggalkan lingkaran gelap; pakai warna yang sama.
          g.addColorStop(1, `${color}00`);
          c.fillStyle = g;
          c.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
        }
      }
    }
    c.globalAlpha = 1;
  }

  /** Bintik butiran per piksel. */
  grain(amount: number): void {
    const img = this.color.getImageData(0, 0, this.size, this.size);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = (this.rnd() + this.rnd() - 1) * amount;
      img.data[i] += n;
      img.data[i + 1] += n;
      img.data[i + 2] += n;
    }
    this.color.putImageData(img, 0, 0);
  }

  /** Salin ke lapisan array; baris dibalik karena v = 0 berada di bawah. */
  writeTo(target: Uint8Array, layer: number, alpha?: (i: number) => number): void {
    const s = this.size;
    const rgb = this.color.getImageData(0, 0, s, s).data;
    const a = this.mask.getImageData(0, 0, s, s).data;
    let o = layer * s * s * 4;
    for (let y = s - 1; y >= 0; y--) {
      for (let x = 0; x < s; x++) {
        const i = (y * s + x) * 4;
        target[o++] = rgb[i];
        target[o++] = rgb[i + 1];
        target[o++] = rgb[i + 2];
        target[o++] = alpha ? alpha(i) : a[i];
      }
    }
  }
}

export function arrayTexture(data: Uint8Array<ArrayBuffer>, size: number, layers: number, anisotropy: number): THREE.DataArrayTexture {
  const t = new THREE.DataArrayTexture(data, size, size, layers);
  t.format = THREE.RGBAFormat;
  t.type = THREE.UnsignedByteType;
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}

/**
 * Derau yang menyambung di tepinya, dipakai shader untuk noda, retak, dan lumut.
 * R dan G bergumpal besar, A sedang, B berbutir halus.
 */
export function createNoiseTexture(size = 256): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const channels: [cells: number, octaves: number][] = [[4, 6], [4, 6], [32, 3], [8, 5]];
  channels.forEach(([cells, octaves], c) => {
    const sum = new Float32Array(size * size);
    let total = 0;
    for (let o = 0; o < octaves; o++) {
      const n = cells * 2 ** o;
      const gain = 0.55 ** o;
      total += gain;
      const rnd = random(9000 + c * 100 + o);
      const lattice = Float32Array.from({ length: n * n }, rnd);
      for (let y = 0; y < size; y++) {
        const v = (y / size) * n;
        const [y0, fy] = [Math.floor(v), v - Math.floor(v)];
        const [r0, r1] = [(y0 % n) * n, ((y0 + 1) % n) * n];
        const sy = fy * fy * (3 - 2 * fy);
        for (let x = 0; x < size; x++) {
          const u = (x / size) * n;
          const x0 = Math.floor(u);
          const fx = u - x0;
          const sx = fx * fx * (3 - 2 * fx);
          const x1 = (x0 + 1) % n;
          const top = lattice[r0 + x0] + (lattice[r0 + x1] - lattice[r0 + x0]) * sx;
          const low = lattice[r1 + x0] + (lattice[r1 + x1] - lattice[r1 + x0]) * sx;
          sum[y * size + x] += (top + (low - top) * sy) * gain;
        }
      }
    }
    // Diregangkan sedikit karena jumlah beberapa oktaf berkumpul di tengah.
    for (let i = 0; i < sum.length; i++) data[i * 4 + c] = Math.min(255, Math.max(0, ((sum[i] / total - 0.5) * 1.5 + 0.5) * 255));
  });
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
