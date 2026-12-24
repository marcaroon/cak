"""Denah gedung dari chunk peta, garis fasad, dan huruf timbul."""
import json
import math

import bpy
from common import ROOT, activate, apply_transform
from mathutils import Vector


def load(name):
    base = ROOT / "public/maps/surabaya-pusat"
    base = base / json.loads((base / "latest.json").read_text())["version"]
    manifest = json.loads((base / "manifest.json").read_text(encoding="utf-8"))
    cx, cz = {**manifest["landmarks"], **manifest["facades"], **manifest.get("icons", {})}[name]
    for cid in manifest["chunks"]:
        chunk = json.loads((base / "chunks" / f"{cid}.json").read_text(encoding="utf-8"))
        for b in chunk["buildings"]:
            if b.get("lm") == name:
                ox, oz = chunk["origin"]
                pts = [Vector((ox + b["v"][i] / 100 - cx, -(oz + b["v"][i + 1] / 100 - cz))) for i in range(0, len(b["v"]), 2)]
                rings, k = [], 0
                for n in b["r"]:
                    rings.append(pts[k : k + n])
                    k += n
                return rings
    raise SystemExit(f"{name} tidak ada di peta")


def area(ring):
    return sum(a.x * b.y - b.x * a.y for a, b in zip(ring, ring[1:] + ring[:1])) / 2


class Path2:
    """Garis fasad dengan parameter jarak; luar ada di kanan arah gerak."""

    def __init__(self, pts):
        self.pts = pts
        self.s = [0.0]
        for a, b in zip(pts, pts[1:]):
            self.s.append(self.s[-1] + (b - a).length)
        self.length = self.s[-1]

    def at(self, s):
        s = min(max(s, 0), self.length)
        i = next((i for i in range(len(self.s) - 1) if s <= self.s[i + 1] + 1e-9), len(self.s) - 2)
        a, b = self.pts[i], self.pts[i + 1]
        d = (b - a).normalized()
        return a + d * (s - self.s[i]), d

    def normal(self, s):
        """Rata-rata arah di kiri-kanan titik agar sudut tersambung rapi."""
        d = (self.at(s - 0.05)[1] + self.at(s + 0.05)[1]).normalized()
        return Vector((d.y, -d.x))


def letters(text, path, centre, z, size, m, d=0.0, spacing=1.1, depth=0.12, hair=1):
    """Huruf timbul berdiri mengikuti garis fasad."""
    out, widths = [], []
    for ch in text:
        c = bpy.data.curves.new(ch, "FONT")
        c.body = ch if ch != " " else "."
        c.size = size
        c.extrude = depth / 2
        c.resolution_u = hair
        c.offset = 0.012 * size
        ob = bpy.data.objects.new(ch, c)
        bpy.context.scene.collection.objects.link(ob)
        activate(ob)
        bpy.ops.object.convert(target="MESH")
        ob = bpy.context.view_layer.objects.active
        ob.data.materials.clear()
        ob.data.materials.append(m)
        xs = [v.co.x for v in ob.data.vertices]
        for v in ob.data.vertices:
            v.co.x -= (min(xs) + max(xs)) / 2
        widths.append((max(xs) - min(xs)) if ch != " " else size * 0.32)
        out.append(None if ch == " " else ob)
        if ch == " ":
            bpy.data.objects.remove(ob)
    gap = size * 0.16 * spacing
    total = sum(widths) + gap * (len(text) - 1)
    s = centre - total / 2
    for ob, w in zip(out, widths):
        s += w / 2
        if ob:
            p, n = path.at(s)[0], path.normal(s)
            q = p + n * d
            ob.location = (q.x, q.y, z)
            # Muka huruf (+Z sebelum diputar) menghadap keluar fasad.
            ob.rotation_euler = (math.pi / 2, 0, math.atan2(n.x, -n.y))
            apply_transform(ob)
        s += w / 2 + gap
    return [o for o in out if o]


def load_towers(name):
    """Menara di atas gedung khas (id `...^n` di chunk): daftar (cincin CCW, tinggi), dari titik berat gedungnya."""
    base = ROOT / "public/maps/surabaya-pusat"
    base = base / json.loads((base / "latest.json").read_text())["version"]
    manifest = json.loads((base / "manifest.json").read_text(encoding="utf-8"))
    cx, cz = manifest["icons"][name]
    chunks = [json.loads((base / "chunks" / f"{cid}.json").read_text(encoding="utf-8")) for cid in manifest["chunks"]]
    own = next(b["id"] for c in chunks for b in c["buildings"] if b.get("lm") == name)
    out = []
    for c in chunks:
        ox, oz = c["origin"]
        for b in c["buildings"]:
            if b["id"].startswith(own + "^"):
                ring = [Vector((ox + b["v"][i] / 100 - cx, -(oz + b["v"][i + 1] / 100 - cz))) for i in range(0, b["r"][0] * 2, 2)]
                out.append((ring if area(ring) > 0 else ring[::-1], b["h"] / 100))
    return out


def centre(name):
    """Titik berat gedung di peta (x ke timur, z ke selatan); angka model dihitung dari sini."""
    base = ROOT / "public/maps/surabaya-pusat"
    base = base / json.loads((base / "latest.json").read_text())["version"]
    manifest = json.loads((base / "manifest.json").read_text(encoding="utf-8"))
    return {**manifest["landmarks"], **manifest["facades"], **manifest.get("icons", {})}[name]
