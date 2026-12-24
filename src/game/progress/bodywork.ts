const KEY = "surabaya-drive:bodi";

/** Bekas tabrakan kendaraan milik pemain, per jenis. */
export function readBodywork(): Record<string, unknown> {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function saveBodywork(kind: string, dents: number[][]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...readBodywork(), [kind]: dents }));
  } catch {
    // Penyimpanan ditolak: penyoknya hanya bertahan selama permainan ini.
  }
}
