"use client";

import type { GameSession } from "@/game/core/GameSession";
import { balance, readWallet } from "@/game/progress/wallet";
import { formatRupiah } from "@/lib/format";
import { useGame } from "@/stores/gameStore";
import { Key } from "./Controls";
import { tapping } from "./tapping";

/** Isi ponsel: daftar kecil di tepi kanan, tanpa kotak. Permainan tetap berjalan. */
export function PhoneMenu({ session, touch }: { session: GameSession; touch: boolean }) {
  const working = useGame((s) => s.job !== null);
  const items = ["Kamera", "Swafoto", "Album", "Peta", working ? "Berhenti narik" : "Terima pesanan"];
  return (
    <div className={`hud-text appear absolute flex flex-col items-end ${touch ? "top-16 right-[max(16px,env(safe-area-inset-right))]" : "right-7 bottom-14 gap-1.5"}`} role="group" aria-label="Ponsel" data-testid="phone">
      <p className="text-[11px] text-white/70 tabular-nums">Saldo {formatRupiah(balance(readWallet()))}</p>
      {items.map((label, i) => (
        <button key={i} type="button" className={`pointer-events-auto flex items-center justify-end gap-1.5 text-sm font-medium text-white/90 hover:text-amber ${touch ? "min-h-11 min-w-28 [@media(max-height:420px)]:min-h-9" : ""}`} {...tapping(() => session.act((["reply1", "reply2", "reply3", "reply4", "reply5"] as const)[i]))}>
          {label}{!touch && <span aria-hidden><Key>{String(i + 1)}</Key></span>}
        </button>
      ))}
      {!touch && <p className="flex items-center gap-1.5 text-xs text-white/70">Tutup<Key>P</Key></p>}
    </div>
  );
}
