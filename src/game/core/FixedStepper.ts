/** Akumulator langkah tetap. Sisa waktu yang terlalu besar dibuang, bukan dikejar. */
export class FixedStepper {
  private accumulator = 0;

  constructor(private readonly dt: number, private readonly maxSteps = 5) {}

  reset(): void {
    this.accumulator = 0;
  }

  /** Jalankan langkah yang jatuh tempo; mengembalikan alpha interpolasi 0..1. */
  advance(elapsed: number, step: () => void): number {
    this.accumulator += Math.max(0, elapsed);
    let steps = 0;
    while (this.accumulator >= this.dt - 1e-9) {
      if (steps === this.maxSteps) {
        this.accumulator = 0;
        break;
      }
      step();
      steps++;
      this.accumulator -= this.dt;
    }
    this.accumulator = Math.max(0, this.accumulator);
    return this.accumulator / this.dt;
  }
}
