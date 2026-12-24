import type { Line } from "./dialog";

/** Sebab seseorang marah, dari nyaris tertabrak sampai motornya dijatuhkan. */
export type Grievance = "close" | "nudge" | "hit" | "bump" | "driver" | "rider" | "stall";

const LINES: Record<Grievance | "witness" | "sorry", readonly Line[]> = {
  close: [
    { text: "Matane, Cak! Ndelok dalan!", meaning: "Matanya, Mas! Lihat jalan!" },
    { text: "Jangkrik! Meh ae ketabrak!", meaning: "Sialan! Hampir saja tertabrak!" },
    { text: "Ojok ugal-ugalan, rek!", meaning: "Jangan ugal-ugalan!" },
    { text: "Iki trotoar, guduk sirkuit!", meaning: "Ini trotoar, bukan sirkuit!" },
    { text: "Gendheng ta koen?!", meaning: "Gila ya kamu?!" },
  ],
  nudge: [
    { text: "He, alon-alon! Onok wong!", meaning: "Hei, pelan-pelan! Ada orang!" },
    { text: "Klakson po'o, ojok nyenggol!", meaning: "Klakson dong, jangan menyenggol!" },
    { text: "Mundur, Cak! Mundur!", meaning: "Mundur, Mas! Mundur!" },
  ],
  hit: [
    { text: "Aduh, sikilku! Tanggung jawab, Cak!", meaning: "Aduh, kakiku! Tanggung jawab, Mas!" },
    { text: "Mudhuno koen! Ojok mlayu!", meaning: "Turun kamu! Jangan lari!" },
    { text: "Tak laporno polisi koen!", meaning: "Kulaporkan polisi kamu!" },
    { text: "Loro kabeh awakku, rek!", meaning: "Sakit semua badanku!" },
  ],
  bump: [
    { text: "He, nek mlaku sing bener!", meaning: "Hei, kalau jalan yang benar!" },
    { text: "Ati-ati, rek! Ojok nyeruduk!", meaning: "Hati-hati! Jangan menyeruduk!" },
    { text: "Kesusu nang endi, se?", meaning: "Buru-buru ke mana, sih?" },
  ],
  driver: [
    { text: "Mobilku penyok, Cak! Yok opo iki?!", meaning: "Mobilku penyok, Mas! Bagaimana ini?!" },
    { text: "Iso nyetir gak, se?", meaning: "Bisa menyetir tidak, sih?" },
    { text: "Ganti rugi! Iki mobil kreditan!", meaning: "Ganti rugi! Ini mobil kreditan!" },
  ],
  rider: [
    { text: "Motorku ajur, rek!", meaning: "Motorku hancur!" },
    { text: "Untung gak nemen-nemen!", meaning: "Untung tidak parah!" },
    { text: "Koen iki iso nyetir ta gak?!", meaning: "Kamu ini bisa menyetir tidak?!" },
  ],
  stall: [
    { text: "Daganganku ambyar kabeh, Cak!", meaning: "Daganganku berantakan semua, Mas!" },
    { text: "Woi! Ganti rugi, rek!", meaning: "Woi! Ganti rugi!" },
    { text: "Modalku entek iki, Cak!", meaning: "Modalku habis ini, Mas!" },
    { text: "Dalan ombo ngono kok nyasar mrene!", meaning: "Jalan selebar itu kok nyasar ke sini!" },
  ],
  witness: [
    { text: "Rek, onok wong ketabrak!", meaning: "Eh, ada orang tertabrak!" },
    { text: "Videoen, rek! Ben viral!", meaning: "Videokan! Biar viral!" },
    { text: "Catet plate! Catet plate!", meaning: "Catat pelatnya! Catat pelatnya!" },
  ],
  sorry: [
    { text: "Yo wis, gak popo. Sing ati-ati yo.", meaning: "Ya sudah, tidak apa-apa. Hati-hati ya." },
    { text: "Iyo, Cak. Ojok dibaleni maneh.", meaning: "Iya, Mas. Jangan diulangi lagi." },
    { text: "Untung aku sabar, rek.", meaning: "Untung aku sabar." },
  ],
};

/** Kalimat bergiliran, supaya umpatan yang sama tidak terdengar dua kali berturut-turut. */
export class Outbursts {
  private readonly turn = new Map<string, number>();

  constructor(private readonly random: () => number) {}

  next(why: keyof typeof LINES): Line {
    const list = LINES[why];
    const at = this.turn.get(why) ?? Math.floor(this.random() * list.length);
    this.turn.set(why, at + 1);
    return list[at % list.length];
  }
}

export const ALL_LINES = LINES;
