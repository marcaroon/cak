import { FLEET, type FleetKind } from "../traffic/fleet";
import type { Recordings } from "./Recordings";

export interface Heard {
  id: number;
  current: { x: number; z: number };
  speed: number;
  kind: FleetKind;
}

export interface CityFrame {
  x: number;
  z: number;
  /** Arah pandang kamera, radian. */
  view: number;
  /** Di dalam kabin mobil, suara luar terdengar teredam. */
  cabin: boolean;
  /** Ketinggian matahari, derajat. */
  altitude: number;
  hour: number;
  rain: number;
  traffic: readonly Heard[];
  /** Klakson dan guntur sejak frame lalu; dikosongkan setelah dibunyikan. */
  honks: { x: number; z: number; kind: FleetKind }[];
  thunder: number[];
  /** Gerobak terdekat yang sedang berjualan. */
  vendor: { x: number; z: number } | null;
}

interface Voice {
  id: number;
  tone: OscillatorNode;
  body: OscillatorNode;
  filter: BiquadFilterNode;
  gain: GainNode;
  pan: StereoPannerNode;
  /** Rekaman yang sedang dipakai, mengikuti jenis kendaraannya. */
  real: { gain: GainNode; clip: "scooter" | "cabin" | null; source: AudioBufferSourceNode | null };
}

const VOICES = 4;
const EARSHOT = 55;
/** Nada dasar mesin saat pelan dan kenaikannya per m/detik. Yang tidak bermesin tidak ada di sini. */
const ENGINE: Partial<Record<FleetKind, { base: number; rise: number; bright: number; level: number }>> = {
  motor: { base: 46, rise: 8.5, bright: 1250, level: 0.075 },
  hatchback: { base: 38, rise: 4.2, bright: 520, level: 0.05 },
  mpv: { base: 36, rise: 4, bright: 500, level: 0.055 },
  angkot: { base: 34, rise: 4.4, bright: 700, level: 0.075 },
  pickup: { base: 32, rise: 3.8, bright: 620, level: 0.075 },
  bus: { base: 24, rise: 2.4, bright: 480, level: 0.12 },
  bebek: { base: 40, rise: 9.5, bright: 1100, level: 0.08 },
  sport: { base: 52, rise: 10, bright: 1500, level: 0.085 },
  ojek: { base: 46, rise: 8.5, bright: 1250, level: 0.075 },
  electric: { base: 150, rise: 26, bright: 900, level: 0.012 },
  citycar: { base: 42, rise: 4.8, bright: 560, level: 0.045 },
  sedan: { base: 36, rise: 3.8, bright: 460, level: 0.045 },
  taxi: { base: 36, rise: 3.8, bright: 460, level: 0.045 },
  suv: { base: 33, rise: 3.6, bright: 480, level: 0.06 },
  minibus: { base: 30, rise: 3.4, bright: 560, level: 0.075 },
  ambulance: { base: 30, rise: 3.4, bright: 560, level: 0.07 },
  boxtruck: { base: 26, rise: 2.8, bright: 560, level: 0.1 },
  truck: { base: 25, rise: 2.6, bright: 540, level: 0.115 },
};

/**
 * Suara sekitar: dengung lalu lintas, mesin dan klakson warga, hujan, guntur,
 * burung, jangkrik, dan penjual makanan keliling. Jalan, hujan, guntur, burung,
 * dan mesin memakai rekaman bila sudah datang; sisanya disintesis.
 */
export class CityAudio {
  private readonly bus: GainNode;
  private readonly cabin: BiquadFilterNode;
  private readonly hum: { gain: GainNode; filter: BiquadFilterNode };
  private readonly rain: GainNode;
  private readonly real: Record<"street" | "rain" | "birds", GainNode>;
  private readonly roof: GainNode;
  private readonly crickets: GainNode;
  private readonly voices: Voice[];
  private nextBird = 1;
  private nextKnock = 2;
  private lastHonk = -9;
  private clock = 0;

  constructor(private readonly ctx: AudioContext, out: AudioNode, private readonly noise: AudioBuffer, private readonly recordings: Recordings) {
    this.bus = this.gain(0);
    this.cabin = this.filter("lowpass", 18_000, 0.3);
    this.bus.connect(this.cabin).connect(out);
    const humFilter = this.filter("lowpass", 240, 0.5);
    const humGain = this.gain(0);
    this.loop(0.7).connect(humFilter).connect(humGain).connect(this.bus);
    this.hum = { gain: humGain, filter: humFilter };
    this.rain = this.gain(0);
    this.loop(1).connect(this.filter("highpass", 1100, 0.3)).connect(this.filter("lowpass", 7200, 0.3)).connect(this.rain).connect(this.bus);
    this.real = { street: this.gain(0), rain: this.gain(0), birds: this.gain(0) };
    for (const name of ["street", "rain", "birds"] as const) {
      this.real[name].connect(this.bus);
      recordings.loop(name, this.real[name]);
    }
    this.roof = this.gain(0);
    // Tetes di atap langsung ke telinga, tidak lewat peredam kabin.
    this.loop(0.55).connect(this.filter("bandpass", 520, 0.7)).connect(this.roof).connect(out);
    this.crickets = this.gain(0);
    this.crickets.connect(this.bus);
    this.chirp(4350, 31, 2.7, -0.5);
    this.chirp(4780, 27, 2.1, 0.6);
    this.voices = Array.from({ length: VOICES }, () => this.voice());
  }

  private gain(value: number): GainNode {
    const g = this.ctx.createGain();
    g.gain.value = value;
    return g;
  }

  private filter(type: BiquadFilterType, hz: number, q: number): BiquadFilterNode {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    return f;
  }

  private loop(rate: number): AudioBufferSourceNode {
    const source = this.ctx.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    source.playbackRate.value = rate;
    source.start(0, Math.random());
    return source;
  }

  private osc(type: OscillatorType, hz: number): OscillatorNode {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = hz;
    o.start();
    return o;
  }

  /** Satu jangkrik: nada tinggi yang dipotong getaran cepat dan jeda berirama. */
  private chirp(hz: number, trill: number, pulse: number, side: number): void {
    const trillGate = this.gain(0.5);
    const pulseGate = this.gain(0.5);
    const depth = (o: OscillatorNode, to: AudioParam) => {
      const g = this.gain(0.5);
      o.connect(g).connect(to);
    };
    depth(this.osc("sine", trill), trillGate.gain);
    depth(this.osc("square", pulse), pulseGate.gain);
    const pan = this.ctx.createStereoPanner();
    pan.pan.value = side;
    this.osc("sine", hz).connect(trillGate).connect(pulseGate).connect(pan).connect(this.crickets);
  }

  private voice(): Voice {
    const tone = this.osc("sawtooth", 50);
    const body = this.osc("square", 25);
    const filter = this.filter("lowpass", 500, 0.8);
    const gain = this.gain(0);
    const pan = this.ctx.createStereoPanner();
    tone.connect(filter);
    const half = this.gain(0.5);
    body.connect(half).connect(filter);
    filter.connect(gain).connect(pan).connect(this.bus);
    const real = this.gain(0);
    real.connect(pan);
    return { id: -1, tone, body, filter, gain, pan, real: { gain: real, clip: null, source: null } };
  }

  update(dt: number, f: CityFrame): void {
    const t = this.ctx.currentTime;
    this.clock += dt;
    const set = (p: AudioParam, v: number, tau = 0.25) => p.setTargetAtTime(v, t, tau);
    set(this.bus.gain, 1, 0.15);
    set(this.cabin.frequency, f.cabin ? 1500 : 18_000, 0.18);

    let busy = 0;
    for (const v of f.traffic) busy += Math.max(0, 1 - Math.hypot(v.current.x - f.x, v.current.z - f.z) / 170) * (0.35 + Math.min(1, v.speed / 9));
    const awake = f.hour >= 5 && f.hour < 22 ? 1 : 0.55;
    const has = (name: "street" | "rain" | "birds") => this.recordings.has(name);
    set(this.hum.gain.gain, (0.05 + Math.min(0.11, busy * 0.014)) * awake * (has("street") ? 0.6 : 1), 0.8);
    set(this.real.street.gain, (0.05 + Math.min(0.15, busy * 0.019)) * awake, 0.8);
    set(this.hum.filter.frequency, 190 + Math.min(260, busy * 28), 0.8);
    set(this.rain.gain, f.rain > 0.02 ? (0.018 + f.rain * 0.085) * (has("rain") ? 0.25 : 1) : 0, 0.8);
    set(this.real.rain.gain, f.rain > 0.02 ? 0.06 + f.rain * 0.3 : 0, 0.8);
    set(this.roof.gain, f.cabin && f.rain > 0.02 ? 0.03 + f.rain * 0.12 : 0, 0.5);
    const dry = f.rain < 0.05;
    set(this.crickets.gain, dry && f.altitude < -5 ? 0.0065 : 0, 1.5);

    this.engines(f, set);
    for (const h of f.honks.splice(0)) this.honk(f, h);
    for (const d of f.thunder.splice(0)) this.rumble(d);
    // Burung paling ramai saat fajar, dan tenggelam di jalan yang padat.
    const dawn = f.hour > 5 && f.hour < 8;
    set(this.real.birds.gain, dry && f.altitude > -3 ? (dawn ? 0.16 : 0.09) / (1 + busy * 0.22) : 0, 1.5);
    this.nextBird -= dt;
    if (this.nextBird <= 0) {
      this.nextBird = (dawn ? 0.7 : 2.4) + Math.random() * (dawn ? 2.2 : 7) * (has("birds") ? 2 : 1);
      if (dry && f.altitude > -3) this.bird();
    }
    this.nextKnock -= dt;
    if (this.nextKnock <= 0) {
      this.nextKnock = 2.2 + Math.random() * 3.5;
      if (f.vendor) this.knock(f, f.vendor);
    }
  }

  /** Kendaraan terdekat menempati suara yang tersedia; yang sudah bersuara tidak berpindah. */
  private engines(f: CityFrame, set: (p: AudioParam, v: number, tau?: number) => void): void {
    const near = f.traffic
      .map((v) => ({ v, d: Math.hypot(v.current.x - f.x, v.current.z - f.z) }))
      .filter((n) => n.d < EARSHOT && ENGINE[n.v.kind])
      .sort((a, b) => a.d - b.d)
      .slice(0, VOICES);
    const free = this.voices.filter((voice) => !near.some((n) => n.v.id === voice.id));
    for (const voice of free) {
      voice.id = -1;
      set(voice.gain.gain, 0, 0.12);
      set(voice.real.gain.gain, 0, 0.12);
    }
    for (const { v, d } of near) {
      let voice = this.voices.find((o) => o.id === v.id);
      if (!voice) {
        voice = free.pop();
        if (!voice) continue;
        voice.id = v.id;
      }
      const e = ENGINE[v.kind]!;
      const { bike } = FLEET[v.kind];
      const hz = e.base + v.speed * e.rise;
      set(voice.tone.frequency, hz, 0.12);
      set(voice.body.frequency, hz / 2, 0.12);
      set(voice.filter.frequency, e.bright * (0.6 + Math.min(1.2, v.speed / 9)), 0.12);
      const fade = (1 - d / EARSHOT) ** 2 / (1 + d * 0.09);
      const level = e.level * fade * (0.4 + Math.min(1, v.speed / 8));
      const real = v.kind === "electric" ? null : this.dress(voice, bike ? "scooter" : "cabin");
      if (real) set(real.playbackRate, bike ? Math.min(1.7, Math.max(0.6, hz / this.recordings.fires("scooter"))) : 0.9 + Math.min(0.6, v.speed / 25), 0.12);
      // Motor sepenuhnya rekaman; mobil tetap memerlukan nada, karena rekamannya hanya gemuruh.
      set(voice.gain.gain, level * (real ? (bike ? 0.12 : 0.55) : 1), 0.1);
      set(voice.real.gain.gain, real ? level * (bike ? 5 : 4) : 0, 0.1);
      set(voice.pan.pan, this.side(f, v.current), 0.1);
    }
  }

  /** Pasang rekaman yang sesuai pada satu suara; `null` selama belum datang. */
  private dress({ real }: Voice, clip: "scooter" | "cabin"): AudioBufferSourceNode | null {
    if (real.clip !== clip) {
      real.source?.stop();
      real.source?.disconnect();
      real.clip = real.source = null;
      if (this.recordings.has(clip)) {
        real.clip = clip;
        this.recordings.loop(clip, real.gain, (source) => (real.source = source));
      }
    }
    return real.source;
  }

  /** Letak kiri-kanan suatu titik terhadap arah pandang. */
  private side(f: CityFrame, p: { x: number; z: number }): number {
    const [dx, dz] = [p.x - f.x, p.z - f.z];
    const d = Math.hypot(dx, dz);
    if (d < 0.5) return 0;
    return Math.max(-0.85, Math.min(0.85, ((-Math.cos(f.view) * dx + Math.sin(f.view) * dz) / d) * Math.min(1, d / 6)));
  }

  private note(type: OscillatorType, hz: number, at: number, length: number, level: number, to: AudioNode): void {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = hz;
    const g = this.gain(0);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(level, at + 0.012);
    g.gain.setValueAtTime(level, at + Math.max(0.02, length - 0.04));
    g.gain.linearRampToValueAtTime(0, at + length);
    o.connect(g).connect(to);
    o.start(at);
    o.stop(at + length + 0.02);
  }

  /** `level` 1 untuk klakson pemain sendiri. */
  horn(kind: FleetKind, level = 1, pan = 0): void {
    const at = this.ctx.currentTime + 0.01;
    const { bike, size } = FLEET[kind];
    const out = this.ctx.createStereoPanner();
    out.pan.value = pan;
    const tone = this.filter("lowpass", bike ? 3400 : 2300, 0.6);
    tone.connect(out).connect(this.bus);
    const k = 0.11 * level;
    if (!ENGINE[kind]) {
      // Bel sepeda dan becak: kring dua kali.
      for (const start of [0, 0.2]) for (let i = 0; i < 4; i++) this.note("sine", i % 2 ? 2350 : 2620, at + start + i * 0.035, 0.05, k * 0.8, tone);
      return;
    }
    if (kind === "bus") {
      // Telolet: klakson bus antarkota yang bernada.
      [523, 659, 784, 659, 523, 784].forEach((hz, i) => {
        this.note("sawtooth", hz, at + i * 0.15, 0.14, k * 0.7, tone);
        this.note("square", hz / 2, at + i * 0.15, 0.14, k * 0.35, tone);
      });
      return;
    }
    const chord = bike ? [820, 1010] : kind === "hatchback" || kind === "citycar" ? [415, 523] : size.l > 5 ? [262, 330] : [370, 466];
    const beeps = bike ? [0, 0.16] : Math.random() < 0.5 ? [0] : [0, 0.22];
    for (const start of beeps) for (const hz of chord) this.note("square", hz, at + start, bike ? 0.1 : 0.2, k * 0.6, tone);
  }

  private honk(f: CityFrame, h: { x: number; z: number; kind: FleetKind }): void {
    const d = Math.hypot(h.x - f.x, h.z - f.z);
    if (d > 130 || this.clock - this.lastHonk < 0.5) return;
    this.lastHonk = this.clock;
    this.horn(h.kind, 0.75 / (1 + d * 0.07), this.side(f, h));
  }

  private burst(hz: number, type: BiquadFilterType, q: number, at: number, length: number, level: number, to: AudioNode, end = hz): void {
    const source = this.ctx.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = this.filter(type, hz, q);
    filter.frequency.setValueAtTime(hz, at);
    filter.frequency.exponentialRampToValueAtTime(end, at + length);
    const g = this.gain(0);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(level, at + Math.min(0.12, length * 0.08));
    g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    source.connect(filter).connect(g).connect(to);
    source.start(at, Math.random());
    source.stop(at + length + 0.05);
  }

  /** Guntur: makin jauh makin rendah, pelan, dan panjang. */
  private rumble(distance: number): void {
    const at = this.ctx.currentTime;
    const near = Math.max(0, 1 - distance / 3200);
    const muffle = this.filter("lowpass", 260 + near ** 2 * 6500, 0.3);
    muffle.connect(this.bus);
    const far = near < 0.55;
    if (this.recordings.thunder(muffle, far ? near * 0.35 : 0.06 + near ** 1.5 * 0.8, far)) return;
    if (near > 0.72) this.burst(2600, "lowpass", 0.4, at, 0.5, 0.35 * near, this.bus, 300);
    this.burst(130 + near * 260, "lowpass", 0.6, at + 0.05, 3 + (1 - near) * 3.5, 0.25 + near * 0.6, this.bus, 48);
    this.burst(90 + near * 90, "lowpass", 0.6, at + 0.7 + Math.random() * 0.7, 2.6, 0.2 + near * 0.35, this.bus, 42);
  }

  private bird(): void {
    const at = this.ctx.currentTime + 0.02;
    const pan = this.ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.5 - 0.75;
    pan.connect(this.bus);
    const base = 2500 + Math.random() * 1900;
    const level = 0.008 + Math.random() * 0.014;
    const count = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < count; i++) {
      const start = at + i * (0.11 + Math.random() * 0.05);
      const o = this.ctx.createOscillator();
      o.frequency.setValueAtTime(base * (1 + Math.random() * 0.2), start);
      o.frequency.exponentialRampToValueAtTime(base * (0.8 + Math.random() * 0.55), start + 0.075);
      const g = this.gain(0);
      g.gain.setValueAtTime(0, start);
      g.gain.linearRampToValueAtTime(level, start + 0.015);
      g.gain.linearRampToValueAtTime(0, start + 0.08);
      o.connect(g).connect(pan);
      o.start(start);
      o.stop(start + 0.1);
    }
  }

  /** Ketukan wajan penjual nasi goreng: tek-tek-tek. */
  private knock(f: CityFrame, v: { x: number; z: number }): void {
    const d = Math.hypot(v.x - f.x, v.z - f.z);
    const pan = this.ctx.createStereoPanner();
    pan.pan.value = this.side(f, v);
    pan.connect(this.bus);
    const level = 0.16 / (1 + d * 0.14);
    const beats = Math.random() < 0.5 ? [0, 0.17, 0.34] : [0, 0.17, 0.42, 0.55];
    for (const b of beats) {
      const at = this.ctx.currentTime + 0.02 + b;
      this.burst(2350, "bandpass", 9, at, 0.07, level * 2, pan);
      this.note("triangle", 1720 + Math.random() * 60, at, 0.06, level * 0.35, pan);
    }
  }

  quiet(): void {
    this.bus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
    this.roof.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
  }
}
