"use client";

import Link from "next/link";
import { useState } from "react";
import type { GameSession } from "@/game/core/GameSession";
import { fillPhoneScreen } from "@/lib/device";
import { readLedger } from "@/game/jobs/ledger";
import { formatDelta, formatRupiah, formatStars, formatTime } from "@/lib/format";
import { useGame } from "@/stores/gameStore";
import { useSettings } from "@/stores/settingsStore";
import { Icon } from "../ui/Icon";
import { Panel } from "../ui/Panel";
import { SettingsForm } from "../ui/SettingsForm";
import type { Wardrobe } from "@/game/progress/wardrobe";
import { AlbumMenu } from "./AlbumMenu";
import { CharacterMenu } from "./CharacterMenu";
import { GarageMenu } from "./GarageMenu";
import { Controls } from "./Controls";

export function LoadingScreen({ touch }: { touch: boolean }) {
  const { done, total, label } = useGame((s) => s.loading);
  const percent = Math.round((done / Math.max(1, total)) * 100);
  return (
    <div className="photo absolute inset-0 z-20" data-testid="loading">
      <div className="menu">
        <div className="menu-body mb-0! w-[260px]">
          <p className="menu-title">Jalan Tunjungan</p>
          <p className="text-[13px] text-white/70">Surabaya Pusat</p>
          <div className="mt-4 h-0.5 overflow-hidden bg-white/20" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Kemajuan memuat">
            <div className="h-full origin-left bg-paper transition-transform duration-200" style={{ transform: `scaleX(${percent / 100})` }} />
          </div>
          <p className="mt-2 text-xs text-white/70">{label}</p>
          <p className="mt-5 text-[11px] text-white/55">Peta © OpenStreetMap contributors</p>
        </div>
        <Controls touch={touch} />
      </div>
    </div>
  );
}

export function ErrorScreen({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="absolute inset-0 z-40 bg-night" role="alert" data-testid="error">
      <div className="menu">
        <div className="menu-body w-[380px]">
          <h1 className="menu-title">Game belum bisa dibuka</h1>
          <p className="mt-2 text-sm leading-relaxed text-white/75">{message}</p>
          <div className="rows mt-4">
            {onRetry && <button type="button" className="row" onClick={onRetry}><Icon name="restart" />Coba lagi</button>}
            <Link href="/" className="row"><Icon name="home" />Halaman awal</Link>
          </div>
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
  const [view, setView] = useState<"menu" | "settings" | "garage" | "character" | "album">(() => (useGame.getState().album ? "album" : "menu"));
  const [{ trips, earned, stars }] = useState(readLedger);
  return (
    <Panel label={view === "character" ? "Karakter" : view === "garage" ? "Garasi" : view === "album" ? "Album" : "Jeda"} onClose={() => session.resume()} testId="pause">
      {view === "album" ? (
        <AlbumMenu onDone={() => session.resume()} />
      ) : view === "character" ? (
        <CharacterMenu session={session} wardrobe={wardrobe} onBack={() => setView("menu")} />
      ) : view === "garage" ? (
        <GarageMenu session={session} onBack={() => setView("menu")} />
      ) : view === "settings" ? (
        <SettingsForm onDone={() => setView("menu")} />
      ) : (
        <>
          <div className="menu-body w-[280px]">
            <h2 className="menu-title">Jeda</h2>
            {!session.trial && trips > 0 && <p className="text-xs text-white/60" data-testid="ledger">{formatRupiah(earned)} dari {trips} pesanan, ★ {formatStars(stars / trips)}</p>}
            <div className="rows mt-3">
              <button type="button" className="row" autoFocus onClick={() => session.resume()}><Icon name="play" />Lanjutkan</button>
              <button type="button" className="row" onClick={() => setView("character")}><Icon name="person" />Karakter</button>
              {!session.trial && <button type="button" className="row" onClick={() => setView("garage")}><Icon name="car" />Garasi</button>}
              <button type="button" className="row" onClick={() => setView("settings")}><Icon name="sliders" />Pengaturan</button>
              {!session.trial && <button type="button" className="row" onClick={recover}><Icon name="road" />{onFoot ? "Datangkan mobil" : "Kembali ke jalan"}</button>}
              <button type="button" className="row" onClick={() => session.restart()}><Icon name="restart" />{session.trial ? "Ulangi percobaan" : "Ulang dari Tunjungan"}</button>
              <Link className="row" href="/"><Icon name="home" />Halaman awal</Link>
            </div>
          </div>
          <Controls touch={touch} foot={onFoot} />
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
      <div className="menu-body w-[300px]">
        <p className="text-[13px] text-white/70">{session.route.title}</p>
        <p className="text-4xl leading-tight font-semibold tabular-nums" data-testid="finish-time">{formatTime(time)}</p>
        {previousBest === null ? (
          <p className="text-sm text-[#8df2bf]">Waktu pertamamu tersimpan.</p>
        ) : (
          <p className="text-sm" style={{ color: isRecord ? "#8df2bf" : "#ff9d80" }} data-testid="finish-delta">
            {formatDelta(time - previousBest)} {isRecord ? "Rekor baru!" : `dari rekor ${formatTime(previousBest)}`}
          </p>
        )}
        <p className="mt-3 text-[13px] leading-snug text-white/60">
          {gps ? "Sudah hafal jalannya? Matikan panduan GPS di pengaturan, lalu coba lagi." : "Diselesaikan tanpa panduan GPS."}
        </p>
        <div className="rows mt-4">
          <button type="button" className="row" autoFocus onClick={() => session.restart()}><Icon name="restart" />Coba lagi</button>
          <Link className="row" href="/"><Icon name="home" />Halaman awal</Link>
        </div>
      </div>
    </Panel>
  );
}

export function RotateHint() {
  return (
    <button type="button" className="absolute inset-0 z-30 hidden w-full place-items-center bg-night/95 p-8 text-center portrait:grid" data-testid="rotate" onClick={() => void fillPhoneScreen()}>
      <span className="text-sm">Putar ponsel ke posisi mendatar untuk menyetir.<span className="mt-1.5 block text-xs text-white/60">Atau ketuk untuk layar penuh.</span></span>
    </button>
  );
}
