import type { TouchEvent } from "react";

/**
 * Tombol di layar permainan. Browser tidak mengirim `click` untuk jari kedua
 * selama jari pertama menahan gas, jadi sentuhan ditangani saat jari diangkat.
 */
export function tapping(act: () => void) {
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
