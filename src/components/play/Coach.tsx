"use client";

import { useEffect, useState } from "react";
import { useGame } from "@/stores/gameStore";
import { Key } from "./Controls";

type Hint = "drive" | "leave" | "walk";

const HINTS: Record<Hint, [string[], string][]> = {
  drive: [[["WASD"], "Setir"], [["Esc"], "Semua tombol"]],
  leave: [[["F"], "Turun"], [["J"], "Narik"]],
  walk: [[["WASD"], "Jalan"], [["Shift"], "Lari"]],
};
/** Batas tampil, milidetik. Petunjuk hilang lebih awal begitu tombolnya dipakai. */
const LIMIT: Record<Hint, number> = { drive: 6_000, leave: 4_000, walk: 4_000 };
const LEAVE_AFTER = 5_000;

/** Petunjuk singkat di awal permainan. Setiap petunjuk hanya muncul sekali. */
export function Coach() {
  const [hint, setHint] = useState<Hint | null>(null);
  const talking = useGame((s) => s.speech !== null);

  useEffect(() => {
    const seen = new Set<Hint>();
    let now: Hint | null = null;
    let since = performance.now();
    const show = (next: Hint | null) => {
      now = next;
      since = performance.now();
      if (next) seen.add(next);
      setHint(next);
    };
    return useGame.subscribe((s) => {
      if (s.phase !== "driving") return;
      const waited = performance.now() - since;
      if (s.onFoot && !seen.has("walk")) show("walk");
      else if (!s.onFoot && !seen.has("drive")) show("drive");
      else if (now === "drive" && (s.onFoot || s.hud.kmh > 14)) show(null);
      else if (now === "leave" && s.onFoot) show(null);
      else if (now && waited > LIMIT[now]) show(null);
      else if (!now && !s.onFoot && s.mode === "free" && !seen.has("leave") && !seen.has("walk") && waited > LEAVE_AFTER) show("leave");
    });
  }, []);

  if (!hint || talking) return null;
  return (
    <div key={hint} className="hud-text appear absolute bottom-6 left-1/2 flex -translate-x-1/2 gap-4 text-xs font-medium whitespace-nowrap text-white/75" data-testid="hint">
      {HINTS[hint].map(([keys, text]) => (
        <span key={text} className="flex items-center gap-1.5">
          <span className="flex gap-1">{keys.map((k) => <Key key={k}>{k}</Key>)}</span>
          {text}
        </span>
      ))}
    </div>
  );
}
