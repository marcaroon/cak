import * as THREE from "three";

/**
 * Satu gambar untuk semua tulisan di badan kendaraan: 28 petak stiker, dan baris terakhir
 * berisi huruf pelat nomor. Semua merek rekaan; kode dan jurusan angkot serta jurusan bus
 * mengikuti trayek yang tercatat (sumber di docs/KENDARAAN.md).
 */
const SIZE = { w: 2048, h: 1024, columns: 4, rows: 8 };
const CELL = { w: SIZE.w / SIZE.columns, h: SIZE.h / SIZE.rows };
/** Petak kosong: bidang gambarnya mengikuti warna dasar. */
export const BLANK = 31;
export const GLYPHS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ ·";
export const GLYPH_SLOTS = 40;

const FONT = '"Arial Narrow", "Liberation Sans Narrow", Arial, sans-serif';
const DARK = "#15171a";
const LIGHT = "#f4f2ea";

/** Pena dengan tinggi petak 100 satuan dan lebar menurut bentuk bidangnya di model. */
class Pen {
  constructor(readonly c: CanvasRenderingContext2D, readonly wide: number) {}

  text(words: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = "center", room = this.wide * 0.94, weight = "bold"): void {
    const { c } = this;
    c.font = `${weight} ${size}px ${FONT}`;
    c.fillStyle = color;
    c.textAlign = align;
    c.textBaseline = "middle";
    c.fillText(words, x, y, room);
  }

  bar(x: number, y: number, w: number, h: number, color: string): void {
    this.c.fillStyle = color;
    this.c.fillRect(x, y, w, h);
  }

  shape(points: readonly [number, number][], color: string): void {
    const { c } = this;
    c.fillStyle = color;
    c.beginPath();
    for (const [x, y] of points) c.lineTo(x, y);
    c.fill();
  }

  disc(x: number, y: number, r: number, color: string): void {
    this.c.fillStyle = color;
    this.c.beginPath();
    this.c.arc(x, y, r, 0, Math.PI * 2);
    this.c.fill();
  }
}

interface Art {
  /** Lebar dibagi tinggi bidangnya di model. */
  aspect: number;
  draw(pen: Pen): void;
}

const lynSide = (code: string): Art => ({
  aspect: 2.25,
  draw(p) {
    p.disc(p.wide / 2, 50, 44, LIGHT);
    p.text(code, p.wide / 2, 54, 74, DARK);
  },
});
const lynBoard = (code: string, route: string): Art => ({
  aspect: 4.9,
  draw(p) {
    p.text(code, 44, 54, 84, "#b3161c");
    p.text(route, 88, 54, 54, DARK, "left", p.wide - 100);
  },
});
const board = (route: string): Art => ({ aspect: 7.3, draw: (p) => p.text(route, p.wide / 2, 54, 78, "#ffb02e") });
const box = (name: string, note: string, main: string, accent: string): Art => ({
  aspect: 3,
  draw(p) {
    p.shape([[0, 88], [p.wide, 70], [p.wide, 82], [0, 100]], accent);
    p.text(name, p.wide / 2, 36, 42, main);
    p.text(note, p.wide / 2, 66, 15, main, "center", p.wide * 0.8, "normal");
  },
});
const slogan = (words: string, main: string, accent: string, aspect = 2.53): Art => ({
  aspect,
  draw(p) {
    p.c.lineJoin = "round";
    p.c.lineWidth = 9;
    p.c.strokeStyle = accent;
    p.c.font = `italic bold 52px ${FONT}`;
    p.c.textAlign = "center";
    p.c.textBaseline = "middle";
    p.c.strokeText(words, p.wide / 2, 48, p.wide * 0.9);
    p.text(words, p.wide / 2, 48, 52, main, "center", p.wide * 0.9, "italic bold");
    p.bar(p.wide * 0.12, 84, p.wide * 0.76, 5, accent);
  },
});

const ARTS = {
  lynD: lynSide("D"), lynM: lynSide("M"), lynO: lynSide("O"), lynP: lynSide("P"),
  boardD: lynBoard("D", "JOYOBOYO – PS. TURI"), boardM: lynBoard("M", "JOYOBOYO – JMP"), boardO: lynBoard("O", "KEPUTIH – JMP"), boardP: lynBoard("P", "JOYOBOYO – KENJERAN"),
  taxi: {
    aspect: 5.07,
    draw(p) {
      p.bar(0, 84, p.wide, 8, "#e0a81c");
      p.disc(48, 42, 32, "#e0a81c");
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
        p.disc(48 + Math.cos(a) * 13, 42 + Math.sin(a) * 13, 9, "#1d4f8f");
      }
      p.text("KENANGA TAKSI", 96, 46, 54, "#1d4f8f", "left", p.wide - 110);
    },
  },
  roof: { aspect: 2.92, draw: (p) => p.text("TAKSI", p.wide / 2, 55, 88, "#ffd98a") },
  busSide: {
    aspect: 7.86,
    draw(p) {
      p.shape([[0, 100], [p.wide * 0.32, 0], [p.wide * 0.36, 0], [p.wide * 0.04, 100]], LIGHT);
      p.shape([[p.wide * 0.05, 100], [p.wide * 0.37, 0], [p.wide * 0.385, 0], [p.wide * 0.065, 100]], "#f2b01e");
      p.text("BUS KOTA SURABAYA", p.wide * 0.42, 54, 62, LIGHT, "left", p.wide * 0.55);
    },
  },
  busPurabaya: board("PURABAYA – PERAK"),
  busBenowo: board("BENOWO – TUNJUNGAN"),
  travel: {
    aspect: 3.57,
    draw(p) {
      p.shape([[0, 74], [p.wide, 60], [p.wide, 70], [0, 88]], "#c33a24");
      p.text("TRAVEL BRANTAS", p.wide / 2, 36, 44, "#1c3f73");
    },
  },
  ambulance: {
    aspect: 3.57,
    draw(p) {
      p.bar(0, 80, p.wide, 14, "#c01a20");
      p.text("AMBULANS", p.wide / 2, 42, 70, "#c01a20");
    },
  },
  kerupuk: box("KERUPUK CAP REK", "GURIH · RENYAH · ASLI SUROBOYO", "#1f5d9c", "#1f5d9c"),
  kalimas: box("EKSPEDISI KALIMAS", "ANTARPULAU · LEWAT TANJUNG PERAK", "#14603d", "#e2a21b"),
  roti: box("ROTI SEMANGGI", "HANGAT TIAP PAGI", "#8c3d16", "#d98a2b"),
  balok: box("ES BALOK UJUNG", "KIRIM 24 JAM", "#0f6f94", "#5fc0dc"),
  alon: slogan("ALON-ALON WAE", "#ffd23c", "#16181b"),
  ibu: slogan("DOA IBU", "#ffffff", "#b3161c"),
  ngopi: slogan("OJO LALI NGOPI", "#ffffff", "#1c5c38"),
  sayur: slogan("SAYUR SEGAR", "#ffffff", "#1c5c38", 4.13),
  ojek: {
    aspect: 1.81,
    draw(p) {
      p.text("ANTAR", p.wide / 2, 32, 44, LIGHT);
      p.text("REK!", p.wide / 2, 72, 50, "#ffd23c");
    },
  },
  swoosh: {
    aspect: 6,
    draw(p) {
      p.shape([[0, 18], [p.wide * 0.82, 44], [p.wide, 86], [p.wide * 0.3, 62]], "#d8dadd");
      p.shape([[p.wide * 0.1, 50], [p.wide * 0.7, 72], [p.wide * 0.86, 92], [p.wide * 0.28, 82]], "#c8312a");
    },
  },
  racing: {
    aspect: 3.4,
    draw(p) {
      p.shape([[0, 0], [p.wide * 0.3, 0], [p.wide * 0.72, 100], [p.wide * 0.5, 100]], LIGHT);
      p.shape([[p.wide * 0.36, 0], [p.wide * 0.44, 0], [p.wide * 0.86, 100], [p.wide * 0.78, 100]], DARK);
      p.text("150", p.wide * 0.2, 74, 40, LIGHT, "center", 80, "italic bold");
    },
  },
  arek: {
    aspect: 4,
    draw(p) {
      p.bar(6, 12, p.wide - 12, 76, LIGHT);
      p.text("AREK SUROBOYO", p.wide / 2, 52, 48, "#14603d", "center", p.wide * 0.88);
    },
  },
  becak: {
    aspect: 1.76,
    draw(p) {
      p.bar(8, 8, p.wide - 16, 84, "#e6d9b4");
      p.shape([[14, 86], [54, 34], [94, 86]], "#2f7a4a");
      p.shape([[66, 86], [112, 26], [162, 86]], "#25603a");
      p.disc(134, 26, 12, "#d8542b");
      p.bar(14, 72, p.wide - 28, 14, "#3b7fb4");
    },
  },
} satisfies Record<string, Art>;

export type ArtName = keyof typeof ARTS;
const NAMES = Object.keys(ARTS) as ArtName[];

/** Nomor petak samping, belakang, dan depan dalam satu bilangan; lihat `artAt` di FleetView. */
export function cells(side?: ArtName, rear?: ArtName, front?: ArtName): number {
  const id = (name?: ArtName) => (name ? NAMES.indexOf(name) : BLANK);
  return id(side) + id(rear) * 32 + id(front) * 1024;
}

/** Semua petak harus muat di atas baris huruf. */
export const CELL_COUNT = NAMES.length;
export const CELL_ROOM = SIZE.columns * (SIZE.rows - 1);

export function liveryAtlas(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = SIZE.w;
  canvas.height = SIZE.h;
  const c = canvas.getContext("2d")!;
  NAMES.forEach((name, i) => {
    const art: Art = ARTS[name];
    const wide = 100 * art.aspect;
    c.save();
    c.translate((i % SIZE.columns) * CELL.w, Math.floor(i / SIZE.columns) * CELL.h);
    c.beginPath();
    c.rect(1, 1, CELL.w - 2, CELL.h - 2);
    c.clip();
    c.scale(CELL.w / wide, CELL.h / 100);
    art.draw(new Pen(c, wide));
    c.restore();
  });
  const slot = SIZE.w / GLYPH_SLOTS;
  c.font = `bold 118px ${FONT}`;
  c.fillStyle = "#ffffff";
  c.textAlign = "center";
  c.textBaseline = "middle";
  [...GLYPHS].forEach((g, i) => c.fillText(g, (i + 0.5) * slot, SIZE.h - CELL.h / 2 + 8, slot - 7));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.premultiplyAlpha = true;
  texture.anisotropy = anisotropy;
  return texture;
}
