// Kemas GLB supaya kecil saat diunduh; dibaca kembali oleh src/game/core/modelPack.ts.
//   node tools/models/squeeze-glb.mjs public/models/khas.glb [...]
//   node tools/models/squeeze-glb.mjs --unpack public/models/khas.glb   (untuk dibuka di Blender)
//
// Letak titik gedung dibulatkan ke 1/1024 m dan UV ke 1/4096; kendaraan sudah dibulatkan
// lebih halus oleh pack-glb.mjs dan tidak berubah. Tekstur PNG menjadi WebP.
// Berkas yang sudah dikemas dilewati, jadi aman dijalankan berulang.
import { readFileSync, writeFileSync } from "node:fs";
import { brotliCompressSync, constants } from "node:zlib";
import sharp from "sharp";
import { readGlb, unpackModel } from "../../src/game/core/modelPack.ts";

const BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const PARTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const FLOAT = 5126;
const GRID = { place: 1024, fine: 2048, uv: 4096 };
const WEBP = { quality: 90, effort: 6 };

const sent = (file) => Math.round(brotliCompressSync(file, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }).length / 1024);

function write(json, parts) {
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat(parts);
  const head = Buffer.alloc(20);
  head.write("glTF", 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + text.length + bin.length, 8);
  head.writeUInt32LE(text.length, 12);
  head.write("JSON", 16);
  const mid = Buffer.alloc(8);
  mid.writeUInt32LE(bin.length, 0);
  mid.write("BIN\0", 4, "latin1");
  return Buffer.concat([head, text, mid, bin]);
}

function packView(data, bytes, parts, step) {
  const count = data.length / (bytes * parts);
  if (!Number.isInteger(count)) throw new Error("panjang bufferView tidak pas");
  const read = (at) => (step ? Math.round(data.readFloatLE(at) * step) : bytes === 4 ? data.readUInt32LE(at) : bytes === 2 ? data.readUInt16LE(at) : data[at]);
  const spare = 32 - bytes * 8;
  const out = Buffer.alloc(data.length);
  for (let part = 0; part < parts; part++) {
    let last = 0;
    for (let i = 0; i < count; i++) {
      const value = read((i * parts + part) * bytes);
      const gap = ((value - last) << spare) >> spare;
      last = value;
      const folded = (gap << 1) ^ (gap >> 31);
      for (let b = 0; b < bytes; b++) out[(part * bytes + b) * count + i] = folded >>> (8 * b);
    }
  }
  return out;
}

async function squeeze(path) {
  const file = readFileSync(path);
  const { json, start } = readGlb(file);
  if (json.extras?.packed) return console.log(`${path}: sudah dikemas`);
  const uvs = new Set(json.meshes.flatMap((m) => m.primitives.map((p) => p.attributes.TEXCOORD_0)));
  const places = new Set(json.meshes.flatMap((m) => m.primitives.map((p) => p.attributes.POSITION)));
  const floats = (view) => {
    const { byteOffset = 0, byteLength } = json.bufferViews[view];
    return new Float32Array(file.buffer.slice(file.byteOffset + start + byteOffset, file.byteOffset + start + byteOffset + byteLength));
  };
  // Yang sudah berada di kisi halus tetap di sana.
  const fine = [...places].every((a) => floats(json.accessors[a].bufferView).every((v) => Number.isInteger(v * GRID.fine)));
  const packed = [];
  const views = json.bufferViews.map((v) => Buffer.from(file.subarray(start + (v.byteOffset ?? 0), start + (v.byteOffset ?? 0) + v.byteLength)));
  const plain = views.map((v) => Buffer.from(v));
  json.accessors.forEach((a, i) => {
    if (packed.some(([view]) => view === a.bufferView) || a.byteOffset || a.sparse) throw new Error(`${path}: susunan accessor tidak didukung`);
    const bytes = BYTES[a.componentType];
    const parts = (json.bufferViews[a.bufferView].byteStride ?? PARTS[a.type] * bytes) / bytes;
    const step = a.componentType !== FLOAT ? 0 : uvs.has(i) ? GRID.uv : fine ? GRID.fine : GRID.place;
    views[a.bufferView] = packView(plain[a.bufferView], bytes, parts, step);
    packed.push([a.bufferView, bytes, parts, step]);
    if (places.has(i)) for (const k of ["min", "max"]) a[k] = a[k].map((v) => Math.round(v * step) / step);
  });
  for (const image of json.images ?? []) {
    if (image.mimeType !== "image/png") continue;
    views[image.bufferView] = await sharp(views[image.bufferView]).webp(WEBP).toBuffer();
    image.mimeType = "image/webp";
    for (const t of json.textures) if (json.images[t.source] === image) t.extensions = { EXT_texture_webp: { source: t.source } }, delete t.source;
    for (const key of ["extensionsUsed", "extensionsRequired"]) json[key] = [...new Set([...(json[key] ?? []), "EXT_texture_webp"])];
  }
  let offset = 0;
  const parts = views.flatMap((v, i) => {
    const pad = (4 - (v.length % 4)) % 4;
    Object.assign(json.bufferViews[i], { byteOffset: offset, byteLength: v.length });
    offset += v.length + pad;
    return [v, Buffer.alloc(pad)];
  });
  json.buffers[0].byteLength = offset;
  json.extras = { ...json.extras, packed };
  const out = write(json, parts);

  // Buka lagi dan bandingkan dengan aslinya sebelum menimpa.
  const back = Buffer.from(unpackModel(out));
  const from = readGlb(back).start;
  let worst = 0;
  for (const [view, , , step] of packed) {
    const { byteOffset, byteLength } = json.bufferViews[view];
    const now = back.subarray(from + byteOffset, from + byteOffset + byteLength);
    if (!step && !now.equals(plain[view])) throw new Error(`${path}: isi berubah`);
    if (step) for (let o = 0; o < byteLength; o += 4) {
      const gap = Math.abs(now.readFloatLE(o) - plain[view].readFloatLE(o));
      if (gap > 0.51 / step) throw new Error(`${path}: titik bergeser ${gap}`);
      if (step !== GRID.uv) worst = Math.max(worst, gap);
    }
  }
  writeFileSync(path, out);
  console.log(`${path}: terkirim ${sent(file)} -> ${sent(out)} KB, geser terjauh ${(worst * 1000).toFixed(2)} mm`);
}

const [flag, ...rest] = process.argv.slice(2);
if (flag === "--unpack") for (const path of rest) writeFileSync(path, Buffer.from(unpackModel(readFileSync(path))));
else for (const path of [flag, ...rest]) await squeeze(path);
