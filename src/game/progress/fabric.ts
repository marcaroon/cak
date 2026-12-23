import type { Character, Style } from "./appearance";

// Hanya petak pertama atlas Rocketbox (1024 × 1024). Batas kain berbeda
// untuk tiap potongan. Wajah, rambut dan aksesori ada di petak lain.
function fabric(id: Character, x: number, y: number, r: number, g: number, b: number): boolean {
  const edge = Math.min(x, 1023 - x);
  const body = edge >= 332;
  switch (id) {
    case "player": return body ? y < 932 : y > 445 && y < 638 && b > r * 0.72;
    case "m1": return body ? y < 900 : y > 450 && y < 595 && b > r * 0.8;
    case "m2": return body ? y < 944 : y > 450 && y < 749 && b > r;
    case "m3": return body ? y < 833 : y > 450 && y < 862 && b > r;
    case "m4": return (body || y > 450) && y < 938 && b > r * 0.8;
    case "f1": return body || y > 379;
    case "f2": return b > g + 8 && b > r * 0.85;
    case "f3": return body && y < 800 && b > r * 0.75;
  }
}

// Tingkat terang kain asli dipakai untuk mempertahankan lipatan dan jahitan.
const LIGHT = { player: 188, m1: 38, m2: 153, m3: 115, m4: 211, f1: 93, f2: 83, f3: 118 };
const COLORS = { blue: [64, 124, 204], green: [50, 140, 116], red: [193, 74, 59] };
const CREAM = [245, 236, 215], NAVY = [36, 57, 85], WINE = [103, 29, 40];

export function dye(data: Uint8ClampedArray, id: Character, style: Style): void {
  if (style === "original") return;
  for (let i = 0; i < data.length; i += 4) {
    const x = (i / 4) % 1024, y = Math.floor(i / 4096);
    const r = data[i], g = data[i + 1], b = data[i + 2];
    if (!data[i + 3] || !fabric(id, x, y, r, g, b)) continue;
    const light = Math.min(1.65, (r + 2 * g + b) / (4 * LIGHT[id]));
    const shade = light * 0.75 + 0.25;
    let color;
    if (style === "stripe") color = y % 46 < 26 ? NAVY : CREAM;
    else if (style === "check") {
      const bands = Number(x % 40 < 20) + Number(y % 40 < 20);
      color = bands === 2 ? WINE : bands === 1 ? COLORS.red : CREAM;
    } else color = COLORS[style];
    data[i] = color[0] * shade;
    data[i + 1] = color[1] * shade;
    data[i + 2] = color[2] * shade;
  }
}
