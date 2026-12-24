import type { Greeting, Line } from "../dialog";

/** Cara pemain menyapa. */
export type Attitude = "friendly" | "rude";

/**
 * Tanggapan warga saat disapa ketus. Pilihan pertama selalu meminta maaf dan
 * meredakannya, yang kedua tetap ketus. Tidak ada ancaman atau perkelahian.
 */
const SNUBS: Greeting[] = [
  {
    text: "Lho, kok judhes, Cak? Aku salah opo?", meaning: "Lho, kok judes, Mas? Aku salah apa?",
    replies: [
      { label: "Maaf, lagi capek", text: "Yo wis, gak popo. Leren dhisik, Cak.", meaning: "Ya sudah, tidak apa-apa. Istirahat dulu, Mas." },
      { label: "Minggir saja", text: "Dalan ombo ngene, kok aku sing minggir.", meaning: "Jalan selebar ini, kok aku yang minggir." },
    ],
  },
  {
    text: "Walah, wong saiki gak iso alus ta?", meaning: "Walah, orang sekarang tidak bisa halus, ya?",
    replies: [
      { label: "Maaf, Cak", text: "Nah, ngono lak enak dirungokno.", meaning: "Nah, begitu kan enak didengar." },
      { label: "Bukan urusanmu", text: "Sak karepmu wis, aku tak mlaku.", meaning: "Terserah kamu, aku jalan saja." },
    ],
  },
  {
    text: "Heh, sopan sithik, po'o!", meaning: "Heh, sopan sedikit, dong!",
    replies: [
      { label: "Iya, saya salah", text: "Oke, Cak. Tak sepuro.", meaning: "Oke, Mas. Kumaafkan." },
      { label: "Biar saja", text: "Mugo-mugo atimu gak mendhung terus, Cak.", meaning: "Semoga hatimu tidak mendung terus, Mas." },
    ],
  },
  {
    text: "Isuk-isuk wis nesu. Durung ngopi, yo?", meaning: "Pagi-pagi sudah marah. Belum ngopi, ya?",
    replies: [
      { label: "Betul, maaf ya", text: "Ngopi dhisik, Rek. Ben padhang pikirane.", meaning: "Ngopi dulu. Biar terang pikirannya." },
      { label: "Jangan sok tahu", text: "Yo wis, tak tinggal wae timbang rame.", meaning: "Ya sudah, kutinggal saja daripada ribut." },
    ],
  },
  {
    text: "Aku lak mung liwat, Cak. Kok disengeni?", meaning: "Aku kan cuma lewat, Mas. Kok dimarahi?",
    replies: [
      { label: "Maaf, salah orang", text: "Oalah! Tak kiro onok opo.", meaning: "Oalah! Kukira ada apa." },
      { label: "Ya sana lewat", text: "Iyo, iyo. Ojok ngegas.", meaning: "Iya, iya. Jangan ngegas." },
    ],
  },
];
const MORNING = 3;

/** Orang yang sedang berjualan menanggapi dengan lebih sabar. */
const SELLER: Greeting = {
  text: "Sabar, Cak. Dodolanku ora tau nyakiti sopo-sopo.", meaning: "Sabar, Mas. Daganganku tidak pernah menyakiti siapa pun.",
  replies: [
    { label: "Maaf, Cak", text: "Gak popo. Mampir maneh, yo.", meaning: "Tidak apa-apa. Mampir lagi, ya." },
    { label: "Biasa saja", text: "Yo wis, sing penting sehat.", meaning: "Ya sudah, yang penting sehat." },
  ],
};

/** Balasan warga untuk sapaan ketus; `hour` menghindari kalimat pagi pada malam hari. */
export function snub(turn: number, hour: number, seller: boolean): Greeting {
  if (seller) return SELLER;
  const list = hour >= 4 && hour < 11 ? SNUBS : SNUBS.filter((_, i) => i !== MORNING);
  return list[turn % list.length];
}

const REASONS: Line[] = [
  { text: "Kiri, Cak!", meaning: "Kiri, Pak!" },
  { text: "Kiri ngarep, Pak!", meaning: "Kiri depan, Pak!" },
];
/** Aba-aba penumpang yang ingin turun. */
export const stopCall = (turn: number): Line => REASONS[turn % REASONS.length];
