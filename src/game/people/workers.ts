import { FIDGETS, LISTENS, TALKS } from "./acts";
import type { CrowdFocus, Mind } from "./citizen";
import type { Street } from "./street";

/** Juru parkir memperhatikan kendaraan pemain sedekat ini dan sepelan ini. */
const PARK = { range: 15, speed: 6.5 };
/** Pejalan kaki sedekat ini disapa pengemudi ojek, penjual, dan satpam. */
const GREET = { ojek: 6.5, seller: 4.2, cook: 4.5, guard: 4 } as const;

/** Kegiatan orang di tempat tetapnya: bekerja, makan, atau menunggu. */
export class Workers {
  constructor(private readonly street: Street) {}

  /** Benar bila perannya diatur di sini. */
  work(c: Mind, dt: number, focus: CrowdFocus): boolean {
    const role = c.post?.role;
    if (!role) return false;
    c.busy -= dt;
    switch (role) {
      case "parking":
        this.park(c, focus);
        break;
      case "ojek":
        this.standby(c);
        break;
      case "guard":
        if (c.busy <= 0) this.idle(c, 9, 0.35);
        break;
      case "seller":
        // Selama ada pembeli, gerobaknya yang mengatur; lihat stalls.ts.
        if (c.queue === null && c.act !== "serve" && c.busy <= 0) this.idle(c, 8, 0.3);
        break;
      case "cook":
        if (c.busy <= 0) {
          c.act = this.street.random() < 0.7 ? "serve" : "wait";
          c.busy = 8 + this.street.random() * 14;
        }
        break;
      case "diner":
        this.dine(c);
        break;
      case "guest":
        if (c.busy <= 0) this.sit(c);
        break;
      default:
        return false;
    }
    this.greet(c, role, focus);
    return true;
  }

  private idle(c: Mind, seconds: number, fidget: number): void {
    const { random } = this.street;
    c.busy = seconds + random() * seconds;
    c.act = random() < 0.5 ? "wait" : random() < 0.5 ? "shift" : null;
    if (random() < fidget) c.flourish = FIDGETS[Math.floor(random() * 3)];
    else if (random() < 0.4) c.gesture = "look";
  }

  /** Juru parkir: memanggil mobil yang pelan mendekat, dan menahannya bila sudah dekat. */
  private park(c: Mind, focus: CrowdFocus): void {
    const { car, player } = focus;
    const [dx, dz] = [car.x - c.x, car.z - c.z];
    const far = Math.hypot(dx, dz);
    const speed = Math.hypot(car.vx, car.vz);
    c.sign = null;
    if (!player && far < PARK.range && speed > 0.25 && speed < PARK.speed) {
      const coming = car.vx * dx + car.vz * dz < 0;
      c.target.x = car.x;
      c.target.y = c.floor + 1;
      c.target.z = car.z;
      c.sign = coming ? (far < 4.2 ? "stop" : "beckon") : null;
      if (c.sign) {
        c.act = null;
        c.phone = null;
        c.face = Math.atan2(dx, dz);
        c.busy = 2;
        return;
      }
    }
    if (c.busy <= 0) {
      c.phone = null;
      if (this.street.random() < 0.3) {
        c.phone = "scroll";
        c.act = null;
        c.busy = 9 + this.street.random() * 10;
      } else this.idle(c, 7, 0.4);
    }
  }

  /** Pengemudi ojek menunggu pesanan: melihat ponsel, atau mengobrol dengan teman semangkal. */
  private standby(c: Mind): void {
    const { list, random, time } = this.street;
    if (c.partner && (!list.includes(c.partner) || c.partner.state !== "post")) c.partner = null;
    if (c.busy <= 0) {
      const mate = list.find((o) => o !== c && o.post?.role === "ojek" && o.state === "post" && Math.hypot(o.x - c.x, o.z - c.z) < 2.2);
      c.busy = 10 + random() * 16;
      c.act = null;
      c.phone = null;
      if (mate && random() < 0.6) {
        for (const [a, b] of [[c, mate], [mate, c]]) {
          a.partner = b;
          a.phone = null;
          a.busy = c.busy;
        }
      } else {
        if (c.partner) c.partner.partner = null;
        c.partner = null;
        if (random() < 0.65) c.phone = "scroll";
        else this.idle(c, 8, 0.3);
      }
    }
    const { partner } = c;
    if (!partner) return;
    const mine = Math.floor(time / 4.2) % 2 === (c.id < partner.id ? 0 : 1);
    c.act = mine ? TALKS[(c.id + Math.floor(time / 17)) % TALKS.length] : LISTENS[c.id % LISTENS.length];
  }

  /** Makan di meja tenda. */
  private dine(c: Mind): void {
    if (!c.seated) {
      c.act = null;
      return;
    }
    if (c.busy > 0) return;
    const { random, list } = this.street;
    c.busy = 6 + random() * 9;
    c.act = random() < 0.5 ? "table" : "tableEasy";
    c.partner = random() < 0.55 ? (list.find((o) => o !== c && o.post?.role === "diner" && o.seated && Math.hypot(o.x - c.x, o.z - c.z) < 1.7) ?? null) : null;
    if (random() < 0.35) c.flourish = "tableThink";
  }

  private sit(c: Mind): void {
    const { random } = this.street;
    c.busy = 7 + random() * 12;
    const roll = random();
    c.phone = roll < 0.5 ? "scroll" : null;
    if (roll >= 0.5 && c.seated) c.flourish = "sitLook";
  }

  /** Pemain yang mendekat dengan berjalan kaki ditawari atau disapa. */
  private greet(c: Mind, role: string, focus: CrowdFocus): void {
    const range = GREET[role as keyof typeof GREET];
    const { player } = focus;
    if (!range || !player || c.aloof > 0 || Math.hypot(player.x - c.x, player.z - c.z) > range) return;
    c.aloof = 40;
    c.phone = null;
    if (role === "guard") c.gesture = "listen";
    else if (role === "ojek") c.gesture = "wave";
    else c.flourish = "invite";
    if (role !== "cook" && c.act !== "serve") {
      c.act = null;
      c.partner = null;
      c.busy = 4;
    }
  }
}
