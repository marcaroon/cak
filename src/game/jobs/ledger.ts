/** Catatan penghasilan pemain di perangkat ini. */
export interface Ledger {
  trips: number;
  earned: number;
  /** Jumlah seluruh bintang; dibagi `trips` menjadi rata-rata. */
  stars: number;
}

const KEY = "surabaya-drive:narik";
const EMPTY: Ledger = { trips: 0, earned: 0, stars: 0 };

export function readLedger(): Ledger {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Ledger> | null;
    if (!raw || ![raw.trips, raw.earned, raw.stars].every((v) => typeof v === "number" && Number.isFinite(v) && v >= 0)) return { ...EMPTY };
    return { trips: raw.trips!, earned: raw.earned!, stars: raw.stars! };
  } catch {
    return { ...EMPTY };
  }
}

export function addTrip(pay: number, stars: number): Ledger {
  const l = readLedger();
  const next = { trips: l.trips + 1, earned: l.earned + pay, stars: l.stars + stars };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Penyimpanan penuh atau diblokir: permainan tetap jalan tanpa catatan.
  }
  return next;
}
