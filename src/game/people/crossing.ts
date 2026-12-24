import type { CarThreat, CrowdFocus, Mind } from "./citizen";
import { HALF_CAR } from "./citizen";
import type { Waypoint } from "./journey";
import type { Street } from "./street";

/** Berdiri menunggu sejauh ini dari tepi aspal. */
const KERB = 0.4;
/** Laju menyeberang, m/detik. */
const PACE = 1.5;
/** Perlambatan yang masih nyaman bagi pengendara, m/detik². */
const BRAKE = 2.4;
/** Sesudah menunggu selama ini orang turun selama kendaraan masih sempat mengerem. */
const PATIENCE = 3.5;

/** Menyeberang di zebra cross: menunggu di tepi, melihat ke arah datangnya kendaraan, lalu berjalan ke seberang. */
export class Crossings {
  private readonly place = { x: 0, z: 0, dx: 0, dz: 0 };
  /** Kendaraan pada frame ini; dihitung sekali untuk semua yang menyeberang. */
  private around: readonly CarThreat[] | null = null;

  constructor(private readonly street: Street) {}

  frame(): void {
    this.around = null;
  }

  begin(c: Mind, { spot, over }: Waypoint): void {
    const { net } = this.street;
    // Rombongan menyeberang bersebelahan, tidak berdiri di satu titik.
    const s = Math.max(0, spot.s - (c.band ? c.band.members.indexOf(c) * 0.65 : 0));
    const a = net.at(spot, s, KERB, this.place);
    const from = { x: a.x, z: a.z };
    // Titik seberang diambil dari ruas yang sama, supaya garisnya tegak lurus jalan.
    const b = net.at({ ...spot, side: -spot.side as 1 | -1 }, s, KERB + 0.5, this.place);
    c.cross = { from, to: { x: b.x, z: b.z }, over: { ...over! }, wait: 0, out: false };
    c.state = "cross";
    c.timer = 60;
    c.phone = null;
    if (c.act === "call") c.act = null;
  }

  /** Arah hadap dan laju yang diinginkan. */
  step(c: Mind, dt: number, focus: CrowdFocus): [number, number] {
    const { from, to } = c.cross!;
    const cross = c.cross!;
    const face = Math.atan2(to.x - c.x, to.z - c.z);
    if (!cross.out) {
      const off = Math.hypot(from.x - c.x, from.z - c.z);
      if (off > 0.35 && cross.wait === 0) return [Math.atan2(from.x - c.x, from.z - c.z), Math.min(1.3, c.pace)];
      cross.wait += dt;
      const { near, clear } = this.look(c, focus);
      this.eye(c, near);
      if (cross.wait < 0.6 || !clear) return [face, 0];
      cross.out = true;
      c.astray = true;
    }
    const { near, blocked } = this.look(c, focus);
    this.eye(c, near);
    // Tangan diangkat ke arah kendaraan yang masih melaju, kebiasaan orang menyeberang di sini.
    c.sign = near && Math.hypot(near.vx, near.vz) > 1.5 ? "halt" : null;
    if (Math.hypot(to.x - c.x, to.z - c.z) < 0.45) {
      this.finish(c);
      return [face, PACE];
    }
    return [face, blocked ? 0 : c.rush > 0 ? 2.8 : Math.max(PACE, Math.min(c.pace, 2))];
  }

  private finish(c: Mind): void {
    c.spot = { ...c.cross!.over };
    const [near, far] = this.street.net.lateral(c.spot.edge);
    c.lateral = Math.min(far, Math.max(near, c.lateral));
    c.corner = this.street.net.corner(c.spot, c.lateral);
    c.shift = 0;
    c.cross = null;
    c.sign = null;
    c.astray = false;
    c.state = "walk";
    c.timer = 15 + this.street.random() * 30;
  }

  private eye(c: Mind, near: CarThreat | null): void {
    c.gaze = near ? c.sight : null;
    if (!near) return;
    c.sight.x = c.target.x = near.x;
    c.sight.y = c.target.y = c.floor + 1;
    c.sight.z = c.target.z = near.z;
  }

  /** Kendaraan yang paling cepat sampai, apakah aman turun, dan apakah ada yang berhenti tepat di depannya. */
  private look(c: Mind, focus: CrowdFocus): { near: CarThreat | null; clear: boolean; blocked: boolean } {
    this.around ??= [focus.car, ...(focus.loose ?? []), ...(focus.vehicles?.() ?? [])];
    const { from, to, wait } = c.cross!;
    const width = Math.hypot(to.x - from.x, to.z - from.z);
    const [ux, uz] = [(to.x - from.x) / width, (to.z - from.z) / width];
    const mine = (c.x - from.x) * ux + (c.z - from.z) * uz;
    let near: CarThreat | null = null;
    let soonest = 9;
    let clear = true;
    let blocked = false;
    for (const v of this.around) {
      const [dx, dz] = [v.x - from.x, v.z - from.z];
      const across = dx * ux + dz * uz;
      const along = dx * -uz + dz * ux;
      const half = v.half ?? HALF_CAR;
      if (across < -1 || across > width + 1 || Math.abs(along) > 60) continue;
      const speed = v.vx * -uz + v.vz * ux;
      const gap = Math.abs(along) - half.z - 0.7;
      if (gap <= 0) {
        // Kendaraan berada tepat di atas zebra cross.
        if (across + half.x + 0.4 > mine) clear = false;
        const ahead = across - half.x - mine;
        if (ahead < 1.1 && across + half.x > mine) blocked = true;
        continue;
      }
      if (along * speed >= 0 || Math.abs(speed) < 0.5) continue;
      const arrives = gap / Math.abs(speed);
      if (arrives < soonest) [soonest, near] = [arrives, v];
      const gone = (across + half.x + 0.8 - mine) / PACE;
      if (arrives > gone + 0.7) continue;
      const stops = (speed * speed) / (2 * BRAKE) + Math.abs(speed) * 1.1 + 2;
      if (wait < PATIENCE || gap < stops) clear = false;
    }
    return { near, clear, blocked };
  }

  /** Titik di jalan yang sedang atau akan segera dipijak penyeberang; pengendara berhenti untuk ini. */
  *path(list: readonly Mind[]): Generator<{ x: number; z: number }> {
    for (const c of list) {
      if (!c.cross?.out || c.fall) continue;
      const { to } = c.cross;
      const left = Math.hypot(to.x - c.x, to.z - c.z);
      for (const ahead of [1.5, 3]) if (ahead < left) yield { x: c.x + ((to.x - c.x) / left) * ahead, z: c.z + ((to.z - c.z) / left) * ahead };
    }
  }
}
