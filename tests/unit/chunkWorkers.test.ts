import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { takeChunkWorkers, warmChunkWorkers } from "@/game/world/chunkWorkers";

class FakeWorker {
  static made: FakeWorker[] = [];
  onerror: (() => void) | null = null;
  terminate = vi.fn();
  constructor() {
    FakeWorker.made.push(this);
  }
}

beforeEach(() => {
  FakeWorker.made = [];
  vi.stubGlobal("Worker", FakeWorker);
});
afterEach(() => vi.unstubAllGlobals());

it("worker yang dinyalakan lebih awal dipakai sekali, lalu diganti yang baru", () => {
  warmChunkWorkers();
  warmChunkWorkers();
  expect(FakeWorker.made).toHaveLength(2);
  expect(takeChunkWorkers()).toEqual(FakeWorker.made);
  expect(takeChunkWorkers()).toEqual(FakeWorker.made.slice(2));
});

it("skrip yang gagal dimuat di halaman awal tidak menggagalkan permainan", () => {
  warmChunkWorkers();
  const broken = [...FakeWorker.made];
  broken[1].onerror!();
  for (const w of broken) expect(w.terminate).toHaveBeenCalledOnce();
  expect(takeChunkWorkers()).toEqual(FakeWorker.made.slice(2));
});
