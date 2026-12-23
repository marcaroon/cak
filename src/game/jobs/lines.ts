import type { Line } from "../people/dialog";

/** Nama untuk diucapkan: tanpa keterangan dalam kurung, dan nama panjang dipotong di batas kata. */
export function shortName(name: string): string {
  const spoken = name.replace(/\s*\(.*?\)/g, "").trim();
  if (spoken.length <= 30) return spoken;
  return spoken.slice(0, 31).replace(/\s+\S*$/, "");
}

export function boardingLine(place: string, turn: number): Line {
  const lines: Line[] = [
    { text: `Nang ${place} yo, Cak. Alon-alon ae.`, meaning: `Ke ${place} ya, Mas. Pelan-pelan saja.` },
    { text: `${place}, Cak. Wis ditunggu konco-konco.`, meaning: `${place}, Mas. Sudah ditunggu teman-teman.` },
    { text: `Sepurane suwe. Ayo nang ${place}.`, meaning: `Maaf lama. Ayo ke ${place}.` },
  ];
  return lines[turn % lines.length];
}

export const SHAKEN: Line[] = [
  { text: "Waduh, alon-alon ae, Cak!", meaning: "Waduh, pelan-pelan saja, Mas!" },
  { text: "Rek, jantungku meh copot.", meaning: "Aduh, jantungku hampir copot." },
];

export function farewell(stars: number, late: boolean): Line {
  if (late) return { text: "Rodok telat, tapi yo suwun.", meaning: "Agak telat, tapi terima kasih." };
  if (stars >= 4.7) return { text: "Suwun yo, Cak. Penak tenan numpake.", meaning: "Terima kasih, Mas. Nyaman sekali naiknya." };
  if (stars >= 3.5) return { text: "Suwun, Cak. Ati-ati nang dalan.", meaning: "Terima kasih, Mas. Hati-hati di jalan." };
  return { text: "Suwun. Mene ojok banter-banter.", meaning: "Terima kasih. Besok jangan kencang-kencang." };
}

export const LEFT_EARLY: Line = { text: "Wis, medun kene ae. Wedi aku.", meaning: "Sudah, turun di sini saja. Aku takut." };
