import * as THREE from "three";
import type { WeatherReport } from "@/lib/weather";
import type { TimeChoice, WeatherChoice } from "@/stores/settingsStore";
import { atHour, hourOf, sunDirection } from "./solar";

export type Weather = Omit<WeatherReport, "source" | "at">;

const HOURS: Record<Exclude<TimeChoice, "live">, number> = { morning: 6.4, noon: 11.6, evening: 17.15, night: 19.5 };
const calm = { temperature: 31, humidity: 72, wind: { speed: 2.5, from: 120 } };
const PRESETS: Record<Exclude<WeatherChoice, "live">, Weather> = {
  clear: { label: "Cerah", clouds: 0.3, rain: 0, storm: false, haze: 0, ...calm },
  cloudy: { label: "Berawan", clouds: 0.8, rain: 0, storm: false, haze: 0.1, ...calm, temperature: 29 },
  rain: { label: "Hujan", clouds: 0.96, rain: 0.6, storm: false, haze: 0.1, ...calm, temperature: 26, humidity: 92, wind: { speed: 4, from: 280 } },
  storm: { label: "Hujan petir", clouds: 1, rain: 0.95, storm: true, haze: 0.1, ...calm, temperature: 25, humidity: 95, wind: { speed: 7, from: 280 } },
};
/** Lama perubahan cuaca langsung, supaya tidak meloncat di tengah jalan. */
const BLEND = 40;
const WETTING = 25;
const DRYING = 150;
/** Genangan di cekungan bertahan lebih lama daripada aspal yang basah. */
const DRAINING = 480;
const SOUND = 343;

/** Waktu dan cuaca yang berlaku di permainan. Tidak menyentuh renderer. */
export class Environment {
  /** Awan, hujan, dan kabut yang sedang tampak; bergerak halus menuju `weather`. */
  readonly sky = { clouds: PRESETS.clear.clouds, rain: 0, haze: 0 };
  readonly sun = new THREE.Vector3();
  /** Ketinggian matahari dalam derajat. */
  altitude = 0;
  /** 0 aspal kering, 1 basah kuyup. */
  wet = 0;
  /** Banyaknya air di cekungan jalan, 0..1; masih ada saat aspalnya sudah kering. */
  pools = 0;
  /** Terang kilat 0..1. */
  flash = 0;
  /** Berubah setiap kali suasana berganti seketika, supaya langit digambar ulang penuh. */
  cuts = 0;
  /** Guntur yang siap dibunyikan: jarak sambaran dalam meter. */
  readonly thunder: number[] = [];
  weather: Weather = PRESETS.clear;
  live: WeatherReport | null = null;

  private time: TimeChoice = "live";
  private choice: WeatherChoice = "live";
  private offset = 0;
  private nextBolt = 8;
  private bolt = 9;
  private readonly rolling: { wait: number; distance: number }[] = [];

  /** `dry` untuk Kejar Waktu: jalan selalu kering supaya rekor adil. */
  constructor(private readonly dry = false, private readonly clock: () => number = Date.now, private readonly random: () => number = Math.random) {
    this.choose("live", "live");
  }

  get now(): number {
    return this.clock() + this.offset;
  }

  get hour(): number {
    return hourOf(this.now);
  }

  /** Lampu kota menyala, 0 siang sampai 1 malam. Langit yang sangat mendung juga menyalakannya. */
  get night(): number {
    const dark = 1 - THREE.MathUtils.smoothstep(this.altitude, -4, 5);
    return Math.max(dark, 0.3 * THREE.MathUtils.smoothstep(this.sky.clouds, 0.85, 1) * THREE.MathUtils.smoothstep(this.sky.rain, 0.1, 0.8));
  }

  choose(time: TimeChoice, weather: WeatherChoice): void {
    this.time = time;
    this.choice = weather;
    this.offset = time === "live" ? 0 : atHour(this.clock(), HOURS[time]) - this.clock();
    this.pick();
    this.settle();
  }

  /** Laporan baru dari layanan cuaca. Yang pertama langsung berlaku, berikutnya berubah perlahan. */
  report(report: WeatherReport): void {
    const first = !this.live;
    this.live = report;
    this.pick();
    if (first && this.choice === "live") this.settle();
  }

  private pick(): void {
    const w = this.choice === "live" ? (this.live ?? PRESETS.clear) : PRESETS[this.choice];
    this.weather = this.dry && w.rain ? { ...w, label: "Berawan", rain: 0, storm: false } : w;
  }

  private settle(): void {
    const { clouds, rain, haze } = this.weather;
    Object.assign(this.sky, { clouds, rain, haze });
    this.wet = this.pools = this.soaked;
    this.altitude = sunDirection(this.now, this.sun);
    this.cuts++;
  }

  private get soaked(): number {
    return this.sky.rain > 0.02 ? Math.min(1, 0.45 + this.sky.rain * 0.8) : 0;
  }

  update(dt: number): void {
    this.altitude = sunDirection(this.now, this.sun);
    const step = dt / BLEND;
    for (const key of ["clouds", "rain", "haze"] as const) {
      const gap = this.weather[key] - this.sky[key];
      this.sky[key] += Math.sign(gap) * Math.min(Math.abs(gap), step);
    }
    const goal = this.soaked;
    this.wet += Math.max(-dt / DRYING, Math.min(dt / WETTING, goal - this.wet));
    this.pools = Math.max(this.wet, this.pools - dt / DRAINING);
    this.lightning(dt);
  }

  private lightning(dt: number): void {
    this.bolt += dt;
    // Dua kedipan cepat lalu padam.
    const t = this.bolt;
    this.flash = t < 0.09 ? 1 : t < 0.15 ? 0.15 : t < 0.5 ? 0.75 * (1 - (t - 0.15) / 0.35) : 0;
    if (this.weather.storm && this.sky.rain > 0.1) {
      this.nextBolt -= dt;
      if (this.nextBolt <= 0) {
        this.nextBolt = 7 + this.random() * 22;
        this.bolt = 0;
        const distance = 350 + this.random() * 2600;
        this.rolling.push({ wait: distance / SOUND, distance });
      }
    }
    for (let i = this.rolling.length - 1; i >= 0; i--) {
      this.rolling[i].wait -= dt;
      if (this.rolling[i].wait <= 0) this.thunder.push(this.rolling.splice(i, 1)[0].distance);
    }
  }
}
