"""Fasad khas Jalan Tunjungan di atas denah OSM.

    node tools/models/run-blender.mjs facades [--only nama] [--preview folder]

Denah dan arah hadap berasal dari chunk peta. Susunan petak, warna, dan ornamen
dibuat dengan melihat foto berlisensi terbuka (lihat docs/CREDITS.md); tinggi dan
ukuran ornamen adalah taksiran dari foto, bukan hasil ukur. Tidak ada foto yang
dipakai sebagai tekstur, dan merek usaha tidak ditiru.
Origin tiap gedung = titik beratnya di manifest; X = timur, Y Blender = utara.
"""
import math
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import MODELS, material, mesh_object, preview_dir, render_views, reset
from facade_kit import Facade, Wall, ccw, create_materials, export, inset, show_vertex_colors
from footprint import load
from mathutils import Vector

WHITE, OFF_WHITE = "#efece3", "#e2ddd0"
CREAM = "#eadfbd"
DARK = "#2a2320"
TILE = "#b4552f"


def edge(ring, i):
    """Ruas denah ke-i dengan sisi luar di kanan arah gerak."""
    return Wall([ring[(i + 1) % len(ring)], ring[i]])


def line(ring, *order):
    return Wall([ring[i] for i in order])


def cheek(f, w, s, d0, d1, z0, z1, color, sign, shade=0.8):
    """Dinding pendek tegak lurus fasad, menutup sisi rongga."""
    d = w.at(min(max(s, 0.01), w.length - 0.01))[1] * sign
    f.face([w.point(s, d0, z0), w.point(s, d1, z0), w.point(s, d1, z1), w.point(s, d0, z1)], color, "paint", d, shade=shade)


def plain(f, w, z1, color, z0=0.0, rows=(), pitch=4.2, size=1.5, tint="#2b3438", frame=OFF_WHITE, cap=None):
    """Dinding samping sederhana dengan deret jendela pada ketinggian `rows` = (z0, z1)."""
    n = int((w.length - 1.2) // pitch)
    holes = [(w.length * (i + 0.5) / n - size / 2, w.length * (i + 0.5) / n + size / 2, a, b) for a, b in rows for i in range(n)]
    f.wall(w, 0, w.length, z0, z1, holes, color, depth=0.14)
    for a, b, c, d in holes:
        f.window(w, a, b, c, d, -0.14, frame, 2, 1, tint=tint)
    if cap:
        f.sweep(w, 0, w.length, -0.25, 0.08, z1, z1 + 0.16, cap, back=True)


def shopfront(f, w, s0, s1, z1, d, frame, cols=4, tint="#1d2629"):
    f.window(w, s0, s1, 0.18, z1, d, frame, cols, 1, bar=0.08, edge=0.12, tint=tint, split=z1 * 0.74)


# ---------------------------------------------------------------------------

def locaahands(m):
    """Bekas toko buku di sudut Genteng Besar: dua lantai arkade lengkung lancip."""
    f = Facade(m)
    r = load("locaahands")[0]
    w = line(r, 0, 9, 8, 7, 6, 5)
    wall, trim, wood = "#ece2cf", "#f3ecdd", "#8c3a22"
    top, deep = 9.9, 2.1

    def arch(c, half, z0, h):
        side = [(1, 0), (1, 0.52), (0.93, 0.66), (0.62, 0.86)]
        return [(c - k * half, z0 + q * h) for k, q in side] + [(c, z0 + h)] + [(c + k * half, z0 + q * h) for k, q in reversed(side)]

    bays = []
    for i, count in enumerate((3, 1, 1, 1, 3)):
        a, b = w.run(i)
        bays += [(a + (b - a) * k / count, a + (b - a) * (k + 1) / count, count == 1, i) for k in range(count)]
    for k, (s0, s1, chamfer, i) in enumerate(bays):
        c, width = (s0 + s1) / 2, s1 - s0
        half = width * (0.36 if chamfer else 0.38)
        upper = width * 0.235 if chamfer else half
        low, high = arch(c, half, 0, 4.45), arch(c, upper, 6.05, 2.85)
        holes = [high]
        if chamfer:
            # Celah segitiga tinggi yang mengapit lengkung di tiap sisi sudut.
            for sign in (-1, 1):
                t = c + sign * width * 0.355
                holes.append([(t - 0.40, 6.15), (t + 0.40, 6.15), (t + 0.05, 8.7), (t - 0.05, 8.7)])
        f.shape(w, [[(s0, 0), *low, (s1, 0), (s1, top), (s0, top)], *holes], 0, wall)
        for hole in (low, *holes):
            f.reveal(w, hole, 0, 0.5, trim, skip_floor=hole is low)
        # Lis tipis di atas lengkung dan garis tegak di antara petak.
        f.sweep(w, s0 + 0.14, s1 - 0.14, 0, 0.06, 9.08, 9.16, trim)
        # Untaian lampu hangat yang mengelilingi gedung pada malam hari.
        f.sweep(w, s0, s1, 0.02, 0.07, 5.26, 5.31, "#ffe2ae", "lamp")
        f.sweep(w, s0, s0 + 0.13, 0, 0.13, 0.9, top, trim, ends=True, bottom=False)
        f.sweep(w, s1 - 0.13, s1, 0, 0.13, 0.9, top, trim, ends=True, bottom=False)
        f.sweep(w, s0 + 0.14, s1 - 0.14, 0, 0.05, 5.32, 5.48, trim)
        for t in (-0.3, 0, 0.3):
            f.sweep(w, c + width * t - 0.05, c + width * t + 0.05, 0, 0.06, 5.48, 5.86, trim)
        if k in (1, 4, 7):
            # Balkon kecil bersudut dengan dasar meruncing.
            reach = min(half, 1.25)
            f.sweep(w, c - reach, c + reach, 0, 0.5, 5.9, 6.7, trim)
            q = [w.point(c - reach, 0.5, 5.9), w.point(c + reach, 0.5, 5.9), w.point(c + reach, 0, 5.9), w.point(c - reach, 0, 5.9)]
            tip = w.point(c, 0.05, 5.32)
            for a, b in ((0, 1), (1, 2), (3, 0)):
                mid = (q[a] + q[b]) / 2 - w.point(c, 0, 5.9)
                f.face([q[a], q[b], tip], trim, "paint", Vector((mid.x, mid.y, -0.5)), shade=0.8)
        # Kaki tiang kelabu tua dan bak tanaman.
        for a, b in ((s0, c - half), (c + half, s1)):
            f.sweep(w, a, b, 0, 0.03, 0, 0.95, "#5e6361", ends=False)
        f.sweep(w, c - half * 0.92, c + half * 0.92, -0.42, -0.08, 0.12, 0.5, "#a9a59a")
        leaf = random.Random(k)
        for j in range(9):
            t = c - half * 0.86 + half * 1.72 * j / 8
            f.sweep(w, t - 0.17, t + 0.17, -0.40, -0.10, 0.5, 0.66 + leaf.random() * 0.3, leaf.choice(("#4d7a3a", "#3f6b35", "#5f8a42")), bottom=False)
        # Dinding kafe di dalam arkade.
        f.window(w, c - half * 0.8, c + half * 0.8, 0.45, 2.95, -deep + 0.04, wood, 4, 3, bar=0.07, edge=0.12, tint="#2b2320")
        f.window(w, c - half * 0.7, c + half * 0.7, 3.45, 4.2, -deep + 0.04, "#3a322c", 2, 1, tint="#1c2224")
    inner = w.length
    f.sweep(w, 0, inner, -deep - 0.05, -deep, 0, 4.95, "#e3d8c2", ends=False, top=False, shade=0.8)
    f.sweep(w, 0, inner, -deep - 0.05, -deep, 6.0, top, "#4a3a2e", ends=False, top=False, shade=0.8)
    f.sweep(w, 0, inner, -deep, -0.5, 4.8, 6.03, "#7a6e60", ends=False)
    f.sweep(w, 0, inner, -deep, -0.5, 9.2, top, "#4a3a2e", ends=False, top=False)
    f.sweep(w, 0, inner, -deep, 0, 0, 0.17, "#8f8b83", ends=False)
    cheek(f, w, 0, 0, -deep, 0, top, wall, 1)
    cheek(f, w, inner, 0, -deep, 0, top, wall, -1)
    # Tritisan putih dengan konsol kecil.
    f.moulding(w, 0, inner, [(9.35, 9.55, 0.10), (9.9, 10.02, 0.62), (10.02, 10.2, 0.72)], trim)
    f.dentils(w, 0, inner, 9.72, 9.9, 0, 0.5, 1.05, trim, 0.14)
    for i in (0, 1, 2, 3, 4):
        plain(f, edge(r, i), 10.0, "#e2d6bf", rows=((1.2, 2.8), (6.2, 8.2)) if i in (1, 2) else ())
    # Atap mansard genteng dengan jendela loteng.
    ring = ccw([r[i] for i in (0, 2, 3, 4, 5, 6, 7, 8, 9)])
    low, mid, high = inset(ring, -0.45), inset(ring, 3.1), inset(ring, 4.3)
    f.polygon([low], 10.12, OFF_WHITE)
    f.slope(low, 10.15, mid, 14.1, TILE)
    f.slope(mid, 14.1, high, 14.9, TILE)
    f.polygon([high], 14.9, "#a04c2c", "tile")
    # Jurai dan bubungan putih.
    for i, a in enumerate(mid):
        b = mid[(i + 1) % len(mid)]
        f.beam((*a, 14.14), (*b, 14.14), 0.09, trim)
        f.beam((*low[i], 10.2), (*a, 14.14), 0.09, trim)
    for s in (w.s[0] + 6.4, (w.s[2] + w.s[3]) / 2, w.s[4] + 3.4, w.s[4] + 8.6):
        f.wall(w, s - 0.95, s + 0.95, 10.3, 12.1, [(s - 0.7, s + 0.7, 10.85, 11.95)], WHITE, depth=0.1, d=-0.35)
        for a in (s - 0.66, s + 0.04):
            f.louvres(w, a, a + 0.62, 10.9, 11.9, -0.44, "#cfcabd", 0.14, "#4c4a45")
        f.sweep(w, s - 0.05, s + 0.05, -0.45, -0.36, 10.85, 11.95, WHITE, top=False, bottom=False)
        for t, sign in ((s - 0.95, -1), (s + 0.95, 1)):
            cheek(f, w, t, -0.35, -2.4, 10.3, 12.1, WHITE, sign, 0.9)
        # Tutup jendela loteng datar dengan bibir melengkung kecil.
        f.sweep(w, s - 1.12, s + 1.12, -2.6, -0.2, 12.1, 12.26, WHITE)
        f.slab(w, [(s - 0.8, 12.26), (s + 0.8, 12.26), (s + 0.45, 12.5), (s - 0.45, 12.5)], -0.6, -0.26, WHITE, back=True)
    c = sum(high, Vector((0, 0))) / len(high)
    square = [c + Vector(p) for p in ((-1.1, -1.1), (1.1, -1.1), (1.1, 1.1), (-1.1, 1.1))]
    f.slope(square, 14.8, square, 16.2, WHITE, "paint")
    for i, a in enumerate(square):
        box = Wall([square[(i + 1) % 4], a]) if ccw(square) != square else Wall([a, square[(i + 1) % 4]])
        f.window(box, 0.35, 1.85, 15.15, 15.95, 0.01, WHITE, 2, 1, bar=0.12, edge=0.08, tint="#4c4a45")
    f.slope(inset(square, -0.35), 16.2, inset(square, -0.2), 16.45, WHITE, "paint")
    f.polygon([inset(square, -0.35)], 16.2, WHITE, up=False)
    f.polygon([inset(square, -0.2)], 16.45, WHITE)
    return f


def graha_tunjungan(m):
    """Graha Tunjungan no. 41: tiang granit cokelat, kisi-kisi panjang, dan lis gigi."""
    f = Facade(m)
    r = load("graha_tunjungan")[0]
    w = line(r, 9, 8)
    wall, trim, stone, black, slat = "#ecdcaa", "#f3e8c4", "#6b4335", "#221f1d", "#efe6cb"
    L = w.length
    piers = [(0.0, 0.95), (6.15, 7.45), (12.35, 13.65), (17.7, L)]
    deep = 2.4
    f.sweep(w, 0, L, -deep - 0.05, -deep, 0, 4.1, "#cfc4a4", ends=False, top=False)
    f.sweep(w, 0, L, -deep, 0, 0, 0.17, "#8f8b83", ends=False)
    f.sweep(w, 0, L, -deep, -0.02, 4.02, 4.2, "#d8cfb6", ends=False, top=False)
    f.wall(w, 0, L, 4.02, 10.3, [(a[1] + 0.35, b[0] - 0.35, 8.05, 9.45) for i, (a, b) in enumerate(zip(piers, piers[1:])) if i != 1], wall, depth=0.3)
    for a, b in piers:
        c, h = (a + b) / 2, (b - a) / 2
        f.sweep(w, a, b, -0.75, 0.34, 1.25, 4.45, stone, "granite", back=True)
        for z, g in ((0, 0.14), (0.42, 0.09), (0.84, 0.14)):
            f.sweep(w, max(0, a - g), min(L, b + g), -0.78, 0.34 + g, z, z + 0.40, black, "granite")
        f.sweep(w, max(0, a - 0.05), min(L, b + 0.05), -0.78, 0.40, 3.62, 3.74, black)
        f.slab(w, [(c - 0.19, 4.08), (c, 3.89), (c + 0.19, 4.08), (c, 4.27)], 0.34, 0.40, black)
        # Pilaster beralur, lalu polos sampai tajuk.
        f.sweep(w, a, b, 0, 0.26, 4.45, 9.72, wall)
        n = max(3, round((b - a) / 0.2))
        for i in range(n):
            t = a + (b - a) * (i + 0.5) / n
            f.sweep(w, t - 0.055, t + 0.055, 0.26, 0.31, 4.55, 6.2, trim, bottom=False)
        f.sweep(w, a, b, 0, 0.36, 6.25, 6.4, trim)
        f.sweep(w, a, b, 0, 0.36, 9.3, 9.42, trim)
        f.sweep(w, a, b, 0, 0.33, 9.5, 9.72, trim)
    for i, (a, b) in enumerate(zip(piers, piers[1:])):
        s0, s1 = a[1], b[0]
        c, half = (s0 + s1) / 2, (s1 - s0) / 2
        # Papan nama cembung dengan tepi bawah melengkung.
        steps = 10
        belly = [(s0 + (s1 - s0) * k / steps, 0.10 + 0.42 * math.sin(math.pi * k / steps)) for k in range(steps + 1)]
        for (sa, da), (sb, db) in zip(belly, belly[1:]):
            za, zb = 4.62 - da * 0.55, 4.62 - db * 0.55
            q = [w.point(sa, da, za), w.point(sb, db, zb), w.point(sb, db, 6.25), w.point(sa, da, 6.25)]
            f.face(q, wall, "paint", w.out(c))
            f.face([w.point(sa, da + 0.10, 6.25), w.point(sb, db + 0.10, 6.25), w.point(sb, db + 0.10, 6.42), w.point(sa, da + 0.10, 6.42)], trim, "paint", w.out(c))
            f.face([w.point(sa, 0, 6.42), w.point(sb, 0, 6.42), w.point(sb, db + 0.10, 6.42), w.point(sa, da + 0.10, 6.42)], trim, "paint", Vector((0, 0, 1)))
            f.face([w.point(sa, 0, 6.25), w.point(sb, 0, 6.25), w.point(sb, db + 0.10, 6.25), w.point(sa, da + 0.10, 6.25)], trim, "paint", Vector((0, 0, -1)))
            f.face([w.point(sa, da + 0.06, za - 0.16), w.point(sb, db + 0.06, zb - 0.16), w.point(sb, db + 0.06, zb), w.point(sa, da + 0.06, za)], trim, "paint", w.out(c))
            f.face([w.point(sa, 0, za - 0.16), w.point(sb, 0, zb - 0.16), w.point(sb, db + 0.06, zb - 0.16), w.point(sa, da + 0.06, za - 0.16)], trim, "paint", Vector((0, 0, -1)))
        if i == 1:
            for lo, hi in ((6.75, 7.62), (7.9, 9.4)):
                for z in (lo, hi - 0.09):
                    f.sweep(w, s0 + 0.3, s1 - 0.3, 0, 0.09, z, z + 0.09, trim)
                for t in (s0 + 0.3, s1 - 0.39):
                    f.sweep(w, t, t + 0.09, 0, 0.09, lo, hi, trim)
            f.slab(w, [(c - half * 0.6, 8.28), (c + half * 0.6, 8.28), (c + half * 0.6, 8.62), (c + half * 0.42, 8.68), (c + half * 0.22, 9.06), (c, 9.16), (c - half * 0.22, 9.06), (c - half * 0.42, 8.68), (c - half * 0.6, 8.62)], 0, 0.08, "#6b554c")
            f.text("GRAHA", w, c, 8.70, 0.30, trim, d=0.10, depth=0.05)
            f.text("TUNJUNGAN", w, c, 8.36, 0.29, trim, d=0.10, depth=0.05)
            f.text("41", w, c + 0.3, 4.72, 0.42, "#3b2a24", d=0.55, depth=0.06)
        else:
            f.louvres(w, s0 + 0.35, s1 - 0.35, 8.05, 9.45, -0.24, slat, 0.23, "#2a211b")
            for k in range(1, 4):
                t = s0 + 0.35 + (s1 - s0 - 0.7) * k / 4
                f.sweep(w, t - 0.07, t + 0.07, -0.24, 0.02, 8.05, 9.45, trim, top=False, bottom=False)
            f.sweep(w, s0 + 0.2, s1 - 0.2, 0, 0.12, 7.9, 8.05, trim)
            for z in (6.8, 7.6):
                f.sweep(w, s0 + 0.35, s1 - 0.35, 0, 0.06, z, z + 0.07, trim)
            for k in (-1, 0, 1):
                t = c + k * half * 0.42
                f.slab(w, [(t - 0.13, 7.23), (t, 7.10), (t + 0.13, 7.23), (t, 7.36)], 0, 0.06, trim)
        # Muka toko di dalam, dengan rol pintu di kiri-kanan.
        shopfront(f, w, s0 + 0.5, s1 - 0.5, 3.5, -deep + 0.05, "#8c3f26" if i == 0 else "#4a4038")
        if i:
            # Pintu lipat krem yang separuh terbuka.
            a, b = (s0 + 1.5, s1 - 0.42) if i == 2 else (s0 + 0.42, s1 - 1.9)
            folds = round((b - a) / 0.17)
            for k in range(folds):
                t = a + (b - a) * k / folds
                f.sweep(w, t, t + (b - a) / folds, -0.62, -0.5 - 0.05 * (k % 2), 0.17, 3.5, "#d8c08c", ends=False, top=False)
            f.sweep(w, a, b, -0.66, -0.42, 3.5, 4.02, "#e4d3a6")
            f.sweep(w, a - 0.3, a, -0.66, -0.42, 0.17, 4.02, stone, "granite")
        f.lantern(w, s0 - 0.35, 5.05, 0.34)
        for t in (s0, s1 - 0.42):
            f.sweep(w, t, t + 0.42, -0.7, -0.3, 0.17, 4.02, "#d9d2bd")
    f.moulding(w, 0, L, [(9.72, 9.92, 0.18), (10.12, 10.3, 0.42), (10.3, 10.5, 0.55), (10.5, 10.62, 0.66)], trim)
    f.dentils(w, 0, L, 9.92, 10.12, 0.0, 0.34, 0.30, trim, 0.55)
    f.sweep(w, 0, L, -0.3, 0.12, 10.62, 11.0, wall, back=True)
    for a, b in piers:
        c = (a + b) / 2
        for z, h in ((10.62, 0.62), (11.24, 0.50), (11.5, 0.36)):
            f.sweep(w, max(0, c - h), min(L, c + h), -0.4, 0.3, z, z + 0.27, trim, back=True)
    # Sisi tenggara terbuka ke gang; sisi lain menempel tetangga.
    south = line(r, 8, 7, 6)
    f.wall(south, 0, south.length, 0, 10.6, [(4.4, 5.9, 4.5, 6.3)], wall, depth=0.15)
    f.window(south, 4.4, 5.9, 4.5, 6.3, -0.15, "#4a4540", 3, 3)
    for i in range(6):
        plain(f, edge(r, i), 10.2, "#d9cba2")
    plain(f, edge(r, 9), 10.6, wall)
    # Atap pelana tinggi sejajar jalan, dengan dinding ujung segitiga.
    front, ridge, rear = (w.shifted(-d).pts for d in (0.35, 7.6, 15.6))
    for a, b, za, zb in ((front, ridge, 10.5, 16.2), (rear, ridge, 10.3, 16.2)):
        o = (a[0] - ridge[0]).normalized()
        f.face([(*a[0], za), (*a[1], za), (*b[1], zb), (*b[0], zb)], TILE, "tile", Vector((o.x, o.y, 1)))
    for k, sign in ((0, -1), (1, 1)):
        d = w.at(1)[1] * sign
        # Dinding ujung menjulang sedikit di atas genteng.
        outer = [(*front[k], 10.2), (*front[k], 11.2), (*ridge[k], 16.9), (*rear[k], 11.0), (*rear[k], 10.2)]
        inner = [Vector(q) - Vector((d.x, d.y, 0)) * 0.3 for q in outer]
        f.face(outer, trim, "paint", Vector((d.x, d.y, 0)))
        f.face(inner, trim, "paint", Vector((-d.x, -d.y, 0)))
        for a, b, x, y in zip(outer, outer[1:4], inner, inner[1:4]):
            f.face([a, b, y, x], trim, "paint", Vector((0, 0, 1)))
    f.polygon([[Vector(p) for p in r]], 10.25, "#9a958a")
    return f


def tunjungan_43(m):
    """No. 43: kolom biru muda setinggi dua lantai di atas serambi batu krem."""
    f = Facade(m)
    r = load("tunjungan_43")[0]
    w = line(r, 10, 9)
    L = w.length
    royal, navy, sky, stone, gold = "#30489c", "#232c62", "#8dbbdc", "#d6cdb9", "#b79a4f"
    glass = "#5f7f80"
    openings = [(1.35, 4.95), (6.45, 10.75), (12.2, 15.75)]
    f.wall(w, 0, L, 0, 4.25, [(a, b, 0.17 if i == 1 else 0.6, 3.75) for i, (a, b) in enumerate(openings)], stone, depth=0.55, reveal="#c4bba6")
    for z in (1.3, 2.5):
        for a, b in ((0, openings[0][0]), (openings[0][1], openings[1][0]), (openings[1][1], openings[2][0]), (openings[2][1], L)):
            f.sweep(w, a, b, 0, 0.004, z, z + 0.025, "#a79d88", ends=False)
    for i, (a, b) in enumerate(openings):
        if i != 1:
            f.window(w, a, b, 0.6, 3.75, -0.5, WHITE, 4, 1, bar=0.26, edge=0.2, tint=glass, deep=0.09)
            f.sweep(w, a - 0.12, b + 0.12, 0, 0.12, 0.42, 0.6, WHITE)
    c = (openings[1][0] + openings[1][1]) / 2
    f.window(w, openings[1][0], c - 1.15, 0.17, 3.75, -0.5, WHITE, 1, 1, edge=0.16, tint=glass, split=2.7)
    f.window(w, c + 1.15, openings[1][1], 0.17, 3.75, -0.5, WHITE, 1, 1, edge=0.16, tint=glass, split=2.7)
    f.sweep(w, c - 1.15, c + 1.15, -0.5, -0.38, 0.17, 3.75, "#4a2c1e")
    f.window(w, c - 0.72, c + 0.72, 0.17, 2.55, -0.38, "#2c1a12", 2, 1, bar=0.1, tint="#20282a")
    f.disc(w, c, 3.15, 0.24, -0.36, gold)
    # Lis bawah: biru, gigi putih, biru; bagian atasnya menjadi lantai balkon.
    side = line(r, 11, 10)
    # Lis menerus ke sisi utara yang menghadap gang.
    around = line(r, 11, 10, 9)
    north = side.length
    A = around.length
    f.moulding(around, 0, A, [(4.25, 4.45, 0.22, royal), (4.45, 4.62, 0.38, WHITE), (4.98, 5.1, 0.62, WHITE), (5.1, 5.34, 0.80, royal), (5.34, 5.44, 0.9, sky)], WHITE)
    f.sweep(around, 0, A, 0, 0.40, 4.62, 4.98, WHITE)
    f.dentils(around, 0, A, 4.64, 4.96, 0.40, 0.56, 0.34, WHITE, 0.6)
    # Dinding atas mundur di belakang kolom.
    back = -1.5
    columns = [0.55, 5.7, 11.45, L - 0.6]
    f.sweep(w, 0, L, back, 0, 5.3, 5.44, "#b8b2a4", ends=False)
    holes = []
    for a, b in zip(columns, columns[1:]):
        holes += [(a + 0.95, b - 0.95, 5.75, 7.75), (a + 0.95, b - 0.95, 8.55, 10.6)]
    f.wall(w, 0, L, 5.44, 11.05, holes, royal, depth=0.16, d=back)
    for a, b, z0, z1 in holes:
        f.window(w, a, b, z0, z1, back - 0.16, WHITE, 4, 1, bar=0.2, edge=0.13, tint=glass, deep=0.07)
        f.sweep(w, a - 0.12, b + 0.12, back, back + 0.07, z0 - 0.16, z0, WHITE)
    for a, b in zip(columns, columns[1:]):
        for t in (a + 0.55, b - 0.55):
            f.sweep(w, t - 0.24, t + 0.24, back, back + 0.10, 5.44, 11.05, navy, top=False, bottom=False)
    for t in columns:
        p = w.point(t, -0.02, 0)
        f.column(p.x, p.y, 0.44, 5.44, 5.68, WHITE, segments=16)
        f.column(p.x, p.y, 0.33, 5.68, 10.55, sky, segments=16, r1=0.29)
        f.column(p.x, p.y, 0.31, 10.55, 10.85, gold, segments=16, r1=0.44)
        f.sweep(w, max(0, t - 0.46), min(L, t + 0.46), -0.48, 0.42, 10.85, 11.05, WHITE)
    cheek(f, w, 0.0, 0, back, 5.44, 11.05, royal, 1)
    cheek(f, w, L, 0, back, 5.44, 11.05, royal, -1)
    f.sweep(w, 0, L, back, 0.3, 11.05, 11.2, "#cfcabb", ends=False)
    # Pagar balkon putih berukir.
    for a, b in zip(columns, columns[1:]):
        f.sweep(w, a + 0.3, b - 0.3, 0.02, 0.16, 6.22, 6.34, WHITE)
        f.sweep(w, a + 0.3, b - 0.3, 0.02, 0.16, 5.44, 5.56, WHITE)
        n = round((b - a) / 0.42)
        for k in range(n):
            t = a + 0.45 + (b - a - 0.9) * k / (n - 1)
            f.slab(w, [(t - 0.16, 5.89), (t, 5.56), (t + 0.16, 5.89), (t, 6.22)], 0.05, 0.12, WHITE)
    # Papan nama: alamat saja, tanpa merek.
    f.sweep(w, 4.1, 12.6, 0.62, 0.78, 5.62, 6.92, "#2b7cc0", back=True)
    f.sweep(w, 4.1, 7.0, 0.78, 0.80, 5.62, 6.92, "#9db4bd")
    f.text("43", w, 5.5, 5.92, 0.95, "#1d5f9e", d=0.82, depth=0.05)
    f.text("JALAN TUNJUNGAN", w, 9.8, 6.02, 0.5, WHITE, d=0.80, depth=0.05)
    # Mahkota: pita putih bergigi diapit garis biru yang makin keluar.
    crown = [(11.2, 11.38, 0.36, royal), (11.38, 11.5, 0.42, WHITE), (11.86, 11.98, 0.62, WHITE), (11.98, 12.16, 0.74, royal), (12.16, 12.26, 0.84, WHITE), (12.26, 12.42, 0.92, navy), (12.42, 12.52, 1.0, WHITE)]
    f.moulding(around, 0, A, crown, WHITE)
    f.sweep(around, 0, A, 0, 0.44, 11.5, 11.86, WHITE)
    f.dentils(around, 0, A, 11.52, 11.84, 0.44, 0.58, 0.34, WHITE, 0.6)
    f.sweep(around, 0, A, -0.3, 0.3, 12.4, 12.72, WHITE, back=True)
    # Sisi utara dengan jendela serupa.
    side_holes = [(0.9, north - 0.9, z0, z1) for z0, z1 in ((0.6, 3.6), (5.9, 7.75), (8.55, 10.6))]
    f.wall(side, 0, north, 0, 4.25, side_holes[:1], stone, depth=0.2)
    f.wall(side, 0, north, 4.25, 11.2, side_holes[1:], royal, depth=0.16)
    for a, b, z0, z1 in side_holes:
        f.window(side, a, b, z0, z1, -0.16, WHITE, 4, 1, bar=0.2, edge=0.13, tint=glass, deep=0.07)
    plain(f, edge(r, 8), 11.6, "#dfe3e6")
    for i in (11, 12, 13, 0, 1, 2, 3, 4, 5, 6, 7):
        plain(f, edge(r, i), 11.4, "#d5d8da", rows=((2.0, 3.6), (6.0, 7.6)) if i in (2, 3) else ())
    f.polygon([[Vector(p) for p in r]], 11.7, "#8f8d86")
    return f


def tunjungan_37(m):
    """No. 37: gedung putih dua lantai dengan pilaster merah dan atap datar yang lebar."""
    f = Facade(m)
    r = load("tunjungan_37")[0]
    w = line(r, 7, 6)
    L = w.length
    red, white, tint = "#a83a2c", "#eeebe2", "#586a6b"
    piers = [(0.0, 0.62), (3.72, 4.42), (7.86, 8.56), (L - 0.72, L)]
    zone = list(zip(piers, piers[1:]))
    low = [(zone[0][0][1] + 0.35, zone[0][1][0] - 0.3, 0.75, 3.35), (zone[2][0][1] + 0.3, zone[2][1][0] - 0.3, 0.75, 3.35)]
    door = (zone[1][0][1] + 0.35, zone[1][1][0] - 0.35, 0.17, 3.2)
    high = [(a, b, 4.95, 7.05) for a, b, _, _ in low]
    f.wall(w, 0, L, 0, 8.6, low + [door] + high, white, depth=0.22)
    for s0, s1, z0, z1 in low + high:
        f.window(w, s0, s1, z0, z1, -0.2, white, 3, 1, bar=0.18, edge=0.13, tint=tint, split=z0 + (z1 - z0) * 0.72)
        f.moulding(w, s0 - 0.1, s1 + 0.1, [(z0 - 0.16, z0, 0.14), (z1, z1 + 0.12, 0.10)], white)
        n = 3
        for k in range(n):
            # Panel berbingkai di bawah jendela atas dan ukiran di atas jendela bawah.
            t0 = s0 + (s1 - s0) * k / n + 0.08
            t1 = s0 + (s1 - s0) * (k + 1) / n - 0.08
            a, b = (7.22, 7.86) if z0 > 4 else (3.62, 4.05)
            f.sweep(w, t0, t1, 0, 0.05, a, b, white)
            f.disc(w, (t0 + t1) / 2, (a + b) / 2, 0.15, 0.065, "#d8d2c2", segments=8)
    # Pintu masuk berukir dan jendela menjorok di atasnya.
    s0, s1, z0, z1 = door
    c = (s0 + s1) / 2
    f.window(w, s0, s0 + 0.7, z0 + 0.3, z1, -0.2, white, 2, 6, bar=0.04, edge=0.1, tint="#20282b")
    f.window(w, s1 - 0.7, s1, z0 + 0.3, z1, -0.2, white, 2, 6, bar=0.04, edge=0.1, tint="#20282b")
    f.sweep(w, s0 + 0.7, s0 + 0.95, -0.2, 0.10, z0, z1, white)
    f.sweep(w, s1 - 0.95, s1 - 0.7, -0.2, 0.10, z0, z1, white)
    f.sweep(w, s0 + 0.7, s1 - 0.7, -0.2, 0.12, z1 - 0.4, z1 + 0.05, white)
    f.window(w, s0 + 0.95, s1 - 0.95, z0, z1 - 0.4, -1.2, "#3a2418", 2, 1, tint="#2a1e18")
    f.reveal(w, [(s0 + 0.95, z0), (s1 - 0.95, z0), (s1 - 0.95, z1 - 0.4), (s0 + 0.95, z1 - 0.4)], -0.18, 1.04, "#d9d3c4")
    f.sweep(w, s0, s0 + 0.7, -0.25, -0.02, 0, z0 + 0.32, white)
    f.sweep(w, s1 - 0.7, s1, -0.25, -0.02, 0, z0 + 0.32, white)
    f.sweep(w, s0, s1, 0, 0.75, 0, 0.17, "#a7a298")
    f.sweep(w, c - 1.62, c + 1.62, 0, 0.85, 4.55, 5.62, white)
    f.sweep(w, c - 1.75, c + 1.75, 0, 0.98, 4.42, 4.55, white)
    f.sweep(w, c - 1.75, c + 1.75, 0, 0.98, 7.72, 7.9, white)
    f.window(w, c - 1.6, c + 1.6, 5.62, 7.72, 0.72, white, 3, 1, bar=0.16, edge=0.13, tint=tint, split=7.1)
    for t, sign in ((c - 1.6, -1), (c + 1.6, 1)):
        cheek(f, w, t, 0, 0.75, 5.62, 7.72, tint, sign, 1)
    for t in (c - 1.35, c + 1.35):
        f.sweep(w, t - 0.12, t + 0.12, 0, 0.62, 4.0, 4.42, white)
        f.sweep(w, t - 0.12, t + 0.12, 0, 0.3, 3.6, 4.0, white)
    south, north = line(r, 6, 5), line(r, 0, 7)
    for a, b in piers:
        f.sweep(w, a, b, 0, 0.24, 0, 8.05, red, top=False)
        f.sweep(w, a, b, 0, 0.27, 0, 0.35, "#2c2826")
        f.sweep(w, a, b, 0, 0.3, 8.05, 8.2, white)
    for wall in (south, north):
        n = 6
        p = wall.length / n
        holes = [(p * k + 0.75, p * (k + 1) - 0.75, z0, z1) for k in range(n) for z0, z1 in ((1.0, 3.3), (4.95, 7.05))]
        f.wall(wall, 0, wall.length, 0, 8.6, holes, white, depth=0.16)
        for a, b, z0, z1 in holes:
            f.window(wall, a, b, z0, z1, -0.15, white, 3, 1, bar=0.12, edge=0.1, tint=tint, split=z0 + (z1 - z0) * 0.72)
        for k in range(n + 1):
            t = min(max(p * k, 0.3), wall.length - 0.3)
            f.sweep(wall, t - 0.3, t + 0.3, 0, 0.2, 0, 8.2, red, top=False)
        if wall is south:
            for k in range(1, n):
                f.aircon(wall, p * k + 1.3, 4.3)
                f.aircon(wall, p * k + 2.4, 4.3)
    for i in range(5):
        plain(f, edge(r, i), 8.6, "#dcd9cf")
    # Medali bundar di bawah atap, lalu pelat atap yang menjorok jauh.
    around = line(r, 0, 7, 6, 5)
    n = round(around.length / 1.35)
    for k in range(n):
        t = around.length * (k + 0.5) / n
        if min(abs(t - s) for s in around.s) > 0.3:
            f.disc(around, t, 8.38, 0.13, 0.03, "#cfc9b8", segments=8)
    f.sweep(around, 0, around.length, 0, 1.25, 8.6, 8.72, white)
    f.moulding(around, 0, around.length, [(8.72, 8.9, 1.38), (8.9, 9.0, 1.48)], white)
    f.sweep(around, 0, around.length, -0.6, -0.3, 8.9, 10.05, white, back=True)
    f.sweep(around, 0, around.length, -0.7, -0.2, 10.05, 10.2, white, back=True)
    f.polygon([[Vector(p) for p in r]], 9.0, "#a7a49b")
    for t in (0.35, L - 0.35):
        f.sweep(w, t - 0.32, t + 0.32, -0.75, -0.15, 9.0, 10.65, white, back=True)
        f.sweep(w, t - 0.42, t + 0.42, -0.85, -0.05, 10.65, 10.85, white, back=True)
    f.sweep(w, 3.3, 9.0, -0.2, 0.05, 9.75, 11.3, "#b8202e", back=True)
    f.text("TUNJUNGAN 37", w, 6.15, 10.24, 0.62, WHITE, d=0.08, depth=0.06, mat="lamp")
    return f


def varna(m):
    """Varna Hotel: pilaster bata merah, bidang krem berukir, jendela bingkai hitam."""
    f = Facade(m)
    r = load("varna")[0]
    w = line(r, 0, 8, 7)
    brick, cream, black, gold, maroon = "#ab5a46", "#efe3b0", "#2b2523", "#b39a5c", "#74302a"
    rows = ((3.62, 5.65), (7.75, 9.95))
    c0 = w.s[1]
    L = w.length
    piers = [(0.0, 0.85), (c0 - 0.95, c0 + 1.35), (c0 + 3.5, c0 + 5.0), (c0 + 8.2, c0 + 9.6), (L - 1.55, L)]
    f.sweep(w, 0, L, -1.65, -1.6, 0, 3.0, "#3a2b22", ends=False, top=False)
    f.sweep(w, 0, L, -1.6, 0, 0, 0.17, "#7d7268", ends=False)
    f.sweep(w, 0, L, -1.6, -0.02, 2.95, 3.1, "#51443a", ends=False, top=False)
    holes = []
    for i, (a, b) in enumerate(zip(piers, piers[1:])):
        s0, s1 = a[1], b[0]
        holes += [(s0, s1, *z) for z in rows]
        c = (s0 + s1) / 2
        n = 2 if s1 - s0 < 2.6 else 4
        for z0, z1 in rows:
            f.window(w, s0, s1, z0, z1, -0.28, black, n, 1, bar=0.13, edge=0.13, tint="#4b4a42", deep=0.08, split=z0 + (z1 - z0) * 0.8)
            # Pagar besi rendah dengan sulur emas.
            f.sweep(w, s0, s1, -0.06, -0.02, z0 + 0.42, z0 + 0.46, black, ends=False)
            f.sweep(w, s0, s1, -0.06, -0.02, z0 + 0.06, z0 + 0.10, black, ends=False)
            bars = max(4, round((s1 - s0) / 0.3))
            for k in range(1, bars):
                t = s0 + (s1 - s0) * k / bars
                f.sweep(w, t - 0.012, t + 0.012, -0.05, -0.03, z0 + 0.1, z0 + 0.42, black, top=False, bottom=False)
                if k % 3 == 1:
                    f.disc(w, t, z0 + 0.26, 0.10, -0.015, gold, segments=8)
        # Bingkai panel di atas tiap jendela, tempat ukiran sulur berada.
        f.moulding(w, s0, s1, [(3.46, 3.62, 0.12), (5.65, 5.77, 0.08), (6.45, 6.55, 0.1), (7.59, 7.75, 0.12), (9.95, 10.07, 0.08)], cream)
        for z in (6.11, 7.1):
            # Ukiran sulur: medali di tengah dan ekor menipis ke dua sisi.
            half = min(1.05, (s1 - s0) * 0.36)
            f.disc(w, c, z, 0.12, 0.03, gold, segments=10)
            for sign in (-1, 1):
                for k in range(4):
                    f.disc(w, c + sign * half * (k + 1) / 4, z + (0.05 if k % 2 else -0.04), 0.13 - k * 0.02, 0.028, "#c0a463", segments=8, rz=0.05)
        # Tenda merah tua, meja saji, dan kaca belakang.
        f.awning(w, s0 - 0.05, s1 + 0.05, 3.12, 1.05, 0.36, maroon)
        if i:
            f.sweep(w, s0 + 0.2, s1 - 0.2, -0.55, -0.15, 0.17, 1.02, "#c07a3a" if i == 1 else "#8a6a48")
            f.window(w, s0 + 0.1, s1 - 0.1, 1.1, 2.8, -1.58, "#4a352a", 3, 1, tint="#2d2622")
        else:
            f.window(w, c - 0.85, c + 0.85, 0.17, 2.6, -1.2, "#4a2c1e", 2, 1, tint="#2d2622")
    f.wall(w, 0, L, 2.95, 11.2, holes, cream, depth=0.28)
    for i, (a, b) in enumerate(piers):
        f.sweep(w, a, b, 0, 0.34, 0, 10.3, brick, "brick", top=False)
        f.sweep(w, a, b, -1.6, 0, 0, 3.0, brick, "brick", top=False)
        # Kapitel putih beralur yang melebar ke atas.
        f.moulding(w, a, b, [(10.2, 10.32, 0.44), (10.32, 10.55, 0.38), (10.55, 10.75, 0.44), (10.75, 10.95, 0.52), (10.95, 11.12, 0.64)], WHITE)
        n = max(3, round((b - a) / 0.2))
        for k in range(n):
            t = a + (b - a) * (k + 0.5) / n
            f.sweep(w, t - 0.05, t + 0.05, 0.36, 0.5, 10.34, 10.75, WHITE, top=False, bottom=False)
        if i not in (0,):
            f.lantern(w, (a + b) / 2 if i != 1 else c0 + 0.75, 2.0, 0.34)
    # Papan nama lonjong di sisi serong.
    c = (piers[0][1] + piers[1][0]) / 2
    for grow, d, color in ((1.0, 0.44, "#6f7274"), (0.9, 0.46, "#d6d8d8")):
        outline = [(1.05, 0), (0.92, 0.2), (0.7, 0.26), (0.52, 0.4), (0, 0.5), (-0.52, 0.4), (-0.7, 0.26), (-0.92, 0.2), (-1.05, 0), (-0.92, -0.2), (-0.7, -0.26), (-0.52, -0.4), (0, -0.5), (0.52, -0.4), (0.7, -0.26), (0.92, -0.2)]
        f.slab(w, [(c + x * grow, 6.68 + z * grow) for x, z in outline], d - 0.12, d, color, back=True)
    f.text("VARNA", w, c, 6.62, 0.32, "#4c4f52", d=0.48, depth=0.04)
    f.text("HOTEL", w, c, 6.36, 0.18, "#4c4f52", d=0.48, depth=0.04)
    # Lis atap krem bergigi, dengan huruf berdiri di tepinya.
    sides = [line(r, 1, 0), line(r, 7, 6)]
    around = line(r, 1, 0, 8, 7, 6)
    a, b = 24, around.length - 34
    f.sweep(w, 0, L, 0, 0.36, 11.12, 11.7, cream)
    f.sweep(around, a, b, 0, 0.40, 11.2, 11.3, "#55504a")
    f.dentils(around, a, b, 11.44, 11.7, 0.36, 0.52, 0.42, WHITE, 0.5)
    f.moulding(around, a, b, [(11.7, 11.84, 0.6), (11.84, 12.02, 0.82), (12.02, 12.14, 0.9), (12.14, 12.8, 0.74), (12.8, 13.0, 0.88)], WHITE)
    f.sweep(around, 0, around.length, -0.3, 0.0, 11.2, 13.0, WHITE, back=True)
    # Huruf berdiri di tepi atap: VARNA di sisi serong, HOTEL di sisi jalan.
    f.text("VARNA", w, c0 / 2 + 0.05, 13.08, 1.35, WHITE, d=0.62, depth=0.14, spacing=1.15, mat="lamp")
    f.text("HOTEL", w, c0 + 3.4, 13.08, 1.0, WHITE, d=0.62, depth=0.14, spacing=1.3, mat="lamp")
    for lo, hi in ((0.2, c0 - 0.2), (c0 + 1.2, c0 + 5.6)):
        for k in range(5):
            t = lo + (hi - lo) * k / 4
            f.beam(w.point(t, 0.5, 13.0), w.point(t, 0.5, 13.9), 0.025, "#6b655c")
    for k, s in enumerate(sides):
        plain(f, s, 11.4, "#e9deb4" if k else cream, rows=((3.7, 5.5), (7.85, 9.7)) if k == 0 else (), pitch=3.6, frame=black)
        for t in ((s.length - 0.55, 0.55) if k == 0 else (0.45, 0.45),):
            f.sweep(s, t[0] - t[1], t[0] + t[1], 0, 0.2, 0, 11.4, brick, "brick", top=False)
        if k:
            for j in range(3):
                f.aircon(s, 2.0 + j * 1.05, 3.3)
                f.aircon(s, 6.4 + j * 1.05, 6.6)
            f.sweep(s, 1.3, 1.42, 0, 0.1, 0, 11.4, "#c9c2a8", top=False)
    for i in range(1, 6):
        plain(f, edge(r, i), 12.9, "#ddd2ae")
    f.polygon([[Vector(p) for p in r]], 12.4, "#a7a197")
    return f


def tunjungan_60(m):
    """No. 60: gedung putih dengan mahkota bertingkat di sudut dan jendela krepyak cokelat."""
    f = Facade(m)
    r = load("tunjungan_60")[0]
    w = line(r, 6, 5, 4)
    white, trim, wood = "#f1eee7", "#f8f6f1", "#74402f"
    c0, L = w.s[1], w.length
    piers = [(0.0, 0.7), (c0 - 0.75, c0 + 0.45)]
    step = (L - c0 - 0.45 - 0.6) / 4
    piers += [(c0 + 0.45 + step * k - 0.28, c0 + 0.45 + step * k + 0.28) for k in (1, 2, 3)] + [(L - 0.6, L)]
    holes, arches = [], []
    for i, (a, b) in enumerate(zip(piers, piers[1:])):
        s0, s1 = a[1], b[0]
        gap = 0.35 if i == 0 else 0.3
        holes += [(s0 + gap, s1 - gap, 6.45, 8.8), (s0 + 0.12, s1 - 0.12, 0.17, 2.75)]
        arches.append((s0 + 0.12, s1 - 0.12))
    # Lantai dasar sampai bawah lengkung, lalu bidang dengan lubang lengkung, lalu lantai atas.
    f.wall(w, 0, L, 0, 3.05, [h for h in holes if h[2] < 1], white, depth=0.9)
    f.wall(w, 0, L, 5.0, 9.4, [h for h in holes if h[2] > 1], white, depth=0.3)
    bounds = [0.0] + [(a + b) / 2 if i else c0 for i, (a, b) in enumerate(piers[1:-1])] + [L]
    for (s0, s1), lo, hi in zip(arches, bounds, bounds[1:]):
        c, half = (s0 + s1) / 2, (s1 - s0) / 2
        arc = [(s0, 3.05)] + [(c - math.cos(math.pi * k / 12) * half, 3.35 + math.sin(math.pi * k / 12) * 1.2) for k in range(13)] + [(s1, 3.05)]
        f.shape(w, [[(lo, 3.05), *arc, (hi, 3.05), (hi, 5.0), (lo, 5.0)]], 0, white)
        f.reveal(w, arc, 0, 0.3, trim)
        f.shape(w, [arc], -0.29, "#33211a")
        n = max(3, round(half * 2 / 0.75))
        for k in range(1, 7):
            z = 3.12 + k * 0.2
            reach = half * math.sqrt(max(0.0, 1 - max(0.0, (z - 3.35) / 1.2) ** 2))
            f.sweep(w, c - reach, c + reach, -0.29, -0.23, z, z + 0.09, wood, ends=False)
        for k in range(1, n):
            t = s0 + (s1 - s0) * k / n
            rise = 3.35 + 1.2 * math.sqrt(max(0.0, 1 - ((t - c) / half) ** 2))
            f.sweep(w, t - 0.05, t + 0.05, -0.29, -0.18, 3.05, rise, wood, top=False, bottom=False)
        ribbon = [(c - math.cos(math.pi * k / 12) * (half + 0.16), 3.35 + math.sin(math.pi * k / 12) * 1.36) for k in range(13)]
        inner = [(c - math.cos(math.pi * k / 12) * half, 3.35 + math.sin(math.pi * k / 12) * 1.2) for k in range(13)]
        for a, b, x, y in zip(ribbon, ribbon[1:], inner, inner[1:]):
            f.face([w.point(a[0], 0.06, a[1]), w.point(b[0], 0.06, b[1]), w.point(y[0], 0.06, y[1]), w.point(x[0], 0.06, x[1])], trim, "paint", w.out(c))
        f.sweep(w, s0 - 0.12, s1 + 0.12, 0, 0.16, 2.8, 3.05, trim)
        f.window(w, s0, s1, 0.17, 2.75, -0.86, wood, 4, 1, bar=0.1, edge=0.12, tint="#231d1a", split=2.1)
    for s0, s1, z0, z1 in holes:
        if z0 < 1:
            continue
        n = max(3, round((s1 - s0) / 0.72))
        f.sweep(w, s0, s1, -0.3, -0.24, z0, z1, wood, ends=False, top=False, bottom=False)
        for k in range(n):
            a, b = s0 + (s1 - s0) * k / n, s0 + (s1 - s0) * (k + 1) / n
            # Daun krepyak penuh di tepi; di tengah kaca dengan krepyak pendek di atasnya.
            sill = z0 + 0.08 if k in (0, n - 1) else z0 + (z1 - z0) * 0.72
            f.louvres(w, a + 0.07, b - 0.07, sill, z1 - 0.08, -0.25, "#8d5140", 0.16, "#4a2a20")
            if sill > z0 + 0.1:
                f.face([w.point(a + 0.07, -0.22, z0 + 0.08), w.point(b - 0.07, -0.22, z0 + 0.08), w.point(b - 0.07, -0.22, sill - 0.06), w.point(a + 0.07, -0.22, sill - 0.06)], "#5b625c", "glass", w.out(a + 0.1))
                f.sweep(w, a, b, -0.24, -0.16, sill - 0.08, sill, wood, ends=False)
            f.sweep(w, a - 0.05 if k else a, a + 0.06, -0.26, -0.14, z0, z1, wood, top=False, bottom=False)
        f.moulding(w, s0 - 0.12, s1 + 0.12, [(z0 - 0.18, z0, 0.16), (z1, z1 + 0.12, 0.08)], trim)
    # Lis antarlantai bergigi, lis atap, dan tembok atas menerus.
    f.moulding(w, 0, L, [(5.02, 5.14, 0.12), (5.46, 5.62, 0.24)], trim)
    f.dentils(w, 0, L, 5.18, 5.44, 0, 0.15, 0.36, trim, 0.5)
    f.moulding(w, 0, L, [(9.0, 9.12, 0.12), (9.4, 9.55, 0.34), (9.55, 9.7, 0.44)], trim)
    f.sweep(w, 0, L, -0.3, 0.05, 9.7, 10.4, white, back=True)
    f.sweep(w, 0, L, -0.36, 0.13, 10.4, 10.54, trim, back=True)
    for i, (a, b) in enumerate(piers):
        f.sweep(w, a, b, 0, 0.2, 0, 9.4, white, top=False)
        f.sweep(w, a, b, 0, 0.27, 4.72, 5.0, trim)
        f.sweep(w, a, b, 0, 0.27, 8.95, 9.1, trim)
        if i != 1:
            for k in range(3):
                t = a + (b - a) * (k + 1) / 4
                for lo, hi in ((2.9, 4.6), (6.3, 8.8)):
                    f.sweep(w, t - 0.035, t + 0.035, 0.2, 0.235, lo, hi, trim, bottom=False)
        c, h = (a + b) / 2 if i != 1 else c0 - 0.2, 0.28
        f.sweep(w, c - h, c + h, -0.38, 0.22, 9.7, 10.85, white, back=True)
        f.sweep(w, c - h - 0.09, c + h + 0.09, -0.47, 0.31, 10.85, 10.98, trim, back=True)
        p = w.point(c, -0.08, 0)
        f.column(p.x, p.y, 0.09, 10.98, 11.08, trim, segments=8)
        f.column(p.x, p.y, 0.12, 11.08, 11.2, trim, segments=8, r1=0.17)
        f.column(p.x, p.y, 0.17, 11.2, 11.36, trim, segments=8, r1=0.04)
    # Mahkota sudut bertingkat.
    c = (piers[0][1] + piers[1][0]) / 2
    crown = [(2.25, 0), (2.25, 0.86), (1.62, 0.9), (1.36, 1.18), (0.92, 1.22), (0.92, 1.5), (0.40, 1.54), (0.36, 1.74), (0.24, 1.9), (0.1, 1.96)]
    outline = [(c + x, 10.1 + z) for x, z in crown] + [(c - x, 10.1 + z) for x, z in reversed(crown)]
    f.slab(w, outline[::-1], -0.24, 0.16, white, back=True)
    for sign in (-1, 1):
        for (xa, za), (xb, zb) in zip(crown[1:], crown[2:] + [(0, 1.98)]):
            f.beam(w.point(c + sign * xa, 0.05, 10.12 + za), w.point(c + sign * xb, 0.05, 10.12 + zb), 0.07, trim)
    f.text("ANNO", w, c, 10.98, 0.36, "#d8d4ca", d=0.18, depth=0.05, spacing=1.4)
    f.text("1912", w, c, 10.5, 0.36, "#d8d4ca", d=0.18, depth=0.05, spacing=1.4)
    top = w.point(c, -0.04, 0)
    f.beam((top.x, top.y, 12.0), (top.x, top.y, 13.8), 0.025, "#3a3633")
    f.beam((top.x - 0.3, top.y, 12.85), (top.x + 0.35, top.y, 13.15), 0.02, "#3a3633")
    f.face([(top.x + 0.2, top.y, 12.95), (top.x + 0.5, top.y, 13.22), (top.x + 0.2, top.y, 13.25)], "#3a3633")
    f.text("60", w, c0 + 0.24, 1.75, 0.24, "#3a3633", d=0.21, depth=0.03)
    # Kanopi masuk di petak ketiga.
    f.sweep(w, piers[3][0] - 0.1, piers[4][1] + 0.1, 0, 1.5, 2.78, 3.02, trim)
    f.lantern(w, c0 - 0.45, 3.3, 0.2)
    f.lantern(w, piers[2][0] + 0.28, 3.3, 0.2)
    south, north = line(r, 7, 6), line(r, 4, 3)
    f.wall(south, 0, south.length, 0, 9.4, [(s, s + 1.7, z0, z1) for s in (2.4, 6.6, 10.8, 15.0) for z0, z1 in ((3.2, 4.5), (6.35, 8.4))], white, depth=0.2)
    for s in (2.4, 6.6, 10.8, 15.0):
        f.window(south, s, s + 1.7, 3.2, 4.5, -0.2, wood, 2, 2, tint="#2c2420")
        f.window(south, s, s + 1.7, 6.35, 8.4, -0.2, wood, 3, 2, tint="#2c2420")
    plain(f, north, 9.4, white, rows=((6.35, 8.4),), pitch=3.4, frame=wood)
    around = line(r, 7, 6)
    f.moulding(around, 0, around.length, [(9.4, 9.7, 0.3)], trim)
    f.moulding(north, 0, north.length, [(9.4, 9.7, 0.3)], trim)
    for i in (0, 1, 2, 7):
        plain(f, edge(r, i), 9.5, "#ddd8cc")
    ring = ccw([r[i] for i in (0, 2, 4, 5, 6, 7)])
    low, high = inset(ring, 0.25), inset(ring, 7.6)
    f.slope(low, 9.7, high, 13.9, TILE)
    f.polygon([high], 13.9, TILE, "tile")
    f.polygon([[Vector(p) for p in r]], 9.65, "#9a958a")
    return f


def monumen_pers(m):
    """Monumen Pers Perjuangan: podium berpita kaca, blok empat lantai, dan menara jam."""
    f = Facade(m)
    r = load("monumen_pers")[0]
    white, trim, glass = "#ebe8de", "#f3f1ea", "#4f7284"

    def bend(a, b, c, k=0.45, n=5):
        """Sudut b dibulatkan."""
        p, q = b + (a - b) * k, b + (c - b) * k
        return [(p * (1 - t) ** 2 + b * (2 * t * (1 - t)) + q * t**2) for t in (i / n for i in range(n + 1))]

    # Podium dua lantai: ujung barat, sudut Embong Malang, sampai sisi Tunjungan.
    k0, k1, k2, k3, k4 = r[15], r[14], r[10], r[8], r[7]
    podium = Wall([r[16], k0, *bend(k0, k1, k2), *bend(k1, k2, k3, 0.3, 4), k4, *bend(k4, (r[6] + r[5]) / 2, r[4], 0.35, 5), r[4]])
    P = podium.length
    f.sweep(podium, 0, P, -2.2, -2.15, 0, 3.6, "#d9d5ca", ends=False, top=False)
    f.sweep(podium, 0, P, -2.15, 0, 0, 0.17, "#8f8b83", ends=False)
    n = round(P / 4.6)
    for i in range(n):
        s0, s1 = P * i / n, P * (i + 1) / n
        c = (s0 + s1) / 2
        if not any(abs(c - k) < 1.6 for k in podium.s[1:-1]):
            shopfront(f, podium, c - 1.55, c + 1.55, 3.0, -2.12, "#5c5a55", 3)
        p = podium.point(min(s0 + 0.4, P), -0.45, 0)
        f.column(p.x, p.y, 0.26, 0.1, 3.5, trim, segments=10)
    f.moulding(podium, 0, P, [(3.5, 3.62, 0.36), (3.62, 3.86, 0.44)], trim)
    f.sweep(podium, 0, P, -2.2, 0.0, 3.5, 3.62, "#cfcabd", ends=False, top=False)
    f.sweep(podium, 0, P, -0.25, 0, 3.86, 4.35, white, top=False)
    f.sweep(podium, 0, P, -0.25, -0.2, 4.35, 6.1, "#7d9298", "glass", ends=False, top=False)
    n = round(P / 1.25)
    for i in range(n + 1):
        t = min(max(P * i / n, 0.04), P - 0.04)
        f.sweep(podium, t - 0.035, t + 0.035, -0.2, -0.08, 4.35, 6.1, trim, top=False, bottom=False)
    for z in (4.78, 5.2, 5.65):
        f.sweep(podium, 0, P, -0.2, -0.12, z - 0.025, z + 0.025, trim, ends=False)
    f.sweep(podium, 0, P, -0.25, 0, 6.1, 7.4, white, back=True, top=False)
    f.moulding(podium, 0, P, [(6.1, 6.24, 0.40), (6.24, 6.34, 0.5), (7.28, 7.42, 0.12)], trim)
    outline = ccw([p for p in podium.pts] + [r[2], r[1], r[0], r[17]])
    f.polygon([outline], 7.2, "#b7b3a8")
    for i in (0, 1, 2, 3, 16, 17):
        plain(f, edge(r, i), 7.4, "#dcd8cc")

    # Blok empat lantai di belakang podium.
    at = lambda x, z: Vector((x - CENTRE[0], -(z - CENTRE[1])))
    west, kink, east, far, near = r[16], r[15], at(270.6, 540.4), at(267.61, 518.76), at(241.6, 533.17)
    block = Wall([west, kink, east, far])
    B, top, low = block.length, 15.3, 13.3
    floors = ((4.5, 6.0), (8.2, 10.0), (11.8, 13.6))
    wing = ((4.5, 6.0), (7.4, 9.0), (10.2, 11.7))
    a1, a2 = block.s[1], block.s[2]
    mid = (a1 + a2) / 2
    tower = 3.05
    holes = []
    for s0, s1, count, width in ((0.8, a1 - 0.6, 5, 2.3), (a1 + 0.5, mid - tower - 0.3, 1, 3.6), (mid + tower + 0.3, a2 - 0.5, 1, 3.6), (a2 + 0.8, B - 0.8, 4, 3.0)):
        for k in range(count):
            c = s0 + (s1 - s0) * (k + 0.5) / count
            holes += [(c - width / 2, c + width / 2, z0, z1) for z0, z1 in (floors[1:] if s0 > 1 else wing)]
    f.wall(block, 0, a1, 0, low, [h for h in holes if h[1] < a1], white, depth=0.2)
    f.wall(block, a1, B, 0, top, [h for h in holes if h[0] > a1], white, depth=0.2)
    for s0, s1, z0, z1 in holes:
        f.window(block, s0, s1, z0, z1, -0.18, "#d8d8d2", 4, 2, bar=0.06, edge=0.08, tint=glass)
        f.sweep(block, s0 - 0.15, s1 + 0.15, 0, 0.14, z0 - 0.14, z0, trim)
    for k in range(5):
        c = 0.8 + (a1 - 1.4) * (k + 0.5) / 5
        f.sweep(podium, c - 1.7, c + 1.7, -2.15, -2.1, 0.17, 3.0, "#5d625f", ends=False)
    f.sweep(block, 0, a1, 0, 0.1, 6.7, 6.84, trim)
    f.sweep(block, a1, B, 0, 0.1, 7.35, 7.49, trim)
    f.sweep(block, a1, B, 0, 0.1, 11.0, 11.14, trim)
    f.moulding(block, 0, a1, [(12.5, 12.62, 0.14), (13.0, 13.16, 0.72), (13.16, 13.4, 0.86)], trim)
    f.moulding(block, a1, B, [(14.35, 14.5, 0.16), (15.0, 15.16, 0.72), (15.16, 15.4, 0.86)], trim)
    # Sayap barat sedalam sembilan meter lebih rendah daripada blok depan.
    split = near + (far - near) * 0.18
    plain(f, Wall([far, split]), top, "#dedace", rows=floors, size=1.9)
    plain(f, Wall([split, near, west]), low, "#dedace", rows=wing, size=1.9)
    f.sweep(Wall([split, kink]), 0, (kink - split).length, -0.02, 0, low, top, white, ends=False)
    f.polygon([ccw([kink, east, far, split])], 15.35, "#b7b3a8")
    f.polygon([ccw([west, kink, split, near])], 13.35, "#b7b3a8")

    # Menara jam di tengah sisi depan, diapit sirip mendatar yang membulat.
    z1 = 18.9
    front = 1.9
    strip = 1.3
    f.sweep(block, mid - strip - 0.25, mid + strip + 0.25, 0, front, 7.0, z1, white, back=True)
    fins = 29
    f.sweep(block, mid - tower + 0.5, mid + tower - 0.5, -1.6, front - 1.0, 7.0, 7.35 + fins * 0.36, white, back=True)
    f.sweep(block, mid - tower - 0.1, mid + tower + 0.1, -1.7, front - 0.1, 7.35 + fins * 0.36, 7.55 + fins * 0.36, trim, back=True)
    for i in range(fins):
        z = 7.35 + i * 0.36
        for sign in (-1, 1):
            a, b = mid + sign * (strip + 0.25), mid + sign * tower
            bow = [(a, front - 0.1), (mid + sign * (tower - 0.75), front - 0.22), (mid + sign * (tower - 0.25), front - 0.62), (b, front - 1.2)]
            for (sa, da), (sb, db) in zip(bow, bow[1:]):
                o = (block.point(sb, db, 0) - block.point(sa, da, 0))
                out = Vector((o.y, -o.x, 0)) * sign
                f.face([block.point(sa, da, z), block.point(sb, db, z), block.point(sb, db, z + 0.2), block.point(sa, da, z + 0.2)], trim, "paint", out, smooth=False)
                for zz, up in ((z, -1), (z + 0.2, 1)):
                    f.face([block.point(sa, da, zz), block.point(sb, db, zz), block.point(sb, front - 1.4, zz), block.point(sa, front - 1.4, zz)], trim, "paint", Vector((0, 0, up)))
    f.window(block, mid - strip, mid + strip, 8.2, 16.0, front + 0.01, trim, 4, 7, bar=0.07, edge=0.12, tint="#3c6076")
    crown = [(-strip - 0.25, z1 - 0.1), (strip + 0.25, z1 - 0.1), (strip + 0.25, z1), (0, z1 + 1.25), (-strip - 0.25, z1)]
    f.slab(block, [(mid + x, z) for x, z in crown], -0.4, front, trim, back=True)
    # Bibir atap pelana yang menjorok, dengan dua bahu datar.
    for sign in (-1, 1):
        f.beam(block.point(mid + sign * (strip + 0.45), front - 0.1, z1 - 0.12), block.point(mid, front - 0.1, z1 + 1.32), 0.16, trim)
        a, b = sorted((mid + sign * (strip + 0.2), mid + sign * (strip + 0.75)))
        f.sweep(block, a, b, -0.4, front + 0.05, z1 - 0.35, z1 - 0.12, trim, back=True)
    f.disc(block, mid, 17.75, 1.1, front + 0.03, "#8e8b84", segments=28)
    f.disc(block, mid, 17.75, 1.0, front + 0.05, "#f4efe0", "lamp", 28)
    for k in range(12):
        t = math.tau * k / 12
        f.disc(block, mid + math.sin(t) * 0.83, 17.75 + math.cos(t) * 0.83, 0.07 if k % 3 else 0.11, front + 0.07, "#22201e", segments=6)
    for length, width, angle in ((0.55, 0.10, 0.9), (0.82, 0.07, 3.6)):
        sx, sz = math.sin(angle), math.cos(angle)
        f.slab(block, [(mid + sz * width / 2, 17.75 - sx * width / 2), (mid + sx * length, 17.75 + sz * length), (mid - sz * width / 2, 17.75 + sx * width / 2)], front + 0.07, front + 0.09, "#22201e")
    q = block.point(mid, 1.2, 0)
    f.beam((q.x, q.y, 20.0), (q.x, q.y, 22.9), 0.05, "#5c5a56")
    for z, rad in ((20.7, 0.42), (21.2, 0.36), (21.7, 0.3), (22.2, 0.24)):
        f.column(q.x, q.y, 0.05, z, z + 0.12, trim, segments=12, r1=rad, cap=True)

    # Tugu nama di sudut: dinding polos dengan pita kaca tegak.
    pylon = Wall([k3, k4])
    s0, s1, h = 0.4, 5.6, 11.6
    f.sweep(pylon, s0, s1, -3.0, 0.75, 0, h, white, back=True)
    f.sweep(pylon, s0 - 0.35, s1 + 0.35, -3.3, 1.15, h, h + 0.22, trim, back=True)
    f.window(pylon, s1 - 1.75, s1 - 0.95, 0.6, h - 0.35, 0.76, "#4a4e50", 2, 12, bar=0.04, edge=0.06, tint="#27333a")
    for i, word in enumerate(("MONUMEN", "PERS", "PERJUANGAN", "SURABAYA")):
        f.text(word, pylon, (s0 + s1 - 1.75) / 2, 9.0 - i * 0.68, 0.44, "#3a3835", d=0.79, depth=0.05, spacing=1.0)
    for i in range(18):
        f.sweep(pylon, s0 - 0.8, s0, -1.4, 0.35, 4.2 + i * 0.38, 4.38 + i * 0.38, trim)
    for i in range(20):
        z = 3.95 + i * 0.38
        q = pylon.point(s1 + 0.05, -1.5, 0)
        f.column(q.x, q.y, 1.3, z, z + 0.2, trim, segments=16, cap=True)
    q = pylon.point(s1 + 0.05, -1.5, 0)
    f.column(q.x, q.y, 1.05, 3.9, 11.55, white, segments=12, cap=True)
    return f


def taman_gantung(m):
    """Jembatan rangka baja dua lantai dengan tanaman menjuntai."""
    f = Facade(m)
    r = load("taman_gantung")[0]
    steel, slab, banner = "#2c2d2e", "#b9b7ae", "#c9cbc9"
    base, mid, top = 5.35, 8.95, 12.6
    ring = [Vector(p) for p in r]
    around = Wall([ring[(-i) % len(ring)] for i in range(len(ring) + 1)])
    for z, h, color in ((base, 0.34, steel), (mid, 0.3, steel), (top, 0.3, slab)):
        f.sweep(around, 0, around.length, -0.02, 0.0 if color == steel else 0.35, z, z + h, color, ends=False)
        f.polygon([ring], z, "#3a3a39", up=False, shade=1.2)
        f.polygon([ring], z + h, "#8a867c" if z < top else "#c3c1b8")
    # Balok melintang yang terlihat dari bawah jembatan.
    sides = [line(r, 3, 2), line(r, 5, 4)]
    a, b = sides
    for i in range(11):
        t = (i + 0.5) / 11
        p, q = a.point(a.length * t, 0, base - 0.1), b.point(b.length * (1 - t), 0, base - 0.1)
        f.beam(p, q, 0.12, steel)
    sides = [Wall([ring[3], ring[2]]), Wall([ring[5], ring[4]])]
    leaf = random.Random(4)
    greens = ("#4f7d3a", "#3d6a31", "#6a934a", "#2f5a2c", "#7ea257")
    for w in sides:
        L = w.length
        bays = 7
        for lo, hi in ((base + 0.34, mid), (mid + 0.3, top)):
            for i in range(bays + 1):
                p = min(max(L * i / bays, 0.12), L - 0.12)
                f.sweep(w, p - 0.11, p + 0.11, -0.2, 0.05, lo, hi, steel, back=True, top=False, bottom=False)
                if i < bays:
                    s0, s1 = L * i / bays, L * (i + 1) / bays
                    ends = ((s0, lo), (s1, hi)) if i % 2 else ((s0, hi), (s1, lo))
                    f.beam(w.point(ends[0][0], -0.08, ends[0][1]), w.point(ends[1][0], -0.08, ends[1][1]), 0.075, steel)
            f.sweep(w, 0, L, -0.05, 0.0, lo + 1.02, lo + 1.09, steel, ends=False, back=True)
            f.sweep(w, 0, L, -0.05, 0.0, lo + 0.55, lo + 0.59, steel, ends=False, back=True)
            f.sweep(w, 0, L, -0.06, 0.02, hi - 0.5, hi - 0.36, steel, ends=False, back=True)
        # Spanduk panjang di antara dua lantai.
        f.sweep(w, 0.5, L - 0.5, 0.06, 0.1, mid - 0.5, mid + 0.95, banner)
        f.text("TUNJUNGAN ROMANSA", w, L / 2, mid - 0.08, 0.85, "#4a4f57", d=0.12, depth=0.04, spacing=1.5)
        # Pot memanjang dan sulur dengan panjang tak beraturan.
        for z, count, reach in ((base + 0.34, 150, 1.05), (mid + 0.95, 90, 0.5)):
            f.sweep(w, 0.2, L - 0.2, 0.02, 0.32, z - 0.02, z + 0.26, "#5b5148")
            for i in range(count):
                c = 0.25 + (L - 0.5) * (i + leaf.random()) / count
                half, d = 0.05 + leaf.random() * 0.07, 0.18 + leaf.random() * 0.26
                # Rimbun bergelombang: beberapa rumpun menjuntai jauh lebih panjang.
                clump = 0.5 + 0.5 * math.sin(c * 1.7 + (0 if w is sides[0] else 2)) * math.sin(c * 0.6 + 1)
                down = reach * (0.15 + 0.85 * clump * leaf.random())
                o, lean = w.out(c), (leaf.random() - 0.5) * 0.16
                color = leaf.choice(greens)
                f.face([w.point(c - half, d, z + 0.34), w.point(c + half, d, z + 0.34), w.point(c + half + lean, d + 0.06, z - down * 0.6), w.point(c + lean * 1.6, d + 0.04, z - down), w.point(c - half + lean, d + 0.06, z - down * 0.7)], color, "paint", o)
            for i in range(count // 3):
                c = 0.35 + (L - 0.7) * (i + leaf.random()) / (count // 3)
                q, h = w.point(c, 0.17, 0), 0.22 + leaf.random() * 0.3
                f.column(q.x, q.y, 0.24, z + 0.2, z + 0.2 + h * 0.55, leaf.choice(greens), segments=5, r1=0.30)
                f.column(q.x, q.y, 0.30, z + 0.2 + h * 0.55, z + 0.2 + h, leaf.choice(greens), segments=5, r1=0.08)
    for w in (line(r, 6, 5), line(r, 2, 1), line(r, 1, 0)):
        for lo, hi in ((base + 0.34, mid), (mid + 0.3, top)):
            n = max(1, round(w.length / 3.2))
            for i in range(n + 1):
                p = min(max(w.length * i / n, 0.1), w.length - 0.1)
                f.sweep(w, p - 0.09, p + 0.09, -0.18, 0.0, lo, hi, steel, back=True, top=False, bottom=False)
            for z in (lo + 0.55, lo + 1.05, hi - 0.45):
                f.sweep(w, 0, w.length, -0.05, 0.0, z, z + 0.07, steel, ends=False, back=True)
    # Tiang di kedua ujung, di luar badan jalan.
    for w in sides:
        for s in (0.35, w.length - 0.35):
            p = w.point(s, -0.35, 0)
            f.column(p.x, p.y, 0.24, 0, base, "#6c6e6c", segments=10)
    return f


BUILDERS = [locaahands, graha_tunjungan, tunjungan_43, tunjungan_37, varna, tunjungan_60, monumen_pers, taman_gantung]
CENTRE = (264.95, 544.17)
#: Sudut pandang pemeriksaan (timur, utara, tinggi) dari titik berat gedung, lalu titik tuju dan lensa.
VIEWS = {
    "locaahands": ((-33, -8, 2.2), (-4, 3, 5.5), 26),
    "graha_tunjungan": ((-27, -10, 2.2), (-8, -7, 5.5), 24),
    "tunjungan_43": ((-28, -13, 2.2), (-8, -11, 6.0), 24),
    "tunjungan_37": ((-30, -30, 2.2), (-14, -17, 5.0), 26),
    "varna": ((-40, -22, 2.2), (-19, -13, 6.5), 26),
    "tunjungan_60": ((32, -22, 2.2), (9, -1, 5.5), 26),
    "monumen_pers": ((14, -62, 2.4), (1, -4, 9.5), 30),
    "taman_gantung": ((-16, 30, 2.2), (3, 0, 8.0), 28),
}


def main():
    reset()
    materials = create_materials()
    only = sys.argv[sys.argv.index("--only") + 1] if "--only" in sys.argv else None
    objects = []
    for builder in BUILDERS:
        if only and builder.__name__ != only:
            continue
        ob = builder(materials).build(builder.__name__)
        objects.append(ob)
        print(f"  {ob.name}: {sum(len(p.vertices) - 2 for p in ob.data.polygons)} segitiga, {len(ob.data.materials)} bahan")
    if not only:
        export(MODELS / "tunjungan.glb", objects)
    folder = preview_dir()
    if folder and only:
        show_vertex_colors(materials)
        mesh_object("ground", [(-200, -200, 0), (200, -200, 0), (200, 200, 0), (-200, 200, 0)], [(0, 1, 2, 3)], [material("g", "#6b6e72", 0.9)])
        eye, target, lens = VIEWS[only]
        render_views(folder, only, target, {"a": eye}, size=(1100, 720), lens=lens, sun=(0.8, -0.5, 0.0) if only != "tunjungan_60" else (0.8, 0.5, 0.3))


main()
