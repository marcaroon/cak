/** Layar sentuh yang sisi pendeknya sekecil ponsel, berdiri maupun mendatar. */
export function isPhone(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches && Math.min(window.innerWidth, window.innerHeight) <= 500;
}

/**
 * Bilah alamat memakan seperlima tinggi ponsel mendatar, dan halaman game tidak bisa
 * digulir untuk menyembunyikannya. Harus dipanggil dari ketukan. Browser yang tidak
 * mendukungnya, misalnya Safari di iPhone, tetap memakai tampilan biasa.
 */
export async function fillPhoneScreen(): Promise<void> {
  if (!isPhone()) return;
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    await (screen.orientation as ScreenOrientation & { lock?: (to: string) => Promise<void> }).lock?.("landscape");
  } catch {
    // Ditolak browser atau pemain; permainan tetap jalan.
  }
}

/** Pemain meminta browser menghemat data, jadi jangan mengunduh sebelum diminta. */
export function savesData(): boolean {
  return (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData ?? false;
}
