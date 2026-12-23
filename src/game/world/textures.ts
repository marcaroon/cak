import * as THREE from "three";
import { random } from "./pen";

/**
 * Semua tekstur dunia digambar saat runtime dengan canvas 2D, jadi tidak ada
 * berkas gambar yang perlu diunduh dan tidak ada lisensi pihak ketiga.
 * Berkas ini memuat pelat nama jalan dan daun; permukaan tanah dan dinding
 * digambar di Web Worker, lihat cityTextures.ts.
 */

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
  // Digambar dalam satuan 512 x 256, lalu dicetak dua kali lebih tajam.
  const w = 512;
  const h = 256;
  const canvas = document.createElement("canvas");
  canvas.width = w * 2;
  canvas.height = h * 2;
  const c = canvas.getContext("2d")!;
  c.scale(2, 2);
  const rnd = random(kind.length * 97);
  // Warna dasar transparan harus tetap kehijauan agar mipmap tidak menggelap di tepi.
  c.fillStyle = kind === "tabebuya" ? "rgba(224,150,178,0.004)" : "rgba(70,98,44,0.004)";
  c.fillRect(0, 0, w, h);
  drawBark(c, kind, h, rnd);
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
    const count = kind === "tabebuya" ? 1250 : 1350;
    for (let i = 0; i < count; i++) {
      // Beberapa ranting bergerombol, dengan celah di antaranya.
      const twig = Math.floor(rnd() * 9);
      const [tx, ty] = twig ? [Math.cos(twig * 0.785) * 66, Math.sin(twig * 0.785) * 66] : [0, 0];
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * (twig ? 52 : 60);
      const x = cx + tx + Math.cos(a) * r;
      const y = cy + ty + Math.sin(a) * r;
      if (Math.hypot(x - cx, y - cy) > 120) continue;
      const light = 20 + (i / count) * 20 + rnd() * 10;
      const blossom = kind === "tabebuya" && rnd() < 0.72;
      c.save();
      c.translate(x, y);
      c.rotate(rnd() * 6.28);
      if (blossom) {
        // Bunga terompet berkelopak lima.
        c.fillStyle = `hsl(${328 + rnd() * 16},${44 + rnd() * 20}%,${62 + (i / count) * 18}%)`;
        c.beginPath();
        for (let k = 0; k < 5; k++) c.ellipse(Math.cos(k * 1.257) * 2.3, Math.sin(k * 1.257) * 2.3, 2.3, 1.7, k * 1.257, 0, 6.28);
        c.fill();
        c.fillStyle = "rgba(236,190,90,.8)";
        c.fillRect(-0.6, -0.6, 1.2, 1.2);
      } else {
        c.fillStyle = `hsl(${78 + rnd() * 28},${26 + rnd() * 16}%,${light * 0.8}%)`;
        c.beginPath();
        c.moveTo(-7, 0);
        c.quadraticCurveTo(0, -4.2, 7, 0);
        c.quadraticCurveTo(0, 4.2, -7, 0);
        c.fill();
        c.strokeStyle = `hsla(${74},34%,${light * 1.25}%,.7)`;
        c.lineWidth = 0.6;
        c.beginPath();
        c.moveTo(-6, 0);
        c.lineTo(6, 0);
        c.stroke();
      }
      c.restore();
    }
  }
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Kulit batang di seperempat kiri kanvas: beralur untuk pohon peneduh, bercincin untuk palem. */
function drawBark(c: CanvasRenderingContext2D, kind: "shade" | "tabebuya" | "palm", h: number, rnd: () => number): void {
  const w = 128;
  const palm = kind === "palm";
  c.fillStyle = palm ? "#a29a89" : kind === "tabebuya" ? "#85796a" : "#75695a";
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) {
    c.fillStyle = rnd() < 0.5 ? "rgba(52,44,34,.13)" : "rgba(190,180,160,.12)";
    c.beginPath();
    c.ellipse(rnd() * w, rnd() * h, 3 + rnd() * 12, 5 + rnd() * 22, 0, 0, 6.28);
    c.fill();
  }
  if (palm) {
    for (let y = 0; y < h; y += 5 + rnd() * 3) {
      c.fillStyle = "rgba(48,40,30,.5)";
      c.fillRect(0, y, w, 0.9);
      c.fillStyle = "rgba(226,218,200,.35)";
      c.fillRect(0, y + 0.9, w, 1.1);
    }
  } else {
    // Alur tegak yang berkelok, putus-putus, dengan tepi terang di satu sisi.
    for (let i = 0; i < 300; i++) {
      let x = rnd() * w;
      let y = rnd() * h - 20;
      const thick = 0.35 + rnd() * rnd() * 1.3;
      const steps = 3 + Math.floor(rnd() * 7);
      for (let k = 0; k < steps; k++) {
        const nx = x + (rnd() - 0.5) * 3.4;
        const ny = y + 3 + rnd() * 5;
        for (const [o, color, wide] of [[0, "rgba(38,30,21,.46)", thick], [thick * 0.8, "rgba(196,184,162,.24)", thick * 0.6]] as const) {
          c.strokeStyle = color;
          c.lineWidth = wide;
          c.beginPath();
          c.moveTo(x + o, y);
          c.lineTo(nx + o, ny);
          c.stroke();
        }
        [x, y] = [nx, ny];
      }
    }
  }
  // Lumut kerak dan lumut hijau di bagian bawah.
  for (let i = 0; i < 26; i++) {
    c.fillStyle = rnd() < 0.55 ? "rgba(186,192,172,.3)" : "rgba(86,102,56,.3)";
    const [x, y] = [rnd() * w, h * (0.35 + rnd() * 0.65)];
    for (let k = 0; k < 9; k++) c.fillRect(x + (rnd() - 0.5) * 11, y + (rnd() - 0.5) * 9, 1 + rnd() * 2.6, 1 + rnd() * 2);
  }
}
