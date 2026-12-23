"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { GameSession } from "@/game/core/GameSession";
import type { InputManager, TouchControl } from "@/game/core/InputManager";
import { useGame } from "@/stores/gameStore";

/** Aktif pada layar sentuh, atau begitu ada sentuhan pertama di perangkat hibrida. */
export function useTouch(): boolean {
  const [touch, setTouch] = useState(() => window.matchMedia("(pointer: coarse)").matches);
  useEffect(() => {
    if (touch) return;
    const seen = () => setTouch(true);
    window.addEventListener("touchstart", seen, { once: true, passive: true });
    return () => window.removeEventListener("touchstart", seen);
  }, [touch]);
  return touch;
}

/** Ikuti jari ini walau keluar dari tombol. */
function grab(e: PointerEvent): void {
  try {
    e.currentTarget.setPointerCapture(e.pointerId);
  } catch {
    // Jari sudah diangkat sebelum sempat ditangkap.
  }
}

function Pad({ input, control, label, className, children }: { input: InputManager; control: TouchControl; label: string; className: string; children: React.ReactNode }) {
  const [held, setHeld] = useState(false);
  const end = (e: PointerEvent) => {
    input.touchEnd(e.pointerId);
    setHeld(false);
  };
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      data-held={held}
      data-testid={`touch-${control}`}
      className={`touch-pad pointer-events-auto ${className}`}
      onPointerDown={(e) => {
        e.preventDefault();
        grab(e);
        input.touchStart(e.pointerId, control);
        setHeld(true);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}

const STICK = 52;

/** Tongkat gerak saat berjalan kaki. */
function Stick({ input }: { input: InputManager }) {
  const knob = useRef<HTMLDivElement>(null);
  const finger = useRef<number | null>(null);
  useEffect(() => () => input.setStick(0, 0), [input]);
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (finger.current !== e.pointerId) return;
    const r = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - r.left - r.width / 2;
    const dy = e.clientY - r.top - r.height / 2;
    const k = 1 / Math.max(STICK, Math.hypot(dx, dy));
    input.setStick(dx * k, -dy * k);
    knob.current!.style.transform = `translate(${dx * k * STICK}px, ${dy * k * STICK}px)`;
  };
  const end = (e: PointerEvent) => {
    if (finger.current !== e.pointerId) return;
    finger.current = null;
    input.setStick(0, 0);
    knob.current!.style.transform = "";
  };
  return (
    <div
      className="touch-pad pointer-events-auto h-36 w-36 rounded-full!"
      role="application"
      aria-label="Tongkat jalan"
      data-testid="touch-stick"
      onPointerDown={(e) => {
        finger.current = e.pointerId;
        grab(e);
        move(e);
      }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div ref={knob} className="h-14 w-14 rounded-full bg-white/70" />
    </div>
  );
}

/** Geser di mana saja untuk memutar kamera. */
function LookArea({ input }: { input: InputManager }) {
  const last = useRef<{ id: number; x: number; y: number } | null>(null);
  const end = (e: PointerEvent) => {
    if (last.current?.id === e.pointerId) last.current = null;
  };
  return (
    <div
      className="absolute inset-0 z-5 touch-none"
      data-testid="touch-look"
      onPointerDown={(e) => {
        last.current ??= { id: e.pointerId, x: e.clientX, y: e.clientY };
      }}
      onPointerMove={(e) => {
        const p = last.current;
        if (p?.id !== e.pointerId) return;
        input.drag(e.clientX - p.x, e.clientY - p.y);
        last.current = { id: p.id, x: e.clientX, y: e.clientY };
      }}
      onPointerUp={end}
      onPointerCancel={end}
    />
  );
}

export function TouchControls({ session }: { session: GameSession }) {
  const { input } = session;
  const onFoot = useGame((s) => s.onFoot);
  const free = useGame((s) => s.mode === "free");
  const left = "absolute bottom-5 left-[max(16px,env(safe-area-inset-left))] flex gap-3";
  const right = "absolute right-[max(16px,env(safe-area-inset-right))] bottom-5 flex items-end gap-3";
  if (onFoot)
    return (
      <>
        <LookArea input={input} />
        <div className="pointer-events-none absolute inset-0 z-10" data-testid="touch-controls">
          <div className={left}><Stick input={input} /></div>
          <div className={right}><Pad input={input} control="jump" label="Lompat" className="h-20 w-20 rounded-full! text-sm">Lompat</Pad></div>
        </div>
      </>
    );
  return (
    <div className="pointer-events-none absolute inset-0 z-10" data-testid="touch-controls">
      <div className={left}>
        <Pad input={input} control="left" label="Belok kiri" className="h-20 w-20"><Arrow turn={180} /></Pad>
        <Pad input={input} control="right" label="Belok kanan" className="h-20 w-20"><Arrow turn={0} /></Pad>
      </div>
      <div className={right}>
        {free && <button type="button" className="touch-pad pointer-events-auto h-14 w-16 text-sm" data-testid="touch-leave" onClick={() => session.act("enter")}>Turun</button>}
        <Pad input={input} control="handbrake" label="Rem tangan" className="h-14 w-16 text-sm">Tangan</Pad>
        <Pad input={input} control="brake" label="Rem dan mundur" className="h-20 w-20">Rem</Pad>
        <Pad input={input} control="gas" label="Gas" className="h-28 w-20 text-lg">Gas</Pad>
      </div>
    </div>
  );
}

function Arrow({ turn }: { turn: number }) {
  return (
    <svg viewBox="0 0 24 24" width="34" height="34" style={{ transform: `rotate(${turn}deg)` }} aria-hidden>
      <path d="M8 4l9 8-9 8z" fill="currentColor" />
    </svg>
  );
}
