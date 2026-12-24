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
  /** Pelataran semen dan ubin di depan bangunan. */
  yard: 8,
  /** Ubin pemandu kuning untuk tunanetra. */
  tactile: 9,
} as const;
export const SURFACE_LAYERS = 10;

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
  yard: 4,
  tactile: 2,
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
  brick: 35,
  /** Isi ruangan yang terlihat dari balik kaca, lihat ROOM_LAYERS. */
  inside: 36,
  /** Kain spanduk: tenda kaki lima, gapura, dan ucapan. */
  banner: 42,
  /** Daun rapat untuk pagar hidup dan tanaman pot. */
  leaf: 45,
  /** Papan nama gedung umum, lihat PUBLIC_SIGNS di publicForms.ts. */
  publicSign: 46,
  /**
   * Rumah kampung: pintu dan jendela mengisi satu ubin penuh, lihat kampungTextures.ts.
   * Lapisan dari sini sampai akhir digambar paintHomes(); lapisan umum yang baru ditaruh sebelum ini.
   */
  homeDoor: 49,
  homeWindow: 53,
  plank: 56,
  tiles: 57,
  corrugated: 58,
  drain: 59,
  mural: 60,
  notice: 62,
  /** Huruf untuk nama kampung di gapura. */
  glyph: 63,
  /** Paving gang yang dicat kotak-kotak. */
  paver: 64,
} as const;
/** Tiap lapisan papan nama memuat empat papan bertumpuk, dan tiap lapisan reklame dua. */
export const SIGN_LAYERS = 8;
export const SIGNS_PER_LAYER = 4;
export const AD_LAYERS = 3;
/** Toko kelontong, warung makan, toko kain, ruang tamu, kantor, bengkel. */
export const ROOM_LAYERS = 6;
export const BANNER_LAYERS = 3;
export const PUBLIC_SIGN_LAYERS = 3;
export const PUBLIC_SIGNS_PER_LAYER = 4;
export const MURAL_LAYERS = 2;
export const MURALS_PER_LAYER = 2;
export const NOTICE_COLUMNS = 2;
export const NOTICE_ROWS = 4;
/** Jumlah huruf sebaris di lapisan `glyph`. */
export const GLYPH_GRID = 8;
export const FACADE_LAYERS = FACADE.paver + 1;

/** Jenis perabot jalan; nomornya sama dengan tools/map/sbymap/props.py. */
export const FURNITURE = { utilityPole: 0, cart: 1, bin: 2, bench: 3, planter: 4, shelter: 5, stopSign: 6, noParking: 7, billboard: 8, becak: 9, tent: 10, pots: 11, crates: 12, laundry: 13, flag: 14, banner: 15, gateway: 16, banana: 17, weeds: 18, alleyPole: 19, kamling: 20, stall: 21, chairs: 22, cage: 23, hump: 24, graves: 25, prayer: 26, drums: 27 } as const;
/** Jenis pagar; nomornya sama dengan tools/map/sbymap/yards.py. Mulai `drain` milik gang, lihat alleys.py. */
export const FENCE = { bars: 0, wall: 1, hedge: 2, zinc: 3, drain: 4, porch: 5, canopy: 6, plants: 7, screen: 8, cable: 9, paint: 10, palace: 11 } as const;

/** Ditambahkan ke nomor lapisan fasad yang menyala pada malam hari. */
export const LIT = 128;

export const RAISED_Y = 0.12;
export const KERB_Y = 0.14;
export const MARKING_Y = 0.012;
