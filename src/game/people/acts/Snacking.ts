import { smooth } from "./Act";
import type { Snack } from "./snacks";

/** Satu suap: menunggu, mengangkat, mengunyah, dan menurunkan tangan, detik. */
const BITE = 3.1;

/** Jajanan di tangan. Habis sendiri selama pemain diam, duduk, atau berjalan pelan. */
export class Snacking {
  left: number;
  /** Seberapa dekat tangan ke mulut, 0 sampai 1. */
  lift = 0;
  /** 0 baru diterima atau sudah habis, 1 dipegang. */
  weight = 0;
  over = false;
  private time = 0;

  constructor(readonly snack: Snack) {
    this.left = snack.bites;
  }

  step(dt: number, busy: boolean): void {
    const gone = this.left <= 0;
    this.weight = Math.min(1, Math.max(0, this.weight + (gone ? -dt : dt) / 0.45));
    if (gone && this.weight <= 0) this.over = true;
    if (busy && this.lift < 0.05) return;
    this.time += dt;
    this.lift = gone ? 0 : smooth(1, 1.6, this.time) * (1 - smooth(2.2, 2.9, this.time));
    if (this.time < BITE) return;
    this.time = 0;
    this.left--;
  }
}
