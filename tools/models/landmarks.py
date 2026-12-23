"""Gedung Siola dan Hotel Majapahit di atas footprint OSM.

    node tools/models/run-blender.mjs landmarks [--preview folder]

Posisi, orientasi, dan denah berasal dari chunk peta. Tinggi, irama jendela, dan
ornamen adalah interpretasi dari foto publik, bukan hasil ukur.
Origin model = titik berat landmark di manifest; X = timur, Y Blender = utara.
"""
import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
from common import MODELS, ROOT, activate, apply_transform, box, cylinder, export_glb, join, material, mesh_object, preview_dir, render_views, reset
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

reset()
MAROON = material("maroon", "#8c1c28", 0.78)
WHITE = material("white", "#ebe6da", 0.72)
GLASS = material("glass", "#141b20", 0.12, 0.3)
DARK = material("dark", "#22201f", 0.85)
CREAM = material("cream", "#efe9d6", 0.78)
SLAB = material("slab", "#a9a8a0", 0.8)
RED = material("red", "#b3202c", 0.5)
TILE = material("tile", "#9a5a40", 0.85)
GOLD = material("gold", "#b98a2e", 0.35, 0.8)


def load(name):
    base = ROOT / "public/maps/surabaya-pusat"
    base = base / json.loads((base / "latest.json").read_text())["version"]
    manifest = json.loads((base / "manifest.json").read_text(encoding="utf-8"))
    cx, cz = manifest["landmarks"][name]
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


class Kit:
    def __init__(self):
        self.verts, self.faces, self.mats, self.palette = [], [], [], []

    def mat(self, m):
        if m not in self.palette:
            self.palette.append(m)
        return self.palette.index(m)

    def quad(self, a, b, c, d, m):
        k = len(self.verts)
        self.verts += [a, b, c, d]
        self.faces.append((k, k + 1, k + 2, k + 3))
        self.mats.append(self.mat(m))

    def sweep(self, path, s0, s1, d0, d1, z0, z1, m, ends=True, back=False):
        """Balok sepanjang fasad: kedalaman d0..d1 dari dinding, tinggi z0..z1."""
        stops = [s0] + [s for s in path.s if s0 + 0.02 < s < s1 - 0.02] + [s1]
        cols = []
        for s in stops:
            p, n = path.at(s)[0], path.normal(s)
            cols.append((p + n * d0, p + n * d1))
        v = lambda p, z: (p.x, p.y, z)
        for (a0, a1), (b0, b1) in zip(cols, cols[1:]):
            self.quad(v(a1, z0), v(b1, z0), v(b1, z1), v(a1, z1), m)
            if d1 - d0 > 0.02:
                self.quad(v(a1, z1), v(b1, z1), v(b0, z1), v(a0, z1), m)
                self.quad(v(a0, z0), v(b0, z0), v(b1, z0), v(a1, z0), m)
            if back:
                self.quad(v(b0, z0), v(a0, z0), v(a0, z1), v(b0, z1), m)
        if ends and d1 - d0 > 0.02:
            a0, a1 = cols[0]
            b0, b1 = cols[-1]
            self.quad(v(a0, z0), v(a1, z0), v(a1, z1), v(a0, z1), m)
            self.quad(v(b1, z0), v(b0, z0), v(b0, z1), v(b1, z1), m)

    def window(self, path, s0, s1, z0, z1, frame, cols=4, rows=2, d=0.05, glass=GLASS, bar=0.07):
        self.sweep(path, s0, s1, 0, d, z0, z1, glass, ends=False)
        t = bar * 1.6
        for a, b in ((z0, z0 + t), (z1 - t, z1)):
            self.sweep(path, s0, s1, 0, d + 0.06, a, b, frame)
        for i in range(cols + 1):
            c = s0 + (s1 - s0) * i / cols
            w = t if i in (0, cols) else bar
            c = min(max(c, s0 + w / 2), s1 - w / 2)
            self.sweep(path, c - w / 2, c + w / 2, 0, d + 0.05, z0, z1, frame, ends=False)
        for j in range(1, rows):
            z = z0 + (z1 - z0) * j / rows
            self.sweep(path, s0, s1, 0, d + 0.04, z - bar / 2, z + bar / 2, frame, ends=False)

    def prism(self, ring, z0, z1, wall, top):
        ring = ring if area(ring) > 0 else ring[::-1]
        for a, b in zip(ring, ring[1:] + ring[:1]):
            self.quad((a.x, a.y, z0), (b.x, b.y, z0), (b.x, b.y, z1), (a.x, a.y, z1), wall)
        self.cap([ring], z1, top)

    def cap(self, rings, z, m):
        flat = [p for r in rings for p in r]
        k = len(self.verts)
        self.verts += [(p.x, p.y, z) for p in flat]
        for t in tessellate_polygon([[Vector((p.x, p.y, 0)) for p in r] for r in rings]):
            a, b, c = (flat[i] for i in t)
            up = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0
            self.faces.append(tuple(k + i for i in (t if up else t[::-1])))
            self.mats.append(self.mat(m))

    def build(self, name):
        return mesh_object(name, self.verts, self.faces, self.palette, self.mats)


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


def fillet(a, corner, b, target):
    """Busur yang menyinggung dua sisi dan melewati titik terdekat dengan `target`."""
    u, v = (a - corner).normalized(), (b - corner).normalized()
    half = u.angle(v) / 2
    bis = (u + v).normalized()
    want = (target - corner).length
    r = want / (1 / math.sin(half) - 1)
    centre = corner + bis * r / math.sin(half)
    p0, p1 = corner + u * r / math.tan(half), corner + v * r / math.tan(half)
    a0 = math.atan2(p0.y - centre.y, p0.x - centre.x)
    a1 = math.atan2(p1.y - centre.y, p1.x - centre.x)
    sweep = math.remainder(a1 - a0, math.tau)
    n = 18
    return [centre + Vector((math.cos(a0 + sweep * i / n), math.sin(a0 + sweep * i / n))) * r for i in range(n + 1)], centre, r


def intersect(p, d, q, e):
    t = ((q.x - p.x) * e.y - (q.y - p.y) * e.x) / (d.x * e.y - d.y * e.x)
    return p + d * t


def siola():
    ring = load("siola")[0]
    # Urutan peta: 0 ujung selatan sisi Tunjungan, 1..4 sudut barat laut, 5 ujung timur sisi utara.
    south, west0, west1, tip, north0, east, back = ring
    corner = intersect(south, west0 - south, east, north0 - east)
    mid = (west1 + tip) / 2
    arc, centre, r = fillet(south, corner, east, mid)
    # Dari timur ke selatan supaya sisi luar berada di kanan arah gerak.
    front = Path2([east, *arc[::-1], south])
    s_arc0, s_arc1 = front.s[1], front.s[-2]
    k = Kit()
    top = 15.4
    k.prism([south, *arc, east, back], 0, top, MAROON, SLAB)
    mid_s = (s_arc0 + s_arc1) / 2
    fin_half = 5.6
    fin0, fin1 = mid_s - fin_half, mid_s + fin_half
    # Pita putih menerus dan cornice ganda.
    for a, b in ((0, fin0), (fin1, front.length)):
        k.sweep(front, a, b, 0, 0.14, 3.30, 3.75, WHITE)
        k.sweep(front, a, b, 0, 0.16, 6.55, 6.85, WHITE)
        k.sweep(front, a, b, 0, 0.16, 9.85, 10.15, WHITE)
        k.sweep(front, a, b, 0, 0.16, 11.25, 11.50, WHITE)
        k.sweep(front, a, b, 0, 0.16, 13.55, 13.80, WHITE)
    k.sweep(front, 0, front.length, 0, 0.55, 14.55, 14.85, WHITE)
    k.sweep(front, 0, front.length, 0, 0.28, 14.30, 14.55, WHITE)
    # Parapet, lebih tinggi di sudut.
    k.sweep(front, 0, front.length, -0.35, 0, top - 0.1, 16.9, MAROON, back=True)
    k.sweep(front, 0, front.length, -0.42, 0.08, 16.9, 17.08, WHITE)
    k.sweep(front, fin0 - 0.6, fin1 + 0.6, -0.45, 0.06, 16.9, 18.0, MAROON, back=True)
    k.sweep(front, fin0 - 0.6, fin1 + 0.6, -0.5, 0.14, 18.0, 18.2, WHITE)

    def bays(a, b):
        n = max(1, round((b - a) / 5.1))
        w = (b - a) / n
        for i in range(n):
            s0, s1 = a + i * w, a + (i + 1) * w
            c0, c1 = s0 + 0.55, s1 - 0.55
            k.sweep(front, c0, c1, 0, 0.04, 0.0, 3.0, DARK, ends=False)
            k.sweep(front, c0 + 0.5, c1 - 0.5, 0, 0.08, 0.1, 2.5, GLASS, ends=False)
            k.window(front, c0, c1, 4.05, 6.35, WHITE, 5, 2)
            k.window(front, c0, c1, 7.05, 9.70, WHITE, 5, 3)
            k.window(front, c0, c1, 11.65, 13.40, WHITE, 5, 2)
            for z in (10.40,):
                for j in (-1, 0, 1):
                    m = (s0 + s1) / 2 + j * 0.75
                    k.sweep(front, m - 0.22, m + 0.22, 0, 0.07, z, z + 0.5, WHITE)
                    k.sweep(front, m - 0.13, m + 0.13, 0, 0.09, z + 0.09, z + 0.41, MAROON, ends=False)
            k.sweep(front, s0 - 0.2, s0 + 0.2, 0, 0.2, 14.85, 17.55, WHITE)
        k.sweep(front, b - 0.2, b + 0.2, 0, 0.2, 14.85, 17.55, WHITE)

    bays(0.6, fin0)
    bays(fin1, front.length - 0.6)
    # Sudut melengkung: sirip vertikal dari lantai dua sampai parapet.
    n = 7
    for i in range(n):
        s = fin0 + (fin1 - fin0) * i / (n - 1)
        k.sweep(front, s - 0.17, s + 0.17, 0, 0.42, 5.2 if 0 < i < n - 1 else 3.3, 18.7, WHITE)
    k.sweep(front, fin0, fin1, 0, 0.30, 5.0, 5.35, WHITE)
    k.sweep(front, fin0 + 0.3, fin1 - 0.3, 0, 0.12, 3.9, 5.0, WHITE)
    k.sweep(front, fin0 + 0.4, fin1 - 0.4, 0, 0.07, 0.1, 3.7, GLASS, ends=False)
    for i in range(1, 6):
        s = fin0 + (fin1 - fin0) * i / 6
        k.sweep(front, s - 0.09, s + 0.09, 0, 0.16, 0, 3.9, WHITE)
    parts = [k.build("SiolaBody")]
    parts += letters("SIOLA", front, mid_s, 18.25, 1.75, WHITE, d=-0.15, spacing=3.4, depth=0.3, hair=2)
    # Kubah kecil di belakang sudut.
    inward = (centre - mid).normalized()
    dome = mid + inward * 6.2
    parts.append(cylinder("drum", (dome.x, dome.y, 16.9), 3.3, 3.2, WHITE, segments=28))
    bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=12, radius=3.05, location=(dome.x, dome.y, 18.4))
    ball = bpy.context.object
    ball.scale.z = 0.72
    ball.data.materials.append(WHITE)
    for p in ball.data.polygons:
        p.use_smooth = True
    parts.append(ball)
    parts.append(cylinder("mast", (dome.x, dome.y, 23.4), 0.07, 6.0, WHITE, segments=8))
    # Tulisan TUNJUNGAN di trotoar depan sudut.
    parts += letters("Tunjungan", front, mid_s, 0.32, 1.35, WHITE, d=1.15, spacing=0.35, depth=0.16, hair=2)
    k2 = Kit()
    k2.sweep(front, mid_s - 4.4, mid_s + 4.4, 0.85, 1.45, 0.10, 0.34, DARK, back=True)
    parts.append(k2.build("SignBase"))
    for p in parts:
        apply_transform(p)
    return join(parts, "Siola")


def arch_windows(k, a, b, floors, step=3.6, inset=0.9):
    """Deret jendela lengkung kolonial di satu sisi."""
    length = (b - a).length
    if length < 3.4:
        return
    path = Path2([a, b])
    n = max(1, int((length - inset) // step))
    w = length / n
    for i in range(n):
        s = w * (i + 0.5)
        for z0, h in floors:
            hw = min(0.95, w * 0.3)
            k.sweep(path, s - hw, s + hw, 0, 0.03, z0, z0 + h - hw, GLASS, ends=False)
            fan = []
            for j in range(9):
                t = math.pi * j / 8
                p, m = path.at(s + math.cos(t) * hw)[0], path.normal(s)
                q = p + m * 0.03
                fan.append((q.x, q.y, z0 + h - hw + math.sin(t) * hw))
            base = len(k.verts)
            k.verts += fan
            k.faces.append(tuple(range(base, base + 9)))
            k.mats.append(k.mat(GLASS))


def majapahit():
    rings = load("majapahit")
    outer = rings[0]
    k = Kit()
    h = 8.6
    for ring in rings:
        for a, b in zip(ring, ring[1:] + ring[:1]):
            # Cincin peta CCW di (x, z) menjadi CW setelah z dibalik; tukar agar luar di kanan.
            p, q = b, a
            k.quad((p.x, p.y, 0), (q.x, q.y, 0), (q.x, q.y, h), (p.x, p.y, h), CREAM)
            if ring is outer:
                arch_windows(k, p, q, ((0.5, 3.0), (4.6, 2.9)))
            path = Path2([p, q])
            k.sweep(path, 0, path.length, 0, 0.12, 4.0, 4.25, WHITE)
            k.sweep(path, 0, path.length, 0, 0.45, h - 0.15, h + 0.12, WHITE)
    k.cap(rings, h, TILE)

    # Titik peta di sisi Jalan Tunjungan.
    left = (outer[0], outer[1])
    right = (outer[45], outer[46])
    centre = (outer[51], outer[52])
    along = (left[0] - left[1]).normalized()
    out = Vector((along.y, -along.x))
    if out.dot(left[0] - Vector((0, 0))) < 0:
        out = -out

    def block(p, q, depth, z, slab=0.75):
        """Massa kotak art-deco beratap datar menjorok."""
        d = (q - p).normalized()
        n = out
        ring = [p + n * 0.05, q + n * 0.05, q - n * depth, p - n * depth]
        k.prism(ring, 0, z, CREAM, SLAB)
        grown = [p + (n - d) * slab, q + (n + d) * slab, q + (d - n) * slab - n * depth, p - (n + d) * slab - n * depth]
        g = grown if area(grown) > 0 else grown[::-1]
        for a, b in zip(g, g[1:] + g[:1]):
            k.quad((a.x, a.y, z), (b.x, b.y, z), (b.x, b.y, z + 0.4), (a.x, a.y, z + 0.4), SLAB)
        k.cap([g], z + 0.4, SLAB)
        k.cap([g[::-1]], z, SLAB)
        return ring

    lo, hi = sorted(left, key=lambda p: p.dot(along))
    block(lo, hi, 11, 10.6)
    lo2, hi2 = sorted(right, key=lambda p: p.dot(along))
    block(lo2, hi2, 11, 9.6)
    for p, q, z in ((lo, hi, 7.4), (lo2, hi2, 6.4)):
        path = Path2([q, p] if Vector(((p - q).y, -(p - q).x)).dot(out) > 0 else [p, q])
        n = max(2, int(path.length // 2.6))
        for i in range(n):
            s = path.length * (i + 0.5) / n
            k.sweep(path, s - 0.42, s + 0.42, 0.05, 0.10, z - 0.6, z + 1.2, GLASS, ends=False)
        k.sweep(path, 0.8, path.length - 0.8, 0.05, 0.35, z - 0.95, z - 0.7, WHITE)
        k.sweep(path, 0.8, path.length - 0.8, 0.05, 0.5, z + 1.35, z + 1.55, WHITE)
        for i in range(max(1, int(path.length // 6))):
            s = path.length * (i + 0.5) / max(1, int(path.length // 6))
            k.sweep(path, s - 1.7, s + 1.7, 0.05, 0.1, 0.2, 3.1, GLASS, ends=False)
            k.sweep(path, s - 2.1, s + 2.1, 0.05, 1.2, 3.3, 3.55, WHITE)

    # Bagian tengah menjorok ke belakang: deret jendela sempit, nama hotel, kanopi masuk.
    cp, cq = sorted(centre, key=lambda p: p.dot(along))
    block(cp, cq, 9, 9.2, 0.6)
    path = Path2([cq, cp] if Vector(((cp - cq).y, -(cp - cq).x)).dot(out) > 0 else [cp, cq])
    n = 13
    for i in range(n):
        s = 1.6 + (path.length - 3.2) * i / (n - 1)
        k.sweep(path, s - 0.35, s + 0.35, 0.05, 0.12, 5.0, 7.0, GLASS, ends=False)
    k.sweep(path, 1.0, path.length - 1.0, 0.05, 0.3, 4.7, 4.95, WHITE)
    k.sweep(path, 2, path.length - 2, 0.05, 0.12, 0.1, 3.4, GLASS, ends=False)
    parts = [k.build("MajapahitBody")]
    parts += letters("HOTEL MAJAPAHIT", path, path.length / 2, 7.55, 1.15, RED, d=0.2, spacing=1.0, depth=0.12)
    # Kanopi kendaraan: dek tipis di atas dua pilar.
    mid = (cp + cq) / 2
    ang = math.atan2(along.y, along.x)
    deck = mid + out * 6.2
    parts.append(box("canopy", (deck.x, deck.y, 4.35), (11.5, 11.5, 0.45), CREAM, 0.05, 1, (0, 0, ang)))
    parts.append(box("canopytop", (deck.x, deck.y, 4.62), (12.0, 12.0, 0.12), SLAB, rot=(0, 0, ang)))
    for s in (-4.6, 4.6):
        c = mid + out * 10.6 + along * s
        parts.append(box("pillar", (c.x, c.y, 2.1), (0.7, 0.7, 4.2), CREAM, 0.04, 1, (0, 0, ang)))
    # Menara kecil dengan tiang bendera Merah Putih.
    t = cp - out * 3.0 + along * 1.8
    parts.append(box("tower", (t.x, t.y, 11.4), (3.4, 3.4, 5.4), CREAM, rot=(0, 0, ang)))
    parts.append(box("towercap", (t.x, t.y, 14.3), (4.8, 4.8, 0.4), SLAB, rot=(0, 0, ang)))
    parts.append(box("towertop", (t.x, t.y, 15.0), (2.4, 2.4, 1.0), CREAM, rot=(0, 0, ang)))
    parts.append(cylinder("pole", (t.x, t.y, 19.0), 0.06, 7.2, WHITE, segments=8))
    f = t + along * 0.95
    parts.append(box("flagr", (f.x, f.y, 22.0), (1.8, 0.04, 0.6), RED, rot=(0, 0, ang)))
    parts.append(box("flagw", (f.x, f.y, 21.4), (1.8, 0.04, 0.6), WHITE, rot=(0, 0, ang)))
    for p in parts:
        apply_transform(p)
    return join(parts, "Majapahit")


folder = preview_dir()
a = siola()
export_glb(MODELS / "siola.glb", [a])
b = majapahit()
export_glb(MODELS / "majapahit.glb", [b])
if folder:
    g = mesh_object("ground", [(-200, -200, 0), (200, -200, 0), (200, 200, 0), (-200, 200, 0)], [(0, 1, 2, 3)], [material("g", "#6b6e72", 0.9)])
    b.hide_render = True
    render_views(folder, "siola", (-24, 6, 8.5), {"a": (-52, 34, 4)}, lens=30, sun=(0.95, 0, -1.2))
    a.hide_render, b.hide_render = True, False
    for o in [o for o in bpy.data.objects if o.type in ("LIGHT", "CAMERA")]:
        bpy.data.objects.remove(o)
    render_views(folder, "maja", (-65, -45, 6), {"a": (-104, -66, 5), "b": (-140, -100, 60)}, lens=30, sun=(0.95, 0, -1.2))
