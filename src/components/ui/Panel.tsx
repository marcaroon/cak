"use client";

import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";

/** Panah atas dan bawah berpindah antarbaris, seperti menu di konsol. */
function step(e: KeyboardEvent<HTMLElement>): void {
  const by = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
  // Pilihan radio dan penggeser sudah memakai panah untuk nilainya sendiri.
  if (!by || (e.target as HTMLElement).matches("input")) return;
  const rows = [...e.currentTarget.querySelectorAll<HTMLElement>(".row:not(:disabled)")];
  if (!rows.length) return;
  e.preventDefault();
  const at = rows.indexOf(document.activeElement as HTMLElement);
  rows[at < 0 ? 0 : (at + by + rows.length) % rows.length].focus();
}

/**
 * Layar menu di atas permainan. Memakai dialog modal bawaan browser, jadi fokus
 * terkurung dan Esc ditangani. Isinya diletakkan di sisi kiri tanpa kotak.
 */
export function Panel({ label, onClose, children, testId }: { label: string; onClose?: () => void; children: ReactNode; testId?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="menu"
      aria-label={label}
      data-dialog
      data-testid={testId}
      onKeyDown={step}
      onCancel={(e) => {
        e.preventDefault();
        onClose?.();
      }}
    >
      {children}
    </dialog>
  );
}
