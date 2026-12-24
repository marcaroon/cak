import { SURFACE, SURFACE_LAYERS } from "./layers";
import { Pen } from "./pen";

/** Alpha lapisan permukaan menyimpan kekasaran. */
export function paintSurfaces(size: number): Uint8Array<ArrayBuffer> {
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
    // Batu split yang tersembul: kerikil terang dan celah gelap berukuran satu dua sentimeter.
    for (let i = 0; i < 15000; i++) {
      const v = p.rnd();
      c.fillStyle = v < 0.55 ? `rgba(34,35,37,${0.12 + p.rnd() * 0.25})` : `rgba(${140 + p.rnd() * 40},${138 + p.rnd() * 36},${132 + p.rnd() * 34},${0.08 + p.rnd() * 0.2})`;
      c.fillRect(p.rnd() * size, p.rnd() * size, 1, 1);
    }
    p.grain(12);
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
  layer(SURFACE.lid, 0.55, (p) => {
    // Bingkai semen, celah gelap, lalu pelat besi berkembang kotak miring dengan dua lubang pengangkat.
    p.rect(0, 0, 1, 1, "#9b958a");
    p.blotches(14, 0.05, 0.2, ["#7f796d", "#b0aa9d"], 0.35);
    p.rect(0.09, 0.09, 0.82, 0.82, "#1b1a18");
    p.rect(0.115, 0.115, 0.77, 0.77, "#5a4c41");
    const c = p.color;
    c.save();
    c.beginPath();
    c.rect(0.13 * size, 0.13 * size, 0.74 * size, 0.74 * size);
    c.clip();
    c.lineWidth = size * 0.011;
    for (let i = -14; i < 28; i++) {
      for (const [dir, color] of [[1, "rgba(150,132,112,.75)"], [-1, "rgba(38,31,26,.7)"]] as const) {
        const x = (i / 14) * size;
        c.strokeStyle = color;
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x + dir * size, size);
        c.stroke();
      }
    }
    c.restore();
    for (const x of [0.24, 0.7]) p.rect(x, 0.48, 0.06, 0.025, "#100f0e");
    p.blotches(18, 0.04, 0.16, ["#7a4526", "#3b322b", "#8c7f70"], 0.3);
    p.grain(18);
  });
  return data;
}
