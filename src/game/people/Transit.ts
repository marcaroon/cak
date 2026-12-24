import { SAMPLES } from "./gait";
import { sample, seek, type Step } from "./steps";

export interface Intent {
  /** Laju yang diminta, m/detik; 0 berarti ingin berhenti. */
  speed: number;
  /** Rem yang dipakai badan, m/detik². */
  brake: number;
}

const FADE = { in: 11, out: 7 };
/** Batas percepatan putar klip supaya kakinya tidak berkelebat, kali kecepatan aslinya. */
const HASTE = { start: 3.4, stop: 2.6, turn: 3.2, settle: 1.35 };
/** Klip berhenti yang menapaknya berlawanan dengan kaki saat ini dianggap sejauh ini lebih buruk, meter. */
const MISSTEP = 0.3;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/**
 * Memilih dan memutar gerak mulai, berhenti, dan berbalik. Waktunya mengikuti
 * jarak atau putaran yang benar-benar terjadi, jadi kaki klip tetap di tempatnya
 * walau pemain mempercepat atau mengerem lebih keras daripada aktornya.
 */
export class Transit {
  step: Step | null = null;
  /** Bagian klip yang sudah diputar, 0 sampai 1, dan bobotnya. */
  at = 0;
  weight = 0;
  private fading = false;
  private went = 0;
  private from = 0;
  private asked = 0;

  constructor(private readonly steps: Step[]) {}

  get active(): boolean {
    return this.step !== null;
  }

  private find(name: string): Step | null {
    return this.steps.find((s) => s.name === name) ?? null;
  }

  cancel(): void {
    this.fading = true;
  }

  reset(): void {
    this.step = null;
    this.weight = 0;
    this.asked = 0;
  }

  private begin(step: Step | null, at: number): void {
    if (!step) return;
    this.step = step;
    this.at = at;
    this.went = sample(step.go, at);
    this.fading = false;
  }

  /**
   * `support` kaki yang menopang (0 kiri), `feet` letak maju kedua bola kaki dan `planted` yang sedang menapak.
   * Mengembalikan true pada frame ketika klip mulai menyerahkan langkahnya ke siklus jalan.
   */
  update(dt: number, speed: number, turn: number, wish: Intent, support: 0 | 1, feet: readonly [number, number], planted: readonly [boolean, boolean]): boolean {
    const before = this.asked;
    this.asked = wish.speed;
    if (!this.steps.length || dt <= 0) return false;
    const { step } = this;
    const sharp = Math.abs(turn);
    if (!step || this.fading) {
      if (wish.speed > 0 && speed < 0.5 && sharp < 0.7 && (before <= 0 || (step?.kind === "turn" && this.fading))) {
        this.begin(this.find(`${wish.speed > 2.5 ? "run" : "walk"}Start${support === 0 ? "" : "R"}`), 0.12);
      } else if (wish.speed <= 0 && before > 0 && speed > 0.9) this.begin(this.landing(speed, wish.brake, feet, planted), 0);
      else if (speed < 0.4 && sharp > 1.05 && (!step || step.kind !== "turn")) {
        this.begin(this.find(`turn${turn > 0 ? "Left" : "Right"}${sharp > 2.1 ? "180" : "90"}`), 0.08);
        this.from = turn;
      }
      if (this.step && !this.fading && this.step.kind === "stop") this.at = this.reaching(this.step, speed, wish.brake);
    }
    const now = this.step;
    if (!now) return false;
    let done = false;
    const slack = (u: number, haste: number) => Math.min(this.at + (dt * haste) / now.seconds, Math.max(this.at + (dt * 0.5) / now.seconds, u));
    this.went += speed * dt;
    if (!this.fading) {
      if (now.kind === "start") {
        this.at = slack(seek(now.go, this.went, this.at), HASTE.start);
        if (wish.speed <= 0) this.fading = true;
        else if (this.at >= 0.985 || this.went >= now.go[SAMPLES]) this.fading = done = true;
      } else if (now.kind === "stop") {
        this.at = speed > 0.25 ? slack(this.reaching(now, speed, wish.brake), HASTE.stop) : this.at + (dt * HASTE.settle) / now.seconds;
        if (wish.speed > 0 || this.at >= 0.93) this.fading = true;
      } else {
        const total = now.turn[SAMPLES];
        const share = clamp01(1 - turn / (this.from || 1));
        this.at = sharp > 0.12 ? slack(seek(now.turn, total * share, this.at, Math.sign(total)), HASTE.turn) : this.at + (dt * 1.7) / now.seconds;
        // Begitu badannya menghadap tujuan dan mulai melaju, langkah berikutnya mengambil alih.
        if (this.at >= 0.8 || speed > 0.5 || (sharp > 1.2 && Math.sign(turn) !== Math.sign(this.from))) this.fading = true;
      }
      this.at = Math.min(1, this.at);
    }
    this.weight = clamp01(this.weight + (this.fading ? -FADE.out : FADE.in) * dt);
    if (this.fading && this.weight <= 0) this.step = null;
    return done;
  }

  /** Bagian klip berhenti yang sisa jaraknya sama dengan jarak rem. */
  private reaching(step: Step, speed: number, brake: number): number {
    const left = (speed * speed) / (2 * brake);
    return seek(step.go, step.go[SAMPLES] - left, 0);
  }

  /** Klip berhenti yang kedua kakinya paling dekat dengan langkah saat ini. */
  private landing(speed: number, brake: number, feet: readonly [number, number], planted: readonly [boolean, boolean]): Step | null {
    const stem = speed > 2.6 ? "runStop" : "walkStop";
    let best: Step | null = null;
    let least = Infinity;
    for (const name of [stem, `${stem}R`]) {
      const step = this.find(name);
      if (!step) continue;
      const i = Math.round(this.reaching(step, speed, brake) * SAMPLES);
      let gap = Math.abs(step.feet[i * 2] - feet[0]) + Math.abs(step.feet[i * 2 + 1] - feet[1]);
      for (const k of [0, 1]) if (step.touch[k][i] !== planted[k]) gap += MISSTEP;
      if (gap < least) [best, least] = [step, gap];
    }
    return best;
  }
}
