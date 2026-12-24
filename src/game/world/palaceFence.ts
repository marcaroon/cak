import { FACADE, RAISED_Y } from "./layers";
import type { MeshBuilder, Rgb } from "./meshBuilder";

const WHITE_WASH: Rgb = [240, 238, 230];
const GOLD: Rgb = [204, 164, 74];
const BLACK: Rgb = [38, 40, 42];

/**
 * Pagar tempat khas: teralis hitam berujung emas di antara pilar putih (tone di bawah 0,5,
 * seperti Grahadi), atau teralis hitam rendah bertiang ramping (Taman Surya).
 * Mengembalikan tinggi pagarnya.
 */
export function addPalaceFence(mesh: MeshBuilder, ax: number, az: number, tx: number, tz: number, len: number, tone: number): number {
  const grand = tone < 0.5;
  const height = grand ? 2.1 : 1.35;
  const bar = (t: number, y: number, half: number, hy: number, hw: number, color: Rgb, layer: number, under = false) => mesh.box(ax + tx * t, RAISED_Y + y, az + tz * t, tx, tz, half, hy, hw, color, layer, under);
  const spans = Math.max(1, Math.round(len / (grand ? 4.2 : 3)));
  const post = grand ? 0.24 : 0.07;
  for (let i = 0; i <= spans; i++) {
    const t = Math.min(len - post, Math.max(post, (i / spans) * len));
    bar(t, height / 2, post, height / 2, post, grand ? WHITE_WASH : BLACK, grand ? FACADE.blank : FACADE.metal);
    if (!grand) {
      bar(t, height + 0.05, 0.1, 0.05, 0.1, GOLD, FACADE.metal, true);
      continue;
    }
    bar(t, height + 0.05, 0.31, 0.06, 0.31, WHITE_WASH, FACADE.blank, true);
    bar(t, height + 0.17, 0.2, 0.06, 0.2, WHITE_WASH, FACADE.blank);
    bar(t, height + 0.32, 0.1, 0.1, 0.1, GOLD, FACADE.metal, true);
  }
  const base = grand ? 0.5 : 0.24;
  bar(len / 2, base / 2, len / 2, base / 2, 0.12, WHITE_WASH, FACADE.blank);
  const top = height - (grand ? 0.28 : 0.16);
  for (const y of [base + 0.12, top]) bar(len / 2, y, len / 2, 0.02, 0.018, BLACK, FACADE.metal);
  const count = Math.floor(len / 0.19);
  for (let i = 1; i < count; i++) {
    const t = (i / count) * len;
    const [x, z] = [ax + tx * t, az + tz * t];
    // Jeruji berupa dua bidang silang; ujung atasnya keemasan.
    for (const [ux, uz] of [[tx, tz], [-tz, tx]]) {
      for (const s of [1, -1]) {
        const quad = (y0: number, y1: number, w: number, color: Rgb) => mesh.quad([x - ux * w * s, RAISED_Y + y0, z - uz * w * s], [x + ux * w * s, RAISED_Y + y0, z + uz * w * s], [x + ux * w * s, RAISED_Y + y1, z + uz * w * s], [x - ux * w * s, RAISED_Y + y1, z - uz * w * s], [-uz * s, 0, ux * s], [0, 0, 0.02, 0.3], color, FACADE.metal);
        quad(base, top + 0.06, 0.011, BLACK);
        if (grand) quad(top + 0.06, top + 0.2, 0.018, GOLD);
      }
    }
  }
  return height;
}
