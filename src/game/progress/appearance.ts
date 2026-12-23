const KEY = "surabaya-drive:karakter";

export const CHARACTERS = [
  { id: "player", name: "Bayu", sex: "m" },
  { id: "f1", name: "Rani", sex: "f" },
  { id: "m1", name: "Dimas", sex: "m" },
  { id: "f2", name: "Ayu", sex: "f" },
  { id: "m2", name: "Arif", sex: "m" },
  { id: "f3", name: "Maya", sex: "f" },
  { id: "m3", name: "Rizal", sex: "m" },
  { id: "m4", name: "Hasan", sex: "m" },
] as const;

export const STYLES = [
  { id: "original", name: "Asli", swatch: "linear-gradient(135deg, #f6ebd6 50%, #736754 50%)" },
  { id: "blue", name: "Biru", swatch: "#407ccc" },
  { id: "green", name: "Hijau", swatch: "#328c74" },
  { id: "red", name: "Merah", swatch: "#c14a3b" },
  { id: "stripe", name: "Garis", swatch: "repeating-linear-gradient(#243955 0 5px, #f5ecd7 5px 9px)" },
  { id: "check", name: "Kotak", swatch: "repeating-linear-gradient(90deg, #73202999 0 6px, transparent 6px 12px), repeating-linear-gradient(#b93839 0 6px, #ffe8c4 6px 12px)" },
] as const;

export type Character = (typeof CHARACTERS)[number]["id"];
export type Style = (typeof STYLES)[number]["id"];
export type Appearance = { character: Character; style: Style };
export const DEFAULT_LOOK: Appearance = { character: "player", style: "original" };

export function readAppearance(): Appearance {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) ?? "null");
    const character = CHARACTERS.find((c) => c.id === data?.character);
    if (character) return { character: character.id, style: STYLES.find((s) => s.id === data.style)?.id ?? "original" };
  } catch {
    // Akses ditolak atau isi penyimpanan rusak.
  }
  return DEFAULT_LOOK;
}

export function saveAppearance(look: Appearance): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(look));
    return true;
  } catch {
    return false;
  }
}
