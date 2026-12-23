import type { WeatherReport } from "@/lib/weather";
import type { Environment } from "./Environment";

const EVERY = 30 * 60e3;
const RETRY = 3 * 60e3;

const share = (v: unknown) => typeof v === "number" && v >= 0 && v <= 1;

/** Satu angka yang hilang menjadi NaN di shader langit dan menghitamkan seluruh gambar, jadi laporan diperiksa dulu. */
export function isReport(body: unknown): body is WeatherReport {
  const r = body as Partial<WeatherReport> | null;
  return !!r && (r.source === "BMKG" || r.source === "Open-Meteo") && typeof r.label === "string" && typeof r.storm === "boolean"
    && [r.clouds, r.rain, r.haze].every(share) && [r.temperature, r.humidity, r.wind?.speed, r.wind?.from].every(Number.isFinite);
}

/** Ambil cuaca Surabaya sekarang dan perbarui berkala. Bila gagal, permainan memakai cuaca cerah. */
export function followLiveWeather(env: Environment, onReport: (report: WeatherReport) => void): () => void {
  let timer = 0;
  let stopped = false;
  const load = async () => {
    let wait = EVERY;
    try {
      const response = await fetch("/api/cuaca", { signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error(String(response.status));
      const report: unknown = await response.json();
      if (stopped) return;
      if (!isReport(report)) throw new Error("laporan cuaca tidak lengkap");
      env.report(report);
      onReport(report);
    } catch {
      wait = RETRY;
    }
    if (!stopped) timer = window.setTimeout(load, wait);
  };
  void load();
  return () => {
    stopped = true;
    window.clearTimeout(timer);
  };
}
