"""Tempat khas tahap kedua: BG Junction, JW Marriott, dan Masjid Jami Peneleh.

Dimuat oleh icons.py. Denah dari OSM; kaki dan menaranya dari satelit; susunan
dan warnanya ditaksir dari foto berlisensi terbuka yang hanya dilihat
(docs/CREDITS.md). Menara Masjid Peneleh ditempatkan di sayap timur menurut
perkiraan, karena letak tepatnya tidak tergambar di OSM.
"""
import math

from facade_kit import Facade, Wall, ccw
from footprint import centre, load, load_towers
from icons import PANE, STONE, TRIM, WHITE, Frame, arched, box, flat, hip, loop, thin, tower
from mathutils import Vector


def _middle(ring):
    return sum(ring, Vector((0, 0))) / len(ring)


def _hull(points):
    """Selubung cembung berlawanan jarum jam."""
    pts = sorted((p.x, p.y) for p in points)
    def half(seq):
        out = []
        for p in seq:
            while len(out) > 1 and (out[-1][0] - out[-2][0]) * (p[1] - out[-2][1]) - (out[-1][1] - out[-2][1]) * (p[0] - out[-2][0]) <= 0:
                out.pop()
            out.append(p)
        return out[:-1]
    return [Vector(p) for p in half(pts) + half(pts[::-1])]


def bg_junction(m):
    """BG Junction: silinder kaca di sudut jalan, kotak panel logam kelabu, dan muka jingga."""
    f = Facade(m)
    cx, cz = centre("bg_junction")
    at = lambda x, z: Vector((x - cx, cz - z))
    metal, joint, orange, white, glass = "#bfc5c9", "#a3abb0", "#cf7640", "#e9eaea", "#3f5a6b"
    outer = thin(ccw(load("bg_junction")[0]), 3.0)
    top = 29.0
    f.polygon([outer], top, "#a3a39d")
    w = loop(outer)
    L = w.length
    f.sweep(w, 0, L, -0.05, 0, 0, 5.0, "#2f3d43", "glass", ends=False, top=False)
    f.sweep(w, 0, L, 0, 1.6, 5.0, 5.7, white, ends=False)
    f.sweep(w, 0, L, -0.05, 0.2, 5.7, 19.0, orange, ends=False, bottom=False)
    f.sweep(w, 0, L, -0.05, 0, 19.0, 21.6, glass, "glass", ends=False, top=False)
    f.sweep(w, 0, L, -0.3, 0.3, 21.6, top + 1.0, metal, ends=False, back=True)
    n = round(L / 8)
    for k in range(n):
        s = L * (k + 0.5) / n
        if all(abs(s - c) > 0.6 for c in w.s):
            f.sweep(w, s - 0.35, s + 0.35, 0, 0.5, 0, 21.6, white, top=False)

    masses = sorted(load_towers("bg_junction"), key=lambda t: _middle(t[0]).x)
    corner = max(masses, key=lambda t: _middle(t[0]).x - _middle(t[0]).y)
    for ring, h in masses:
        c = _middle(ring)
        area = abs(sum(a.x * b.y - b.x * a.y for a, b in zip(ring, ring[1:] + ring[:1]))) / 2
        if ring is corner[0]:
            # Kotak utama: panel logam dengan deret lubang angin, persis di belakang silinder.
            body = _hull([p for p in ring if p.y < at(0, -82).y])
        elif area > 1200:
            body = _hull(ring)
        else:
            # Dua menara ramping bersirip putih di sisi utara.
            tower(f, thin(ring, 4.0), top, h, 3.6, "#6d8d8f", "#dfe3e0", 0.9, 0.2, piers=4.5, pier=0.9, deep=0.5, crown=5.0, tone="#f1f2ef")
            continue
        s = loop(body)
        f.sweep(s, 0, s.length, -0.3, 0, top, h + 0.9, metal, ends=False, back=True)
        f.polygon([body], h, "#a3a39d")
        for z in (34.0, 39.0, 44.0, 49.0):
            f.sweep(s, 0, s.length, 0, 0.08, z, z + 0.16, joint, ends=False)
        for a, b in zip(s.s, s.s[1:]):
            for k in range(int((b - a) // 4)):
                t = a + 2 + k * (b - a - 4) / max(1, (b - a) // 4 - 1)
                f.sweep(s, t - 1.2, t + 1.2, 0.02, 0.1, 40.4, 42.8, "#4a5358", top=False, bottom=False)
        box(f, c, (7, 5), h, h + 4.2, "#c6c9c8")

    # Silinder kaca di sudut, dengan cincin atap putih dan nama gedung.
    middle, segments = at(-356.5, -24.0), 24
    ring = lambda r: Wall([middle + Vector((math.cos(t), math.sin(t))) * r for t in (math.radians(-45 - 180) + math.tau * i / segments for i in range(segments + 1))])
    drum, high = ring(10.6), 53.5
    f.sweep(drum, 0, drum.length, -0.1, 0, 6.5, high, "#35495a", "glass", ends=False, top=False, bottom=False)
    for k in range(segments):
        s = drum.length * (k + 0.5) / segments
        f.sweep(drum, s - 0.13, s + 0.13, 0, 0.2, 6.5, high, white, top=False, bottom=False)
    for k in range(13):
        z = 6.5 + (high - 6.9) * k / 12
        f.sweep(drum, 0, drum.length, 0, 0.14, z, z + 0.32, white, ends=False)
    rim = ring(12.4)
    f.sweep(rim, 0, rim.length, -1.9, 0, 54.6, 57.6, white, ends=False, back=True)
    f.sweep(drum, 0, drum.length, -0.4, 0, high, high + 0.8, white, ends=False)
    f.polygon([drum.pts[:-1]], high + 0.8, "#a5a7a6")
    for k in range(8):
        p = middle + Vector((math.cos(math.tau * k / 8), math.sin(math.tau * k / 8))) * 10.8
        f.column(p.x, p.y, 0.25, high, 55.0, white, segments=6)
    f.text("BG JUNCTION", rim, rim.length / 2, 55.1, 2.5, "#dd7a22", d=0.1, spacing=1.1, mat="lamp")
    f.text("BG JUNCTION", drum, drum.length / 2, 5.6, 1.3, "#dd7a22", d=1.4, spacing=1.1, mat="lamp")
    return f


def jw_marriott(m):
    """JW Marriott: dua lempeng kaca kelabu biru di atas kaki putih berteras."""
    f = Facade(m)
    outer = thin(ccw(load("jw_marriott")[0]), 2.5)
    white, glass = "#e8e6df", "#6c8496"
    w = loop(outer)
    f.sweep(w, 0, w.length, -0.05, 0, 0, 11.0, "#35454d", "glass", ends=False, top=False)
    for z0, z1, out in ((3.6, 5.0, 0.9), (7.0, 8.4, 0.6), (10.4, 12.0, 0.3)):
        f.sweep(w, 0, w.length, -0.3, out, z0, z1, white, ends=False, back=z0 > 10)
    f.polygon([outer], 11.0, "#b9b6ab")
    n = round(w.length / 6)
    for k in range(n):
        s = w.length * (k + 0.5) / n
        if all(abs(s - c) > 0.5 for c in w.s):
            f.sweep(w, s - 0.35, s + 0.35, 0, 0.3, 0, 10.4, white, top=False)
    for ring, h in load_towers("jw_marriott"):
        ring = thin(ring, 2.0)
        s, _ = tower(f, ring, 11.0, h, 3.9, glass, "#91a3ae", 0.55, 0.1, piers=3.4, pier=0.22, deep=0.22, crown=1.4, tone="#a9b7bf")
        f.sweep(s, 0, s.length, 0.02, 0.3, h - 3.2, h + 1.5, "#2f3e49", ends=False)
        box(f, _middle(ring), (5, 4), h, h + 4.0, "#8d979d")
    return f


def masjid_peneleh(m):
    """Masjid Jami Peneleh: dinding putih berkaki merah tua, jendela lengkung berkisi, dan menara rangka putih."""
    f, q = Facade(m), Frame(-20)
    pts = [(p.dot(q.u), p.dot(q.v)) for p in load("masjid_peneleh")[0]]
    cut = sorted(u for u, _ in pts)[-3] + 0.4
    hall = [p for p in pts if p[0] < cut]
    r = (min(u for u, _ in hall), max(u for u, _ in hall), min(v for _, v in pts), max(v for _, v in hall))
    east = max(u for u, _ in pts)
    side = [v for u, v in pts if u > cut]
    wing = (r[1], east, min(side), max(side))
    maroon, leaf = "#7c2a24", "#d9c48e"
    for body, z in ((r, 5.2), (wing, 4.2)):
        for i, w in enumerate(q.sides(body)):
            f.wall(w, 0, w.length, 0, z, [], WHITE)
            f.sweep(w, 0, w.length, 0, 0.07, 0, 1.1, maroon)
            n = max(1, int(w.length // 3.6))
            for k in range(n):
                c = w.length * (k + 0.5) / n
                door = i == 1 or k == n // 2
                arched(f, w, c, 0.62, 0.2 if door else 1.25, 3.7, leaf, PANE)
                for a, b in ((c - 1.2, c - 0.68), (c + 0.68, c + 1.2)):
                    f.louvres(w, a, b, 0.2 if door else 1.25, 3.2, 0.09, leaf, pitch=0.42, back="#5b4a2c")
        around = loop(q.ring(body))
        f.moulding(around, 0, around.length, [(z - 0.3, z, 0.12)], TRIM, ends=False)
    hip(f, q, wing, 4.3, 1.5, 0.7)
    # Atap tajug dua tingkat.
    hip(f, q, r, 5.3, 2.6, 1.3)
    inner = (r[0] + 3.2, r[1] - 3.2, r[2] + 3.2, r[3] - 3.2)
    for w in q.sides(inner):
        f.wall(w, 0, w.length, 6.6, 8.6, [], WHITE)
        for k in range(3):
            c = w.length * (k + 0.5) / 3
            f.louvres(w, c - 0.8, c + 0.8, 7.5, 8.35, 0.03, leaf, pitch=0.3, back="#5b4a2c")
    hip(f, q, inner, 8.7, 3.6, 0.9)
    # Menara: empat tiang putih, dua balkon, dan bola kisi di puncak.
    p = q.at((wing[0] + wing[1]) / 2, wing[2] + 1.8)
    for dx in (-0.9, 0.9):
        for dy in (-0.9, 0.9):
            f.column(p.x + dx, p.y + dy, 0.2, 0, 17.0, WHITE, segments=6)
    square = lambda k: [p + Vector(d) * k for d in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for z, k in ((4.8, 1.2), (8.8, 1.2), (12.8, 1.2), (16.4, 2.3)):
        s = loop(square(k))
        f.sweep(s, 0, s.length, -0.35, 0, z, z + 0.4, TRIM, ends=False, back=True)
    flat(f, square(2.3), 16.8, parapet=0.9, wall=WHITE)
    curve = [(1.0, 17.2), (1.75, 18.0), (2.0, 19.1), (1.75, 20.2), (1.0, 21.0), (0.05, 21.3)]
    for (r0, z0), (r1, z1) in zip(curve, curve[1:]):
        f.column(p.x, p.y, r0, z0, z1, STONE if z0 < 18 else "#b9c2c4", segments=12, r1=r1)
    f.column(p.x, p.y, 0.05, 21.2, 22.6, "#c9a04a", segments=6)
    return f


BUILDERS = [bg_junction, jw_marriott, masjid_peneleh]
VIEWS = {
    "bg_junction": ((190, -150, 25), (60, -60, 30), 28),
    "jw_marriott": ((190, 160, 40), (0, 0, 45), 28),
    "masjid_peneleh": ((26, -26, 9), (0, 0, 7), 28),
}
