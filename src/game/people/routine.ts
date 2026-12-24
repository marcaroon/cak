import type { PlaceKind } from "../geo/mapTypes";

/** Waktu dan cuaca di kota saat ini. */
export interface Moment {
  /** Jam setempat, 0 sampai 24. */
  hour: number;
  /** Lebatnya hujan, 0 sampai 1. */
  rain: number;
}

/** Alasan seseorang berada di jalan. */
export type Purpose = "stroll" | "work" | "home" | "school" | "pupil" | "market" | "shopped" | "lunch" | "mosque" | "hangout" | "sightsee" | "jog" | "sweep";
/** Barang yang dibawa. `backpack` di punggung, sisanya di tangan. */
export type Carry = "backpack" | "bag" | "shopping" | "umbrella" | "cup" | "broom" | "phone";
/** Warna pakaian menurut urusannya; lihat outfits.ts. */
export type Outfit = "school" | "koko" | "office" | "sweeper" | "parking" | "guard" | "ojek" | "sport";

/** Tempat di peta yang menjadi asal atau tujuan orang. */
export interface Destination {
  kind: PlaceKind;
  name: string;
  x: number;
  z: number;
}

interface Habit {
  purpose: Purpose;
  /** Jam mulai, jam selesai, dan bobot di puncaknya. */
  hours: readonly [from: number, to: number, weight: number][];
  /** Berjalan ke tempat ini, atau datang darinya. */
  to?: (d: Destination) => boolean;
  from?: (d: Destination) => boolean;
  outfit?: Outfit;
  /** Barang bawaan dan peluangnya. */
  carry?: readonly [Carry, number][];
  /** Laju berjalan, m/detik: terendah dan rentangnya. */
  pace?: readonly [number, number];
  /** Peluang berjalan bersama teman, dan rombongan terbesar. */
  company?: readonly [chance: number, most: number];
  /** Peluang berhenti di jalan dibanding orang yang sekadar berjalan-jalan. */
  idle?: number;
}

const kind = (...kinds: PlaceKind[]) => (d: Destination) => kinds.includes(d.kind);
/** Hanya masjid dan musala yang ramai pada waktu salat; tempat ibadah lain punya jamnya sendiri. */
const mosque = (d: Destination) => d.kind === "worship" && /masjid|musal|musholl|langgar/i.test(d.name);

/** Kira-kira waktu salat di Surabaya, jam. Orang berangkat menjelang waktunya dan pulang sesudahnya. */
export const PRAYERS = [4, 11.5, 14.9, 17.7, 18.95] as const;
const before = PRAYERS.map((h): [number, number, number] => [h - 0.4, h + 0.15, 1.5]);
const after = PRAYERS.map((h): [number, number, number] => [h + 0.2, h + 0.6, 1.1]);

/** Kebiasaan warga menurut jam. Tambahan jenis tempat atau jam cukup ditulis di sini. */
const HABITS: readonly Habit[] = [
  { purpose: "work", hours: [[5.5, 9, 2.2]], to: kind("office", "public", "hotel"), outfit: "office", carry: [["bag", 0.5], ["backpack", 0.25], ["cup", 0.1]], pace: [1.35, 0.35], company: [0.12, 2], idle: 0.3 },
  { purpose: "home", hours: [[15.8, 19.2, 1.9]], from: kind("office", "public", "hotel"), outfit: "office", carry: [["bag", 0.5], ["backpack", 0.25]], pace: [1.15, 0.35], company: [0.25, 3], idle: 0.6 },
  { purpose: "school", hours: [[5.9, 7.1, 2]], to: kind("school"), outfit: "school", carry: [["backpack", 1]], pace: [1.2, 0.3], company: [0.5, 3], idle: 0.2 },
  { purpose: "pupil", hours: [[11.3, 15.6, 2]], from: kind("school"), outfit: "school", carry: [["backpack", 1]], pace: [1.05, 0.25], company: [0.75, 4], idle: 0.8 },
  { purpose: "market", hours: [[4.8, 10.5, 1.7], [10.5, 17, 0.6]], to: kind("market"), carry: [["shopping", 0.35], ["bag", 0.3]], pace: [1.05, 0.3], company: [0.35, 2], idle: 0.6 },
  { purpose: "shopped", hours: [[5.2, 11.5, 1.7], [11.5, 18, 0.7], [18, 21, 0.6]], from: kind("market"), carry: [["shopping", 1]], pace: [0.95, 0.3], company: [0.35, 2], idle: 0.6 },
  { purpose: "lunch", hours: [[11.2, 13.4, 1.7]], to: kind("food", "market"), outfit: "office", carry: [["phone", 0.2]], pace: [1.1, 0.25], company: [0.7, 4], idle: 0.6 },
  { purpose: "mosque", hours: before, to: mosque, outfit: "koko", pace: [1.15, 0.25], company: [0.45, 3], idle: 0.1 },
  { purpose: "mosque", hours: after, from: mosque, outfit: "koko", pace: [1, 0.25], company: [0.5, 3], idle: 0.6 },
  { purpose: "hangout", hours: [[17.5, 23.5, 1.8]], to: kind("food", "market", "hotel"), carry: [["cup", 0.25]], pace: [0.95, 0.25], company: [0.8, 4], idle: 1.4 },
  { purpose: "sightsee", hours: [[8, 11, 0.5], [15.5, 18, 0.9], [18, 23, 1.4]], carry: [["bag", 0.25], ["cup", 0.2]], pace: [0.85, 0.25], company: [0.75, 4], idle: 2.2 },
  { purpose: "jog", hours: [[4.8, 6.9, 0.9]], outfit: "sport", pace: [2.5, 0.5], company: [0.2, 2], idle: 0 },
  { purpose: "sweep", hours: [[4.8, 7.6, 0.55], [14.5, 16.5, 0.25]], outfit: "sweeper", carry: [["broom", 1]], pace: [0.3, 0.08], idle: 0 },
  { purpose: "stroll", hours: [[0, 24, 1]], carry: [["bag", 0.2], ["backpack", 0.12], ["shopping", 0.12], ["cup", 0.05], ["phone", 0.07]], pace: [1.05, 0.5], company: [0.3, 3], idle: 1 },
];

/** Tempat sejauh ini masih dituju dengan berjalan kaki, meter. */
export const REACH = 380;
/** Orang yang baru keluar dari suatu tempat muncul sedekat ini dengannya. */
const DOORSTEP = 70;

/** Urusan seseorang hari itu. */
export interface Errands {
  purpose: Purpose;
  /** Tujuan yang didatangi dengan berjalan kaki. */
  goal: Destination | null;
  /** Tempat yang baru ditinggalkan. */
  origin: Destination | null;
  outfit: Outfit | null;
  carry: Carry | null;
  pace: number;
  /** Banyaknya orang yang berjalan bersama, termasuk dirinya. */
  company: number;
  idle: number;
}

/** Bobot suatu kebiasaan pada jam ini; naik dan turun halus di ujung-ujungnya. */
function weigh(hours: Habit["hours"], hour: number): number {
  let most = 0;
  for (const [from, to, weight] of hours) {
    // Subuh dimulai sebelum tengah malam bila jamnya dihitung mundur.
    const h = hour < from - 12 ? hour + 24 : hour;
    if (h < from || h > to) continue;
    const edge = Math.min(0.25, (to - from) / 3);
    most = Math.max(most, weight * Math.min(1, 0.4 + (0.6 * Math.min(h - from, to - h)) / edge));
  }
  return most;
}

const nearest = (list: readonly Destination[], x: number, z: number, within: number, fits: (d: Destination) => boolean): Destination[] =>
  list.map((d) => ({ d, far: Math.hypot(d.x - x, d.z - z) })).filter(({ d, far }) => far <= within && fits(d)).sort((a, b) => a.far - b.far).slice(0, 3).map(({ d }) => d);

/** Urusan yang masuk akal di titik ini pada jam ini, beserta bobotnya. */
export function options(moment: Moment, x: number, z: number, places: readonly Destination[]): { habit: Habit; weight: number; goals: Destination[]; origins: Destination[] }[] {
  const out = [];
  for (const habit of HABITS) {
    let weight = weigh(habit.hours, moment.hour);
    // Saat hujan orang keluar hanya bila perlu.
    if (moment.rain > 0.15 && ["stroll", "sightsee", "jog", "sweep", "hangout"].includes(habit.purpose)) weight *= habit.purpose === "stroll" ? 0.6 : 0.1;
    if (weight <= 0) continue;
    const goals = habit.to ? nearest(places, x, z, REACH, habit.to) : [];
    const origins = habit.from ? nearest(places, x, z, DOORSTEP, habit.from) : [];
    if ((habit.to && !goals.length) || (habit.from && !origins.length)) continue;
    out.push({ habit, weight, goals, origins });
  }
  return out;
}

/** Pilihkan urusan untuk orang yang muncul di titik ini. */
export function plan(moment: Moment, x: number, z: number, places: readonly Destination[], random: () => number): Errands {
  const list = options(moment, x, z, places);
  let roll = random() * list.reduce((sum, o) => sum + o.weight, 0);
  const { habit, goals, origins } = list.find((o) => (roll -= o.weight) <= 0) ?? list[list.length - 1];
  let carry: Carry | null = null;
  let left = random();
  for (const [what, chance] of habit.carry ?? []) {
    if (left < chance) {
      carry = what;
      break;
    }
    left -= chance;
  }
  const [slow, range] = habit.pace ?? [1.05, 0.5];
  const [chance, most] = habit.company ?? [0, 1];
  return {
    purpose: habit.purpose,
    goal: goals.length ? goals[Math.floor(random() * goals.length)] : null,
    origin: origins[0] ?? null,
    outfit: habit.outfit ?? null,
    carry,
    pace: slow + random() * range,
    company: random() < chance ? 2 + Math.floor(random() * (most - 1)) : 1,
    idle: habit.idle ?? 1,
  };
}

/** Orang yang masih mau keluar saat hujan biasanya membawa payung; sisanya mencari tempat berteduh. */
export const WET = 0.12;
export const owns = (id: number): boolean => (id * 0.6180339887) % 1 < 0.45;
