import * as THREE from "three";
import { SURFACE, SURFACE_LAYERS } from "./layers";
import { arrayTexture, Pen, random } from "./pen";

/**
 * Semua tekstur dunia digambar saat runtime dengan canvas 2D, jadi tidak ada
 * berkas gambar yang perlu diunduh dan tidak ada lisensi pihak ketiga.
 * Berkas ini memuat permukaan tanah, pelat nama jalan, dan daun;
 * dinding dan papan toko ada di facadeTextures.ts.
 */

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
  layer(SURFACE.yard, 0.9, (p) => {
    // Rabat semen berpetak 1 m, sebagian diganti ubin teraso.
    p.rect(0, 0, 1, 1, "#7a756b");
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        const v = 142 + p.rnd() * 26;
        p.color.fillStyle = `rgb(${v},${v - 5},${v - 14})`;
        p.color.fillRect((x / 4) * size + 1.5, (y / 4) * size + 1.5, size / 4 - 3, size / 4 - 3);
      }
    }
    p.blotches(40, 0.05, 0.25, ["#857f72", "#b3ad9f", "#6f695d"], 0.35);
    p.blotches(14, 0.02, 0.06, ["#4b463d", "#3f3b34"], 0.35);
    p.grain(24);
  });
  layer(SURFACE.tactile, 0.8, (p) => {
    p.rect(0, 0, 1, 1, "#8a6d1c");
    const n = 7;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const v = p.rnd() * 16;
        p.color.fillStyle = `rgb(${206 + v},${160 + v},${44 + v})`;
        p.color.fillRect((x / n) * size + 1.5, (y / n) * size + 1.5, size / n - 3, size / n - 3);
        for (let j = 0; j < 4; j++) {
          for (let i = 0; i < 4; i++) {
            const [cx, cy] = [((x + (i + 0.5) / 4) / n) * size, ((y + (j + 0.5) / 4) / n) * size];
            p.color.fillStyle = "rgba(90,64,8,.55)";
            p.color.beginPath();
            p.color.arc(cx + 1, cy + 1.4, 5, 0, 6.2832);
            p.color.fill();
            p.color.fillStyle = "#f0c65a";
            p.color.beginPath();
            p.color.arc(cx, cy, 4.2, 0, 6.2832);
            p.color.fill();
          }
        }
      }
    }
    p.blotches(20, 0.05, 0.2, ["#6b5a30", "#8f8052"], 0.4);
    p.grain(16);
  });
  return arrayTexture(data, size, SURFACE_LAYERS, anisotropy);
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
