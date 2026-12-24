import type { CrowdFocus, Mind } from "./citizen";
import type { Placed } from "./SidewalkNet";
import type { Street } from "./street";

/** Bangunan terkenal dipotret dari jarak ini. */
const SIGHT = { min: 14, max: 110 };

/** Berjalan di trotoar: mengikuti jalur, memberi jalan, berhenti sejenak, dan menyapa kenalan. */
export class Strolling {
  /** Bangunan yang pantas dipotret. */
  sights: readonly { x: number; z: number }[] = [];
  private readonly p: Placed = { x: 0, z: 0, dx: 0, dz: 0 };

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
    c.shift *= 1 - Math.min(1, dt * 0.35);
    return this.street.net.at(c.spot, c.spot.s + 0.9, c.lateral + c.shift, this.p);
  }

  turnAround(c: Mind): void {
    c.spot = this.street.net.turnBack(c.spot, c.spot.s);
    c.corner = this.street.net.corner(c.spot, c.lateral);
    c.shift = 0;
  }

  lookAhead(c: Mind): void {
    const dx = Math.sin(c.yaw);
    const dz = Math.cos(c.yaw);
    const what = this.street.obstacle(c.x, c.z, dx, dz, 1.3) ?? this.street.obstacle(c.x + dz * 0.22, c.z - dx * 0.22, dx, dz, 1) ?? this.street.obstacle(c.x - dz * 0.22, c.z + dx * 0.22, dx, dz, 1);
    if (!what) return;
    const [near, far] = this.street.net.lateral(c.spot.edge);
    // Tiang dihindari ke sisi yang lebih lapang; tembok berarti jalurnya buntu.
    if (what === "pole" && Math.abs(c.shift) < 0.1) c.shift = c.lateral + 0.7 <= far + 0.3 ? 0.7 : -0.7;
    else if (what === "wall" && c.lateral > near + 0.3) c.lateral = near;
    else if (what === "wall") this.turnAround(c);
  }

  /** Memberi jalan pada pemain dan warga lain. */
  courtesy(c: Mind, focus: CrowdFocus): number {
    const dx = Math.sin(c.yaw);
    const dz = Math.cos(c.yaw);
    const ahead = (x: number, z: number) => {
      const ox = x - c.x;
      const oz = z - c.z;
      const d = Math.hypot(ox, oz);
      return d < 1.5 && ox * dx + oz * dz > d * 0.6 ? d : Infinity;
    };
    if (focus.player && ahead(focus.player.x, focus.player.z) < 1.1) return 0;
    for (const o of this.street.list) {
      if (o === c || ahead(o.x, o.z) === Infinity) continue;
      // Dua orang yang berpapasan kadang saling kenal.
      if (o.state === "walk" && c.aloof <= 0 && o.aloof <= 0 && Math.cos(o.yaw - c.yaw) < -0.5) {
        c.aloof = o.aloof = 25;
        if (this.street.random() < 0.35) {
          this.converse(c, o);
          return 0;
        }
      }
      if (Math.abs(c.shift) < 0.1) c.shift = c.id % 2 ? 0.45 : -0.45;
      return 0.75;
    }
    return 1;
  }

  converse(a: Mind, b: Mind): void {
    const timer = 14 + this.street.random() * 26;
    for (const [c, o] of [[a, b], [b, a]]) {
      c.partner = o;
      c.state = "chat";
      c.timer = timer;
      c.aloof = timer + 60;
    }
  }

  /** Berhenti sejenak: memotret bangunan terkenal, membaca pesan, atau melihat jalan. */
  rest(c: Mind): void {
    c.state = "stand";
    c.timer = 6 + this.street.random() * 12;
    const sight = this.sights.map((s) => ({ s, d: Math.hypot(s.x - c.x, s.z - c.z) })).filter(({ d }) => d > SIGHT.min && d < SIGHT.max).sort((a, b) => a.d - b.d)[0]?.s;
    if (sight && this.street.random() < 0.55) {
      c.phone = "photo";
      c.face = Math.atan2(sight.x - c.x, sight.z - c.z);
      return;
    }
    const p = this.street.net.at(c.spot, c.spot.s, c.lateral, this.p);
    // Menghadap jalan, membelakangi gedung.
    c.face = Math.atan2(-p.dz * c.spot.side, p.dx * c.spot.side) + (this.street.random() - 0.5);
    if (this.street.random() < 0.5) c.phone = "scroll";
    else c.gesture = "look";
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
