"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Dialog modal bawaan browser: fokus terkurung dan Esc ditangani. */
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
      className="panel"
      aria-label={label}
      data-dialog
      data-testid={testId}
      onCancel={(e) => {
        e.preventDefault();
        onClose?.();
      }}
    >
      {children}
    </dialog>
  );
}
