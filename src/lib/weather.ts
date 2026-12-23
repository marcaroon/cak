/** Cuaca pusat Surabaya, sudah disederhanakan dari sumber mana pun. */
export interface WeatherReport {
  source: "BMKG" | "Open-Meteo";
  /** Waktu prakiraan berlaku (ISO, UTC). */
  at: string;
  label: string;
  /** 0 langit bersih, 1 tertutup awan. */
  clouds: number;
  /** 0 kering, 1 hujan sangat lebat. */
  rain: number;
  storm: boolean;
  /** 0 jernih, 1 kabut atau asap. */
  haze: number;
  temperature: number;
  humidity: number;
  /** Laju dalam m/dtk dan arah datangnya angin dalam derajat. */
  wind: { speed: number; from: number };
}

/** Kecamatan Genteng, Kelurahan Genteng: memuat Jalan Tunjungan. */
export const BMKG_URL = "https://www.bmkg.go.id/publik/cuaca/35.78.07.1002";
export const OPEN_METEO_URL =
  "https://api.open-meteo.com/v1/forecast?latitude=-7.257&longitude=112.738&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m&wind_speed_unit=ms&timezone=Asia%2FJakarta&forecast_days=1";

type Sky = Pick<WeatherReport, "label" | "clouds" | "rain" | "storm" | "haze">;
const sky = (label: string, clouds: number, rain = 0, storm = false, haze = 0): Sky => ({ label, clouds, rain, storm, haze });

/** Kode cuaca BMKG. */
const BMKG_SKY: Record<number, Sky> = {
  0: sky("Cerah", 0.22), 1: sky("Cerah", 0.28), 2: sky("Cerah berawan", 0.45), 3: sky("Berawan", 0.7), 4: sky("Berawan tebal", 0.94),
  5: sky("Udara kabur", 0.5, 0, false, 0.6), 10: sky("Asap", 0.5, 0, false, 0.8), 45: sky("Kabut", 0.6, 0, false, 1),
  17: sky("Petir", 0.9, 0.15, true), 60: sky("Hujan ringan", 0.9, 0.3), 61: sky("Hujan ringan", 0.9, 0.3), 63: sky("Hujan sedang", 0.96, 0.6),
  65: sky("Hujan lebat", 1, 0.95), 80: sky("Hujan lokal", 0.85, 0.35), 95: sky("Hujan petir", 1, 0.8, true), 96: sky("Hujan petir", 1, 0.8, true), 97: sky("Hujan petir", 1, 0.9, true), 99: sky("Hujan petir", 1, 0.95, true),
};

/** Kode cuaca WMO yang dipakai Open-Meteo. */
function wmoSky(code: number): Sky {
  if (code <= 1) return sky("Cerah", 0.25);
  if (code === 2) return sky("Cerah berawan", 0.45);
  if (code === 3) return sky("Berawan", 0.8);
  if (code <= 48) return sky("Kabut", 0.6, 0, false, 1);
  if (code <= 57) return sky("Gerimis", 0.85, 0.2);
  if (code === 61 || code === 80) return sky("Hujan ringan", 0.9, 0.3);
  if (code === 63 || code === 81) return sky("Hujan sedang", 0.96, 0.6);
  if (code <= 86) return sky("Hujan lebat", 1, 0.95);
  return sky("Hujan petir", 1, 0.85, true);
}

const number = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

/** Ambil prakiraan BMKG yang waktunya paling dekat dengan `now`. */
export function parseBmkg(body: unknown, now: number): WeatherReport | null {
  const days = (body as { data?: { cuaca?: Record<string, unknown>[][] }[] })?.data?.[0]?.cuaca;
  if (!Array.isArray(days)) return null;
  let best: Record<string, unknown> | null = null;
  let gap = 4 * 3600e3;
  for (const entry of days.flat()) {
    const d = Math.abs(Date.parse(String(entry?.datetime)) - now);
    if (d < gap) {
      gap = d;
      best = entry;
    }
  }
  if (!best) return null;
  const known = BMKG_SKY[number(best.weather, -1)];
  if (!known) return null;
  const cover = number(best.tcc, known.clouds * 100) / 100;
  return {
    source: "BMKG", at: new Date(String(best.datetime)).toISOString(), ...known,
    clouds: known.rain ? known.clouds : known.clouds * 0.7 + cover * 0.3,
    temperature: number(best.t, 30), humidity: number(best.hu, 75),
    wind: { speed: number(best.ws, 8) / 3.6, from: number(best.wd_deg, 120) },
  };
}

export function parseOpenMeteo(body: unknown): WeatherReport | null {
  const c = (body as { current?: Record<string, unknown> })?.current;
  if (!c || typeof c.weather_code !== "number") return null;
  const base = wmoSky(c.weather_code);
  // Waktu "current" ditulis dalam zona Asia/Jakarta tanpa akhiran.
  const at = Date.parse(`${c.time}:00+07:00`);
  return {
    source: "Open-Meteo", at: new Date(Number.isFinite(at) ? at : Date.now()).toISOString(), ...base,
    clouds: base.rain ? base.clouds : base.clouds * 0.6 + (number(c.cloud_cover, 40) / 100) * 0.4,
    temperature: Math.round(number(c.temperature_2m, 30)), humidity: number(c.relative_humidity_2m, 75),
    wind: { speed: number(c.wind_speed_10m, 2), from: number(c.wind_direction_10m, 120) },
  };
}
