import type { Mason } from "./facadeTextures";
import { GLYPHS } from "./alleyProps";
import { FACADE, GLYPH_GRID, MURAL_LAYERS } from "./layers";
import { GLASS, PLAIN, TINTED } from "./pen";

type Layer = (index: number, draw: (p: Mason) => void, grain?: number) => void;

const CREAM = "#e9e2d0";

/** Papan kecil di gang. Nama usaha rekaan. Dua kolom, empat baris, dibaca dari atas. */
export const NOTICES: [title: string, sub: string, bg: string, fg: string][] = [
  ["HARAP TURUN", "motor dituntun, mesin dimatikan", "#f3efe2", "#b3211c"],
  ["POS KAMLING", "RT 03 / RW 05", "#1c5f45", "#fff2c4"],
  ["WARUNG BU SRI", "kopi · mi instan · es teh", "#f2c230", "#8c1d18"],
  ["MUSALA AL-IKHLAS", "luruskan dan rapatkan saf", "#0f6e54", "#ffffff"],
  ["AWAS ANAK-ANAK", "pelan-pelan, banyak yang bermain", "#f0b429", "#1f1d1a"],
  ["TERIMA JAHITAN", "permak celana dan kebaya", "#e8eef0", "#25508c"],
  ["KOS PUTRI", "hubungi rumah nomor 12", "#fbfaf4", "#a02b62"],
  ["JAGA KEBERSIHAN", "buang sampah pada tempatnya", "#2f7f4c", "#ffffff"],
];

/** Tekstur rumah dan gang kampung. Pintu dan jendela mengisi satu ubin penuh, jadi bisa dipasang di mana saja. */
export function paintKampung(layer: Layer): void {
  doors(layer);
  windows(layer);
  skins(layer);
  paver(layer);
  for (let l = 0; l < MURAL_LAYERS; l++) layer(FACADE.mural + l, (p) => {
    mural(p, 0, l * 2);
    mural(p, 0.5, l * 2 + 1);
    p.blotches(20, 0.03, 0.14, ["#8d8778", "#e8e2d2"], 0.22);
    for (let i = 0; i < 8; i++) p.drip(p.rnd(), p.rnd() * 0.4, 0.05, 0.4, 0.22);
  }, 8);
  layer(FACADE.notice, (p) => {
    p.rect(0, 0, 1, 1, "#777");
    NOTICES.forEach(([title, sub, bg, fg], i) => {
      const [x, y] = [(i % 2) * 0.5, Math.floor(i / 2) * 0.25];
      p.rect(x, y, 0.5, 0.25, bg);
      const w = 0.012;
      p.rect(x + w, y + w, 0.5 - w * 2, 0.006, fg);
      p.rect(x + w, y + 0.25 - w - 0.006, 0.5 - w * 2, 0.006, fg);
      p.rect(x + w, y + w, 0.006, 0.25 - w * 2, fg);
      p.rect(x + 0.5 - w - 0.006, y + w, 0.006, 0.25 - w * 2, fg);
      const size = Math.min(0.088, 0.74 / title.length);
      p.write(title, x + 0.25, y + 0.1, size, fg, "800 {}px 'Arial Narrow', Arial, sans-serif");
      p.write(sub, x + 0.25, y + 0.182, Math.min(0.036, 0.84 / sub.length), fg, "600 {}px Arial, sans-serif");
      p.drip(x + 0.03, y + 0.02, 0.44, 0.2, 0.3, "110,72,40");
    });
  }, 5);
  layer(FACADE.glyph, (p) => {
    // Huruf krem di atas cat papan; petak terakhir kosong untuk papannya sendiri.
    p.rect(0, 0, 1, 1, "#ffffff", TINTED);
    const [c, m] = [p.color, p.mask];
    for (const [i, char] of [...GLYPHS].entries()) {
      const [x, y] = [((i % GLYPH_GRID) + 0.5) / GLYPH_GRID, (Math.floor(i / GLYPH_GRID) + 0.53) / GLYPH_GRID];
      for (const [ctx, color] of [[c, "#fbeecb"], [m, `rgb(${PLAIN},${PLAIN},${PLAIN})`]] as const) {
        ctx.fillStyle = color;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `800 ${(0.86 / GLYPH_GRID) * p.size}px 'Arial Narrow', Arial, sans-serif`;
        ctx.fillText(char, x * p.size, y * p.size, (0.86 / GLYPH_GRID) * p.size);
      }
    }
  }, 0);
}

/** Paving kotak 25 cm: sebagian dicat warna kampung, sebagian dibiarkan semen. Satu ubin tekstur = 2 m. */
function paver(layer: Layer): void {
  layer(FACADE.paver, (p) => {
    p.rect(0, 0, 1, 1, "#6f6a60");
    const n = 8;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const v = 176 + Math.floor(p.rnd() * 44);
      const plain = (i + j) % 4 === 0;
      p.rect(i / n + 0.004, j / n + 0.004, 1 / n - 0.008, 1 / n - 0.008, plain ? `rgb(${v - 22},${v - 26},${v - 36})` : `rgb(${v},${v},${v})`, plain ? PLAIN : TINTED);
      p.tone(i / n + 0.004, j / n + 0.004, 1 / n - 0.008, 0.005, "rgba(255,255,255,.2)");
      p.tone(i / n + 0.004, (j + 1) / n - 0.01, 1 / n - 0.008, 0.006, "rgba(0,0,0,.3)");
    }
    // Cat yang aus di jalur kaki dan ban.
    p.blotches(34, 0.03, 0.13, ["#8c8679", "#9b9486", "#5e5a50"], 0.55);
  }, 14);
}

/** Lubang angin di atas pintu dan jendela. */
function vents(p: Mason, x: number, y: number, w: number, h: number, n: number): void {
  for (let i = 0; i < n; i++) {
    p.rect(x + (i / n) * w + 0.008, y, w / n - 0.016, h, "#2c2721");
    p.tone(x + (i / n) * w + 0.008, y, w / n - 0.016, h * 0.25, "rgba(0,0,0,.5)");
  }
}

function panel(p: Mason, x: number, y: number, w: number, h: number): void {
  p.tone(x, y, w, h, "rgba(0,0,0,.16)");
  p.tone(x, y, w, 0.006, "rgba(0,0,0,.45)");
  p.tone(x, y, 0.008, h, "rgba(0,0,0,.3)");
  p.tone(x, y + h - 0.006, w, 0.006, "rgba(255,255,255,.35)");
  p.tone(x + w - 0.008, y, 0.008, h, "rgba(255,255,255,.22)");
}

function doors(layer: Layer): void {
  // 0: pintu kupu-kupu rumah lama, daun berkisi di atas dan panel di bawah.
  layer(FACADE.homeDoor, (p) => {
    p.rect(0, 0, 1, 1, CREAM);
    p.fade(0, 0, 1, 1, "rgba(80,66,46,.28)", "rgba(80,66,46,.12)");
    vents(p, 0.08, 0.035, 0.84, 0.09, 7);
    for (const x of [0.07, 0.505]) {
      p.rect(x, 0.165, 0.425, 0.835, "#d9d9d5", TINTED);
      p.slats(x + 0.06, 0.2, 0.305, 0.36, "#d2d2cd", "#4b4b48", TINTED, 58);
      panel(p, x + 0.06, 0.61, 0.305, 0.14);
      panel(p, x + 0.06, 0.78, 0.305, 0.17);
      p.tone(x + 0.417, 0.165, 0.008, 0.835, "rgba(0,0,0,.55)");
    }
    p.rect(0.47, 0.575, 0.03, 0.045, "#c5a24e");
    p.fade(0.07, 0.9, 0.86, 0.1, "rgba(60,46,30,0)", "rgba(60,46,30,.5)");
  });
  // 1: pintu tunggal kayu dengan kusen bercat dan kaca kecil.
  layer(FACADE.homeDoor + 1, (p) => {
    p.rect(0, 0, 1, 1, "#e4e4e0", TINTED);
    p.tone(0.06, 0, 0.012, 1, "rgba(0,0,0,.3)");
    vents(p, 0.12, 0.03, 0.76, 0.08, 4);
    p.rect(0.1, 0.14, 0.8, 0.86, "#7a4e2e");
    p.fade(0.1, 0.14, 0.8, 0.86, "rgba(0,0,0,.34)", "rgba(255,214,168,.1)");
    for (const [x, y, w, h] of [[0.18, 0.2, 0.29, 0.33], [0.53, 0.2, 0.29, 0.33], [0.18, 0.6, 0.64, 0.14], [0.18, 0.79, 0.64, 0.15]] as const) panel(p, x, y, w, h);
    p.rect(0.8, 0.55, 0.05, 0.06, "#cfb25d");
    p.fade(0.1, 0.9, 0.8, 0.1, "rgba(40,30,20,0)", "rgba(40,30,20,.45)");
  });
  // 2: pintu lipat besi, tempat motor masuk rumah.
  layer(FACADE.homeDoor + 2, (p) => {
    p.rect(0, 0, 1, 1, "#dcdcd8", TINTED);
    const n = 14;
    for (let i = 0; i < n; i++) {
      p.fade(i / n, 0.06, 0.5 / n, 0.94, "rgba(0,0,0,.42)", "rgba(255,255,255,.16)", true);
      p.fade((i + 0.5) / n, 0.06, 0.5 / n, 0.94, "rgba(255,255,255,.16)", "rgba(0,0,0,.3)", true);
    }
    for (const y of [0.06, 0.34, 0.62, 0.92]) p.tone(0, y, 1, 0.012, "rgba(0,0,0,.4)");
    p.rect(0, 0, 1, 0.055, "#8f8c86");
    p.rect(0.49, 0.5, 0.022, 0.06, "#4a4a48");
    p.blotches(14, 0.03, 0.12, ["#7c4a2c", "#5e564c"], 0.4);
    p.fade(0, 0.85, 1, 0.15, "rgba(90,56,32,0)", "rgba(90,56,32,.45)");
  });
  // 3: pintu ganda rumah yang lebih baru, separuh kaca.
  layer(FACADE.homeDoor + 3, (p) => {
    p.rect(0, 0, 1, 1, "#f0efea");
    p.fade(0, 0, 1, 1, "rgba(90,84,74,.2)", "rgba(90,84,74,.06)");
    for (const x of [0.06, 0.51]) {
      p.rect(x, 0.06, 0.43, 0.94, "#8a5a34", PLAIN);
      p.fade(x, 0.06, 0.43, 0.94, "rgba(0,0,0,.28)", "rgba(255,220,176,.12)");
      p.rect(x + 0.09, 0.13, 0.25, 0.42, "#26313a", GLASS);
      for (const v of [0.23, 0.34, 0.45]) p.rect(x + 0.09, v, 0.25, 0.008, "#6b4224");
      panel(p, x + 0.08, 0.64, 0.27, 0.28);
      p.tone(x + 0.424, 0.06, 0.006, 0.94, "rgba(0,0,0,.6)");
    }
    p.rect(0.44, 0.58, 0.035, 0.05, "#d6d6d2");
    p.rect(0.525, 0.58, 0.035, 0.05, "#d6d6d2");
  });
}

function windows(layer: Layer): void {
  // 0: jendela krepyak rumah lama, sebelah daunnya terbuka.
  layer(FACADE.homeWindow, (p) => {
    p.rect(0, 0, 1, 1, CREAM);
    p.fade(0, 0, 1, 1, "rgba(80,66,46,.26)", "rgba(80,66,46,.08)");
    vents(p, 0.07, 0.025, 0.86, 0.09, 6);
    p.rect(0.065, 0.15, 0.87, 0.79, "#262d31", GLASS);
    for (let i = 0; i < 6; i++) p.rect(0.36 + i * 0.05, 0.15, 0.01, 0.79, "#e8e4d8");
    for (const [x, w] of [[0.065, 0.29], [0.645, 0.29]] as const) {
      p.rect(x, 0.15, w, 0.79, "#dbdbd6", TINTED);
      p.slats(x + 0.035, 0.19, w - 0.07, 0.32, "#d4d4cf", "#474744", TINTED, 62);
      p.slats(x + 0.035, 0.56, w - 0.07, 0.33, "#d4d4cf", "#474744", TINTED, 62);
      p.tone(x + w - 0.01, 0.15, 0.01, 0.79, "rgba(0,0,0,.5)");
    }
    p.rect(0, 0.945, 1, 0.055, "#cfc7b4");
    p.tone(0, 0.945, 1, 0.01, "rgba(255,255,255,.5)");
  });
  // 1: jendela nako dengan teralis besi.
  layer(FACADE.homeWindow + 1, (p) => {
    p.rect(0, 0, 1, 1, "#e6e6e2", TINTED);
    p.tone(0.05, 0, 0.012, 1, "rgba(0,0,0,.3)");
    vents(p, 0.09, 0.03, 0.82, 0.08, 5);
    for (const x of [0.07, 0.52]) {
      p.rect(x, 0.14, 0.41, 0.79, "#27323a", GLASS);
      for (let i = 0; i < 8; i++) {
        p.rect(x, 0.14 + i * 0.099, 0.41, 0.014, "#b9c6c8");
        p.tone(x, 0.154 + i * 0.099, 0.41, 0.012, "rgba(0,0,0,.4)");
      }
    }
    const iron = "#f0eee6";
    for (let i = 0; i < 9; i++) p.rect(0.085 + i * 0.103, 0.13, 0.011, 0.81, iron);
    for (const y of [0.3, 0.53, 0.76]) p.rect(0.06, y, 0.88, 0.012, iron);
    for (const x of [0.275, 0.725]) p.path([[x, 0.4], [x + 0.075, 0.536], [x, 0.67], [x - 0.075, 0.536]], iron);
    for (const x of [0.275, 0.725]) p.path([[x, 0.435], [x + 0.054, 0.536], [x, 0.637], [x - 0.054, 0.536]], "#27323a", GLASS);
    p.rect(0, 0.95, 1, 0.05, "#cfcabd");
  });
  // 2: jendela kaca geser bingkai putih, tirai di dalamnya digambar shader.
  layer(FACADE.homeWindow + 2, (p) => {
    p.rect(0, 0, 1, 1, "#efeeea");
    p.tone(0, 0, 1, 0.012, "rgba(0,0,0,.25)");
    for (const x of [0.045, 0.51]) {
      p.rect(x, 0.05, 0.445, 0.88, "#26323a", GLASS);
      p.tone(x, 0.05, 0.445, 0.012, "rgba(0,0,0,.5)");
    }
    for (let i = 0; i < 6; i++) p.rect(0.045 + (i + 0.5) * 0.152, 0.05, 0.012, 0.88, "#dedcd4");
    for (const y of [0.2, 0.76]) p.rect(0.045, y, 0.91, 0.014, "#dedcd4");
    p.rect(0, 0.945, 1, 0.055, "#d6d1c4");
  });
}

/** Papan kayu, keramik, seng gelombang, dan tutup selokan. */
function skins(layer: Layer): void {
  layer(FACADE.plank, (p) => {
    p.rect(0, 0, 1, 1, "#e6e4dc", TINTED);
    for (let i = 0; i < 10; i++) {
      const v = 0.05 + p.rnd() * 0.13;
      p.tone(i / 10, 0, 0.1, 1, `rgba(${p.rnd() < 0.5 ? "70,60,48" : "255,255,255"},${v})`);
      p.tone(i / 10, 0, 0.007, 1, "rgba(20,16,12,.65)");
      p.tone(i / 10 + 0.007, 0, 0.006, 1, "rgba(255,255,255,.35)");
      for (let k = 0; k < 6; k++) p.tone(i / 10 + 0.015 + p.rnd() * 0.07, p.rnd(), 0.003, 0.08 + p.rnd() * 0.2, "rgba(60,48,34,.18)");
    }
    p.tone(0, 0.485, 1, 0.012, "rgba(0,0,0,.3)");
    p.blotches(18, 0.02, 0.1, ["#8f8064", "#b9ab90"], 0.4);
  });
  layer(FACADE.tiles, (p) => {
    // Satu ubin tekstur = 1 m, keramik 20 cm.
    p.rect(0, 0, 1, 1, "#9a958a");
    for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
      const v = 214 + Math.floor(p.rnd() * 34);
      p.rect(i / 5 + 0.006, j / 5 + 0.006, 0.188, 0.188, `rgb(${v},${v},${v})`, TINTED);
      p.fade(i / 5 + 0.006, j / 5 + 0.006, 0.188, 0.188, "rgba(255,255,255,.2)", "rgba(0,0,0,.1)");
      if (p.rnd() < 0.05) p.tone(i / 5 + 0.006, j / 5 + 0.006, 0.188, 0.188, "rgba(70,60,46,.4)");
    }
  }, 4);
  layer(FACADE.corrugated, (p) => {
    // Satu ubin = 2 m; gelombangnya searah kemiringan atap.
    p.rect(0, 0, 1, 1, "#d2d1cc", TINTED);
    const n = 24;
    for (let i = 0; i < n; i++) {
      p.fade(i / n, 0, 0.5 / n, 1, "rgba(28,26,24,.5)", "rgba(255,255,255,.25)", true);
      p.fade((i + 0.5) / n, 0, 0.5 / n, 1, "rgba(255,255,255,.25)", "rgba(28,26,24,.5)", true);
    }
    for (const y of [0.02, 0.52]) {
      p.tone(0, y, 1, 0.012, "rgba(20,16,12,.55)");
      p.fade(0, y + 0.012, 1, 0.09, "rgba(60,40,26,.35)", "rgba(60,40,26,0)");
    }
    p.blotches(24, 0.03, 0.18, ["#6f4a32", "#4c4a44", "#8c6242"], 0.36);
  }, 12);
  layer(FACADE.drain, (p) => {
    // Panjang 1,6 m: dua tutup beton dan satu kisi besi; garis cat di sisi jalan.
    p.rect(0, 0, 1, 1, "#a8a399");
    p.blotches(16, 0.06, 0.24, ["#7f7a6e", "#c0bbb0", "#6a6a58"], 0.45);
    for (const x of [0, 0.4, 0.8]) p.tone(x, 0, 0.016, 1, "rgba(16,14,12,.85)");
    for (const x of [0.2, 0.6]) {
      p.rect(x - 0.03, 0.42, 0.06, 0.1, "#23211e");
      p.tone(x - 0.03, 0.51, 0.06, 0.02, "rgba(255,255,255,.25)");
    }
    p.rect(0.82, 0.1, 0.18, 0.62, "#2a2826");
    for (let i = 0; i < 5; i++) p.rect(0.828 + i * 0.036, 0.1, 0.018, 0.62, "#6d655c");
    p.rect(0, 0.84, 1, 0.16, "#ececea", TINTED);
    p.blotches(20, 0.02, 0.08, ["#8d887c"], 0.5);
    p.tone(0, 0, 1, 0.07, "rgba(24,20,16,.55)");
  });
}

/** Lukisan dinding warga; tiap gambar 4 x 2 m. */
function mural(p: Mason, y0: number, id: number): void {
  const at = (y: number) => y0 + y * 0.5;
  const sky = [["#f3b04a", "#f7dd9a"], ["#5aa9c9", "#d8eee6"], ["#e76f6a", "#f8cf9e"], ["#2f8f83", "#b7e0c4"]][id % 4];
  p.rect(0, y0, 1, 0.5, "#ffffff");
  p.fade(0, y0, 1, 0.5, sky[0], sky[1]);
  const c = p.color;
  const s = p.size;
  const shape = (points: [number, number][], color: string) => p.path(points.map(([x, y]) => [x, at(y)]), color);
  if (id % 4 === 0) {
    // Jembatan, sungai, dan perahu.
    p.disc(0.5, at(0.42), 0.075, "#fff0b8");
    shape([[0, 0.68], [1, 0.68], [1, 1], [0, 1]], "#2f7fa0");
    for (let i = 0; i < 14; i++) p.rect(p.rnd(), at(0.72 + p.rnd() * 0.24), 0.06 + p.rnd() * 0.06, 0.006, "#8cc4d2");
    shape([[0.05, 0.68], [0.28, 0.5], [0.72, 0.5], [0.95, 0.68], [0.88, 0.68], [0.7, 0.56], [0.3, 0.56], [0.12, 0.68]], "#8c2f2a");
    for (let i = 0; i < 9; i++) p.rect(0.28 + i * 0.054, at(0.5), 0.008, 0.035, "#8c2f2a");
    shape([[0.36, 0.8], [0.62, 0.8], [0.57, 0.9], [0.41, 0.9]], "#f2e3bd");
    shape([[0.48, 0.79], [0.48, 0.6], [0.58, 0.77]], "#d8503f");
  } else if (id % 4 === 1) {
    // Deretan rumah kampung dan layang-layang.
    shape([[0, 0.8], [1, 0.8], [1, 1], [0, 1]], "#6da05a");
    const walls = ["#f4d35e", "#ee964b", "#f7f3e3", "#8fc0a9", "#e58a8a"];
    walls.forEach((w, i) => {
      const x = 0.04 + i * 0.19;
      shape([[x, 0.86], [x, 0.6], [x + 0.16, 0.6], [x + 0.16, 0.86]], w);
      shape([[x - 0.02, 0.61], [x + 0.08, 0.44], [x + 0.18, 0.61]], "#a5452f");
      p.rect(x + 0.03, at(0.68), 0.035, 0.09, "#5c3a24");
      p.rect(x + 0.095, at(0.67), 0.04, 0.04, "#2f5870");
    });
    for (const [x, y, k] of [[0.2, 0.2, "#d8433a"], [0.56, 0.14, "#f6f0dc"], [0.82, 0.26, "#f4c534"]] as const) {
      shape([[x, y - 0.1], [x + 0.045, y], [x, y + 0.1], [x - 0.045, y]], k);
      c.strokeStyle = "#444";
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(x * s, at(y + 0.1) * s);
      c.quadraticCurveTo((x + 0.05) * s, at(0.4) * s, (x - 0.03) * s, at(0.6) * s);
      c.stroke();
    }
  } else if (id % 4 === 2) {
    // Bunga besar dan ajakan.
    for (let i = 0; i < 7; i++) {
      const [x, y, r] = [0.08 + i * 0.14, 0.62 + (i % 2) * 0.16, 0.05 + (i % 3) * 0.012];
      p.rect(x - 0.004, at(y), 0.008, 0.2, "#3c7a45");
      for (let k = 0; k < 6; k++) p.disc(x + Math.cos(k * 1.047) * r * 0.8, at(y) + Math.sin(k * 1.047) * r * 0.8, r * 0.55, ["#fff4e0", "#c8385a", "#f2c12e"][i % 3]);
      p.disc(x, at(y), r * 0.5, "#8a4a1c");
    }
    p.write("KAMPUNG KITA, RUMAH KITA", 0.5, at(0.2), 0.066, "#7c1f2c", "800 {}px 'Arial Narrow', Arial, sans-serif");
  } else {
    // Pola belah ketupat bercat, seperti tembok lomba kampung bersih.
    const paints = ["#f6f1df", "#f2b632", "#d64b3c", "#2a6f97"];
    for (let i = 0; i < 9; i++) for (let j = 0; j < 4; j++) {
      const [x, y] = [i / 8, 0.14 + j * 0.24];
      shape([[x, y - 0.12], [x + 0.0625, y], [x, y + 0.12], [x - 0.0625, y]], paints[(i + j * 2) % 4]);
      shape([[x, y - 0.06], [x + 0.031, y], [x, y + 0.06], [x - 0.031, y]], paints[(i + j * 2 + 2) % 4]);
    }
  }
  p.tone(0, y0, 1, 0.008, "rgba(0,0,0,.25)");
}
