import { beforeEach, expect, it, vi } from "vitest";
import type { MotionLibrary } from "@/game/people/motion";
import type { PersonModel } from "@/game/people/models";
import { Wardrobe } from "@/game/progress/wardrobe";

const pending = new Map<string, { resolve: (m: PersonModel) => void; reject: (e: Error) => void }>();
const disposed: string[] = [];

vi.mock("@/game/people/models", () => ({
  loadPerson: (id: string) => new Promise((resolve, reject) => pending.set(id, { resolve, reject })),
  disposePerson: (model: { id: string }) => disposed.push(model.id),
}));

const model = (id: string) => ({ id, scene: { getObjectByProperty: () => ({ material: { map: { image: {} } } }) } }) as unknown as PersonModel;
const arrive = async (id: string) => {
  pending.get(id)!.resolve(model(id));
  await new Promise((r) => setTimeout(r));
};
const names = (calls: unknown[][]) => calls.map(([m]) => (m as { id: string } | null)?.id ?? null);

async function open() {
  const loading = Wardrobe.load({} as MotionLibrary);
  await arrive("player");
  const wardrobe = await loading;
  wardrobe.onFit = vi.fn();
  wardrobe.onChange = vi.fn();
  return { wardrobe, fit: vi.mocked(wardrobe.onFit), change: vi.mocked(wardrobe.onChange) };
}

beforeEach(() => {
  pending.clear();
  disposed.length = 0;
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
});

it("hanya pilihan terakhir yang diperlihatkan, walau unduhannya datang terbalik", async () => {
  const { wardrobe, fit } = await open();
  const first = wardrobe.fit({ character: "f1", style: "original" });
  const second = wardrobe.fit({ character: "m1", style: "original" });
  await arrive("m1");
  await arrive("f1");
  expect(await Promise.all([first, second])).toEqual([false, true]);
  expect(names(fit.mock.calls)).toEqual(["m1"]);
  expect(disposed).toEqual(["f1"]);
});

it("karakter lama tetap tampil sampai penggantinya siap, lalu dilepas", async () => {
  const { wardrobe, fit } = await open();
  void wardrobe.fit({ character: "f1", style: "original" });
  await arrive("f1");
  void wardrobe.fit({ character: "f2", style: "original" });
  expect(names(fit.mock.calls)).toEqual(["f1"]);
  await arrive("f2");
  expect(names(fit.mock.calls)).toEqual(["f1", "f2"]);
  expect(disposed).toEqual(["f1"]);
});

it("batal melepas calon tanpa menyentuh karakter yang dipakai", async () => {
  const { wardrobe, fit, change } = await open();
  void wardrobe.fit({ character: "f1", style: "original" });
  await arrive("f1");
  void wardrobe.fit({ character: "f2", style: "original" });
  wardrobe.unfit();
  await arrive("f2");
  expect(names(fit.mock.calls)).toEqual(["f1", null]);
  expect(disposed.sort()).toEqual(["f1", "f2"]);
  expect(change).not.toHaveBeenCalled();
  expect(wardrobe.active.character).toBe("player");
});

it("memakai calon menyerahkan modelnya ke permainan dan melepas yang lama", async () => {
  const { wardrobe, fit, change } = await open();
  void wardrobe.fit({ character: "m2", style: "original" });
  await arrive("m2");
  expect(wardrobe.wear()).toBe(true);
  expect(names(fit.mock.calls)).toEqual(["m2", null]);
  expect(names(change.mock.calls)).toEqual(["m2"]);
  expect(disposed).toEqual(["player"]);
  wardrobe.unfit();
  expect(disposed).toEqual(["player"]);
});

it("kegagalan unduhan hanya dilaporkan untuk pilihan yang masih berlaku", async () => {
  const { wardrobe } = await open();
  const stale = wardrobe.fit({ character: "f1", style: "original" });
  const current = wardrobe.fit({ character: "f3", style: "original" });
  pending.get("f1")!.reject(new Error("putus"));
  pending.get("f3")!.reject(new Error("putus"));
  expect(await stale).toBe(false);
  await expect(current).rejects.toThrow("putus");
});
