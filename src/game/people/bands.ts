import { TALKS } from "./acts";
import type { Band, Mind } from "./citizen";
import type { Street } from "./street";

/** Jarak antara orang yang berjalan bersebelahan, dan antara barisnya, meter. */
const ABREAST = 0.72;
const ROW = 0.95;
/** Yang tertinggal sejauh ini berjalan sendiri. */
const LOST = 22;

/** Rombongan: berjalan bersebelahan, saling menunggu, dan bergantian bicara. */
export class Bands {
  constructor(private readonly street: Street) {}

  /** Letak anggota ke-`i` terhadap yang di depan: ke samping dan ke belakang, menurut lebar trotoar. */
  slot(lead: Mind, i: number): { lateral: number; back: number } {
    const [near, far] = this.street.net.lateral(lead.spot.edge);
    const room = far - near;
    if (room >= 0.55) {
      const beside = i % 2 === 1;
      const side = lead.lateral + ABREAST <= far + 0.2 ? 1 : -1;
      return { lateral: beside ? Math.min(ABREAST, room + 0.2) * side : 0, back: Math.floor(i / 2) * ROW + (beside ? 0.06 : 0) };
    }
    return { lateral: 0, back: i * ROW };
  }

  form(members: Mind[]): void {
    const band: Band = { members, speaker: 0, turn: 0 };
    for (const c of members) c.band = band;
  }

  leave(c: Mind): void {
    const { band } = c;
    if (!band) return;
    c.band = null;
    band.members = band.members.filter((o) => o !== c);
    if (band.members.length === 1) band.members[0].band = null;
  }

  leads(c: Mind): boolean {
    return !c.band || c.band.members[0] === c;
  }

  /** Laju anggota supaya barisannya terjaga; juga menggeser jalurnya ke tempatnya. */
  keep(c: Mind, want: number): number {
    const { band } = c;
    if (!band) return want;
    const lead = band.members[0];
    if (lead === c) {
      // Yang di depan melambat bila temannya tertinggal.
      const late = band.members.some((o) => o !== c && o.state === "walk" && Math.hypot(o.x - c.x, o.z - c.z) > 3.2);
      return late ? want * 0.6 : want;
    }
    const far = Math.hypot(lead.x - c.x, lead.z - c.z);
    if (far > LOST || (lead.state !== "walk" && lead.state !== "stand" && lead.state !== "cross" && lead.state !== "shelter")) {
      this.leave(c);
      return want;
    }
    const { lateral, back } = this.slot(lead, band.members.indexOf(c));
    const { net } = this.street;
    const [near, wide] = net.lateral(c.spot.edge);
    c.lateral = Math.min(wide + 0.15, Math.max(near - 0.1, lead.lateral + lateral));
    let gap: number;
    if (lead.spot.edge === c.spot.edge && lead.spot.dir === c.spot.dir) gap = lead.spot.s - c.spot.s - back;
    else if (lead.spot.edge === c.corner.next.edge) gap = net.length(c.spot.edge) - c.corner.cut - c.spot.s + lead.spot.s - c.corner.next.s - back;
    else gap = Math.min(4, far - back);
    return Math.min(2.6, Math.max(0, lead.speed + gap * 0.9));
  }

  /** Semua berhenti bersama yang di depan dan menghadap ke tengah. */
  pause(lead: Mind, seconds: number): void {
    const { band } = lead;
    if (!band) return;
    const all = band.members.filter((c) => c === lead || (c.state === "walk" && Math.hypot(c.x - lead.x, c.z - lead.z) < 4));
    const [x, z] = [all.reduce((n, c) => n + c.x, 0) / all.length, all.reduce((n, c) => n + c.z, 0) / all.length];
    for (const c of all) {
      c.state = "stand";
      c.timer = seconds;
      c.phone = null;
      c.act = null;
      c.face = Math.atan2(x - c.x, z - c.z);
    }
  }

  /**
   * Berfoto bersama dengan bangunan terkenal di belakangnya: seorang memotret ke
   * arah bangunan itu, yang lain berjajar di antaranya dan menghadap kamera.
   */
  pose(lead: Mind, sight: { x: number; z: number }, seconds: number): boolean {
    const { band } = lead;
    const { net } = this.street;
    if (!band || band.members.some((c) => c !== lead && (c.state !== "walk" || Math.hypot(c.x - lead.x, c.z - lead.z) > 4))) return false;
    const far = Math.hypot(sight.x - lead.x, sight.z - lead.z);
    const [ux, uz] = [(sight.x - lead.x) / far, (sight.z - lead.z) / far];
    const at = net.at(lead.spot, lead.spot.s, lead.lateral, { x: 0, z: 0, dx: 0, dz: 0 });
    const [ox, oz] = [at.dz * lead.spot.side, -at.dx * lead.spot.side];
    const [near, wide] = net.lateral(lead.spot.edge);
    /** Sebuah titik di sekitar orang terdepan; null bila jatuh ke jalan atau terhalang tembok. */
    const place = (ahead: number, aside: number): { x: number; z: number } | null => {
      const [dx, dz] = [ux * ahead + uz * aside, uz * ahead - ux * aside];
      const out = lead.lateral + dx * ox + dz * oz;
      const d = Math.hypot(dx, dz);
      if (out < near - 0.15 || out > wide + 1 || (d > 0.05 && this.street.obstacle(lead.x, lead.z, dx / d, dz / d, d + 0.35))) return null;
      return { x: lead.x + dx, z: lead.z + dz };
    };
    const taker = band.members[band.members.length - 1];
    const others = band.members.slice(0, -1);
    const camera = place(-2.5, 0);
    const spots = others.map((_, i) => place(0, (i - (others.length - 1) / 2) * 0.62));
    if (!camera || spots.some((s) => !s)) return false;
    band.turn = seconds;
    band.speaker = -1;
    for (const c of band.members) {
      c.state = "stand";
      c.timer = seconds;
      c.act = null;
      c.phone = null;
    }
    others.forEach((c, i) => {
      c.goal = spots[i];
      c.face = Math.atan2(camera.x - spots[i]!.x, camera.z - spots[i]!.z);
    });
    taker.goal = camera;
    taker.face = Math.atan2(sight.x - camera.x, sight.z - camera.z);
    taker.phone = "photo";
    return true;
  }

  /** Berganti pembicara. Dipanggil sekali per frame untuk tiap rombongan, lewat orang terdepannya. */
  converse(c: Mind, dt: number): void {
    const { band } = c;
    if (!band || band.members[0] !== c) return;
    band.members = band.members.filter((o) => o.band === band && this.street.list.includes(o));
    band.turn -= dt;
    if (band.turn > 0) return;
    const { random } = this.street;
    // Sesekali semuanya diam.
    band.speaker = random() < 0.22 ? -1 : Math.floor(random() * band.members.length);
    band.turn = 3 + random() * 4.5;
    band.members.forEach((o, i) => {
      if (o.phone || o.act === "call" || (o.state !== "walk" && o.state !== "stand")) return;
      o.act = i === band.speaker ? TALKS[Math.floor(random() * TALKS.length)] : null;
    });
  }

  /** Wajah yang dipandang anggota ini: yang sedang bicara, atau pendengarnya. */
  company(c: Mind): Mind | null {
    const { band } = c;
    if (!band || band.speaker < 0) return null;
    const speaker = band.members[band.speaker];
    const other = speaker === c ? band.members[(band.speaker + 1) % band.members.length] : speaker;
    return other && other !== c && Math.hypot(other.x - c.x, other.z - c.z) < 2.6 ? other : null;
  }
}
