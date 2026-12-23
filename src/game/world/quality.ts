import { isPhone } from "@/lib/device";
import type { Quality } from "@/stores/settingsStore";

export interface QualityProfile {
  label: string;
  /** Batas rasio piksel. */
  dpr: number;
  /** Batas yang sama di ponsel: layarnya kecil, jadi rasio 1 hanya sepertiga juta piksel dan tampak buram. */
  phoneDpr: number;
  minDpr: number;
  /** Ukuran shadow map; 0 berarti memakai bayangan tiruan di bawah mobil. */
  shadowMap: number;
  shadowRange: number;
  viewDistance: number;
  /** Jumlah warga di sekitar pemain. */
  citizens: number;
  /** Penjual dan pembeli kaki lima di sekitar pemain. */
  keepers: number;
  /** Kendaraan warga yang berjalan, serta jarak dan jumlah kendaraan parkir. */
  traffic: number;
  parking: { range: number; count: number };
  antialias: boolean;
}

export const QUALITY: Record<Quality, QualityProfile> = {
  low: { label: "Rendah", dpr: 1, phoneDpr: 1.5, minDpr: 0.6, shadowMap: 0, shadowRange: 0, viewDistance: 300, citizens: 6, keepers: 3, traffic: 24, parking: { range: 55, count: 30 }, antialias: false },
  medium: { label: "Sedang", dpr: 1, phoneDpr: 1.75, minDpr: 0.7, shadowMap: 1024, shadowRange: 55, viewDistance: 430, citizens: 12, keepers: 8, traffic: 40, parking: { range: 85, count: 60 }, antialias: true },
  high: { label: "Tinggi", dpr: 1.75, phoneDpr: 2, minDpr: 0.85, shadowMap: 2048, shadowRange: 85, viewDistance: 680, citizens: 18, keepers: 14, traffic: 56, parking: { range: 130, count: 110 }, antialias: true },
};

/** Rasio piksel awal di layar ini, dan batas bawah pengalinya saat perangkat kewalahan. */
export function resolution(q: QualityProfile): { dpr: number; min: number } {
  const phone = isPhone();
  return { dpr: Math.min(window.devicePixelRatio, phone ? q.phoneDpr : q.dpr), min: phone ? 0.5 : q.minDpr };
}
