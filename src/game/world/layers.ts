import { size } from "./streetSizes";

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
  /** Tutup bak kontrol di trotoar: pelat besi berbingkai semen. */
  lid: 10,
} as const;
export const SURFACE_LAYERS = 11;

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
  lid: 1,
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
  /** Tulisan resmi: pos polisi dan halte, lihat OFFICIAL_SIGNS di signArt.ts. */
  official: 49,
  /**
   * Rumah kampung: pintu dan jendela mengisi satu ubin penuh, lihat kampungTextures.ts.
   * Lapisan dari sini sampai akhir digambar paintHomes(); lapisan umum yang baru ditaruh sebelum ini.
   */
  homeDoor: 50,
  homeWindow: 54,
  plank: 57,
  tiles: 58,
  corrugated: 59,
  drain: 60,
  mural: 61,
  notice: 63,
  /** Huruf untuk nama kampung di gapura. */
  glyph: 64,
  /** Paving gang yang dicat kotak-kotak. */
  paver: 65,
} as const;
/** Tiap lapisan papan nama memuat empat papan bertumpuk, dan tiap lapisan reklame dua. */
export const SIGN_LAYERS = 8;
export const SIGNS_PER_LAYER = 4;
export const AD_LAYERS = 3;
/** Toko kelontong, warung makan, toko kain, ruang tamu, kantor, bengkel. */
export const ROOM_LAYERS = 6;
export const BANNER_LAYERS = 3;
/** Baris di lapisan `official`, dari bawah. */
export const OFFICIAL = { police: 0, halt: 1, grass: 2, park: 3 } as const;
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
export const FURNITURE = { utilityPole: 0, cart: 1, bin: 2, bench: 3, planter: 4, shelter: 5, stopSign: 6, noParking: 7, billboard: 8, becak: 9, tent: 10, pots: 11, crates: 12, laundry: 13, flag: 14, banner: 15, gateway: 16, banana: 17, weeds: 18, alleyPole: 19, kamling: 20, stall: 21, chairs: 22, cage: 23, hump: 24, graves: 25, prayer: 26, drums: 27, bollard: 28, shrub: 29, policePost: 30 } as const;
/** Jenis pagar; nomornya sama dengan tools/map/sbymap/yards.py. Mulai `drain` milik gang, lihat alleys.py. */
export const FENCE = { bars: 0, wall: 1, hedge: 2, zinc: 3, drain: 4, porch: 5, canopy: 6, plants: 7, screen: 8, cable: 9, paint: 10, palace: 11 } as const;

/** Ditambahkan ke nomor lapisan fasad yang menyala pada malam hari. */
export const LIT = 128;

export const KERB_Y = size("kerbHeight");
/** Trotoar sedikit lebih rendah daripada puncak kerbnya. */
export const RAISED_Y = KERB_Y - 0.02;
export const MARKING_Y = 0.012;
/** Ikatan kabel internet di tiang listrik, di bawah palang kabel listrik. */
export const TELECOM_Y = size("utilityPole") - 1.55;

/** Pelat nama jalan: sisi bawah, panjang, dan tinggi. */
export const PLATE = { y: RAISED_Y + size("streetSignBottom"), w: size("streetSignWidth"), h: size("streetSignHeight") } as const;

/** Papan nama taman: tembok rendah dengan pelat yang sama, sedikit lebih besar. */
export const PARK_PLATE = { y: RAISED_Y + 0.42, w: 2.2, h: 0.53 } as const;

/** Pintu depan di lapisan `houseDoor`, bagian dari satu petak muka rumah selebar HOUSE_BAY meter. */
export const HOUSE_DOOR = { w: 0.27, h: 0.7 } as const;
export const HOUSE_BAY = 4.4;

/** Jenis lampu; nomornya sama dengan tools/map/sbymap/props.py. */
export const LAMP = { street: 0, classic: 1, arterial: 2, park: 3 } as const;
/** Titik cahaya tiap jenis lampu: jarak dari tiang, tinggi dari trotoar, dan ukuran pendarnya. */
export const LAMP_BULBS: readonly (readonly [out: number, y: number, glow: number])[][] = [
  [[size("lampStreetArm"), size("lampStreet") - 0.14, 1.5]],
  [[-0.75, 4.12, 0.95], [0.75, 4.12, 0.95], [0, 4.82, 0.95]],
  [[size("lampArterialArm"), size("lampArterial") - 0.14, 1.7]],
  [[0, size("lampPark") - 0.24, 1.05]],
];
/** Kolam cahaya di tanah: jarak titik tengahnya dari tiang, jari-jari, dan kuatnya. */
export const LAMP_POOLS: readonly (readonly [out: number, radius: number, power: number])[] = [
  [2.4, 20, 2.3],
  [0, 17, 2.1],
  [3.2, 24, 2.5],
  [0, 11, 1.5],
];
