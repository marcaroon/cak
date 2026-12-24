import { formatRupiah } from "@/lib/format";
import type { Greeting, Line } from "../dialog";
import { TENT_MENU } from "./spots";

/** Bentuk benda di tangan; gambarnya di `HeldView`. */
export type SnackShape = "cup" | "bowl" | "stick" | "wrap";

export interface Snack {
  name: string;
  price: number;
  shape: SnackShape;
  /** Berapa kali suap atau teguk sampai habis. */
  bites: number;
  /** Warna isinya. */
  color: string;
}

const snack = (name: string, price: number, shape: SnackShape, bites: number, color: string): Snack => ({ name, price, shape, bites, color });

const TEA = snack("Es teh", 4_000, "cup", 5, "#b8651f");
const ORANGE = snack("Es jeruk", 5_000, "cup", 5, "#f2a62e");
const DEGAN = snack("Es degan", 8_000, "cup", 6, "#dfe8d8");
const COFFEE = snack("Es kopi", 8_000, "cup", 5, "#6d4426");
const FRITTER = snack("Gorengan", 3_000, "wrap", 4, "#c98a3a");

/**
 * Jajanan tiap papan gerobak dan kain tenda, sesuai tulisan yang terbaca di
 * sana (SIGN_WORDS dan BANNERS di signArt.ts). Harganya taksiran kaki lima.
 */
export const MENU: Record<number, readonly [Snack, Snack]> = {
  1: [snack("Rawon", 15_000, "bowl", 7, "#33221a"), TEA],
  4: [COFFEE, FRITTER],
  6: [snack("Soto ayam", 13_000, "bowl", 7, "#e0b13c"), TEA],
  8: [snack("Rujak cingur", 14_000, "bowl", 7, "#4a3428"), ORANGE],
  12: [snack("Lontong balap", 12_000, "bowl", 7, "#a87a3e"), TEA],
  17: [snack("Bakso", 12_000, "bowl", 7, "#c9a679"), TEA],
  19: [snack("Gado-gado", 13_000, "bowl", 7, "#b0813f"), ORANGE],
  22: [snack("Tahu tek", 11_000, "bowl", 7, "#5b3b26"), TEA],
  23: [FRITTER, TEA],
  26: [snack("Sate klopo", 15_000, "stick", 6, "#8a4f24"), TEA],
  29: [snack("Es krim", 7_000, "cup", 6, "#f4d9c6"), snack("Es potong", 5_000, "stick", 5, "#e58ba0")],
  30: [snack("Lumpia", 6_000, "wrap", 4, "#c88b3c"), TEA],
  [TENT_MENU]: [snack("Pecel lele", 15_000, "bowl", 7, "#a8632d"), TEA],
  [TENT_MENU + 1]: [snack("Soto Lamongan", 13_000, "bowl", 7, "#e3b53f"), TEA],
  [TENT_MENU + 2]: [snack("Bebek goreng", 15_000, "bowl", 7, "#8c4a22"), TEA],
  [TENT_MENU + 3]: [DEGAN, ORANGE],
  [TENT_MENU + 4]: [snack("Tahu campur", 12_000, "bowl", 7, "#8f5c30"), TEA],
  [TENT_MENU + 5]: [snack("Nasi goreng", 14_000, "bowl", 7, "#b9652b"), TEA],
};

const OFFERS: Line[] = [
  { text: "Monggo, Cak. Arep tuku opo?", meaning: "Silakan, Mas. Mau beli apa?" },
  { text: "Sik anget iki, Cak. Pesen sing endi?", meaning: "Masih hangat ini, Mas. Pesan yang mana?" },
  { text: "Mampir, Rek. Tak gawekno saiki.", meaning: "Mampir. Saya buatkan sekarang." },
];
const SERVED: Line[] = [
  { text: "Iki, Cak. Suwun yo.", meaning: "Ini, Mas. Terima kasih ya." },
  { text: "Monggo dinikmati. Nek kurang, mbalik mrene.", meaning: "Silakan dinikmati. Kalau kurang, kembali ke sini." },
  { text: "Pas, Cak. Muga-muga cocok.", meaning: "Uangnya pas, Mas. Semoga cocok." },
];
const BROKE: Line[] = [
  { text: "Dhuwite kurang, Cak. Narik dhisik, ta?", meaning: "Uangnya kurang, Mas. Narik dulu, ya?" },
  { text: "Durung cukup iki. Tak enteni, gak popo.", meaning: "Ini belum cukup. Saya tunggu, tidak apa-apa." },
];

const turn = (list: readonly Line[], n: number) => list[n % list.length];
export const servedLine = (n: number): Line => turn(SERVED, n);
export const brokeLine = (n: number): Line => turn(BROKE, n);

/** Tawaran penjual dengan dua pilihan dan harganya. */
export function offerLine(menu: number, n: number): Greeting | null {
  const list = MENU[menu];
  if (!list) return null;
  const pick = (s: Snack) => ({ label: `${s.name} ${formatRupiah(s.price)}`, text: "", meaning: "" });
  return { ...turn(OFFERS, n), replies: [pick(list[0]), pick(list[1])] };
}
