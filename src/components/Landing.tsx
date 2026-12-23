"use client";

import Link from "next/link";
import { useState } from "react";
import { Panel } from "./ui/Panel";
import { SettingsForm } from "./ui/SettingsForm";
import { useHydratedSettings } from "./ui/useHydratedSettings";

const MODES = [
  { id: "bebas", title: "Jelajah Bebas", hint: "Naik mobil atau jalan kaki, tanpa batas waktu", arrow: "M12 21V5M5 11l7-7 7 7" },
  { id: "waktu", title: "Kejar Waktu", hint: "Hafal Surabaya? 3,3 km lewat Majapahit dan Grahadi", arrow: "M7 21v-8a5 5 0 015-5h6M13 3l6 5-6 5" },
] as const;

export function Landing() {
  useHydratedSettings();
  const [mode, setMode] = useState<(typeof MODES)[number]["id"]>("bebas");
  const [settings, setSettings] = useState(false);
  return (
    <div className="w-full max-w-[600px]">
      <div className="sign px-9 pt-9 pb-8 max-sm:px-7">
        <h1 className="text-[clamp(2.6rem,8vw,4.4rem)] leading-[.92] font-extrabold tracking-tight">Surabaya Drive</h1>
        <p className="mt-3 text-xl font-semibold">Mulai dari Jalan Tunjungan</p>
        <fieldset className="mt-6 border-t-[2.5px] border-white pt-3">
          <legend className="sr-only">Pilih mode</legend>
          {MODES.map((m) => (
            <label key={m.id} className="group -mx-3 flex cursor-pointer items-center gap-5 rounded-md px-3 py-3 has-checked:bg-white has-checked:text-sign-deep has-focus-visible:outline-3 has-focus-visible:outline-amber">
              <input type="radio" name="mode" value={m.id} checked={mode === m.id} onChange={() => setMode(m.id)} className="sr-only" />
              <svg viewBox="0 0 24 24" width="38" height="38" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinejoin="round" className="flex-none" aria-hidden><path d={m.arrow} /></svg>
              <span>
                <span className="block text-2xl leading-tight font-bold">{m.title}</span>
                <span className="block leading-snug font-medium opacity-85">{m.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
      </div>
      <div className="mt-5 flex flex-wrap gap-3">
        <Link href={`/play?mode=${mode}`} className="button-go grow" data-testid="start">Mulai Berkendara</Link>
        <button type="button" className="button-plain min-h-14! bg-night/70! hover:bg-night/90!" onClick={() => setSettings(true)}>Pengaturan</button>
      </div>
      {settings && (
        <Panel label="Pengaturan" onClose={() => setSettings(false)} testId="settings">
          <h2 className="pb-4 text-2xl font-extrabold">Pengaturan</h2>
          <SettingsForm />
          <button type="button" className="button-go mt-5 w-full" onClick={() => setSettings(false)}>Selesai</button>
        </Panel>
      )}
    </div>
  );
}
