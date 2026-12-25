import type RAPIER from "@dimforge/rapier3d-compat";
import type { GraphFile } from "../geo/mapTypes";
import type { RoadGraph } from "../geo/roadGraph";
import { Arrivals, visible } from "./arrivals";
import { Bands } from "./bands";
import { CHAT, EYES, TALK_RANGE, UPSET, type CarThreat, type Citizen, type CrowdFocus, type Errand, type Mind, type PeopleEvent, type Post } from "./citizen";
import { Crossings } from "./crossing";
import type { Line } from "./dialog";
import { crossingPlaces } from "./journey";
import { owns, WET, type Moment } from "./routine";
import { Shelter } from "./shelter";
import { SidewalkNet, type SidewalkSpot } from "./SidewalkNet";
import { Stalls } from "./stalls";
import { Street } from "./street";
import { Strolling } from "./strolling";
import { swivel } from "./swivel";
import type { Grievance } from "./temper";
import { Upset, WATCH_FROM } from "./upset";
import { wrapAngle } from "./Walker";
import { Workers } from "./workers";
import { onDuty, workplaces } from "./workplaces";

export { TALK_RANGE } from "./citizen";
export type { ArmUse, CarThreat, Citizen, CitizenState, CrowdFocus, Errand, HandSign, PeopleEvent, PhoneUse, Post } from "./citizen";

const FORGET = 92;
/** Tanah dan halangan di depan tiap orang diperiksa sesering ini, detik. */
const CHECK = 0.16;
/** Pejalan kaki yang lewat sedekat ini dilirik sebentar. */
const GLANCE = 5.5;
/** Laju putar badan (rad/detik) dan percepatannya. */
const TURN = { calm: 3.4, startled: 9, push: 24, jump: 90 };
/** Pekerja muncul dalam jarak ini; daftarnya diperbarui sesering ini, detik. */
const DUTY = { range: 64, every: 1 };
/** Klakson membuat pejalan kaki sedekat ini menepi dan mempercepat langkah. */
const STARTLED = 9;

/**
 * Warga di sekitar pemain. Kelas ini mengatur gilirannya; tiap kegiatan ada di
 * berkasnya sendiri: berjalan (strolling), rombongan (bands), menyeberang
 * (crossing), antre (stalls), bekerja (workers), berteduh (shelter), dan marah
 * atau jatuh (upset). Siapa datang dengan urusan apa ditentukan arrivals dan routine.
 */
export class Pedestrians {
  /** Jumlah warga yang diinginkan di sekitar pemain. */
  target = 10;
  /** Penjual dan pembeli yang seharusnya ada di sekitar pemain. */
  posts: readonly Post[] = [];
  /** Paling banyak orang yang bekerja di sekitar pemain, di luar penjual. */
  staff = 0;
  readonly net: SidewalkNet;
  private readonly street: Street;
  private readonly upset: Upset;
  private readonly strolling: Strolling;
  private readonly bands: Bands;
  private readonly crossings: Crossings;
  private readonly stalls: Stalls;
  private readonly shelter: Shelter;
  private readonly workers: Workers;
  private readonly arrivals: Arrivals;
  private jobs: ReturnType<typeof workplaces> = [];
  private duty: readonly Post[] = [];
  private dutyWait = 0;
  /** Posisi pemain di langkah sebelumnya, untuk mengetahui ia berlari. */
  private lastPlayer: { x: number; z: number } | null = null;
  private spawnWait = 0;
  private parkedWait = 0;

  constructor(rapier: typeof RAPIER, world: RAPIER.World, private readonly graph: RoadGraph, ready: (x: number, z: number) => boolean, random: () => number = Math.random) {
    this.net = new SidewalkNet(graph);
    this.street = new Street(rapier, world, this.net, ready, random);
    this.upset = new Upset(this.street);
    this.strolling = new Strolling(this.street);
    this.bands = new Bands(this.street);
    this.crossings = new Crossings(this.street);
    this.stalls = new Stalls(this.street);
    this.shelter = new Shelter(this.street);
    this.workers = new Workers(this.street);
    this.arrivals = new Arrivals(this.street, this.strolling, this.bands, this.stalls);
  }

  /** Kenalkan warga dengan kotanya: tujuan, zebra cross, dan tempat orang bekerja. */
  settle(file: GraphFile): void {
    this.arrivals.places = file.places.map(([kind, name, x, z]) => ({ kind, name, x: x / 100, z: z / 100 }));
    this.arrivals.crossings = crossingPlaces(this.net, this.graph.edges, file.crossings.map(([edge, s]) => ({ edge, s: s / 100 })));
    this.jobs = workplaces(file, this.graph, this.net, this.arrivals.places);
  }

  get list(): Mind[] {
    return this.street.list;
  }

  /** Kejadian sejak terakhir dibaca; pembacanya mengosongkan. */
  get events(): PeopleEvent[] {
    return this.street.events;
  }

  /** Banyaknya model warga yang sudah dimuat. */
  get looks(): number {
    return this.arrivals.looks;
  }

  set looks(count: number) {
    this.arrivals.looks = count;
  }

  /** Model yang punya gerak duduk. */
  get sitters(): number[] {
    return this.arrivals.sitters;
  }

  /** Jam dan hujan, yang menentukan urusan orang di jalan. */
  get moment(): Moment | null {
    return this.arrivals.moment;
  }

  set moment(moment: Moment | null) {
    this.arrivals.moment = moment;
  }

  /** Bangunan yang pantas dipotret. */
  set sights(sights: readonly { x: number; z: number }[]) {
    this.strolling.sights = sights;
  }

  clear(): void {
    while (this.list.length) this.remove(this.list.length - 1);
    this.events.length = 0;
    this.stalls.clear();
  }

  private readonly remove = (i: number): void => {
    const c = this.list[i];
    c.fall?.free();
    this.bands.leave(c);
    this.list.splice(i, 1);
  };

  /** Badan yang sedang jatuh ikut dalam langkah fisika; `cars` hanya dihitung bila ada yang sedang tergeletak. */
  beforeStep(dt: number, cars: () => CarThreat[]): void {
    this.upset.beforeStep(dt, cars);
  }

  afterStep(dt: number): void {
    this.upset.afterStep(dt);
  }

  /** Orang yang berada di jalan, karena menyeberang atau suatu kejadian; pengendara harus berhenti untuk mereka. */
  strays(): { x: number; z: number }[] {
    return [...this.list.filter((c) => c.astray), ...this.crossings.path(this.list)];
  }

  /**
   * Penumpang di titik ini, menghadap `face`. Ia tidak ikut berganti seperti
   * warga lain sampai `release` atau `dismiss` dipanggil.
   */
  welcome(x: number, z: number, face: number, look?: number): Citizen | null {
    return this.arrivals.guest(x, z, face, look);
  }

  /** Suruh penumpang berjalan ke titik ini. Mengembalikan sisa jaraknya. */
  escort(guest: Citizen, x: number, z: number): number {
    (guest as Mind).goal = { x, z };
    return Math.hypot(guest.x - x, guest.z - z);
  }

  /** Penumpang kembali menjadi warga biasa dan melanjutkan jalannya. */
  release(guest: Citizen): void {
    const c = guest as Mind;
    c.state = "walk";
    c.goal = null;
    c.timer = 20 + this.street.random() * 30;
  }

  dismiss(guest: Citizen): void {
    const i = this.list.indexOf(guest as Mind);
    if (i >= 0) this.remove(i);
  }

  update(dt: number, focus: CrowdFocus): void {
    const { street, list } = this;
    street.time += dt;
    for (let i = list.length - 1; i >= 0; i--) {
      const c = list[i];
      if (c.state === "guest") continue;
      if (Math.hypot(c.x - focus.x, c.z - focus.z) > FORGET || !street.ready(c.x, c.z)) this.remove(i);
      // Yang sudah sampai di tujuannya masuk ke gedung selagi tidak dilihat.
      else if (c.arrived && c.state === "shelter" && c.speed < 0.1 && !visible(focus, c.x, c.z)) this.remove(i);
    }
    this.employ(dt, focus);
    let residents = 0;
    for (const c of list) if (c.state !== "guest" && !c.post) residents++;
    for (let i = list.length - 1; residents > this.target && i >= 0; i--) {
      const c = list[i];
      if (c.state === "guest" || c.post || UPSET.has(c.state)) continue;
      // Yang berlebih pergi selagi tidak dilihat; tanpa warga sama sekali jalannya langsung kosong.
      if (this.target > 0 && visible(focus, c.x, c.z)) continue;
      this.remove(i);
      residents--;
    }
    this.spawnWait -= dt;
    if (this.looks > 0 && residents < this.target && this.spawnWait <= 0) this.spawnWait = this.arrivals.spawn(focus, this.target - residents) ? 0.12 : 0.04;
    const { player } = focus;
    const pace = player && this.lastPlayer && dt > 0 ? Math.hypot(player.x - this.lastPlayer.x, player.z - this.lastPlayer.z) / dt : 0;
    this.lastPlayer = player && { x: player.x, z: player.z };
    street.cars = [focus.car, ...(focus.loose ?? [])];
    this.parkedWait -= dt;
    if (this.parkedWait <= 0) {
      this.parkedWait = 0.3;
      street.parked = focus.parked?.() ?? [];
    }
    this.crossings.frame();
    this.stalls.update(dt);
    for (const c of list) this.step(c, dt, focus, pace);
  }

  /** Isi gerobak, bangku, dan tempat kerja di sekitar pemain. */
  private employ(dt: number, focus: CrowdFocus): void {
    this.dutyWait -= dt;
    if (this.dutyWait <= 0) {
      this.dutyWait = DUTY.every;
      this.duty = this.moment && this.staff > 0 ? onDuty(this.jobs, focus.x, focus.z, DUTY.range, this.staff, this.moment) : [];
    }
    this.arrivals.keepPosts(this.duty.length ? [...this.posts, ...this.duty] : this.posts, focus, this.remove);
  }

  private step(c: Mind, dt: number, focus: CrowdFocus, playerPace: number): void {
    const { street, upset } = this;
    const { random } = street;
    c.timer -= dt;
    c.aloof -= dt;
    c.rush -= dt;
    c.limp = Math.max(0, c.limp - dt / 45);
    if (c.fall) {
      upset.recover(c, dt, focus);
      return;
    }
    upset.watchCar(c, focus.car);
    for (const car of focus.loose ?? []) upset.watchCar(c, car);
    this.weather(c);
    let want = 0;
    let face = c.yaw;
    switch (c.state) {
      case "walk":
        [face, want] = this.walk(c, dt, focus);
        break;
      case "stand":
        this.bands.converse(c, dt);
        if (c.goal) {
          face = Math.atan2(c.goal.x - c.x, c.goal.z - c.z);
          want = 1;
          if (Math.hypot(c.goal.x - c.x, c.goal.z - c.z) < 0.25) c.goal = null;
          else if (c.timer > 0) break;
        }
        face = c.face;
        if (c.timer <= 0) {
          c.goal = null;
          this.hangUp(c);
          street.resume(c, 20 + random() * 40);
        } else if (!c.phone && !c.gesture && !c.act && !c.band && random() < dt * 0.09) c.gesture = random() < 0.7 ? "look" : "shrug";
        break;
      case "talk":
        face = c.face;
        if (c.timer <= 0) street.resume(c, 25 + random() * 30);
        break;
      case "chat": {
        const o = c.partner;
        // Disela pemain bukan alasan pergi; ia menunggu temannya selesai bicara.
        if (!o || c.timer <= 0 || (o.state !== "chat" && o.state !== "talk") || !this.list.includes(o)) {
          c.partner = null;
          street.resume(c, 20 + random() * 40);
          break;
        }
        face = Math.atan2(o.x - c.x, o.z - c.z);
        c.act = null;
        if (Math.hypot(o.x - c.x, o.z - c.z) > CHAT + 0.25) want = 0.7;
        else this.strolling.gossip(c, o, dt);
        break;
      }
      case "post": {
        // Kembali ke tempatnya bila tadi menghindar atau terdorong.
        const { x, z, yaw, seat } = c.post!;
        const off = Math.hypot(x - c.x, z - c.z);
        c.seated = seat && off < 0.3;
        if (off > (c.seated ? 0.3 : 0.4)) {
          face = Math.atan2(x - c.x, z - c.z);
          want = 1.2;
          c.act = null;
          c.sign = null;
          break;
        }
        const busy = this.workers.work(c, dt, focus);
        face = c.sign ? c.face : c.partner && !c.seated && busy ? Math.atan2(c.partner.x - c.x, c.partner.z - c.z) : yaw;
        if (busy) break;
        if (c.post!.idle) this.strolling.linger(c, dt);
        else if (!c.seated && !c.gesture && random() < dt * 0.12) c.gesture = random() < 0.6 ? "listen" : "look";
        break;
      }
      case "queue":
        [face, want] = this.stalls.wait(c);
        if (want === 0) this.strolling.await(c, dt);
        break;
      case "shelter":
        [face, want] = this.shelter.step(c, this.moment);
        if (want === 0) this.strolling.await(c, dt);
        break;
      case "cross":
        [face, want] = this.crossings.step(c, dt, focus);
        break;
      case "guest":
        if (c.goal && Math.hypot(c.goal.x - c.x, c.goal.z - c.z) > 0.25) {
          face = Math.atan2(c.goal.x - c.x, c.goal.z - c.z);
          want = 1.9;
          break;
        }
        face = c.face;
        // Melambai saat jemputannya mendekat.
        if (c.timer <= 0 && !c.gesture && Math.hypot(focus.x - c.x, focus.z - c.z) < 55) {
          c.gesture = "wave";
          c.timer = 5;
        }
        break;
      case "dodge":
        c.flinch -= dt;
        if (c.flinch > 0) break;
        face = Math.atan2(c.away.x, c.away.z);
        want = 3.4;
        if (c.timer > 0) break;
        if (c.grudge) upset.provoke(c, c.grudge, 8 + random() * 4);
        else if (c.scare > 5 && random() < 0.6) upset.provoke(c, "close", 4 + random() * 3);
        else {
          c.state = "stand";
          c.timer = 3.5;
          c.face = Math.atan2(focus.car.x - c.x, focus.car.z - c.z);
          c.gesture = "shrug";
        }
        break;
      case "stagger":
        // Terhuyung mundur sambil tetap menghadap yang menyenggol.
        c.x += c.away.x * Math.max(0, c.timer) * 2.6 * dt;
        c.z += c.away.z * Math.max(0, c.timer) * 2.6 * dt;
        face = Math.atan2(-c.away.x, -c.away.z);
        if (c.timer <= 0) upset.provoke(c, c.why, c.why === "bump" ? 2.6 : 5 + random() * 3);
        break;
      case "rant":
        [face, want] = upset.rant(c, dt, focus);
        break;
      case "watch": {
        const off = Math.hypot(c.target.x - c.x, c.target.z - c.z);
        face = upset.toward(c, c.target);
        if (off > WATCH_FROM + (c.id % 4) * 0.8 && !street.obstacle(c.x, c.z, Math.sin(face), Math.cos(face), 0.9)) want = 1.5;
        else if (!c.phone && c.id % 5 < 3) c.phone = "photo";
        if (c.timer <= 0) street.resume(c, 20 + random() * 30);
        break;
      }
      case "return": {
        const { errand } = c;
        const off = errand ? Math.hypot(errand.x - c.x, errand.z - c.z) : 0;
        if (!errand || errand.lost || off < 0.55 || c.timer <= 0) {
          if (errand) errand.done = true;
          c.errand = null;
          street.resume(c, 20 + random() * 30);
          break;
        }
        face = upset.toward(c, errand);
        want = 1.7;
      }
    }
    if (c.limp > 0.3) want = Math.min(want, 2.4) * (1 - c.limp * 0.35);
    const turn = wrapAngle(face - c.yaw);
    const startled = c.state === "dodge";
    c.spin = swivel(c.spin, turn, dt, startled ? TURN.startled : TURN.calm, startled ? TURN.jump : TURN.push);
    c.yaw = wrapAngle(c.yaw + c.spin * dt);
    c.turn = turn - c.spin * dt;
    // Berbalik arah dilakukan di tempat, baru melangkah lagi.
    if (Math.abs(turn) > 1.2 && !startled) want = 0;
    c.speed += (want - c.speed) * (1 - Math.exp(-(c.state === "dodge" ? 12 : 5) * dt));
    if (c.speed < 0.02) c.speed = 0;
    let mx = Math.sin(c.yaw) * c.speed * dt;
    let mz = Math.cos(c.yaw) * c.speed * dt;
    if (c.state === "dodge" && street.obstacle(c.x, c.z, Math.sin(c.yaw), Math.cos(c.yaw), 0.5)) mx = mz = c.speed = 0;
    c.x += mx;
    c.z += mz;
    if (focus.player) upset.giveWay(c, focus.player, playerPace);
    upset.meetCar(c, focus.car);
    for (const car of focus.loose ?? []) upset.meetCar(c, car);
    if (c.fall) return;
    c.check -= dt;
    if (c.check <= 0) {
      c.check = CHECK;
      c.floor = street.ground(c.x, c.z, c.y);
      if (c.state === "walk") this.strolling.lookAhead(c);
    }
    c.y += (c.floor - c.y) * (1 - Math.exp(-12 * dt));
    this.watch(c, dt, focus);
  }

  /** Berjalan menyusuri trotoar menurut perjalanannya. Mengembalikan arah hadap dan laju yang diinginkan. */
  private walk(c: Mind, dt: number, focus: CrowdFocus): [number, number] {
    const { net, random } = this.street;
    const next = c.way[0];
    if (next) {
      const here = c.spot.edge === next.spot.edge && c.spot.dir === next.spot.dir && c.spot.side === next.spot.side;
      if (here && c.spot.s >= Math.min(next.spot.s, net.length(c.spot.edge) - c.corner.cut - 0.3)) {
        c.way.shift();
        if (next.over) this.crossings.begin(c, next);
        else this.arrive(c);
        return [c.yaw, c.speed];
      }
    }
    this.bands.converse(c, dt);
    const leads = this.bands.leads(c);
    const target = this.strolling.follow(c, dt);
    const face = Math.atan2(target.x - c.x, target.z - c.z);
    const pace = c.rush > 0 ? Math.max(2.3, c.pace * 1.5) : c.pace;
    const want = this.bands.keep(c, pace) * this.strolling.courtesy(c, focus, dt);
    if ((c.state as Mind["state"]) !== "walk" || !leads) return [face, want];
    if (c.check <= dt) this.wander(c);
    if (c.timer <= 0) this.pause(c);
    else if (!c.band && c.check <= dt && this.moment && random() < 0.012) {
      const stall = this.stalls.tempting(c);
      if (stall) this.stalls.join(c, stall);
    }
    return [face, want];
  }

  /** Yang berjalan santai kadang menyeberang di zebra cross yang dilewatinya, beserta rombongannya. */
  private wander(c: Mind): void {
    const { spot } = c;
    if (c.way.length || c.errands?.purpose === "sweep") return;
    const total = this.street.net.length(spot.edge);
    for (const at of this.arrivals.crossings.get(spot.edge.id) ?? []) {
      const s = spot.dir > 0 ? at : total - at;
      // Diputuskan sekali, beberapa langkah sebelum sampai.
      if (s < spot.s + 2.5 || s >= spot.s + 2.5 + Math.max(0.25, c.speed) * CHECK || this.street.random() > 0.45) continue;
      const over: SidewalkSpot = { ...spot, side: -spot.side as 1 | -1, s };
      for (const o of c.band?.members ?? [c]) if (o === c || o.spot.edge === spot.edge) o.way = [{ spot: { ...spot, s }, over: { ...over } }];
      return;
    }
  }

  /** Berhenti di jalan; rombongan berhenti bersama, kadang untuk berfoto. */
  private pause(c: Mind): void {
    // Di mulut jalan orang terus berjalan; berhentinya setelah kembali di trotoar.
    if (this.street.net.astride(c.x, c.z, c.spot.edge)) {
      c.timer = 1.5;
      return;
    }
    if (!c.band) {
      this.strolling.rest(c);
      return;
    }
    const { random } = this.street;
    const sight = this.strolling.sight(c);
    if (sight && random() < 0.6 && this.bands.pose(c, sight, 13 + random() * 6)) return;
    this.bands.pause(c, 9 + random() * 14);
  }

  /** Sampai di tujuan: menuju pintunya di sisi gedung, lalu masuk selagi tidak dilihat. */
  private arrive(c: Mind): void {
    c.way = [];
    c.arrived = true;
    if (this.shelter.doorstep(c)) return;
    c.arrived = false;
    c.errands = null;
    this.pause(c);
  }

  /** Payung dibuka dan ditutup menurut hujan; yang tidak punya mencari tempat berteduh. */
  private weather(c: Mind): void {
    const wet = !!this.moment && this.moment.rain > WET;
    const role = c.post?.role;
    c.brolly = wet && !c.seated && !c.fall && (c.post ? role === "guard" || role === "parking" || role === "ojek" : owns(c.id) && !UPSET.has(c.state) && c.state !== "dodge");
    if (!wet || c.brolly || c.post || c.arrived || c.rush > 0) return;
    if (c.state === "stand" || c.state === "queue") {
      if (c.queue) this.stalls.quit(c);
      this.hangUp(c);
      this.street.resume(c, 60);
    } else if (c.state === "walk" && !this.shelter.seek(c)) c.rush = 3;
  }

  /** Telepon selesai: ponselnya disimpan. */
  private hangUp(c: Mind): void {
    if (c.act === "call" && c.carry === "phone") c.carry = null;
  }

  /** Ke mana warga ini memandang: lawan bicara, mobil yang mengagetkan, atau pejalan yang lewat. */
  private watch(c: Mind, dt: number, focus: CrowdFocus): void {
    const { player, car } = focus;
    c.bored -= dt;
    c.glance -= dt;
    const aim = (x: number, y: number, z: number) => {
      c.sight.x = x;
      c.sight.y = y;
      c.sight.z = z;
      c.gaze = c.sight;
    };
    if (c.state === "cross") return;
    if (c.state === "rant" || c.state === "watch" || c.state === "stagger" || c.sign) aim(c.target.x, c.target.y, c.target.z);
    else if (c.state === "talk" && player) aim(player.x, c.floor + EYES.stand, player.z);
    else if (c.state === "guest") c.gaze = null;
    else if (c.state === "dodge" || (c.state === "stand" && c.gesture === "shrug")) aim(car.x, c.floor + 1, car.z);
    else if (c.glance > 0) return;
    else {
      c.gaze = null;
      const friend = c.partner ?? this.bands.company(c) ?? (c.queue?.place === 0 ? c.queue.stall.seller : null);
      if (c.phone === "scroll") aim(c.x + Math.sin(c.yaw) * 0.42, c.floor + (c.seated ? 0.85 : 1.15), c.z + Math.cos(c.yaw) * 0.42);
      else if (friend) aim(friend.x, friend.floor + (friend.seated ? EYES.sit : EYES.stand), friend.z);
      if (!player || c.bored > 0 || c.phone === "photo") return;
      const dx = player.x - c.x;
      const dz = player.z - c.z;
      const d = Math.hypot(dx, dz);
      // Hanya yang datang dari depan atau samping; orang tidak melihat ke belakang.
      if (d > GLANCE || dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw) < d * 0.1) return;
      aim(player.x, c.floor + EYES.stand, player.z);
      c.glance = 1.2 + this.street.random() * 1.8;
      c.bored = c.glance + 5 + this.street.random() * 8;
    }
  }

  /** Suara keras di titik ini: warga di sekitarnya menoleh, dan yang di dekatnya menepi atau bergegas. */
  notice(x: number, y: number, z: number, range: number): void {
    for (const c of this.list) {
      const far = Math.hypot(c.x - x, c.z - z);
      if (c.state === "guest" || c.state === "talk" || UPSET.has(c.state) || far > range) continue;
      c.sight = { x, y, z };
      c.gaze = c.sight;
      c.glance = 1.6 + this.street.random() * 1.2;
      if (c.state === "cross" && c.cross?.out) c.rush = 4;
      else if (c.state === "walk" && far < STARTLED) {
        c.rush = 1.2 + this.street.random();
        // Menjauhi aspal, ke arah gedung.
        const [, wide] = this.net.lateral(c.spot.edge);
        c.shift = Math.max(c.shift, Math.min(0.6, wide + 0.3 - c.lateral));
      }
      // Yang membelakangi sumber suara menengok sekelilingnya.
      if (!c.gesture && (x - c.x) * Math.sin(c.yaw) + (z - c.z) * Math.cos(c.yaw) < 0) c.gesture = "look";
    }
  }

  /**
   * Pengemudi yang turun dari kendaraannya, atau pengendara yang terlempar dari
   * motor bila `shove` diisi. Ia marah, lalu kembali ke `errand`.
   */
  alight(x: number, z: number, yaw: number, look: number, why: Grievance, errand: Errand, shove?: { vx: number; vy: number; vz: number; y: number }): Citizen | null {
    const c = this.looks > look ? this.arrivals.guest(x, z, yaw, look) : null;
    if (!c) return null;
    c.errand = errand;
    c.astray = true;
    if (shove) {
      c.y += shove.y;
      this.upset.throw(c, shove.vx, shove.vy, shove.vz, 1.1, true);
      c.why = why;
      this.upset.gather(c);
    } else {
      this.upset.provoke(c, why, 12 + this.street.random() * 4);
      c.inspect = 2.6;
      c.hush = 1.2;
    }
    return c;
  }

  /** Lapak di titik ini diterjang: pemiliknya, atau orang terdekat, marah dan mengejar. */
  wreck(x: number, z: number, range: number): Citizen | null {
    return this.upset.wreck(x, z, range);
  }

  /** Pemain minta maaf: marahnya reda. Mengembalikan jawabannya. */
  calm(citizen: Citizen, seconds: number): Line {
    return this.upset.calm(citizen, seconds);
  }

  /** Warga ini bisa disapa sekarang. Yang marah masih bisa dimintai maaf; yang sedang menyeberang dibiarkan lewat. */
  open({ state }: Citizen): boolean {
    return state !== "dodge" && state !== "talk" && state !== "guest" && state !== "cross" && (!UPSET.has(state) || state === "rant");
  }

  /** Warga terdekat yang bisa disapa dari posisi dan arah hadap ini. */
  nearby(x: number, z: number, yaw: number): Citizen | null {
    let best: Citizen | null = null;
    let score = TALK_RANGE;
    for (const c of this.list) {
      if (!this.open(c)) continue;
      const dx = c.x - x;
      const dz = c.z - z;
      const d = Math.hypot(dx, dz);
      const facing = d < 0.01 ? 1 : (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d;
      if (d - facing * 0.4 < score && facing > -0.2) {
        score = d - facing * 0.4;
        best = c;
      }
    }
    return best;
  }

  /** Yang pantas dipandang pemain: lawan bicaranya, atau warga yang bisa disapa. */
  companion(x: number, z: number, yaw: number): Citizen | null {
    return this.list.find((c) => c.state === "talk" && Math.hypot(c.x - x, c.z - z) < TALK_RANGE + 0.6) ?? this.nearby(x, z, yaw);
  }

  greet(citizen: Citizen, from: { x: number; z: number }, seconds: number): void {
    const c = citizen as Mind;
    this.hangUp(c);
    c.state = "talk";
    c.phone = null;
    c.act = null;
    c.sign = null;
    c.goal = null;
    c.timer = seconds;
    // Yang duduk cukup menoleh.
    c.face = c.seated ? c.yaw : Math.atan2(from.x - c.x, from.z - c.z);
    if (!c.seated) c.gesture = this.street.random() < 0.65 ? "wave" : "listen";
  }
}
