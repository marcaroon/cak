import table from "./streetSizes.json";

/**
 * Semua ukuran jalan dan perabotnya, dalam meter, beserta sumbernya. Dibaca juga
 * oleh tools/map/sbymap/sizes.py, jadi peta dan game selalu memakai angka yang sama.
 */
export type SizeName = keyof typeof table.sizes;

export interface StreetSize {
  what: string;
  value: number;
  min?: number;
  max?: number;
  /** standar: naskahnya dibaca. kutipan: lewat tulisan lain. cuplikan: hasil pencarian saja. taksiran: tanpa sumber. */
  basis: "standar" | "kutipan" | "cuplikan" | "taksiran";
  source?: string;
  ref?: string;
  note?: string;
  /** Selisih yang wajar bagi bentuk yang tidak rata, misalnya tajuk pohon. */
  tolerance?: number;
}

export const STREET_SIZES = table.sizes as Record<SizeName, StreetSize>;
export const SIZE_SOURCES = table.sources as Record<string, { title: string; url: string }>;
export const size = (name: SizeName): number => STREET_SIZES[name].value;
