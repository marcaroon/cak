"use client";

import { useState } from "react";

export interface Swatch<T extends string> {
  id: T;
  name: string;
  /** Warna atau motif, sebagai nilai CSS `background`. */
  color: string;
  note?: string;
  disabled?: boolean;
}

/** Deret contoh warna. Namanya hanya ditulis untuk yang sedang ditunjuk atau dipilih. */
export function Swatches<T extends string>({ label, items, value, onPick }: { label: string; items: Swatch<T>[]; value: T; onPick: (id: T) => void }) {
  const [over, setOver] = useState<T | null>(null);
  const shown = items.find((item) => item.id === (over ?? value));
  return (
    <div role="group" aria-label={label} onPointerLeave={() => setOver(null)} onBlur={() => setOver(null)}>
      <p className="flex justify-between gap-4 text-[13px]">
        <span className="text-white/60">{label}</span>
        <span aria-hidden>{shown?.name}{shown?.note && <span className="pl-2 text-white/60">{shown.note}</span>}</span>
      </p>
      <div className="swatches">
        {items.map(({ id, name, color, note, disabled }) => (
          <span key={id} onPointerEnter={() => setOver(id)} onFocus={() => setOver(id)}>
            <button type="button" className="swatch" aria-pressed={value === id} disabled={disabled} onClick={() => onPick(id)}>
              <span style={{ background: color }} aria-hidden />
              <span className="sr-only">{name}{note && ` ${note}`}</span>
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}
