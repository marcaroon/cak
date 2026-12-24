"""Halaman di antara trotoar dan bangunan: pelataran, pagar, dan isinya.

Letaknya diturunkan dari denah OSM dengan aturan dan acakan tetap; bukan survei.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np
import shapely
from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon
from shapely.geometry.base import BaseGeometry
from shapely.ops import substring, unary_union
from shapely.prepared import prep

from .buildings import CIVIC, HOUSE, LANDMARK, MALL, OFFICE, Building, stable_hash
from .props import BANANA, BANNER, CRATES, FLAG, GATEWAY, LAUNDRY, PALM, POTS, SHADE, TENT, WEEDS
from .roads import Road
from .sizes import size
from .surfaces import Surfaces, clean, tile_index

# Jenis pagar; dipakai juga oleh FENCE di src/game/world/layers.ts.
BARS, WALL, HEDGE, ZINC = range(4)
REACH = 15.0
# Bangunan besar yang halamannya selalu terurus.
GRAND = (OFFICE, MALL, CIVIC, LANDMARK)
STREET_GAP = 0.3
GATE = 3.2


@dataclass
class Yards:
    fences: list = field(default_factory=list)  # [jenis, warna 0..1, x0, z0, x1, z1]
    furniture: list = field(default_factory=list)
    trees: list = field(default_factory=list)
    parked: list = field(default_factory=list)


def _fronts(b: Building):
    """Sisi yang menghadap jalan: titik ujung, normal luar, dan panjangnya."""
    pts = list(b.ring.exterior.coords)
    for i in b.front:
        (ax, az), (bx, bz) = pts[i], pts[i + 1]
        length = math.hypot(bx - ax, bz - az)
        if length >= 2.6:
            yield (ax, az), (bx, bz), (-(bz - az) / length, (bx - ax) / length), length


def _reach(tree: STRtree, x: float, z: float, nx: float, nz: float, reach: float = REACH) -> float | None:
    """Jarak dari muka bangunan ke tepi jalan atau trotoar di depannya."""
    ray = LineString([(x + nx * 0.2, z + nz * 0.2), (x + nx * reach, z + nz * reach)])
    best = None
    for i in tree.query(ray, predicate="intersects"):
        d = Point(x, z).distance(ray.intersection(tree.geometries[i]))
        best = d if best is None else min(best, d)
    return best


def pave_forecourts(surf: Surfaces, built: list[Building]) -> BaseGeometry:
    """Pindahkan tanah di depan toko, kantor, dan gedung publik menjadi pelataran semen."""
    street = tile_index(unary_union([surf.sidewalk, surf.asphalt, surf.paving]), 128.0)
    aprons = []
    for b in built:
        if b.style == HOUSE and stable_hash(b.id + "semen") > 0.45:
            continue
        for a, c, (nx, nz), _ in _fronts(b):
            far = 30.0 if b.style in GRAND else REACH
            da, dc = _reach(street, *a, nx, nz, far), _reach(street, *c, nx, nz, far)
            if da is None and dc is None:
                continue
            da, dc = da or dc, dc or da
            aprons.append(Polygon([a, c, (c[0] + nx * (dc + 1), c[1] + nz * (dc + 1)), (a[0] + nx * (da + 1), a[1] + nz * (da + 1))]).buffer(0.15, join_style="mitre"))
    solid = unary_union([b.ring for b in built if not b.min_height])
    yard = clean(unary_union(aprons).intersection(surf.ground).difference(solid.buffer(-0.4)), tol=0.05, min_area=1.5)
    surf.ground = clean(surf.ground.difference(yard), tol=0.02, min_area=0.2)
    return yard


def guiding_path(roads: list[Road], surf: Surfaces, taken: list, shapes: list) -> BaseGeometry:
    """Jalur ubin pemandu kuning di trotoar jalan utama yang cukup lebar."""
    strips = []
    for r in roads:
        if not r.main or r.link or r.bridge or r.cls not in ("primary", "secondary", "tertiary"):
            continue
        for side in (-1, 1):
            # Sedekat `guidingClear` dari aspal, dan lebih ke tengah di trotoar yang lebar.
            off = r.width / 2 + max(size("guidingClear"), min(size("guidingClear") + 0.5, r.sidewalk * 0.6))
            path = r.line().offset_curve(side * off, join_style="mitre")
            if isinstance(path, LineString) and path.length > 12:
                strips.append(path.buffer(size("guidingWidth") / 2, cap_style="flat"))
    obstacles = unary_union([Point(x, z).buffer(0.55) for x, z in taken])
    solid = unary_union([p.buffer(0.35) for p in shapes])
    free = surf.sidewalk.buffer(-0.45).difference(surf.junctions).difference(obstacles).difference(solid)
    return clean(unary_union(strips).intersection(free), tol=0.02, min_area=0.6)


def build_yards(roads: list[Road], surf: Surfaces, built: list[Building], boundary: Polygon, taken: list) -> Yards:
    out = Yards()
    inside = prep(boundary.buffer(-5))
    street = tile_index(unary_union([surf.sidewalk, surf.asphalt, surf.paving]), 128.0)
    shapes = STRtree([b.ring for b in built if not b.min_height])
    water = prep(surf.water.buffer(1.2))
    spots: list[tuple[float, float]] = [tuple(p) for p in taken]
    spot_index = STRtree([Point(p) for p in spots])
    placed: list[tuple[float, float]] = []

    def on_street(g: BaseGeometry) -> bool:
        return any(street.geometries[i].intersects(g) for i in street.query(g))

    def near_wall(g: BaseGeometry, gap: float) -> bool:
        return any(shapes.geometries[i].distance(g) < gap for i in shapes.query(g.buffer(gap)))

    def open_ground(x: float, z: float, size: float) -> bool:
        spot = Point(x, z).buffer(size)
        if not inside.contains(spot) or water.intersects(spot) or on_street(spot) or near_wall(spot, 0.05):
            return False
        return spot_index.geometries[spot_index.nearest(spot)].distance(spot) > 0.3 and all(math.hypot(x - a, z - c) > size + 1.1 for a, c in placed)

    def put(x: float, z: float, ang: float, kind: int, size: float) -> bool:
        if not open_ground(x, z, size):
            return False
        out.furniture.append([round(x, 2), round(z, 2), round(ang, 3), kind])
        placed.append((x, z))
        return True

    for b in built:
        if b.style in (LANDMARK, MALL):
            continue
        for k, (a, c, (nx, nz), length) in enumerate(_fronts(b)):
            mx, mz = (a[0] + c[0]) / 2, (a[1] + c[1]) / 2
            depth = _reach(street, mx, mz, nx, nz)
            if depth is None or depth < 1.0 or not inside.contains(Point(mx, mz)):
                continue
            h = stable_hash(f"{b.id}/{k}")
            tx, tz = (c[0] - a[0]) / length, (c[1] - a[1]) / length
            ang = math.atan2(nz, nx)
            at = lambda t, d: (a[0] + tx * t + nx * d, a[1] + tz * t + nz * d)  # noqa: E731
            if b.style in (HOUSE, CIVIC) or b.style == OFFICE and h < 0.4:
                if 1.7 < depth < 13 and h < 0.86:
                    _fence(out, b, a, c, (nx, nz), (tx, tz), length, depth, h, street, on_street, near_wall)
                if b.style == HOUSE:
                    if depth > 3 and h > 0.35:
                        x, z = at(length * (0.25 if h > 0.6 else 0.75), min(depth - 1.4, 2.2 + depth * 0.3))
                        if open_ground(x, z, 0.7):
                            kind = PALM if h > 0.86 else SHADE
                            out.trees.append([round(x, 2), round(z, 2), round(0.42 + h * 0.3, 2), kind])
                            placed.append((x, z))
                    put(*at(length * 0.88, 0.55), ang, POTS, 0.4)
                    if depth > 2.6 and h < 0.3:
                        put(*at(length * 0.35, 1.5), ang, LAUNDRY, 0.6)
                elif depth > 3:
                    put(*at(length * 0.12, min(depth - 0.8, 3.2)), ang, FLAG, 0.25)
                    for t in (0.3, 0.7):
                        put(*at(length * t, 0.6), ang, POTS, 0.4)
                continue
            # Ruko: barang di muka toko, motor berjajar, dan tenda kaki lima di pelataran yang lebar.
            if depth > 1.3:
                put(*at(length * (0.1 if h < 0.5 else 0.9), 0.45), ang, CRATES if h < 0.62 else POTS, 0.4)
            if depth > 6.5 and length > 5 and h < 0.34:
                put(*at(length / 2, depth - 1.9), ang, TENT, 1.75)
            elif depth > 3.2 and h < 0.72:
                n = min(6, int((length - 1.6) / 0.85), 2 + int(h * 9))
                for i in range(n):
                    x, z = at(1.0 + i * 0.85, min(depth - 1.15, 2.3))
                    if open_ground(x, z, 0.38):
                        out.parked.append(["motor", round(x, 2), round(z, 2), round(ang + 0.3 + (h - 0.5) * 0.2, 3)])
                        placed.append((x + nx * 5, z + nz * 5))
            if depth > 2 and h > 0.8:
                put(*at(length * 0.5, depth - 0.5), ang, BANNER, 0.3)
    kept = STRtree([b.ring for b in built if b.style in GRAND and not b.min_height])
    _vacant_lots(out, roads, surf, inside, near_wall, on_street, put, kept)
    _gateways(out, roads, surf, inside, near_wall, spot_index)
    return out


def _vacant_lots(out: Yards, roads, surf: Surfaces, inside, near_wall, on_street, put, kept: STRtree) -> None:
    """Tanah kosong di tepi jalan: sebagian ditutup pagar seng, sisanya ditumbuhi pisang dan ilalang."""
    ground = tile_index(surf.ground.buffer(-0.02), 128.0)
    street = tile_index(unary_union([surf.sidewalk, surf.asphalt, surf.paving]), 128.0)
    step, reach = 2.0, np.arange(0.0, 9.0, 0.25)

    def covered(tree: STRtree, pts: np.ndarray) -> np.ndarray:
        hit = np.zeros(len(pts), bool)
        hit[tree.query(shapely.points(pts), predicate="intersects")[0]] = True
        return hit

    for r in roads:
        if r.link or r.bridge or not (r.main or r.width >= 5):
            continue
        line = r.line()
        if line.length < 12:
            continue
        s = np.arange(2.0, line.length - 2.0, step)
        p = shapely.get_coordinates(shapely.line_interpolate_point(line, s))
        q = shapely.get_coordinates(shapely.line_interpolate_point(line, s + 0.5))
        tangent = (q - p) / np.maximum(np.linalg.norm(q - p, axis=1, keepdims=True), 1e-6)
        for side in (-1, 1):
            n = np.stack([-tangent[:, 1], tangent[:, 0]], axis=1) * side
            rays = p[:, None, :] + n[:, None, :] * (r.width / 2 + reach)[None, :, None]
            busy = covered(street, rays.reshape(-1, 2)).reshape(len(s), -1)
            # Titik pertama di luar jalan dan trotoar.
            edge = np.where(busy.all(axis=1), -1, np.argmin(busy, axis=1))
            base = p + n * (r.width / 2 + reach[np.maximum(edge, 0)] + 0.3)[:, None]
            deep = np.stack([covered(ground, base + n * d) for d in (0.2, 2.0, 4.0, 6.0)], axis=1).all(axis=1) & (edge >= 0)
            views = shapely.linestrings(np.stack([base, base + n * 26.0], axis=1))
            deep[kept.query(views, predicate="intersects")[0]] = False
            run: list[int] = []
            for i in range(len(s) + 1):
                if i < len(s) and deep[i] and (not run or np.linalg.norm(base[i] - base[run[-1]]) < step * 1.7):
                    run.append(i)
                    continue
                _fill_lot(out, r, side, base[run], n[run], inside, near_wall, on_street, put)
                run = [i] if i < len(s) and deep[i] else []


def _fill_lot(out: Yards, r: Road, side: int, base, n, inside, near_wall, on_street, put) -> None:
    if len(base) < 4:
        return
    h = stable_hash(f"{r.way}/{side}/{base[0][0]:.0f}/{base[0][1]:.0f}")
    if h < 0.5:
        line = LineString(base).simplify(0.25)
        for a, c in zip(line.coords, line.coords[1:]):
            piece = LineString([a, c])
            if piece.length > 1.5 and inside.contains(piece) and not near_wall(piece, 0.3) and not on_street(piece.buffer(0.06)):
                out.fences.append([ZINC, round(h * 2, 3), *(round(v, 2) for v in (*a, *c))])
    for i, (x, z) in enumerate(base):
        k = stable_hash(f"{h}/{i}")
        d = 1.0 + 4.2 * stable_hash(f"{h}/{i}/d")
        if k < 0.36:
            put(x + n[i][0] * d, z + n[i][1] * d, k * 12.56, BANANA if k < 0.07 else WEEDS, 0.75)


def _fence(out: Yards, b, a, c, n, t, length, depth, h, street, on_street, near_wall) -> None:
    """Pagar di tepi trotoar selebar persil, dengan celah untuk gerbang."""
    ends = []
    for x, z in (a, c):
        d = _reach(street, x, z, *n)
        if d is None or d < 1.4 or d > 13.5:
            return
        ends.append((x + n[0] * (d - STREET_GAP), z + n[1] * (d - STREET_GAP)))
    line = LineString(ends)
    if line.length < 3 or line.length > 60 or on_street(line.buffer(0.08)) or near_wall(line, 0.35):
        return
    kind = BARS if h < 0.5 else WALL if h < 0.74 else HEDGE
    tone = round(stable_hash(b.id + "pagar"), 3)
    gate = min(GATE, line.length * 0.55)
    start = (line.length - gate) * (0.12 if h * 7 % 1 < 0.5 else 0.88)
    for s0, s1 in ((0.0, start), (start + gate, line.length)):
        if s1 - s0 > 0.6:
            p, q = substring(line, s0, s1).coords[0], substring(line, s0, s1).coords[-1]
            out.fences.append([kind, tone, *(round(v, 2) for v in (*p, *q))])
    # Sisi persil sampai ke sudut bangunan.
    for corner, end in ((a, ends[0]), (c, ends[1])):
        side = LineString([(corner[0] + n[0] * 0.4, corner[1] + n[1] * 0.4), end])
        if side.length > 1.2 and not near_wall(side, 0.12) and not on_street(side):
            out.fences.append([WALL if kind == BARS else kind, tone, *(round(v, 2) for v in (*side.coords[0], *side.coords[1]))])


def _gateways(out: Yards, roads, surf: Surfaces, inside, near_wall, spot_index) -> None:
    """Gapura di mulut gang yang bertemu jalan utama."""
    main = {n for r in roads if r.main for n in r.nodes}
    junctions: list[tuple[float, float]] = []
    for r in sorted((r for r in roads if r.paved_alley), key=lambda r: r.way):
        line = r.line()
        if line.length < 22 or not 1.8 <= r.width <= 6:
            continue
        for s, node in ((0, r.nodes[0]), (line.length, r.nodes[-1])):
            if node not in main:
                continue
            step = 1 if s == 0 else -1
            # Tepat di belakang trotoar jalan besar.
            for d in range(4, 15):
                p, q = line.interpolate(s + step * d), line.interpolate(s + step * (d + 1))
                heading = math.atan2(q.y - p.y, q.x - p.x)
                half = r.width / 2 + 0.35
                feet = [Point(p.x - math.sin(heading) * half * k, p.y + math.cos(heading) * half * k) for k in (-1, 1)]
                if any(surf.asphalt.distance(f) < 1.2 or surf.sidewalk.intersects(f.buffer(0.2)) for f in feet):
                    continue
                if inside.contains(p) and not any(near_wall(f, 0.22) for f in feet) and all(spot_index.geometries[spot_index.nearest(f)].distance(f) > 0.8 for f in feet) and all(math.hypot(p.x - x, p.y - z) > 45 for x, z in junctions):
                    junctions.append((p.x, p.y))
                    # Sudutnya mengarah ke jalan besar; lebarnya ditulis terpisah.
                    out.furniture.append([round(p.x, 2), round(p.y, 2), round(heading + (math.pi if step > 0 else 0), 3), GATEWAY, round(half, 2)])
                break
