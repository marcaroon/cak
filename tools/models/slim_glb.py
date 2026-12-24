"""Kecilkan GLB dengan warna titik 8 bit; Blender selalu menulisnya 16 bit. Bentuk tidak berubah."""
import json
import struct
import sys
from array import array
from pathlib import Path

UNSIGNED_BYTE, UNSIGNED_SHORT = 5121, 5123


def slim(path):
    data = Path(path).read_bytes()
    size = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20:20 + size])
    blob = data[28 + size:]
    colors = {p["attributes"]["COLOR_0"] for m in doc["meshes"] for p in m["primitives"] if "COLOR_0" in p["attributes"]}
    wide = {doc["accessors"][i]["bufferView"] for i in colors if doc["accessors"][i]["componentType"] == UNSIGNED_SHORT}
    out = bytearray()
    for i, view in enumerate(doc["bufferViews"]):
        start = view.get("byteOffset", 0)
        part = blob[start:start + view["byteLength"]]
        if i in wide:
            part = bytes((v + 128) // 257 for v in array("H", part))
        view["byteOffset"], view["byteLength"] = len(out), len(part)
        out += part + bytes(-len(part) % 4)
    for i in colors:
        doc["accessors"][i]["componentType"] = UNSIGNED_BYTE
        doc["accessors"][i].pop("min", None)
        doc["accessors"][i].pop("max", None)
    doc["buffers"][0]["byteLength"] = len(out)
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    Path(path).write_bytes(struct.pack("<4sIIII", b"glTF", 2, 28 + len(text) + len(out), len(text), 0x4E4F534A) + text
                           + struct.pack("<II", len(out), 0x004E4942) + out)
    print(f"{Path(path).name}: {len(data) / 1e6:.2f} MB menjadi {(28 + len(text) + len(out)) / 1e6:.2f} MB")


if __name__ == "__main__":
    slim(sys.argv[1])
