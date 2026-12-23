export interface Line {
  /** Suroboyoan. */
  text: string;
  /** Arti dalam bahasa Indonesia. */
  meaning: string;
}

const GREETINGS: Line[] = [
  { text: "Yo opo kabare, Cak? Sehat?", meaning: "Apa kabar, Mas? Sehat?" },
  { text: "Monggo, Mas. Ati-ati nang dalan.", meaning: "Silakan, Mas. Hati-hati di jalan." },
  { text: "Panas pol dino iki, rek.", meaning: "Panas sekali hari ini." },
  { text: "Wis mangan durung? Rawon enak lho jam sakmene.", meaning: "Sudah makan belum? Rawon enak lho jam segini." },
  { text: "Lampu abang kudu mandheg yo, rek.", meaning: "Lampu merah harus berhenti ya." },
  { text: "Alon-alon ae, Cak. Sing penting tekan.", meaning: "Pelan-pelan saja, Mas. Yang penting sampai." },
  { text: "Arep nang endi, Mas? Kok ketok bingung.", meaning: "Mau ke mana, Mas? Kok kelihatan bingung." },
  { text: "Nek nggowo mobil ojok banter-banter, akeh wong mlaku.", meaning: "Kalau bawa mobil jangan kencang-kencang, banyak orang jalan kaki." },
];

/** Kalimat berikutnya; sesekali menyebut nama jalan tempat pemain berdiri. */
export function pickLine(turn: number, street: string): Line {
  if (street && turn % 3 === 1) {
    const name = street.replace(/^Jalan /, "");
    return { text: `Iki Jalan ${name}, Cak. Ojok sampek kesasar yo.`, meaning: `Ini Jalan ${name}, Mas. Jangan sampai tersesat ya.` };
  }
  return GREETINGS[(turn * 5) % GREETINGS.length];
}

export interface Place {
  title: string;
  /** Dibaca bergantian; tiap potongan muat dalam dua baris takarir. */
  text: string[];
}

/** Keterangan singkat gedung; rujukannya dicatat di docs/CREDITS.md. */
export const PLACES: Record<string, Place> = {
  siola: {
    title: "Gedung Siola",
    text: ["Namanya singkatan nama para pengusaha yang menyewanya sekitar tahun 1960.", "Sekarang isinya Museum Surabaya dan mal pelayanan publik."],
  },
  majapahit: {
    title: "Hotel Majapahit",
    text: ["Dulu bernama Hotel Oranje, lalu Yamato pada masa pendudukan Jepang.", "Di sini, 19 September 1945, pemuda Surabaya merobek bagian biru bendera Belanda hingga tersisa merah putih."],
  },
};
