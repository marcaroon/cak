"use client";

import { useEffect, useRef, useState } from "react";
import type { GameSession } from "@/game/core/GameSession";
import { CHARACTERS, STYLES, type Appearance } from "@/game/progress/appearance";
import type { Wardrobe } from "@/game/progress/wardrobe";
import { Icon } from "../ui/Icon";
import { Swatches } from "../ui/Swatches";

const FABRICS = STYLES.map(({ id, name, swatch }) => ({ id, name, color: swatch }));

/** Karakter dicoba langsung di kota; `Showroom` yang menggambarnya. */
export function CharacterMenu({ session, wardrobe, onBack }: { session: GameSession; wardrobe: Wardrobe; onBack: () => void }) {
  const [look, setLook] = useState<Appearance>(() => ({ character: wardrobe.active.character, style: wardrobe.active.style }));
  const [fitted, setFitted] = useState<Appearance | null>(null);
  const [failed, setFailed] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const [turned, setTurned] = useState(0);
  const drag = useRef<number | null>(null);
  const index = CHARACTERS.findIndex((item) => item.id === look.character);
  const { name } = CHARACTERS[index];
  const ready = fitted === look;

  useEffect(() => {
    let current = true;
    wardrobe.fit(look).then((done) => done && current && setFitted(look), () => current && setFailed(true));
    return () => {
      current = false;
    };
  }, [wardrobe, look]);
  useEffect(() => () => wardrobe.unfit(), [wardrobe]);

  function choose(next: Partial<Appearance>) {
    setFailed(false);
    setUnsaved(false);
    setLook({ ...look, ...next });
  }
  const step = (by: number) => choose({ character: CHARACTERS[(index + by + CHARACTERS.length) % CHARACTERS.length].id });

  function turn(by: number) {
    session.showroom?.turn(by);
    setTurned(turned + by);
  }

  function apply() {
    if (wardrobe.wear()) onBack();
    else {
      setUnsaved(true);
      setLook({ ...look });
    }
  }

  return (
    <>
      <div className="menu-body menu-tall w-[280px]">
        <h2 className="menu-title">Karakter</h2>
        <div>
          <div className="flex items-center justify-between">
            <button type="button" className="step -ml-3" aria-label="Karakter sebelumnya" autoFocus onClick={() => step(-1)}>‹</button>
            <p className="text-center leading-tight" aria-live="polite">
              <span className="block text-lg font-semibold">{name}</span>
              <span className="text-xs text-white/60 tabular-nums">{index + 1} / {CHARACTERS.length}</span>
            </p>
            <button type="button" className="step -mr-3" aria-label="Karakter berikutnya" onClick={() => step(1)}>›</button>
          </div>
          <div className="mt-3 border-t border-white/15 pt-3">
            <Swatches label="Pakaian" items={FABRICS} value={look.style} onPick={(style) => choose({ style })} />
          </div>
          {(failed || unsaved) && (
            <p role="alert" className="mt-2 text-[13px] text-[#ffd27a]">
              {failed ? "Karakter gagal dimuat." : "Dipakai untuk sesi ini. Gagal menyimpan di browser."}
              {failed && <button type="button" className="ml-2 underline" onClick={() => choose({})}>Coba lagi</button>}
            </p>
          )}
          <div className="rows mt-3">
            <button type="button" className="row" disabled={!ready || failed} onClick={apply}><Icon name="check" />Pakai</button>
            <button type="button" className="row" onClick={onBack}><Icon name="back" />Kembali</button>
          </div>
        </div>
      </div>
      <div
        className="stage"
        role="img"
        aria-label={`${name} dari ${Math.cos(turned) < 0 ? "belakang" : "depan"}`}
        onPointerDown={(e) => {
          drag.current = e.clientX;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (drag.current === null) return;
          turn((e.clientX - drag.current) * 0.012);
          drag.current = e.clientX;
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      />
      <button type="button" className="hud-text stage-action" onClick={() => turn(Math.PI)}>Putar</button>
    </>
  );
}
