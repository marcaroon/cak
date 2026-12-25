// Perkecil GLB kendaraan tanpa mengubah bentuknya.
//   node tools/models/pack-glb.mjs public/models/vehicles/traffic.glb [...]
//
// Letak titik dibulatkan ke 1/2048 m dan tetap float32 (dibaca langsung oleh tes dan penyok),
// arah permukaan menjadi int16 berlangkah 1/1023, warna menjadi 16 bit, titik kembar disatukan,
// UV yang tidak dipakai dibuang, lalu titik diurutkan menurut pemakaian supaya gzip bekerja.
// Aman dijalankan berulang pada berkas yang sama.
import { readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const ARRAYS = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const PARTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const FULL = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

function read(file) {
  const bytes = readFileSync(file);
  const length = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + length).toString("utf8"));
  const start = 28 + length;
  const values = (index) => {
    const a = json.accessors[index];
    const v = json.bufferViews[a.bufferView];
    const Type = ARRAYS[a.componentType];
    const parts = PARTS[a.type];
    const stride = v.byteStride ?? parts * Type.BYTES_PER_ELEMENT;
    const out = new Float64Array(a.count * parts);
    const from = start + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const get = { 5120: "getInt8", 5121: "getUint8", 5122: "getInt16", 5123: "getUint16", 5125: "getUint32", 5126: "getFloat32" }[a.componentType];
    for (let i = 0; i < a.count; i++) for (let k = 0; k < parts; k++) out[i * parts + k] = view[get](from + i * stride + k * Type.BYTES_PER_ELEMENT, true) / (a.normalized ? FULL[a.componentType] : 1);
    return { data: out, parts, count: a.count };
  };
  return { json, values, size: bytes.length };
}

function pack(file) {
  const { json, values, size } = read(file);
  if (json.extras?.packed) return console.log(`${file}: sudah dikemas squeeze-glb.mjs, dilewati`);
  const chunks = [];
  let offset = 0;
  const views = [];
  const accessors = [];
  const push = (array, target, stride) => {
    const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength);
    const pad = (4 - (bytes.length % 4)) % 4;
    views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, ...(stride && { byteStride: stride }), target });
    chunks.push(bytes, Buffer.alloc(pad));
    offset += bytes.length + pad;
    return views.length - 1;
  };
  const textured = new Set((json.materials ?? []).flatMap((m, i) => (JSON.stringify(m).includes("Texture") ? [i] : [])));
  for (const mesh of json.meshes) {
    for (const prim of mesh.primitives) {
      const { POSITION, NORMAL, TEXCOORD_0, COLOR_0 } = prim.attributes;
      const place = values(POSITION);
      const facing = values(NORMAL);
      // Kendaraan lalu lintas menyimpan kelas permukaan di UV; model detail hanya membutuhkannya bila bertekstur.
      const uv = TEXCOORD_0 !== undefined && (COLOR_0 !== undefined || textured.has(prim.material)) ? values(TEXCOORD_0) : null;
      const color = COLOR_0 !== undefined ? values(COLOR_0) : null;
      const index = prim.indices === undefined ? Float64Array.from({ length: place.count }, (_, i) => i) : values(prim.indices).data;
      const seen = new Map();
      const rows = [];
      const order = [];
      for (const i of index) {
        const row = [];
        for (let k = 0; k < 3; k++) row.push(Math.round(place.data[i * 3 + k] * 2048) / 2048);
        const n = [0, 1, 2].map((k) => facing.data[i * 3 + k]);
        const long = Math.hypot(...n) || 1;
        for (const v of n) row.push(Math.round((v / long) * 1023));
        if (uv) for (let k = 0; k < 2; k++) row.push(Math.round(uv.data[i * 2 + k] * 4096) / 4096);
        if (color) for (let k = 0; k < 3; k++) row.push(Math.round(color.data[i * color.parts + k] * 4095));
        const key = row.join();
        let at = seen.get(key);
        if (at === undefined) {
          seen.set(key, (at = rows.length));
          rows.push(row);
        }
        order.push(at);
      }
      const n = rows.length;
      const position = new Float32Array(n * 3);
      const normal = new Int16Array(n * 4);
      const coords = uv && new Float32Array(n * 2);
      const paint = color && new Uint16Array(n * 4);
      const [low, high] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
      rows.forEach((row, i) => {
        for (let k = 0; k < 3; k++) {
          position[i * 3 + k] = row[k];
          low[k] = Math.min(low[k], row[k]);
          high[k] = Math.max(high[k], row[k]);
          normal[i * 4 + k] = Math.round((row[3 + k] / 1023) * 32767);
        }
        if (coords) coords.set([row[6], row[7]], i * 2);
        if (paint) paint.set([...row.slice(uv ? 8 : 6).map((v) => Math.round((v / 4095) * 65535)), 65535], i * 4);
      });
      const add = (accessor) => accessors.push(accessor) - 1;
      prim.attributes = {
        POSITION: add({ bufferView: push(position, 34962), componentType: 5126, count: n, type: "VEC3", min: low, max: high }),
        NORMAL: add({ bufferView: push(normal, 34962, 8), componentType: 5122, normalized: true, count: n, type: "VEC3" }),
        ...(coords && { TEXCOORD_0: add({ bufferView: push(coords, 34962), componentType: 5126, count: n, type: "VEC2" }) }),
        ...(paint && { COLOR_0: add({ bufferView: push(paint, 34962), componentType: 5123, normalized: true, count: n, type: "VEC4" }) }),
      };
      const list = n > 65535 ? Uint32Array.from(order) : Uint16Array.from(order);
      prim.indices = add({ bufferView: push(list, 34963), componentType: n > 65535 ? 5125 : 5123, count: order.length, type: "SCALAR" });
    }
  }
  Object.assign(json, { accessors, bufferViews: views, buffers: [{ byteLength: offset }] });
  for (const key of ["extensionsUsed", "extensionsRequired"]) json[key] = [...new Set([...(json[key] ?? []), "KHR_mesh_quantization"])];
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const head = Buffer.alloc(20);
  head.write("glTF", 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + text.length + offset, 8);
  head.writeUInt32LE(text.length, 12);
  head.write("JSON", 16);
  const mid = Buffer.alloc(8);
  mid.writeUInt32LE(offset, 0);
  mid.write("BIN\0", 4, "latin1");
  const out = Buffer.concat([head, text, mid, ...chunks]);
  writeFileSync(file, out);
  console.log(`${file}: ${Math.round(size / 1024)} -> ${Math.round(out.length / 1024)} KB, gzip ${Math.round(gzipSync(out).length / 1024)} KB`);
}

for (const file of process.argv.slice(2)) pack(file);
