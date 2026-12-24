import { chance, FLEET, type FleetKind } from "../traffic/fleet";
import { cells, type ArtName } from "./liveries";

/** Mobil pemain: hijau, warna yang lekat dengan Surabaya. */
export const OWN_PAINT = "#0f6b43";

type Choice = readonly [color: string, share: number];
/** Mobil pribadi: putih, hitam, dan abu-abu paling banyak. Porsinya taksiran, sumbernya di docs/KENDARAAN.md. */
const CARS: readonly Choice[] = [["#ebebe7", 0.36], ["#17191c", 0.2], ["#a9adb1", 0.15], ["#5b6066", 0.14], ["#7c1b22", 0.05], ["#1f3d63", 0.04], ["#6b5a45", 0.03], ["#b9b29f", 0.03]];
const SMALL: readonly Choice[] = [["#ebebe7", 0.3], ["#a9adb1", 0.15], ["#17191c", 0.14], ["#5b6066", 0.1], ["#a3222a", 0.11], ["#c2461f", 0.08], ["#d8b22a", 0.06], ["#2a5f96", 0.06]];
const BIKES: readonly Choice[] = [["#17191c", 0.34], ["#e4e4e0", 0.17], ["#8d1a20", 0.16], ["#1f4f94", 0.12], ["#4c5157", 0.1], ["#9a9da1", 0.07], ["#6d6a3a", 0.04]];
const WORK: readonly Choice[] = [["#e9e7e0", 0.5], ["#17191c", 0.2], ["#4b5158", 0.14], ["#2f5d8a", 0.16]];
const CABS: readonly Choice[] = [["#ece9df", 0.4], ["#d9a21d", 0.25], ["#2c5f8f", 0.17], ["#a62a22", 0.18]];

/** Angkot dan becak punya gambar yang mengikuti warnanya. Warna per trayek adalah taksiran. */
const LYN: readonly { paint: string; side: ArtName; front: ArtName }[] = [
  { paint: "#1f7a4d", side: "lynD", front: "boardD" },
  { paint: "#d9b11f", side: "lynM", front: "boardM" },
  { paint: "#2a62a8", side: "lynO", front: "boardO" },
  { paint: "#9c3a2a", side: "lynP", front: "boardP" },
];

const PAINTS: Record<FleetKind, readonly Choice[]> = {
  hatchback: SMALL, citycar: SMALL, mpv: CARS, suv: CARS, sedan: CARS,
  taxi: [["#e9eef2", 1]],
  angkot: LYN.map(({ paint }) => [paint, 1 / LYN.length]),
  minibus: [["#ebebe7", 0.6], ["#a9adb1", 0.3], ["#17191c", 0.1]],
  ambulance: [["#f1f1ee", 1]],
  pickup: WORK,
  boxtruck: CABS,
  truck: CABS,
  bus: [["#b81f2b", 1]],
  motor: BIKES,
  ojek: [["#17191c", 0.6], ["#4c5157", 0.2], ["#8d1a20", 0.2]],
  bebek: [["#1d2a4a", 0.26], ["#17191c", 0.26], ["#8d1a20", 0.28], ["#1c5c46", 0.1], ["#9a9da1", 0.1]],
  sport: [["#17191c", 0.34], ["#1c3f94", 0.24], ["#a3171f", 0.24], ["#2f7d3a", 0.1], ["#e4e4e0", 0.08]],
  electric: [["#e8e8e2", 0.4], ["#5f9c94", 0.22], ["#2c3138", 0.22], ["#c9b27a", 0.16]],
  becak: [["#1d5c8f", 0.35], ["#a3222a", 0.25], ["#1f7a4d", 0.25], ["#d8a020", 0.15]],
  bicycle: [["#17191c", 0.3], ["#1d5c8f", 0.25], ["#a3222a", 0.2], ["#9a9da1", 0.15], ["#2f7a4a", 0.1]],
};
/** Jaket pengendara; hijau cukup sering karena banyak ojek daring. */
const JACKETS = ["#1c8a3f", "#1c8a3f", "#1c8a3f", "#23262b", "#23262b", "#39404a", "#2b3f63", "#6d2027", "#7a6a4c", "#8b8f94", "#d8d4c8", "#b4572a"];
const SHIRTS = ["#d8d4c8", "#d8d4c8", "#8fa6bd", "#2b3f63", "#23262b", "#6d2027", "#7a6a4c", "#4f6b57", "#b58a3a"];
const HELMETS = ["#e6e4dd", "#17191c", "#17191c", "#1c8a3f", "#8d1a20", "#3a4d74", "#9a9da1"];

const spin = (seed: number, salt: number) => (((seed * 997.13 + salt * 0.61803) % 1) + 1) % 1;
const pick = (list: string[], seed: number, salt: number) => list[Math.floor(spin(seed, salt) * list.length)];

function weigh(list: readonly Choice[], roll: number): number {
  for (let i = 0; i < list.length; i++) if ((roll -= list[i][1]) < 0) return i;
  return list.length - 1;
}

export const paintOf = (kind: FleetKind, seed: number) => PAINTS[kind][weigh(PAINTS[kind], spin(seed, 1))][0];
export const jacketOf = (seed: number) => pick(JACKETS, seed, 2);
export const helmetOf = (seed: number) => pick(HELMETS, seed, 3);
/** Baju sopir dan penumpang yang terlihat di balik kaca. */
export const shirtOf = (seed: number, who: number) => pick(SHIRTS, seed, 7 + who);

const one = <T>(list: readonly T[], seed: number, salt: number) => list[Math.floor(chance(seed, salt) * list.length)];

/** Gambar di badan kendaraan ini: samping, belakang, dan papan depan. */
export function artOf(kind: FleetKind, seed: number): number {
  switch (kind) {
    case "angkot": {
      const lyn = LYN[weigh(PAINTS.angkot, spin(seed, 1))];
      return cells(lyn.side, undefined, lyn.front);
    }
    case "taxi": return cells("taxi", "taxi", "roof");
    case "bus": return cells("busSide", "busSide", chance(seed, 4) < 0.5 ? "busPurabaya" : "busBenowo");
    case "ambulance": return cells("ambulance", "ambulance");
    case "minibus": return chance(seed, 4) < 0.45 ? cells("travel", "travel") : cells();
    case "boxtruck": {
      const art = one(["kerupuk", "kalimas", "roti", "balok", undefined] as const, seed, 4);
      return cells(art, art);
    }
    case "truck": return cells(undefined, one(["alon", "ibu", "ngopi", undefined] as const, seed, 4));
    case "pickup": return cells(undefined, chance(seed, 4) < 0.35 ? "sayur" : undefined);
    case "ojek": return cells("ojek", "ojek");
    case "motor": case "bebek": case "electric": return chance(seed, 4) < 0.6 ? cells("swoosh") : cells();
    case "sport": return chance(seed, 4) < 0.75 ? cells("racing") : cells();
    case "becak": return cells("becak");
    case "bicycle": return cells();
    default: return chance(seed, 4) < 0.16 ? cells(undefined, "arek") : cells();
  }
}

const PLATES = { none: 0, private: 1, public: 2, electric: 3 } as const;

/** Gaya pelat di satuan, angka pertama nomornya di puluhan. */
export function plateOf(kind: FleetKind, seed: number): number {
  const { plate, digits: [lo, hi] } = FLEET[kind];
  // Sebagian mobil listrik dan truk angkutan umum memakai pelat lain; proporsinya taksiran.
  const style = kind === "boxtruck" || kind === "truck" ? (chance(seed, 6) < 0.6 ? "public" : plate) : kind === "hatchback" || kind === "citycar" ? (chance(seed, 6) < 0.08 ? "electric" : plate) : plate;
  return PLATES[style] + 10 * (lo + Math.floor(chance(seed, 8) * (hi - lo + 1)));
}

/** Tebal debu di bagian bawah badan, 0 sampai 1; truk dan pikap paling berdebu. */
export function dustOf(kind: FleetKind, seed: number): number {
  const base = kind === "truck" ? 0.75 : kind === "pickup" || kind === "boxtruck" || kind === "angkot" ? 0.5 : kind === "ambulance" || kind === "taxi" ? 0.12 : 0.28;
  return Math.min(1, base * (0.4 + 1.2 * chance(seed, 12)));
}
