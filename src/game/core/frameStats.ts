/** Statistik waktu frame dalam jendela berjalan. */
export class FrameStats {
  private samples: number[] = [];

  constructor(private readonly capacity = 600) {}

  push(ms: number): void {
    this.samples.push(ms);
    if (this.samples.length > this.capacity) this.samples.shift();
  }

  reset(): void {
    this.samples = [];
  }

  get count(): number {
    return this.samples.length;
  }

  summary(): { medianMs: number; p95Ms: number; medianFps: number } | null {
    if (this.samples.length < 10) return null;
    const sorted = [...this.samples].sort((a, b) => a - b);
    const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
    return { medianMs: at(0.5), p95Ms: at(0.95), medianFps: 1000 / at(0.5) };
  }
}

/**
 * Menurunkan resolusi render saat GPU tidak sanggup, lalu menaikkannya kembali
 * perlahan. Ada jeda dan ambang berbeda supaya resolusi tidak naik turun.
 */
export class AdaptiveResolution {
  private wait = 2;
  private slow = 0;
  private fast = 0;
  scale = 1;

  constructor(private readonly min: number) {}

  /** Mengembalikan skala baru bila berubah. */
  update(delta: number): number | null {
    this.wait -= delta;
    const ms = delta * 1000;
    // Lonjakan tunggal (tab kembali aktif, chunk baru) tidak dihitung.
    if (this.wait > 0 || ms > 120) return null;
    this.slow = this.slow * 0.97 + (ms > 21 ? 0.03 : 0);
    this.fast = this.fast * 0.995 + (ms < 17.6 ? 0.005 : 0);
    if (this.slow > 0.55 && this.scale > this.min) return this.change(Math.max(this.min, this.scale - 0.1), 1.5);
    if (this.fast > 0.93 && this.scale < 1) return this.change(Math.min(1, this.scale + 0.05), 6);
    return null;
  }

  private change(scale: number, wait: number): number {
    this.scale = Math.round(scale * 100) / 100;
    this.wait = wait;
    this.slow = 0;
    this.fast = 0;
    return this.scale;
  }
}
