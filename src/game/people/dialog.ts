export interface Line {
  /** Suroboyoan. */
  text: string;
  /** Arti dalam bahasa Indonesia. */
  meaning: string;
}

export interface Reply extends Line {
  /** Jawaban pendek pemain. Teks dan arti di atas adalah balasan warga. */
  label: string;
}

export interface Greeting extends Line {
  replies: readonly [Reply, Reply];
}

const GREETINGS: Greeting[] = [
  {
    text: "Yo opo kabare, Cak? Sehat?", meaning: "Apa kabar, Mas? Sehat?",
    replies: [
      { label: "Sehat, kamu?", text: "Apik, Cak. Bar mlaku-mlaku iki.", meaning: "Baik, Mas. Baru selesai jalan-jalan." },
      { label: "Agak capek", text: "Lungguh dhisik, Rek. Ojok dipeksa.", meaning: "Duduk dulu. Jangan dipaksakan." },
    ],
  },
  {
    text: "Monggo, Mas. Ati-ati nang dalan.", meaning: "Silakan, Mas. Hati-hati di jalan.",
    replies: [
      { label: "Terima kasih", text: "Sami-sami, Mas. Slamet tekan omah, yo.", meaning: "Sama-sama, Mas. Semoga selamat sampai rumah." },
      { label: "Ramai, ya?", text: "Iyo, motor akeh sing nyelip.", meaning: "Iya, banyak motor yang menyelip." },
    ],
  },
  {
    text: "Panas pol dino iki, rek.", meaning: "Panas sekali hari ini.",
    replies: [
      { label: "Cari tempat teduh", text: "Nang ngisor wit ae, isih ono angin.", meaning: "Di bawah pohon saja, masih ada angin." },
      { label: "Enaknya minum apa?", text: "Es degan, Cak. Seger pol!", meaning: "Es kelapa muda, Mas. Segar sekali!" },
    ],
  },
  {
    text: "Wis mangan durung? Rawon enak lho jam sakmene.", meaning: "Sudah makan belum? Rawon enak lho jam segini.",
    replies: [
      { label: "Belum, lapar nih", text: "Rawone tambah endhog asin, luwih mantep.", meaning: "Tambah telur asin ke rawonnya, lebih enak." },
      { label: "Baru saja makan", text: "Wah, aku malah durung mangan!", meaning: "Wah, aku malah belum makan!" },
    ],
  },
  {
    text: "Lampu abang kudu mandheg yo, rek.", meaning: "Lampu merah harus berhenti ya.",
    replies: [
      { label: "Siap, Cak", text: "Ngenteni ijo sedhelo ae, kok.", meaning: "Menunggu hijau cuma sebentar, kok." },
      { label: "Ada kamera?", text: "Ono, Cak. Garis mandhege yo deloken.", meaning: "Ada, Mas. Perhatikan juga garis hentinya." },
    ],
  },
  {
    text: "Alon-alon ae, Cak. Sing penting tekan.", meaning: "Pelan-pelan saja, Mas. Yang penting sampai.",
    replies: [
      { label: "Lagi santai", text: "Pas, iso ambek ndelok kutha.", meaning: "Pas sekali, bisa sambil melihat kota." },
      { label: "Sedang buru-buru", text: "Ojok lali ndelok spion nek arep belok.", meaning: "Jangan lupa melihat spion kalau mau belok." },
    ],
  },
  {
    text: "Arep nang endi, Mas? Kok ketok bingung.", meaning: "Mau ke mana, Mas? Kok kelihatan bingung.",
    replies: [
      { label: "Cari jalan", text: "Coba bukak petane, Cak. Deloken jeneng dalane.", meaning: "Coba buka petanya, Mas. Lihat nama jalannya." },
      { label: "Cuma jalan-jalan", text: "Nek ngono, monggo diterusno, Cak.", meaning: "Kalau begitu, silakan lanjut, Mas." },
    ],
  },
  {
    text: "Nek nggowo mobil ojok banter-banter, akeh wong mlaku.", meaning: "Kalau bawa mobil jangan kencang-kencang, banyak orang jalan kaki.",
    replies: [
      { label: "Saya pelan-pelan", text: "Suwun, Cak. Aku yo arep nyebrang.", meaning: "Terima kasih, Mas. Aku juga mau menyeberang." },
      { label: "Saya jalan kaki", text: "Podho, Rek. Aku yo luwih seneng mlaku.", meaning: "Sama. Aku juga lebih suka jalan kaki." },
    ],
  },
];

/** Kalimat berikutnya, sesekali menyebut nama jalan tempat pemain berdiri. */
export function pickLine(turn: number, street: string): Greeting {
  if (street && turn % 3 === 1) {
    const name = street.replace(/^Jalan /, "");
    return {
      text: `Iki Jalan ${name}, Cak. Ojok sampek kesasar yo.`,
      meaning: `Ini Jalan ${name}, Mas. Jangan sampai tersesat ya.`,
      replies: [
        { label: "Ulangi namanya", text: `Jalan ${name}, Cak.`, meaning: `Jalan ${name}, Mas.` },
        { label: "Sudah hafal", text: "Wah, luwih apal timbang aku!", meaning: "Wah, lebih hafal daripada aku!" },
      ],
    };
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
