/**
 * Nomor lapisan texture array. Dipakai bersama oleh worker (menulis atribut
 * vertex) dan texture factory (menggambar isinya).
 */
export const SURFACE = {
  asphalt: 0,
  paving: 1,
  sidewalk: 2,
  ground: 3,
  grass: 4,
  marking: 5,
  kerb: 6,
  concrete: 7,
} as const;
export const SURFACE_LAYERS = 8;

/** Ukuran satu ubin tekstur dalam meter. Harus membagi habis ukuran chunk agar sambungan antar chunk menyatu. */
export const SURFACE_TILE: Record<keyof typeof SURFACE, number> = {
  asphalt: 8,
  paving: 4,
  sidewalk: 4,
  ground: 16,
  grass: 8,
  marking: 4,
  kerb: 2,
  concrete: 4,
};

export const FACADE = {
  blank: 0,
  roofFlat: 1,
  roofTile: 2,
  roofMetal: 3,
  shutterGrey: 4,
  shutterColor: 5,
  shopGlass: 6,
  warung: 7,
  shutterHalf: 8,
  houseDoor: 9,
  garage: 10,
  arcade: 11,
  lobby: 12,
  windowPlain: 13,
  windowAc: 14,
  balcony: 15,
  jalousie: 16,
  roster: 17,
  strip: 18,
  curtain: 19,
  mallPanel: 20,
  civic: 21,
  arch: 22,
  metal: 23,
  sign: 24,
  ads: 32,
} as const;
/** Tiap lapisan papan nama memuat empat papan bertumpuk, dan tiap lapisan reklame dua. */
export const SIGN_LAYERS = 8;
export const SIGNS_PER_LAYER = 4;
export const AD_LAYERS = 3;
export const FACADE_LAYERS = FACADE.ads + AD_LAYERS;

/** Jenis perabot jalan; nomornya sama dengan tools/map/sbymap/props.py. */
export const FURNITURE = { utilityPole: 0, cart: 1, bin: 2, bench: 3, planter: 4, shelter: 5, stopSign: 6, noParking: 7, billboard: 8, becak: 9 } as const;

/** Ditambahkan ke nomor lapisan fasad yang menyala pada malam hari. */
export const LIT = 128;

export const RAISED_Y = 0.12;
export const KERB_Y = 0.14;
export const MARKING_Y = 0.012;
