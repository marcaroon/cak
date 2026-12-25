"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { fetchFirst } from "@/game/core/firstFiles";
import { warmChunkWorkers } from "@/game/world/chunkWorkers";
import { fillPhoneScreen, savesData } from "@/lib/device";
import { Icon } from "./ui/Icon";
import { Panel } from "./ui/Panel";
import { SettingsForm } from "./ui/SettingsForm";
import { useHydratedSettings } from "./ui/useHydratedSettings";

const MODES = [
  { id: "bebas", title: "Jelajah Bebas", hint: "Naik mobil atau jalan kaki, tanpa batas waktu", icon: "compass" },
  { id: "waktu", title: "Kejar Waktu", hint: "Hafal Surabaya? 3,3 km lewat Majapahit dan Grahadi", icon: "clock" },
] as const;

export function Landing() {
  useHydratedSettings();
  const [mode, setMode] = useState<(typeof MODES)[number]["id"]>("bebas");
  const [settings, setSettings] = useState(false);
  // Selagi pemain memilih mode, permainan sudah mulai diunduh.
  useEffect(() => {
    if (savesData()) return;
    const timer = setTimeout(() => {
      // Kode permainan lebih dulu: pemain yang cepat menekan mulai tidak menunggu di layar kosong.
      void import("./play/PlayScreen").catch(() => {}).then(() => {
        warmChunkWorkers();
        fetchFirst();
      });
    }, 300);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="menu-body w-[300px]">
      {/* Disembunyikan selama Pengaturan terbuka, karena menunya tembus pandang. */}
      <div className={settings ? "invisible" : ""}>
        <h1 className="text-[32px] leading-none font-bold tracking-tight">CAK!</h1>
        <p className="mt-1.5 text-[13px] text-white/70">Mulai dari Jalan Tunjungan</p>
        <fieldset className="mt-6">
          <legend className="sr-only">Pilih mode</legend>
          {MODES.map((m) => (
            <label key={m.id} className="row cursor-pointer py-2!">
              <input type="radio" name="mode" value={m.id} checked={mode === m.id} onChange={() => setMode(m.id)} className="sr-only" />
              <Icon name={m.icon} />
              <span className="leading-tight">
                <span className="block">{m.title}</span>
                <span className="block text-xs opacity-65">{m.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <div className="rows mt-3 border-t border-white/20 pt-3">
          <Link href={`/play?mode=${mode}`} className="row font-semibold! text-amber" data-testid="start" onClick={() => void fillPhoneScreen()}><Icon name="play" />Mulai Berkendara</Link>
          <button type="button" className="row" onClick={() => setSettings(true)}><Icon name="sliders" />Pengaturan</button>
        </div>
      </div>
      {settings && (
        <Panel label="Pengaturan" onClose={() => setSettings(false)} testId="settings">
          <SettingsForm onDone={() => setSettings(false)} />
        </Panel>
      )}
    </div>
  );
}
