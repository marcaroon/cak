import type { Line } from "./dialog";
import type { Act } from "./acts";
import type { Ragdoll } from "./Ragdoll";
import type { Carry, Errands, Outfit } from "./routine";
import type { Waypoint } from "./journey";
import type { SidewalkSpot } from "./SidewalkNet";
import type { Grievance } from "./temper";

/**
 * `stagger` tersenggol, `fall` terlempar dan tergeletak, `rise` bangun, `rant`
 * marah, `watch` menonton kejadian, `return` kembali ke kendaraannya. `cross`
 * menyeberang di zebra cross, `queue` mengantre di gerobak, `shelter` berteduh.
 */
export type CitizenState = "walk" | "stand" | "talk" | "chat" | "dodge" | "guest" | "post" | "stagger" | "fall" | "rise" | "rant" | "watch" | "return" | "cross" | "queue" | "shelter";
/** Gerak tangan orang yang marah; `slam` menggebrak kap. */
export type ArmUse = "point" | "fist" | "slam";
/** Aba-aba tangan: menahan kendaraan saat menyeberang, memanggil masuk ke tempat parkir, atau menyapa. */
export type HandSign = "halt" | "beckon" | "stop";
/** Yang dilakukan tangannya dengan ponsel. */
export type PhoneUse = "photo" | "scroll";

/** Tempat tetap seseorang: penjual di balik gerobak, pembeli di bangku, atau orang yang duduk dan menunggu. */
export interface Post {
  key: string;
  x: number;
  z: number;
  yaw: number;
  seat: boolean;
  /** Benar untuk bangku taman dan halte: orangnya bersantai, bukan berjualan atau makan. */
  idle?: boolean;
  /** Pekerjaan atau kegiatan di tempat ini; tanpa ini ia hanya berdiri atau duduk. */
  role?: PostRole;
}

/** `seller` di gerobak, `cook` di tenda, `diner` makan di meja tenda, `guest` duduk di dekat gerobak, `stop` menunggu di halte. */
export type PostRole = "seller" | "cook" | "diner" | "guest" | "stop" | "parking" | "guard" | "ojek";

export interface Citizen {
  id: number;
  /** Indeks ke CAST. */
  look: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  state: CitizenState;
  /** Isyarat yang diminta; penampil menghapusnya setelah dimainkan. */
  gesture: "wave" | "look" | "listen" | "shrug" | null;
  /** Skala badan agar orang kembar tidak persis sama. */
  size: number;
  /** Laju putar badan dan sisa putarannya, untuk langkah kaki. */
  spin: number;
  turn: number;
  /** Titik yang sedang dilihat; null memandang ke depan. */
  gaze: { x: number; y: number; z: number } | null;
  seated: boolean;
  phone: PhoneUse | null;
  /** Nomor acak motornya bila ia masih memakai helm; menentukan warnanya. */
  helmet: number | null;
  /** Badan yang sedang atau baru saja terlempar; null bila berdiri. */
  fall: Ragdoll | null;
  /** Kemajuan bangun dari jatuh, 0 sampai 1. */
  rise: number;
  /** Pincang, 1 sesaat setelah bangun lalu berkurang. */
  limp: number;
  arms: ArmUse | null;
  /** Gerak badan yang diputar berulang selama kegiatannya; null mengikuti berdiri dan berjalan biasa. */
  act: Act | null;
  /** Gerak sekali jalan yang diminta; penampil menghapusnya setelah dimainkan. */
  flourish: Act | null;
  carry: Carry | null;
  outfit: Outfit | null;
  /** Payungnya terbuka karena hujan. */
  brolly: boolean;
  sign: HandSign | null;
  /** Yang ditunjuk, dimarahi, atau diberi aba-aba. */
  target: { x: number; y: number; z: number };
}

/** Urusan orang yang turun dari kendaraannya: marah dulu, lalu kembali ke titik ini. */
export interface Errand {
  x: number;
  z: number;
  done: boolean;
  /** Kendaraannya sudah pergi; tidak ada yang bisa dinaiki lagi. */
  lost: boolean;
  /** Bagian kendaraan yang diperiksa lebih dulu. */
  look: { x: number; z: number };
}

/** Kejadian yang perlu didengar atau dilihat pemain. */
export type PeopleEvent =
  | { kind: "hit"; who: Citizen; speed: number; nx: number; nz: number }
  | { kind: "shout"; who: Citizen; line: Line }
  | { kind: "slam"; who: Citizen }
  | { kind: "bump"; who: Citizen };

export interface Mind extends Citizen {
  spot: SidewalkSpot;
  lateral: number;
  shift: number;
  /** Benar selama geserannya dipakai untuk melewati benda, jadi belum boleh kembali ke jalurnya. */
  detour: boolean;
  /** Berapa lama tertahan pemain yang berdiri di jalurnya, dan sisa waktu menyelinap melewatinya. */
  held: number;
  slip: number;
  pace: number;
  timer: number;
  check: number;
  /** Tinggi tanah terakhir di bawah kaki. */
  floor: number;
  corner: { cut: number; next: SidewalkSpot };
  away: { x: number; z: number };
  face: number;
  /** Titik yang didatangi penumpang; null bila menunggu di tempat. */
  goal: { x: number; z: number } | null;
  /** Sisa waktu melirik, lalu jeda sebelum tertarik lagi. */
  glance: number;
  bored: number;
  sight: { x: number; y: number; z: number };
  /** Penjaga gerobak dan pembelinya; null untuk pejalan kaki. */
  post: Post | null;
  /** Lawan mengobrol sesama warga. */
  partner: Mind | null;
  /** Sisa waktu sebelum orang di bangku berganti kegiatan. */
  busy: number;
  /** Jeda sebelum mau berhenti mengobrol dengan orang yang berpapasan. */
  aloof: number;
  /** Sisa waktu terpaku sebelum kakinya bergerak menghindar. */
  flinch: number;
  /** Laju mobil yang mengagetkannya, m/detik. */
  scare: number;
  why: Grievance;
  /** Perkara yang belum selesai saat ia terpaksa menghindar; dilanjutkan sesudahnya. */
  grudge: Grievance | null;
  /** Sisa waktu mengejar, lalu jeda sampai umpatan dan gerak tangan berikutnya. */
  chase: number;
  hush: number;
  fidget: number;
  errand: Errand | null;
  /** Sisa waktu memeriksa kendaraannya sendiri sebelum memarahi orang. */
  inspect: number;
  /** Benar selama ia berada di luar jalur trotoarnya. */
  astray: boolean;
  /** Urusannya hari ini dan sisa perjalanannya; null untuk yang sekadar berjalan. */
  errands: Errands | null;
  way: Waypoint[];
  /** Sudah sampai di tujuannya dan tinggal masuk. */
  arrived: boolean;
  cross: Crossing | null;
  band: Band | null;
  queue: { stall: Stall; place: number } | null;
  /** Sisa waktu bergegas, misalnya karena diklakson. */
  rush: number;
  /** Tempat berteduh yang dituju. */
  roof: { x: number; z: number; yaw: number } | null;
}

/** Satu kali menyeberang, dari tepi trotoar sini ke tepi trotoar sana. */
export interface Crossing {
  from: { x: number; z: number };
  to: { x: number; z: number };
  over: SidewalkSpot;
  /** Lama menunggu, detik. */
  wait: number;
  /** Sudah turun ke jalan. */
  out: boolean;
}

/** Orang yang berjalan bersama; yang pertama menentukan arah. */
export interface Band {
  members: Mind[];
  /** Yang sedang bicara, dan sisa waktunya. */
  speaker: number;
  turn: number;
}

/** Gerobak yang dilayani penjualnya, beserta antreannya. */
export interface Stall {
  key: string;
  seller: Mind;
  line: Mind[];
  /** Sisa waktu melayani orang terdepan. */
  serving: number;
}

export interface CarThreat {
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  /** Setengah lebar dan panjang badan kendaraan. */
  half?: { x: number; z: number };
  /** Moncong tegak seperti bus dan angkot: badan terdorong rata, tidak terangkat ke kap. */
  flat?: boolean;
}

export interface CrowdFocus {
  x: number;
  z: number;
  /** Arah pandang kamera; orang baru muncul di luar pandangan bila dekat. */
  viewX: number;
  viewZ: number;
  /** Posisi pemain bila sedang berjalan kaki. */
  player: { x: number; z: number } | null;
  car: CarThreat;
  /** Kendaraan warga yang sedang terlempar. */
  loose?: readonly CarThreat[];
  /** Lalu lintas di sekitar; hanya dihitung bila ada yang hendak menyeberang. */
  vehicles?: () => readonly CarThreat[];
  /** Kendaraan yang sedang diparkir di sekitar. */
  parked?: () => readonly CarThreat[];
}

export const HALF_CAR = { x: 0.87, z: 1.93 };
/** Jarak terdekat antara dua badan, dari pusat ke pusat. */
export const BODY = 0.55;
export const TALK_RANGE = 2.6;
/** Tinggi mata dari telapak. */
export const EYES = { stand: 1.6, sit: 1.24 };
/** Jarak berdiri dua orang yang mengobrol. */
export const CHAT = 1.05;
/** Yang sedang tidak bisa diganggu urusan lain. */
export const UPSET: ReadonlySet<CitizenState> = new Set(["stagger", "fall", "rise", "rant", "return"]);

export const still = () => ({
  detour: false, held: 0, slip: 0, spin: 0, turn: 0, gaze: null, glance: 0, bored: 0, sight: { x: 0, y: 0, z: 0 }, seated: false, phone: null, post: null,
  partner: null, busy: 0, aloof: 0,
  helmet: null, fall: null, rise: 0, limp: 0, arms: null, target: { x: 0, y: 0, z: 0 }, flinch: 0, scare: 0, why: "close" as Grievance, grudge: null, chase: 0, hush: 0, fidget: 0, errand: null, inspect: 0, astray: false,
  act: null, flourish: null, carry: null, outfit: null, brolly: false, sign: null, errands: null, way: [], arrived: false, cross: null, band: null, queue: null, rush: 0, roof: null,
});

/** Hentikan kegiatannya: ponsel disimpan, obrolan putus, berdiri dari bangku. */
export function drop(c: Mind): void {
  c.seated = false;
  c.phone = null;
  c.partner = null;
  c.gesture = null;
  c.arms = null;
  if (c.act === "call" && c.carry === "phone") c.carry = null;
  c.act = null;
  c.flourish = null;
  c.sign = null;
  c.roof = null;
  if (c.queue) {
    c.queue.stall.line = c.queue.stall.line.filter((o) => o !== c);
    c.queue = null;
  }
}
