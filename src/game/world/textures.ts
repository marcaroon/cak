import * as THREE from "three";
import { AD_LAYERS, FACADE, FACADE_LAYERS, SIGN_LAYERS, SIGNS_PER_LAYER, SURFACE, SURFACE_LAYERS } from "./layers";

/**
 * Semua tekstur dunia digambar saat runtime dengan canvas 2D, jadi tidak ada
 * berkas gambar yang perlu diunduh dan tidak ada lisensi pihak ketiga.
 *
 * Kanal alpha fasad: 1 = diwarnai cat gedung, 0,5 = warna asli, 0 = kaca.
 */
const TINTED = 255;
const PLAIN = 128;
const GLASS = 0;

function random(seed: number): () => number {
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
class Pen {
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

function arrayTexture(data: Uint8Array<ArrayBuffer>, size: number, layers: number, anisotropy: number): THREE.DataArrayTexture {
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

/** Alpha lapisan permukaan menyimpan kekasaran. */
export function createSurfaceTexture(anisotropy: number, size = 512): THREE.DataArrayTexture {
  const data = new Uint8Array(size * size * 4 * SURFACE_LAYERS);
  const layer = (index: number, roughness: number, draw: (p: Pen) => void) => {
    const p = new Pen(size, 100 + index);
    draw(p);
    p.writeTo(data, index, () => roughness * 255);
  };
  layer(SURFACE.asphalt, 0.9, (p) => {
    p.rect(0, 0, 1, 1, "#4b4c4e");
    p.blotches(60, 0.06, 0.25, ["#3b3c3f", "#5b5b5c", "#444548", "#605e5b"], 0.35);
    const c = p.color;
    // Tambalan dan retak rambut.
    for (let i = 0; i < 3; i++) {
      c.globalAlpha = 0.28;
      c.fillStyle = "#333437";
      c.fillRect(p.rnd() * size * 0.7, p.rnd() * size * 0.7, (0.08 + p.rnd() * 0.16) * size, (0.05 + p.rnd() * 0.12) * size);
    }
    c.globalAlpha = 0.4;
    c.strokeStyle = "#2c2d2f";
    c.lineWidth = 1;
    for (let i = 0; i < 9; i++) {
      let x = p.rnd() * size;
      let y = p.rnd() * size;
      let a = p.rnd() * 6.28;
      c.beginPath();
      c.moveTo(x, y);
      for (let k = 0; k < 14; k++) {
        a += (p.rnd() - 0.5) * 1.1;
        x += Math.cos(a) * 9;
        y += Math.sin(a) * 9;
        c.lineTo(x, y);
      }
      c.stroke();
    }
    c.globalAlpha = 1;
    p.grain(34);
  });
  layer(SURFACE.paving, 0.92, (p) => {
    p.rect(0, 0, 1, 1, "#7d7468");
    const n = 16;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n / 2; x++) {
        const v = 104 + p.rnd() * 34;
        const red = p.rnd() < 0.12 ? 22 : 0;
        p.color.fillStyle = `rgb(${v + red},${v - 6},${v - 16})`;
        const off = (y % 2) * 0.5;
        for (const wrap of [0, -1]) p.color.fillRect((((x + off) * 2) / n + wrap) * size + 1.5, (y / n) * size + 1.5, (2 / n) * size - 3, size / n - 3);
      }
    }
    p.blotches(20, 0.1, 0.3, ["#5b5348", "#93897a"], 0.22);
    p.grain(20);
  });
  layer(SURFACE.sidewalk, 0.88, (p) => {
    p.rect(0, 0, 1, 1, "#8b8780");
    const n = 10;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const v = 158 + p.rnd() * 22 - ((x + y) % 2) * 16;
        p.color.fillStyle = `rgb(${v},${v - 4},${v - 12})`;
        p.color.fillRect((x / n) * size + 1.5, (y / n) * size + 1.5, size / n - 3, size / n - 3);
      }
    }
    p.blotches(24, 0.08, 0.25, ["#6d675e", "#b8b2a6"], 0.2);
    p.grain(16);
  });
  layer(SURFACE.ground, 0.96, (p) => {
    p.rect(0, 0, 1, 1, "#97907f");
    p.blotches(70, 0.05, 0.28, ["#857c69", "#aba491", "#7d7768", "#a89c84", "#8f8a7c"], 0.5);
    p.blotches(16, 0.03, 0.09, ["#6f7a4e", "#66704a"], 0.5);
    p.grain(26);
  });
  layer(SURFACE.grass, 0.98, (p) => {
    p.rect(0, 0, 1, 1, "#5f7a3a");
    p.blotches(90, 0.03, 0.2, ["#4d6a2e", "#748f45", "#55702f", "#83934f"], 0.5);
    const c = p.color;
    for (let i = 0; i < 5200; i++) {
      const v = p.rnd();
      c.strokeStyle = v < 0.5 ? "rgba(58,84,34,.5)" : "rgba(138,160,82,.45)";
      const x = p.rnd() * size;
      const y = p.rnd() * size;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + (p.rnd() - 0.5) * 5, y - 3 - p.rnd() * 5);
      c.stroke();
    }
    p.grain(18);
  });
  layer(SURFACE.marking, 0.75, (p) => {
    p.rect(0, 0, 1, 1, "#dcdad2");
    p.blotches(40, 0.02, 0.12, ["#a9a7a0", "#8d8c88", "#eceae2"], 0.4);
    p.grain(30);
  });
  layer(SURFACE.kerb, 0.85, (p) => {
    p.rect(0, 0, 0.5, 1, "#dedcd4");
    p.rect(0.5, 0, 0.5, 1, "#2c2d2e");
    p.blotches(40, 0.03, 0.16, ["#8a867c", "#6c685f"], 0.35);
    p.grain(22);
  });
  layer(SURFACE.concrete, 0.9, (p) => {
    p.rect(0, 0, 1, 1, "#a7a298");
    p.blotches(50, 0.05, 0.25, ["#8d887d", "#b9b4a8", "#99948a"], 0.4);
    for (let i = 0; i < 4; i++) p.rect(0, i / 4, 1, 0.004, "#7d786e");
    p.grain(18);
  });
  return arrayTexture(data, size, SURFACE_LAYERS, anisotropy);
}

const SIGN_WORDS: [string, string, string, string?][] = [
  ["TOKO EMAS", "#8c1d18", "#ffd766"], ["RAWON", "#f4c531", "#7a1712", "nasi · soto · sate"], ["APOTEK", "#ffffff", "#1c7a45", "buka 24 jam"], ["BATIK", "#5a2e1b", "#f3dfb4", "grosir & eceran"],
  ["KOPI", "#26221f", "#f2e6cf", "seduh manual"], ["FOTOKOPI", "#1f4fa3", "#ffffff", "jilid · laminasi"], ["SOTO AYAM", "#f7ead0", "#b3261e", "khas Surabaya"], ["OPTIK", "#ffffff", "#0d5c8c"],
  ["RUJAK CINGUR", "#c62f22", "#fff3d0"], ["ELEKTRONIK", "#143b78", "#ffffff", "servis & suku cadang"], ["TOKO KAIN", "#7c2450", "#ffe9c9"], ["SALON", "#f6d4dc", "#8b2147"],
  ["LONTONG BALAP", "#2d6a3c", "#fff6d8"], ["BENGKEL", "#f2b51d", "#1d1d1d", "ban · oli · aki"], ["PENJAHIT", "#e9e3d4", "#3a2f28"], ["ROTI & KUE", "#f7e7c4", "#8a4a1d"],
  ["TOKO BUKU", "#23405e", "#f4efe2"], ["BAKSO", "#b81f1f", "#ffffff", "urat · halus"], ["KACAMATA", "#ffffff", "#24304a"], ["GADO-GADO", "#3f7a37", "#ffffff"],
  ["SEPATU & TAS", "#2b2b2f", "#ffffff"], ["JAM TANGAN", "#0f3b3a", "#f0d9a0"], ["TAHU TEK", "#f0c02a", "#23201b"], ["WARUNG", "#1d6b8f", "#ffffff", "es · kopi · mi"],
  ["PERCETAKAN", "#e5e8ea", "#a3231c"], ["ALAT TULIS", "#f6f1e4", "#1a4d8f"], ["SATE KLOPO", "#7a1d16", "#ffe6b0"], ["MEBEL", "#5b4632", "#f5ead7"],
  ["KAFE", "#e8dcc6", "#3a2a1f", "lantai 2"], ["ES KRIM", "#fdf3e7", "#c4476a"], ["LUMPIA", "#d9471f", "#fff4d6"], ["KANTOR POS KILAT", "#ffffff", "#d06216"],
];

export function createFacadeTexture(anisotropy: number, size = 256): THREE.DataArrayTexture {
  const data = new Uint8Array(size * size * 4 * FACADE_LAYERS);
  const layer = (index: number, draw: (p: Pen) => void, grain = 9) => {
    const p = new Pen(size, 700 + index);
    draw(p);
    p.grain(grain);
    p.writeTo(data, index);
  };
  const wall = (p: Pen, stain = 0.2) => {
    p.rect(0, 0, 1, 1, "#ebe8e1", TINTED);
    p.blotches(14, 0.15, 0.45, ["#dcd8cc", "#f8f6f1", "#d6d1c5"], stain);
  };
  /** Kusen, kaca berpalang, dan bayangan ambang. */
  const windowAt = (p: Pen, x: number, y: number, w: number, h: number, cols: number, rows: number, frame = "#f1eee6") => {
    p.rect(x - 0.02, y - 0.02, w + 0.04, h + 0.04, frame, PLAIN);
    const gap = 0.014;
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const cw = (w - gap * (cols - 1)) / cols;
        const ch = (h - gap * (rows - 1)) / rows;
        const v = 34 + Math.floor(p.rnd() * 26);
        p.rect(x + i * (cw + gap), y + j * (ch + gap), cw, ch, `rgb(${v},${v + 9},${v + 14})`, GLASS);
      }
    }
    p.rect(x, y, w, 0.022, "#1c2022", 40);
    p.rect(x - 0.045, y + h + 0.02, w + 0.09, 0.03, "#dcd7cb", PLAIN);
    p.rect(x - 0.045, y + h + 0.05, w + 0.09, 0.016, "#9b958a", TINTED);
  };
  const slats = (p: Pen, x: number, y: number, w: number, h: number, light: string, dark: string, mask: number) => {
    const n = Math.round(h * 34);
    for (let i = 0; i < n; i++) {
      p.rect(x, y + (i / n) * h, w, h / n, light, mask);
      p.rect(x, y + ((i + 0.68) / n) * h, w, (h / n) * 0.32, dark, mask);
    }
  };

  layer(FACADE.blank, (p) => {
    p.rect(0, 0, 1, 1, "#ebe8e1", TINTED);
    p.blotches(18, 0.15, 0.5, ["#dedacf", "#f5f2ec", "#d8d3c8"], 0.35);
  });
  layer(FACADE.roofFlat, (p) => {
    p.rect(0, 0, 1, 1, "#8e8b84");
    p.blotches(40, 0.08, 0.35, ["#6f6c66", "#a5a29a", "#7f7b73"], 0.5);
  });
  layer(FACADE.roofTile, (p) => {
    p.rect(0, 0, 1, 1, "#ffffff", TINTED);
    const n = 8;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const v = 196 + p.rnd() * 50;
        p.rect(x / n, y / n, 1 / n, 1 / n, `rgb(${v},${v},${v})`, TINTED);
        const g = p.color.createLinearGradient((x / n) * size, 0, ((x + 1) / n) * size, 0);
        g.addColorStop(0, "rgba(0,0,0,.42)");
        g.addColorStop(0.35, "rgba(255,255,255,.12)");
        g.addColorStop(1, "rgba(0,0,0,.3)");
        p.color.fillStyle = g;
        p.color.fillRect((x / n) * size, (y / n) * size, size / n, size / n);
      }
      p.color.fillStyle = "rgba(0,0,0,.42)";
      p.color.fillRect(0, ((y + 0.84) / n) * size, size, (0.16 / n) * size);
    }
  });
  layer(FACADE.roofMetal, (p) => {
    p.rect(0, 0, 1, 1, "#9c9a94");
    for (let i = 0; i < 32; i++) p.rect(i / 32, 0, 1 / 64, 1, i % 2 ? "#7f7d78" : "#b3b1aa");
    p.blotches(26, 0.06, 0.3, ["#8a5b3e", "#7a7770", "#a9643f"], 0.3);
  });

  const shopFrame = (p: Pen) => {
    wall(p);
    p.rect(0, 0, 1, 0.06, "#d8d3c7", TINTED);
    p.rect(0, 0.93, 1, 0.07, "#7d766a", PLAIN);
  };
  layer(FACADE.shutterGrey, (p) => {
    shopFrame(p);
    slats(p, 0.07, 0.12, 0.86, 0.85, "#a9adad", "#7b8080", PLAIN);
    p.rect(0.07, 0.94, 0.86, 0.03, "#5d6262");
  });
  layer(FACADE.shutterColor, (p) => {
    p.rect(0, 0, 1, 1, "#d9d4c8", PLAIN);
    slats(p, 0.06, 0.1, 0.88, 0.87, "#f2f2f2", "#b4b4b4", TINTED);
    p.rect(0.48, 0.1, 0.03, 0.87, "#8d8d8d", TINTED);
  });
  layer(FACADE.shopGlass, (p) => {
    shopFrame(p);
    p.rect(0.05, 0.1, 0.9, 0.86, "#3a3f42");
    p.rect(0.07, 0.12, 0.42, 0.7, "#2f3a40", GLASS);
    p.rect(0.51, 0.12, 0.2, 0.82, "#35434a", GLASS);
    p.rect(0.73, 0.12, 0.2, 0.82, "#2c383e", GLASS);
    p.rect(0.07, 0.82, 0.42, 0.13, "#77706a");
    p.rect(0.1, 0.22, 0.34, 0.09, "#e8e3d3", 90);
    p.rect(0.13, 0.62, 0.08, 0.18, "#a2563f", 70);
    p.rect(0.24, 0.55, 0.07, 0.25, "#c9b27a", 70);
    p.rect(0.35, 0.6, 0.09, 0.2, "#5d7b86", 70);
    p.rect(0.69, 0.5, 0.012, 0.12, "#d6d6d6");
  });
  layer(FACADE.warung, (p) => {
    shopFrame(p);
    p.rect(0.06, 0.1, 0.88, 0.87, "#1d1916");
    for (let j = 0; j < 4; j++) {
      const y = 0.2 + j * 0.14;
      p.rect(0.08, y + 0.1, 0.84, 0.012, "#6e5a44");
      let x = 0.09;
      while (x < 0.88) {
        const w = 0.018 + p.rnd() * 0.04;
        const h = 0.045 + p.rnd() * 0.05;
        const hue = Math.floor(p.rnd() * 360);
        p.rect(x, y + 0.1 - h, w, h, `hsl(${hue},${38 + p.rnd() * 32}%,${30 + p.rnd() * 26}%)`);
        x += w + 0.006;
      }
    }
    p.rect(0.08, 0.78, 0.6, 0.19, "#8f5f38");
    p.rect(0.08, 0.76, 0.62, 0.025, "#c9a46f");
    p.rect(0.42, 0.12, 0.16, 0.02, "#fff6d6");
  });
  layer(FACADE.shutterHalf, (p) => {
    shopFrame(p);
    p.rect(0.06, 0.1, 0.88, 0.87, "#211d1a");
    slats(p, 0.06, 0.1, 0.88, 0.3, "#8fa3aa", "#66777d", PLAIN);
    for (let i = 0; i < 11; i++) {
      const hue = [12, 38, 205, 95, 340][Math.floor(p.rnd() * 5)];
      const h = 0.1 + p.rnd() * 0.24;
      p.rect(0.08 + i * 0.077, 0.96 - h, 0.066, h, `hsl(${hue},${35 + p.rnd() * 25}%,${32 + p.rnd() * 25}%)`);
    }
  });
  layer(FACADE.houseDoor, (p) => {
    wall(p);
    windowAt(p, 0.1, 0.3, 0.34, 0.36, 2, 2, "#6d4a32");
    p.rect(0.56, 0.24, 0.32, 0.72, "#d6cfbf");
    p.rect(0.585, 0.265, 0.27, 0.7, "#6b4329");
    p.rect(0.61, 0.32, 0.1, 0.26, "#523220");
    p.rect(0.73, 0.32, 0.1, 0.26, "#523220");
    p.rect(0.61, 0.62, 0.1, 0.28, "#523220");
    p.rect(0.73, 0.62, 0.1, 0.28, "#523220");
    p.rect(0, 0.9, 0.56, 0.1, "#8b8378", PLAIN);
    p.rect(0.88, 0.9, 0.12, 0.1, "#8b8378", PLAIN);
  });
  layer(FACADE.garage, (p) => {
    p.rect(0, 0, 1, 1, "#d9d3c5", PLAIN);
    p.rect(0.05, 0.2, 0.9, 0.77, "#2b2c2c");
    for (let i = 0; i < 22; i++) p.rect(0.055 + i * 0.041, 0.2, 0.02, 0.77, "#dcdcdc", TINTED);
    p.rect(0.05, 0.2, 0.9, 0.035, "#e6e6e6", TINTED);
    p.rect(0.05, 0.55, 0.9, 0.035, "#e6e6e6", TINTED);
    p.rect(0.05, 0.93, 0.9, 0.035, "#e6e6e6", TINTED);
  });
  layer(FACADE.arcade, (p) => {
    wall(p);
    p.arch(0.12, 0.1, 0.76, 0.88, "#cbc4b5", TINTED);
    p.arch(0.16, 0.14, 0.68, 0.84, "#221f1c");
    p.rect(0.26, 0.5, 0.48, 0.47, "#4c3a2c");
    p.rect(0.3, 0.54, 0.18, 0.4, "#2a363b", GLASS);
    p.rect(0.52, 0.54, 0.18, 0.4, "#2a363b", GLASS);
    p.rect(0, 0.95, 0.14, 0.05, "#7d766a");
    p.rect(0.86, 0.95, 0.14, 0.05, "#7d766a");
  });
  layer(FACADE.lobby, (p) => {
    p.rect(0, 0, 1, 1, "#d7d5cf", TINTED);
    p.rect(0.03, 0.08, 0.94, 0.9, "#4c5154");
    for (let i = 0; i < 4; i++) p.rect(0.045 + i * 0.232, 0.1, 0.216, 0.58, `rgb(${44 + i * 4},${58 + i * 3},${66 + i * 3})`, GLASS);
    for (let i = 0; i < 4; i++) p.rect(0.045 + i * 0.232, 0.7, 0.216, 0.27, `rgb(${34 + i * 3},${46 + i * 3},${52 + i * 2})`, GLASS);
  });

  layer(FACADE.windowPlain, (p) => {
    wall(p);
    windowAt(p, 0.22, 0.24, 0.56, 0.46, 3, 1);
  });
  layer(FACADE.windowAc, (p) => {
    wall(p);
    windowAt(p, 0.12, 0.22, 0.46, 0.44, 2, 2, "#cfd3d2");
    p.rect(0.68, 0.5, 0.24, 0.2, "#e4e4df");
    p.rect(0.7, 0.525, 0.14, 0.15, "#a7a9a6");
    p.rect(0.73, 0.55, 0.08, 0.1, "#7f8280");
    p.rect(0.68, 0.7, 0.24, 0.02, "#7c7a74");
    p.color.fillStyle = "rgba(96,86,70,.25)";
    p.color.fillRect(0.74 * size, 0.72 * size, 0.06 * size, 0.28 * size);
  });
  layer(FACADE.balcony, (p) => {
    wall(p);
    p.rect(0.12, 0.1, 0.76, 0.86, "#a8a090", TINTED);
    p.rect(0.18, 0.18, 0.3, 0.76, "#6b4a35");
    p.rect(0.21, 0.22, 0.24, 0.5, "#2d3a40", GLASS);
    p.rect(0.54, 0.24, 0.28, 0.42, "#e7e3d9");
    p.rect(0.56, 0.26, 0.24, 0.38, "#314046", GLASS);
    p.rect(0, 0.93, 1, 0.07, "#d9d4c7", TINTED);
    p.rect(0.02, 0.6, 0.96, 0.03, "#3d4345");
    for (let i = 0; i < 17; i++) p.rect(0.03 + i * 0.058, 0.62, 0.014, 0.32, "#3d4345");
  });
  layer(FACADE.jalousie, (p) => {
    wall(p);
    p.rect(0.2, 0.16, 0.6, 0.62, "#efece4");
    for (const x of [0.225, 0.51]) {
      p.rect(x, 0.185, 0.265, 0.57, "#5b7d6c");
      slats(p, x + 0.025, 0.21, 0.215, 0.24, "#7da08d", "#3b5a4b", PLAIN);
      slats(p, x + 0.025, 0.48, 0.215, 0.25, "#7da08d", "#3b5a4b", PLAIN);
    }
    p.rect(0.16, 0.78, 0.68, 0.03, "#d7d2c5", TINTED);
  });
  layer(FACADE.roster, (p) => {
    wall(p);
    p.rect(0.1, 0.16, 0.34, 0.62, "#c9c2b2", TINTED);
    for (let i = 0; i < 5; i++) for (let j = 0; j < 9; j++) p.rect(0.115 + i * 0.063, 0.18 + j * 0.066, 0.044, 0.046, "#3a352e");
    windowAt(p, 0.55, 0.26, 0.34, 0.42, 2, 1, "#8b8f8f");
  });
  layer(FACADE.strip, (p) => {
    wall(p);
    p.rect(0, 0.24, 1, 0.5, "#565b5d");
    for (let i = 0; i < 3; i++) {
      const v = 42 + Math.floor(p.rnd() * 22);
      p.rect(i / 3 + 0.008, 0.26, 1 / 3 - 0.016, 0.46, `rgb(${v},${v + 14},${v + 20})`, GLASS);
    }
    p.rect(0, 0.74, 1, 0.03, "#bdb8ac", TINTED);
  });
  layer(FACADE.curtain, (p) => {
    p.rect(0, 0, 1, 1, "#6f777a");
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 2; j++) {
        const v = 40 + Math.floor(p.rnd() * 30);
        p.rect(i / 3 + 0.007, j / 2 + 0.008, 1 / 3 - 0.014, 1 / 2 - 0.016, j ? `rgb(${v + 10},${v + 24},${v + 30})` : `rgb(${v},${v + 14},${v + 22})`, GLASS);
      }
    }
  });
  layer(FACADE.mallPanel, (p) => {
    p.rect(0, 0, 1, 1, "#e2dfd8", TINTED);
    for (let i = 0; i <= 4; i++) {
      p.rect(i / 4 - 0.003, 0, 0.006, 1, "#a9a59b", TINTED);
      p.rect(0, i / 4 - 0.003, 1, 0.006, "#a9a59b", TINTED);
    }
    p.rect(0.02, 0.62, 0.96, 0.16, "#39474e", GLASS);
  });
  layer(FACADE.civic, (p) => {
    wall(p, 0.1);
    p.rect(0, 0, 1, 0.05, "#fbf9f4");
    windowAt(p, 0.3, 0.16, 0.4, 0.62, 2, 3, "#fbf9f4");
    p.rect(0, 0, 0.05, 1, "#f8f5ee", TINTED);
    p.rect(0.95, 0, 0.05, 1, "#f8f5ee", TINTED);
  });
  layer(FACADE.arch, (p) => {
    wall(p);
    p.arch(0.24, 0.14, 0.52, 0.68, "#f3f0e8");
    p.arch(0.28, 0.18, 0.44, 0.62, "#2c373c", GLASS);
    p.rect(0.49, 0.18, 0.02, 0.62, "#f3f0e8");
    p.rect(0.28, 0.42, 0.44, 0.02, "#f3f0e8");
    p.rect(0.2, 0.81, 0.6, 0.03, "#d9d4c8", TINTED);
  });
  layer(FACADE.metal, (p) => {
    p.rect(0, 0, 1, 1, "#f4f4f2", TINTED);
    p.blotches(24, 0.1, 0.4, ["#cfccc4", "#ffffff"], 0.25);
  }, 6);

  for (let l = 0; l < SIGN_LAYERS; l++) {
    layer(FACADE.sign + l, (p) => {
      p.rect(0, 0, 1, 1, "#333");
      for (let k = 0; k < SIGNS_PER_LAYER; k++) {
        const [title, bg, fg, sub] = SIGN_WORDS[(l * SIGNS_PER_LAYER + k) % SIGN_WORDS.length];
        // v = 0 ada di bawah, sedangkan canvas dari atas.
        drawSign(p.color, 0, (1 - (k + 1) / SIGNS_PER_LAYER) * size, size, size / SIGNS_PER_LAYER, title, bg, fg, sub, (l * 7 + k) % 4);
      }
    }, 5);
  }
  for (let l = 0; l < AD_LAYERS; l++) {
    layer(FACADE.ads + l, (p) => {
      for (let k = 0; k < 2; k++) drawAd(p.color, 0, (1 - k) * size * 0.5, size, size * 0.5, ADS[l * 2 + k]);
    }, 5);
  }
  return arrayTexture(data, size, FACADE_LAYERS, anisotropy);
}

interface Ad {
  title: string;
  sub: string;
  sky: [string, string];
  ink: string;
  art: "monument" | "bridge" | "bowl" | "bus" | "flower" | "book";
}
/** Reklame rekaan sendiri tanpa merek nyata. */
const ADS: Ad[] = [
  { title: "KOTA PAHLAWAN", sub: "Surabaya, 10 November", sky: ["#b5281f", "#f0a03c"], ink: "#fff6e0", art: "monument" },
  { title: "SURAMADU", sub: "Sunset di ujung jembatan", sky: ["#23406f", "#f2915a"], ink: "#fff1dc", art: "bridge" },
  { title: "PEKAN RAWON", sub: "Satu kota, seratus kuah", sky: ["#f5d254", "#ee9c2e"], ink: "#5a1712", art: "bowl" },
  { title: "AYO NAIK BUS", sub: "Jalan lancar, udara segar", sky: ["#1b7f74", "#9fd8b4"], ink: "#ffffff", art: "bus" },
  { title: "TABEBUYA MEKAR", sub: "Musim bunga di Surabaya", sky: ["#8cc7e8", "#fbd8e4"], ink: "#8c2356", art: "flower" },
  { title: "PASAR BUKU LAMA", sub: "Setiap Sabtu malam", sky: ["#2f2a52", "#79518a"], ink: "#ffe9b8", art: "book" },
];

function drawAd(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, ad: Ad): void {
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  const g = c.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, ad.sky[0]);
  g.addColorStop(1, ad.sky[1]);
  c.fillStyle = g;
  c.fillRect(x, y, w, h);
  c.translate(x + w * 0.8, y + h * 0.95);
  c.scale(h, h);
  c.fillStyle = c.strokeStyle = ad.ink;
  c.lineWidth = 0.025;
  const poly = (...pts: number[]) => {
    c.beginPath();
    for (let i = 0; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
    c.fill();
  };
  const circle = (cx: number, cy: number, r: number, color = ad.ink) => {
    c.fillStyle = color;
    c.beginPath();
    c.arc(cx, cy, r, 0, 6.2832);
    c.fill();
    c.fillStyle = ad.ink;
  };
  switch (ad.art) {
    case "monument":
      poly(-0.045, -0.12, -0.02, -0.8, 0, -0.88, 0.02, -0.8, 0.045, -0.12);
      for (let i = 0; i < 3; i++) c.fillRect(-0.28 + i * 0.05, -0.12 + i * 0.04 - 0.04, 0.56 - i * 0.1, 0.04);
      break;
    case "bridge":
      circle(-0.1, -0.35, 0.13, "#ffe0a0");
      for (const px of [-0.25, 0.12]) {
        c.fillRect(px, -0.75, 0.025, 0.62);
        for (let i = 1; i < 6; i++) for (const s of [-1, 1]) {
          c.lineWidth = 0.006;
          c.beginPath();
          c.moveTo(px + 0.012, -0.74);
          c.lineTo(px + 0.012 + s * i * 0.045, -0.2);
          c.stroke();
        }
      }
      c.fillRect(-0.9, -0.2, 1.4, 0.03);
      break;
    case "bowl":
      c.beginPath();
      c.arc(0, -0.4, 0.27, 0, Math.PI);
      c.fill();
      c.fillRect(-0.3, -0.43, 0.6, 0.04);
      circle(-0.1, -0.46, 0.06, "#fff7e4");
      circle(0.06, -0.47, 0.07, "#3c1b12");
      circle(0.17, -0.45, 0.04, "#5b8a34");
      break;
    case "bus":
      c.beginPath();
      c.roundRect(-0.34, -0.6, 0.66, 0.36, 0.05);
      c.fill();
      c.fillStyle = ad.sky[0];
      for (let i = 0; i < 4; i++) c.fillRect(-0.3 + i * 0.15, -0.54, 0.12, 0.13);
      circle(-0.2, -0.23, 0.06, "#1d2b2a");
      circle(0.18, -0.23, 0.06, "#1d2b2a");
      break;
    case "flower":
      for (let i = 0; i < 26; i++) circle(Math.sin(i * 2.4) * 0.05 * Math.sqrt(i), -0.6 + Math.cos(i * 2.4) * 0.045 * Math.sqrt(i), 0.045, i % 3 ? "#e88fb4" : "#f8c6d8");
      c.fillStyle = "#6b4a34";
      c.fillRect(-0.015, -0.42, 0.03, 0.36);
      break;
    case "book":
      for (let i = 0; i < 6; i++) {
        c.fillStyle = ["#d9593d", "#f0c04e", "#4f9d8c", "#e8dcc2", "#b7446b", "#6f8fd0"][i];
        c.fillRect(-0.3 + i * 0.1, -0.62 + (i % 3) * 0.05, 0.085, 0.5 - (i % 3) * 0.05);
      }
  }
  c.restore();
  c.save();
  c.fillStyle = ad.ink;
  c.textBaseline = "alphabetic";
  let font = h * 0.25;
  c.font = `900 ${font}px Impact, 'Arial Black', sans-serif`;
  const width = c.measureText(ad.title).width;
  if (width > w * 0.62) {
    font *= (w * 0.62) / width;
    c.font = `900 ${font}px Impact, 'Arial Black', sans-serif`;
  }
  c.fillText(ad.title, x + w * 0.045, y + h * 0.5);
  c.font = `600 ${h * 0.1}px 'Trebuchet MS', Arial, sans-serif`;
  c.fillText(ad.sub, x + w * 0.05, y + h * 0.68);
  c.restore();
}

const SIGN_FONTS = ["800 {}px 'Arial Narrow', Arial, sans-serif", "700 {}px Georgia, serif", "900 {}px Impact, 'Arial Black', sans-serif", "700 {}px 'Trebuchet MS', Arial, sans-serif"];

function drawSign(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, title: string, bg: string, fg: string, sub: string | undefined, font: number): void {
  c.fillStyle = bg;
  c.fillRect(x, y, w, h);
  c.strokeStyle = fg;
  c.globalAlpha = 0.55;
  c.lineWidth = 1.5;
  c.strokeRect(x + 3.5, y + 3.5, w - 7, h - 7);
  c.globalAlpha = 1;
  c.fillStyle = fg;
  c.textAlign = "center";
  c.textBaseline = "middle";
  let px = h * (sub ? 0.5 : 0.62);
  c.font = SIGN_FONTS[font].replace("{}", String(px));
  const fit = (w * 0.88) / c.measureText(title).width;
  if (fit < 1) {
    px *= fit;
    c.font = SIGN_FONTS[font].replace("{}", String(px));
  }
  c.fillText(title, x + w / 2, y + h * (sub ? 0.41 : 0.53));
  if (sub) {
    c.font = `600 ${h * 0.2}px Arial, sans-serif`;
    c.fillText(sub, x + w / 2, y + h * 0.78);
  }
}

export interface StreetSignAtlas {
  texture: THREE.CanvasTexture;
  /** u0, v0, u1, v1 */
  rect(name: string): [number, number, number, number] | null;
}

/** Pelat hijau nama jalan, satu baris atlas per nama. */
export function createStreetSignAtlas(names: string[], anisotropy: number): StreetSignAtlas {
  const cols = 4;
  const cw = 512;
  const ch = 124;
  const rows = Math.max(1, Math.ceil(names.length / cols));
  const canvas = document.createElement("canvas");
  canvas.width = cols * cw;
  canvas.height = rows * ch;
  const c = canvas.getContext("2d")!;
  const slots = new Map<string, [number, number, number, number]>();
  names.forEach((name, i) => {
    const x = (i % cols) * cw;
    const y = Math.floor(i / cols) * ch;
    c.fillStyle = "#0b6b43";
    c.fillRect(x, y, cw, ch);
    c.strokeStyle = "#fff";
    c.lineWidth = 5;
    c.strokeRect(x + 8, y + 8, cw - 16, ch - 16);
    c.fillStyle = "#fff";
    c.textAlign = "center";
    c.textBaseline = "middle";
    const text = name.replace(/^Jalan /, "JL. ").toUpperCase();
    c.font = "700 60px 'Overpass Variable', Overpass, 'Arial Narrow', Arial, sans-serif";
    const width = c.measureText(text).width;
    const squeeze = Math.min(1, (cw - 52) / width);
    c.save();
    c.translate(x + cw / 2, y + ch / 2 + 4);
    c.scale(Math.max(0.55, squeeze), 1);
    c.fillText(text, 0, 0, (cw - 52) / Math.max(0.55, squeeze));
    c.restore();
    slots.set(name, [x / canvas.width, 1 - (y + ch) / canvas.height, (x + cw) / canvas.width, 1 - y / canvas.height]);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return { texture, rect: (name) => slots.get(name) ?? null };
}

/** Separuh kiri kulit batang, separuh kanan gugus daun dengan alpha. */
export function createFoliageTexture(kind: "shade" | "tabebuya" | "palm"): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext("2d")!;
  const rnd = random(kind.length * 97);
  // Warna dasar transparan harus tetap kehijauan agar mipmap tidak menggelap di tepi.
  c.fillStyle = kind === "tabebuya" ? "rgba(224,150,178,0.004)" : "rgba(70,98,44,0.004)";
  c.fillRect(0, 0, w, h);
  c.fillStyle = kind === "palm" ? "#a39c8c" : "#6f6353";
  c.fillRect(0, 0, 120, h);
  for (let i = 0; i < 260; i++) {
    c.fillStyle = rnd() < 0.5 ? "rgba(40,34,26,.32)" : "rgba(160,148,128,.3)";
    if (kind === "palm") c.fillRect(0, (i % 32) * 8, 120, 1.5);
    else c.fillRect(rnd() * 120, rnd() * h, 2 + rnd() * 3, 14 + rnd() * 36);
  }
  const cx = 384;
  const cy = 128;
  if (kind === "palm") {
    // Satu pelepah: tulang di tengah dan anak daun ke dua sisi.
    c.strokeStyle = "#6d7a3a";
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(262, cy);
    c.lineTo(506, cy);
    c.stroke();
    for (let i = 0; i < 62; i++) {
      const t = i / 61;
      const x = 268 + t * 232;
      const len = 100 * Math.sin(Math.PI * Math.min(1, 0.18 + t * 0.86)) + 10;
      for (const s of [-1, 1]) {
        c.strokeStyle = `hsl(${82 + rnd() * 16},${36 + rnd() * 14}%,${24 + rnd() * 16}%)`;
        c.lineWidth = 3.6;
        c.beginPath();
        c.moveTo(x, cy);
        c.quadraticCurveTo(x + 14, cy + s * len * 0.5, x + 30, cy + s * len);
        c.stroke();
      }
    }
  } else {
    const count = kind === "tabebuya" ? 560 : 640;
    for (let i = 0; i < count; i++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * 112;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      const light = 22 + (i / count) * 22 + rnd() * 9;
      const blossom = kind === "tabebuya" && rnd() < 0.78;
      c.fillStyle = blossom ? `hsl(${334 + rnd() * 14},${52 + rnd() * 20}%,${66 + (i / count) * 18}%)` : `hsl(${80 + rnd() * 26},${27 + rnd() * 14}%,${light * 0.78}%)`;
      c.save();
      c.translate(x, y);
      c.rotate(rnd() * 6.28);
      c.beginPath();
      c.ellipse(0, 0, blossom ? 6 : 8.5, blossom ? 5 : 3.6, 0, 0, 6.28);
      c.fill();
      c.restore();
    }
  }
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 2;
  return t;
}
