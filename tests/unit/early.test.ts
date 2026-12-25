import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchAhead, forgetEarly, grab } from "@/game/core/early";

const answer = (text: string, status = 200) => new Response(text, { status });
const text = async (data: Promise<ArrayBuffer>) => new TextDecoder().decode(await data);
let network: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", (network = vi.fn(async () => answer("isi"))));
});
afterEach(() => {
  forgetEarly();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("unduhan awal", () => {
  it("dipakai permainan tanpa mengunduh dua kali", async () => {
    void fetchAhead("/a");
    void fetchAhead("/a");
    expect(await text(grab("/a"))).toBe("isi");
    expect(network).toHaveBeenCalledTimes(1);
    // Isinya hanya untuk satu pemakai; yang berikutnya mengambil sendiri.
    await grab("/a");
    expect(network).toHaveBeenCalledTimes(2);
  });

  it("yang gagal diambil lagi, dan kegagalan kedua dilaporkan", async () => {
    network.mockResolvedValueOnce(answer("", 503)).mockResolvedValueOnce(answer("lagi"));
    const first = fetchAhead("/b");
    const used = text(grab("/b"));
    await expect(first).rejects.toThrow("503");
    expect(await used).toBe("lagi");
    network.mockRejectedValue(new Error("putus"));
    await expect(grab("/b")).rejects.toThrow("putus");
  });

  it("yang sudah lama tidak dipakai lagi", async () => {
    await fetchAhead("/c");
    vi.advanceTimersByTime(11 * 60e3);
    network.mockResolvedValueOnce(answer("baru"));
    expect(await text(grab("/c"))).toBe("baru");
  });
});
