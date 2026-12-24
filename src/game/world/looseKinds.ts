/** Benda jalan yang bisa roboh. Nomornya ditulis worker dan dibaca LooseProps. */
export const LOOSE = { sign: 0, bins: 1, planter: 2, bench: 3, cart: 4, becak: 5, pot: 6, crate: 7, jug: 8, rack: 9, stool: 10, cone: 11 } as const;

export interface LooseKind {
  /** Kilogram. */
  mass: number;
  /** Laju terendah yang langsung merobohkannya, m/detik. Lebih pelan dari ini kendaraan tertahan dulu. */
  topple: number;
  shape: "box" | "round" | "cone";
  sound: "plastic" | "metal" | "clay" | "wood";
}

export const LOOSE_KINDS: readonly LooseKind[] = [
  { mass: 16, topple: 2.6, shape: "box", sound: "metal" },
  { mass: 26, topple: 1.6, shape: "box", sound: "plastic" },
  { mass: 240, topple: 5, shape: "box", sound: "clay" },
  { mass: 42, topple: 2.4, shape: "box", sound: "wood" },
  { mass: 95, topple: 2, shape: "box", sound: "metal" },
  { mass: 85, topple: 2, shape: "box", sound: "metal" },
  { mass: 7, topple: 0.4, shape: "round", sound: "clay" },
  { mass: 11, topple: 0.8, shape: "box", sound: "plastic" },
  { mass: 9, topple: 0.4, shape: "round", sound: "plastic" },
  { mass: 9, topple: 0.8, shape: "box", sound: "metal" },
  { mass: 1.6, topple: 0.2, shape: "round", sound: "plastic" },
  { mass: 2.4, topple: 0.2, shape: "cone", sound: "plastic" },
];

/** Angka per benda: vertex pertama, jumlahnya, x, z, arah, setengah ukuran tapak (depan, samping), tiang pertama, jumlah tiang, jenis. */
export const LOOSE_FIELDS = 10;

/** Tandai benda yang digambar `draw` sebagai satu benda lepas. `solids`: jari-jari, tinggi, depan, samping. */
export type Loosen = (kind: number, f: number, s: number, hf: number, hs: number, draw: () => void, solids?: readonly (readonly [number, number, number, number])[]) => void;
