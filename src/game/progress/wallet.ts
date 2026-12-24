import { readLedger } from "../jobs/ledger";
import { OWN_PAINT } from "../view/paints";

const KEY = "surabaya-drive:garasi";
export const PAINT_PRICE = 50_000;
export const PAINTS = {
  green: { name: "Hijau", color: OWN_PAINT },
  red: { name: "Merah", color: "#ce342c" },
  blue: { name: "Biru", color: "#2470d1" },
  yellow: { name: "Kuning", color: "#f7bd22" },
  white: { name: "Putih", color: "#f3f2e8" },
  black: { name: "Hitam", color: "#202227" },
};
export const VEHICLES = {
  bebek: { name: "Bebek", price: 120_000 },
  motor: { name: "Motor", price: 150_000 },
  citycar: { name: "Mobil kota", price: 220_000 },
  pickup: { name: "Pikap", price: 300_000 },
  mpv: { name: "MPV", price: 400_000 },
  sedan: { name: "Sedan", price: 450_000 },
  suv: { name: "SUV", price: 550_000 },
  boxtruck: { name: "Truk boks", price: 600_000 },
};
export type Paint = keyof typeof PAINTS;
export type PurchaseKind = keyof typeof VEHICLES;
export type Item = Paint | PurchaseKind;
export const paints = Object.keys(PAINTS) as Paint[];
export const vehicles = Object.keys(VEHICLES) as PurchaseKind[];

interface Wallet {
  /** Harga saat dibeli, supaya perubahan harga tidak mengubah saldo lama. */
  paid: Partial<Record<Item, number>>;
  paint: Paint;
  delivered: PurchaseKind | null;
  /** Jumlah ongkos perbaikan bodi selama ini; tidak ada bila belum pernah. */
  repairs?: number;
  /** Jumlah jajan dan ongkos angkot selama ini; tidak ada bila belum pernah. */
  treats?: number;
}

export function isVehicle(item: string): item is PurchaseKind {
  return Object.hasOwn(VEHICLES, item);
}

export function price(item: Item): number {
  if (isVehicle(item)) return VEHICLES[item].price;
  return item === "green" ? 0 : PAINT_PRICE;
}

export function readWallet(): Wallet {
  const wallet: Wallet = { paid: { green: 0 }, paint: "green", delivered: null };
  try {
    const data = JSON.parse(localStorage.getItem(KEY) ?? "null") as Wallet | null;
    if (!data?.paid) return wallet;
    for (const item of [...paints, ...vehicles]) {
      const amount = data.paid[item];
      if (amount !== undefined && Number.isSafeInteger(amount) && amount > 0 && item !== "green") {
        wallet.paid[item] = amount;
      }
    }
    if (paints.includes(data.paint) && wallet.paid[data.paint] !== undefined) wallet.paint = data.paint;
    if (data.delivered && vehicles.includes(data.delivered) && wallet.paid[data.delivered]) wallet.delivered = data.delivered;
    if (data.repairs !== undefined && Number.isSafeInteger(data.repairs) && data.repairs > 0) wallet.repairs = data.repairs;
    if (data.treats !== undefined && Number.isSafeInteger(data.treats) && data.treats > 0) wallet.treats = data.treats;
  } catch {
    // Catatan rusak atau akses penyimpanan ditolak. Pendapatan tetap terpisah.
  }
  return wallet;
}

export function balance(wallet: Wallet): number {
  const spent = Object.values(wallet.paid).reduce((sum, amount) => sum + amount, (wallet.repairs ?? 0) + (wallet.treats ?? 0));
  return Math.max(0, readLedger().earned - spent);
}

function save(wallet: Wallet): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(wallet));
    return true;
  } catch {
    return false;
  }
}

/** Baca lagi sebelum transaksi agar klik ganda tidak memotong saldo dua kali. */
export function purchase(item: Item): Wallet | null {
  const wallet = readWallet();
  if (wallet.paid[item] === undefined) {
    const cost = price(item);
    if (balance(wallet) < cost) return null;
    wallet.paid[item] = cost;
  }
  if (!isVehicle(item)) wallet.paint = item;
  return save(wallet) ? wallet : null;
}

/** Bayar ongkos perbaikan. Null bila saldonya kurang atau tidak bisa dicatat. */
export function payRepair(cost: number): Wallet | null {
  const wallet = readWallet();
  if (balance(wallet) < cost) return null;
  wallet.repairs = (wallet.repairs ?? 0) + cost;
  return save(wallet) ? wallet : null;
}

/** Bayar jajan atau ongkos angkot. Null bila saldonya kurang atau tidak bisa dicatat. */
export function payTreat(cost: number): Wallet | null {
  const wallet = readWallet();
  if (balance(wallet) < cost) return null;
  wallet.treats = (wallet.treats ?? 0) + cost;
  return save(wallet) ? wallet : null;
}

export function rememberDelivery(kind: PurchaseKind | null): boolean {
  const wallet = readWallet();
  if (kind && !wallet.paid[kind]) return false;
  wallet.delivered = kind;
  return save(wallet);
}
