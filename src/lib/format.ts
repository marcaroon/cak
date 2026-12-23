/** 83,456 detik menjadi "1:23,46". */
export function formatTime(seconds: number): string {
  const cs = Math.round(Math.max(0, seconds) * 100);
  const m = Math.floor(cs / 6000);
  const s = Math.floor((cs % 6000) / 100);
  return `${m}:${String(s).padStart(2, "0")},${String(cs % 100).padStart(2, "0")}`;
}

export function formatDelta(seconds: number): string {
  const v = Math.round(Math.abs(seconds) * 100) / 100;
  const sign = v === 0 ? "±" : seconds < 0 ? "−" : "+";
  return `${sign}${v.toFixed(2).replace(".", ",")}`;
}

const ANGKA = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
export function formatRupiah(value: number): string {
  return `Rp${ANGKA.format(value)}`;
}

/** Detik menjadi "1:05"; yang sudah lewat menjadi "telat 0:12". */
export function formatLeft(seconds: number): string {
  const v = Math.abs(Math.ceil(seconds));
  return `${seconds < 0 ? "telat " : ""}${Math.floor(v / 60)}:${String(v % 60).padStart(2, "0")}`;
}

export const formatStars = (stars: number): string => stars.toFixed(1).replace(".", ",");

export function formatDistance(metres: number): string {
  if (metres >= 1000) return `${(metres / 1000).toFixed(1).replace(".", ",")} km`;
  return `${Math.max(0, Math.round(metres / 10) * 10)} m`;
}
