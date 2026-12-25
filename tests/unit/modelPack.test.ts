import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readGlb, unpackModel, type PackedView } from "@/game/core/modelPack";

interface Gltf {
  extras?: { packed?: PackedView[] };
  meshes: { primitives: { attributes: Record<string, number>; indices: number }[] }[];
  accessors: { bufferView: number; componentType: number; count: number; min?: number[]; max?: number[] }[];
  bufferViews: { byteOffset: number; byteStride?: number }[];
}

const list = (folder: string) => readdirSync(`public/models/${folder}`).filter((f) => f.endsWith(".glb")).map((f) => folder + f);
const FILES = [...list(""), ...list("vehicles/")];

describe("kemasan model", () => {
  it.each(FILES)("%s kembali utuh: titik di dalam kotaknya, segitiga menunjuk titik yang ada", (name) => {
    const packed = readFileSync(`public/models/${name}`);
    const file = Buffer.from(unpackModel(packed));
    expect(file.length).toBe(packed.length);
    const { json, start } = readGlb<Gltf>(file);
    const at = (accessor: number) => start + json.bufferViews[json.accessors[accessor].bufferView].byteOffset;
    for (const { primitives } of json.meshes) {
      for (const { attributes, indices } of primitives) {
        const place = json.accessors[attributes.POSITION];
        const low = [Infinity, Infinity, Infinity];
        const high = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < place.count * 3; i++) {
          const v = file.readFloatLE(at(attributes.POSITION) + i * 4);
          low[i % 3] = Math.min(low[i % 3], v);
          high[i % 3] = Math.max(high[i % 3], v);
        }
        for (let k = 0; k < 3; k++) {
          expect(low[k]).toBeCloseTo(place.min![k], 4);
          expect(high[k]).toBeCloseTo(place.max![k], 4);
        }
        const { componentType, count } = json.accessors[indices];
        let top = 0;
        for (let i = 0; i < count; i++) top = Math.max(top, componentType === 5125 ? file.readUInt32LE(at(indices) + i * 4) : file.readUInt16LE(at(indices) + i * 2));
        expect(top).toBe(place.count - 1);
      }
    }
  });

  it("berkas yang diunduh sebelum permainan mulai sudah dikemas", () => {
    for (const name of ["hatchback", "siola", "majapahit", "tunjungan", "khas"]) {
      expect(readGlb<Gltf>(readFileSync(`public/models/${name}.glb`)).json.extras?.packed?.length, name).toBeGreaterThan(0);
    }
  });
});
