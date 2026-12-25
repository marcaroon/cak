"use client";

import { Canvas } from "@react-three/fiber";
import { Physics } from "@react-three/rapier";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { ASSET_PARTS, hasWebGL2, loadAssets, type GameAssets } from "@/game/core/assets";
import type { GameSession } from "@/game/core/GameSession";
import { FIXED_DT } from "@/game/vehicle/config";
import { GameWorld } from "@/game/view/GameWorld";
import { warmChunkWorkers } from "@/game/world/chunkWorkers";
import { dropPaint, facadePixels, paintAhead } from "@/game/world/paintJobs";
import { QUALITY, resolution } from "@/game/world/quality";
import { INITIAL_GAME, useGame, type GameMode } from "@/stores/gameStore";
import { useSettings } from "@/stores/settingsStore";
import { CityMap } from "../map/CityMap";
import { drawBaseMap } from "../map/drawMap";
import { Hud } from "./Hud";
import { ErrorScreen, FinishPanel, LoadingScreen, PauseMenu, RotateHint } from "./Overlays";
import { TouchControls, useTouch } from "./TouchControls";

const NO_WEBGL = "Browser ini tidak menyediakan WebGL 2. Perbarui browser, aktifkan akselerasi grafis di pengaturannya, atau buka lewat Chrome, Edge, atau Firefox versi terbaru.";

function readMode(): GameMode {
  return new URLSearchParams(window.location.search).get("mode") === "waktu" ? "trial" : "free";
}

/** Halaman permainan. Hanya dirender di browser. */
export default function PlayScreen() {
  const [mode] = useState(readMode);
  const [attempt, setAttempt] = useState(0);
  const [supported] = useState(hasWebGL2);
  if (!supported) return <main className="relative h-dvh"><ErrorScreen message={NO_WEBGL} /></main>;
  return <PlayAttempt key={attempt} mode={mode} onRetry={() => setAttempt((n) => n + 1)} />;
}

function PlayAttempt({ mode, onRetry }: { mode: GameMode; onRetry: () => void }) {
  const [assets, setAssets] = useState<GameAssets | null>(null);
  const [session, setSession] = useState<GameSession | null>(null);
  const phase = useGame((s) => s.phase);
  const error = useGame((s) => s.error);
  const mapOpen = useGame((s) => s.mapOpen);
  const weatherSource = useGame((s) => s.weatherSource);
  const touch = useTouch();
  const cleanScreen = useSettings((s) => s.cleanScreen);

  useEffect(() => {
    let cancelled = false;
    useGame.setState({ ...INITIAL_GAME, mode, loading: { done: 0, total: ASSET_PARTS, label: "Mengambil peta Surabaya" } });
    warmChunkWorkers();
    void (async () => {
      await useSettings.persist.rehydrate();
      if (!cancelled) paintAhead(facadePixels(useSettings.getState().quality !== "low"));
      let done = 0;
      try {
        const loaded = await loadAssets(() => {
          done++;
          if (!cancelled) useGame.setState((s) => ({ loading: { ...s.loading, done } }));
        });
        if (!cancelled) setAssets(loaded);
      } catch (e) {
        if (!cancelled) useGame.setState({ phase: "error", error: `${e instanceof Error ? e.message : String(e)}. Periksa koneksi, lalu coba lagi.` });
      }
    })();
    return () => {
      cancelled = true;
      dropPaint();
    };
  }, [mode]);

  // Tab yang ditinggalkan langsung dijeda supaya waktu tidak berjalan diam-diam.
  useEffect(() => {
    if (!session) return;
    const hide = () => document.hidden && session.pause();
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("blur", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("blur", hide);
    };
  }, [session]);

  useEffect(() => session?.input.allowLock(!touch), [session, touch]);

  // Petunjuk putar ponsel menutupi layar, jadi permainan dijeda selama ponsel berdiri.
  useEffect(() => {
    if (!session || !touch) return;
    const portrait = window.matchMedia("(orientation: portrait)");
    const check = () => portrait.matches && session.pause();
    check();
    portrait.addEventListener("change", check);
    return () => portrait.removeEventListener("change", check);
  }, [session, touch, phase]);

  const base = useMemo(() => (session && assets ? drawBaseMap(assets.map, session.graph) : null), [session, assets]);
  const ready = useCallback((s: GameSession | null) => setSession(s), []);
  const crashed = useCallback((e: Event) => {
    e.preventDefault();
    useGame.setState({ phase: "error", error: "Kartu grafis berhenti merespons. Turunkan kualitas gambar bila ini berulang." });
  }, []);

  return (
    <main className="relative h-dvh w-full touch-none overflow-hidden bg-night" data-phase={phase} data-testid="play">
      {assets && (
        <Canvas
          className="absolute! inset-0"
          shadows="percentage"
          dpr={resolution(QUALITY[useSettings.getState().quality]).dpr}
          gl={{ antialias: QUALITY[useSettings.getState().quality].antialias, powerPreference: "high-performance", stencil: false }}
          camera={{ fov: 58, near: 0.25, far: 1000 }}
          onCreated={({ gl }) => gl.domElement.addEventListener("webglcontextlost", crashed)}
        >
          <Suspense fallback={null}>
            {/* World dilangkahkan manual oleh GameSession, jadi loop bawaan dimatikan. */}
            <Physics paused timeStep={FIXED_DT} interpolate={false} gravity={[0, -9.81, 0]} colliders={false}>
              <GameWorld assets={assets} mode={mode} onReady={ready} />
            </Physics>
          </Suspense>
        </Canvas>
      )}
      {session && base && (
        <>
          <Hud session={session} base={base} touch={touch} />
          {touch && (phase === "driving" || phase === "countdown") && !mapOpen && <TouchControls session={session} />}
          {mapOpen && <CityMap session={session} base={base} onClose={() => session.toggleMap(false)} />}
          {phase === "paused" && assets && <PauseMenu session={session} touch={touch} wardrobe={assets.wardrobe} />}
          {phase === "finished" && <FinishPanel session={session} />}
          {touch && <RotateHint />}
          {/* Tampil beberapa detik di awal dan setiap jeda; selalu ada di peta besar dan halaman kredit. */}
          {(!cleanScreen || phase === "paused" || phase === "finished") && (
            <a key={phase} href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className={`credit hud-text absolute bottom-1 z-10 text-[11px] text-white/80 hover:underline ${phase === "paused" || phase === "finished" ? "right-[clamp(16px,4vw,56px)]" : "left-6"} ${phase === "driving" ? "glimpse" : ""}`}>
              © OpenStreetMap contributors{weatherSource && ` · Cuaca: ${weatherSource}`}
            </a>
          )}
        </>
      )}
      {phase === "loading" && <LoadingScreen touch={touch} />}
      {phase === "error" && <ErrorScreen message={error ?? "Terjadi kesalahan."} onRetry={onRetry} />}
    </main>
  );
}
