"""Alat pahat fasad: dinding berlubang, jendela, lis, kolom, atap, dan huruf.

Semua gedung memakai lima bahan yang sama (cat, bata, genteng, granit, kaca) plus
lampu, dengan warna di vertex. Dengan begitu satu gedung cukup beberapa kali gambar.
"""
import math

import bpy
import numpy as np
from footprint import Path2, letters
from common import material, srgb
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

UP = Vector((0, 0, 1))
#: Panjang sisi satu ubin tekstur dalam meter.
TILE_SIZE = {"paint": 4.0, "brick": 1.2, "tile": 1.8, "granite": 2.4, "glass": 1.0, "lamp": 1.0}


# --- Tekstur ---------------------------------------------------------------

def _noise(n, scale, seed):
    """Derau halus yang tersambung di tepi, rata-rata 0 dan simpangan baku 1."""
    rng = np.random.default_rng(seed)
    f = np.fft.fft2(rng.standard_normal((n, n)))
    fx = np.fft.fftfreq(n)[:, None] * n / scale[0]
    fy = np.fft.fftfreq(n)[None, :] * n / scale[1]
    out = np.real(np.fft.ifft2(f * np.exp(-(fx**2 + fy**2) / 2)))
    return (out - out.mean()) / out.std()


def _paint(n=256):
    # Cat kapur di iklim lembap: bercak lebar dan alur air yang turun.
    streak = _noise(n, (2.0, 22), 3)
    return 0.965 + 0.010 * _noise(n, (5, 5), 1) + 0.007 * _noise(n, (40, 40), 2) - 0.016 * np.clip(streak - 0.8, 0, 2)


def _brick(n=256):
    y, x = np.mgrid[0:n, 0:n] / n
    row = np.floor(y * 18)
    u = x * 5 + (row % 2) * 0.5
    fy, fx = y * 18 % 1, u % 1
    joint = (fy < 0.16) | (fx < 0.045)
    tone = np.random.default_rng(5).uniform(0.84, 1.0, (18, 5))[row.astype(int), np.floor(u).astype(int) % 5]
    lit = 0.05 * (fy > 0.8) - 0.10 * ((fy > 0.16) & (fy < 0.3))
    return np.where(joint, 0.70, tone + lit) + 0.02 * _noise(n, (50, 50), 6)


def _roof(n=256):
    y, x = np.mgrid[0:n, 0:n] / n
    row, col = np.floor(y * 6), np.floor(x * 8)
    fy, fx = y * 6 % 1, x * 8 % 1
    tone = np.random.default_rng(8).uniform(0.80, 1.0, (6, 8))[row.astype(int), col.astype(int)]
    wave = 0.72 + 0.28 * np.sin(np.pi * np.clip(fx * 1.08, 0, 1))
    lip = np.where(fy < 0.14, 0.55, 0.86 + 0.14 * fy)
    return tone * wave * lip + 0.02 * _noise(n, (40, 40), 9)


def _granite(n=256):
    vein = np.abs(_noise(n, (3, 5), 11))
    return 0.84 + 0.05 * _noise(n, (7, 7), 12) + 0.05 * _noise(n, (60, 60), 13) + 0.16 * np.exp(-((vein / 0.12) ** 2))


def _textured(name, base, pixels, rough, metal=0.0):
    m = material(name, "#ffffff", rough, metal)
    if pixels is not None:
        n = pixels.shape[0]
        value = np.clip(pixels, 0, 1).astype(np.float32)
        rgba = np.stack([value, value, value, np.ones_like(value)], -1)
        image = bpy.data.images.new(name, n, n)
        image.pixels.foreach_set(rgba.ravel())
        image.pack()
        node = m.node_tree.nodes.new("ShaderNodeTexImage")
        node.image = image
        shader = next(x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED")
        m.node_tree.links.new(node.outputs["Color"], shader.inputs["Base Color"])
    return m


def create_materials():
    return {
        # Bukan "paint" di berkasnya: nama itu milik cat kendaraan, yang warnanya bisa diganti di Garasi.
        "paint": _textured("plaster", None, _paint(), 0.8),
        "brick": _textured("brick", None, _brick(), 0.85),
        "tile": _textured("tile", None, _roof(), 0.8),
        "granite": _textured("granite", None, _granite(), 0.3),
        "glass": _textured("glass", None, None, 0.12, 0.3),
        "lamp": _textured("lamp", None, None, 0.5),
    }


def show_vertex_colors(materials):
    """Untuk render pemeriksaan di Blender saja: kalikan tekstur dengan warna vertex."""
    for m in materials.values():
        tree = m.node_tree
        shader = next(x for x in tree.nodes if x.type == "BSDF_PRINCIPLED")
        base = shader.inputs["Base Color"]
        mix = tree.nodes.new("ShaderNodeMix")
        mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
        mix.inputs[0].default_value = 1
        colors = [i for i in mix.inputs if i.type == "RGBA"]
        attribute = tree.nodes.new("ShaderNodeVertexColor")
        attribute.layer_name = "Color"
        if base.links:
            tree.links.new(base.links[0].from_socket, colors[0])
        else:
            colors[0].default_value = (1, 1, 1, 1)
        tree.links.new(attribute.outputs["Color"], colors[1])
        tree.links.new(next(o for o in mix.outputs if o.type == "RGBA"), base)


# --- Garis fasad -----------------------------------------------------------

class Wall(Path2):
    """Garis fasad; `point(s, d, z)`: s sepanjang dinding (ke kanan bila dilihat dari luar), d ke arah luar."""

    def offset(self, s, d):
        p = self.at(s)[0]
        a, b = self.at(s - 0.01)[1], self.at(s + 0.01)[1]
        n = Vector(((a + b).y, -(a + b).x)).normalized()
        # Di sudut, perpanjang supaya kedua sisi bertemu tepat.
        return p + n * (d / max(0.35, n.dot(Vector((b.y, -b.x)))))

    def point(self, s, d, z):
        q = self.offset(s, d) if 0 < s < self.length else self.at(s)[0] + self.out(s) * d
        return Vector((q.x, q.y, z))

    def out(self, s):
        d = self.at(s)[1]
        return Vector((d.y, -d.x))

    def shifted(self, d):
        return Wall([self.point(s, d, 0).xy for s in self.s])

    def run(self, i):
        """Awal dan akhir ruas ke-i."""
        return self.s[i], self.s[i + 1]


def inset(ring, d):
    """Cincin CCW digeser ke dalam sejauh d dengan sudut runcing."""
    out = []
    n = len(ring)
    for i in range(n):
        a, b, c = ring[i - 1], ring[i], ring[(i + 1) % n]
        u, v = (b - a).normalized(), (c - b).normalized()
        m = Vector((-(u + v).y, (u + v).x)).normalized()
        out.append(b + m * (d / max(0.3, m.dot(Vector((-u.y, u.x))))))
    return out


def ccw(ring):
    total = sum(a.x * b.y - b.x * a.y for a, b in zip(ring, ring[1:] + ring[:1]))
    return list(ring) if total > 0 else list(ring)[::-1]


# --- Pahatan ---------------------------------------------------------------

class Facade:
    def __init__(self, materials):
        self.materials = materials
        self.names = list(materials)
        self.verts, self.faces, self.mats, self.smooth, self.uvs, self.cols = [], [], [], [], [], []

    def face(self, pts, color, mat="paint", out=None, smooth=False, shade=1.0):
        """Satu muka datar. `out`: arah kasar sisi depan, supaya urutan titik tidak perlu dipikirkan."""
        pts = [Vector(p) for p in pts]
        n = Vector((0, 0, 0))
        for a, b in zip(pts, pts[1:] + pts[:1]):
            n += a.cross(b)
        if n.length < 1e-8:
            return
        n.normalize()
        if out is not None and n.dot(out if len(out) == 3 else Vector((out.x, out.y, 0))) < 0:
            pts.reverse()
            n = -n
        self._emit(pts, n, [n] * len(pts), color, mat, smooth, shade)

    def _emit(self, pts, n, normals, color, mat, smooth, shade):
        k = len(self.verts)
        self.verts += [p[:] for p in pts]
        self.faces.append(tuple(range(k, k + len(pts))))
        self.mats.append(self.names.index(mat))
        self.smooth.append(smooth)
        size = TILE_SIZE[mat]
        t = UP.cross(n)
        t = t.normalized() if t.length > 0.05 else Vector((1, 0, 0))
        b = n.cross(t)
        rgb = srgb(color) if isinstance(color, str) else color
        # Sisi bawah lis dan kaki dinding lebih gelap, meniru cahaya yang terhalang.
        under = 0.62 if n.z < -0.7 else 1.0
        for p in pts:
            self.uvs.append((p.dot(t) / size, p.dot(b) / size))
            foot = 0.8 + 0.2 * min(1.0, max(0.0, p.z) / 1.3) if abs(n.z) < 0.7 else 1.0
            f = shade * under * (foot if mat != "glass" else 1.0)
            self.cols.append((rgb[0] * f, rgb[1] * f, rgb[2] * f, 1.0))

    def polygon(self, rings, z, color, mat="paint", up=True, shade=1.0):
        """Bidang mendatar dengan lubang."""
        flat = [p for r in rings for p in r]
        for t in tessellate_polygon([[Vector((p.x, p.y, 0)) for p in r] for r in rings]):
            self.face([(flat[i].x, flat[i].y, z) for i in t], color, mat, Vector((0, 0, 1 if up else -1)), shade=shade)

    # Balok dan lis sepanjang dinding.
    def sweep(self, w, s0, s1, d0, d1, z0, z1, color, mat="paint", ends=True, back=False, top=True, bottom=True, shade=1.0):
        stops = [s0] + [s for s in w.s if s0 + 0.02 < s < s1 - 0.02] + [s1]
        for a, b in zip(stops, stops[1:]):
            o = w.out((a + b) / 2)
            pa0, pa1, pb0, pb1 = (w.point(a, d0, 0), w.point(a, d1, 0), w.point(b, d0, 0), w.point(b, d1, 0))
            at = lambda p, z: Vector((p.x, p.y, z))
            self.face([at(pa1, z0), at(pb1, z0), at(pb1, z1), at(pa1, z1)], color, mat, o, shade=shade)
            if d1 - d0 > 0.012:
                if top:
                    self.face([at(pa1, z1), at(pb1, z1), at(pb0, z1), at(pa0, z1)], color, mat, UP, shade=shade)
                if bottom and z0 > 0.02:
                    self.face([at(pa1, z0), at(pb1, z0), at(pb0, z0), at(pa0, z0)], color, mat, -UP, shade=shade)
            if back:
                self.face([at(pa0, z0), at(pb0, z0), at(pb0, z1), at(pa0, z1)], color, mat, -o, shade=shade)
        if ends and d1 - d0 > 0.012:
            for s, sign in ((s0, -1), (s1, 1)):
                d = w.at(min(max(s, 0.01), w.length - 0.01))[1] * sign
                self.face([w.point(s, d0, z0), w.point(s, d1, z0), w.point(s, d1, z1), w.point(s, d0, z1)], color, mat, d, shade=shade)

    def moulding(self, w, s0, s1, steps, color, mat="paint", ends=True):
        """Lis bertingkat: daftar (z0, z1, tonjolan[, warna])."""
        for step in steps:
            self.sweep(w, s0, s1, 0, step[2], step[0], step[1], step[3] if len(step) > 3 else color, mat, ends)

    def dentils(self, w, s0, s1, z0, z1, d0, d1, pitch, color, fill=0.5, mat="paint"):
        n = max(1, round((s1 - s0) / pitch))
        for i in range(n):
            c = s0 + (s1 - s0) * (i + 0.5) / n
            h = (s1 - s0) / n * fill / 2
            if any(abs(c - k) < h + 0.02 for k in w.s[1:-1]):
                continue
            self.sweep(w, c - h, c + h, d0, d1, z0, z1, color, mat, top=False)

    def wall(self, w, s0, s1, z0, z1, holes, color, mat="paint", depth=0.18, d=0.0, shade=1.0, reveal=None):
        """Dinding dengan lubang persegi (s0, s1, z0, z1) dan tebal kusennya."""
        cuts = [s0] + [s for s in w.s if s0 + 0.02 < s < s1 - 0.02] + [s1]
        for lo, hi in zip(cuts, cuts[1:]):
            inside = [h for h in holes if h[1] > lo + 0.01 and h[0] < hi - 0.01]
            zs = sorted({z0, z1, *[z for h in inside for z in h[2:4] if z0 < z < z1]})
            for a, b in zip(zs, zs[1:]):
                mid = (a + b) / 2
                gaps = sorted((max(lo, h[0]), min(hi, h[1])) for h in inside if h[2] < mid < h[3])
                s = lo
                for g0, g1 in gaps + [(hi, hi)]:
                    if g0 - s > 0.005:
                        self.face([w.point(s, d, a), w.point(g0, d, a), w.point(g0, d, b), w.point(s, d, b)], color, mat, w.out((s + g0) / 2), shade=shade)
                    s = max(s, g1)
        for a, b, lo, hi in holes:
            self.reveal(w, [(a, lo), (b, lo), (b, hi), (a, hi)], d, depth, reveal or color, skip_floor=lo <= z0 + 0.01)

    def reveal(self, w, outline, d, depth, color, skip_floor=False, shade=0.82):
        """Sisi dalam lubang; normalnya menghadap ke tengah lubang."""
        cs = sum(p[0] for p in outline) / len(outline)
        cz = sum(p[1] for p in outline) / len(outline)
        c = w.point(cs, d - depth / 2, cz)
        for (sa, za), (sb, zb) in zip(outline, outline[1:] + outline[:1]):
            if skip_floor and abs(za - zb) < 0.01 and za < cz and za <= min(p[1] for p in outline) + 0.01:
                continue
            q = [w.point(sa, d, za), w.point(sb, d, zb), w.point(sb, d - depth, zb), w.point(sa, d - depth, za)]
            self.face(q, color, "paint", c - (q[0] + q[1] + q[2] + q[3]) / 4, shade=shade)

    def shape(self, w, rings, d, color, mat="paint", shade=1.0):
        """Bidang datar berbentuk bebas pada satu ruas lurus: cincin titik (s, z), cincin pertama terluar."""
        flat = [p for r in rings for p in r]
        o = w.out(flat[0][0])
        for t in tessellate_polygon([[Vector((s, z, 0)) for s, z in r] for r in rings]):
            self.face([w.point(flat[i][0], d, flat[i][1]) for i in t], color, mat, o, shade=shade)

    def slab(self, w, outline, d0, d1, color, mat="paint", back=False):
        """Lempeng berbentuk bebas setebal d0..d1."""
        self.shape(w, [outline], d1, color, mat)
        c = Vector((0, 0, 0))
        for s, z in outline:
            c += w.point(s, (d0 + d1) / 2, z)
        c /= len(outline)
        for (sa, za), (sb, zb) in zip(outline, outline[1:] + outline[:1]):
            q = [w.point(sa, d0, za), w.point(sb, d0, zb), w.point(sb, d1, zb), w.point(sa, d1, za)]
            turn = 1 if sum(p[0] * r[1] - r[0] * p[1] for p, r in zip(outline, outline[1:] + outline[:1])) > 0 else -1
            along = w.at(sa)[1]
            n = Vector((along.x, along.y, 0)) * ((zb - za) * turn) + UP * (-(sb - sa) * turn)
            self.face(q, color, mat, n)
        if back:
            o = w.out(outline[0][0])
            for t in tessellate_polygon([[Vector((s, z, 0)) for s, z in outline]]):
                self.face([w.point(outline[i][0], d0, outline[i][1]) for i in t], color, mat, -o)

    def window(self, w, s0, s1, z0, z1, d, frame, cols=2, rows=2, bar=0.06, edge=0.09, tint="#26343a", mat="glass", deep=0.05, split=None):
        """Kaca di kedalaman d dengan kusen dan kisi. `split`: tinggi ambang di antara kaca atas dan bawah."""
        self.face([w.point(s0, d, z0), w.point(s1, d, z0), w.point(s1, d, z1), w.point(s0, d, z1)], tint, mat, w.out((s0 + s1) / 2))
        for z in (z0, z1 - edge):
            self.sweep(w, s0, s1, d, d + deep + 0.02, z, z + edge, frame, ends=False)
        for i in range(cols + 1):
            t = edge if i in (0, cols) else bar
            c = min(max(s0 + (s1 - s0) * i / cols, s0 + t / 2), s1 - t / 2)
            self.sweep(w, c - t / 2, c + t / 2, d, d + deep, z0, z1, frame, top=False, bottom=False)
        levels = [split] if split else [z0 + (z1 - z0) * j / rows for j in range(1, rows)]
        for z in levels:
            self.sweep(w, s0, s1, d, d + deep - 0.01, z - bar / 2, z + bar / 2, frame, ends=False)

    def louvres(self, w, s0, s1, z0, z1, d, color, pitch=0.16, back="#1f1512"):
        """Kisi-kisi kayu mendatar di depan rongga gelap."""
        self.face([w.point(s0, d, z0), w.point(s1, d, z0), w.point(s1, d, z1), w.point(s0, d, z1)], back, "paint", w.out((s0 + s1) / 2))
        n = max(2, round((z1 - z0) / pitch))
        for i in range(n):
            z = z0 + (z1 - z0) * (i + 0.18) / n
            h = (z1 - z0) / n * 0.62
            o = w.out((s0 + s1) / 2)
            self.face([w.point(s0, d + 0.09, z), w.point(s1, d + 0.09, z), w.point(s1, d + 0.02, z + h), w.point(s0, d + 0.02, z + h)], color, "paint", o)

    def column(self, x, y, r, z0, z1, color, mat="paint", segments=14, r1=None, cap=False):
        r1 = r if r1 is None else r1
        for i in range(segments):
            a, b = math.tau * i / segments, math.tau * (i + 1) / segments
            q = [(x + math.cos(a) * r, y + math.sin(a) * r, z0), (x + math.cos(b) * r, y + math.sin(b) * r, z0),
                 (x + math.cos(b) * r1, y + math.sin(b) * r1, z1), (x + math.cos(a) * r1, y + math.sin(a) * r1, z1)]
            m = (a + b) / 2
            self.face(q if r1 > 0.001 else q[:3], color, mat, Vector((math.cos(m), math.sin(m), 0.01)), smooth=True)
        if cap:
            self.polygon([[Vector((x + math.cos(math.tau * i / segments) * r1, y + math.sin(math.tau * i / segments) * r1)) for i in range(segments)]], z1, color, mat)

    def disc(self, w, s, z, r, d, color, mat="paint", segments=20, rz=None):
        rz = rz or r
        self.shape(w, [[(s + math.cos(math.tau * i / segments) * r, z + math.sin(math.tau * i / segments) * rz) for i in range(segments)]], d, color, mat)

    def beam(self, a, b, half, color, mat="paint"):
        """Batang lurus berpenampang persegi antara dua titik."""
        a, b = Vector(a), Vector(b)
        t = (b - a).normalized()
        side = t.cross(UP)
        side = side.normalized() if side.length > 0.05 else Vector((1, 0, 0))
        up = side.cross(t)
        for u, v in ((side, up), (up, side)):
            for sign in (1, -1):
                o = u * half * sign
                self.face([a + o - v * half, b + o - v * half, b + o + v * half, a + o + v * half], color, mat, u * sign)

    def text(self, word, w, s, z, size, color, d=0.05, depth=0.08, spacing=1.0, mat="paint", hair=3):
        for ob in letters(word, w, s, z, size, self.materials[mat], d=d, spacing=spacing, depth=depth, hair=hair):
            me = ob.data
            back = w.out(s)
            for p in me.polygons:
                # Punggung huruf menempel di dinding, tidak pernah terlihat.
                if p.normal.x * back.x + p.normal.y * back.y > -0.9:
                    self.face([me.vertices[i].co for i in p.vertices], color, mat, p.normal)
            bpy.data.objects.remove(ob)

    def awning(self, w, s0, s1, z, out, drop, color, fringe=0.22):
        """Tenda kain dengan rumbai bergelombang."""
        o = w.out((s0 + s1) / 2)
        lift = Vector((o.x * 0.4, o.y * 0.4, 1))
        self.face([w.point(s0, 0.02, z), w.point(s1, 0.02, z), w.point(s1, out, z - drop), w.point(s0, out, z - drop)], color, "paint", lift)
        self.face([w.point(s0, 0.02, z - 0.02), w.point(s1, 0.02, z - 0.02), w.point(s1, out, z - drop - 0.02), w.point(s0, out, z - drop - 0.02)], color, "paint", -lift, shade=0.55)
        n = max(3, round((s1 - s0) / 0.28))
        edge = [(s0, z - drop)] + [(s0 + (s1 - s0) * (i + k) / n, z - drop - fringe * (0.72 if k == 0 else 1)) for i in range(n) for k in (0, 0.5)] + [(s1, z - drop - fringe * 0.72), (s1, z - drop)]
        self.shape(w, [edge], out, color, shade=0.9)
        for s, sign in ((s0, -1), (s1, 1)):
            t = w.at(s)[1] * sign
            self.face([w.point(s, 0.02, z), w.point(s, out, z - drop), w.point(s, 0.02, z - drop)], color, "paint", t, shade=0.8)

    def aircon(self, w, s, z, d=0.0):
        self.sweep(w, s - 0.42, s + 0.42, d, d + 0.34, z, z + 0.58, "#d9d9d2")
        self.disc(w, s - 0.1, z + 0.29, 0.22, d + 0.345, "#4a4e4e", segments=10)

    def lantern(self, w, s, z, d=0.0):
        """Lampu dinding kuno: lengan gelap dan kaca yang menyala malam."""
        self.sweep(w, s - 0.04, s + 0.04, d, d + 0.22, z + 0.36, z + 0.42, "#2a2622")
        p = w.point(s, d + 0.22, 0)
        self.column(p.x, p.y, 0.07, z, z + 0.3, "#ffd9a0", "lamp", 6, 0.12)
        self.column(p.x, p.y, 0.15, z + 0.3, z + 0.44, "#2a2622", "paint", 6, 0.02)

    # Atap.
    def slope(self, low, z0, high, z1, color, mat="tile"):
        """Bidang miring dari cincin bawah ke cincin atas dengan jumlah titik sama (CCW)."""
        n = len(low)
        for i in range(n):
            a, b, c, d = low[i], low[(i + 1) % n], high[(i + 1) % n], high[i]
            e = b - a
            if e.length < 0.05:
                continue
            o = Vector((e.y, -e.x, e.length * 0.4))
            q = [Vector((a.x, a.y, z0)), Vector((b.x, b.y, z0)), Vector((c.x, c.y, z1)), Vector((d.x, d.y, z1))]
            if (q[2] - q[3]).length < 0.02:
                q.pop()
            self.face(q, color, mat, o)

    def build(self, name):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.verts, [], self.faces)
        used = sorted(set(self.mats))
        for i in used:
            me.materials.append(self.materials[self.names[i]])
        me.polygons.foreach_set("material_index", [used.index(i) for i in self.mats])
        me.polygons.foreach_set("use_smooth", self.smooth)
        me.uv_layers.new(name="UVMap").data.foreach_set("uv", np.array(self.uvs, np.float32).ravel())
        color = me.color_attributes.new("Color", "BYTE_COLOR", "CORNER")
        color.data.foreach_set("color", np.clip(np.array(self.cols, np.float32), 0, 1).ravel())
        me.update()
        if any(self.smooth):
            _weld_smooth(me)
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        return ob


def _weld_smooth(me):
    """Satukan titik pada muka halus saja, supaya kolom tampak bulat dan sudut lain tetap tajam."""
    import bmesh

    bm = bmesh.new()
    bm.from_mesh(me)
    verts = {v for f in bm.faces if f.smooth for v in f.verts}
    bmesh.ops.remove_doubles(bm, verts=list(verts), dist=0.0005)
    bm.to_mesh(me)
    bm.free()


# --- Ekspor ----------------------------------------------------------------

def export(path, objects):
    """GLB dengan warna vertex, lalu dirapatkan: normal 8 bit dan tanpa UV pada bahan polos."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
                              export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_animations=False,
                              export_cameras=False, export_lights=False, export_extras=False)
    _compact(path)
    triangles = sum(len(p.vertices) - 2 for o in objects for p in o.data.polygons)
    print(f"{path.name}: {path.stat().st_size / 1024:.0f} KB, {triangles} segitiga")


def _compact(path):
    import json
    import struct

    raw = path.read_bytes()
    size = struct.unpack_from("<I", raw, 12)[0]
    doc, blob = json.loads(raw[20:20 + size]), raw[28 + size:]
    plain = {i for i, m in enumerate(doc["materials"]) if "baseColorTexture" not in m.get("pbrMetallicRoughness", {})}
    normals, used = set(), set()
    for mesh in doc["meshes"]:
        for part in mesh["primitives"]:
            if "COLOR_0" not in part["attributes"]:
                raise RuntimeError(f"warna vertex {mesh['name']} tidak ikut terekspor")
            if part["material"] in plain:
                part["attributes"].pop("TEXCOORD_0", None)
            normals.add(part["attributes"]["NORMAL"])
            used |= {part["indices"], *part["attributes"].values()}
    out, views = bytearray(), []

    def store(data, **extra):
        out.extend(b"\0" * (-len(out) % 4))
        views.append({"buffer": 0, "byteOffset": len(out), "byteLength": len(data), **extra})
        out.extend(data)
        return len(views) - 1

    order = sorted(used)
    accessors = []
    for i in order:
        a = doc["accessors"][i]
        view = doc["bufferViews"][a["bufferView"]]
        data = blob[view.get("byteOffset", 0):][:view["byteLength"]]
        extra = {k: view[k] for k in ("target", "byteStride") if k in view}
        if i in normals:
            n = np.frombuffer(data, "<f4").reshape(-1, 3)
            packed = np.zeros((len(n), 4), np.int8)
            packed[:, :3] = np.round(n * 127)
            data, extra["byteStride"] = packed.tobytes(), 4
            a = {"componentType": 5120, "normalized": True, "count": a["count"], "type": "VEC3"}
        accessors.append({**a, "bufferView": store(data, **extra)})
    for image in doc.get("images", []):
        view = doc["bufferViews"][image["bufferView"]]
        image["bufferView"] = store(blob[view.get("byteOffset", 0):][:view["byteLength"]])
    for mesh in doc["meshes"]:
        for part in mesh["primitives"]:
            part["indices"] = order.index(part["indices"])
            part["attributes"] = {k: order.index(v) for k, v in part["attributes"].items()}
    out.extend(b"\0" * (-len(out) % 4))
    doc.update(accessors=accessors, bufferViews=views, buffers=[{"byteLength": len(out)}])
    for key in ("extensionsUsed", "extensionsRequired"):
        doc[key] = sorted({*doc.get(key, []), "KHR_mesh_quantization"})
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    path.write_bytes(struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(out)) + struct.pack("<I4s", len(text), b"JSON") + text + struct.pack("<I4s", len(out), b"BIN\0") + bytes(out))
