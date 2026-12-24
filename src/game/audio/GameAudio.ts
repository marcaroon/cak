import { SPECS, type VehicleKind } from "../vehicle/config";
import { CityAudio, type CityFrame } from "./CityAudio";
import { Recordings, type ShotName } from "./Recordings";

export interface AudioFrame {
  kind: VehicleKind;
  redline: number;
  /** 0 aspal kering, 1 basah: ban mendesis. */
  wet: number;
  rpm: number;
  throttle: number;
  speed: number;
  /** 0 sampai 1. */
  slip: number;
  impact: number;
}

/**
 * Watak mesin: letupan per putaran, serak, dan pengali kecerahan serta volume.
 * Motor satu silinder terdengar cempreng, bus diesel rendah dan kasar.
 */
const ENGINES: Record<VehicleKind, { fires: number; rough: number; bright: number; level: number }> = {
  hatchback: { fires: 2, rough: 1, bright: 1, level: 1 },
  mpv: { fires: 2, rough: 1.1, bright: 0.9, level: 1 },
  angkot: { fires: 2, rough: 1.7, bright: 1.05, level: 1.1 },
  pickup: { fires: 2, rough: 2.1, bright: 0.85, level: 1.15 },
  bus: { fires: 3, rough: 2.6, bright: 0.62, level: 1.3 },
  motor: { fires: 0.5, rough: 0.7, bright: 1.55, level: 0.72 },
  bebek: { fires: 0.5, rough: 1.1, bright: 1.3, level: 0.7 },
  citycar: { fires: 1.5, rough: 1.2, bright: 1.12, level: 0.92 },
  sedan: { fires: 2, rough: 0.8, bright: 0.86, level: 0.92 },
  suv: { fires: 2, rough: 1.5, bright: 0.78, level: 1.12 },
  boxtruck: { fires: 2, rough: 2.8, bright: 0.68, level: 1.25 },
};

/** Pengali supaya rekaman motor sekeras mesin buatan kode yang digantikannya. */
const BIKE_LEVEL = 3.6;

interface Layer {
  gain: GainNode;
  source: AudioBufferSourceNode | null;
}

/**
 * Suara buatan kode yang dilapisi rekaman sungguhan begitu rekamannya datang.
 * Konteks baru dibuat setelah interaksi pertama sesuai aturan browser.
 */
export class GameAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private engine!: { gain: GainNode; filter: BiquadFilterNode; low: OscillatorNode; mid: OscillatorNode; high: OscillatorNode; rough: GainNode };
  private tyre!: { gain: GainNode; filter: BiquadFilterNode };
  private city: CityAudio | null = null;
  private recordings: Recordings | null = null;
  /** Rekaman mesin: motor pelan, motor kencang, dan gemuruh kabin mobil. */
  private real!: { filter: BiquadFilterNode; single: Layer; scooter: Layer; cabin: Layer };
  private skid!: { gain: GainNode; filter: BiquadFilterNode };
  private wind!: GainNode;
  private noise!: AudioBuffer;
  private volume = 0.7;
  private muted = false;
  private lastImpact = 0;

  /** Panggil dari penangan interaksi pengguna. */
  unlock(): void {
    if (!this.ctx) this.build();
    if (this.ctx?.state === "suspended") void this.ctx.resume();
    this.fetchRecordings();
  }

  /** Pemain yang membisukan suara, atau menghemat data, tidak ikut mengunduh rekaman. */
  private fetchRecordings(): void {
    const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
    if (this.level > 0 && !connection?.saveData) void this.recordings?.load();
  }

  setVolume(volume: number, muted: boolean): void {
    this.volume = volume;
    this.muted = muted;
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(this.level, this.ctx.currentTime, 0.04);
    this.fetchRecordings();
  }

  private get level(): number {
    return this.muted ? 0 : this.volume * this.volume;
  }

  private build(): void {
    const Ctx = window.AudioContext;
    if (!Ctx) return;
    const ctx = new Ctx({ latencyHint: "interactive" });
    this.ctx = ctx;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.ratio.value = 6;
    this.master = ctx.createGain();
    this.master.gain.value = this.level;
    this.master.connect(limiter).connect(ctx.destination);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    const osc = (type: OscillatorType, level: number, to: AudioNode) => {
      const o = ctx.createOscillator();
      o.type = type;
      const g = ctx.createGain();
      g.gain.value = level;
      o.connect(g).connect(to);
      o.start();
      return o;
    };
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = 0.9;
    filter.connect(gain).connect(this.master);
    const shaper = ctx.createWaveShaper();
    shaper.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh(((i - 128) / 128) * 2.4));
    shaper.connect(filter);
    const rough = ctx.createGain();
    rough.gain.value = 0;
    this.loop("bandpass", 260, 0.8, 1).connect(rough).connect(filter);
    this.engine = { gain, filter, rough, low: osc("sawtooth", 0.5, shaper), mid: osc("square", 0.22, shaper), high: osc("triangle", 0.3, shaper) };

    const tyreGain = ctx.createGain();
    tyreGain.gain.value = 0;
    const tyreFilter = this.loop("lowpass", 420, 0.4, 0.8);
    tyreFilter.connect(tyreGain).connect(this.master);
    this.tyre = { gain: tyreGain, filter: tyreFilter };
    this.wind = ctx.createGain();
    this.wind.gain.value = 0;
    this.loop("bandpass", 900, 0.35, 1.1).connect(this.wind).connect(this.master);
    const skidGain = ctx.createGain();
    skidGain.gain.value = 0;
    const skidFilter = this.loop("bandpass", 1150, 5.5, 1);
    skidFilter.connect(skidGain).connect(this.master);
    this.skid = { gain: skidGain, filter: skidFilter };
    const recordings = (this.recordings = new Recordings(ctx));
    const bright = ctx.createBiquadFilter();
    bright.type = "lowpass";
    bright.connect(this.master);
    const layer = (name: "single" | "scooter" | "cabin", to: AudioNode): Layer => {
      const l: Layer = { gain: ctx.createGain(), source: null };
      l.gain.gain.value = 0;
      l.gain.connect(to);
      recordings.loop(name, l.gain, (source) => (l.source = source));
      return l;
    };
    this.real = { filter: bright, single: layer("single", bright), scooter: layer("scooter", bright), cabin: layer("cabin", this.master) };
    this.city = new CityAudio(ctx, this.master, this.noise, recordings);
  }

  private loop(type: BiquadFilterType, frequency: number, q: number, rate: number): BiquadFilterNode {
    const ctx = this.ctx!;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    source.playbackRate.value = rate;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    source.connect(filter);
    source.start(0, Math.random());
    return filter;
  }

  update(f: AudioFrame): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return;
    const t = ctx.currentTime;
    const set = (p: AudioParam, v: number, tau = 0.03) => p.setTargetAtTime(v, t, tau);
    const e = ENGINES[f.kind];
    const fire = (f.rpm / 60) * e.fires;
    set(this.engine.low.frequency, fire / 2);
    set(this.engine.mid.frequency, fire);
    set(this.engine.high.frequency, fire * 2.01);
    const rev = f.rpm / f.redline;
    set(this.engine.filter.frequency, (220 + rev * 1500 + f.throttle * 1300) * e.bright, 0.05);
    const strength = 0.1 + rev * 0.1 + f.throttle * 0.13;
    set(this.engine.gain.gain, strength * e.level * this.recorded(f, fire, rev, strength, set), 0.05);
    set(this.engine.rough.gain, (0.12 + f.throttle * 0.4 * rev) * e.rough, 0.05);
    const v = Math.abs(f.speed);
    set(this.tyre.gain.gain, Math.min(0.28, v * 0.009) * (1 + f.wet * 0.5), 0.08);
    set(this.tyre.filter.frequency, 420 + f.wet * 2600, 0.3);
    set(this.wind.gain, Math.min(0.16, (v / 45) ** 2 * 0.2), 0.1);
    set(this.skid.gain.gain, v > 1.5 ? f.slip * 0.34 : 0, 0.05);
    set(this.skid.filter.frequency, 950 + v * 16 + Math.random() * 90, 0.06);
    if (f.impact > 0.6 && t - this.lastImpact > 0.12) {
      this.lastImpact = t;
      this.thud(Math.min(1, f.impact / 7));
    }
  }

  /** Atur lapisan rekaman; hasilnya bagian yang tersisa untuk mesin buatan kode. */
  private recorded(f: AudioFrame, fire: number, rev: number, strength: number, set: (p: AudioParam, v: number, tau?: number) => void): number {
    const { filter, single, scooter, cabin } = this.real;
    const { bike: ridden } = SPECS[f.kind];
    const bike = ridden && single.source !== null && scooter.source !== null;
    // Rekaman putaran rendah digeser ke rekaman putaran tinggi sebelum nadanya terdengar dipaksa.
    const high = Math.min(1, Math.max(0, (fire - 26) / 22));
    set(single.gain.gain, bike ? strength * BIKE_LEVEL * Math.cos((high * Math.PI) / 2) : 0, 0.05);
    set(scooter.gain.gain, bike ? strength * BIKE_LEVEL * Math.sin((high * Math.PI) / 2) : 0, 0.05);
    set(filter.frequency, 1500 + rev * 3800 + f.throttle * 3600, 0.05);
    if (bike) {
      set(single.source!.playbackRate, Math.max(0.4, fire / this.recordings!.fires("single")));
      set(scooter.source!.playbackRate, Math.max(0.4, fire / this.recordings!.fires("scooter")));
    }
    const inside = !ridden && cabin.source !== null;
    set(cabin.gain.gain, inside ? (0.16 + rev * 0.3 + f.throttle * 0.28) * ENGINES[f.kind].level : 0, 0.08);
    if (inside) set(cabin.source!.playbackRate, 0.85 + rev * 0.75, 0.08);
    return bike ? 0.22 : inside ? 0.8 : 1;
  }

  /** Suara sekitar pemain, baik di kendaraan maupun berjalan kaki. */
  surround(dt: number, f: CityFrame): void {
    if (this.city && this.ctx?.state === "running") this.city.update(dt, f);
    else {
      // Jangan menumpuk selagi audio belum diizinkan browser.
      f.honks.length = 0;
      f.thunder.length = 0;
    }
  }

  horn(kind: VehicleKind): void {
    if (this.ctx?.state === "running") this.city?.horn(kind);
  }

  /** Jeda: mobil dan kota sama-sama diam. */
  hush(): void {
    this.quiet();
    this.city?.quiet();
  }

  /** Redam suara mobil tanpa menghentikan konteks. */
  quiet(): void {
    if (!this.ctx) return;
    for (const g of [this.engine.gain, this.engine.rough, this.tyre.gain, this.wind, this.skid.gain, this.real.single.gain, this.real.scooter.gain, this.real.cabin.gain]) g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
  }

  private thud(strength: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const burst = ctx.createBufferSource();
    burst.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1800 * strength + 300, t);
    filter.frequency.exponentialRampToValueAtTime(120, t + 0.25);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.75 * strength, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    burst.connect(filter).connect(g).connect(this.master);
    burst.start(t, Math.random());
    burst.stop(t + 0.4);
    const body = ctx.createOscillator();
    body.frequency.setValueAtTime(95, t);
    body.frequency.exponentialRampToValueAtTime(38, t + 0.2);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.7 * strength, t);
    bg.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    body.connect(bg).connect(this.master);
    body.start(t);
    body.stop(t + 0.3);
  }

  /** Benda jalan terpental: benturan pertama, lalu beberapa pantulan yang makin pelan. */
  clatter(kind: "plastic" | "metal" | "clay" | "wood", level: number): void {
    if (level < 0.03) return;
    const [hz, tail] = { plastic: [2100, 0.07], metal: [3400, 0.13], clay: [4200, 0.1], wood: [900, 0.09] }[kind];
    this.puff(level * 0.7, hz, tail * 1.4);
    let at = 0.1 + Math.random() * 0.08;
    for (let i = 0; i < 4; i++) {
      this.puff(level * 0.42 * 0.62 ** i, hz * (0.75 + Math.random() * 0.5), tail, at);
      at += 0.09 + Math.random() * 0.14;
    }
    if (kind === "metal") this.ring(level * 0.16);
  }

  /** Dengung lembaran logam yang dipukul. */
  private ring(level: number): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return;
    const t = ctx.currentTime;
    for (const hz of [612, 1090, 1735]) {
      const tone = ctx.createOscillator();
      tone.type = "triangle";
      tone.frequency.value = hz * (0.94 + Math.random() * 0.12);
      const g = ctx.createGain();
      g.gain.setValueAtTime(level, t);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.32);
      tone.connect(g).connect(this.master);
      tone.start(t);
      tone.stop(t + 0.34);
    }
  }

  /** Kap digebrak atau orang tersenggol: pendek dan kering. */
  bang(level: number): void {
    if (level > 0.02) this.puff(level, 1250, 0.09);
  }

  /** Badan menghantam bodi: berat, tanpa bunyi logam. */
  body(level: number): void {
    if (level < 0.02 || this.ctx?.state !== "running") return;
    this.thud(level * 0.5);
    this.puff(level * 0.6, 520, 0.16);
  }

  /** Telapak kaki di trotoar: bunyi pendek dan teredam. */
  footstep(running: boolean): void {
    if (!this.shot("step", running ? 0.2 : 0.11, 0.9 + Math.random() * 0.2)) this.puff(running ? 0.2 : 0.11, running ? 950 : 700, 0.07);
  }

  /** Pintu mobil: engsel ringan saat dibuka, debam saat ditutup. */
  door(closing: boolean): void {
    if (this.shot(closing ? "doorClose" : "doorOpen", closing ? 0.36 : 0.22)) return;
    if (closing) this.puff(0.55, 420, 0.16);
    else this.puff(0.22, 1500, 0.05);
  }

  private shot(name: ShotName, level: number, rate = 1): boolean {
    return this.ctx?.state === "running" && !!this.recordings?.shot(name, this.master, level, rate);
  }

  private puff(level: number, hz: number, seconds: number, delay = 0): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return;
    const t = ctx.currentTime + delay;
    const burst = ctx.createBufferSource();
    burst.buffer = this.noise;
    burst.playbackRate.value = 0.8 + Math.random() * 0.4;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(hz, t);
    filter.frequency.exponentialRampToValueAtTime(110, t + seconds);
    const g = ctx.createGain();
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + seconds * 1.4);
    burst.connect(filter).connect(g).connect(this.master);
    burst.start(t, Math.random());
    burst.stop(t + seconds * 1.5);
  }

  chime(kind: "count" | "go" | "checkpoint" | "finish" | "warn" | "order"): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return;
    const notes = { count: [440], go: [880], checkpoint: [660, 990], finish: [523, 659, 784, 1047], warn: [330, 262], order: [784, 1175, 784] }[kind];
    notes.forEach((hz, i) => {
      const t = ctx.currentTime + i * 0.09;
      const o = ctx.createOscillator();
      o.type = "triangle";
      o.frequency.value = hz;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.32, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t + (kind === "go" || kind === "finish" ? 0.5 : 0.22));
      o.connect(g).connect(this.master);
      o.start(t);
      o.stop(t + 0.55);
    });
  }

  dispose(): void {
    void this.ctx?.close();
    this.ctx = null;
  }
}
