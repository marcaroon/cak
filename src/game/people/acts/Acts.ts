import { formatRupiah } from "@/lib/format";
import { notify, notifyJob, useGame, type Prompt } from "@/stores/gameStore";
import type { GameSession, SessionOptions } from "../../core/GameSession";
import { balance, payTreat, readWallet } from "../../progress/wallet";
import type { Actor } from "../../traffic/Traffic";
import { SPECS, type VehicleKind } from "../../vehicle/config";
import type { MotionName } from "../motion";
import { TALK_RANGE, type Citizen } from "../Pedestrians";
import type { FootPose, WalkInput } from "../Walker";
import type { Act, Offer } from "./Act";
import { snub, stopCall, type Attitude } from "./attitude";
import { Court, COURTS } from "./Court";
import { findWall, Lean, leanSpot, type Wall } from "./Lean";
import { Phone } from "./Phone";
import { doorOf, Ride, SERVICES } from "./Ride";
import { Sit } from "./Sit";
import { brokeLine, MENU, offerLine, servedLine } from "./snacks";
import { Snacking } from "./Snacking";
import { panelGap, SPOT, type Spot } from "./spots";

const SEAT_REACH = 1.7;
const STALL_REACH = 0.75;
/** Kursi yang jaraknya sedekat ini dengan seseorang dianggap terisi. */
const TAKEN = 0.45;
const COURT = { build: 90, drop: 120 };
/** Petunjuk bersandar dan ponsel hanya tampil sebentar sesudah pemain diam. */
const QUIET = { wall: 0.6, phone: 1.6, until: 7 };
const WAIT_SECONDS = 28;
const TALK = 8;
/** Selama ini sesudah petunjuk menyapa hilang, tombolnya masih menyapa: mata dan jari butuh waktu. */
const GRACE = 0.4;

/** Semua yang bisa dilakukan pemain selama tidak menyetir. `GameSession` hanya memanggilnya. */
export class Acts {
  act: Act | null = null;
  snack: Snacking | null = null;
  court: Court | null = null;
  readonly phone: Phone;
  /** Isyarat pemain yang menunggu dimainkan rangkanya. */
  gesture: { name: MotionName; seconds: number } | null = null;
  private still = 0;
  private turns = 0;
  private hail: { actor: Actor; stopped: number } | null = null;
  private waiting = 0;
  private bringIn = 0;
  private coming: Actor | null = null;
  private scan = 0;
  private atStop = false;
  private shelter: Spot | null = null;
  private seat: Spot | null = null;
  private wall: Wall | null = null;
  private readonly told = new Set<string>();
  /** Warga yang petunjuknya baru saja terbaca di layar. */
  private read: { citizen: Citizen; left: number } | null = null;
  private readonly services: VehicleKind[] = (Object.keys(SERVICES) as VehicleKind[]).filter((k) => k in SPECS);

  constructor(private readonly s: GameSession, private readonly o: SessionOptions) {
    this.phone = new Phone(s, o);
    s.footCamera.veil = (from, to) => (this.shelter ? panelGap(this.shelter, s.player.pose.y - (this.act ? 0 : 0.12), from, to) : 1);
  }

  // ------------------------------------------------------------ tombol
  /** Yang bisa dilakukan sekarang; satu tombol paling banyak satu. */
  offers(): Offer[] {
    const { s, phone, court } = this;
    const { player } = s;
    if (phone.framing) return phone.offers();
    if (this.act) return this.act.offers();
    if (player.mode !== "foot") return [];
    if (court?.holding) return [{ key: "Spasi", text: "Tahan, lalu lepas ke ring", run: () => {} }, { key: "E", text: "Taruh bola", run: () => court.drop(player.pose) }];
    const list: Offer[] = [];
    const citizen = s.talking ? null : s.people.nearby(player.walker.current.x, player.walker.current.z, player.walker.current.yaw);
    // Kursi yang lebih dekat daripada orangnya didahulukan; di lapak, membeli dulu baru duduk.
    const { current } = player.walker;
    const { seat } = this;
    const closer = seat && citizen && citizen.state !== "post" && citizen.state !== "rant" && Math.hypot(seat.x - current.x, seat.z - current.z) < Math.hypot(citizen.x - current.x, citizen.z - current.z);
    const seated = seat && (this.snack || closer);
    if (citizen && !seated) this.meet(citizen, list);
    else if (!s.talking) {
      const next = this.around();
      if (next) list.push(next);
    }
    const lift = this.transport();
    if (lift) list.push(lift);
    return list;
  }

  prompts(): Prompt[] {
    const offers = this.offers();
    const citizen = offers.find((o) => o.citizen)?.citizen;
    if (citizen) this.read = { citizen, left: GRACE };
    return offers.map(({ key, text }) => ({ key, text }));
  }

  /** Jalankan tombol ini. False bila tidak ada artinya sekarang. */
  press(key: Offer["key"]): boolean {
    if (key === "E" && !this.phone.framing && !this.act && this.s.player.mode === "foot") this.look();
    const offer = (key === "F" ? null : this.justRead()?.find((o) => o.key === key)) ?? this.offers().find((o) => o.key === key);
    this.read = null;
    offer?.run();
    return !!offer;
  }

  /** Tawaran kepada warga yang petunjuknya baru berganti, misalnya karena ada kursi yang lebih dekat. */
  private justRead(): Offer[] | null {
    const { s, read } = this;
    if (!read || this.phone.framing || this.act || this.court?.holding || s.player.mode !== "foot" || s.talking) return null;
    const { citizen } = read;
    const { x, z } = s.player.walker.current;
    if (!s.people.list.some((c) => c === citizen) || Math.hypot(citizen.x - x, citizen.z - z) > TALK_RANGE + 0.6 || !s.people.open(citizen)) return null;
    const list: Offer[] = [];
    this.meet(citizen, list);
    return list;
  }

  private meet(citizen: Citizen, list: Offer[]): void {
    const { s } = this;
    if (citizen.state === "rant") {
      list.push({ key: "E", text: "Minta maaf", citizen, run: () => s.apologize(citizen) });
      return;
    }
    const stall = this.stallOf(citizen);
    if (stall && !this.snack) list.push({ key: "E", text: "Sapa, beli jajan", citizen, run: () => this.shop(citizen, stall) });
    else list.push({ key: "E", text: "Sapa", citizen, run: () => this.greet(citizen, "friendly") });
    list.push({ key: "Q", text: "Ketus", citizen, run: () => this.greet(citizen, "rude") });
  }

  private around(): Offer | null {
    const { s, court } = this;
    const { current } = s.player.walker;
    if (court?.near(current)) return { key: "E", text: "Ambil bola", run: () => (this.phone.show("off"), court.grab()) };
    if (this.seat) {
      const { seat } = this;
      return { key: "E", text: "Duduk", run: () => this.sit(seat) };
    }
    const place = s.placeNear();
    const tell = place && { key: "E" as const, text: `Tentang ${s.titleOf(place)}`, run: () => (this.told.add(place), s.describe(place)) };
    if (tell && !(this.told.has(place) && this.wall)) return tell;
    if (this.wall && this.still > QUIET.wall) {
      const { wall } = this;
      return { key: "E", text: "Bersandar", run: () => this.lean(wall) };
    }
    if (this.phone.screen === "off" && this.still > QUIET.phone && this.still < QUIET.until) return { key: "E", text: "Ponsel", run: () => this.phone.show("home") };
    return null;
  }

  /** Tombol P. */
  togglePhone(): void {
    const { player } = this.s;
    if (this.court?.holding || (player.mode !== "foot" && !this.act?.free)) return;
    this.phone.toggle();
  }

  crouch(): void {
    const { player } = this.s;
    if (player.mode === "foot") player.crouching = !player.crouching;
  }

  // ------------------------------------------------------------ warga
  private greet(citizen: Citizen, attitude: Attitude): void {
    const { s } = this;
    if (attitude === "friendly") {
      s.greetCitizen(citizen);
      return;
    }
    const answer = snub(this.turns++, s.env.hour, !!this.stallOf(citizen));
    this.face(citizen, "deny", 1.9);
    s.people.greet(citizen, s.player.walker.current, TALK);
    citizen.gesture = citizen.seated ? null : "shrug";
    s.say(answer, TALK, citizen, (i) => {
      const reply = answer.replies[i];
      if (i === 1) this.face(citizen, "deny", 1.6);
      else this.face(citizen, "accept", 1.6);
      s.answer(citizen, reply);
      if (i === 1 && !citizen.seated) citizen.gesture = "shrug";
    });
  }

  private face(to: { x: number; z: number }, gesture: MotionName, seconds: number): void {
    const { walker } = this.s.player;
    walker.face(Math.atan2(to.x - walker.current.x, to.z - walker.current.z));
    this.gesture = { name: gesture, seconds };
  }

  private stallOf(citizen: Citizen): Spot | null {
    if (citizen.state !== "post") return null;
    return this.o.streamer.spotsNear(citizen.x, citizen.z, STALL_REACH, SPOT.stall)[0] ?? null;
  }

  private shop(citizen: Citizen, stall: Spot): void {
    const { s } = this;
    const offer = offerLine(stall.a, this.turns++);
    if (!offer) return;
    s.people.greet(citizen, s.player.walker.current, TALK);
    this.face(citizen, "accept", 1.4);
    s.say(offer, TALK, citizen, (i) => {
      const snack = MENU[stall.a][i];
      const wallet = payTreat(snack.price);
      if (!wallet) {
        s.answer(citizen, brokeLine(this.turns));
        notify(`Saldo ${formatRupiah(balance(readWallet()))}. Cari uang dengan narik.`, "warn");
        return;
      }
      s.answer(citizen, servedLine(this.turns));
      this.face(citizen, "take", 2.9);
      this.snack = new Snacking(snack);
      notifyJob(`-${formatRupiah(snack.price)}  ${snack.name}`);
    });
  }

  // ------------------------------------------------------------ duduk dan bersandar
  private free(spot: Spot): boolean {
    return !this.s.people.list.some((c) => Math.hypot(c.x - spot.x, c.z - spot.z) < TAKEN);
  }

  /** Kursi ini sedang dipakai pemain. */
  occupies(x: number, z: number): boolean {
    return this.act instanceof Sit && Math.hypot(this.act.spot.x - x, this.act.spot.z - z) < TAKEN;
  }

  private start(act: Act): void {
    this.act = act;
    this.s.player.follow(act);
  }

  private readonly rise = (at: FootPose) => {
    this.act = null;
    this.s.player.release(at);
  };

  /** Berjalan ke titik ini dulu; batal bila ternyata terhalang. */
  private approach(at: { x: number; z: number }, yaw: number, begin: (from: FootPose) => void): void {
    const { player } = this.s;
    this.phone.show("off");
    player.walkTo(at.x, at.z, yaw, () => {
      const { current } = player.walker;
      if (Math.hypot(current.x - at.x, current.z - at.z) > 0.5) notify("Tempatnya terhalang", "warn");
      else begin(current);
    });
  }

  private sit(spot: Spot): void {
    // Bangku lebih dalam daripada kursi plastik, jadi berdirinya lebih jauh.
    const out = spot.b ? -0.5 : spot.a > 0.45 ? 0.64 : 0.48;
    this.approach({ x: spot.x + Math.sin(spot.yaw) * out, z: spot.z + Math.cos(spot.yaw) * out }, spot.yaw, (from) => {
      if (this.free(spot)) this.start(new Sit(spot, from, this.motions, this.rise));
    });
  }

  /** Klip pemain, diisi penampil; tanpa itu duduknya langsung merendah. */
  motions: ConstructorParameters<typeof Sit>[2] = null;

  private lean(wall: Wall): void {
    this.approach(leanSpot(wall), wall.yaw, (from) => this.start(new Lean(wall, from.y, this.rise)));
  }

  // ------------------------------------------------------------ angkot dan becak
  private transport(): Offer | null {
    const { s, hail } = this;
    const { traffic, player } = s;
    if (!traffic || this.court?.near(player.walker.current)) return null;
    if (hail) {
      const service = SERVICES[hail.actor.kind];
      const door = doorOf(hail.actor, service);
      const { current } = player.walker;
      if (hail.actor.speed > 0.3 || Math.hypot(door.x - current.x, door.z - current.z) > 6) return null;
      return { key: "F", text: `Naik ${service.name} ${formatRupiah(service.fare)}`, run: () => this.board(hail.actor) };
    }
    if (this.waiting > 0 || s.canDrive) return null;
    if (this.coming) {
      const { coming } = this;
      return { key: "F", text: `Cegat ${SERVICES[coming.kind].name}`, run: () => this.stop(coming) };
    }
    return this.atStop ? { key: "F", text: "Tunggu angkot", run: () => ((this.waiting = WAIT_SECONDS), notify("Menunggu angkot lewat")) } : null;
  }

  private stop(actor: Actor): void {
    const { player, traffic } = this.s;
    const { x, z } = player.walker.current;
    traffic!.call(actor, x, z);
    this.hail = { actor, stopped: 0 };
    this.waiting = 0;
    this.face(actor.current, "waveBig", 2.6);
  }

  private board(actor: Actor): void {
    const { s } = this;
    const service = SERVICES[actor.kind];
    if (balance(readWallet()) < service.fare) {
      notify(`Ongkosnya ${formatRupiah(service.fare)}. Saldomu kurang.`, "warn");
      return;
    }
    const door = doorOf(actor, service);
    this.approach(door, door.yaw, (from) => {
      if (this.hail?.actor !== actor || !payTreat(service.fare)) return;
      this.hail = null;
      notifyJob(`-${formatRupiah(service.fare)}  Ongkos ${service.name}`);
      this.start(new Ride(actor, service, s.traffic!, from, (x, z) => s.player.ground(x, z, from.y + 1), () => s.say(stopCall(this.turns++), 3), this.rise));
    });
  }

  private stepTransport(dt: number): void {
    const { traffic, player } = this.s;
    if (!traffic) return;
    const { x, z } = player.walker.current;
    if (this.hail) {
      const { hail } = this;
      const mover = traffic.movers.find((m) => m === hail.actor);
      if (hail.actor.speed < 0.3) hail.stopped += dt;
      const far = Math.hypot(hail.actor.current.x - x, hail.actor.current.z - z);
      if (!mover || mover.state !== "drive" || mover.hail?.missed || (hail.stopped > 0 && far > 16) || (hail.stopped > 24 && player.mode === "foot") || (!player.walking && player.mode !== "act")) {
        if (mover) traffic.resume(mover, false);
        this.hail = null;
      }
      return;
    }
    if (this.waiting <= 0) return;
    this.waiting -= dt;
    if (!player.walking) this.waiting = 0;
    if (this.coming) {
      this.stop(this.coming);
      return;
    }
    this.bringIn -= dt;
    if (this.bringIn > 0) return;
    this.bringIn = 1;
    if (traffic.bring("angkot", x, z)) this.bringIn = 14;
    else if (this.waiting <= 1) notify("Belum ada angkot lewat sini");
  }

  /** Kecepatan kendaraan yang ditumpangi, supaya kota di depannya dimuat lebih dulu. */
  get drift(): { vx: number; vz: number } {
    if (!(this.act instanceof Ride)) return { vx: 0, vz: 0 };
    const { yaw, speed } = this.act.actor;
    return { vx: Math.sin(yaw) * speed, vz: Math.cos(yaw) * speed };
  }

  // ------------------------------------------------------------ tiap langkah
  /** Kegiatan yang sedang berjalan mengambil alih sebagian masukan. */
  steer(dt: number, input: WalkInput): WalkInput {
    const { s, phone, court, act } = this;
    const { player } = s;
    const wants = Math.hypot(input.x, input.y) > 0.4;
    if (phone.framing) {
      input.x = input.y = 0;
      input.jump = false;
      if (player.mode === "foot") player.walker.face(s.footCamera.yaw);
      return input;
    }
    if (act && !(act instanceof Ride) && wants) act.leave();
    if (player.mode === "foot" && court) {
      const aim = court.steer(dt, input, player.walker.current, s.footCamera.yaw, player.walker.speed, () => s.audio.clatter("plastic", 0.16));
      if (aim !== null) player.walker.face(aim);
    }
    if (input.sprint && wants && phone.screen === "home") phone.show("off");
    return input;
  }

  step(dt: number): void {
    const { player, viewer } = this.s;
    if (this.read && (this.read.left -= dt) <= 0) this.read = null;
    this.still = player.mode === "foot" && player.walker.speed < 0.1 ? this.still + dt : 0;
    if (player.driving || player.mode === "boarding" || player.mode === "leaving") this.clear();
    if (this.act instanceof Lean) this.act.busy = !!this.snack || this.phone.screen !== "off";
    if (this.snack) {
      this.snack.step(dt, player.stride > 2.4 || this.phone.screen !== "off" || this.gesture !== null);
      if (this.snack.over) this.snack = null;
    }
    this.stepTransport(dt);
    this.scan -= dt;
    if (this.scan <= 0) {
      this.scan = 0.2;
      this.look();
      this.findCourt(viewer.x, viewer.z);
    }
  }

  afterStep(): void {
    this.court?.afterStep();
  }

  /** Perbarui yang ada di sekitar pemain, lima kali per detik. */
  private look(): void {
    const { s, o } = this;
    this.seat = this.wall = this.coming = null;
    this.atStop = false;
    const { pose } = s.player;
    this.shelter = o.streamer.spotsNear(pose.x, pose.z, 4, SPOT.stop).find((stop) => stop.b === 1) ?? null;
    if (s.player.mode !== "foot") return;
    const { current, grounded, speed } = s.player.walker;
    const { x, z } = current;
    if (!grounded) return;
    this.seat = o.streamer.spotsNear(x, z, SEAT_REACH, SPOT.seat).find((spot) => this.free(spot)) ?? null;
    if (!this.seat && speed < 0.3) this.wall = findWall(o.rapier, o.world, current);
    this.coming = s.traffic?.coming(x, z, this.services) ?? null;
    this.atStop = o.streamer.spotsNear(x, z, 5, SPOT.stop).length > 0;
  }

  private findCourt(x: number, z: number): void {
    const { s, o, court } = this;
    if (court) {
      if (court.distance(x, z) < COURT.drop) return;
      court.dispose();
      this.court = null;
    }
    if (s.mode === "trial") return;
    const place = COURTS.find((c) => Math.hypot(c.x - x, c.z - z) < COURT.build && o.streamer.solid(c.x, c.z));
    if (!place) return;
    const floor = s.player.ground(place.x, place.z, 3);
    this.court = new Court(o.rapier, o.world, place, floor, o.random ?? Math.random, () => this.scored());
  }

  private scored(): void {
    const { made, tries, streak } = this.court!;
    this.s.audio.chime("checkpoint");
    notifyJob(`Masuk ${made} dari ${tries}`, "good");
    if (streak % 3 === 0) this.gesture = { name: "cheer", seconds: 2.6 };
  }

  private clear(): void {
    if (this.phone.screen !== "off") this.phone.show("off");
    this.snack = null;
    if (this.court?.holding) this.court.drop(this.s.player.pose);
    this.gesture = null;
  }

  /** Pemain dipindahkan; semua kegiatan berhenti di tempat. */
  reset(): void {
    this.clear();
    const { traffic } = this.s;
    if (traffic && this.act instanceof Ride) traffic.resume(this.act.actor, false);
    if (traffic && this.hail) traffic.resume(this.hail.actor, false);
    this.act = this.hail = null;
    this.waiting = 0;
  }

  /** Seberapa rendah kamera, dan pengali jaraknya. */
  get sunk(): number {
    return this.act?.sunk ?? (this.s.player.walker.crouched && this.s.player.walking ? 1 : 0);
  }

  get reach(): number {
    return this.act instanceof Ride && this.act.moving ? this.act.service.camera : 1;
  }

  /** Ringkasan untuk tombol sentuh. */
  publish(): void {
    const ball = !!this.court?.holding;
    if (useGame.getState().ball !== ball) useGame.setState({ ball });
  }

  dispose(): void {
    this.court?.dispose();
    this.court = null;
  }
}
