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
/** Jari yang ditarik sejauh ini dari tengah tongkat berarti lari sekencangnya. */
const FAR = 88;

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
    input.setStick(dx * k, -dy * k, Math.hypot(dx, dy) > FAR);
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
      className="touch-pad touch-stick pointer-events-auto h-36 w-36"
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
      <div ref={knob} className="h-12 w-12 rounded-full bg-white/55" />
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
  const phone = useGame((s) => s.phone);
  const ball = useGame((s) => s.ball);
  const framing = phone === "camera" || phone === "selfie";
  const left = "absolute bottom-4 left-[max(12px,env(safe-area-inset-left))] flex";
  const right = "absolute right-[max(12px,env(safe-area-inset-right))] bottom-4 grid justify-items-end";
  if (onFoot)
    return (
      <>
        <LookArea input={input} />
        <div className="pointer-events-none absolute inset-0 z-10" data-testid="touch-controls">
          {!framing && <div className={left}><Stick input={input} /></div>}
          {phone === "off" && (
            <div className={right}>
              <div className="flex items-end">
                {!ball && <button type="button" className="touch-pad pointer-events-auto h-14 w-16" data-testid="touch-crouch" onClick={() => session.act("crouch")}><Glyph name="crouch" size={22} />Jongkok</button>}
                <Pad input={input} control="jump" label={ball ? "Tembak" : "Lompat"} className="h-20 w-20"><Glyph name="jump" size={30} />{ball ? "Tembak" : "Lompat"}</Pad>
              </div>
            </div>
          )}
        </div>
      </>
    );
  return (
    <div className="pointer-events-none absolute inset-0 z-10" data-testid="touch-controls">
      <div className={left}>
        <Pad input={input} control="left" label="Belok kiri" className="h-22 w-20"><Glyph name="left" size={38} /></Pad>
        <Pad input={input} control="right" label="Belok kanan" className="h-22 w-20"><Glyph name="right" size={38} /></Pad>
      </div>
      <div className={right}>
        {/* Yang jarang dipakai di atas, pedal di bawah ibu jari; mobil di tengah tetap terlihat. */}
        <div className="flex">
          {free && <button type="button" className="touch-pad pointer-events-auto h-14 w-18" data-testid="touch-leave" onClick={() => session.act("enter")}><Glyph name="leave" size={24} />Turun</button>}
          <Pad input={input} control="handbrake" label="Rem tangan" className="h-14 w-18"><Glyph name="handbrake" size={24} />Rem tangan</Pad>
        </div>
        <div className="flex items-end">
          <Pad input={input} control="brake" label="Rem dan mundur" className="h-20 w-22"><Glyph name="brake" size={46} /></Pad>
          <Pad input={input} control="gas" label="Gas" className="h-24 w-20"><Glyph name="gas" size={50} /></Pad>
        </div>
      </div>
    </div>
  );
}

const GLYPHS = {
  left: "M14.5 5.5L8 12l6.5 6.5",
  right: "M9.5 5.5L16 12l-6.5 6.5",
  // Pedal gas tinggi dan ramping, pedal rem lebar, seperti di lantai mobil.
  gas: "M9.2 3.5h5.6a1 1 0 011 1l-.7 15a1 1 0 01-1 1H9.9a1 1 0 01-1-1l-.7-15a1 1 0 011-1zM10.4 7.5h3.2M10.4 10.7h3.2M10.4 13.9h3.2",
  brake: "M5.2 7h13.6a1.4 1.4 0 011.4 1.5l-.5 7a1.4 1.4 0 01-1.4 1.3H5.7a1.4 1.4 0 01-1.4-1.3l-.5-7A1.4 1.4 0 015.2 7zM8 10v4M12 10v4M16 10v4",
  handbrake: "M12 18a6 6 0 100-12 6 6 0 000 12zM10.7 15V9h1.9a1.8 1.8 0 010 3.6h-1.9M4.6 6.5a9.2 9.2 0 000 11M19.4 6.5a9.2 9.2 0 010 11",
  leave: "M13 4.5H6v15h7M10 12h9.5M16 8.5l3.5 3.5-3.5 3.5",
  crouch: "M6 5.5l6 6 6-6M6 11.5l6 6 6-6",
  jump: "M6 13l6-6 6 6M6 18.5l6-6 6 6",
} as const;

function Glyph({ name, size }: { name: keyof typeof GLYPHS; size: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={size > 36 ? 1.3 : 1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={GLYPHS[name]} />
    </svg>
  );
}
