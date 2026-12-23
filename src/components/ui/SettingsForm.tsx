"use client";

import { QUALITY } from "@/game/world/quality";
import { useGame } from "@/stores/gameStore";
import { useSettings, type Quality, type TimeChoice, type WeatherChoice } from "@/stores/settingsStore";

const QUALITIES: Quality[] = ["low", "medium", "high"];
const HINT: Record<Quality, string> = {
  low: "Tanpa bayangan gedung, jarak pandang 300 m. Untuk laptop hemat daya dan ponsel.",
  medium: "Bayangan di sekitar mobil, jarak pandang 430 m.",
  high: "Bayangan lebih tajam dan jarak pandang 680 m. Untuk kartu grafis terpisah.",
};

const TIMES: [TimeChoice, string][] = [["live", "Langsung"], ["morning", "Pagi"], ["noon", "Siang"], ["evening", "Sore"], ["night", "Malam"]];
const WEATHERS: [WeatherChoice, string][] = [["live", "Langsung"], ["clear", "Cerah"], ["cloudy", "Berawan"], ["rain", "Hujan"], ["storm", "Petir"]];

function Choice<T extends string>({ name, label, options, value, onChange }: { name: string; label: string; options: [T, string][]; value: T; onChange: (v: T) => void }) {
  return (
    <fieldset className="pb-3">
      <legend className="pb-2 font-semibold">{label}</legend>
      <div className="segmented">
        {options.map(([key, text]) => (
          <label key={key}>
            <input type="radio" name={name} value={key} checked={value === key} onChange={() => onChange(key)} />
            {text}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Sumber data wajib disebut; keterangannya ikut berubah bila memakai cadangan. */
function WeatherNote() {
  const source = useGame((s) => s.weatherSource);
  return (
    <p className="pb-3 text-sm text-white/65">
      Langsung mengikuti jam dan cuaca Surabaya saat ini. Data cuaca:{" "}
      {source === "Open-Meteo" ? (
        <a className="underline" href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>
      ) : (
        <a className="underline" href="https://www.bmkg.go.id/" target="_blank" rel="noreferrer">BMKG (Badan Meteorologi, Klimatologi, dan Geofisika)</a>
      )}
      . Kejar Waktu selalu di jalan kering.
    </p>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-6 py-3">
      <span>
        <span className="block font-semibold">{label}</span>
        {hint && <span className="block text-sm text-white/65">{hint}</span>}
      </span>
      <input type="checkbox" className="switch" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export function SettingsForm() {
  const s = useSettings();
  return (
    <div>
      <fieldset className="pb-3">
        <legend className="pb-2 font-semibold">Kualitas gambar</legend>
        <div className="segmented">
          {QUALITIES.map((q) => (
            <label key={q}>
              <input type="radio" name="quality" value={q} checked={s.quality === q} onChange={() => s.set({ quality: q })} />
              {QUALITY[q].label}
            </label>
          ))}
        </div>
        <p className="pt-2 text-sm text-white/65">{HINT[s.quality]}</p>
      </fieldset>
      <Choice name="time" label="Waktu" options={TIMES} value={s.time} onChange={(time) => s.set({ time })} />
      <Choice name="weather" label="Cuaca" options={WEATHERS} value={s.weather} onChange={(weather) => s.set({ weather })} />
      <WeatherNote />
      <div className="flex items-center gap-4 py-3">
        <label htmlFor="volume" className="font-semibold">Volume</label>
        <input id="volume" type="range" min={0} max={100} value={Math.round(s.volume * 100)} disabled={s.muted} onChange={(e) => s.set({ volume: Number(e.target.value) / 100 })} className="h-8 grow accent-[#12a067] disabled:opacity-40" />
        <span className="w-10 text-right tabular-nums">{Math.round(s.volume * 100)}</span>
      </div>
      <Toggle label="Bisukan suara" checked={s.muted} onChange={(muted) => s.set({ muted })} />
      <Toggle label="Layar bersih" hint="Sembunyikan minimap, kecepatan, jam, nama jalan, petunjuk dan FPS. Peta besar dan kontrol sentuh tetap tersedia." checked={s.cleanScreen} onChange={(cleanScreen) => s.set({ cleanScreen })} />
      <Toggle label="Panduan GPS" hint="Garis rute di jalan dan peta saat Kejar Waktu atau narik." checked={s.gps} onChange={(gps) => s.set({ gps })} />
      <Toggle label="Bayangan rekor" hint="Mobil transparan dari waktu terbaikmu." checked={s.ghost} onChange={(ghost) => s.set({ ghost })} />
      <Toggle label="Tampilkan FPS" checked={s.showFps} onChange={(showFps) => s.set({ showFps })} />
    </div>
  );
}
