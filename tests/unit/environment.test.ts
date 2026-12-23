import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { atmosphereAt, createAtmosphere } from "@/game/env/atmosphere";
import { Environment } from "@/game/env/Environment";
import { followLiveWeather, isReport } from "@/game/env/liveWeather";
import { atHour, clockText, hourOf, sunDirection } from "@/game/env/solar";
import { parseBmkg, parseOpenMeteo, type WeatherReport } from "@/lib/weather";

const wib = (text: string) => Date.parse(`${text}+07:00`);
const altitude = (text: string) => sunDirection(wib(text), { x: 0, y: 0, z: 0 });

describe("matahari Surabaya", () => {
  it("terbit dan terbenam sesuai Open-Meteo untuk 23 Desember 2026", () => {
    // Terbit 05.11 dan terbenam 17.44: pusat matahari sekitar -0,83 derajat.
    expect(altitude("2026-12-23T05:11:00")).toBeCloseTo(-0.83, 0);
    expect(altitude("2026-12-23T17:44:00")).toBeCloseTo(-0.83, 0);
  });

  it("tepat di atas kepala saat matahari melintasi lintang kota", () => {
    // Deklinasi matahari sekitar -7,26 derajat pada awal Maret; tengah hari sekitar 11.41 WIB.
    expect(altitude("2026-03-02T11:41:00")).toBeGreaterThan(88.5);
  });

  it("terbit di timur dan bergeser ke selatan pada Desember", () => {
    const d = { x: 0, y: 0, z: 0 };
    sunDirection(wib("2026-12-23T06:00:00"), d);
    expect(d.x).toBeGreaterThan(0.85);
    sunDirection(wib("2026-12-23T11:27:00"), d);
    expect(Math.abs(d.x)).toBeLessThan(0.03);
    expect(d.z).toBeGreaterThan(0.2);
  });

  it("jam dinding tidak bergantung zona waktu perangkat", () => {
    const t = Date.parse("2026-12-23T17:30:00Z");
    expect(clockText(t)).toBe("00.30");
    expect(hourOf(atHour(t, 19.5))).toBeCloseTo(19.5);
    expect(new Date(atHour(t, 1)).toISOString()).toBe("2026-12-23T18:00:00.000Z");
  });
});

describe("laporan cuaca dari server", () => {
  const full: WeatherReport = { source: "BMKG", at: "2026-12-23T07:00:00Z", label: "Berawan", clouds: 0.7, rain: 0, storm: false, haze: 0, temperature: 29, humidity: 80, wind: { speed: 2, from: 120 } };
  afterEach(() => vi.unstubAllGlobals());

  /** Jalankan satu pengambilan dengan balasan tiruan, lalu kembalikan suasananya. */
  async function receive(body: unknown) {
    const retry = vi.fn();
    vi.stubGlobal("window", { setTimeout: retry, clearTimeout: () => {} });
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify(body)));
    const env = new Environment();
    const seen = vi.fn();
    const stop = followLiveWeather(env, seen);
    await vi.waitFor(() => expect(retry).toHaveBeenCalled());
    stop();
    env.update(1);
    return { env, seen, wait: retry.mock.calls[0][1] as number };
  }

  it("memakai laporan yang lengkap", async () => {
    const { env, seen } = await receive(full);
    expect(seen).toHaveBeenCalledOnce();
    expect(env.sky.clouds).toBeCloseTo(0.7);
  });

  it("mengabaikan laporan yang kurang, tetap cerah, dan mencoba lagi lebih cepat", async () => {
    const broken = [null, {}, [], "cerah", { ...full, clouds: undefined }, { ...full, rain: "0" }, { ...full, haze: 40 }, { ...full, wind: {} }, { error: "Data cuaca sedang tidak tersedia." }];
    for (const body of broken) {
      expect(isReport(body)).toBe(false);
      const { env, seen, wait } = await receive(body);
      expect(seen).not.toHaveBeenCalled();
      expect(env.live).toBeNull();
      for (const v of [env.sky.clouds, env.sky.rain, env.sky.haze, env.wet, env.night]) expect(Number.isFinite(v)).toBe(true);
      expect(wait).toBeLessThan(5 * 60e3);
    }
  });
});

describe("data cuaca", () => {
  const entry = (datetime: string, weather: number) => ({ datetime, weather, t: 28, tcc: 81, hu: 87, ws: 3.7, wd_deg: 235 });
  const body = { data: [{ cuaca: [[entry("2026-12-23T04:00:00Z", 1), entry("2026-12-23T07:00:00Z", 61)], [entry("2026-12-23T10:00:00Z", 97)]] }] };

  it("mengambil prakiraan BMKG yang paling dekat dengan sekarang", () => {
    const r = parseBmkg(body, Date.parse("2026-12-23T07:20:00Z"))!;
    expect(r).toMatchObject({ source: "BMKG", label: "Hujan ringan", rain: 0.3, temperature: 28, humidity: 87 });
    expect(parseBmkg(body, Date.parse("2026-12-23T09:10:00Z"))!.storm).toBe(true);
  });

  it("menolak data kosong, basi, atau rusak", () => {
    for (const bad of [null, {}, { data: [] }, { data: [{ cuaca: [[]] }] }, { data: [{ cuaca: [[{ datetime: "x" }]] }] }]) expect(parseBmkg(bad, Date.now())).toBeNull();
    expect(parseBmkg(body, Date.parse("2026-12-27T00:00:00Z"))).toBeNull();
    expect(parseOpenMeteo({ current: {} })).toBeNull();
  });

  it("membaca Open-Meteo sebagai cadangan", () => {
    const r = parseOpenMeteo({ current: { time: "2026-12-23T14:15", weather_code: 95, temperature_2m: 27.6, cloud_cover: 100, relative_humidity_2m: 90, wind_speed_10m: 3, wind_direction_10m: 280 } })!;
    expect(r).toMatchObject({ source: "Open-Meteo", at: "2026-12-23T07:15:00.000Z", storm: true, temperature: 28 });
  });
});

describe("suasana", () => {
  const live = (rain: number, clouds = 0.9): WeatherReport => ({ source: "BMKG", at: "", label: "x", clouds, rain, storm: rain > 0.8, haze: 0, temperature: 28, humidity: 80, wind: { speed: 2, from: 0 } });
  const noon = () => wib("2026-12-23T12:00:00");

  it("laporan pertama langsung berlaku, berikutnya berubah perlahan", () => {
    const env = new Environment(false, noon, () => 0.5);
    env.report(live(0.6));
    expect(env.sky.rain).toBeCloseTo(0.6);
    expect(env.wet).toBeGreaterThan(0.9);
    env.report(live(0, 0.3));
    env.update(1);
    expect(env.sky.rain).toBeGreaterThan(0.5);
    for (let i = 0; i < 60; i++) env.update(1);
    expect(env.sky.rain).toBe(0);
    // Aspal mengering lebih lama daripada hujannya reda.
    expect(env.wet).toBeGreaterThan(0.4);
    for (let i = 0; i < 200; i++) env.update(1);
    expect(env.wet).toBe(0);
  });

  it("Kejar Waktu selalu kering", () => {
    const env = new Environment(true, noon);
    env.report(live(0.95));
    env.update(1);
    expect([env.sky.rain, env.wet, env.weather.storm]).toEqual([0, 0, false]);
    expect(env.sky.clouds).toBeGreaterThan(0.8);
  });

  it("guntur terdengar sesudah kilat menurut jaraknya", () => {
    const env = new Environment(false, noon, () => 0.5);
    env.choose("live", "storm");
    let flashed = -1;
    let heard = -1;
    for (let t = 0; t < 40 && heard < 0; t += 0.05) {
      env.update(0.05);
      if (flashed < 0 && env.flash > 0.9) flashed = t;
      if (env.thunder.length) heard = t;
    }
    expect(flashed).toBeGreaterThan(0);
    expect(heard - flashed).toBeCloseTo((350 + 1300) / 343, 0);
  });

  it("malam gelap dengan lampu menyala, siang terang, hujan lebih redup", () => {
    const at = (time: "noon" | "evening" | "night", weather: "clear" | "rain") => {
      const env = new Environment(false, noon);
      env.choose(time, weather);
      return { env, look: atmosphereAt(createAtmosphere(), env.sun, env.altitude, env.sky) };
    };
    const [day, dusk, dark, wet] = [at("noon", "clear"), at("evening", "clear"), at("night", "clear"), at("noon", "rain")];
    expect(day.env.night).toBe(0);
    expect(dark.env.night).toBe(1);
    expect(day.look.keyPower).toBeGreaterThan(3.5);
    expect(dark.look.keyPower).toBeLessThan(0.5);
    expect(wet.look.keyPower).toBeLessThan(day.look.keyPower * 0.2);
    expect(dusk.look.keyColor.b).toBeLessThan(day.look.keyColor.b * 0.6);
    for (const { look } of [day, dusk, dark, wet]) {
      expect(look.key.length()).toBeCloseTo(1, 5);
      expect(look.key.y).toBeGreaterThan(0.13);
      for (const c of [look.zenith, look.horizon, look.skyFill]) expect(Math.min(...c.toArray())).toBeGreaterThanOrEqual(0);
    }
    expect(new THREE.Color().copy(dark.look.zenith).getHex()).toBeLessThan(0x404040);
  });
});
