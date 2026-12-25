/**
 * GLB di public/models disimpan sebagai selisih antartitik yang dipisah per byte. Bentuk itu
 * dimampatkan jauh lebih kecil saat dikirim, dan ukurannya sama persis dengan aslinya, jadi
 * semua letak di berkas tetap berlaku. Dikemas oleh tools/models/squeeze-glb.mjs.
 */

/** Nomor bufferView, byte per angka, angka per titik, dan langkah per satuan (0 bila bukan pecahan). */
export type PackedView = [view: number, bytes: number, parts: number, step: number];

interface GltfFile {
  extras?: { packed?: PackedView[] };
  bufferViews: { byteOffset?: number; byteLength: number }[];
}

export interface Glb<T> {
  json: T;
  /** Letak data biner di berkas. */
  start: number;
}

export function readGlb<T>(file: Uint8Array): Glb<T> {
  const size = new DataView(file.buffer, file.byteOffset, file.byteLength).getUint32(12, true);
  return { json: JSON.parse(new TextDecoder().decode(file.subarray(20, 20 + size))) as T, start: 28 + size };
}

/** Kembalikan GLB ke bentuk biasa. Berkas yang tidak dikemas tidak diubah. */
export function unpackModel(file: Uint8Array): ArrayBuffer {
  const out = new Uint8Array(file);
  const { json, start } = readGlb<GltfFile>(out);
  for (const [index, bytes, parts, step] of json.extras?.packed ?? []) {
    const { byteOffset = 0, byteLength } = json.bufferViews[index];
    unpackView(out.subarray(start + byteOffset, start + byteOffset + byteLength), bytes, parts, step);
  }
  return out.buffer;
}

/** Semua bagian GLB mulai di kelipatan empat byte, jadi bisa ditulis langsung sebagai larik angka. */
function unpackView(data: Uint8Array, bytes: number, parts: number, step: number): void {
  const from = data.slice();
  const size = data.length / bytes;
  const to = bytes === 1 ? data
    : bytes === 2 ? new Uint16Array(data.buffer, data.byteOffset, size)
    : step ? new Float32Array(data.buffer, data.byteOffset, size)
    : new Uint32Array(data.buffer, data.byteOffset, size);
  const count = size / parts;
  for (let part = 0; part < parts; part++) {
    const [a, b, c, d] = [0, 1, 2, 3].map((k) => (part * bytes + k) * count);
    let value = 0;
    for (let i = 0; i < count; i++) {
      const folded = from[a + i] | (bytes > 1 ? from[b + i] << 8 : 0) | (bytes > 2 ? (from[c + i] << 16) | (from[d + i] << 24) : 0);
      // Selisih negatif dilipat ke bilangan ganjil.
      value = (value + ((folded >>> 1) ^ -(folded & 1))) | 0;
      to[i * parts + part] = step ? value / step : value;
    }
  }
}
