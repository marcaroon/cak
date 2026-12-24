"use client";

import { QUALITY } from "@/game/world/quality";
import { useGame } from "@/stores/gameStore";
import { Icon } from "./Icon";
import { useSettings, type Quality, type TimeChoice, type WeatherChoice } from "@/stores/settingsStore";

const QUALITIES: [Quality, string][] = (["low", "medium", "high"] as const).map((q) => [q, QUALITY[q].label]);
const HINT: Record<Quality, string> = {
  low: "Tanpa bayangan gedung, jarak pandang 300 m. Untuk laptop hemat daya dan ponsel.",
  medium: "Bayangan di sekitar mobil, jarak pandang 430 m.",
  high: "Bayangan lebih tajam dan jarak pandang 680 m. Untuk kartu grafis terpisah.",
};

const TIMES: [TimeChoice, string][] = [["live", "Langsung"], ["morning", "Pagi"], ["noon", "Siang"], ["evening", "Sore"], ["night", "Malam"]];
const WEATHERS: [WeatherChoice, string][] = [["live", "Langsung"], ["clear", "Cerah"], ["cloudy", "Berawan"], ["rain", "Hujan"], ["storm", "Petir"]];

/** Satu baris: nama di kiri, pilihannya berjajar di kanan. */
function Choice<T extends string>({ name, label, options, value, onChange }: { name: string; label: string; options: [T, string][]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="setting" role="radiogroup" aria-label={label}>
      <span>{label}</span>
      <span className="choices">
        {options.map(([key, text]) => (
          <label key={key}>
            <input type="radio" name={name} value={key} checked={value === key} onChange={() => onChange(key)} />
            {text}
          </label>
        ))}
      </span>
    </div>
  );
}

/** Sumber data wajib disebut; keterangannya ikut berubah bila memakai cadangan. */
function WeatherNote() {
  const source = useGame((s) => s.weatherSource);
  return (
    <p className="setting-note">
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
    <label className="setting cursor-pointer flex-nowrap!">
      <span>
        <span className="block">{label}</span>
        {hint && <span className="block text-xs text-white/55">{hint}</span>}
      </span>
      <input type="checkbox" className="switch" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export function SettingsForm({ onDone }: { onDone: () => void }) {
  const s = useSettings();
  return (
    <div className="menu-body w-[460px]">
      <h2 className="menu-title pb-3">Pengaturan</h2>
      <Choice name="quality" label="Kualitas gambar" options={QUALITIES} value={s.quality} onChange={(quality) => s.set({ quality })} />
      <p className="setting-note">{HINT[s.quality]}</p>
      <Choice name="time" label="Waktu" options={TIMES} value={s.time} onChange={(time) => s.set({ time })} />
      <Choice name="weather" label="Cuaca" options={WEATHERS} value={s.weather} onChange={(weather) => s.set({ weather })} />
      <WeatherNote />
      <div className="setting flex-nowrap!">
        <label htmlFor="volume">Volume</label>
        <input id="volume" type="range" min={0} max={100} value={Math.round(s.volume * 100)} disabled={s.muted} onChange={(e) => s.set({ volume: Number(e.target.value) / 100 })} className="ml-auto h-6 w-40 accent-paper disabled:opacity-40" />
        <span className="w-7 text-right tabular-nums">{Math.round(s.volume * 100)}</span>
      </div>
      <Toggle label="Bisukan suara" checked={s.muted} onChange={(muted) => s.set({ muted })} />
      <Toggle label="Layar bersih" hint="Tanpa minimap, kecepatan, jam, nama jalan, dan petunjuk." checked={s.cleanScreen} onChange={(cleanScreen) => s.set({ cleanScreen })} />
      <Toggle label="Panduan GPS" hint="Garis rute di jalan dan peta saat Kejar Waktu atau narik." checked={s.gps} onChange={(gps) => s.set({ gps })} />
      <Toggle label="Bayangan rekor" hint="Mobil transparan dari waktu terbaikmu." checked={s.ghost} onChange={(ghost) => s.set({ ghost })} />
      <Toggle label="Guncangan kamera" hint="Saat kendaraan menabrak." checked={s.shake} onChange={(shake) => s.set({ shake })} />
      <Toggle label="Tampilkan FPS" checked={s.showFps} onChange={(showFps) => s.set({ showFps })} />
      <div className="rows border-t border-white/15 pt-2">
        <button type="button" className="row" onClick={onDone}><Icon name="back" />Selesai</button>
      </div>
    </div>
  );
}
