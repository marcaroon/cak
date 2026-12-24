import { AD_LAYERS, BANNER_LAYERS, FACADE, FACADE_LAYERS, HOUSE_DOOR, PUBLIC_SIGN_LAYERS, PUBLIC_SIGNS_PER_LAYER, SIGN_LAYERS, SIGNS_PER_LAYER } from "./layers";
import { paintKampung } from "./kampungTextures";
import { GLASS, Pen, PLAIN, TINTED } from "./pen";
import { PUBLIC_SIGNS } from "./publicForms";
import { ADS, BANNERS, drawAd, drawBanner, drawSign, OFFICIAL_SIGNS, SIGN_WORDS } from "./signArt";

/**
 * Tekstur dinding, atap, muka toko, dan isi ruangan.
 *
 * Kanal alpha: 1 = diwarnai cat gedung, 0,5 = warna asli, 0 = bolong; di sana
 * shader menggambar ruangan di balik kaca (lihat ROOM di materials.ts).
 */

/** Alat gambar khusus bangunan di atas Pen. Koordinat 0..1, y dari atas. */
export class Mason extends Pen {
  /** Bayangan atau cahaya di atas gambar yang ada, tanpa mengubah kanal alpha. */
  tone(x: number, y: number, w: number, h: number, color: string): void {
    const s = this.size;
    this.color.fillStyle = color;
    this.color.fillRect(x * s, y * s, w * s, h * s);
  }

  /** Gradasi tegak dari `a` ke `b`. */
  fade(x: number, y: number, w: number, h: number, a: string, b: string, across = false): void {
    const s = this.size;
    const g = across ? this.color.createLinearGradient(x * s, 0, (x + w) * s, 0) : this.color.createLinearGradient(0, y * s, 0, (y + h) * s);
    g.addColorStop(0, a);
    g.addColorStop(1, b);
    this.color.fillStyle = g;
    this.color.fillRect(x * s, y * s, w * s, h * s);
  }

  disc(x: number, y: number, r: number, color: string, mask = PLAIN): void {
    const s = this.size;
    for (const [ctx, style] of [[this.color, color], [this.mask, `rgb(${mask},${mask},${mask})`]] as const) {
      ctx.fillStyle = style;
      ctx.beginPath();
      ctx.arc(x * s, y * s, r * s, 0, 6.2832);
      ctx.fill();
    }
  }

  write(text: string, x: number, y: number, h: number, color: string, font = "700 {}px Arial, sans-serif", align: CanvasTextAlign = "center"): void {
    const s = this.size;
    this.color.fillStyle = color;
    this.color.textAlign = align;
    this.color.textBaseline = "middle";
    this.color.font = font.replace("{}", String(h * s));
    this.color.fillText(text, x * s, y * s);
  }

  /** Lelehan noda air dari titik ini ke bawah. */
  drip(x: number, y: number, w: number, h: number, alpha: number, color = "58,50,40"): void {
    for (let i = 0; i < 7; i++) {
      const u = x + this.rnd() * w;
      this.fade(u, y, 0.004 + this.rnd() * 0.012, h * (0.35 + this.rnd() * 0.65), `rgba(${color},${alpha * (0.4 + this.rnd() * 0.6)})`, `rgba(${color},0)`);
    }
  }

  /** Dinding plester: rata, dengan bekas roskam dan tambalan cat tipis. */
  plaster(stain = 0.2): void {
    this.rect(0, 0, 1, 1, "#ebe8e1", TINTED);
    this.blotches(12, 0.15, 0.45, ["#dcd8cc", "#f8f6f1", "#d6d1c5"], stain);
    const c = this.color;
    const s = this.size;
    for (let i = 0; i < 90; i++) {
      c.strokeStyle = this.rnd() < 0.5 ? "rgba(120,112,98,.05)" : "rgba(255,255,255,.07)";
      c.lineWidth = 1 + this.rnd() * 3;
      const x = this.rnd() * s;
      const y = this.rnd() * s;
      c.beginPath();
      c.arc(x, y, (0.05 + this.rnd() * 0.12) * s, this.rnd() * 6.28, this.rnd() * 6.28 + 0.9);
      c.stroke();
    }
  }

  /** Kusen bertepi miring: sisi atas dan kiri gelap, sisi bawah dan kanan terang. */
  frame(x: number, y: number, w: number, h: number, t: number, color: string): void {
    this.rect(x - t, y - t, w + t * 2, h + t * 2, color);
    this.tone(x - t, y - t, w + t * 2, 0.004, "rgba(255,255,255,.45)");
    this.tone(x - t, y + h + t - 0.005, w + t * 2, 0.005, "rgba(0,0,0,.4)");
    this.tone(x - 0.005, y - 0.005, w + 0.01, 0.005, "rgba(0,0,0,.45)");
    this.tone(x - 0.005, y - 0.005, 0.005, h + 0.01, "rgba(0,0,0,.35)");
    this.tone(x + w, y - 0.005, 0.004, h + 0.01, "rgba(255,255,255,.3)");
  }

  /** Jendela: kusen, daun kaca, ambang yang membayangi, dan talang di bawahnya. */
  window(x: number, y: number, w: number, h: number, cols: number, rows: number, { frame = "#f1eee6", bars = false, sill = true, vents = false } = {}): void {
    this.tone(x - 0.03, y - 0.035, w + 0.06, h + 0.07, "rgba(60,52,42,.13)");
    this.frame(x, y, w, h, 0.02, frame);
    if (vents) {
      this.rect(x, y - 0.09, w, 0.055, frame);
      for (let i = 0; i < 4; i++) this.rect(x + 0.006, y - 0.086 + i * 0.013, w - 0.012, 0.007, "#4c4a44");
    }
    const cw = w / cols;
    const ch = h / rows;
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const [px, py] = [x + i * cw, y + j * ch];
        this.rect(px + 0.006, py + 0.006, cw - 0.012, ch - 0.012, "#2b343a", GLASS);
        this.tone(px + cw - 0.006, py, 0.006, ch, "rgba(0,0,0,.25)");
      }
    }
    if (bars) {
      // Teralis besi, hampir selalu ada di lantai bawah.
      const n = Math.round(w / 0.045);
      for (let i = 1; i < n; i++) this.rect(x + (i / n) * w - 0.003, y, 0.006, h, "#e4e2dc");
      for (const t of [0.24, 0.5, 0.76]) this.rect(x, y + h * t, w, 0.006, "#e4e2dc");
      this.disc(x + w / 2, y + h / 2, 0.035, "#e4e2dc");
      this.disc(x + w / 2, y + h / 2, 0.026, "#2b343a", GLASS);
    }
    if (!sill) return;
    this.rect(x - 0.045, y + h + 0.02, w + 0.09, 0.03, "#dcd7cb");
    this.tone(x - 0.045, y + h + 0.02, w + 0.09, 0.005, "rgba(255,255,255,.5)");
    this.tone(x - 0.045, y + h + 0.05, w + 0.09, 0.02, "rgba(40,34,26,.35)");
    this.drip(x - 0.04, y + h + 0.06, 0.05, 0.24, 0.3);
    this.drip(x + w - 0.01, y + h + 0.06, 0.05, 0.24, 0.3);
  }

  slats(x: number, y: number, w: number, h: number, light: string, dark: string, mask: number, pitch = 40): void {
    const n = Math.round(h * pitch);
    for (let i = 0; i < n; i++) {
      const v = y + (i / n) * h;
      this.rect(x, v, w, h / n, light, mask);
      this.tone(x, v, w, (h / n) * 0.22, "rgba(255,255,255,.28)");
      this.rect(x, v + (0.7 / n) * h, w, (h / n) * 0.3, dark, mask);
    }
  }

  /** Kotak AC luar: kisi kipas, pipa, dan lelehan kondensasi. */
  compressor(x: number, y: number): void {
    const [w, h] = [0.25, 0.19];
    this.tone(x + 0.012, y + 0.02, w, h, "rgba(30,26,20,.35)");
    this.rect(x, y, w, h, "#e3e2dc");
    this.fade(x, y, w, h, "rgba(255,255,255,.2)", "rgba(60,54,44,.25)");
    this.disc(x + 0.09, y + h / 2, 0.075, "#6d706d");
    for (let r = 0.066; r > 0.008; r -= 0.012) {
      this.disc(x + 0.09, y + h / 2, r, "#c9cac5");
      this.disc(x + 0.09, y + h / 2, r - 0.004, "#5b5e5c");
    }
    for (let i = 0; i < 6; i++) this.rect(x + 0.18, y + 0.03 + i * 0.022, 0.055, 0.01, "#9fa19c");
    this.rect(x + 0.02, y + h, 0.02, 0.03, "#77756e");
    this.rect(x + w - 0.04, y + h, 0.02, 0.03, "#77756e");
    this.rect(x + w - 0.008, y + 0.04, 0.03, 0.014, "#dedad0");
    this.rect(x + w + 0.012, y - 0.2, 0.014, 0.25, "#dedad0");
    this.drip(x + 0.04, y + h + 0.02, 0.18, 0.4, 0.5);
  }

  /** Barang dagangan berjajar di rak: botol, kotak, dan kaleng. */
  goods(x: number, y: number, w: number, h: number, mask = PLAIN): void {
    let u = x;
    while (u < x + w - 0.012) {
      const wide = 0.012 + this.rnd() * 0.03;
      const tall = h * (0.45 + this.rnd() * 0.5);
      const [hue, sat, light] = PACKS[Math.floor(this.rnd() * PACKS.length)];
      const count = 1 + Math.floor(this.rnd() * 3);
      for (let i = 0; i < count && u < x + w - wide; i++) {
        this.rect(u, y + h - tall, wide, tall, `hsl(${hue},${sat}%,${light + this.rnd() * 10 - 5}%)`, mask);
        this.tone(u, y + h - tall, wide * 0.25, tall, "rgba(255,255,255,.22)");
        this.tone(u + wide * 0.85, y + h - tall, wide * 0.15, tall, "rgba(0,0,0,.3)");
        this.tone(u + wide * 0.12, y + h - tall * 0.62, wide * 0.72, tall * 0.26, `hsla(${(hue + 170) % 360},50%,82%,.75)`);
        u += wide + 0.003;
      }
    }
  }
}

/** Warna kemasan yang biasa di rak kelontong: merah, kuning, hijau, biru, putih, cokelat. */
const PACKS = [[4, 68, 44], [8, 62, 50], [42, 78, 54], [46, 70, 62], [28, 64, 50], [128, 38, 36], [96, 40, 44], [208, 56, 42], [200, 40, 58], [42, 24, 82], [40, 18, 76], [24, 36, 32], [350, 48, 58], [174, 34, 42]];
const HOLE = "#1c1a18";

/** Tekstur 512 px dipakai di semua kualitas selain rendah. */
export function paintFacades(size: number): Uint8Array<ArrayBuffer> {
  const data = new Uint8Array(size * size * 4 * FACADE_LAYERS);
  const layer = painter(size, data);
  walls(layer);
  roofs(layer);
  fronts(layer);
  uppers(layer);
  rooms(layer);
  for (let l = 0; l < SIGN_LAYERS; l++) {
    layer(FACADE.sign + l, (p) => {
      p.rect(0, 0, 1, 1, "#333");
      for (let k = 0; k < SIGNS_PER_LAYER; k++) {
        const [title, bg, fg, sub] = SIGN_WORDS[(l * SIGNS_PER_LAYER + k) % SIGN_WORDS.length];
        // v = 0 ada di bawah, sedangkan canvas dari atas.
        const y = 1 - (k + 1) / SIGNS_PER_LAYER;
        drawSign(p.color, 0, y * size, size, size / SIGNS_PER_LAYER, title, bg, fg, sub, (l * 7 + k) % 4);
        // Debu di tepi atas dan karat di sekitar baut.
        p.fade(0, y, 1, 0.05, "rgba(40,34,26,.3)", "rgba(40,34,26,0)");
        for (const x of [0.02, 0.97]) p.drip(x, y + 0.03, 0.012, 0.16, 0.45, "110,62,30");
      }
    }, 5);
  }
  for (let l = 0; l < PUBLIC_SIGN_LAYERS; l++) {
    layer(FACADE.publicSign + l, (p) => {
      p.rect(0, 0, 1, 1, "#333");
      for (let k = 0; k < PUBLIC_SIGNS_PER_LAYER; k++) {
        const [title, bg, fg, sub] = PUBLIC_SIGNS[l * PUBLIC_SIGNS_PER_LAYER + k];
        drawSign(p.color, 0, (1 - (k + 1) / PUBLIC_SIGNS_PER_LAYER) * size, size, size / PUBLIC_SIGNS_PER_LAYER, title, bg, fg, sub || undefined, k % 2);
      }
    }, 5);
  }
  for (let l = 0; l < AD_LAYERS; l++) {
    layer(FACADE.ads + l, (p) => {
      p.rect(0, 0, 1, 1, "#333");
      for (let k = 0; k < 2; k++) drawAd(p.color, 0, (1 - k) * size * 0.5, size, size * 0.5, ADS[l * 2 + k]);
    }, 5);
  }
  for (let l = 0; l < BANNER_LAYERS; l++) {
    layer(FACADE.banner + l, (p) => {
      p.rect(0, 0, 1, 1, "#ddd");
      for (let k = 0; k < SIGNS_PER_LAYER; k++) drawBanner(p.color, 0, (1 - (k + 1) / SIGNS_PER_LAYER) * size, size, size / SIGNS_PER_LAYER, BANNERS[(l * SIGNS_PER_LAYER + k) % BANNERS.length]);
      // Lipatan kain.
      for (let i = 0; i < 26; i++) p.fade(i / 26, 0, 1 / 26, 1, `rgba(0,0,0,${p.rnd() * 0.16})`, "rgba(255,255,255,.05)", true);
    }, 5);
  }
  layer(FACADE.official, (p) => {
    OFFICIAL_SIGNS.forEach((n, k) => drawBanner(p.color, 0, (1 - (k + 1) / SIGNS_PER_LAYER) * size, size, size / SIGNS_PER_LAYER, n));
  }, 4);
  return data;
}

/** Lapisan kampung saja, mulai dari FACADE.homeDoor; digambar worker lain supaya layar pemuatan tidak lebih lama. */
export function paintHomes(size: number): Uint8Array<ArrayBuffer> {
  const data = new Uint8Array(size * size * 4 * (FACADE_LAYERS - FACADE.homeDoor));
  paintKampung(painter(size, data, FACADE.homeDoor));
  return data;
}

function painter(size: number, data: Uint8Array<ArrayBuffer>, first = 0): Layer {
  return (index, draw, grain = 9) => {
    const p = new Mason(size, 700 + index);
    draw(p);
    p.grain(grain);
    p.writeTo(data, index - first);
  };
}

type Layer = (index: number, draw: (p: Mason) => void, grain?: number) => void;

function walls(layer: Layer): void {
  layer(FACADE.blank, (p) => {
    p.plaster(0.32);
    // Retak rambut dan tambalan semen yang dicat ulang.
    const c = p.color;
    const s = p.size;
    for (let i = 0; i < 5; i++) {
      let [x, y, a] = [p.rnd() * s, p.rnd() * s, p.rnd() * 6.28];
      c.strokeStyle = "rgba(96,86,70,.28)";
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(x, y);
      for (let k = 0; k < 16; k++) {
        a += (p.rnd() - 0.5) * 1.3;
        x += Math.cos(a) * s * 0.016;
        y += Math.sin(a) * s * 0.016;
        c.lineTo(x, y);
      }
      c.stroke();
    }
  });
  layer(FACADE.brick, (p) => {
    // Dinding samping yang tidak pernah diplester; satu ubin 2 m.
    p.rect(0, 0, 1, 1, "#a49a8b");
    const [cols, rows] = [9, 24];
    for (let y = 0; y < rows; y++) {
      for (let x = -1; x < cols; x++) {
        const u = (x + (y % 2) * 0.5) / cols;
        const v = p.rnd();
        const color = `hsl(${11 + v * 9},${34 + p.rnd() * 18}%,${36 + p.rnd() * 15}%)`;
        p.rect(u + 0.004, y / rows + 0.003, 1 / cols - 0.008, 1 / rows - 0.007, color);
        if (x < 0) p.rect(u + 1.004, y / rows + 0.003, 1 / cols - 0.008, 1 / rows - 0.007, color);
        p.tone(u + 0.004, y / rows + 0.003, 1 / cols - 0.008, 0.004, "rgba(255,230,200,.2)");
      }
    }
    // Lelehan adukan semen.
    p.blotches(22, 0.02, 0.1, ["#a89f90", "#b5ac9c"], 0.75);
    p.blotches(10, 0.1, 0.3, ["#4c4038", "#6b5a4c"], 0.3);
  }, 14);
  layer(FACADE.leaf, (p) => {
    p.rect(0, 0, 1, 1, "#4d5c38", TINTED);
    const c = p.color;
    const s = p.size;
    for (let i = 0; i < 2600; i++) {
      const light = 46 + (i / 2600) * 46;
      c.fillStyle = `hsl(${76 + p.rnd() * 34},${18 + p.rnd() * 22}%,${light * (0.75 + p.rnd() * 0.3)}%)`;
      const [x, y, a] = [p.rnd() * s, p.rnd() * s, p.rnd() * 6.28];
      // Digandakan di tepi supaya ubinnya menyambung.
      for (const ox of [0, x < 20 ? s : x > s - 20 ? -s : 0]) for (const oy of [0, y < 20 ? s : y > s - 20 ? -s : 0]) {
        c.beginPath();
        c.ellipse(x + ox, y + oy, s * 0.021, s * 0.009, a, 0, 6.2832);
        c.fill();
      }
    }
  }, 14);
  layer(FACADE.metal, (p) => {
    p.rect(0, 0, 1, 1, "#f4f4f2", TINTED);
    p.blotches(24, 0.1, 0.4, ["#cfccc4", "#ffffff"], 0.25);
  }, 6);
}

function roofs(layer: Layer): void {
  layer(FACADE.roofFlat, (p) => {
    p.rect(0, 0, 1, 1, "#8e8b84");
    p.blotches(40, 0.08, 0.35, ["#6f6c66", "#a5a29a", "#7f7b73"], 0.5);
    p.blotches(14, 0.05, 0.16, ["#4d4f45", "#5c5a50"], 0.4);
  });
  layer(FACADE.roofTile, (p) => {
    p.rect(0, 0, 1, 1, "#ffffff", TINTED);
    const n = 8;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const v = 178 + p.rnd() * 66;
        p.rect(x / n, y / n, 1 / n, 1 / n, `rgb(${v},${v - 4},${v - 8})`, TINTED);
        p.fade(x / n, y / n, 0.05 / 1.2, 1 / n, "rgba(0,0,0,.46)", "rgba(255,255,255,.14)", true);
        p.fade(x / n + 0.042, y / n, 1 / n - 0.042, 1 / n, "rgba(255,255,255,.14)", "rgba(0,0,0,.34)", true);
        // Ujung genteng membulat dan membayangi baris di bawahnya.
        p.fade(x / n, (y + 0.74) / n, 1 / n, 0.26 / n, "rgba(0,0,0,.05)", "rgba(0,0,0,.6)");
      }
    }
    p.blotches(18, 0.04, 0.2, ["#5a5a48", "#3f3b34", "#d8cfc2"], 0.32);
  });
  layer(FACADE.roofMetal, (p) => {
    p.rect(0, 0, 1, 1, "#b8b8b4", TINTED);
    for (let i = 0; i < 32; i++) p.fade(i / 32, 0, 1 / 32, 1, "rgba(60,58,54,.5)", "rgba(215,212,204,.4)", true);
    p.blotches(26, 0.05, 0.26, ["#8a5b3e", "#7a7770", "#a9643f"], 0.24);
    for (let i = 0; i < 4; i++) p.tone(0, i / 4, 1, 0.006, "rgba(50,46,40,.4)");
  });
}

/** Muka toko dan rumah di lantai dasar. */
function fronts(layer: Layer): void {
  const shop = (p: Mason) => {
    p.plaster();
    p.rect(0, 0, 1, 0.06, "#d8d3c7", TINTED);
    p.tone(0, 0.06, 1, 0.02, "rgba(40,34,26,.3)");
    p.rect(0, 0.93, 1, 0.07, "#7d766a");
    p.fade(0, 0.8, 1, 0.2, "rgba(84,74,58,0)", "rgba(70,60,46,.34)");
  };
  const stickers = (p: Mason, x: number, y: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const [u, v] = [x + p.rnd() * 0.16, y + p.rnd() * 0.16];
      const [w, h] = [0.02 + p.rnd() * 0.018, 0.024 + p.rnd() * 0.016];
      p.rect(u, v, w, h, ["#e9e2c4", "#d95f43", "#f0c84a", "#dfe8ee", "#76b08a"][Math.floor(p.rnd() * 5)]);
      for (let k = 0; k < 3; k++) p.tone(u + w * 0.14, v + h * (0.18 + k * 0.25), w * (0.4 + p.rnd() * 0.34), h * 0.1, "rgba(30,26,22,.6)");
    }
  };
  layer(FACADE.shutterGrey, (p) => {
    shop(p);
    p.rect(0.05, 0.08, 0.9, 0.07, "#8d9292");
    p.fade(0.05, 0.08, 0.9, 0.07, "rgba(255,255,255,.25)", "rgba(0,0,0,.4)");
    p.slats(0.07, 0.15, 0.86, 0.82, "#a9adad", "#767b7b", PLAIN, 46);
    for (const x of [0.055, 0.93]) p.rect(x, 0.15, 0.018, 0.82, "#6d7272");
    p.rect(0.07, 0.93, 0.86, 0.035, "#5d6262");
    for (const x of [0.3, 0.68]) p.rect(x, 0.9, 0.05, 0.02, "#3d4242");
    p.blotches(9, 0.03, 0.12, ["#8a5b3e", "#6e4a32"], 0.28);
    p.drip(0.1, 0.2, 0.8, 0.6, 0.22, "96,60,36");
    stickers(p, 0.14, 0.42, 3);
  });
  layer(FACADE.shutterColor, (p) => {
    // Pintu lipat besi: lempeng tegak yang tertekuk seperti kipas.
    p.rect(0, 0, 1, 1, "#d9d4c8");
    p.rect(0.04, 0.06, 0.92, 0.05, "#6b6a64");
    const n = 16;
    for (let i = 0; i < n; i++) {
      const [x, w] = [0.05 + (i / n) * 0.9, 0.9 / n];
      p.rect(x, 0.11, w, 0.86, i % 2 ? "#d2d2d2" : "#f4f4f4", TINTED);
      p.fade(x, 0.11, w, 0.86, i % 2 ? "rgba(0,0,0,.32)" : "rgba(0,0,0,.02)", i % 2 ? "rgba(0,0,0,.04)" : "rgba(0,0,0,.24)", true);
    }
    for (const y of [0.13, 0.34, 0.56, 0.78, 0.93]) {
      p.rect(0.05, y, 0.9, 0.014, "#c4c4c4", TINTED);
      p.tone(0.05, y + 0.014, 0.9, 0.006, "rgba(0,0,0,.35)");
    }
    p.rect(0.485, 0.52, 0.03, 0.07, "#4a4a46");
    p.disc(0.5, 0.57, 0.014, "#c9a94a");
    p.blotches(8, 0.03, 0.1, ["#7a4c30", "#5e3a24"], 0.3);
    p.fade(0, 0.8, 1, 0.2, "rgba(70,60,46,0)", "rgba(60,50,38,.4)");
  });
  layer(FACADE.shopGlass, (p) => {
    shop(p);
    p.rect(0.05, 0.1, 0.9, 0.87, "#8b9092");
    const pane = (x: number, y: number, w: number, h: number) => {
      p.frame(x, y, w, h, 0.008, "#a7acae");
      p.rect(x, y, w, h, "#2f3a40", GLASS);
    };
    pane(0.07, 0.12, 0.42, 0.68);
    pane(0.52, 0.12, 0.19, 0.82);
    pane(0.735, 0.12, 0.19, 0.82);
    p.rect(0.07, 0.82, 0.42, 0.13, "#77706a");
    p.fade(0.07, 0.82, 0.42, 0.13, "rgba(255,255,255,.12)", "rgba(0,0,0,.35)");
    p.rect(0.11, 0.2, 0.34, 0.075, "#f2ead2");
    p.write("BUKA 08.00 - 21.00", 0.28, 0.238, 0.034, "#9c2a1e");
    p.rect(0.1, 0.66, 0.36, 0.022, "#c9a24a");
    for (const x of [0.69, 0.742]) p.rect(x, 0.48, 0.012, 0.15, "#e2e2e2");
    stickers(p, 0.55, 0.3, 2);
  });
  layer(FACADE.warung, (p) => {
    shop(p);
    p.rect(0.06, 0.1, 0.88, 0.87, HOLE, GLASS);
    p.rect(0.045, 0.08, 0.02, 0.89, "#6e6f6b");
    p.rect(0.935, 0.08, 0.02, 0.89, "#6e6f6b");
    p.rect(0.045, 0.08, 0.91, 0.035, "#80827e");
    // Renteng sachet kopi, sampo, dan jajanan yang menggantung di ambang.
    for (let i = 0; i < 17; i++) {
      const x = 0.08 + i * 0.05 + p.rnd() * 0.01;
      const hue = Math.floor(p.rnd() * 360);
      const n = 4 + Math.floor(p.rnd() * 6);
      if (p.rnd() < 0.14) continue;
      for (let k = 0; k < n; k++) {
        p.rect(x, 0.12 + k * 0.032, 0.034, 0.029, `hsl(${hue},62%,${46 + (k % 2) * 9}%)`);
        p.tone(x + 0.005, 0.128 + k * 0.032, 0.022, 0.009, "rgba(255,250,225,.75)");
      }
    }
    // Etalase kaca berisi rokok dan jajanan di depan.
    p.rect(0.09, 0.62, 0.56, 0.35, "#8f5f38");
    p.rect(0.105, 0.635, 0.53, 0.2, "#e9e4d4");
    for (let j = 0; j < 2; j++) {
      p.goods(0.11, 0.64 + j * 0.1, 0.52, 0.085);
      p.rect(0.105, 0.727 + j * 0.1, 0.53, 0.01, "#b9b3a4");
    }
    p.tone(0.105, 0.635, 0.53, 0.2, "rgba(190,215,225,.16)");
    p.fade(0.09, 0.84, 0.56, 0.13, "rgba(255,255,255,.1)", "rgba(0,0,0,.4)");
    p.rect(0.08, 0.605, 0.58, 0.022, "#c9a46f");
    for (let i = 0; i < 5; i++) {
      p.rect(0.12 + i * 0.075, 0.53, 0.05, 0.075, ["#d9d2c0", "#c84f3a", "#e0b94e", "#d9d2c0", "#5c8f6c"][i]);
      p.rect(0.12 + i * 0.075, 0.522, 0.05, 0.014, "#b03a2e");
    }
    // Galon dan tabung elpiji hijau di samping.
    for (let i = 0; i < 3; i++) {
      const x = 0.7 + i * 0.078;
      p.rect(x, 0.85, 0.068, 0.115, "#3f9a54");
      p.fade(x, 0.85, 0.068, 0.115, "rgba(255,255,255,.3)", "rgba(0,0,0,.4)", true);
      p.rect(x + 0.02, 0.825, 0.028, 0.028, "#2d6d3c");
    }
  });
  layer(FACADE.shutterHalf, (p) => {
    shop(p);
    p.rect(0.06, 0.1, 0.88, 0.87, HOLE, GLASS);
    p.rect(0.05, 0.08, 0.9, 0.05, "#7d8c92");
    p.slats(0.06, 0.12, 0.88, 0.17, "#8fa3aa", "#5e6f75", PLAIN, 46);
    p.tone(0.06, 0.29, 0.88, 0.02, "rgba(0,0,0,.55)");
    for (const x of [0.048, 0.932]) p.rect(x, 0.12, 0.02, 0.85, "#66777d");
    // Tumpukan kardus, karung, dan ember di ambang pintu.
    const box = (x: number, y: number, w: number, h: number, color: string) => {
      p.rect(x, y, w, h, color);
      p.fade(x, y, w, h, "rgba(255,255,255,.16)", "rgba(0,0,0,.28)");
      p.tone(x, y + h * 0.44, w, h * 0.1, "rgba(226,200,150,.5)");
      p.tone(x + w - 0.006, y, 0.006, h, "rgba(0,0,0,.35)");
    };
    box(0.08, 0.82, 0.15, 0.145, "#b08a58");
    box(0.09, 0.7, 0.12, 0.12, "#a67f4e");
    box(0.235, 0.85, 0.12, 0.115, "#bb9562");
    box(0.76, 0.8, 0.17, 0.165, "#a9824f");
    box(0.79, 0.68, 0.12, 0.12, "#b89058");
    for (const [x, hue] of [[0.63, 205], [0.69, 12]] as const) {
      p.rect(x, 0.88, 0.055, 0.085, `hsl(${hue},60%,45%)`);
      p.fade(x, 0.88, 0.055, 0.085, "rgba(255,255,255,.3)", "rgba(0,0,0,.35)", true);
    }
  });
  layer(FACADE.houseDoor, (p) => {
    p.plaster();
    p.window(0.08, 0.32, 0.36, 0.34, 2, 1, { frame: "#6d4a32", bars: true, vents: true });
    p.frame(0.585, 0.27, HOUSE_DOOR.w, HOUSE_DOOR.h, 0.022, "#d6cfbf");
    p.rect(0.585, 0.19, HOUSE_DOOR.w, 0.05, "#d6cfbf");
    for (let i = 0; i < 6; i++) p.rect(0.594 + i * 0.044, 0.2, 0.034, 0.032, "#3b332a");
    p.rect(0.585, 0.27, HOUSE_DOOR.w, HOUSE_DOOR.h, "#6b4329");
    p.fade(0.585, 0.27, HOUSE_DOOR.w, HOUSE_DOOR.h, "rgba(0,0,0,.35)", "rgba(255,220,180,.08)");
    for (const x of [0.605, 0.727]) for (const [y, h] of [[0.31, 0.27], [0.62, 0.3]] as const) {
      p.rect(x, y, 0.108, h, "#523220");
      p.tone(x, y, 0.108, 0.006, "rgba(0,0,0,.5)");
      p.tone(x, y + h - 0.006, 0.108, 0.006, "rgba(255,220,180,.28)");
    }
    p.rect(0.833, 0.6, 0.012, 0.05, "#d8bd6a");
    // Meteran listrik, lampu teras, dan nomor rumah.
    p.rect(0.9, 0.36, 0.065, 0.1, "#e9e9e4");
    p.rect(0.91, 0.375, 0.045, 0.045, "#3c4143");
    p.rect(0.93, 0.1, 0.008, 0.26, "#4a4a46");
    p.rect(0.49, 0.38, 0.055, 0.04, "#2a5d49");
    p.disc(0.72, 0.13, 0.02, "#f6efd8");
    p.rect(0, 0.88, 0.56, 0.12, "#8b8378");
    p.rect(0.88, 0.88, 0.12, 0.12, "#8b8378");
    p.tone(0, 0.88, 0.56, 0.006, "rgba(255,255,255,.35)");
    p.tone(0.88, 0.88, 0.12, 0.006, "rgba(255,255,255,.35)");
  });
  layer(FACADE.garage, (p) => {
    p.rect(0, 0, 1, 1, "#d9d3c5");
    p.rect(0.05, 0.2, 0.9, 0.77, HOLE, GLASS);
    for (let i = 0; i < 22; i++) {
      p.rect(0.055 + i * 0.041, 0.2, 0.017, 0.77, "#dcdcdc", TINTED);
      p.tone(0.067 + i * 0.041, 0.2, 0.005, 0.77, "rgba(0,0,0,.4)");
    }
    for (const y of [0.2, 0.4, 0.55, 0.75, 0.93]) {
      p.rect(0.05, y, 0.9, 0.028, "#e6e6e6", TINTED);
      p.tone(0.05, y + 0.023, 0.9, 0.005, "rgba(0,0,0,.4)");
    }
    p.rect(0.05, 0.76, 0.9, 0.17, "#cfcfcf", TINTED);
    p.fade(0.05, 0.76, 0.9, 0.17, "rgba(255,255,255,.1)", "rgba(60,44,30,.35)");
  });
  layer(FACADE.arcade, (p) => {
    p.plaster();
    p.tone(0, 0, 1, 0.02, "rgba(0,0,0,.2)");
    p.arch(0.1, 0.08, 0.8, 0.9, "#cbc4b5", TINTED);
    p.arch(0.115, 0.095, 0.77, 0.885, "#efeadf", TINTED);
    p.arch(0.16, 0.14, 0.68, 0.84, "#8d8474", TINTED);
    p.arch(0.18, 0.16, 0.64, 0.82, HOLE, GLASS);
    p.rect(0.18, 0.46, 0.64, 0.02, "#4c3a2c");
    p.rect(0.485, 0.46, 0.03, 0.51, "#4c3a2c");
    for (const x of [0.18, 0.79]) p.rect(x, 0.46, 0.03, 0.51, "#4c3a2c");
    p.rect(0.47, 0.06, 0.06, 0.09, "#e2dccd", TINTED);
    p.rect(0, 0.9, 0.16, 0.1, "#7d766a");
    p.rect(0.84, 0.9, 0.16, 0.1, "#7d766a");
  });
  layer(FACADE.lobby, (p) => {
    p.rect(0, 0, 1, 1, "#d7d5cf", TINTED);
    p.rect(0.03, 0.08, 0.94, 0.9, "#5c6265");
    p.fade(0.03, 0.08, 0.94, 0.03, "rgba(0,0,0,.45)", "rgba(0,0,0,0)");
    for (let i = 0; i < 4; i++) {
      const x = 0.045 + i * 0.232;
      const door = i === 1 || i === 2;
      p.frame(x, 0.11, 0.216, door ? 0.15 : 0.57, 0.004, "#8a9194");
      p.rect(x, 0.11, 0.216, door ? 0.15 : 0.57, "#2c3a42", GLASS);
      p.frame(x, door ? 0.285 : 0.7, 0.216, door ? 0.685 : 0.27, 0.004, "#8a9194");
      p.rect(x, door ? 0.285 : 0.7, 0.216, door ? 0.685 : 0.27, "#222e35", GLASS);
    }
    for (const x of [0.478, 0.516]) p.rect(x, 0.55, 0.01, 0.18, "#d9dcdc");
    p.rect(0.277, 0.6, 0.45, 0.02, "#dfe6e8", 90);
  });
}

/** Lantai atas, satu petak per ubin. */
function uppers(layer: Layer): void {
  layer(FACADE.windowPlain, (p) => {
    p.plaster();
    p.window(0.2, 0.24, 0.6, 0.46, 3, 1);
    // Tritisan beton di atas jendela.
    p.rect(0.13, 0.14, 0.74, 0.045, "#dcd7cb", TINTED);
    p.tone(0.13, 0.185, 0.74, 0.03, "rgba(40,34,26,.34)");
  });
  layer(FACADE.windowAc, (p) => {
    p.plaster();
    p.window(0.09, 0.22, 0.48, 0.46, 2, 1, { frame: "#cfd3d2", vents: true });
    p.compressor(0.67, 0.46);
  });
  layer(FACADE.balcony, (p) => {
    p.plaster();
    p.rect(0.1, 0.08, 0.8, 0.88, "#a8a090", TINTED);
    p.fade(0.1, 0.08, 0.8, 0.3, "rgba(20,16,12,.5)", "rgba(20,16,12,0)");
    p.frame(0.17, 0.2, 0.3, 0.74, 0.014, "#6b4a35");
    p.rect(0.18, 0.21, 0.28, 0.48, "#2d3a40", GLASS);
    p.rect(0.31, 0.2, 0.02, 0.74, "#6b4a35");
    p.rect(0.18, 0.69, 0.28, 0.25, "#58392a");
    p.window(0.56, 0.24, 0.26, 0.42, 2, 1, { frame: "#e7e3d9", sill: false });
    // Jemuran di balkon.
    p.rect(0.12, 0.44, 0.76, 0.004, "#d8d8d2");
    for (const [x, w, h, color] of [[0.5, 0.08, 0.17, "#c8574a"], [0.6, 0.11, 0.13, "#e8e4da"], [0.73, 0.07, 0.19, "#4f7ea8"]] as const) {
      p.rect(x, 0.444, w, h, color);
      p.fade(x, 0.444, w, h, "rgba(255,255,255,.18)", "rgba(0,0,0,.28)", true);
    }
    p.rect(0, 0.93, 1, 0.07, "#d9d4c7", TINTED);
    p.tone(0, 0.925, 1, 0.006, "rgba(255,255,255,.4)");
    p.rect(0.02, 0.6, 0.96, 0.024, "#3d4345");
    for (let i = 0; i < 25; i++) p.rect(0.03 + i * 0.039, 0.62, 0.01, 0.32, "#3d4345");
    p.drip(0.05, 0.96, 0.9, 0.04, 0.4);
  });
  layer(FACADE.jalousie, (p) => {
    p.plaster();
    p.frame(0.22, 0.18, 0.56, 0.58, 0.022, "#efece4");
    for (const x of [0.225, 0.505]) {
      p.rect(x, 0.185, 0.27, 0.57, "#567867");
      p.slats(x + 0.022, 0.21, 0.226, 0.24, "#7da08d", "#33513f", PLAIN, 60);
      p.slats(x + 0.022, 0.48, 0.226, 0.25, "#7da08d", "#33513f", PLAIN, 60);
      p.tone(x + 0.264, 0.185, 0.006, 0.57, "rgba(0,0,0,.4)");
    }
    p.rect(0.16, 0.78, 0.68, 0.03, "#d7d2c5", TINTED);
    p.tone(0.16, 0.81, 0.68, 0.02, "rgba(40,34,26,.3)");
    p.drip(0.18, 0.82, 0.62, 0.18, 0.24);
  });
  layer(FACADE.roster, (p) => {
    p.plaster();
    p.rect(0.08, 0.14, 0.38, 0.66, "#c9c2b2", TINTED);
    for (let i = 0; i < 5; i++) {
      for (let j = 0; j < 9; j++) {
        const [x, y] = [0.095 + i * 0.072, 0.155 + j * 0.07];
        p.rect(x, y, 0.06, 0.058, "#2f2a24");
        p.tone(x, y, 0.06, 0.012, "rgba(0,0,0,.6)");
        p.path([[x, y + 0.029], [x + 0.03, y + 0.004], [x + 0.06, y + 0.029], [x + 0.03, y + 0.054]], "#cfc8b8", TINTED);
        p.path([[x + 0.016, y + 0.029], [x + 0.03, y + 0.017], [x + 0.044, y + 0.029], [x + 0.03, y + 0.041]], "#2f2a24");
      }
    }
    p.window(0.56, 0.26, 0.34, 0.44, 2, 1, { frame: "#8b8f8f" });
  });
  layer(FACADE.strip, (p) => {
    p.plaster();
    p.rect(0, 0.22, 1, 0.54, "#6d7375");
    p.fade(0, 0.2, 1, 0.05, "rgba(20,18,14,.55)", "rgba(20,18,14,0)");
    for (let i = 0; i < 3; i++) {
      p.frame(i / 3 + 0.012, 0.25, 1 / 3 - 0.024, 0.48, 0.005, "#8d9496");
      p.rect(i / 3 + 0.012, 0.25, 1 / 3 - 0.024, 0.48, "#2c3b42", GLASS);
    }
    p.rect(0, 0.76, 1, 0.035, "#bdb8ac", TINTED);
    p.drip(0, 0.8, 1, 0.2, 0.26);
  });
  layer(FACADE.curtain, (p) => {
    p.rect(0, 0, 1, 1, "#7b8386");
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 2; j++) {
        p.frame(i / 3 + 0.01, j / 2 + 0.01, 1 / 3 - 0.02, 1 / 2 - 0.02, 0.004, "#939b9e");
        p.rect(i / 3 + 0.01, j / 2 + 0.01, 1 / 3 - 0.02, 1 / 2 - 0.02, j ? "#33464f" : "#2a3b44", GLASS);
      }
    }
  });
  layer(FACADE.mallPanel, (p) => {
    p.rect(0, 0, 1, 1, "#e2dfd8", TINTED);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) p.tone(i / 8, j / 8, 1 / 8, 1 / 8, `rgba(90,84,72,${p.rnd() * 0.07})`);
    for (let i = 0; i <= 8; i++) {
      p.tone(i / 8 - 0.0015, 0, 0.003, 1, "rgba(80,74,62,.5)");
      p.tone(0, i / 8 - 0.0015, 1, 0.003, "rgba(80,74,62,.5)");
    }
    p.rect(0.02, 0.62, 0.96, 0.16, "#5c676c");
    for (let i = 0; i < 6; i++) p.rect(0.026 + i * 0.159, 0.628, 0.15, 0.144, "#39474e", GLASS);
    p.drip(0, 0.79, 1, 0.2, 0.2);
  });
  layer(FACADE.civic, (p) => {
    p.plaster(0.1);
    p.rect(0, 0, 1, 0.05, "#fbf9f4");
    p.tone(0, 0.05, 1, 0.018, "rgba(40,34,26,.28)");
    p.window(0.3, 0.17, 0.4, 0.6, 2, 3, { frame: "#fbf9f4" });
    for (const x of [0, 0.93]) {
      p.rect(x, 0, 0.07, 1, "#f8f5ee", TINTED);
      p.tone(x + 0.064, 0, 0.006, 1, "rgba(60,52,42,.3)");
    }
  });
  layer(FACADE.arch, (p) => {
    p.plaster();
    p.arch(0.23, 0.13, 0.54, 0.69, "#d9d3c5", TINTED);
    p.arch(0.245, 0.145, 0.51, 0.67, "#f3f0e8");
    p.arch(0.28, 0.18, 0.44, 0.62, "#2c373c", GLASS);
    p.rect(0.488, 0.18, 0.024, 0.62, "#f3f0e8");
    p.rect(0.28, 0.4, 0.44, 0.022, "#f3f0e8");
    p.rect(0.28, 0.6, 0.44, 0.016, "#f3f0e8");
    p.rect(0.46, 0.09, 0.08, 0.1, "#e8e2d5", TINTED);
    p.rect(0.2, 0.81, 0.6, 0.035, "#d9d4c8", TINTED);
    p.tone(0.2, 0.845, 0.6, 0.02, "rgba(40,34,26,.32)");
    p.drip(0.2, 0.85, 0.6, 0.15, 0.3);
  });
}

/** Dinding belakang ruangan, dilihat dari muka. Shader memakainya juga untuk dinding samping. */
function rooms(layer: Layer): void {
  const base = (p: Mason, wall: string, floor: string, tiles = 0) => {
    p.rect(0, 0, 1, 1, wall);
    p.fade(0, 0, 1, 0.3, "rgba(255,255,255,.12)", "rgba(255,255,255,0)");
    if (tiles) for (let i = 0; i < 12; i++) for (let j = 0; j < 5; j++) p.tone(i / 12, 1 - tiles + (j / 5) * tiles, 1 / 12 - 0.004, tiles / 5 - 0.004, "rgba(255,255,255,.2)");
    p.rect(0, 0.97, 1, 0.03, floor);
  };
  layer(FACADE.inside, (p) => {
    // Toko kelontong: rak penuh sampai atas dan lemari pendingin.
    base(p, "#c8c2ae", "#8b8374");
    p.rect(0.02, 0.16, 0.7, 0.81, "#7c5a3a");
    for (let j = 0; j < 6; j++) {
      p.tone(0.03, 0.18 + j * 0.13, 0.68, 0.118, "rgba(20,14,8,.62)");
      p.goods(0.035, 0.18 + j * 0.13, 0.67, 0.112);
    }
    p.rect(0.75, 0.24, 0.23, 0.73, "#d8dcdc");
    p.rect(0.77, 0.32, 0.19, 0.6, "#dff0f4");
    for (let j = 0; j < 5; j++) p.goods(0.775, 0.33 + j * 0.115, 0.18, 0.1);
    p.rect(0.75, 0.24, 0.23, 0.07, "#c23b2e");
    p.rect(0.36, 0.03, 0.26, 0.022, "#fffbe6");
  });
  layer(FACADE.inside + 1, (p) => {
    // Warung makan: keramik setengah dinding, daftar menu, kipas, dan meja.
    base(p, "#a8cdbf", "#8c8272", 0.42);
    p.rect(0.08, 0.14, 0.42, 0.26, "#f6e7b0");
    for (let i = 0; i < 6; i++) {
      p.rect(0.11, 0.17 + i * 0.035, 0.2 + p.rnd() * 0.08, 0.014, i ? "#5c2b1c" : "#b8281c");
      if (i) p.rect(0.41, 0.17 + i * 0.035, 0.06, 0.014, "#5c2b1c");
    }
    p.disc(0.64, 0.2, 0.07, "#e8ecec");
    p.disc(0.64, 0.2, 0.058, "#8b9a9a");
    p.disc(0.64, 0.2, 0.018, "#3e4a4a");
    p.disc(0.88, 0.17, 0.05, "#f8f6ee");
    p.rect(0.878, 0.135, 0.005, 0.04, "#333");
    p.rect(0.55, 0.42, 0.42, 0.18, "#b8c8cc");
    p.goods(0.56, 0.43, 0.4, 0.07);
    p.goods(0.56, 0.51, 0.4, 0.075);
    p.rect(0.54, 0.6, 0.44, 0.37, "#8d5a34");
    for (const x of [0.04, 0.29]) {
      p.rect(x, 0.66, 0.2, 0.03, "#c98a4c");
      for (const o of [0.015, 0.175]) p.rect(x + o, 0.69, 0.014, 0.28, "#6b4526");
      p.rect(x + 0.05, 0.6, 0.025, 0.06, "#c43a2c");
      p.rect(x + 0.085, 0.615, 0.03, 0.045, "#e9dfb8");
      p.rect(x + 0.03, 0.8, 0.055, 0.17, "#c83a34");
      p.rect(x + 0.12, 0.8, 0.055, 0.17, "#c83a34");
    }
  });
  layer(FACADE.inside + 2, (p) => {
    // Toko kain dan baju: gulungan kain berdiri dan gantungan.
    base(p, "#ded6c6", "#9a8c78");
    for (let j = 0; j < 3; j++) {
      p.tone(0.02, 0.1 + j * 0.13, 0.96, 0.115, "rgba(40,28,16,.45)");
      let x = 0.03;
      while (x < 0.95) {
        const w = 0.05 + p.rnd() * 0.03;
        const hue = Math.floor(p.rnd() * 360);
        for (let k = 0; k < 4; k++) p.rect(x, 0.118 + j * 0.13 + k * 0.024, w - 0.006, 0.021, `hsl(${(hue + k * 24) % 360},48%,${44 + p.rnd() * 22}%)`);
        x += w;
      }
      p.rect(0.02, 0.215 + j * 0.13, 0.96, 0.012, "#8a6440");
    }
    p.rect(0.04, 0.53, 0.92, 0.01, "#b8bcbc");
    for (let i = 0; i < 24; i++) {
      const x = 0.05 + i * 0.0378;
      const hue = Math.floor(p.rnd() * 360);
      const h = 0.24 + p.rnd() * 0.12;
      p.rect(x, 0.545, 0.034, h, `hsl(${hue},${30 + p.rnd() * 40}%,${38 + p.rnd() * 34}%)`);
      p.fade(x, 0.545, 0.034, h, "rgba(255,255,255,.2)", "rgba(0,0,0,.35)", true);
    }
    p.rect(0.36, 0.03, 0.26, 0.022, "#fffbe6");
  });
  layer(FACADE.inside + 3, (p) => {
    // Ruang tamu: sofa, lemari, foto keluarga, dan pintu bertirai.
    base(p, "#d9cdb4", "#a5937a");
    p.rect(0.7, 0.3, 0.24, 0.67, "#5e4029");
    p.rect(0.72, 0.33, 0.2, 0.64, "#a34a3e");
    for (let i = 0; i < 6; i++) p.fade(0.72 + i * 0.0333, 0.33, 0.0333, 0.64, "rgba(255,255,255,.14)", "rgba(0,0,0,.35)", true);
    p.rect(0.05, 0.4, 0.24, 0.57, "#76502f");
    for (let j = 0; j < 3; j++) p.goods(0.065, 0.42 + j * 0.13, 0.21, 0.115);
    p.rect(0.33, 0.7, 0.32, 0.27, "#6d7f6a");
    p.rect(0.31, 0.78, 0.36, 0.19, "#5c6e5a");
    p.fade(0.31, 0.78, 0.36, 0.19, "rgba(255,255,255,.14)", "rgba(0,0,0,.4)");
    for (const [x, y, w, h] of [[0.36, 0.3, 0.11, 0.15], [0.5, 0.33, 0.13, 0.1]] as const) {
      p.frame(x, y, w, h, 0.012, "#c9a65a");
      p.rect(x, y, w, h, "#8ca4a8");
      p.disc(x + w * 0.38, y + h * 0.5, 0.018, "#e0b793");
      p.disc(x + w * 0.66, y + h * 0.45, 0.018, "#d3a581");
    }
    p.disc(0.5, 0.1, 0.03, "#fff4cf");
  });
  layer(FACADE.inside + 4, (p) => {
    // Kantor: plafon lampu, sekat meja, layar, dan lemari arsip.
    base(p, "#c9cfcf", "#7f8586");
    for (const x of [0.1, 0.42, 0.74]) p.rect(x, 0.03, 0.18, 0.025, "#fbfdf6");
    p.rect(0.04, 0.42, 0.16, 0.55, "#8f979a");
    for (let i = 0; i < 4; i++) {
      p.tone(0.04, 0.42 + i * 0.137, 0.16, 0.006, "rgba(0,0,0,.45)");
      p.rect(0.1, 0.48 + i * 0.137, 0.04, 0.012, "#dfe3e3");
    }
    for (const x of [0.26, 0.52, 0.77]) {
      p.rect(x - 0.02, 0.56, 0.24, 0.41, "#6f8796");
      p.rect(x - 0.01, 0.72, 0.21, 0.02, "#d8c9a8");
      p.rect(x + 0.03, 0.61, 0.1, 0.075, "#20282c");
      p.rect(x + 0.036, 0.616, 0.088, 0.062, "#a9d0e2");
      p.rect(x + 0.07, 0.685, 0.02, 0.035, "#2b3134");
      p.rect(x + 0.14, 0.68, 0.05, 0.04, "#f1efe6");
    }
    p.rect(0.3, 0.2, 0.24, 0.18, "#f4f5f1");
    for (let i = 0; i < 5; i++) p.rect(0.32, 0.225 + i * 0.028, 0.1 + p.rnd() * 0.09, 0.008, "#4c6c98");
  });
  layer(FACADE.inside + 5, (p) => {
    // Bengkel dan gudang: papan alat, ban, rak besi, dan tumpukan kardus.
    base(p, "#a9a598", "#67615a");
    p.rect(0.05, 0.16, 0.44, 0.34, "#7d5f40");
    for (let i = 0; i < 26; i++) p.rect(0.07 + (i % 9) * 0.046, 0.18 + Math.floor(i / 9) * 0.105, 0.008 + p.rnd() * 0.014, 0.05 + p.rnd() * 0.04, ["#cfd3d3", "#c9412e", "#dfae33", "#34393b"][Math.floor(p.rnd() * 4)]);
    for (let i = 0; i < 5; i++) {
      p.disc(0.1 + i * 0.09, 0.88, 0.078, "#1d1e1e");
      p.disc(0.1 + i * 0.09, 0.88, 0.042, "#6f706a");
    }
    p.rect(0.56, 0.2, 0.4, 0.77, "#4c5a63");
    for (let j = 0; j < 4; j++) {
      p.tone(0.575, 0.22 + j * 0.19, 0.37, 0.165, "rgba(12,12,12,.55)");
      for (let i = 0; i < 4; i++) {
        const h = 0.08 + p.rnd() * 0.075;
        p.rect(0.58 + i * 0.09, 0.385 + j * 0.19 - h, 0.082, h, `hsl(${30 + p.rnd() * 10},${30 + p.rnd() * 20}%,${42 + p.rnd() * 18}%)`);
      }
    }
    p.rect(0.36, 0.03, 0.26, 0.022, "#fffbe6");
  });
}
