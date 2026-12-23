export interface DriverInput {
  /** 0 sampai 1. */
  forward: number;
  /** 0 sampai 1. Mengerem saat maju, mundur setelah berhenti. */
  backward: number;
  /** -1 kanan sampai +1 kiri. */
  steer: number;
  handbrake: boolean;
}

export const NEUTRAL_INPUT: Readonly<DriverInput> = Object.freeze({ forward: 0, backward: 0, steer: 0, handbrake: false });
