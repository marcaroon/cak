import type RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { formatRupiah, formatStars } from "@/lib/format";
import { notify, notifyJob, useGame, type GameMode, type JobHud, type Prompt, type Speech } from "@/stores/gameStore";
import { useSettings, type CameraDistance } from "@/stores/settingsStore";
import { GameAudio } from "../audio/GameAudio";
import { Environment } from "../env/Environment";
import { clockText } from "../env/solar";
import type { WorldMap } from "../geo/mapSource";
import type { RouteData } from "../geo/mapTypes";
import { Navigator } from "../geo/Navigator";
import { RoadGraph, type RoadPose } from "../geo/roadGraph";
import { Jobs, type JobEvent } from "../jobs/Jobs";
import { addTrip } from "../jobs/ledger";
import { boardingLine, farewell, LEFT_EARLY, SHAKEN, shortName } from "../jobs/lines";
import type { Autopilot } from "../modes/Autopilot";
import { GhostPlayer, GhostRecorder } from "../modes/ghost";
import { LocalRecordStore, recordKey, type RecordStore, type TrialRecord } from "../modes/records";
import { RouteTracker, type RouteProgress } from "../modes/RouteTracker";
import { TimeTrial, type TrialEvent } from "../modes/TimeTrial";
import { pickLine, PLACES, type Line } from "../people/dialog";
import { Acts } from "../people/acts/Acts";
import { FootCamera } from "../people/FootCamera";
import { OnFoot, REACH } from "../people/OnFoot";
import { Pedestrians, TALK_RANGE, type CarThreat, type Citizen } from "../people/Pedestrians";
import type { WalkInput } from "../people/Walker";
import { STAFF } from "../people/workplaces";
import { roadside } from "../progress/roadside";
import { isVehicle, PAINTS, payRepair, purchase, readWallet, rememberDelivery, VEHICLES, type Item, type PurchaseKind } from "../progress/wallet";
import { saveBodywork } from "../progress/bodywork";
import { FLEET, isDrivable } from "../traffic/fleet";
import { Signals } from "../traffic/Signals";
import { Traffic, type Actor, type TrafficFocus } from "../traffic/Traffic";
import { ChaseCamera, headingOf } from "../vehicle/ChaseCamera";
import { FIXED_DT, type VehicleKind } from "../vehicle/config";
import { NEUTRAL_INPUT, type DriverInput } from "../vehicle/driverInput";
import { SafeSpot } from "../vehicle/SafeSpot";
import { Garage, type Ride } from "../vehicle/Garage";
import type { VehicleSim, Pose } from "../vehicle/VehicleSim";
import type { Showroom } from "../view/Showroom";
import type { ChunkStreamer } from "../world/ChunkStreamer";
import { Aftermath } from "./Aftermath";
import { distanceToBoundary } from "./boundary";
import { WALL_GROUPS } from "./collisionGroups";
import { FixedStepper } from "./FixedStepper";
import { InputManager, type GameAction } from "./InputManager";

const COUNTDOWN_SECONDS = 3;
const HUD_INTERVAL = 0.1;
const STREET_INTERVAL = 0.25;
/** Lama terbalik sebelum mobil dikembalikan otomatis di Jelajah Bebas. */
const FLIP_SECONDS = 2.5;
const WRONG_WAY_SECONDS = 1.6;
/** Lama kamera meluncur antara sudut mobil dan sudut bahu. */
const CAMERA_BLEND = 1.1;
const TALK_SECONDS = 4.6;
const REPLY_SECONDS = 8;
/** Lama tiap potongan keterangan gedung. */
const PLACE_SECONDS = 5.2;
/** Jarak dari dinding gedung terkenal agar keterangannya bisa dibaca. */
const PLACE_RANGE = 11;

/** Posisi pemain di peta, baik di mobil maupun berjalan kaki. */
export interface Viewer {
  x: number;
  y: number;
  z: number;
  /** Arah hadap dan arah pandang kamera, radian. */
  yaw: number;
  view: number;
}

export interface SessionOptions {
  rapier: typeof RAPIER;
  world: RAPIER.World;
  stepWorld: (dt: number) => void;
  map: WorldMap;
  streamer: ChunkStreamer;
  mode: GameMode;
  records?: RecordStore;
  /** Kotak batas gedung yang punya keterangan. */
  places?: { id: string; box: THREE.Box3 }[];
  random?: () => number;
  clock?: () => number;
}

/**
 * Satu sesi permainan. Kelas ini memegang seluruh keadaan per frame dan hanya
 * mengirim ringkasan ke store React beberapa kali per detik.
 */
export class GameSession {
  readonly garage: Garage;
  paint = PAINTS[readWallet().paint].color;
  readonly graph: RoadGraph;
  readonly signals: Signals;
  /** Kendaraan warga; jalan ditutup untuk mereka selama Kejar Waktu. */
  readonly traffic: Traffic | null;
  /** Pesanan makanan dan penumpang; hanya di Jelajah Bebas. */
  readonly jobs: Jobs | null;
  /** Wajah penumpang yang sedang diantar; dipakai penampil. */
  passenger: number | null = null;
  /** Jenis kendaraan yang model detailnya sudah siap untuk dinaiki. */
  readonly available = new Set<VehicleKind>();
  /** Waktu dan cuaca; Kejar Waktu selalu di jalan kering. */
  readonly env: Environment;
  /** Jumlah warga yang diinginkan saat ramai. */
  citizens = 0;
  /** Penjual dan pembeli kaki lima terbanyak di sekitar pemain. */
  keepers = 0;
  readonly input = new InputManager();
  readonly audio = new GameAudio();
  readonly camera: ChaseCamera;
  readonly footCamera: FootCamera;
  readonly player: OnFoot;
  readonly people: Pedestrians;
  /** Duduk, jajan, bersandar, ponsel, menumpang, dan basket. */
  readonly acts: Acts;
  /** Akibat benturan: orang jatuh, sopir turun, penyok, dan umpatan. */
  readonly aftermath: Aftermath;
  readonly viewer: Viewer = { x: 0, y: 0, z: 0, yaw: 0, view: 0 };
  /** Arah warga yang baru disapa; penampil membalas lambaian lalu mengosongkannya. */
  greeting: number | null = null;
  /** Kamera menu Karakter dan Garasi; dipasang oleh penampil. */
  showroom: Showroom | null = null;
  /** Kanvas permainan, untuk mengunci kursor saat berjalan kaki. */
  surface: HTMLElement | null = null;
  readonly route: RouteData;
  readonly tracker: RouteTracker;
  readonly trial: TimeTrial | null;
  /** Pose mobil hasil interpolasi untuk frame ini. */
  readonly pose: Pose = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
  readonly ghostPose: Pose = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
  ghostVisible = false;
  progress: RouteProgress | null = null;
  best: TrialRecord | null = null;
  /** Pengganti masukan pemain untuk pengujian otomatis. */
  autopilot: Autopilot | null = null;
  /** Bertambah setiap mobil dipindahkan; dipakai efek visual untuk menghapus jejak. */
  teleports = 0;

  /** Posisi waktu frame ini di antara dua langkah fisika. */
  alpha = 1;

  private readonly stepper = new FixedStepper(FIXED_DT);
  private readonly driver: DriverInput = { ...NEUTRAL_INPUT };
  private readonly safe: SafeSpot;
  private readonly recorder = new GhostRecorder();
  private readonly records: RecordStore;
  private readonly key: string;
  private ghost: GhostPlayer | null = null;
  private countdown = 0;
  private hudWait = 0;
  private streetWait = 0;
  private flipped = 0;
  private wrongWay = 0;
  private lastSplit: number | null = null;
  private impact = 0;
  private readonly walk: WalkInput = { x: 0, y: 0, run: false, jump: false };
  private readonly shot = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), fov: 58, time: CAMERA_BLEND };
  private cutTo: "car" | "foot" = "car";
  private stepped = 0;
  private doorWasOpen = false;
  private talks = 0;
  private speaker: Citizen | null = null;
  private onReply: ((index: number) => void) | null = null;
  private glide: boolean | null = null;
  private speechId = 0;
  private speechLeft = 0;
  /** Potongan keterangan yang menunggu giliran. */
  private pages: string[] = [];
  private resumeTo: "countdown" | "driving" = "driving";
  private readonly detach: () => void;
  private readonly poles: RAPIER.Collider[];
  /** Jumlah kendaraan warga yang diinginkan; berlaku sesudah modelnya dimuat. */
  private density = 0;
  /** Penumpang yang menunggu di trotoar. */
  private guest: Citizen | null = null;
  private guestTries = 0;
  private rides = 0;
  private vendor: { x: number; z: number } | null = null;
  private vendorWait = 0;
  private readonly silent: never[] = [];
  private readonly around: TrafficFocus = { x: 0, z: 0, viewX: 0, viewZ: 1, cars: [], foot: null };

  constructor(private readonly options: SessionOptions) {
    const { map, rapier, world, mode } = options;
    this.records = options.records ?? new LocalRecordStore();
    this.graph = new RoadGraph(map.graph);
    this.garage = new Garage(rapier, world);
    this.env = new Environment(mode === "trial", options.clock, options.random);
    this.syncEnvironment();
    this.signals = new Signals(map.graph.signals);
    this.traffic = mode === "trial" ? null : new Traffic({ rapier, world, graph: this.graph, file: map.graph, signals: this.signals, boundary: map.manifest.boundary, ready: (x, z) => options.streamer.solid(x, z), random: options.random });
    if (this.traffic) this.traffic.target = 0;
    const navigator = this.traffic && new Navigator(this.traffic.net);
    const hub = navigator?.locate(map.manifest.spawn.x, map.manifest.spawn.z);
    const reachable = navigator && hub ? navigator.connected(hub) : () => false;
    this.jobs = navigator && new Jobs(
      navigator,
      map.graph.places.map(([kind, name, x, z]) => ({ kind, name, x: x / 100, z: z / 100 })),
      (s) => s.edge.core && distanceToBoundary(map.manifest.boundary, s.x, s.z) > 30 && reachable(s),
      (e) => this.onJob(e),
      options.random,
    );
    this.poles = this.signals.heads.map((h) => {
      const p = this.signals.pole(h, this.graph.edges[h.edge].width);
      return world.createCollider(rapier.ColliderDesc.cylinder(3, 0.11).setTranslation(p.x, 3, p.z).setCollisionGroups(WALL_GROUPS));
    });
    this.camera = new ChaseCamera(rapier, world);
    this.footCamera = new FootCamera(rapier, world);
    this.camera.preset = this.footCamera.preset = useSettings.getState().camera;
    this.player = new OnFoot(rapier, world, this.car);
    this.people = new Pedestrians(rapier, world, this.graph, (x, z) => options.streamer.solid(x, z), options.random);
    this.people.sights = [...Object.values(map.manifest.landmarks), ...Object.values(map.manifest.facades), ...Object.values(map.manifest.icons)].map(([x, z]) => ({ x, z }));
    this.people.settle(map.graph);
    this.acts = new Acts(this, options);
    this.aftermath = new Aftermath(this);
    this.route = map.routes[0];
    this.tracker = new RouteTracker(this.route);
    this.trial = mode === "trial" ? new TimeTrial(this.route) : null;
    this.key = recordKey(this.route.id, map.manifest.version);
    this.safe = new SafeSpot(this.graph, this.startPose);
    this.input.onAction = (a) => this.act(a);
    this.input.onFirstInput = () => this.audio.unlock();
    this.input.onRelease = () => this.pause();
    this.detach = this.input.attach(window);
    this.syncAudio();
    if (this.trial) this.loadBest();
    this.placeAtStart();
  }

  /** Kendaraan yang sedang atau terakhir dikendarai pemain. */
  get car(): VehicleSim {
    return this.garage.active.sim;
  }

  get world(): RAPIER.World {
    return this.options.world;
  }

  get mode(): GameMode {
    return this.options.mode;
  }

  get startPose(): RoadPose {
    const { spawn } = this.options.map.manifest;
    const gate = this.trial ? this.route.start : spawn;
    return this.graph.poseOnRoad(gate.x, gate.z, gate) ?? gate;
  }

  dispose(): void {
    this.detach();
    this.audio.dispose();
    this.acts.dispose();
    this.player.dispose();
    this.traffic?.dispose();
    this.garage.dispose();
    for (const pole of this.poles) this.options.world.removeCollider(pole, false);
  }

  /** Dipanggil saat model armada siap, dan setiap kali kualitas grafis berubah. */
  openStreets(count: number, parking: { range: number; count: number }): void {
    if (!this.traffic) return;
    const first = this.density === 0;
    this.density = count;
    this.populate();
    this.traffic.parking = parking;
    if (first && useGame.getState().phase !== "loading") this.traffic.fill(this.focus());
  }

  private focus(): TrafficFocus {
    const { around, viewer, player } = this;
    around.x = viewer.x;
    around.z = viewer.z;
    around.viewX = Math.sin(viewer.view);
    around.viewZ = Math.cos(viewer.view);
    around.foot = player.walking ? player.walker.current : null;
    around.crowd = this.people.strays();
    around.cars = this.garage.rides.map(({ sim }) => {
      const v = sim.body.linvel();
      return { x: sim.current.x, z: sim.current.z, yaw: headingOf(sim.current), vx: v.x, vz: v.z, size: sim.spec.size };
    });
    return around;
  }

  private loadBest(): void {
    this.best = this.records.best(this.key);
    this.ghost = null;
    void this.records.ghost(this.key).then((samples) => {
      if (samples) this.ghost = new GhostPlayer(samples);
    });
  }

  syncAudio(): void {
    const { volume, muted } = useSettings.getState();
    this.audio.setVolume(volume, muted);
  }

  syncEnvironment(): void {
    const { time, weather } = useSettings.getState();
    this.env.choose(time, weather);
  }

  /** Jalan lengang larut malam dan padat saat jam pulang; warga berteduh saat hujan. */
  private populate(): void {
    const { hour, sky } = this.env;
    const late = hour < 4.5 || hour >= 22.5;
    const rush = (hour >= 6 && hour < 8.5) || (hour >= 16 && hour < 19);
    if (this.traffic) this.traffic.target = Math.round(this.density * (late ? 0.4 : rush ? 1.12 : 0.92) * (1 - sky.rain * 0.18));
    const citizens = this.citizens * (late ? 0.4 : 1);
    this.people.moment = { hour, rain: sky.rain };
    this.people.staff = Math.round(this.keepers * STAFF);
    this.people.posts = this.options.streamer.postsNear(this.viewer.x, this.viewer.z, 64, { trade: Math.round(this.keepers * (late ? 0.5 : 1)), idle: Math.round(citizens * 0.4) }, sky.rain > 0.25).filter((p) => !this.acts.occupies(p.x, p.z));
    // Yang duduk dan menunggu termasuk jatah warga, jadi beban gambarnya tetap.
    this.people.target = Math.max(0, Math.round(citizens * (1 - Math.min(0.5, sky.rain * 0.8))) - this.people.posts.filter((p) => p.idle).length);
  }

  /** Dipanggil saat dunia di sekitar titik awal sudah siap. */
  begin(): void {
    // Navigasi dari halaman awal sudah membawa izin audio dari klik tombol.
    if (navigator.userActivation?.hasBeenActive) this.audio.unlock();
    this.restart();
  }

  /** Mulai dari titik awal: percobaan baru di Kejar Waktu, atau kembali ke Tunjungan. */
  restart(): void {
    this.hush();
    this.jobs?.stopWork();
    this.dropGuest();
    this.garage.reset();
    this.acts.reset();
    this.player.reset();
    this.player.choose(this.car);
    this.placeAtStart();
    if (this.traffic) {
      this.updateViewer();
      this.traffic.clear();
      this.traffic.fill(this.focus());
    }
    this.aftermath.reset();
    this.recorder.reset();
    this.progress = null;
    this.lastSplit = null;
    this.ghostVisible = false;
    useGame.setState({ result: null, alert: null, mapOpen: false, onFoot: false, prompts: [], speech: null, job: null, jobNote: null, countdown: this.trial ? COUNTDOWN_SECONDS : 0 });
    if (this.trial) {
      this.trial.state = "ready";
      this.trial.time = 0;
      this.trial.next = 0;
      this.countdown = COUNTDOWN_SECONDS;
      this.audio.chime("count");
      useGame.setState({ phase: "countdown" });
    } else useGame.setState({ phase: "driving" });
    this.publish();
  }

  private placeAtStart(): void {
    this.teleport(this.startPose);
    this.safe.reset(this.startPose);
  }

  private teleport(p: RoadPose): void {
    this.car.place(p.x, p.z, p.dx, p.dz);
    this.acts.reset();
    this.player.reset();
    this.input.uncapture();
    this.shot.time = CAMERA_BLEND;
    this.cutTo = "car";
    this.input.releaseAll();
    this.stepper.reset();
    this.flipped = this.wrongWay = this.impact = 0;
    this.teleports++;
    this.jobs?.jump();
    Object.assign(this.pose, this.car.current);
    this.camera.snap(this.pose, this.car.spec.camera);
  }

  /** Tombol R. Di Kejar Waktu, pemindahan mobil selalu mengulang percobaan. */
  recover(): void {
    if (this.trial) {
      this.restart();
      return;
    }
    if (!this.player.driving) {
      this.summonCar();
      return;
    }
    this.teleport(this.safe.recover());
    notify("Kembali ke jalan");
  }

  /** Pulihkan kendaraan terakhir di tepi jalan setelah modelnya siap. */
  modelReady(kind: VehicleKind): void {
    this.available.add(kind);
    useGame.setState((s) => ({ garageModels: { ...s.garageModels, [kind]: "ready" } }));
    const { delivered } = readWallet();
    if (delivered === kind) this.deliver(delivered, false);
  }

  buy(item: Item) {
    if (this.trial || (isVehicle(item) && !this.available.has(item))) return null;
    const wallet = purchase(item);
    if (wallet) this.paint = PAINTS[wallet.paint].color;
    return wallet;
  }

  /** Datangkan tanpa memindahkan pemain atau menggandakan unit yang sudah ada. */
  /** Kendaraan milik pemain yang bodinya penyok. */
  private get dented(): Ride[] {
    return this.garage.rides.filter((ride) => ride.seed === null && ride.damage.dents.length > 0);
  }

  /** Ongkos ketok magic untuk semua kendaraan sendiri; 0 bila mulus. */
  get repairCost(): number {
    return this.dented.reduce((sum, ride) => sum + ride.damage.cost, 0);
  }

  repair() {
    const wallet = payRepair(this.repairCost);
    if (!wallet) return null;
    for (const ride of this.dented) {
      ride.damage.repair();
      saveBodywork(ride.sim.spec.kind, []);
    }
    return wallet;
  }

  deliver(kind: PurchaseKind | "hatchback", remember = true): string {
    if (!this.traffic) return "Garasi hanya tersedia di Jelajah Bebas.";
    if (kind !== "hatchback" && (!this.available.has(kind) || !readWallet().paid[kind])) return "Kendaraan belum tersedia.";
    const { active } = this.garage;
    const current = active.seed === null && active.sim.spec.kind === kind;
    if (this.player.mode !== "foot" && (current || !this.player.driving)) return "Turun dulu untuk memindahkan kendaraan.";
    const spot = roadside(this, this.options, kind);
    if (!spot) return "Tepi jalan penuh. Coba lagi di tempat lain.";
    const ride = this.garage.owned(kind);
    ride.sim.place(spot.x, spot.z, spot.dx, spot.dz, spot.y);
    if (current) {
      Object.assign(this.pose, ride.sim.current);
      this.teleports++;
    }
    if (remember && !rememberDelivery(kind === "hatchback" ? null : kind)) return "Sudah di tepi jalan. Pilihan gagal disimpan.";
    const name = kind === "hatchback" ? ride.sim.spec.label : VEHICLES[kind].name;
    return `${name} sudah di tepi jalan, ${Math.round(spot.distance)} m di ${spot.direction}.`;
  }

  /** Saat berjalan kaki, R mendatangkan kendaraan terakhir ke jalan terdekat. */
  private summonCar(): void {
    if (!this.player.walking) return;
    const kind = this.car.spec.kind;
    if (this.garage.active.seed === null && (kind === "hatchback" || isVehicle(kind))) {
      notify(this.deliver(kind));
      return;
    }
    const { x, z } = this.player.walker.current;
    const view = this.footCamera.yaw;
    const ahead = { x: x + Math.sin(view) * 6, z: z + Math.cos(view) * 6, dx: Math.sin(view), dz: Math.cos(view) };
    const p = this.graph.poseOnRoad(ahead.x, ahead.z, ahead);
    if (!p) return;
    // Sisakan jarak supaya mobil tidak muncul di atas pemain.
    const near = Math.hypot(p.x - x, p.z - z) < 3.2;
    this.car.place(p.x + (near ? p.dx * 4 : 0), p.z + (near ? p.dz * 4 : 0), p.dx, p.dz);
    Object.assign(this.pose, this.car.current);
    this.teleports++;
    notify(this.garage.active === this.garage.own ? "Mobil sudah di jalan terdekat" : "Kendaraan sudah di jalan terdekat");
  }

  /** Tombol F: turun atau naik mobil. */
  private enterOrLeave(): void {
    if (this.trial) {
      notify("Selama Kejar Waktu, tetap di mobil dulu", "warn");
      return;
    }
    if (this.player.driving) {
      const reason = this.player.leave();
      if (reason) notify(reason, "warn");
      else if (this.surface) this.input.capture(this.surface);
      return;
    }
    if (!this.player.walking) return;
    if (this.player.mode === "foot" && this.acts.court?.holding) return;
    if (this.player.mode === "foot") {
      const next = this.within();
      if (next) this.choose(next);
      else if (this.player.distanceToCar < REACH && this.car.upright <= 0.7) notify("Mobil miring. Tekan R untuk mendatangkannya.", "warn");
    }
    if (this.player.board()) this.hush();
  }

  /** Kendaraan terdekat yang bisa dinaiki: milik sendiri, pinjaman, atau yang sedang parkir. */
  private within(): Ride | Actor | null {
    const { player } = this;
    if (player.mode !== "foot" || !player.walker.grounded) return null;
    let best: Ride | Actor | null = null;
    let least = REACH;
    for (const ride of this.garage.rides) {
      const d = player.distanceTo(ride.sim);
      if (ride.sim.upright <= 0.7 || d >= least) continue;
      least = d;
      best = ride;
    }
    const { x, z } = player.walker.current;
    // Jangkauan ke kendaraan parkir lebih pendek supaya mobil sendiri tetap didahulukan.
    const parked = this.traffic?.nearestParked(x, z, Math.min(least - 0.4, 2.2));
    return parked && isDrivable(parked.kind) && this.available.has(parked.kind) ? parked : best;
  }

  private choose(target: Ride | Actor): void {
    let ride = target as Ride;
    if (!("sim" in target)) {
      if (!isDrivable(target.kind)) return;
      this.traffic!.take(target);
      ride = this.garage.borrow(target.kind, target.current, target.yaw, target.seed);
      if (target.dent) ride.damage.keep(target.dent);
      notify(`${FLEET[target.kind].bike ? "Motor" : "Kendaraan"} dipinjam. Nanti tinggalkan saja di jalan.`);
    }
    if (ride === this.garage.active) return;
    this.garage.active = ride;
    this.player.choose(ride.sim);
    Object.assign(this.pose, ride.sim.current);
    this.teleports++;
  }

  // ------------------------------------------------------------ narik
  /** Tombol J: mulai atau berhenti menerima pesanan. */
  private toggleWork(): void {
    const { jobs } = this;
    if (!jobs) {
      notify("Pesanan hanya ada di Jelajah Bebas", "warn");
      return;
    }
    if (!jobs.on) {
      jobs.start();
      if (!this.player.driving) notifyJob("Naik kendaraan untuk menerima pesanan");
      return;
    }
    const aboard = this.passenger !== null;
    jobs.stopWork();
    if (aboard) this.alight();
    this.dropGuest();
    notifyJob("Berhenti narik");
  }

  private onJob(e: JobEvent): void {
    switch (e.type) {
      case "offer":
        this.guestTries = 0;
        this.audio.chime("order");
        break;
      case "arrived":
        break;
      case "loaded":
        this.audio.chime("checkpoint");
        if (e.job.kind === "food") break;
        this.passenger = this.guest?.look ?? 0;
        this.dropGuest();
        this.say(boardingLine(shortName(e.job.to.name), this.rides++), TALK_SECONDS);
        break;
      case "shaken":
        if (e.job.kind === "ride") this.say(SHAKEN[this.rides % SHAKEN.length], 3);
        else notifyJob("Kuahnya hampir tumpah", "warn");
        break;
      case "done": {
        const { pay, tip, stars, late } = e.result;
        addTrip(pay + tip, stars);
        this.audio.chime("finish");
        notifyJob(`+${formatRupiah(pay + tip)}  ★ ${formatStars(stars)}`, "good");
        if (e.job.kind !== "ride") break;
        this.alight(e.job.to.walk);
        this.say(farewell(stars, late), TALK_SECONDS);
        break;
      }
      case "lost":
        this.audio.chime("warn");
        if (e.job.kind === "ride") {
          this.alight();
          this.say(LEFT_EARLY, TALK_SECONDS);
        }
        notifyJob(e.job.kind === "ride" ? "Penumpang turun di tengah jalan" : "Makanannya tumpah", "warn");
        break;
      case "empty":
        notifyJob("Belum ada pesanan di sekitar sini");
    }
  }

  private dropGuest(): void {
    if (this.guest) this.people.dismiss(this.guest);
    this.guest = null;
  }

  /** Titik di samping kendaraan, di sisi yang menghadap trotoar tujuan. */
  private kerbside(walk: { x: number; z: number }): { x: number; z: number } {
    const { size, seat } = this.car.spec;
    const yaw = headingOf(this.pose);
    const left = (walk.x - this.pose.x) * Math.cos(yaw) - (walk.z - this.pose.z) * Math.sin(yaw);
    const [lx, lz] = [(size.w / 2 + 0.42) * (left < 0 ? -1 : 1), seat.z];
    return { x: this.pose.x + Math.cos(yaw) * lx + Math.sin(yaw) * lz, z: this.pose.z - Math.sin(yaw) * lx + Math.cos(yaw) * lz };
  }

  /** Penumpang turun dan melanjutkan jalan kaki. `walk` adalah trotoar yang dituju. */
  private alight(walk?: { x: number; z: number }): void {
    const look = this.passenger;
    this.passenger = null;
    if (look === null) return;
    const yaw = headingOf(this.pose);
    const at = this.kerbside(walk ?? { x: this.pose.x + Math.cos(yaw), z: this.pose.z - Math.sin(yaw) });
    const person = this.people.welcome(at.x, at.z, Math.atan2(at.x - this.pose.x, at.z - this.pose.z), look);
    if (person) this.people.release(person);
  }

  /** Munculkan penumpang saat titik jemput dekat, lalu antar ia ke kendaraan. */
  private updateGuest(): void {
    const { jobs, viewer } = this;
    const job = jobs?.job;
    if (!jobs || job?.kind !== "ride" || jobs.phase === "deliver") {
      if (this.guest) this.dropGuest();
      return;
    }
    const { walk, kerb } = job.from;
    if (!this.guest) {
      if (Math.hypot(walk.x - viewer.x, walk.z - viewer.z) > 85 || !this.options.streamer.solid(walk.x, walk.z) || ++this.guestTries % 20 !== 1) return;
      this.guest = this.people.welcome(walk.x, walk.z, Math.atan2(kerb.x - walk.x, kerb.z - walk.z));
      return;
    }
    if (jobs.phase === "boarding") {
      const at = this.kerbside(walk);
      if (this.people.escort(this.guest, at.x, at.z) < 0.6) jobs.aboard = true;
    } else this.people.escort(this.guest, walk.x, walk.z);
  }

  private stepJobs(): void {
    const { jobs, car, player } = this;
    if (!jobs) return;
    const foot = !player.driving;
    const v = car.body.linvel();
    const at = foot ? player.walker.current : car.current;
    const yaw = foot ? player.walker.current.yaw : headingOf(car.current);
    jobs.step(FIXED_DT, {
      x: at.x, z: at.z, dx: Math.sin(yaw), dz: Math.cos(yaw), vx: foot ? 0 : v.x, vz: foot ? 0 : v.z,
      impact: foot ? 0 : car.impact, vehicle: foot ? null : car.spec.kind, hour: this.env.hour,
    });
  }

  /** Garis panduan di depan pemain, untuk aspal dan minimap. */
  ahead(metres: number): (readonly number[])[] {
    const { trial, jobs, route, tracker } = this;
    if (trial) {
      const s = this.progress?.s ?? route.start.s;
      return tracker.slice(s, s + metres);
    }
    if (!jobs?.guide) return [];
    const { guide, along } = jobs;
    if (guide.length - along < 1) return [];
    const { pts } = guide.slice(along, Math.min(guide.length, along + metres));
    return Array.from({ length: pts.length / 2 }, (_, i) => [pts[i * 2], pts[i * 2 + 1]]);
  }

  /** Titik tujuan yang sedang berlaku. */
  get goal(): { x: number; z: number } | null {
    const { trial, route, jobs } = this;
    if (trial) return trial.state === "finished" ? null : route.checkpoints[trial.next];
    return jobs?.target?.kerb ?? null;
  }

  private jobHud(): JobHud | null {
    const { jobs } = this;
    if (!jobs?.on) return null;
    const { job, target, phase } = jobs;
    if (!job || !target) return { task: "Menunggu pesanan", toNext: null, left: null };
    if (phase === "boarding") return { task: "Tunggu penumpang naik", toNext: null, left: null };
    const carrying = phase === "deliver";
    const verb = carrying ? "Antar ke" : job.kind === "food" ? "Ambil di" : "Jemput di";
    return { task: `${verb} ${shortName(target.name)}`, toNext: jobs.remaining, left: carrying ? jobs.left : null };
  }

  /** Seseorang sedang diajak bicara. */
  get talking(): boolean {
    return this.speaker !== null;
  }

  /** Ada kendaraan yang bisa dinaiki dari sini. */
  get canDrive(): boolean {
    return this.within() !== null;
  }

  apologize(citizen: Citizen): void {
    this.say(this.people.calm(citizen, 4), 4);
  }

  greetCitizen(citizen: Citizen): void {
    const { x, z } = this.player.walker.current;
    this.people.greet(citizen, { x, z }, REPLY_SECONDS);
    const line = pickLine(this.talks++, useGame.getState().hud.street);
    this.say(line, REPLY_SECONDS, citizen, (i) => this.answer(citizen, line.replies[i]));
    this.greeting = Math.atan2(citizen.x - x, citizen.z - z);
  }

  /** Warga menanggapi pilihan pemain. */
  answer(citizen: Citizen, line: Line): void {
    this.people.greet(citizen, this.player.walker.current, TALK_SECONDS);
    this.say({ text: line.text, meaning: line.meaning }, TALK_SECONDS, citizen);
  }

  /** Gedung terkenal di dekat pemain yang keterangannya belum tampil. */
  placeNear(): string | null {
    const { x, z } = this.player.walker.current;
    return this.speechLeft > 0 ? null : this.placeNearby(x, z);
  }

  titleOf(place: string): string {
    return PLACES[place].title;
  }

  describe(place: string): void {
    const { title, text } = PLACES[place];
    this.say({ title, text: text[0] }, PLACE_SECONDS);
    this.pages = text.slice(1);
  }

  /** Pindah sudut pandang: meluncur dari sudut sekarang, atau langsung berganti. */
  cutCamera(glide: boolean): void {
    this.glide = glide;
  }

  openAlbum(): void {
    this.pause();
    useGame.setState({ album: true });
  }

  /** Tetap bicara dengan warga yang disapa, meski ada orang lain yang lebih dekat. */
  private canTalkTo(citizen: Citizen): boolean {
    const { x, z } = this.player.walker.current;
    return this.player.mode === "foot" && citizen.state === "talk" && this.people.list.some((c) => c === citizen)
      && Math.hypot(citizen.x - x, citizen.z - z) < TALK_RANGE + 0.6;
  }

  private reply(index: number): void {
    const { speaker, onReply } = this;
    const answer = useGame.getState().speech?.replies?.[index];
    if (answer && onReply && speaker && this.canTalkTo(speaker)) onReply(index);
    else if (!speaker) this.acts.phone.pick(index);
  }

  /** Tampilkan ucapan. Mengembalikan nomornya, supaya pemanggil tahu apakah ucapannya masih tampil. */
  say(speech: Omit<Speech, "id">, seconds: number, speaker: Citizen | null = null, choose: ((index: number) => void) | null = null): number {
    this.speaker = speaker;
    this.onReply = choose;
    this.pages = [];
    this.speechLeft = seconds;
    useGame.setState({ speech: { ...speech, id: ++this.speechId } });
    return this.speechId;
  }

  /** Lanjutkan ke potongan berikutnya, atau kosongkan takarir bila sudah habis. */
  private turnPage(): void {
    const [text, ...rest] = this.pages;
    if (!text) {
      this.hush();
      return;
    }
    this.say({ text }, PLACE_SECONDS);
    this.pages = rest;
  }

  private hush(): void {
    this.speaker = null;
    this.pages = [];
    this.speechLeft = 0;
    useGame.setState({ speech: null });
  }

  private placeNearby(x: number, z: number): string | null {
    for (const { id, box } of this.options.places ?? []) {
      const dx = Math.max(box.min.x - x, 0, x - box.max.x);
      const dz = Math.max(box.min.z - z, 0, z - box.max.z);
      if (Math.hypot(dx, dz) < PLACE_RANGE) return id;
    }
    return null;
  }

  act(action: GameAction): void {
    const { phase, mapOpen } = useGame.getState();
    if (phase === "loading" || phase === "error") return;
    switch (action) {
      case "camera":
        this.cycleCamera();
        break;
      case "reset":
        if (phase === "driving" || phase === "countdown" || phase === "finished") this.recover();
        break;
      case "enter":
        if (phase === "driving" && !mapOpen && !this.acts.press("F")) this.enterOrLeave();
        break;
      case "interact":
        if (phase === "driving" && !mapOpen) this.acts.press("E");
        break;
      case "rude":
        if (phase === "driving" && !mapOpen) this.acts.press("Q");
        break;
      case "phone":
        if (phase === "driving" && !mapOpen) this.acts.togglePhone();
        break;
      case "crouch":
        if (phase === "driving" && !mapOpen) this.acts.crouch();
        break;
      case "reply1":
      case "reply2":
      case "reply3":
      case "reply4":
      case "reply5":
        if (phase === "driving" && !mapOpen) this.reply(Number(action.slice(5)) - 1);
        break;
      case "horn":
        if (phase === "driving" && !mapOpen) this.horn();
        break;
      case "work":
        if (phase === "driving" && !mapOpen) this.toggleWork();
        break;
      case "map":
        if (phase === "driving" || phase === "countdown") this.toggleMap(!mapOpen);
        break;
      case "pause":
        if (mapOpen) this.toggleMap(false);
        else if (this.acts.phone.screen !== "off" && phase === "driving") this.acts.phone.show("off");
        else if (phase === "paused") this.resume();
        else this.pause();
    }
  }

  /** Peta besar menghentikan simulasi selama terbuka. */
  toggleMap(open: boolean): void {
    this.input.releaseAll();
    this.stepper.reset();
    if (open) {
      this.audio.hush();
      this.input.uncapture();
    } else this.recapture();
    useGame.setState({ mapOpen: open });
  }

  private recapture(): void {
    if (this.surface && !this.player.driving) this.input.capture(this.surface);
  }

  cycleCamera(): void {
    const next = ((this.camera.preset + 1) % 3) as CameraDistance;
    this.camera.preset = this.footCamera.preset = next;
    useSettings.getState().set({ camera: next });
    notify(`Kamera ${["dekat", "sedang", "jauh"][next]}`);
  }

  pause(): void {
    const { phase } = useGame.getState();
    if (phase !== "driving" && phase !== "countdown") return;
    this.resumeTo = phase;
    this.input.releaseAll();
    this.input.uncapture();
    this.audio.hush();
    useGame.setState({ phase: "paused", mapOpen: false, album: false });
  }

  resume(): void {
    if (useGame.getState().phase !== "paused") return;
    this.stepper.reset();
    this.input.releaseAll();
    this.audio.unlock();
    this.recapture();
    useGame.setState({ phase: this.resumeTo });
  }

  /** Satu frame. `delta` dalam detik sejak frame sebelumnya. */
  frame(delta: number, camera: THREE.PerspectiveCamera): void {
    const { phase, mapOpen } = useGame.getState();
    const running = !mapOpen && (phase === "driving" || phase === "countdown" || phase === "finished");
    const dt = Math.min(delta, 0.1);
    if (running || phase === "loading") this.env.update(dt);
    if (running) {
      for (const ride of this.garage.rides) ride.sim.wet = this.env.wet;
      const alpha = this.stepper.advance(delta, () => this.step());
      this.alpha = alpha;
      interpolate(this.car.previous, this.car.current, alpha, this.pose);
      this.player.view(alpha);
      this.updateGhost(alpha);
      this.updateAudio();
      this.updateSurround(dt);
    }
    const v = this.car.body.linvel();
    if (running || phase === "loading") this.updateCamera(dt, camera, v.x, v.z);
    this.updateViewer();
    if (running) {
      this.loose?.draw(this.alpha);
      this.updateGuest();
      this.updatePeople(dt, v.x, v.z);
      this.aftermath.frame(dt);
    }
    const onFoot = !this.player.driving;
    this.options.streamer.update({ x: this.viewer.x, z: this.viewer.z, ...(onFoot ? this.acts.drift : { vx: v.x, vz: v.z }) }, performance.now());
    if (!running) return;
    if (this.speaker && !this.canTalkTo(this.speaker)) this.hush();
    else if (this.speechLeft > 0 && (this.speechLeft -= delta) <= 0) this.turnPage();
    this.hudWait -= delta;
    if (this.hudWait <= 0) {
      this.hudWait = HUD_INTERVAL;
      this.publish();
    }
  }

  private updateCamera(dt: number, camera: THREE.PerspectiveCamera, vx: number, vz: number): void {
    const { player, shot } = this;
    const look = this.input.takeLook();
    // Kamera pindah ke bahu begitu pintu dibuka, dan kembali ke mobil begitu pemain mulai naik.
    const want = player.driving || player.mode === "boarding" ? "car" : "foot";
    if (want !== this.cutTo) {
      this.cutTo = want;
      shot.position.copy(camera.position);
      shot.quaternion.copy(camera.quaternion);
      shot.fov = camera.fov;
      shot.time = 0;
      if (want === "foot") this.footCamera.snap(player.pose, headingOf(this.pose));
      else this.camera.snap(this.pose, this.car.spec.camera);
    }
    if (want === "foot") {
      const { acts, footCamera } = this;
      if (this.glide !== null) {
        // Naik dan turunnya ponsel lebih singkat daripada pindah dari mobil.
        shot.position.copy(camera.position);
        shot.quaternion.copy(camera.quaternion);
        shot.fov = camera.fov;
        shot.time = this.glide ? CAMERA_BLEND * 0.4 : CAMERA_BLEND;
        this.glide = null;
      }
      footCamera.look(look.x, look.y);
      footCamera.reach = acts.reach;
      if (acts.phone.framing) acts.phone.aim(dt, camera, acts.sunk);
      else footCamera.update(dt, camera, player.pose, player.stride, acts.sunk);
    } else this.camera.update(dt, camera, { pose: this.pose, speed: this.car.speed, vx, vz, steer: this.car.steer, scale: this.car.spec.camera });
    if (shot.time >= CAMERA_BLEND) return;
    shot.time += dt;
    const t = Math.min(1, shot.time / CAMERA_BLEND);
    const k = 1 - t * t * (3 - 2 * t);
    camera.position.lerp(shot.position, k);
    camera.quaternion.slerp(shot.quaternion, k);
    camera.fov += (shot.fov - camera.fov) * k;
    camera.updateProjectionMatrix();
  }

  private updateViewer(): void {
    const { viewer, player, pose } = this;
    if (player.driving) {
      viewer.x = pose.x;
      viewer.y = pose.y;
      viewer.z = pose.z;
      viewer.yaw = viewer.view = headingOf(pose);
      return;
    }
    viewer.x = player.pose.x;
    viewer.y = player.pose.y;
    viewer.z = player.pose.z;
    viewer.yaw = player.pose.yaw;
    viewer.view = this.footCamera.yaw;
  }

  private updatePeople(dt: number, vx: number, vz: number): void {
    const { viewer, player, pose } = this;
    const { view } = viewer;
    this.people.update(dt, {
      x: viewer.x, z: viewer.z, viewX: Math.sin(view), viewZ: Math.cos(view),
      player: player.walking ? viewer : null,
      car: { ...this.threat(pose), vx, vz },
      loose: this.thrown(),
      vehicles: this.passing,
      parked: this.standing,
    });
  }

  /** Lalu lintas yang dilihat orang sebelum menyeberang. */
  private readonly passing = (): CarThreat[] =>
    (this.traffic?.movers ?? []).filter((m) => m.state !== "loose").map(({ current, yaw, speed, kind }) => {
      const { size } = FLEET[kind];
      return { x: current.x, z: current.z, yaw, vx: Math.sin(yaw) * speed, vz: Math.cos(yaw) * speed, half: { x: size.w / 2, z: size.l / 2 } };
    });

  /** Kendaraan parkir dan milik pemain yang ditinggal; pejalan kaki memutarinya. */
  private readonly standing = (): CarThreat[] => {
    const box = (x: number, z: number, yaw: number, size: { w: number; l: number }): CarThreat => ({ x, z, yaw, vx: 0, vz: 0, half: { x: size.w / 2, z: size.l / 2 } });
    const own = this.garage.rides.filter((r) => r.sim !== this.car).map(({ sim }) => box(sim.current.x, sim.current.z, headingOf(sim.current), sim.spec.size));
    return [...own, ...(this.traffic?.parked ?? []).map((a) => box(a.current.x, a.current.z, a.yaw, FLEET[a.kind].size))];
  };

  private threat(at: Pose): Omit<Required<CarThreat>, "vx" | "vz"> {
    const { size } = this.car.spec;
    return { x: at.x, z: at.z, yaw: headingOf(at), half: { x: size.w / 2, z: size.l / 2 }, flat: size.h > 1.8 };
  }

  /** Kendaraan warga yang sedang meluncur bebas juga bisa menabrak orang. */
  private thrown(): Required<CarThreat>[] {
    const out: Required<CarThreat>[] = [];
    for (const { state, previous: a, current: b, yaw, kind } of this.traffic?.movers ?? []) {
      if (state !== "loose") continue;
      const { size } = FLEET[kind];
      out.push({ x: b.x, z: b.z, yaw, vx: (b.x - a.x) / FIXED_DT, vz: (b.z - a.z) / FIXED_DT, half: { x: size.w / 2, z: size.l / 2 }, flat: size.h > 1.8 });
    }
    return out;
  }

  /** Benda jalan yang bisa roboh. */
  get loose(): ChunkStreamer["loose"] | undefined {
    return this.options.streamer.loose;
  }

  /** Lapak yang roboh berhenti berjualan dan menyala. */
  closeStall(kind: number, x: number, z: number): void {
    this.options.streamer.shut(kind, x, z);
    if (this.vendor && Math.hypot(this.vendor.x - x, this.vendor.z - z) < 1.5) this.vendor = null;
  }

  private step(): void {
    const phase = useGame.getState().phase;
    const { player } = this;
    if (!player.driving || player.stopping) this.holdCar();
    else if (phase === "driving" && this.autopilot) this.autopilot.drive(this.trial?.next ?? 0, this.driver);
    else if (phase === "driving") this.input.read(this.driver);
    else Object.assign(this.driver, NEUTRAL_INPUT, { handbrake: true });
    this.car.beforeStep(FIXED_DT, this.driver);
    this.garage.beforeStep(FIXED_DT, this.viewer.x, this.viewer.z);
    if (this.traffic) this.traffic.step(FIXED_DT, this.focus());
    else this.signals.advance(FIXED_DT);
    player.beforeStep(FIXED_DT, this.acts.steer(FIXED_DT, this.input.readWalk(this.walk)), this.footCamera.yaw);
    this.acts.step(FIXED_DT);
    this.people.beforeStep(FIXED_DT, () => {
      const v = this.car.body.linvel();
      return [{ ...this.threat(this.car.current), vx: v.x, vz: v.z }, ...this.thrown()];
    });
    const v = this.car.body.linvel();
    const { size } = this.car.spec;
    this.loose?.beforeStep(FIXED_DT, [{ ...this.threat(this.car.current), vx: v.x, vz: v.z, shift: size.z, pushing: player.driving && this.driver.forward > 0.3 }, ...this.thrown()]);
    this.options.stepWorld(FIXED_DT);
    this.loose?.afterStep();
    this.people.afterStep(FIXED_DT);
    this.car.afterStep();
    this.garage.afterStep();
    this.traffic?.afterStep(FIXED_DT);
    player.afterStep();
    this.acts.afterStep();
    if (player.walking && player.walker.grounded) this.stepped += player.stride * FIXED_DT;
    this.aftermath.step(FIXED_DT);
    this.impact = Math.max(this.impact, this.car.impact);
    if (phase === "driving") this.stepJobs();
    if (phase === "countdown") this.stepCountdown();
    else if (phase === "driving" && player.driving) {
      this.safe.update(FIXED_DT, this.car);
      this.watchFlip();
      this.watchLights();
      if (this.trial) this.stepTrial(this.trial);
    }
  }

  /** Mobil ditahan rem saat ditinggal, atau direm dulu bila pemain minta turun. */
  private holdCar(): void {
    const { player, car } = this;
    Object.assign(this.driver, NEUTRAL_INPUT, { handbrake: true });
    if (!player.stopping) return;
    this.input.read(this.driver);
    if (this.driver.forward) {
      player.stopping = false;
      return;
    }
    this.driver.backward = car.speed > 0.5 ? 1 : 0;
    this.driver.forward = car.speed < -0.5 ? 1 : 0;
    this.driver.handbrake = Math.abs(car.speed) < 4;
  }

  private stepCountdown(): void {
    const before = Math.ceil(this.countdown);
    this.countdown -= FIXED_DT;
    const now = Math.max(0, Math.ceil(this.countdown));
    if (now === before) return;
    useGame.setState({ countdown: now });
    if (now > 0) this.audio.chime("count");
    else {
      this.audio.chime("go");
      this.trial?.start();
      this.recorder.record(0, this.car.current, true);
      useGame.setState({ phase: "driving" });
    }
  }

  private stepTrial(trial: TimeTrial): void {
    const { previous, current } = this.car;
    const events = trial.step(FIXED_DT, previous, current);
    if (trial.state === "running") {
      this.recorder.record(trial.time, current);
      this.watchDirection();
    }
    for (const e of events) this.handleTrial(trial, e);
  }

  private handleTrial(trial: TimeTrial, e: TrialEvent): void {
    switch (e.type) {
      case "checkpoint": {
        const reference = this.best?.splits[e.index];
        this.lastSplit = reference === undefined ? null : e.time - reference;
        this.audio.chime("checkpoint");
        break;
      }
      case "finish":
        void this.finish(trial, e.time);
        break;
      case "wrong-direction":
        this.audio.chime("warn");
        notify("Checkpoint dilewati dari arah yang salah", "warn");
        break;
      case "wrong-order":
        this.audio.chime("warn");
        notify(`Checkpoint ${e.expected + 1} belum dilewati`, "warn");
        break;
      case "invalid":
        notify("Percobaan dibatalkan karena posisi mobil melompat", "warn");
        this.restart();
    }
  }

  private async finish(trial: TimeTrial, time: number): Promise<void> {
    this.recorder.record(time, this.car.current, true);
    const previousBest = this.best?.time ?? null;
    const isRecord = previousBest === null || time < previousBest;
    this.audio.chime("finish");
    useGame.setState({ phase: "finished", result: { time, previousBest, isRecord }, alert: null, mapOpen: false });
    if (!isRecord) return;
    const record: TrialRecord = { time, splits: [...trial.splits], achievedAt: new Date().toISOString() };
    await this.records.save(this.key, record, this.recorder.finish());
    this.loadBest();
  }

  private watchFlip(): void {
    const stuck = this.car.upright < 0.35 && Math.abs(this.car.speed) < 3;
    this.flipped = stuck ? this.flipped + FIXED_DT : 0;
    const lost = this.car.current.y < -1.5;
    if (!lost && this.flipped < FLIP_SECONDS) return;
    if (this.trial) notify("Percobaan diulang karena mobil terbalik", "warn");
    this.recover();
  }

  /** Kamera tilang elektronik di garis henti. */
  private watchLights(): void {
    const { traffic, car } = this;
    if (!traffic || car.speed < 2) return;
    const { previous: a, current: b } = car;
    const yaw = headingOf(b);
    const nose = car.spec.size.l / 2 + car.spec.size.z;
    const [dx, dz] = [Math.sin(yaw) * nose, Math.cos(yaw) * nose];
    const head = this.signals.crossed(a.x + dx, a.z + dz, b.x + dx, b.z + dz, (e) => this.graph.edges[e].width / 2 + 0.5);
    if (!head || this.signals.state(head).color !== "red") return;
    this.audio.chime("warn");
    this.jobs?.fine();
    notify("ETLE: menerobos lampu merah", "warn");
  }

  private watchDirection(): void {
    const { current, speed } = this.car;
    const p = this.tracker.locate(current.x, current.z, this.trial!.next);
    this.progress = p;
    const v = this.car.body.linvel();
    const against = p.offset < 14 && Math.abs(speed) > 3 && v.x * p.dx + v.z * p.dz < -2;
    this.wrongWay = against ? this.wrongWay + FIXED_DT : 0;
  }

  private updateGhost(alpha: number): void {
    const show = this.trial?.state === "running" && this.ghost && useSettings.getState().ghost;
    this.ghostVisible = !!show && this.ghost!.sample(this.trial!.time - FIXED_DT * (1 - alpha), this.ghostPose);
  }

  private updateAudio(): void {
    const { car, player } = this;
    if (player.driving) this.audio.update({ kind: car.spec.kind, redline: car.spec.engine.redlineRpm, wet: this.env.wet, rpm: car.drivetrain.rpm, throttle: car.throttle, speed: car.speed, slip: Math.max(...car.wheels.map((w) => w.slip)), impact: this.impact });
    else this.audio.quiet();
    this.impact = 0;
    const open = player.door > 0.12;
    if (open !== this.doorWasOpen) this.audio.door(!open);
    this.doorWasOpen = open;
    const running = player.walker.speed > 2.6;
    if (this.stepped < (running ? 1.2 : 0.76)) return;
    this.stepped = 0;
    this.audio.footstep(running);
  }

  private updateSurround(dt: number): void {
    const { traffic, viewer, player, car, env, silent } = this;
    const evening = env.hour >= 16 || env.hour < 3;
    this.vendorWait -= dt;
    if (this.vendorWait <= 0) {
      this.vendorWait = 1;
      this.vendor = evening && env.sky.rain < 0.3 ? this.options.streamer.vendorNear(viewer.x, viewer.z, 45) : null;
    }
    this.audio.surround(dt, {
      x: viewer.x, z: viewer.z, view: viewer.view, cabin: player.driving && !car.spec.bike, altitude: env.altitude, hour: env.hour, rain: env.sky.rain,
      traffic: traffic?.movers ?? silent, honks: traffic?.honks ?? silent, thunder: env.thunder, vendor: this.vendor,
    });
  }

  /** Klakson; warga di dekat mobil menoleh. */
  private horn(): void {
    if (!this.player.driving) return;
    this.audio.horn(this.car.spec.kind);
    this.people.notice(this.pose.x, this.pose.y + 1, this.pose.z, 18);
  }

  /** Kirim angka HUD ke React. Dibatasi sepuluh kali per detik. */
  private publish(): void {
    const { car, trial, player, viewer } = this;
    const { x, z } = viewer;
    const previous = useGame.getState();
    this.streetWait -= HUD_INTERVAL;
    let { street } = previous.hud;
    if (this.streetWait <= 0) {
      this.streetWait = STREET_INTERVAL;
      const heading = player.driving ? { dx: Math.sin(viewer.yaw), dz: Math.cos(viewer.yaw) } : undefined;
      street = this.graph.nearest(x, z, 30, (e) => e.name !== "", heading)?.edge.name ?? "";
    }
    const { gear } = car.drivetrain;
    const kmh = Math.round(Math.abs(car.speed) * 3.6);
    if (this.streetWait === STREET_INTERVAL) this.populate();
    const { env } = this;
    useGame.setState({
      hud: { kmh, gear: gear < 0 ? "R" : kmh === 0 && car.throttle === 0 ? "N" : String(gear), street, clock: clockText(env.now), sky: `${env.weather.label} ${Math.round(env.weather.temperature)}°` },
      trial: trial && {
        time: trial.time,
        checkpoint: trial.next,
        total: trial.total,
        delta: this.lastSplit,
        toNext: Math.max(0, this.route.checkpoints[trial.next].s - (this.progress?.s ?? this.route.start.s)),
      },
      job: this.jobHud(),
      onFoot: !player.driving,
      prompts: this.currentPrompts(),
      alert: this.currentAlert(x, z),
    });
  }

  private currentPrompts(): Prompt[] {
    const { player } = this;
    const previous = useGame.getState().prompts;
    this.acts.publish();
    const next: Prompt[] = this.acts.prompts();
    if (!next.length && player.mode !== "foot") return previous.length ? [] : previous;
    const ride = this.acts.phone.framing || this.acts.court?.holding || next.some((p) => p.key === "F") ? null : this.within();
    if (ride) next.push({ key: "F", text: "sim" in ride ? `Naik ${ride === this.garage.own ? "mobil" : ride.sim.spec.label}` : `Pinjam ${FLEET[ride.kind].label}` });
    // Objek lama dipakai lagi bila isinya sama agar React tidak menggambar ulang.
    return next.length === previous.length && next.every((p, i) => p.key === previous[i].key && p.text === previous[i].text) ? previous : next;
  }

  private currentAlert(x: number, z: number): string | null {
    if (useGame.getState().phase !== "driving") return null;
    if (this.player.driving && this.flipped > 0.6) return this.trial ? "Mobil terbalik. Tekan R untuk mengulang." : "Terbalik. Tekan R untuk kembali ke jalan.";
    if (this.wrongWay > WRONG_WAY_SECONDS) return "Arah berlawanan dengan rute";
    if (distanceToBoundary(this.options.map.manifest.boundary, x, z) < 22) return "Batas peta. Wilayah di depan belum tersedia.";
    return null;
  }
}

export function interpolate(a: Pose, b: Pose, t: number, out: Pose): void {
  out.x = a.x + (b.x - a.x) * t;
  out.y = a.y + (b.y - a.y) * t;
  out.z = a.z + (b.z - a.z) * t;
  const s = a.qx * b.qx + a.qy * b.qy + a.qz * b.qz + a.qw * b.qw < 0 ? -1 : 1;
  const qx = a.qx + (b.qx * s - a.qx) * t;
  const qy = a.qy + (b.qy * s - a.qy) * t;
  const qz = a.qz + (b.qz * s - a.qz) * t;
  const qw = a.qw + (b.qw * s - a.qw) * t;
  const n = Math.hypot(qx, qy, qz, qw) || 1;
  out.qx = qx / n;
  out.qy = qy / n;
  out.qz = qz / n;
  out.qw = qw / n;
}
