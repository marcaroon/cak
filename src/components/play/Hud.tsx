"use client";

import { useEffect, useState } from "react";
import type { GameSession } from "@/game/core/GameSession";
import { formatDelta, formatDistance, formatLeft, formatTime } from "@/lib/format";
import { useGame, type Notice, type Prompt } from "@/stores/gameStore";
import { useSettings } from "@/stores/settingsStore";
import { Minimap } from "../map/Minimap";
import type { BaseMap } from "../map/drawMap";
import { Coach } from "./Coach";
import { Key } from "./Controls";
import { PhoneMenu } from "./PhoneMenu";
import { tapping } from "./tapping";

/** Di layar sentuh seluruh pojok ini dikecilkan, jadi satuannya dibuat lebih besar supaya tetap terbaca. */
function Speed({ touch }: { touch: boolean }) {
  const { kmh, gear } = useGame((s) => s.hud);
  return (
    <p className="hud-text flex items-baseline gap-1.5 leading-none" data-testid="speed">
      <span className="text-2xl font-semibold tabular-nums" data-testid="kmh">{kmh}</span>
      <span className={`font-medium ${touch ? "text-base text-white" : "text-xs text-white/80"}`}>km/jam</span>
      <span className={`pl-1 font-semibold text-amber ${touch ? "text-lg" : "text-sm"}`} data-testid="gear" aria-label={`Gigi ${gear}`}>{gear}</span>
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

/** Waktu lomba: dua baris kecil di samping minimap, di tempat yang sama dengan pesanan. */
function TrialLines({ touch }: { touch: boolean }) {
  const trial = useGame((s) => s.trial);
  if (!trial) return null;
  return (
    <div className={`hud-text w-max leading-snug text-white/85 tabular-nums ${touch ? "text-sm" : "text-[11px]"}`} data-testid="trial-hud">
      <p>
        <span className={`font-semibold text-white ${touch ? "text-xl" : "text-base"}`} data-testid="timer">{formatTime(trial.time)}</span>
        {trial.delta !== null && <span className="pl-2 font-medium" style={{ color: trial.delta <= 0 ? TONE.good : "#ff9d80" }}>{formatDelta(trial.delta)}</span>}
      </p>
      <p>Checkpoint {Math.min(trial.checkpoint + 1, trial.total)}/{trial.total}<span className="pl-2">{formatDistance(trial.toNext)}</span></p>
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

/** Peringatan tetap tampil di Layar bersih; tanpa itu pemain tidak tahu mengapa lombanya diulang. */
function Messages({ alertsOnly }: { alertsOnly: boolean }) {
  const alert = useGame((s) => s.alert);
  const notice = useBrief(useGame((s) => s.notice), 2600);
  const text = alert ?? (alertsOnly && notice?.tone !== "warn" ? null : notice?.text);
  return (
    <div className="absolute top-16 left-1/2 w-max max-w-[60vw] -translate-x-1/2 text-center" role="status" aria-live="polite">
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
                  className={`hud-text pointer-events-auto text-white hover:text-amber ${touch ? "min-h-11 flex-1 px-1" : "flex items-center gap-1.5"}`}
                  {...tapping(() => session.act(i === 0 ? "reply1" : "reply2"))}
                >
                  {!touch && <span aria-hidden><Key>{String(i + 1)}</Key></span>}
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

const ACTION = { E: "interact", F: "enter", Q: "rude", P: "phone" } as const;

/** Tombol yang berlaku saat ini saja. Di layar sentuh, tulisannya bisa diketuk. */
function Prompts({ session, touch }: { session: GameSession; touch: boolean }) {
  const prompts = useGame((s) => s.prompts);
  const act = (key: Prompt["key"]) => key !== "Spasi" && session.act(ACTION[key]);
  return (
    <div className={`absolute flex flex-col items-end gap-1.5 ${touch ? "top-20 right-[max(16px,env(safe-area-inset-right))]" : "right-7 bottom-14"}`} data-testid="prompts">
      {prompts.map(({ key, text }) =>
        touch ? key !== "Spasi" && (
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
  phone: "M8 3h8a1.5 1.5 0 011.5 1.5v15A1.5 1.5 0 0116 21H8a1.5 1.5 0 01-1.5-1.5v-15A1.5 1.5 0 018 3zM8.5 5.5v11.5h7V5.5zM11 18.3v1h2v-1z",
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
  const phone = useGame((s) => s.phone);
  const framing = phone === "camera" || phone === "selfie";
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
    <div className={`pointer-events-none absolute inset-0 z-10 select-none ${phase === "paused" || phase === "finished" ? "hidden" : ""}`} data-testid="hud">
      <div className={`absolute flex gap-4 ${framing ? "hidden" : ""} ${touch ? "top-3 left-[max(12px,env(safe-area-inset-left))] origin-top-left scale-75" : "bottom-6 left-6 items-end"}`}>
        {!clean && <Clock touch={touch} />}
        {!clean && <Minimap session={session} base={base} />}
        <div className="flex flex-col justify-end gap-2">
          <TrialLines touch={touch} />
          <JobLines touch={touch} />
          {!clean && !onFoot && <Speed touch={touch} />}
        </div>
      </div>
      {!clean && !framing && street && (
        <p key={street} className={`hud-text glimpse absolute font-semibold whitespace-nowrap ${touch ? "bottom-3 left-1/2 -translate-x-1/2 text-sm" : "right-7 bottom-6 text-base"}`} data-testid="street">{street}</p>
      )}
      <Messages alertsOnly={clean} />
      <Subtitle session={session} touch={touch} />
      {(touch || !clean) && (phone === "home" ? <PhoneMenu session={session} touch={touch} /> : <Prompts session={session} touch={touch} />)}
      {!touch && !clean && !framing && <Coach />}
      {phase === "countdown" && countdown > 0 && (
        <div className="hud-text absolute top-5 left-1/2 -translate-x-1/2 text-4xl leading-none font-semibold" data-testid="countdown" aria-live="assertive">{countdown}</div>
      )}
      {go && <div className="hud-text absolute top-5 left-1/2 -translate-x-1/2 text-2xl leading-none font-semibold">Jalan!</div>}
      {touch && !framing && (
        <div className="absolute top-3 right-[max(16px,env(safe-area-inset-right))] flex gap-2">
          <ActionButton icon="camera" label="Ganti jarak kamera" onClick={() => session.act("camera")} />
          {free && <ActionButton icon="work" label="Mulai atau berhenti narik" onClick={() => session.act("work")} />}
          {onFoot && <ActionButton icon="phone" label="Buka atau tutup ponsel" onClick={() => session.act("phone")} />}
          <ActionButton icon="map" label="Buka peta" onClick={() => session.act("map")} />
          <ActionButton icon="pause" label="Jeda" onClick={() => session.act("pause")} />
        </div>
      )}
      {!clean && showFps && fps && (
        <div className={`hud-text absolute text-[11px] text-white/80 tabular-nums ${touch ? "top-1 left-1/2 -translate-x-1/2" : "top-4 left-6"}`} data-testid="fps">
          {Math.round(fps.median)} FPS median · P95 {fps.p95.toFixed(1).replace(".", ",")} ms
        </div>
      )}
    </div>
  );
}
