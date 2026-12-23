"use client";

import { useEffect, useState, type TouchEvent } from "react";
import type { GameSession } from "@/game/core/GameSession";
import { formatDelta, formatDistance, formatLeft, formatTime } from "@/lib/format";
import { useGame, type Notice } from "@/stores/gameStore";
import { useSettings } from "@/stores/settingsStore";
import { Minimap } from "../map/Minimap";
import type { BaseMap } from "../map/drawMap";
import { Coach } from "./Coach";
import { Key } from "./Controls";

function Speed() {
  const { kmh, gear } = useGame((s) => s.hud);
  return (
    <p className="hud-text flex items-baseline gap-1.5 leading-none" data-testid="speed">
      <span className="text-2xl font-semibold tabular-nums" data-testid="kmh">{kmh}</span>
      <span className="text-xs font-medium text-white/80">km/jam</span>
      <span className="pl-1 text-sm font-semibold text-amber" data-testid="gear" aria-label={`Gigi ${gear}`}>{gear}</span>
    </p>
  );
}

/** Jam dan cuaca Surabaya, sekecil mungkin di atas minimap. */
function Clock({ touch }: { touch: boolean }) {
  const clock = useGame((s) => s.hud.clock);
  const sky = useGame((s) => s.hud.sky);
  return (
    <p className={`hud-text absolute text-xs whitespace-nowrap text-white/85 tabular-nums ${touch ? "top-1 left-[max(12px,env(safe-area-inset-left))] hidden" : "-top-5 left-0.5"}`} data-testid="clock">
      {clock}<span className="pl-2 text-white/65">{sky}</span>
    </p>
  );
}

function TrialPanel({ compact }: { compact: boolean }) {
  const trial = useGame((s) => s.trial);
  if (!trial) return null;
  if (compact) return (
    <div className="hud-text absolute top-4 left-[max(16px,env(safe-area-inset-left))] text-xs tabular-nums" data-testid="trial-hud">
      <span data-testid="timer">{formatTime(trial.time)}</span> · Checkpoint {Math.min(trial.checkpoint + 1, trial.total)}/{trial.total}
    </div>
  );
  return (
    <div className="hud-text absolute top-4 left-1/2 -translate-x-1/2 text-center" data-testid="trial-hud">
      <div className="text-4xl leading-none font-extrabold tabular-nums" data-testid="timer">{formatTime(trial.time)}</div>
      <div className="mt-1 font-semibold">
        Checkpoint {Math.min(trial.checkpoint + 1, trial.total)}/{trial.total}
        <span className="pl-3 text-white/85">{formatDistance(trial.toNext)}</span>
      </div>
      {trial.delta !== null && (
        <div className="text-lg font-bold tabular-nums" style={{ color: trial.delta <= 0 ? "#6ef0ae" : "#ff9d80" }}>{formatDelta(trial.delta)}</div>
      )}
    </div>
  );
}

/** Teks terakhir dari `notice`, sampai `ms` berlalu. */
function useBrief(notice: Notice | null, ms: number): Notice | null {
  const [hidden, setHidden] = useState(0);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setHidden(notice.id), ms);
    return () => window.clearTimeout(timer);
  }, [notice, ms]);
  return notice && notice.id !== hidden ? notice : null;
}

/** Pesanan yang sedang dikerjakan: dua baris kecil di samping minimap, tanpa kotak. */
function JobLines({ touch }: { touch: boolean }) {
  const job = useGame((s) => s.job);
  const note = useBrief(useGame((s) => s.jobNote), 3800);
  if (!job && !note) return null;
  return (
    <div className={`hud-text w-max max-w-52 leading-snug text-white/85 tabular-nums ${touch ? "text-sm" : "text-[11px]"}`} role="status">
      {note ? (
        <p key={note.id} className="appear" style={{ color: TONE[note.tone] }} data-testid="job-note">{note.text}</p>
      ) : job && (
        <div data-testid="job">
          <p className="truncate font-medium text-white">{job.task}</p>
          {job.toNext !== null && (
            <p>
              {formatDistance(job.toNext)}
              {job.left !== null && <span className="pl-2" style={job.left < 0 ? { color: TONE.warn } : undefined}>{formatLeft(job.left)}</span>}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

const TONE = { info: "rgb(255 255 255 / 0.92)", good: "#8df2bf", warn: "#ffd27a" };

function Messages({ alertsOnly }: { alertsOnly: boolean }) {
  const alert = useGame((s) => s.alert);
  const notice = useBrief(useGame((s) => s.notice), 2600);
  const text = alert ?? (alertsOnly ? null : notice?.text);
  return (
    <div className={alertsOnly ? "absolute top-14 left-4 max-w-[60vw]" : "absolute top-20 left-1/2 w-max max-w-[90vw] -translate-x-1/2"} role="status" aria-live="polite">
      {text && <p className="hud-text text-sm font-medium" style={{ color: TONE[alert ? "warn" : (notice?.tone ?? "info")] }} data-testid="message">{text}</p>}
    </div>
  );
}

/** Takarir kecil di tepi bawah layar, tanpa kotak: paling banyak dua baris pendek. */
function Subtitle({ session, touch }: { session: GameSession; touch: boolean }) {
  const speech = useGame((s) => s.speech);
  return (
    <div className={`absolute left-1/2 -translate-x-1/2 text-center text-balance ${touch ? "bottom-8 w-[min(340px,40vw)]" : "bottom-5 w-[min(440px,38vw)]"}`} aria-live="polite">
      {speech && (
        <div key={speech.id} className="hud-text appear text-[13px] leading-[1.35] text-white/95" data-testid="speech">
          <p>{speech.title && <span className="font-semibold">{speech.title}. </span>}{speech.text}</p>
          {speech.meaning && <p className="text-[11px] text-white/80">{speech.meaning}</p>}
          {speech.replies && (
            <div className={`flex items-center justify-center text-xs font-semibold ${touch ? "gap-1" : "mt-2 gap-5"}`} role="group" aria-label="Pilih jawaban">
              {speech.replies.map(({ label }, i) => (
                <button
                  type="button"
                  key={label}
                  className={`hud-text pointer-events-auto text-amber hover:text-white ${touch ? "min-h-11 flex-1 px-1" : ""}`}
                  {...tapping(() => session.act(i === 0 ? "reply1" : "reply2"))}
                >
                  {!touch && <span className="mr-1.5 text-white" aria-hidden>{i + 1}.</span>}
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Tombol di layar permainan. Browser tidak mengirim `click` untuk jari kedua
 * selama jari pertama menahan gas, jadi sentuhan ditangani saat jari diangkat.
 */
function tapping(act: () => void) {
  return {
    onClick: act,
    onTouchEnd: (e: TouchEvent<HTMLButtonElement>) => {
      // Cegah `click` susulan mengenai menu yang baru terbuka di bawah jari.
      if (e.cancelable) e.preventDefault();
      const { clientX: x, clientY: y } = e.changedTouches[0];
      const box = e.currentTarget.getBoundingClientRect();
      if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) act();
    },
  };
}

/** Tombol yang berlaku saat ini saja. Di layar sentuh, tulisannya bisa diketuk. */
function Prompts({ session, touch }: { session: GameSession; touch: boolean }) {
  const prompts = useGame((s) => s.prompts);
  const act = (key: "E" | "F") => session.act(key === "E" ? "interact" : "enter");
  return (
    <div className={`absolute flex flex-col items-end gap-1.5 ${touch ? "top-20 right-[max(16px,env(safe-area-inset-right))]" : "right-7 bottom-14"}`} data-testid="prompts">
      {prompts.map(({ key, text }) =>
        touch ? (
          <button key={key} type="button" className="touch-pad appear pointer-events-auto min-h-11 px-4 text-sm" {...tapping(() => act(key))}>{text}</button>
        ) : (
          <p key={key} className="hud-text appear flex items-center gap-1.5 text-sm font-medium text-white/90">{text}<Key>{key}</Key></p>
        ),
      )}
    </div>
  );
}

const ICONS = {
  pause: "M7 5h4v14H7zM13 5h4v14h-4z",
  camera: "M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.5 3.5 0 100 7 3.5 3.5 0 000-7z",
  work: "M8 7V5.5A1.5 1.5 0 019.5 4h5A1.5 1.5 0 0116 5.5V7h4v12H4V7zM10 7h4V6h-4z",
  map: "M9 4L3 6v14l6-2 6 2 6-2V4l-6 2zM9 6.2l6 2v9.6l-6-2z",
};

function ActionButton({ icon, label, onClick }: { icon: keyof typeof ICONS; label: string; onClick: () => void }) {
  return (
    <button type="button" className="hud-button pointer-events-auto" aria-label={label} {...tapping(onClick)}>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" fillRule="evenodd" aria-hidden><path d={ICONS[icon]} /></svg>
    </button>
  );
}

/**
 * HUD minimalis: minimap dan kecepatan kecil saja. Nama jalan, petunjuk, dan
 * tombol muncul ketika berguna lalu hilang sendiri.
 */
export function Hud({ session, base, touch }: { session: GameSession; base: BaseMap; touch: boolean }) {
  const street = useGame((s) => s.hud.street);
  const countdown = useGame((s) => s.countdown);
  const phase = useGame((s) => s.phase);
  const onFoot = useGame((s) => s.onFoot);
  const fps = useGame((s) => s.fps);
  const free = useGame((s) => s.mode === "free");
  const clean = useSettings((s) => s.cleanScreen);
  const showFps = useSettings((s) => s.showFps);
  const [go, setGo] = useState(false);

  useEffect(() => {
    // "Jalan!" tampil sebentar setelah hitungan habis.
    return useGame.subscribe((now, before) => {
      if (before.phase !== "countdown" || now.phase !== "driving") return;
      setGo(true);
      window.setTimeout(() => setGo(false), 900);
    });
  }, []);

  return (
    <div className="pointer-events-none absolute inset-0 z-10 select-none" data-testid="hud">
      <div className={`absolute flex gap-4 ${touch ? "top-3 left-[max(12px,env(safe-area-inset-left))] origin-top-left scale-75" : "bottom-6 left-6 items-end"}`}>
        {!clean && <Clock touch={touch} />}
        {!clean && <Minimap session={session} base={base} />}
        <div className="flex flex-col justify-end gap-2">
          <JobLines touch={touch} />
          {!clean && !onFoot && <Speed />}
        </div>
      </div>
      {!clean && street && (
        <p key={street} className={`hud-text glimpse absolute font-semibold whitespace-nowrap ${touch ? "bottom-3 left-1/2 -translate-x-1/2 text-sm" : "right-7 bottom-6 text-base"}`} data-testid="street">{street}</p>
      )}
      <TrialPanel compact={clean} />
      <Messages alertsOnly={clean} />
      <Subtitle session={session} touch={touch} />
      {(touch || !clean) && <Prompts session={session} touch={touch} />}
      {!touch && !clean && <Coach />}
      {phase === "countdown" && countdown > 0 && (
        <div className={clean ? "hud-text absolute top-9 left-4 text-lg font-bold" : "hud-text absolute inset-0 grid place-items-center pb-[18vh] text-[8rem] font-extrabold"} data-testid="countdown" aria-live="assertive">{countdown}</div>
      )}
      {go && <div className={clean ? "hud-text absolute top-9 left-4 text-lg font-bold text-amber" : "hud-text absolute inset-0 grid place-items-center pb-[18vh] text-7xl font-extrabold text-amber"}>Jalan!</div>}
      {touch && (
        <div className="absolute top-3 right-[max(16px,env(safe-area-inset-right))] flex gap-2">
          <ActionButton icon="camera" label="Ganti jarak kamera" onClick={() => session.act("camera")} />
          {free && <ActionButton icon="work" label="Mulai atau berhenti narik" onClick={() => session.act("work")} />}
          <ActionButton icon="map" label="Buka peta" onClick={() => session.act("map")} />
          <ActionButton icon="pause" label="Jeda" onClick={() => session.act("pause")} />
        </div>
      )}
      {!clean && showFps && fps && (
        <div className={`absolute rounded bg-black/50 px-2 pt-1 text-sm tabular-nums ${touch ? "top-3 left-1/2 -translate-x-1/2" : "top-4 left-4"}`} data-testid="fps">
          {Math.round(fps.median)} FPS median · P95 {fps.p95.toFixed(1).replace(".", ",")} ms
        </div>
      )}
    </div>
  );
}
