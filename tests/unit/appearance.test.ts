import { afterEach, expect, it, vi } from "vitest";
import { CHARACTERS, DEFAULT_LOOK, readAppearance, saveAppearance, STYLES } from "@/game/progress/appearance";
import { dye } from "@/game/progress/fabric";
import { CITIZENS } from "@/game/people/models";

afterEach(() => { vi.unstubAllGlobals(); });

it("menyediakan pemain awal dan tujuh model warga dengan klip yang sesuai", () => {
  expect(CHARACTERS.map(({ id, sex }) => ({ id, sex }))).toEqual(expect.arrayContaining([...CITIZENS, { id: "player", sex: "m" }]));
  expect(new Set(CHARACTERS.map((item) => item.id)).size).toBe(8);
});

it("menyimpan pilihan, mengabaikan id asing dan memulihkan model yang masih sah", () => {
  let value: string | null = null;
  vi.stubGlobal("localStorage", { getItem: () => value, setItem: (_: string, v: string) => { value = v; } });
  expect(readAppearance()).toEqual(DEFAULT_LOOK);
  const look = { character: "f1", style: "blue" } as const;
  expect(saveAppearance(look)).toBe(true);
  expect(readAppearance()).toEqual(look);
  value = '{"character":"m2","style":"constructor"}';
  expect(readAppearance()).toEqual({ character: "m2", style: "original" });
  for (value of ["{", "null", '{"character":"../x","style":"blue"}', '{"character":["f1"]}']) {
    expect(readAppearance()).toEqual(DEFAULT_LOOK);
  }
});

it("tetap bisa bermain saat penyimpanan ditolak", () => {
  const denied = () => { throw new Error("ditolak"); };
  vi.stubGlobal("localStorage", { getItem: denied, setItem: denied });
  expect(readAppearance()).toEqual(DEFAULT_LOOK);
  expect(saveAppearance(DEFAULT_LOOK)).toBe(false);
});

it("enam tampilan berbeda mempertahankan transparansi dan warna kulit lengan", () => {
  const cloth = 490 * 4, skin = (1024 * 700 + 40) * 4;
  const colors = new Set<string>();
  for (const { id } of STYLES) {
    const data = new Uint8ClampedArray(skin + 4);
    data.set([178, 165, 145, 150], cloth);
    data.set([196, 135, 105, 255], skin);
    dye(data, "player", id);
    expect(data[cloth + 3]).toBe(150);
    expect([...data.slice(skin)]).toEqual([196, 135, 105, 255]);
    colors.add(data.slice(cloth, cloth + 3).join());
  }
  expect(colors.size).toBe(6);
});
