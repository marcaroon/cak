import type { WeatherReport } from "@/lib/weather";
import type { Environment } from "./Environment";

const EVERY = 30 * 60e3;
const RETRY = 3 * 60e3;

/** Ambil cuaca Surabaya sekarang dan perbarui berkala. Bila gagal, permainan memakai cuaca cerah. */
export function followLiveWeather(env: Environment, onReport: (report: WeatherReport) => void): () => void {
  let timer = 0;
  let stopped = false;
  const load = async () => {
    let wait = EVERY;
    try {
      const response = await fetch("/api/cuaca", { signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error(String(response.status));
      const report = (await response.json()) as WeatherReport;
      if (stopped) return;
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
