import { BMKG_URL, OPEN_METEO_URL, parseBmkg, parseOpenMeteo, type WeatherReport } from "@/lib/weather";

const KEEP_MS = 30 * 60e3;
const TIMEOUT_MS = 6000;

let cached: { report: WeatherReport; until: number } | null = null;
let running: Promise<WeatherReport | null> | null = null;

async function read(url: string): Promise<unknown> {
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`${new URL(url).host} menjawab ${response.status}`);
  return response.json();
}

/** BMKG lebih dulu; Open-Meteo hanya bila BMKG tidak bisa dihubungi. */
async function load(): Promise<WeatherReport | null> {
  for (const source of [async () => parseBmkg(await read(BMKG_URL), Date.now()), async () => parseOpenMeteo(await read(OPEN_METEO_URL))]) {
    try {
      const report = await source();
      if (report) return report;
    } catch (error) {
      console.warn("Cuaca:", error instanceof Error ? error.message : error);
    }
  }
  return null;
}

/** Satu permintaan ke sumber per 30 menit untuk semua pemain; BMKG membatasi 60 per menit. */
export async function GET() {
  if (!cached || cached.until < Date.now()) {
    running ??= load().finally(() => (running = null));
    const report = await running;
    if (report) cached = { report, until: Date.now() + KEEP_MS };
    // Data lama masih lebih baik daripada kosong; coba lagi dua menit kemudian.
    else if (cached) cached.until = Date.now() + 120e3;
  }
  if (!cached) return Response.json({ error: "Data cuaca sedang tidak tersedia." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  return Response.json(cached.report, { headers: { "Cache-Control": "public, max-age=600" } });
}
