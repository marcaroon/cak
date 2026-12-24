import type { Mind, Stall } from "./citizen";
import type { Street } from "./street";

/** Letak antrean terhadap penjual di gerobak: ke arah jalan dan menyusuri trotoar, meter. Lihat `cart` di furniture.ts. */
const LINE = { toward: -0.1, first: 1.62, gap: 0.78, most: 4 };
/** Lama melayani satu orang, detik. */
const SERVE = [9, 17] as const;
/** Pejalan kaki sedekat ini bisa tertarik membeli. */
const TEMPT = 7;

/** Antrean di gerobak: orang datang, maju satu per satu, dilayani, lalu pergi membawa belanjaannya. */
export class Stalls {
  private readonly stalls = new Map<string, Stall>();

  constructor(private readonly street: Street) {}

  clear(): void {
    this.stalls.clear();
  }

  /** Gerobak yang penjualnya baru datang. */
  open(seller: Mind): Stall {
    const { key } = seller.post!;
    const stall: Stall = { key, seller, line: [], serving: 0 };
    this.stalls.set(key, stall);
    return stall;
  }

  spot(stall: Stall, place: number): { x: number; z: number; yaw: number } {
    const { x, z, yaw } = stall.seller.post!;
    const [fx, fz] = [Math.sin(yaw), Math.cos(yaw)];
    const s = LINE.first + place * LINE.gap;
    // Orang terdepan menghadap penjual, yang lain menghadap punggung di depannya.
    return { x: x + fx * LINE.toward - fz * s, z: z + fz * LINE.toward + fx * s, yaw: Math.atan2(fz, -fx) };
  }

  /** Masukkan orang ini ke antrean bila masih ada tempat yang bisa didatangi. */
  join(c: Mind, stall: Stall): boolean {
    const place = stall.line.length;
    if (place >= LINE.most) return false;
    const { x, z } = this.spot(stall, place);
    for (const [ux, uz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (this.street.obstacle(x, z, ux, uz, 0.3)) return false;
    c.queue = { stall, place };
    stall.line.push(c);
    c.state = "queue";
    c.phone = null;
    c.act = null;
    c.timer = 90;
    return true;
  }

  /** Gerobak yang menggoda orang yang lewat ini. */
  tempting(c: Mind): Stall | null {
    if (c.aloof > 0 || c.errands?.purpose === "sweep" || c.errands?.purpose === "jog" || c.errands?.purpose === "mosque") return null;
    for (const stall of this.stalls.values()) {
      const { seller, line } = stall;
      if (line.length < LINE.most - 1 && seller.state === "post" && Math.hypot(seller.x - c.x, seller.z - c.z) < TEMPT) return stall;
    }
    return null;
  }

  /** Penjual bekerja dan antrean maju. */
  update(dt: number): void {
    const { list, random } = this.street;
    for (const [key, stall] of this.stalls) {
      const { seller, line } = stall;
      if (!list.includes(seller)) {
        for (const c of [...line]) this.leave(c, false);
        this.stalls.delete(key);
        continue;
      }
      const first = line[0];
      const here = first && first.queue?.place === 0 && first.state === "queue" && first.speed < 0.05 && this.near(first, 0);
      if (seller.state !== "post" || !here) {
        stall.serving = 0;
        continue;
      }
      if (stall.serving <= 0) stall.serving = SERVE[0] + random() * (SERVE[1] - SERVE[0]);
      const before = stall.serving;
      stall.serving -= dt;
      if (before > 2.2 && stall.serving <= 2.2) {
        seller.act = null;
        seller.flourish = "give";
        first.flourish = "take";
      } else if (stall.serving > 2.2) seller.act = "serve";
      if (stall.serving <= 0) this.leave(first, true);
    }
  }

  private near(c: Mind, place: number): boolean {
    const { x, z } = this.spot(c.queue!.stall, place);
    return Math.hypot(x - c.x, z - c.z) < 0.35;
  }

  /** Keluar dari antrean; yang sudah dilayani membawa bungkusannya. */
  private leave(c: Mind, served: boolean): void {
    const { stall } = c.queue!;
    stall.line = stall.line.filter((o) => o !== c);
    stall.line.forEach((o, i) => (o.queue!.place = i));
    c.queue = null;
    c.aloof = 90;
    c.act = null;
    if (served && !c.carry) c.carry = this.street.random() < 0.6 ? "shopping" : "cup";
    if (c.state === "queue") this.street.resume(c, 30 + this.street.random() * 30);
  }

  /** Batal membeli. */
  quit(c: Mind): void {
    this.leave(c, false);
  }

  /** Arah hadap dan laju orang yang mengantre. */
  wait(c: Mind): [number, number] {
    const { stall, place } = c.queue!;
    // Yang di depannya mungkin baru saja pergi karena kaget.
    const now = stall.line.indexOf(c);
    if (now >= 0 && now !== place) c.queue!.place = now;
    if (c.timer <= 0) {
      this.leave(c, false);
      return [c.yaw, 0];
    }
    const { x, z, yaw } = this.spot(stall, c.queue!.place);
    const off = Math.hypot(x - c.x, z - c.z);
    if (off > 0.32) {
      c.act = null;
      return [Math.atan2(x - c.x, z - c.z), off > 2 ? 1.2 : 0.7];
    }
    return [yaw, 0];
  }
}
