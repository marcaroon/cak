export const SIGN_WORDS: [string, string, string, string?][] = [
  ["TOKO EMAS", "#8c1d18", "#ffd766"], ["RAWON", "#f4c531", "#7a1712", "nasi · soto · sate"], ["APOTEK", "#ffffff", "#1c7a45", "buka 24 jam"], ["BATIK", "#5a2e1b", "#f3dfb4", "grosir & eceran"],
  ["KOPI", "#26221f", "#f2e6cf", "seduh manual"], ["FOTOKOPI", "#1f4fa3", "#ffffff", "jilid · laminasi"], ["SOTO AYAM", "#f7ead0", "#b3261e", "khas Surabaya"], ["OPTIK", "#ffffff", "#0d5c8c"],
  ["RUJAK CINGUR", "#c62f22", "#fff3d0"], ["ELEKTRONIK", "#143b78", "#ffffff", "servis & suku cadang"], ["TOKO KAIN", "#7c2450", "#ffe9c9"], ["SALON", "#f6d4dc", "#8b2147"],
  ["LONTONG BALAP", "#2d6a3c", "#fff6d8"], ["BENGKEL", "#f2b51d", "#1d1d1d", "ban · oli · aki"], ["PENJAHIT", "#e9e3d4", "#3a2f28"], ["ROTI & KUE", "#f7e7c4", "#8a4a1d"],
  ["TOKO BUKU", "#23405e", "#f4efe2"], ["BAKSO", "#b81f1f", "#ffffff", "urat · halus"], ["KACAMATA", "#ffffff", "#24304a"], ["GADO-GADO", "#3f7a37", "#ffffff"],
  ["SEPATU & TAS", "#2b2b2f", "#ffffff"], ["JAM TANGAN", "#0f3b3a", "#f0d9a0"], ["TAHU TEK", "#f0c02a", "#23201b"], ["WARUNG", "#1d6b8f", "#ffffff", "es · kopi · mi"],
  ["PERCETAKAN", "#e5e8ea", "#a3231c"], ["ALAT TULIS", "#f6f1e4", "#1a4d8f"], ["SATE KLOPO", "#7a1d16", "#ffe6b0"], ["MEBEL", "#5b4632", "#f5ead7"],
  ["KAFE", "#e8dcc6", "#3a2a1f", "lantai 2"], ["ES KRIM", "#fdf3e7", "#c4476a"], ["LUMPIA", "#d9471f", "#fff4d6"], ["KANTOR POS KILAT", "#ffffff", "#d06216"],
];

interface Ad {
  title: string;
  sub: string;
  sky: [string, string];
  ink: string;
  art: "monument" | "bridge" | "bowl" | "bus" | "flower" | "book";
}
/** Reklame rekaan sendiri tanpa merek nyata. */
export const ADS: Ad[] = [
  { title: "KOTA PAHLAWAN", sub: "Surabaya, 10 November", sky: ["#b5281f", "#f0a03c"], ink: "#fff6e0", art: "monument" },
  { title: "SURAMADU", sub: "Sunset di ujung jembatan", sky: ["#23406f", "#f2915a"], ink: "#fff1dc", art: "bridge" },
  { title: "PEKAN RAWON", sub: "Satu kota, seratus kuah", sky: ["#f5d254", "#ee9c2e"], ink: "#5a1712", art: "bowl" },
  { title: "AYO NAIK BUS", sub: "Jalan lancar, udara segar", sky: ["#1b7f74", "#9fd8b4"], ink: "#ffffff", art: "bus" },
  { title: "TABEBUYA MEKAR", sub: "Musim bunga di Surabaya", sky: ["#8cc7e8", "#fbd8e4"], ink: "#8c2356", art: "flower" },
  { title: "PASAR BUKU LAMA", sub: "Setiap Sabtu malam", sky: ["#2f2a52", "#79518a"], ink: "#ffe9b8", art: "book" },
];

export function drawAd(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, ad: Ad): void {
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

export function drawSign(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, title: string, bg: string, fg: string, sub: string | undefined, font: number): void {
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

export interface Banner {
  title: string;
  sub?: string;
  cloth: string;
  ink: string;
  trim: string;
  /** Gambar di kedua ujung kain. */
  art?: "fish" | "duck" | "bowl" | "glass" | "flag";
}
/** Tulisan resmi di lapisan `notice`; urutannya sama dengan NOTICE di layers.ts. */
export const OFFICIAL_SIGNS: Banner[] = [
  { title: "POLISI", cloth: "#17418f", ink: "#ffffff", trim: "#ffffff" },
  { title: "HALTE", cloth: "#e8e6dc", ink: "#175c44", trim: "#175c44" },
  { title: "DILARANG INJAK RUMPUT", cloth: "#1c6e45", ink: "#ffffff", trim: "#ffffff" },
  { title: "TAMAN KOTA", cloth: "#1c6e45", ink: "#ffffff", trim: "#e7c44a" },
];
/** Kain tenda kaki lima dan spanduk umum. Tidak ada merek atau nama usaha nyata. */
export const BANNERS: Banner[] = [
  { title: "PECEL LELE", sub: "ayam · lele · tempe penyet", cloth: "#f3e9cf", ink: "#c3271b", trim: "#1f7a3f", art: "fish" },
  { title: "SOTO LAMONGAN", sub: "koya gurih · es teh", cloth: "#f6e36b", ink: "#a3180f", trim: "#a3180f", art: "bowl" },
  { title: "BEBEK GORENG", sub: "sambal pencit", cloth: "#f1ede2", ink: "#1d4f9c", trim: "#d0271d", art: "duck" },
  { title: "ES DEGAN", sub: "segar tanpa pengawet", cloth: "#1f8f4c", ink: "#fff7c9", trim: "#fff7c9", art: "glass" },
  { title: "TAHU CAMPUR", sub: "asli, pedas sesuai selera", cloth: "#fbf3df", ink: "#7a2312", trim: "#e09a20", art: "bowl" },
  { title: "NASI GORENG", sub: "mi goreng · kwetiau", cloth: "#d8332a", ink: "#fff1b8", trim: "#ffd447", art: "bowl" },
  { title: "SELAMAT DATANG", sub: "jaga kebersihan kampung kita", cloth: "#b3221c", ink: "#ffffff", trim: "#ffffff", art: "flag" },
  { title: "KAMPUNG HIJAU", sub: "tamu harap lapor", cloth: "#1c6e45", ink: "#fdf6d6", trim: "#e7c44a" },
  { title: "KERJA BAKTI", sub: "setiap Minggu pagi", cloth: "#f4f1e6", ink: "#1b5e92", trim: "#c4261d", art: "flag" },
  { title: "PELAN-PELAN", sub: "banyak anak bermain", cloth: "#f5c72f", ink: "#1c1a17", trim: "#1c1a17" },
  { title: "DONOR DARAH", sub: "Sabtu ini di balai warga", cloth: "#ffffff", ink: "#c01f24", trim: "#c01f24" },
  { title: "PASAR MALAM", sub: "kuliner dan permainan", cloth: "#3b2a63", ink: "#ffd766", trim: "#f08a3c" },
];

export function drawBanner(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, b: Banner): void {
  c.save();
  c.fillStyle = b.cloth;
  c.fillRect(x, y, w, h);
  c.fillStyle = b.trim;
  c.fillRect(x, y, w, h * 0.055);
  c.fillRect(x, y + h * 0.945, w, h * 0.055);
  const room = b.art ? 0.6 : 0.88;
  c.fillStyle = b.ink;
  c.textAlign = "center";
  c.textBaseline = "middle";
  let px = h * 0.52;
  const font = () => (c.font = `900 ${px}px Impact, 'Arial Black', sans-serif`);
  font();
  const width = c.measureText(b.title).width;
  if (width > w * room) px *= (w * room) / width;
  font();
  c.lineWidth = h * 0.03;
  c.strokeStyle = b.trim;
  c.globalAlpha = 0.35;
  c.strokeText(b.title, x + w / 2 + h * 0.02, y + h * 0.44);
  c.globalAlpha = 1;
  c.fillText(b.title, x + w / 2, y + h * (b.sub ? 0.42 : 0.52));
  if (b.sub) {
    c.font = `700 ${h * 0.155}px 'Trebuchet MS', Arial, sans-serif`;
    c.fillText(b.sub, x + w / 2, y + h * 0.8, w * room);
  }
  if (b.art) for (const s of [-1, 1]) {
    c.save();
    c.translate(x + w * (0.5 + s * 0.41), y + h * 0.5);
    c.scale(h * 0.34 * s, h * 0.34);
    drawFood(c, b);
    c.restore();
  }
  c.restore();
}

/** Lukisan sederhana seperti di kain tenda, digambar di kotak -1..1. */
function drawFood(c: CanvasRenderingContext2D, b: Banner): void {
  const blob = (px: number, py: number, rx: number, ry: number, color: string, turn = 0) => {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(px, py, rx, ry, turn, 0, 6.2832);
    c.fill();
  };
  switch (b.art) {
    case "fish":
      blob(0.1, 0, 0.85, 0.34, "#4d5a5e");
      blob(0.15, 0.1, 0.72, 0.2, "#c9ccc2");
      c.fillStyle = "#4d5a5e";
      c.beginPath();
      c.moveTo(-0.62, 0);
      c.lineTo(-1.1, -0.42);
      c.lineTo(-1, 0.42);
      c.fill();
      blob(0.68, -0.08, 0.07, 0.07, "#111");
      break;
    case "duck":
      blob(-0.1, 0.25, 0.72, 0.45, "#e9b23c");
      blob(0.5, -0.4, 0.3, 0.3, "#e9b23c");
      blob(0.32, -0.05, 0.2, 0.4, "#e9b23c", 0.4);
      blob(0.86, -0.36, 0.2, 0.09, "#d2601f");
      blob(0.56, -0.48, 0.05, 0.05, "#111");
      blob(-0.2, 0.2, 0.4, 0.22, "#c98f22");
      break;
    case "bowl":
      blob(0, -0.05, 0.9, 0.3, "#fff");
      blob(0, -0.05, 0.76, 0.22, "#c98325");
      blob(-0.25, -0.08, 0.2, 0.1, "#f7edc8");
      blob(0.25, -0.05, 0.24, 0.1, "#5f8f34");
      c.fillStyle = "#e9e6dc";
      c.beginPath();
      c.arc(0, 0, 0.86, 0.1, Math.PI - 0.1);
      c.fill();
      break;
    case "glass":
      c.fillStyle = "rgba(255,255,255,.85)";
      c.beginPath();
      c.moveTo(-0.5, -0.7);
      c.lineTo(0.5, -0.7);
      c.lineTo(0.34, 0.9);
      c.lineTo(-0.34, 0.9);
      c.fill();
      blob(0, -0.2, 0.3, 0.3, "#e9f3d0");
      blob(0.42, -0.72, 0.36, 0.3, "#8a5a2c");
      break;
    case "flag":
      c.fillStyle = "#d3211b";
      c.fillRect(-0.7, -0.6, 1.4, 0.55);
      c.fillStyle = "#fff";
      c.fillRect(-0.7, -0.05, 1.4, 0.55);
  }
}
