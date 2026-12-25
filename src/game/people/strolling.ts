import { FIDGETS, LISTENS, TALKS } from "./acts";
import type { CrowdFocus, Mind } from "./citizen";
import type { Placed } from "./SidewalkNet";
import type { Street } from "./street";

/** Bangunan terkenal dipotret dari jarak ini. */
const SIGHT = { min: 14, max: 110 };
/** Geseran yang dicoba untuk melewati benda, dari yang terkecil, dan jarak minimal ke tepi aspal. */
const DETOURS = [0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1.1, 1.3, 1.5];
const KERB = 0.3;
/** Bila trotoarnya tertutup, orang turun selangkah ke tepi aspal. */
const GUTTER = -0.5;
/** Menunggu pemain menyingkir selama ini, lalu menyelinap di sampingnya atau berbalik. */
const PATIENCE = 2;
/** Jarak ke samping yang cukup untuk melewati orang yang berdiri. */
const BESIDE = 0.6;

/** Berjalan di trotoar: mengikuti jalur, memberi jalan, berhenti sejenak, dan menyapa kenalan. */
export class Strolling {
  /** Bangunan yang pantas dipotret. */
  sights: readonly { x: number; z: number }[] = [];
  private readonly p: Placed = { x: 0, z: 0, dx: 0, dz: 0 };
  private readonly near: Placed = { x: 0, z: 0, dx: 0, dz: 0 };
  private readonly far: Placed = { x: 0, z: 0, dx: 0, dz: 0 };

  constructor(private readonly street: Street) {}

  /** Titik sedikit di depan pada jalur trotoar. */
  follow(c: Mind, dt: number): Placed {
    const total = this.street.net.length(c.spot.edge);
    const here = this.street.net.at(c.spot, c.spot.s, c.lateral + c.shift, this.p);
    const lag = Math.hypot(here.x - c.x, here.z - c.z);
    if (lag < 1.6) c.spot.s += Math.max(0.25, c.speed) * dt;
    if (lag < 0.7) c.astray = false;
    if (c.spot.s >= total - c.corner.cut) {
      c.spot = { ...c.corner.next };
      const [near, far] = this.street.net.lateral(c.spot.edge);
      c.lateral = Math.min(far, Math.max(near, c.lateral));
      c.corner = this.street.net.corner(c.spot, c.lateral);
    }
    if (!c.detour) c.shift *= 1 - Math.min(1, dt * 0.35);
    return this.street.net.at(c.spot, c.spot.s + 0.9, c.lateral + c.shift, this.p);
  }

  turnAround(c: Mind): void {
    c.spot = this.street.net.turnBack(c.spot, c.spot.s);
    c.corner = this.street.net.corner(c.spot, c.lateral);
    c.shift = 0;
    c.detour = false;
    // Jalannya buntu, jadi rencananya tidak berlaku lagi.
    c.way = [];
  }

  /** Benar bila jalurnya bebas sampai beberapa langkah di depan dengan geseran ini. */
  private open(c: Mind, shift: number): boolean {
    const { net } = this.street;
    const { near, far } = this;
    const end = Math.max(c.spot.s, net.length(c.spot.edge) - c.corner.cut);
    net.at(c.spot, Math.min(end, c.spot.s + 0.9), c.lateral + shift, near);
    net.at(c.spot, Math.min(end, c.spot.s + 2.2), c.lateral + shift, far);
    return this.street.open(c.x, c.z, near.x, near.z) && this.street.open(near.x, near.z, far.x, far.z);
  }

  /** Geseran terkecil yang melewati benda di depan; null bila semuanya tertutup. */
  private passage(c: Mind): number | null {
    // Kembali ke jalurnya baru setelah bendanya benar-benar terlewati.
    if (this.open(c, 0)) return Math.abs(c.shift) < 0.1 || this.open(c, c.shift) ? c.shift : 0;
    if (Math.abs(c.shift) >= 0.1 && this.open(c, c.shift)) return c.shift;
    const wide = this.street.net.lateral(c.spot.edge)[1] + 0.45;
    // Yang sudah bergeser ke satu sisi tidak berpindah sisi di tengah jalan.
    const first = c.shift < -0.1 ? -1 : 1;
    let gutter: number | null = null;
    for (const size of DETOURS) {
      for (const shift of [size * first, -size * first]) {
        const lateral = c.lateral + shift;
        if (lateral > wide || lateral < GUTTER || (lateral < KERB && gutter !== null) || !this.open(c, shift)) continue;
        if (lateral >= KERB) return shift;
        gutter = shift;
      }
    }
    return gutter;
  }

  lookAhead(c: Mind): void {
    const shift = this.passage(c);
    if (shift !== null) {
      c.detour = Math.abs(shift) >= 0.1 && !this.open(c, 0);
      c.shift = shift;
      return;
    }
    const dx = Math.sin(c.yaw);
    const dz = Math.cos(c.yaw);
    const what = this.street.obstacle(c.x, c.z, dx, dz, 1.3) ?? this.street.obstacle(c.x + dz * 0.22, c.z - dx * 0.22, dx, dz, 1) ?? this.street.obstacle(c.x - dz * 0.22, c.z + dx * 0.22, dx, dz, 1);
    if (!what) return;
    const [near] = this.street.net.lateral(c.spot.edge);
    // Tidak ada celah di kedua sisi: jalurnya buntu.
    if (what === "wall" && c.lateral > near + 0.3) c.lateral = near;
    else this.turnAround(c);
  }

  /**
   * Memberi jalan pada pemain dan warga lain. Yang berpapasan bergeser ke sisi
   * yang lebih lapang, dan salah satunya melambat bila jalannya sempit.
   */
  courtesy(c: Mind, focus: CrowdFocus, dt: number): number {
    const dx = Math.sin(c.yaw);
    const dz = Math.cos(c.yaw);
    const reach = 1.3 + c.speed * 0.7;
    let slow = 1;
    if (focus.player) {
      const [ox, oz] = [focus.player.x - c.x, focus.player.z - c.z];
      const d = Math.hypot(ox, oz);
      const ahead = ox * dx + oz * dz;
      c.slip = Math.max(0, c.slip - dt);
      if (d < 1.1 && ahead > d * 0.6) {
        if (c.slip > 0) return 0.45;
        c.held += dt;
        if (c.held > PATIENCE) {
          c.held = 0;
          this.slipPast(c, ox, oz);
        }
        return 0;
      }
      c.held = Math.max(0, c.held - dt);
      // Pemain yang mendekat dari depan diberi jalan sebelum badannya bersentuhan.
      if (d < reach + 1.4 && ahead > d * 0.8) {
        this.aside(c, ox * dz - oz * dx);
        slow = 0.8;
      }
    }
    for (const o of this.street.list) {
      if (o === c) continue;
      const ox = o.x - c.x;
      const oz = o.z - c.z;
      if (Math.abs(ox) > 3.5 || Math.abs(oz) > 3.5) continue;
      const d = Math.hypot(ox, oz);
      if (d > reach || ox * dx + oz * dz < d * 0.6 || (c.band && o.band === c.band && d > 0.6)) continue;
      const facing = Math.cos(o.yaw - c.yaw);
      // Dua orang yang berpapasan kadang saling kenal.
      if (o.state === "walk" && !c.band && !o.band && c.aloof <= 0 && o.aloof <= 0 && facing < -0.5) {
        c.aloof = o.aloof = 25;
        if (this.street.random() < 0.35 && !this.street.net.astride(c.x, c.z, c.spot.edge)) {
          this.converse(c, o);
          return 0;
        }
      }
      this.aside(c, ox * dz - oz * dx);
      // Yang nomornya lebih besar mengalah; orang yang diam tidak ditunggu.
      if (d < 0.9 && facing < 0 && c.id > o.id && o.speed > 0.2) slow = Math.min(slow, 0.45);
      else slow = Math.min(slow, facing > 0.5 && o.speed > 0.2 ? Math.max(0.5, Math.min(1, o.speed / Math.max(0.3, c.pace) + 0.05)) : 0.8);
    }
    return slow;
  }

  /** Pemain tidak juga menyingkir: lewat di sampingnya bila ada celah, kalau tidak berbalik. (ox, oz) arah ke pemain. */
  private slipPast(c: Mind, ox: number, oz: number): void {
    const { net } = this.street;
    const p = net.at(c.spot, c.spot.s, c.lateral, this.p);
    // Letak pemain di lebar trotoar, diukur dari jalur orang ini.
    const across = ((c.x + ox - p.x) * p.dz - (c.z + oz - p.z) * p.dx) * c.spot.side;
    const [near, far] = net.lateral(c.spot.edge);
    let best: number | null = null;
    // Turun ke tepi aspal hanya bila sisi gedungnya tertutup.
    let least = Infinity;
    for (const size of [0, ...DETOURS]) {
      for (const shift of size ? [size, -size] : [0]) {
        const lateral = c.lateral + shift;
        if (lateral > far + 0.45 || lateral < Math.min(near, GUTTER) || Math.abs(shift - across) < BESIDE || !this.open(c, shift)) continue;
        const cost = Math.abs(shift - c.shift) + (lateral < KERB ? 1 : 0);
        if (cost < least) [least, best] = [cost, shift];
      }
    }
    if (best === null) return this.turnAround(c);
    c.shift = best;
    c.detour = Math.abs(best) >= 0.1;
    c.slip = 3.5;
  }

  /** Geser jalurnya menjauhi yang datang; `side` positif bila ia berada di kiri. */
  private aside(c: Mind, side: number): void {
    if (c.detour || Math.abs(c.shift) > 0.15) return;
    const [near, far] = this.street.net.lateral(c.spot.edge);
    // Jalur bertambah ke arah gedung; bagi yang berjalan dengan jalan di kanannya, itu ke kiri.
    const left = Math.abs(side) > 0.05 ? side < 0 : true;
    const out = (left ? 1 : -1) * c.spot.side;
    const room = out > 0 ? far + 0.3 - c.lateral : c.lateral - near + 0.3;
    const step = room > 0.3 ? out * Math.min(0.55, room) : -out * 0.45;
    if (this.open(c, step)) c.shift = step;
  }

  converse(a: Mind, b: Mind): void {
    const timer = 14 + this.street.random() * 26;
    for (const [c, o] of [[a, b], [b, a]]) {
      c.partner = o;
      c.state = "chat";
      c.timer = timer;
      c.aloof = timer + 60;
      c.phone = null;
      c.act = null;
    }
  }

  /** Gerak dua orang yang mengobrol: bergantian bicara tiap beberapa detik, dan kadang tertawa bersama. */
  gossip(c: Mind, o: Mind, dt: number): void {
    const turn = Math.floor(c.timer / 4.5);
    const mine = Math.abs(turn) % 2 === (c.id < o.id ? 0 : 1);
    c.act = mine ? TALKS[(c.id + turn) % TALKS.length] : LISTENS[c.id % LISTENS.length];
    if (!mine) return;
    if (!c.gesture && this.street.random() < dt * 0.25) c.gesture = this.street.random() < 0.7 ? "listen" : "shrug";
    if (this.street.random() < dt * 0.035) {
      c.flourish = this.street.random() < 0.7 ? "laugh" : "guffaw";
      o.flourish = "laugh";
    }
  }

  /** Bangunan terkenal terdekat yang bisa dipotret dari sini. */
  sight(c: Mind): { x: number; z: number } | undefined {
    return this.sights.map((s) => ({ s, d: Math.hypot(s.x - c.x, s.z - c.z) })).filter(({ d }) => d > SIGHT.min && d < SIGHT.max).sort((a, b) => a.d - b.d)[0]?.s;
  }

  /** Berhenti sejenak: memotret bangunan terkenal, membaca pesan, atau melihat jalan. */
  rest(c: Mind): void {
    c.state = "stand";
    c.timer = 6 + this.street.random() * 12;
    const sight = this.sight(c);
    if (sight && this.street.random() < 0.55) {
      c.phone = "photo";
      c.face = Math.atan2(sight.x - c.x, sight.z - c.z);
      return;
    }
    const p = this.street.net.at(c.spot, c.spot.s, c.lateral, this.p);
    // Menghadap jalan, membelakangi gedung.
    c.face = Math.atan2(-p.dz * c.spot.side, p.dx * c.spot.side) + (this.street.random() - 0.5);
    const { random } = this.street;
    const roll = random();
    if (roll < 0.4) c.phone = "scroll";
    else if (roll < 0.58 && !c.carry) {
      c.act = "call";
      c.carry = "phone";
      c.timer += 6;
    } else if (roll < 0.74) c.act = random() < 0.5 ? "wait" : "shift";
    else if (roll < 0.86) c.flourish = FIDGETS[Math.floor(random() * FIDGETS.length)];
    else c.gesture = "look";
  }

  /** Menunggu dalam antrean atau di emperan: membaca pesan, bergeser tumpuan, atau menggaruk kepala. */
  await(c: Mind, dt: number): void {
    c.busy -= dt;
    if (c.busy > 0 || c.flourish) return;
    const { random } = this.street;
    c.busy = 6 + random() * 11;
    const roll = random();
    c.phone = roll < 0.4 ? "scroll" : null;
    c.act = c.phone ? null : roll < 0.75 ? "wait" : "shift";
    if (roll > 0.88) c.flourish = FIDGETS[Math.floor(random() * 3)];
  }

  /** Kegiatan orang di bangku dan halte: membaca pesan, menoleh ke teman sebangku, atau menunggu bus. */
  linger(c: Mind, dt: number): void {
    c.busy -= dt;
    if (c.partner && !this.street.list.includes(c.partner)) c.partner = null;
    if (c.busy > 0) return;
    c.busy = 5 + this.street.random() * 12;
    c.partner = this.street.list.find((o) => o !== c && o.post?.idle && Math.hypot(o.x - c.x, o.z - c.z) < 1.5) ?? null;
    if (this.street.random() < 0.5) c.partner = null;
    c.phone = !c.partner && this.street.random() < 0.65 ? "scroll" : null;
    if (!c.partner && !c.phone && !c.seated) c.gesture = "look";
  }
}
