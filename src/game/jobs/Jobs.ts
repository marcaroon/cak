import type { PlaceKind } from "../geo/mapTypes";
import type { Guidance, Navigator, NetPoint } from "../geo/Navigator";
import type { Path } from "../traffic/Path";
import type { VehicleKind } from "../vehicle/config";

export type JobKind = "food" | "ride";
export type JobPhase = "pickup" | "boarding" | "deliver";

export interface Stop extends NetPoint {
  name: string;
  kind: PlaceKind;
  /** Titik berhenti di tepi jalan, dan tempat orang menunggu di trotoar. */
  kerb: { x: number; z: number };
  walk: { x: number; z: number };
}

export interface Job {
  kind: JobKind;
  from: Stop;
  to: Stop;
  /** Muatan yang tertulis di layar, misalnya "makan siang". */
  cargo: string;
  metres: number;
  pay: number;
  /** Batas waktu sejak dijemput, detik. */
  limit: number;
}

export interface JobResult {
  pay: number;
  tip: number;
  stars: number;
  late: boolean;
}

export type JobEvent =
  | { type: "offer"; job: Job }
  | { type: "arrived"; job: Job }
  | { type: "loaded"; job: Job }
  | { type: "shaken"; job: Job }
  | { type: "done"; job: Job; result: JobResult }
  | { type: "lost"; job: Job }
  | { type: "empty" };

export interface Courier {
  x: number;
  z: number;
  dx: number;
  dz: number;
  /** Kecepatan datar kendaraan, m/detik. */
  vx: number;
  vz: number;
  impact: number;
  /** null bila berjalan kaki. */
  vehicle: VehicleKind | null;
  hour: number;
}

export interface JobPlace {
  kind: PlaceKind;
  name: string;
  x: number;
  z: number;
}

export const STOP_RADIUS = 6.5;
const FOOT_RADIUS = 3.2;
const STILL = 0.7;
const DWELL = 0.6;
const BOARD_LIMIT = 6;
const PAUSE = 5;
const REROUTE = 1.2;
const OFF_ROUTE = 16;
/** Percepatan yang mulai terasa, dan seberapa cepat muatan rusak karenanya. */
const FEEL = { food: { from: 4.6, rate: 0.02, hit: 0.06 }, ride: { from: 4, rate: 0.017, hit: 0.07 } } as const;
/** Kendaraan yang menerima tiap jenis pesanan. */
const ACCEPTS: Record<VehicleKind, JobKind[]> = { motor: ["food", "ride"], hatchback: ["ride", "food"], mpv: ["ride", "food"], angkot: ["ride"], bus: ["ride"], pickup: ["food"], bebek: ["food", "ride"], citycar: ["ride", "food"], sedan: ["ride", "food"], suv: ["ride", "food"], boxtruck: ["food"] };
const FARE: Record<VehicleKind, number> = { motor: 1, hatchback: 1.5, mpv: 1.6, angkot: 1.7, bus: 3.2, pickup: 1.3, bebek: 1, citycar: 1.4, sedan: 1.7, suv: 1.7, boxtruck: 1.6 };
const SOURCES: Record<JobKind, PlaceKind[]> = { food: ["food", "market"], ride: ["hotel", "market", "public", "school", "office", "worship", "food"] };

/** Hidangan mengikuti jam di Surabaya. */
export function mealAt(hour: number): string {
  if (hour >= 4 && hour < 10) return "sarapan";
  if (hour >= 10 && hour < 15) return "makan siang";
  if (hour >= 15 && hour < 18) return "jajanan sore";
  return hour >= 18 && hour < 22 ? "makan malam" : "camilan malam";
}

const round500 = (v: number) => Math.round(v / 500) * 500;

/**
 * Narik: pesanan makanan dan penumpang bergantian selama diaktifkan. Kelas ini
 * hanya aturan main; suara, tulisan, dan gambar mendengarkan `emit`.
 */
export class Jobs {
  on = false;
  job: Job | null = null;
  phase: JobPhase = "pickup";
  /** Keutuhan makanan atau kenyamanan penumpang, 1 sempurna. */
  care = 1;
  /** Sisa waktu antar; negatif berarti telat. */
  left = 0;
  guide: Path | null = null;
  /** Posisi pada `guide` dan sisa jarak ke tujuan. */
  along = 0;
  remaining = 0;
  /** Diisi penampil saat penumpang sudah sampai di kendaraan. */
  aboard = false;

  readonly stops: Stop[];
  private wait = 0;
  private dwell = 0;
  private boarding = 0;
  private reroute = 0;
  private lastKind: JobKind = "ride";
  private lastTo: Stop | null = null;
  private readonly pull = { x: 0, z: 0, vx: 0, vz: 0, primed: false };
  private jolt = 0;
  private fines = 0;

  constructor(private readonly navigator: Navigator, places: JobPlace[], usable: (s: Stop) => boolean, private readonly emit: (e: JobEvent) => void, private readonly random: () => number = Math.random) {
    this.stops = places.map((p) => this.stop(p)).filter((s): s is Stop => !!s && usable(s));
  }

  private stop(p: JobPlace): Stop | null {
    const at = this.navigator.locate(p.x, p.z);
    if (!at) return null;
    const gap = Math.hypot(p.x - at.x, p.z - at.z);
    if (gap < 0.5) return null;
    const [ux, uz] = [(p.x - at.x) / gap, (p.z - at.z) / gap];
    const half = at.edge.width / 2;
    const to = (d: number) => ({ x: at.x + ux * d, z: at.z + uz * d });
    return { ...at, name: p.name, kind: p.kind, kerb: to(Math.max(0, half - 1.5)), walk: to(half + 1.2) };
  }

  /** Titik yang sedang dituju. */
  get target(): Stop | null {
    return this.job && (this.phase === "deliver" ? this.job.to : this.job.from);
  }

  start(): void {
    this.on = true;
    this.wait = 0;
  }

  stopWork(): void {
    this.on = false;
    this.clear();
  }

  private clear(): void {
    this.job = this.guide = null;
    this.phase = "pickup";
    this.care = 1;
    this.aboard = false;
    this.dwell = this.boarding = this.along = this.remaining = this.fines = 0;
  }

  /** Kendaraan dipindahkan seketika; percepatan semunya tidak dihitung. */
  jump(): void {
    this.pull.primed = false;
    this.reroute = 0;
  }

  /** Melanggar lampu merah menurunkan bintang. */
  fine(): void {
    if (this.job && this.phase === "deliver") this.fines++;
  }

  step(dt: number, me: Courier): void {
    this.feel(dt, me);
    if (!this.on) return;
    if (!this.job) {
      if ((this.wait -= dt) > 0) return;
      this.wait = PAUSE;
      if (!me.vehicle) return;
      this.job = this.offer(me);
      if (!this.job) {
        this.emit({ type: "empty" });
        return;
      }
      this.plan(me);
      this.emit({ type: "offer", job: this.job });
      return;
    }
    if (this.phase === "deliver") this.left -= dt;
    this.follow(dt, me);
    this.watchStop(dt, me);
  }

  private offer(me: Courier): Job | null {
    const accepts = ACCEPTS[me.vehicle!];
    const kind = accepts.find((k) => k !== this.lastKind) ?? accepts[0];
    const here = this.navigator.locate(me.x, me.z, 400, me);
    if (!here) return null;
    const asleep = me.hour >= 20 || me.hour < 5.5;
    const awake = (s: Stop) => !asleep || (s.kind !== "school" && s.kind !== "office");
    const away = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
    const sources = this.stops
      .filter((s) => SOURCES[kind].includes(s.kind) && awake(s) && s !== this.lastTo && away(s, me) > 60)
      .map((s) => ({ s, score: away(s, me) * (0.6 + this.random() * 0.9) }))
      .sort((a, b) => a.score - b.score);
    for (const { s: from } of sources.slice(0, 6)) {
      const lead = this.navigator.route(here, from, me);
      if (!lead || lead.path.length > 1900) continue;
      const goals = this.stops.filter((s) => s.name !== from.name && awake(s) && away(s, from) > 280 && away(s, from) < 1300);
      for (let tries = 0; tries < 5 && goals.length; tries++) {
        const to = goals.splice(Math.floor(this.random() * goals.length), 1)[0];
        const way = this.navigator.route(from, to);
        if (!way || way.path.length < 350 || way.path.length > 3000) continue;
        return this.write(kind, from, to, way, me);
      }
    }
    return null;
  }

  private write(kind: JobKind, from: Stop, to: Stop, way: Guidance, me: Courier): Job {
    const metres = way.path.length;
    const cargo = kind === "food" ? mealAt(me.hour) : me.vehicle === "bus" ? "rombongan" : "penumpang";
    return { kind, from, to, cargo, metres, pay: round500((7000 + metres * 6) * FARE[me.vehicle!]), limit: Math.round(45 + metres / 6.2) };
  }

  private plan(me: Courier): void {
    const here = this.navigator.locate(me.x, me.z, 400, me);
    const target = this.target;
    const route = here && target && this.navigator.route(here, target, me);
    this.reroute = REROUTE;
    if (!route) return;
    this.guide = route.path;
    this.along = 0;
    this.remaining = route.path.length;
  }

  private follow(dt: number, me: Courier): void {
    this.reroute -= dt;
    if (!this.guide) {
      if (this.reroute <= 0) this.plan(me);
      return;
    }
    const near = this.guide.project(me.x, me.z);
    this.along = near.s;
    this.remaining = this.guide.length - near.s;
    if (near.distance > OFF_ROUTE && this.reroute <= 0) this.plan(me);
  }

  private watchStop(dt: number, me: Courier): void {
    const { job, target } = this;
    if (!job || !target) return;
    const away = Math.min(Math.hypot(me.x - target.kerb.x, me.z - target.kerb.z), me.vehicle ? Infinity : Math.hypot(me.x - target.walk.x, me.z - target.walk.z));
    const still = Math.hypot(me.vx, me.vz) < STILL;
    // Makanan boleh diantar sampai pintu dengan jalan kaki; penumpang harus naik kendaraan.
    const here = me.vehicle ? away < STOP_RADIUS && still : job.kind === "food" && away < FOOT_RADIUS;
    if (this.phase === "boarding") {
      this.boarding += dt;
      if (!me.vehicle || away > STOP_RADIUS + 3) {
        this.phase = "pickup";
        this.dwell = 0;
      } else if (this.aboard || this.boarding > BOARD_LIMIT) this.load(me);
      return;
    }
    this.dwell = here ? this.dwell + dt : 0;
    if (this.dwell < DWELL) return;
    this.dwell = 0;
    if (this.phase === "deliver") {
      this.finish();
      return;
    }
    this.emit({ type: "arrived", job });
    if (job.kind === "food") this.load(me);
    else {
      this.phase = "boarding";
      this.boarding = 0;
      this.aboard = false;
    }
  }

  private load(me: Courier): void {
    this.phase = "deliver";
    this.care = 1;
    this.fines = 0;
    this.left = this.job!.limit;
    this.guide = null;
    this.plan(me);
    this.emit({ type: "loaded", job: this.job! });
  }

  private finish(): void {
    const job = this.job!;
    const late = this.left < 0;
    const stars = Math.max(1, Math.min(5, Math.round((5 - (1 - this.care) * 3 - (late ? 0.8 : 0) - this.fines * 0.5) * 10) / 10));
    const tip = late || stars < 4 ? 0 : round500(job.pay * 0.35 * this.care);
    this.lastKind = job.kind;
    this.lastTo = job.to;
    this.clear();
    this.wait = PAUSE;
    this.emit({ type: "done", job, result: { pay: job.pay, tip, stars, late } });
  }

  /** Rem mendadak, tikungan kencang, dan benturan mengurangi `care`. */
  private feel(dt: number, me: Courier): void {
    const { pull } = this;
    const [ax, az] = [(me.vx - pull.vx) / dt, (me.vz - pull.vz) / dt];
    pull.vx = me.vx;
    pull.vz = me.vz;
    if (!pull.primed || !me.vehicle) {
      pull.primed = !!me.vehicle;
      pull.x = pull.z = 0;
      return;
    }
    const k = 1 - Math.exp(-dt / 0.14);
    // Lonjakan satu langkah saat menabrak dihitung lewat `impact`, bukan di sini.
    pull.x += (Math.max(-14, Math.min(14, ax)) - pull.x) * k;
    pull.z += (Math.max(-14, Math.min(14, az)) - pull.z) * k;
    this.jolt = Math.max(0, this.jolt - dt);
    if (!this.job || this.phase !== "deliver") return;
    const { from, rate, hit } = FEEL[this.job.kind];
    const over = Math.max(0, Math.hypot(pull.x, pull.z) - from);
    const loss = over * rate * dt * 3 + (me.impact > 1.2 ? Math.min(0.4, me.impact * hit) : 0);
    if (!loss) return;
    this.care = Math.max(0, this.care - loss);
    if (this.care === 0) {
      const { job } = this;
      this.lastKind = job.kind;
      this.clear();
      this.wait = PAUSE;
      this.emit({ type: "lost", job });
      return;
    }
    if ((over > 2.2 || me.impact > 1.2) && this.jolt === 0) {
      this.jolt = 9;
      this.emit({ type: "shaken", job: this.job });
    }
  }
}
