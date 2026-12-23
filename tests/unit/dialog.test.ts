import { expect, it } from "vitest";
import { pickLine } from "@/game/people/dialog";

it("setiap sapaan punya dua jawaban berbeda dengan balasan dan terjemahan masing-masing", () => {
  const greetings = Array.from({ length: 24 }, (_, turn) => pickLine(turn, "Jalan Tunjungan"));
  expect(new Set(greetings.map((g) => g.text)).size).toBe(9);
  for (const { replies } of greetings) {
    expect(replies).toHaveLength(2);
    for (const field of ["label", "text", "meaning"] as const) {
      expect(replies[0][field].trim()).not.toBe("");
      expect(replies[1][field].trim()).not.toBe("");
      expect(replies[0][field]).not.toEqual(replies[1][field]);
    }
  }
});

it("warga mengulangi nama jalan yang sama dan tidak menebak saat nama jalan kosong", () => {
  const greeting = pickLine(1, "Jalan Tunjungan");
  expect(greeting.replies[0].text).toBe("Jalan Tunjungan, Cak.");
  expect(greeting.replies[0].meaning).toBe("Jalan Tunjungan, Mas.");
  expect(pickLine(1, "").replies[0].label).not.toBe("Ulangi namanya");
});
