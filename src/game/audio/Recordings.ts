import clips from "./clips.json";

type Clips = typeof clips;
export type LoopName = { [K in keyof Clips]: Clips[K] extends { length: number } ? K : never }[keyof Clips];
export type ShotName = keyof Clips["shots"]["marks"];

/** Berkas yang diambil bersamaan; koneksi ponsel tetap longgar untuk potongan kota. */
const PARALLEL = 2;

/**
 * Rekaman sungguhan dari `public/audio`, hasil `tools/audio/build.py`. Baru diambil
 * setelah suara dinyalakan, jadi tidak menambah unduhan awal. Selama belum datang,
 * atau bila gagal, suara buatan kode tetap terdengar.
 */
export class Recordings {
  private readonly buffers = new Map<keyof Clips, AudioBuffer>();
  private readonly waiting = new Map<keyof Clips, (() => void)[]>();
  private started = false;

  constructor(private readonly ctx: AudioContext) {}

  async load(): Promise<void> {
    if (this.started) return;
    this.started = true;
    // Mesin dan bunyi pendek didahulukan karena langsung terdengar.
    const queue: (keyof Clips)[] = ["shots", "cabin", "single", "scooter", "street", "rain", "birds", "thunder"];
    const worker = async () => {
      for (let key = queue.shift(); key; key = queue.shift()) await this.fetch(key);
    };
    await Promise.all(Array.from({ length: PARALLEL }, worker));
  }

  private async fetch(key: keyof Clips): Promise<void> {
    try {
      const response = await fetch(`/audio/${clips[key].file}`);
      if (!response.ok) return;
      const buffer = await this.ctx.decodeAudioData(await response.arrayBuffer());
      this.buffers.set(key, buffer);
      for (const ready of this.waiting.get(key) ?? []) ready();
      this.waiting.delete(key);
    } catch {
      // Jaringan putus, atau konteks sudah ditutup karena pemain keluar.
    }
  }

  has(key: keyof Clips): boolean {
    return this.buffers.has(key);
  }

  /** Putaran yang menyala begitu rekamannya datang. `begin` menerima sumbernya untuk diatur nadanya. */
  loop(name: LoopName, to: AudioNode, begin?: (source: AudioBufferSourceNode) => void): void {
    const start = () => {
      const { start, length } = clips[name];
      const source = this.ctx.createBufferSource();
      source.buffer = this.buffers.get(name)!;
      source.loop = true;
      source.loopStart = start;
      source.loopEnd = start + length;
      source.connect(to);
      source.start(0, start + Math.random() * length);
      begin?.(source);
    };
    if (this.has(name)) start();
    else this.waiting.set(name, [...(this.waiting.get(name) ?? []), start]);
  }

  /** Letupan per detik pada kecepatan putar asli. */
  fires(name: "single" | "scooter"): number {
    return clips[name].fires;
  }

  /** Bunyi pendek; `false` bila rekamannya belum ada. */
  shot(name: ShotName, to: AudioNode, level: number, rate = 1): boolean {
    const buffer = this.buffers.get("shots");
    if (!buffer) return false;
    const marks = clips.shots.marks[name];
    const [at, length] = marks[Math.floor(Math.random() * marks.length)];
    this.play(buffer, to, level, rate, at, length, 0);
    return true;
  }

  /** Guntur; yang jauh dimulai sesudah sambarannya, tinggal gemuruh. */
  thunder(to: AudioNode, level: number, far: boolean): boolean {
    const buffer = this.buffers.get("thunder");
    if (!buffer) return false;
    this.play(buffer, to, level, 0.92 + Math.random() * 0.14, far ? clips.thunder.roll : 0, buffer.duration, far ? 0.6 : 0);
    return true;
  }

  private play(buffer: AudioBuffer, to: AudioNode, level: number, rate: number, at: number, length: number, rise: number): void {
    const t = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(rise ? 0 : level, t);
    if (rise) gain.gain.linearRampToValueAtTime(level, t + rise);
    source.connect(gain).connect(to);
    source.start(t, at, length);
  }
}
