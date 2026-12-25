import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { unpackModel } from "@/game/core/modelPack";
import { FLEET, FLEET_KINDS } from "@/game/traffic/fleet";

interface Gltf {
  nodes: { name: string; mesh?: number }[];
  meshes: { primitives: { attributes: Record<string, number>; indices: number }[] }[];
  accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number }[];
  bufferViews: { byteOffset?: number; byteStride?: number }[];
}

/** Pembaca GLB seperlunya: cukup untuk posisi, UV, dan indeks. */
function readGlb(path: string) {
  const file = Buffer.from(unpackModel(readFileSync(path)));
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const length = view.getUint32(12, true);
  const json = JSON.parse(file.subarray(20, 20 + length).toString("utf8")) as Gltf;
  const start = 28 + length;
  const read = (accessor: number, parts: number): number[][] => {
    const a = json.accessors[accessor];
    const v = json.bufferViews[a.bufferView];
    const size = { 5126: 4, 5125: 4, 5123: 2, 5121: 1 }[a.componentType]!;
    const at = (o: number) => (a.componentType === 5126 ? view.getFloat32(o, true) : size === 4 ? view.getUint32(o, true) : size === 2 ? view.getUint16(o, true) : view.getUint8(o));
    const from = start + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    return Array.from({ length: a.count }, (_, i) => Array.from({ length: parts }, (_, k) => at(from + i * (v.byteStride ?? size * parts) + k * size)));
  };
  return { json, read };
}

const FILES = ["traffic", "traffic-rare"].map((name) => readGlb(`public/models/vehicles/${name}.glb`));
/** Kendaraan beroda empat yang badannya digambar sendiri; taksi dan ambulans meminjam badan jenis lain. */
const CARS = FLEET_KINDS.filter((k) => FLEET[k].lamps === "pair" && FLEET[k].model === k);
/** Kelas permukaan di UV.x; sama dengan CLASS di tools/models/carkit.py. */
const LAMPS = [
  { name: "lampu depan", part: 3, outward: -1 },
  { name: "lampu belakang", part: 4, outward: 1 },
];

describe("lampu mobil di lalu lintas", () => {
  it("memeriksa semua mobil, truk, dan bus", () => {
    for (const kind of ["hatchback", "mpv", "angkot", "pickup", "bus", "citycar", "sedan", "suv", "minibus", "boxtruck", "truck"]) expect(CARS).toContain(kind);
  });

  // Depan model adalah -Z. Segitiga yang menghadap ke dalam bodi tidak tergambar, jadi lampunya tampak mati.
  it.each(CARS)("%s menghadap ke luar di kedua sisi", (kind) => {
    for (const name of [kind, `${kind}_far`]) {
      const { json, read } = FILES.find((f) => f.json.nodes.some((n) => n.name === name))!;
      const node = json.nodes.find((n) => n.name === name)!;
      const { attributes, indices } = json.meshes[node.mesh!].primitives[0];
      const place = read(attributes.POSITION, 3);
      const uv = read(attributes.TEXCOORD_0, 2);
      const index = read(indices, 1).map((i) => i[0]);
      for (const { name: lamp, part, outward } of LAMPS) {
        // [kanan, kiri]: luas yang menghadap ke luar dan yang menghadap ke dalam.
        const facing = [{ out: 0, in: 0 }, { out: 0, in: 0 }];
        for (let i = 0; i < index.length; i += 3) {
          if (Math.round(uv[index[i]][0]) !== part) continue;
          const [a, b, c] = [place[index[i]], place[index[i + 1]], place[index[i + 2]]];
          const x = (a[0] + b[0] + c[0]) / 3;
          if (Math.abs(x) < 0.05) continue;
          const area = (((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2) * outward;
          const side = facing[x > 0 ? 1 : 0];
          if (area > 0) side.out += area;
          else side.in -= area;
        }
        for (const side of facing) {
          expect(side.out, `${name} ${lamp}`).toBeGreaterThan(0.008);
          // Lampu berbentuk kotak tertutup punya luas depan dan belakang yang sama.
          expect(side.out, `${name} ${lamp}`).toBeGreaterThanOrEqual(side.in * 0.999);
        }
        expect(Math.abs(facing[0].out - facing[1].out) / facing[0].out, `${name} ${lamp}`).toBeLessThan(0.25);
      }
    }
  });
});
