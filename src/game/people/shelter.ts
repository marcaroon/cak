import type { Mind } from "./citizen";
import { WET, type Moment } from "./routine";
import type { Street } from "./street";

/** Orang berteduh menempel sedekat ini dengan tembok, meter. */
const EAVES = 0.42;
/** Tembok dicari sampai sejauh ini dari jalur berjalan, dan sejauh ini ke depan. */
const REACH = { wall: 4.5, ahead: [2, 5, 9, 14] } as const;

/** Hujan: yang berpayung membukanya, yang lain berlari ke emperan terdekat dan menunggu reda. */
export class Shelter {
  private readonly place = { x: 0, z: 0, dx: 0, dz: 0 };

  constructor(private readonly street: Street) {}

  /** Pintu tujuannya: di tembok gedung di seberang trotoar dari tempatnya berjalan, atau tepi luar trotoar bila gedungnya jauh. */
  doorstep(c: Mind): boolean {
    const { net, list, random } = this.street;
    const wide = net.lateral(c.spot.edge)[1];
    for (const shift of [0, 0.9, -0.9, 1.8, -1.8]) {
      const p = net.at(c.spot, c.spot.s + shift, c.lateral, this.place);
      const [ox, oz] = [p.dz * c.spot.side, -p.dx * c.spot.side];
      const far = this.street.distance(p.x, p.z, ox, oz, 9) ?? wide - c.lateral + EAVES + 0.2;
      if (far < EAVES) continue;
      const [x, z] = [p.x + ox * (far - EAVES), p.z + oz * (far - EAVES)];
      if (list.some((o) => o !== c && Math.hypot((o.roof?.x ?? o.x) - x, (o.roof?.z ?? o.z) - z) < 0.7)) continue;
      c.roof = { x, z, yaw: Math.atan2(ox, oz) + (random() - 0.5) * 0.8 };
      c.state = "shelter";
      c.timer = 26 + random() * 14;
      return true;
    }
    return false;
  }

  /** Dipanggil untuk pejalan kaki saat hujan. Benar bila ia berbelok untuk berteduh. */
  seek(c: Mind): boolean {
    const { net, random, list } = this.street;
    const total = net.length(c.spot.edge) - c.corner.cut;
    for (const ahead of REACH.ahead) {
      const s = c.spot.s + ahead + random() * 2;
      if (s > total) break;
      const p = net.at(c.spot, s, c.lateral, this.place);
      // Menjauhi jalan berarti ke sisi luar trotoar.
      const [ox, oz] = [p.dz * c.spot.side, -p.dx * c.spot.side];
      const far = this.street.distance(p.x, p.z, ox, oz, REACH.wall);
      if (far === null || far < EAVES) continue;
      const [x, z] = [p.x + ox * (far - EAVES), p.z + oz * (far - EAVES)];
      if (list.some((o) => o !== c && Math.hypot((o.roof?.x ?? o.x) - x, (o.roof?.z ?? o.z) - z) < 0.75)) continue;
      if (this.street.ground(x, z, c.floor) < 0.05) continue;
      c.roof = { x, z, yaw: Math.atan2(-ox, -oz) + (random() - 0.5) * 0.5 };
      c.state = "shelter";
      c.timer = 60 + random() * 90;
      c.act = null;
      c.phone = null;
      return true;
    }
    return false;
  }

  /** Arah hadap dan laju orang yang berteduh atau sedang menuju tempat teduh. */
  step(c: Mind, moment: Moment | null): [number, number] {
    const { roof } = c;
    const dry = !moment || moment.rain < WET * 0.7;
    if (!roof || c.timer <= 0 || (dry && !c.arrived)) {
      c.roof = null;
      if (c.arrived) c.errands = null;
      c.arrived = false;
      // Kehabisan sabar: menerobos hujan sebentar.
      if (roof && !dry) c.rush = 14;
      this.street.resume(c, 25 + this.street.random() * 30);
      return [c.yaw, 0];
    }
    const off = Math.hypot(roof.x - c.x, roof.z - c.z);
    if (off > 0.3 && c.speed + off > 0.31) {
      const face = Math.atan2(roof.x - c.x, roof.z - c.z);
      if (this.street.obstacle(c.x, c.z, Math.sin(face), Math.cos(face), 0.35)) c.roof = { x: c.x, z: c.z, yaw: roof.yaw };
      return [face, c.arrived ? 1.1 : off > 1.5 ? 2.9 : 1.2];
    }
    return [roof.yaw, 0];
  }
}
