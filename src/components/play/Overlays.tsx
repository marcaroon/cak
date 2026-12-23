"use client";

import Link from "next/link";
import { useState } from "react";
import type { GameSession } from "@/game/core/GameSession";
import { readLedger } from "@/game/jobs/ledger";
import { formatDelta, formatRupiah, formatStars, formatTime } from "@/lib/format";
import { useGame } from "@/stores/gameStore";
import { useSettings } from "@/stores/settingsStore";
import { Panel } from "../ui/Panel";
import { SettingsForm } from "../ui/SettingsForm";
import type { Wardrobe } from "@/game/progress/wardrobe";
import { CharacterMenu } from "./CharacterMenu";
import { GarageMenu } from "./GarageMenu";
import { Controls } from "./Controls";

export function LoadingScreen({ touch }: { touch: boolean }) {
  const { done, total, label } = useGame((s) => s.loading);
  const percent = Math.round((done / Math.max(1, total)) * 100);
  return (
    <div className="absolute inset-0 z-20 grid place-items-center overflow-auto bg-night p-6" data-testid="loading">
      <div className="w-[min(600px,100%)]">
        <p className="text-3xl leading-tight font-extrabold">Jalan Tunjungan</p>
        <p className="text-lg font-semibold text-white/75">Surabaya Pusat</p>
        <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-white/15" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Kemajuan memuat">
          <div className="h-full origin-left bg-amber transition-transform duration-200" style={{ transform: `scaleX(${percent / 100})` }} />
        </div>
        <p className="mt-2 pb-8 text-sm text-white/75">{label}</p>
        <Controls touch={touch} />
        <p className="mt-8 text-xs text-white/60">Peta © OpenStreetMap contributors</p>
      </div>
    </div>
  );
}

export function ErrorScreen({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="absolute inset-0 z-40 grid place-items-center bg-night p-6" role="alert" data-testid="error">
      <div className="max-w-md">
        <h1 className="text-3xl font-extrabold">Game belum bisa dibuka</h1>
        <p className="mt-3 text-lg text-white/80">{message}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          {onRetry && <button type="button" className="button-go" onClick={onRetry}>Coba lagi</button>}
          <Link href="/" className="button-plain">Halaman awal</Link>
        </div>
      </div>
    </div>
  );
}

export function PauseMenu({ session, touch, wardrobe }: { session: GameSession; touch: boolean; wardrobe: Wardrobe }) {
  const onFoot = useGame((s) => s.onFoot);
  const recover = () => {
    session.resume();
    session.act("reset");
  };
  const [view, setView] = useState<"menu" | "settings" | "garage" | "character">("menu");
  const [{ trips, earned, stars }] = useState(readLedger);
  return (
    <Panel label={view === "character" ? "Karakter" : view === "garage" ? "Garasi" : "Jeda"} onClose={() => session.resume()} testId="pause">
      {view === "character" ? (
        <CharacterMenu wardrobe={wardrobe} onBack={() => setView("menu")} />
      ) : view === "garage" ? (
        <GarageMenu session={session} onBack={() => setView("menu")} />
      ) : view === "settings" ? (
        <>
          <h2 className="pb-4 text-2xl font-extrabold">Pengaturan</h2>
          <SettingsForm />
          <button type="button" className="button-go mt-5 w-full" onClick={() => setView("menu")}>Selesai</button>
        </>
      ) : (
        <>
          <h2 className="text-3xl font-extrabold">Jeda</h2>
          {!session.trial && trips > 0 && <p className="mt-1 text-sm text-white/75" data-testid="ledger">Hasil narik {formatRupiah(earned)} dari {trips} pesanan, rata-rata ★ {formatStars(stars / trips)}</p>}
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
            <button type="button" className="button-go sm:col-span-2" autoFocus onClick={() => session.resume()}>Lanjutkan</button>
            <button type="button" className="button-plain" onClick={() => session.restart()}>{session.trial ? "Ulangi percobaan" : "Ulang dari Tunjungan"}</button>
            {!session.trial && <button type="button" className="button-plain" onClick={recover}>{onFoot ? "Datangkan mobil" : "Kembali ke jalan"}</button>}
            {!session.trial && <button type="button" className="button-plain text-amber" onClick={() => setView("garage")}>Garasi</button>}
            <button type="button" className="button-plain" onClick={() => setView("settings")}>Pengaturan</button>
            <button type="button" className="button-plain text-amber" onClick={() => setView("character")}>Karakter</button>
            <Link className="button-plain" href="/">Halaman awal</Link>
          </div>
          <div className="mt-7"><Controls touch={touch} /></div>
        </>
      )}
    </Panel>
  );
}

export function FinishPanel({ session }: { session: GameSession }) {
  const result = useGame((s) => s.result);
  const gps = useSettings((s) => s.gps);
  if (!result) return null;
  const { time, previousBest, isRecord } = result;
  return (
    <Panel label="Hasil" testId="finish">
      <p className="text-lg font-semibold text-white/80">{session.route.title}</p>
      <p className="text-7xl leading-none font-extrabold tabular-nums" data-testid="finish-time">{formatTime(time)}</p>
      {previousBest === null ? (
        <p className="mt-3 text-xl font-bold text-[#6ef0ae]">Waktu pertamamu tersimpan.</p>
      ) : (
        <p className="mt-3 text-xl font-bold" style={{ color: isRecord ? "#6ef0ae" : "#ff9d80" }} data-testid="finish-delta">
          {formatDelta(time - previousBest)} {isRecord ? "Rekor baru!" : `dari rekor ${formatTime(previousBest)}`}
        </p>
      )}
      <p className="mt-2 text-white/75">
        {gps ? "Sudah hafal jalannya? Matikan panduan GPS di pengaturan, lalu coba lagi." : "Diselesaikan tanpa panduan GPS."}
      </p>
      <div className="mt-6 grid gap-2.5">
        <button type="button" className="button-go" autoFocus onClick={() => session.restart()}>Coba lagi</button>
        <Link className="button-plain" href="/">Halaman awal</Link>
      </div>
    </Panel>
  );
}

export function RotateHint() {
  return (
    <div className="absolute inset-0 z-30 hidden place-items-center bg-night/95 p-8 text-center portrait:grid" data-testid="rotate">
      <p className="text-2xl font-bold">Putar ponsel ke posisi mendatar untuk menyetir.</p>
    </div>
  );
}
