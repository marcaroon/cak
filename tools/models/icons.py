"""Tempat khas Surabaya di luar Jalan Tunjungan, di atas denah OSM.

    node tools/models/run-blender.mjs icons [--only nama] [--preview folder]

Caranya sama dengan facades.py: denah, arah hadap, dan tinggi menara dari peta;
susunan, warna, dan ornamen ditaksir dari foto berlisensi terbuka yang hanya
dilihat (docs/CREDITS.md). Pasar Genteng belum punya foto rujukan masa kini,
jadi mukanya rekaan yang lazim untuk pasar bertingkat.
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import MODELS, material, mesh_object, preview_dir, render_views, reset
from facade_kit import Facade, Wall, ccw, create_materials, export, inset, show_vertex_colors
from footprint import load, load_towers
from mathutils import Vector
from slim_glb import slim

WHITE, TRIM, EAVE = "#efece2", "#f7f4ec", "#e4dfd2"
ROOF, RIDGE = "#a8452c", "#8c3823"
WOOD, GOLD, STONE = "#6b4226", "#c9a04a", "#9b9a94"
PANE = "#27343b"


class Frame:
    """Arah hadap gedung, sama dengan `angle` di config.json: u ke kanan, v ke arah muka."""

    def __init__(self, angle):
        a = math.radians(angle)
        self.u = Vector((math.cos(a), math.sin(a)))
        self.v = Vector((math.sin(a), -math.cos(a)))

    def at(self, u, v):
        return self.u * u + self.v * v

    def ring(self, r):
        """Persegi (u0, u1, v0, v1) berlawanan jarum jam, mulai dari kiri depan."""
        u0, u1, v0, v1 = r
        return [self.at(u0, v1), self.at(u1, v1), self.at(u1, v0), self.at(u0, v0)]

    def wall(self, *points):
        return Wall([self.at(*p) for p in points])

    def sides(self, r):
        """Sisi depan, kanan, belakang, dan kiri."""
        c = self.ring(r)
        return [Wall([c[i], c[(i + 1) % 4]]) for i in range(4)]


def loop(ring):
    """Dinding keliling yang sambungannya di tengah sisi terpanjang, supaya semua sudut bertemu rapi."""
    n = len(ring)
    i = max(range(n), key=lambda k: (ring[(k + 1) % n] - ring[k]).length)
    mid = (ring[i] + ring[(i + 1) % n]) / 2
    return Wall([mid, *(ring[(i + 1 + k) % n] for k in range(n)), mid])


def arc(ring, a, b):
    """Bagian cincin CCW dari titik terdekat ke `a` sampai titik terdekat ke `b`."""
    near = lambda p: min(range(len(ring)), key=lambda i: (ring[i] - Vector(p)).length)
    i, j = near(a), near(b)
    return Wall([ring[(i + k) % len(ring)] for k in range((j - i) % len(ring) + 1)])


def openings(length, count, size, rows, margin=0.6):
    step = (length - 2 * margin) / count
    return [(margin + step * (i + 0.5) - size / 2, margin + step * (i + 0.5) + size / 2, a, b) for a, b in rows for i in range(count)]


def windows(f, w, z0, z1, rows, pitch, size, color, frame=WOOD, cols=2, sashes=2, tint=PANE, sill=TRIM, depth=0.22, shutters=None):
    count = max(1, int(w.length // pitch))
    holes = openings(w.length, count, min(size, w.length * 0.8), rows)
    f.wall(w, 0, w.length, z0, z1, holes, color, depth=depth)
    for a, b, lo, hi in holes:
        f.window(w, a, b, lo, hi, -depth, frame, cols, sashes, tint=tint)
        if sill:
            f.sweep(w, a - 0.12, b + 0.12, 0, 0.12, lo - 0.14, lo, sill)
        if shutters:
            for s0, s1 in ((a - size * 0.46, a - 0.03), (b + 0.03, b + size * 0.46)):
                f.louvres(w, s0, s1, lo, hi, 0.03, shutters, pitch=0.55, back="#3a2418")


def hip(f, q, r, z, rise, over=0.9, color=ROOF):
    """Atap limasan di atas persegi, dengan tritisan, lisplang, dan jurai."""
    u0, u1, v0, v1 = r[0] - over, r[1] + over, r[2] - over, r[3] + over
    half = min(u1 - u0, v1 - v0) / 2
    low = q.ring((u0, u1, v0, v1))
    if u1 - u0 >= v1 - v0:
        a, b = q.at(u0 + half, (v0 + v1) / 2), q.at(u1 - half, (v0 + v1) / 2)
        high = [a, b, b, a]
    else:
        a, b = q.at((u0 + u1) / 2, v1 - half), q.at((u0 + u1) / 2, v0 + half)
        high = [a, a, b, b]
    f.slope(low, z, high, z + rise, color)
    f.polygon([low], z - 0.2, EAVE, up=False)
    around = loop(low)
    f.sweep(around, 0, around.length, -0.05, 0.02, z - 0.2, z + 0.04, TRIM, ends=False)
    for p, t in zip(low, high):
        f.beam((p.x, p.y, z + 0.05), (t.x, t.y, z + rise + 0.05), 0.13, RIDGE)
    if (a - b).length > 0.3:
        f.beam((a.x, a.y, z + rise + 0.08), (b.x, b.y, z + rise + 0.08), 0.17, RIDGE)


def flat(f, ring, z, color="#b4b0a6", parapet=0.7, wall=WHITE):
    """Dak datar dengan tembok tepi."""
    f.polygon([ring], z, color)
    if parapet:
        w = loop(ring)
        f.sweep(w, 0, w.length, -0.22, 0.06, z - 0.05, z + parapet, wall, ends=False, back=True)


def balustrade(f, w, z, h=0.95, color=TRIM, d=-0.25):
    L = w.length
    f.sweep(w, 0, L, d, d + 0.22, z, z + 0.14, color, back=True)
    f.sweep(w, 0, L, d, d + 0.24, z + h - 0.14, z + h, color, back=True)
    n = max(2, round(L / 0.5))
    for i in range(n):
        s = L * (i + 0.5) / n
        f.sweep(w, s - 0.07, s + 0.07, d + 0.05, d + 0.17, z + 0.14, z + h - 0.14, color, back=True, top=False, bottom=False)


def flagpole(f, p, height):
    f.column(p.x, p.y, 0.9, 0, 0.75, TRIM, segments=8, cap=True)
    f.column(p.x, p.y, 0.09, 0.7, height, "#d9dbda", segments=8, r1=0.05)
    for z0, color in ((height - 1.1, "#c4161f"), (height - 2.0, "#f3f2ee")):
        for k in range(4):
            a, b = 0.08 + k * 0.68, 0.08 + (k + 1) * 0.68
            y = lambda t: math.sin(t * 2.3) * 0.16
            pts = [(p.x + a, p.y + y(a), z0), (p.x + b, p.y + y(b), z0), (p.x + b, p.y + y(b), z0 + 0.9), (p.x + a, p.y + y(a), z0 + 0.9)]
            f.face(pts, color, out=Vector((0, -1, 0)))
            f.face(pts, color, out=Vector((0, 1, 0)))


# ---------------------------------------------------------------------------

def grahadi(m):
    """Gedung Negara Grahadi: putih dua lantai, serambi bertiang ganda, dan atap limasan merah."""
    f, q = Facade(m), Frame(-18)
    main, porch, coach = (-17.9, 32.3, -30.2, 0.6), (-6.8, 23.0, 0.6, 13.2), (1.7, 13.4, 13.2, 20.4)
    rows = ((0.75, 3.7), (5.5, 8.2))
    front, right, back, left = q.sides(main)
    for w in (front, right, left):
        windows(f, w, 0, 9.4, rows, 4.9, 1.7, WHITE, cols=2, sashes=3, shutters=WOOD)
    windows(f, back, 0, 9.4, rows, 4.9, 1.7, WHITE, cols=2, sashes=2)
    around = loop(q.ring(main))
    f.moulding(around, 0, around.length, [(4.6, 4.85, 0.14), (8.9, 9.1, 0.12), (9.1, 9.4, 0.3)], TRIM, ends=False)
    hip(f, q, main, 9.5, 5.6, 1.1)

    # Serambi dua lantai: tiang berpasangan berkepala emas, balkon, dan lisplang tinggi.
    deck = q.ring(porch)
    f.polygon([deck], 0.45, "#cfc8b8", "granite")
    edge = q.wall((-6.8, 0.6), (-6.8, 13.2), (23.0, 13.2), (23.0, 0.6))
    f.sweep(edge, 0, edge.length, -0.3, 0.0, 0, 0.45, "#c2bcae", "granite", ends=False)
    f.sweep(edge, 0, edge.length, 0.0, 0.4, 0, 0.24, "#c2bcae", "granite")
    f.polygon([deck], 4.55, "#d8d2c4", up=False)
    f.polygon([deck], 4.95, "#c9bfae")
    f.sweep(edge, 0, edge.length, -0.7, 0.05, 4.5, 4.95, TRIM, back=True)
    f.moulding(edge, 0, edge.length, [(4.86, 5.02, 0.2)], TRIM)
    f.polygon([deck], 9.0, "#ded8ca", up=False)
    f.sweep(edge, 0, edge.length, -0.7, 0.05, 8.85, 9.9, TRIM, back=True)
    f.moulding(edge, 0, edge.length, [(9.0, 9.1, 0.14), (9.65, 9.95, 0.35)], TRIM)
    pairs = [(u, 12.75) for u in (-6.2, -0.4, 5.0, 11.2, 16.6, 22.4)] + [(u, v) for u in (-6.3, 22.5) for v in (7.6, 2.4)]
    for u, v in pairs:
        for du in (-0.42, 0.42):
            p = q.at(u + du * (0.9 if v > 12 else 0), v + (0 if v > 12 else du * 0.9))
            for z0, z1, r in ((0.45, 4.5, 0.27), (4.95, 8.85, 0.23)):
                f.column(p.x, p.y, r * 1.5, z0, z0 + 0.3, TRIM, segments=10, cap=True)
                f.column(p.x, p.y, r, z0 + 0.3, z1 - 0.45, TRIM, segments=12, r1=r * 0.86)
                f.column(p.x, p.y, r * 0.95, z1 - 0.45, z1 - 0.12, GOLD, segments=12, r1=r * 1.5)
                f.column(p.x, p.y, r * 1.6, z1 - 0.12, z1, TRIM, segments=10)
    for w in (q.wall((-6.8, 13.2), (23.0, 13.2)), q.wall((23.0, 13.2), (23.0, 0.6)), q.wall((-6.8, 0.6), (-6.8, 13.2))):
        balustrade(f, w, 4.95)
    hip(f, q, (-6.8, 23.0, -8.0, 13.2), 9.95, 4.3, 0.8)

    # Kanopi kereta di depan serambi, atapnya menjadi teras balkon.
    terrace = q.ring(coach)
    f.polygon([terrace], 4.55, "#d8d2c4", up=False)
    f.polygon([terrace], 4.95, "#c9bfae")
    rim = q.wall((1.7, 13.2), (1.7, 20.4), (13.4, 20.4), (13.4, 13.2))
    f.sweep(rim, 0, rim.length, -0.7, 0.05, 4.3, 4.95, TRIM, back=True)
    f.moulding(rim, 0, rim.length, [(4.82, 5.02, 0.22)], TRIM)
    for u in (2.3, 5.4, 9.7, 12.8):
        for du in (-0.36, 0.36):
            p = q.at(u + du, 19.8)
            f.column(p.x, p.y, 0.38, 0, 0.5, TRIM, segments=10, cap=True)
            f.column(p.x, p.y, 0.26, 0.5, 3.9, TRIM, segments=12, r1=0.22)
            f.column(p.x, p.y, 0.24, 3.9, 4.2, GOLD, segments=12, r1=0.38)
            f.column(p.x, p.y, 0.4, 4.2, 4.3, TRIM, segments=10)
    for w in (q.wall((1.7, 20.4), (13.4, 20.4)), q.wall((13.4, 20.4), (13.4, 13.2)), q.wall((1.7, 13.2), (1.7, 20.4))):
        balustrade(f, w, 4.95)
    shield = q.wall((1.7, 13.2), (13.4, 13.2))
    f.disc(shield, 5.85, 9.45, 0.62, 0.42, GOLD, segments=16)
    f.disc(shield, 5.85, 9.45, 0.42, 0.44, "#a3231f", segments=12)

    # Sayap satu lantai mengapit halaman rumput.
    for r, inner in (((-67.3, -17.9, -29.9, -3.4), 0), ((32.3, 58.6, -30.3, -3.7), 0), ((58.3, 76.8, -24.1, 55.6), 3), ((-69.6, -44.4, -6.4, 52.2), 1)):
        for i, w in enumerate(q.sides(r)):
            windows(f, w, 0, 5.2, ((0.7, 3.5),), 4.6, 1.6, WHITE, cols=2, sashes=2, shutters=WOOD if i in (0, inner) else None)
        around = loop(q.ring(r))
        f.moulding(around, 0, around.length, [(4.75, 4.9, 0.1), (4.9, 5.2, 0.25)], TRIM, ends=False)
        hip(f, q, r, 5.3, min(r[1] - r[0], r[3] - r[2]) * 0.21, 1.5)
    flagpole(f, q.at(7.5, 46), 15)
    return f


def balai_kota(m):
    """Balai Kota Surabaya: atap merah bertingkat, dua menara batu di pintu, dan menara tangga di ujung."""
    f, q = Facade(m), Frame(-16)
    wall, glass = "#ebe6d8", "#33454d"
    rows = ((1.1, 3.6), (5.4, 8.0))
    west, middle, east = (-51.7, -29.5, -11.5, 10.8), (-29.5, 32.4, -12.4, 17.4), (32.4, 52.3, -11.8, 11.1)
    for r in (west, middle, east):
        for w in q.sides(r):
            windows(f, w, 0, 9.4, rows, 3.7, 2.3, wall, frame="#efece4", cols=3, sashes=2, tint=glass)
            n = int(w.length // 3.7)
            for i in range(n + 1):
                s = 0.6 + (w.length - 1.2) * i / n
                f.sweep(w, s - 0.24, s + 0.24, 0, 0.26, 0.9, 9.0, TRIM, bottom=False)
        around = loop(q.ring(r))
        f.moulding(around, 0, around.length, [(0, 0.9, 0.3, STONE), (4.45, 4.75, 0.16), (9.0, 9.4, 0.35)], TRIM, ends=False)
        hip(f, q, r, 9.5, min(r[1] - r[0], r[3] - r[2]) * 0.2, 1.5)
    # Tingkat atas di tengah: dinding pendek berjendela, lalu atap kedua.
    crown = (-13.5, 16.5, -6.5, 11.5)
    for w in q.sides(crown):
        windows(f, w, 11.2, 15.2, ((13.0, 14.6),), 2.6, 1.7, wall, frame="#efece4", cols=2, sashes=1, tint=glass, sill=None)
    hip(f, q, crown, 15.3, 5.0, 1.4)
    # Menara tangga putih dengan celah kaca tegak.
    for r in ((-46.0, -38.3, 9.0, 17.2), (42.6, 50.2, 9.0, 17.1), (-48.3, -39.1, -23.0, -10.0), (42.1, 52.3, -23.4, -10.0), (-15.8, -6.8, -19.8, -11), (8.3, 11.3, -19.8, -11)):
        for w in q.sides(r):
            L = w.length
            holes = [(L / 2 - 0.55, L / 2 + 0.55, 1.4, 10.2)] if L > 4 else []
            f.wall(w, 0, L, 0, 11.6, holes, TRIM, depth=0.25)
            for a, b, lo, hi in holes:
                f.window(w, a, b, lo, hi, -0.25, "#d9d5ca", 1, 6, tint=glass)
        around = loop(q.ring(r))
        f.moulding(around, 0, around.length, [(11.25, 11.6, 0.2)], TRIM, ends=False)
        flat(f, q.ring(r), 11.55, parapet=0.4, wall=TRIM)
    # Pintu utama: dua menara persegi batu kelabu, tulisan, dan kanopi bertiang putih.
    door = q.wall((-5.7, 19.2), (7.9, 19.2))
    for w in (door, q.wall((7.9, 19.2), (7.9, 17.0)), q.wall((-5.7, 17.0), (-5.7, 19.2))):
        f.wall(w, 0, w.length, 0, 11.8, [], wall)
    f.polygon([q.ring((-5.7, 7.9, 15.0, 19.2))], 11.8, "#b4b0a6")
    f.sweep(door, 0, door.length, -4.0, 0.25, 11.4, 11.9, TRIM, back=True)
    f.window(door, 2.9, 10.7, 0.2, 3.7, 0.03, "#efece4", 5, 1, tint=glass, split=2.7)
    f.window(door, 2.9, 10.7, 5.3, 8.1, 0.03, "#efece4", 6, 2, tint=glass)
    f.text("BALAI KOTA", door, 6.8, 9.85, 0.95, "#3b3a38", d=0.06, spacing=1.3)
    f.text("PEMERINTAH KOTA SURABAYA", door, 6.8, 8.95, 0.46, "#3b3a38", d=0.06, spacing=1.1)
    for u in (-6.6, 8.8):
        r = (u - 1.5, u + 1.5, 16.0, 20.2)
        for w in q.sides(r):
            f.wall(w, 0, w.length, 0, 15.6, [], "#8f918f", "granite")
            for z in (3.2, 6.4, 9.6, 12.8):
                f.sweep(w, 0, w.length, 0, 0.05, z, z + 0.12, "#7b7d7b")
            f.window(w, w.length / 2 - 0.4, w.length / 2 + 0.4, 9.9, 14.8, 0.03, "#dcd9d0", 1, 5, tint=glass)
        flat(f, q.ring(r), 15.6, parapet=0.35, wall="#8f918f")
        p = q.at(u, 18.1)
        f.column(p.x, p.y, 0.06, 15.6, 18.6, "#d9dbda", segments=6)
    canopy = (-7.4, 9.6, 19.0, 26.4)
    f.polygon([q.ring(canopy)], 4.15, "#dcd7ca", up=False)
    f.polygon([q.ring(canopy)], 4.75, "#b4b0a6")
    rim = loop(q.ring(canopy))
    f.sweep(rim, 0, rim.length, -0.3, 0.05, 4.1, 4.85, TRIM, ends=False, back=True)
    for u in (-6.6, -1.8, 4.0, 8.8):
        p = q.at(u, 25.6)
        f.column(p.x, p.y, 0.45, 0, 0.45, STONE, "granite", segments=12, cap=True)
        f.column(p.x, p.y, 0.3, 0.45, 4.15, TRIM, segments=14)
    for i in range(3):
        f.polygon([q.ring((-5.4 + i * 0.35, 7.6 - i * 0.35, 19.1, 22.4 - i * 0.4))], 0.3 + i * 0.13, "#bdb8ac", "granite")
        step = q.wall((-5.4 + i * 0.35, 22.4 - i * 0.4), (7.6 - i * 0.35, 22.4 - i * 0.4))
        f.sweep(step, 0, step.length, -0.4, 0, 0, 0.3 + i * 0.13, "#bdb8ac", "granite", top=False)
    flagpole(f, q.at(1.1, 47), 17)
    return f


def arched(f, w, c, half, z0, z1, frame, tint=PANE, d=0.03):
    """Jendela lengkung menempel: ambang putih, kaca, dan batang tengah."""
    def outline(h, top):
        return [(c - h, z0), (c + h, z0), *[(c + math.cos(t) * h, top - h + math.sin(t) * h) for t in (math.pi * i / 8 for i in range(9))]]
    f.slab(w, outline(half + 0.16, z1 + 0.16), 0, d + 0.05, TRIM)
    f.shape(w, [outline(half, z1)], d + 0.07, tint, "glass")
    f.sweep(w, c - 0.04, c + 0.04, d + 0.07, d + 0.12, z0, z1, frame, top=False, bottom=False)
    for z in (z0 + (z1 - z0) * 0.34, z0 + (z1 - z0) * 0.68):
        f.sweep(w, c - half, c + half, d + 0.07, d + 0.11, z - 0.035, z + 0.035, frame, ends=False)


def balai_pemuda(m):
    """Balai Pemuda: menara segi delapan berkubah merah, gavel lancip, dan balai beratap tinggi."""
    f, q = Facade(m), Frame(-18)
    hall = (-18.6, 20.8, -17.3, 11.6)
    for i, w in enumerate(q.sides(hall)):
        f.wall(w, 0, w.length, 0, 7.4, [], WHITE)
        n = int(w.length // 4.6)
        for k in range(n):
            c = w.length * (k + 0.5) / n
            for t in (-0.75, 0.75):
                arched(f, w, c + t, 0.55, 1.0, 3.9, WOOD)
                f.window(w, c + t - 0.5, c + t + 0.5, 5.3, 6.6, 0.03, WOOD, 2, 1)
    around = loop(q.ring(hall))
    f.moulding(around, 0, around.length, [(0, 0.7, 0.14, STONE), (6.95, 7.4, 0.28)], TRIM, ends=False)
    hip(f, q, hall, 7.5, 8.6, 1.0)
    # Serambi bertiang dengan atap sengkuap di muka dan sisi kanan.
    lean = q.wall((-8.0, 14.6), (20.8, 14.6))
    f.face([*(lean.point(s, 0.5, 4.0) for s in (0, lean.length)), *(lean.point(s, -3.05, 5.2) for s in (lean.length, 0))], ROOF, "tile", Vector((0, 0, 1)))
    f.sweep(lean, 0, lean.length, 0.3, 0.52, 3.78, 4.02, TRIM, back=True)
    for i in range(9):
        p = lean.point(0.4 + (lean.length - 0.8) * i / 8, 0.1, 0)
        f.column(p.x, p.y, 0.17, 0, 3.85, TRIM, segments=10, r1=0.14)
    # Gavel lancip di pintu masuk dan di kedua sisi balai.
    def gable(w, c, half, eave, peak, door=True):
        out = [(c - half, 0), (c + half, 0), (c + half, eave), (c, peak), (c - half, eave)]
        f.slab(w, out, -0.6, 0.1, WHITE, back=True)
        for a, b in zip(out[2:], out[3:]):
            f.beam(w.point(a[0], -0.2, a[1] + 0.08), w.point(b[0], -0.2, b[1] + 0.08), 0.2, TRIM)
        for t in (-0.42, 0, 0.42):
            arched(f, w, c + half * t, half * 0.16, eave - 0.6 - (0.5 if t else 0), eave + 2.3 - (0.9 if t else 0), WOOD, d=0.11)
        if door:
            arched(f, w, c, half * 0.48, 0.2, 4.2, WOOD, "#3b2417", d=0.11)
        p = w.point(c, -0.2, 0)
        f.column(p.x, p.y, 0.07, peak, peak + 1.7, TRIM, segments=6, r1=0.02)
    porch = q.wall((-3.8, 21.0), (4.8, 21.0))
    for w in (q.wall((4.8, 21.0), (4.8, 11.0)), q.wall((-3.8, 11.0), (-3.8, 21.0))):
        f.wall(w, 0, w.length, 0, 7.0, [], WHITE)
        for c in (2.6, 6.8):
            arched(f, w, c, 0.7, 1.0, 4.2, WOOD)
    gable(porch, porch.length / 2, porch.length / 2, 7.0, 12.6)
    f.text("BALAI PEMUDA", porch, porch.length / 2, 4.95, 0.62, "#8a2c20", d=0.13, spacing=1.0)
    a, b = q.at(0.5, 21.0), q.at(0.5, 0)
    for u in (-3.9, 4.9):
        lo, hi = q.at(u, 21.0), q.at(u, 6)
        f.face([(lo.x, lo.y, 7.0), (hi.x, hi.y, 7.0), (b.x, b.y, 11.9), (a.x, a.y, 11.9)], ROOF, "tile", Vector((0, 0, 1)))
    side = q.wall((20.8, 6.0), (20.8, -11.0))
    gable(side, side.length / 2, 4.6, 7.4, 13.0, door=False)

    # Menara segi delapan dengan kubah bersirip putih.
    centre, r = q.at(-15.4, 10.3), 7.5
    ring = [centre + Vector((math.cos(t), math.sin(t))) * r for t in (math.radians(22.5 + 45 * i - 18) for i in range(8))]
    for i in range(8):
        w = Wall([ring[i], ring[(i + 1) % 8]])
        f.wall(w, 0, w.length, 0, 11.0, [], WHITE)
        for t in (-1.0, 1.0):
            arched(f, w, w.length / 2 + t, 0.62, 1.2, 4.4, WOOD)
            arched(f, w, w.length / 2 + t, 0.62, 6.4, 9.4, WOOD)
        for s in (0.22, w.length - 0.22):
            f.sweep(w, s - 0.22, s + 0.22, 0, 0.18, 0, 10.4, TRIM, bottom=False)
    around = loop(ring)
    f.moulding(around, 0, around.length, [(0, 0.7, 0.2, STONE), (5.1, 5.4, 0.16), (10.3, 10.6, 0.25), (10.6, 11.0, 0.6)], TRIM, ends=False)
    f.polygon([[centre + (p - centre) * 1.08 for p in ring]], 11.0, TRIM)
    curve = [(7.4, 11.0), (7.2, 12.4), (6.5, 14.0), (5.3, 15.6), (3.7, 16.9), (1.9, 17.8), (1.0, 18.1)]
    octagon = lambda k: [centre + (p - centre) * (k / r) for p in ring]
    for (r0, z0), (r1, z1) in zip(curve, curve[1:]):
        f.slope(octagon(r0), z0, octagon(r1), z1, ROOF)
        for p, t in zip(octagon(r0), octagon(r1)):
            f.beam((p.x, p.y, z0 + 0.06), (t.x, t.y, z1 + 0.06), 0.17, TRIM)
    f.column(centre.x, centre.y, 0.95, 18.0, 19.6, TRIM, segments=8)
    f.column(centre.x, centre.y, 1.25, 19.6, 21.2, ROOF, "tile", segments=8, r1=0.05)
    f.column(centre.x, centre.y, 0.05, 21.0, 22.8, "#55524c", segments=6)
    # Kolam bundar di alun-alun.
    p = q.at(24, 23)
    f.column(p.x, p.y, 4.2, 0.1, 0.65, "#c9c3b4", "granite", segments=28, cap=True)
    f.polygon([[p + Vector((math.cos(t), math.sin(t))) * 3.8 for t in (math.tau * i / 28 for i in range(28))]], 0.67, "#4f8a94", "glass")
    f.column(p.x, p.y, 0.7, 0.66, 1.3, "#c9c3b4", "granite", segments=14, cap=True)
    return f


def bambu_runcing(m):
    """Monumen Bambu Runcing: lima ruas bambu putih berujung miring di atas alas bertingkat."""
    f = Facade(m)
    for r, z0, z1, color in ((5.0, 0, 0.8, "#b9b6ad"), (4.2, 0.8, 1.6, "#cbc8bf"), (3.3, 1.6, 2.4, "#dedbd2")):
        f.column(0, 0, r, z0, z1, color, "granite", segments=28, cap=True)
    n = 20
    for x, y, r, top, turn in ((0.05, 0.1, 0.78, 17.3, 1.1), (1.35, -0.5, 0.7, 14.2, -0.3), (-1.3, -0.55, 0.7, 12.6, 3.3), (0.5, 1.45, 0.66, 10.6, 1.6), (-0.65, -1.7, 0.64, 9.0, 4.4)):
        cut = 2.6
        knots = 6
        for k in range(knots):
            z0, z1 = 2.4 + (top - cut - 2.4) * k / knots, 2.4 + (top - cut - 2.4) * (k + 1) / knots
            f.column(x, y, r, z0, z1 - 0.12, WHITE, segments=n, r1=r * 0.97)
            f.column(x, y, r * 1.09, z1 - 0.16, z1, TRIM, segments=n, cap=True)
        rim = lambda k, rad: Vector((x + math.cos(math.tau * k / n) * rad, y + math.sin(math.tau * k / n) * rad, top - cut + cut * (0.5 + 0.5 * math.cos(math.tau * k / n - turn)) * (rad / r)))
        for k in range(n):
            a, b = rim(k, r), rim(k + 1, r)
            mid = math.tau * (k + 0.5) / n
            f.face([(a.x, a.y, top - cut - 0.02), (b.x, b.y, top - cut - 0.02), b, a], WHITE, out=Vector((math.cos(mid), math.sin(mid), 0.01)), smooth=True)
            c, d = rim(k, r * 0.7), rim(k + 1, r * 0.7)
            f.face([a, b, d, c], TRIM, out=Vector((0, 0, 1)))
        inner = [rim(k, r * 0.7) for k in range(n)]
        f.face(inner, "#4c4a45", out=Vector((0, 0, 1)))
    for k in range(18):
        t = math.tau * k / 18
        f.column(math.cos(t) * 4.6, math.sin(t) * 4.6, 0.36, 0.8, 1.25, ("#4d7a3a", "#5f8a42", "#3f6b35")[k % 3], segments=6, r1=0.15)
    return f


def pasar_genteng(m):
    """Pasar Genteng Baru: pasar tiga lantai dengan deret kios, roster, dan nama besar di mukanya."""
    f, q = Facade(m), Frame(-14)
    body = (-47.7, 47.7, -22.6, 22.6)
    wall, green, band = "#e6e0cd", "#2f7d59", "#f2eee2"
    cloth = ("#b8372e", "#e0b23c", "#2f7d59", "#2c5f94")
    for i, w in enumerate(q.sides(body)):
        L = w.length
        n = round(L / 4.8)
        lively = i in (0, 3)
        holes = [(L * k / n + 0.35, L * (k + 1) / n - 0.35, 0, 3.3) for k in range(n)] if lively else []
        f.wall(w, 0, L, 0, 4.5, holes, wall, depth=1.0)
        f.wall(w, 0, L, 4.5, 13.2, [], wall)
        for k in range(n):
            a, b = L * k / n + 0.35, L * (k + 1) / n - 0.35
            if lively:
                f.sweep(w, a, b, -1.0, -0.95, 2.6, 3.3, "#d8d4c8", ends=False)
                if k % 5 == 3:
                    f.louvres(w, a, b, 0, 2.6, -1.0, "#8d9698", pitch=0.2, back="#50585a")
                else:
                    f.face([w.point(a, -0.98, 0), w.point(b, -0.98, 0), w.point(b, -0.98, 2.6), w.point(a, -0.98, 2.6)], "#382f28", out=w.out(1))
                    for j in range(5):
                        t = a + (b - a) * (j + 0.5) / 5
                        f.sweep(w, t - 0.36, t + 0.36, -0.7, -0.15, 0, 0.75 + 0.12 * (j % 2), ("#c8923e", "#a6472f", "#d8c25a", "#7c9a48", "#c9c2b0")[(j + k) % 5])
                f.awning(w, a - 0.2, b + 0.2, 3.75, 0.45 if i == 3 else 1.5, 0.3 if i == 3 else 0.65, cloth[(k * 3 + i) % 4])
            # Dua lantai atas: roster beton di antara tiang.
            for z0, z1 in ((5.4, 8.1), (9.5, 12.2)):
                f.louvres(w, a + 0.1, b - 0.1, z0, z1, -0.02, "#cfc8b4", pitch=0.42, back="#2c2f2e")
        for k in range(n + 1):
            s = min(max(L * k / n, 0.3), L - 0.3)
            f.sweep(w, s - 0.3, s + 0.3, 0, 0.3, 0, 13.2, band, bottom=False)
        for z0, z1 in ((4.3, 5.1), (8.5, 9.2)):
            f.sweep(w, 0, L, 0, 0.36, z0, z1, band, ends=False)
        f.sweep(w, 0, L, 0, 0.45, 12.7, 13.5, green, ends=False)
    # Pintu utama di tengah muka: bingkai tinggi dengan nama pasar.
    w = q.sides(body)[0]
    c = w.length / 2
    f.sweep(w, c - 8.2, c - 6.9, 0, 1.5, 0, 15.6, green)
    f.sweep(w, c + 6.9, c + 8.2, 0, 1.5, 0, 15.6, green)
    f.slab(w, [(c - 9.0, 12.6), (c + 9.0, 12.6), (c + 9.0, 15.9), (c, 18.4), (c - 9.0, 15.9)], -0.6, 1.7, band, back=True)
    f.text("PASAR", w, c, 15.2, 1.35, green, d=1.76, spacing=1.3)
    f.text("GENTENG BARU", w, c, 13.3, 1.45, "#a3312a", d=1.76, spacing=1.0)
    f.window(w, c - 6.9, c + 6.9, 5.2, 12.5, 0.5, "#d8d4c8", 8, 4, tint="#39545c")
    f.sweep(w, c - 6.9, c + 6.9, 0, 2.4, 4.2, 4.7, band)
    side = q.sides(body)[3]
    f.text("PASAR GENTENG", side, side.length / 2, 8.55, 0.5, green, d=0.4, spacing=1.2)
    f.polygon([q.ring(body)], 13.2, "#a9a59a")
    for r in ((-46.0, -1.0, -21, 21), (1.0, 46.0, -21, 21)):
        hip(f, q, r, 13.7, 5.2, 0.6, "#9a4a34")
    return f


# --- Tunjungan Plaza ---------------------------------------------------------

def tower(f, ring, z0, z1, floor, glass, band, thick, out=0.16, piers=0.0, pier=0.5, deep=0.3, crown=2.6, tone=None):
    """Menara: kaca menerus, pita lantai, tiang tegak, dan mahkota di atapnya."""
    w = loop(ring)
    for a, b in zip(w.s, w.s[1:]):
        if b - a > 0.05:
            f.face([w.point(a, 0, z0), w.point(b, 0, z0), w.point(b, 0, z1), w.point(a, 0, z1)], glass, "glass", w.out((a + b) / 2))
    n = round((z1 - z0) / floor)
    for k in range(n + 1):
        z = z0 + (z1 - z0) * k / n - thick / 2
        f.sweep(w, 0, w.length, 0, out, max(z0, z), min(z1, z + thick), band, ends=False, top=False)
    if piers:
        for k in range(round(w.length / piers)):
            s = (k + 0.5) * w.length / round(w.length / piers)
            if all(abs(s - c) > pier / 2 + 0.05 for c in w.s):
                f.sweep(w, s - pier / 2, s + pier / 2, 0, deep, z0, z1, tone or band, top=False, bottom=False)
    f.polygon([ring], z1, "#a5a7a6")
    f.sweep(w, 0, w.length, -0.35, out + 0.05, z1 - 0.1, z1 + crown, band, ends=False, back=True)
    core = inset(ring, 5.0)
    return w, core


def box(f, centre, half, z0, z1, color):
    r = [centre + Vector(p) for p in ((-half[0], -half[1]), (half[0], -half[1]), (half[0], half[1]), (-half[0], half[1]))]
    w = loop(r)
    f.sweep(w, 0, w.length, -0.1, 0, z0, z1, color, ends=False)
    f.polygon([r], z1, color)


def thin(ring, gap):
    """Buang titik yang berdekatan; lekuk sekecil itu tidak terbaca di menara."""
    out = []
    for p in ring:
        if not out or (p - out[-1]).length > gap:
            out.append(p)
    return out if (out[0] - out[-1]).length > gap else out[:-1]


def tunjungan_plaza(m):
    """Tunjungan Plaza: kaki mal putih melengkung dan menara-menara kaca di atasnya."""
    f = Facade(m)
    rings = load("tunjungan_plaza")
    outer = ccw(rings[0])
    top, white, cream = 27.0, "#e9e8e3", "#ddd3bf"
    f.polygon([outer, *[ccw(r) for r in rings[1:]]], top, "#a3a39d")
    around = loop(outer)
    f.sweep(around, 0, around.length, -0.4, 0.12, top - 0.1, top + 1.3, white, ends=False, back=True)
    for r in rings[1:]:
        w = Wall(ccw(r)[::-1] + [ccw(r)[-1]])
        for a, b in zip(w.s, w.s[1:]):
            if b - a > 0.05:
                f.face([w.point(s, 0, z) for s, z in ((a, 0), (b, 0), (b, top), (a, top))], "#c9c6bd", out=w.out((a + b) / 2))

    # Muka Embong Malang: putih, melengkung, dengan pita kaca panjang.
    north = arc(outer, (109, 95), (-54, 166))
    # Muka Basuki Rahmat: krem, dengan atrium kaca di tengahnya.
    east = arc(outer, (197, -137), (145, 0))
    # Sisi belakang dan samping: panel polos dengan kisi ventilasi.
    for w in (arc(outer, (145, 0), (109, 95)), arc(outer, (-54, 166), (197, -137))):
        L = w.length
        f.wall(w, 0, L, 0, top, [], "#d3d0c6")
        for z in (5.2, 10.6, 16.0, 21.4):
            f.sweep(w, 0, L, 0, 0.12, z, z + 0.35, white, ends=False)
        for k in range(int(L // 9)):
            s = 4.5 + k * 9
            if all(abs(s - c) > 3 for c in w.s):
                f.louvres(w, s - 2.6, s + 2.6, 11.6 if k % 3 else 6.4, 14.8 if k % 3 else 9.4, 0.02, "#9da2a1", pitch=0.75, back="#4e5556")
    for w, wall, tint in ((north, white, "#4c7f9e"), (east, cream, "#4a6d7d")):
        L = w.length
        f.sweep(w, 0, L, -0.05, 0, 0, 5.2, "#2f3d43", "glass", ends=False, top=False)
        for k in range(round(L / 6) + 1):
            s = min(max(L * k / round(L / 6), 0.35), L - 0.35)
            f.sweep(w, s - 0.35, s + 0.35, 0, 0.45, 0, 5.2, white, top=False)
        f.sweep(w, 0, L, 0, 1.9, 5.0, 5.7, white)
        for z0, z1 in ((5.7, 9.2), (12.2, 14.4), (17.4, 19.6), (22.6, top)):
            f.sweep(w, 0, L, 0, 0.35, z0, z1, wall)
        f.sweep(w, 0, L, -0.05, 0, 5.7, top, tint, "glass", ends=False, top=False)
        for k in range(round(L / 3)):
            s = (k + 0.5) * L / round(L / 3)
            f.sweep(w, s - 0.05, s + 0.05, 0, 0.12, 9.2, 22.6, "#d5d8d8", top=False, bottom=False)
    c = 31
    f.sweep(east, c - 15, c + 15, 0, 2.2, 5.7, top + 2.2, "#4f7f96", "glass", back=True)
    for k in range(11):
        s = c - 15 + 3 * k
        f.sweep(east, s - 0.12, s + 0.12, 2.2, 2.4, 5.7, top + 2.2, white, top=False)
    for z in (9.4, 13.1, 16.8):
        f.sweep(east, c - 15, c + 15, 2.2, 2.36, z, z + 0.25, white)
    f.sweep(east, c - 15.4, c + 15.4, 0, 2.7, 20.6, top + 2.6, white, back=True)
    f.text("TUNJUNGAN", east, c, 25.3, 2.7, "#c9302c", d=2.76, spacing=1.1, mat="lamp")
    f.text("PLAZA", east, c, 21.5, 2.7, "#c9302c", d=2.76, spacing=1.3, mat="lamp")
    f.text("TUNJUNGAN PLAZA", north, north.length * 0.3, 23.5, 2.3, "#c9302c", d=0.42, spacing=1.2, mat="lamp")

    blue, deep = "#557f98", "#456b83"
    for ring, h in load_towers("tunjungan_plaza"):
        ring = thin(ring, 1.2)
        middle = sum(ring, Vector((0, 0))) / len(ring)
        if h > 200:
            # TP5: bawah berpita mendatar, atas bergaris tegak dengan lekuk balkon.
            tower(f, ring, top, 84, 4.1, blue, "#cfdbe0", 0.7)
            w, _ = tower(f, ring, 84, h, 4.4, deep, "#7fa6ba", 0.28, 0.08, piers=3.2, pier=0.28, deep=0.35, crown=5.0, tone="#dbe4e7")
            for t in (0.3, 0.72):
                f.sweep(w, w.length * t - 1.7, w.length * t + 1.7, 0.02, 0.1, 84, h, "#26333b", top=False)
        elif h > 190:
            # One Icon: lempeng biru muda dengan lekuk tegak.
            w, _ = tower(f, ring, top, h, 3.9, "#4d8db3", "#c4d6de", 0.55, crown=4.5)
            for k in range(8):
                s = w.length * (k + 0.5) / 8
                f.sweep(w, s - 0.9, s + 0.9, 0, 0.45, top, h + 3, "#e6ecee" if k % 2 else "#2a4b60", bottom=False)
        elif h > 160:
            # Pakuwon Tower: sisi panjang kaca, kedua ujungnya kelabu berpetak.
            w, _ = tower(f, ring, top, h, 4.3, blue, "#5e93b0", 0.3, 0.06, piers=2.6, pier=0.12, deep=0.12, crown=6.0)
            for a, b in zip(w.s, w.s[1:]):
                o = w.out((a + b) / 2)
                if abs(o.y) > 0.45 and b - a > 1.5:
                    for k in range(34):
                        z = top + (h - top) * k / 34
                        f.sweep(w, a, b, 0, 0.3, z, z + 1.7, "#a3a8aa", ends=False, top=False)
        elif h > 100:
            tower(f, ring, top, h, 4.0, "#5c7f8f", "#e7e1d2", 1.7, 0.3, piers=6, pier=0.9, deep=0.35, crown=2.0)
        elif h > 84:
            # Four Points: jendela biru dalam bingkai putih.
            tower(f, ring, top, h, 3.6, "#3f7ba4", "#eeefec", 1.1, 0.28, piers=3.6, pier=0.9, deep=0.32, crown=2.4)
        elif h > 80:
            tower(f, ring, top, h, 4.1, blue, "#dfe7ea", 0.95, 0.3, crown=1.4)
        elif h > 50:
            tower(f, ring, 0, h, 4.0, "#55798a", "#d9d8d1", 1.5, 0.25, piers=5, pier=0.7, deep=0.3, crown=2.2)
        else:
            # Gedung parkir: pagar beton mendatar di depan rongga gelap.
            w = loop(ring)
            f.sweep(w, 0, w.length, -0.05, 0, top, h, "#3b4042", ends=False, top=False)
            for k in range(5):
                z = top + 3.35 * k
                f.sweep(w, 0, w.length, 0, 0.35, z, z + 1.35, white, ends=False)
            f.polygon([ring], h, "#a3a39d")
            f.sweep(w, 0, w.length, -0.3, 0.35, h - 1.2, h + 0.9, white, ends=False, back=True)
            continue
        if h > 60:
            box(f, middle, (5.5, 4.0), h, h + 5.5, "#c6c9c8")
    for x, y in ((20, 0), (60, -60), (0, -70), (110, -90), (-60, -75), (10, 90), (75, 40)):
        box(f, Vector((x, y)), (6, 4), top, top + 3.4, "#bdbfbc")
    return f


BUILDERS = [tunjungan_plaza, grahadi, balai_kota, balai_pemuda, bambu_runcing, pasar_genteng]
#: Sudut pandang (timur, utara, tinggi) dari titik berat gedung, titik tuju, dan lensa.
VIEWS = {
    "tunjungan_plaza": ((420, 330, 60), (0, 40, 70), 26),
    "grahadi": ((-15, -105, 12), (2, -5, 5), 26),
    "balai_kota": ((-30, -100, 14), (0, -8, 7), 28),
    "balai_pemuda": ((-18, -60, 7), (-4, -4, 8), 26),
    "bambu_runcing": ((14, -26, 2.5), (0, 0, 8.5), 26),
    "pasar_genteng": ((-70, -65, 10), (-8, -8, 7), 26),
}


def main():
    # Diimpor di sini karena icons_more memakai pembantu dari berkas ini.
    from icons_more import BUILDERS as MORE, VIEWS as MORE_VIEWS

    reset()
    materials = create_materials()
    only = sys.argv[sys.argv.index("--only") + 1] if "--only" in sys.argv else None
    objects = []
    for builder in BUILDERS + MORE:
        if only and builder.__name__ != only:
            continue
        ob = builder(materials).build(builder.__name__)
        objects.append(ob)
        print(f"  {ob.name}: {sum(len(p.vertices) - 2 for p in ob.data.polygons)} segitiga, {len(ob.data.materials)} bahan")
    if not only:
        export(MODELS / "khas.glb", objects)
        slim(MODELS / "khas.glb")
    folder = preview_dir()
    if folder and only:
        show_vertex_colors(materials)
        mesh_object("ground", [(-900, -900, 0), (900, -900, 0), (900, 900, 0), (-900, 900, 0)], [(0, 1, 2, 3)], [material("g", "#6b7a62", 0.9)])
        eye, target, lens = {**VIEWS, **MORE_VIEWS}[only]
        render_views(folder, only, target, {"a": eye}, size=(1100, 720), lens=lens, sun=(0.8, -0.5, 0.0))


if __name__ == "__main__":
    main()
