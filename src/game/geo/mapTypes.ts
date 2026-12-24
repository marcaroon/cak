/** Bentuk berkas hasil tools/map. Angka mesh dalam sentimeter relatif ke pojok chunk. */
export interface FlatMesh {
  v: number[];
  i: number[];
}

export interface BuildingData {
  id: string;
  /** Jumlah vertex tiap cincin: luar lalu lubang. */
  r: number[];
  v: number[];
  i: number[];
  h: number;
  /** 0 rumah, 1 ruko, 2 kantor, 3 mal, 4 publik, 5 landmark. */
  s: number;
  l: number;
  k: number;
  m?: number;
  f?: number[];
  p?: [number, number, number, number, number];
  /** Rumah kampung: watak, sisi berpintu, letak pintu (persen), lalu sisi lain yang menghadap gang. */
  a?: number[];
  lm?: string;
  e?: 1;
  /** Model landmark yang menutup pandangan sampai setinggi `h`. */
  o?: 1;
  /** Kegunaan gedung umum (lihat world/publicForms.ts), dan 1 bila ini gedung utama di lahannya. */
  u?: [string, 0 | 1];
}

export interface ChunkData {
  id: string;
  origin: [number, number];
  asphalt: FlatMesh;
  paving: FlatMesh;
  sidewalk: FlatMesh;
  ground: FlatMesh;
  green: FlatMesh;
  water: FlatMesh;
  markings: FlatMesh;
  /** Pelataran semen di depan toko dan kantor. */
  yard: FlatMesh;
  /** Jalur ubin pemandu di trotoar. */
  tactile: FlatMesh;
  /** Bekas galian kabel dan pipa yang ditambal, memanjang di aspal. */
  patches?: FlatMesh;
  /** Tutup bak kontrol di trotoar: x, z, sudut. */
  lids?: [number, number, number][];
  /** Tepi aspal bertrotoar. Aspal berada di sisi (-dz, dx) dari arah garis. */
  kerbs: number[][];
  /** Tepi aspal di mulut gang: kerb diturunkan menjadi bidang miring. */
  ramps: number[][];
  banks: number[][];
  buildings: BuildingData[];
  trees: [number, number, number, number][];
  lamps: [number, number, number, number][];
  /** x, z, arah, nama; angka kelima 1 berarti papan taman yang rendah. */
  signs: [x: number, z: number, heading: number, name: string, park?: number][];
  /** Perabot jalan: x, z, sudut, jenis (lihat FURNITURE di world/layers.ts), dan setengah lebar untuk gapura. */
  furniture: [number, number, number, number, number?, string?][];
  /** Ruas pagar: jenis (lihat FENCE), warna 0..1, x0, z0, x1, z1, lalu ukuran tambahan untuk ruas gang. */
  fences: [number, number, number, number, number, number, ...number[]][];
  /** Bentang kabel antar tiang utilitas: x0, z0, x1, z1. */
  wires: [number, number, number, number][];
  footbridges: number[][];
}

export type ParkedKind = "motor" | "mpv" | "hatchback" | "angkot" | "pickup";
export type PlaceKind = "food" | "market" | "hotel" | "public" | "worship" | "school" | "office";

export interface SignalFile {
  /** Lama hijau tiap fase dan jeda merah semua arah untuk penyeberangan tunggal, detik. */
  junctions: { x: number; z: number; green: number[]; red: number }[];
  /** simpang, fase, edge, searah edge (1/0), jarak di arah jalan (cm), x, z (cm), sudut atan2(dz, dx). */
  heads: [number, number, number, 0 | 1, number, number, number, number][];
}

export interface Gate {
  x: number;
  z: number;
  dx: number;
  dz: number;
  halfWidth: number;
  s: number;
  street: string;
}

export interface RouteData {
  id: string;
  title: string;
  subtitle: string;
  length: number;
  start: Gate;
  checkpoints: Gate[];
  path: [number, number][];
  edges: [number, number][];
  streets: string[];
}

export interface GraphFile {
  names: string[];
  edges: {
    w: number;
    n: number;
    c: string;
    a: number;
    b: number;
    o: 0 | 1;
    l: number;
    wd: number;
    /** Lebar trotoar di tiap sisi, meter; 0 bila tidak ada. */
    sw?: number;
    ws: string;
    k: 0 | 1;
    p: number[];
  }[];
  /** jenis, way asal, simpul, way tujuan. */
  restrictions: [string, number, number, number][];
  signals: SignalFile;
  /** Zebra cross: edge dan jarak dari awal edge (cm). */
  crossings: [number, number][];
  /** jenis, nama, x, z (cm), edge terdekat, jarak dari awal edge (cm). */
  places: [PlaceKind, string, number, number, number, number][];
  /** jenis, x, z (cm), sudut atan2(dz, dx). */
  parked: [ParkedKind, number, number, number][];
  water: number[][];
  minor: number[][];
}

export interface MapManifest {
  schema: number;
  mapId: string;
  version: string;
  title: string;
  crs: string;
  origin: { easting: number; northing: number };
  chunkSize: number;
  chunks: string[];
  waterLevel: number;
  boundary: [number, number][];
  /** Potongan batas area yang memotong jalan: x0, z0, x1, z1. */
  barriers: number[][];
  spawn: Gate;
  landmarks: Record<string, [number, number]>;
  /** Nama taman yang punya papan nama. */
  parks?: string[];
  /** Fasad khas tanpa cerita warga: nama simpul di tunjungan.glb dan titik beratnya. */
  facades: Record<string, [number, number]>;
  /** Tempat khas kota di khas.glb: nama simpul dan titik beratnya. */
  icons: Record<string, [number, number]>;
  /** Gedung tinggi seluruh peta, koordinatnya dari titik asal peta. */
  skyline: BuildingData[];
  source: { provider: string; license: string; attribution: string; attributionUrl: string; snapshot: string; sha256: string };
  /** Asal tinggi gedung yang diukur dari citra satelit. */
  heights: { provider: string; license: string; attribution: string; attributionUrl: string; sha256: string };
  stats: { playableAreaKm2: number; importedAreaKm2: number; drivableKm: number; coreKm: number; buildings: number };
}
