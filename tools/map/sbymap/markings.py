"""Marka jalan. Tata letak marka adalah estimasi dari jumlah lajur, bukan survei."""
from __future__ import annotations

import math

from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon
from shapely.geometry.base import BaseGeometry
from shapely.ops import substring, unary_union

from .osm import OsmData
from .roads import Road

DASH, GAP = 3.0, 5.0


def _dashes(line: LineString) -> list[LineString]:
    out, s = [], GAP / 2
    while s + DASH <= line.length:
        out.append(substring(line, s, s + DASH))
        s += DASH + GAP
    return out


def _strip(line: BaseGeometry, width: float):
    return line.buffer(width / 2, cap_style="flat", join_style="mitre")


def _parts(g: BaseGeometry) -> list[LineString]:
    if g.is_empty:
        return []
    if isinstance(g, LineString):
        return [g]
    return [p for p in getattr(g, "geoms", []) if isinstance(p, LineString)]


def build_markings(osm: OsmData, roads: list[Road], asphalt: BaseGeometry, junctions: BaseGeometry, area, stops=()) -> BaseGeometry:
    shapes = []
    crossings = _crossings(osm, roads, area)
    keep_out = unary_union([junctions.buffer(1.0), _overlaps(roads), *[c["zone"] for c in crossings]])
    # Marka tepi hanya masuk akal di dekat kerb, bukan di antara dua jalur yang menyatu.
    kerb_zone = asphalt.boundary.buffer(0.8)
    for r in roads:
        if not (r.main or r.lanes >= 2) or r.paved_alley or r.cls == "service":
            continue
        line = r.line()
        if not line.intersects(area) or line.length < 6:
            continue
        lane_w = r.width / r.lanes
        for i in range(1, r.lanes):
            offset = -r.width / 2 + i * lane_w
            path = line if abs(offset) < 0.05 else line.offset_curve(offset, join_style="mitre")
            centre = not r.oneway and r.lanes % 2 == 0 and i == r.lanes // 2
            for part in _parts(path.difference(keep_out)):
                if part.length < 4:
                    continue
                if centre and r.lanes >= 4:
                    shapes.append(_strip(part, 0.15))
                else:
                    shapes += [_strip(d, 0.13) for d in _dashes(part)]
        if r.cls in ("primary", "trunk", "secondary") and not r.link:
            for sign in (-1, 1):
                edge = line.offset_curve(sign * (r.width / 2 - 0.35), join_style="mitre")
                shapes += [_strip(p, 0.12) for p in _parts(edge.difference(keep_out).intersection(kerb_zone)) if p.length > 4]
    for c in crossings:
        shapes += c["bars"]
    for x, z, h, half, oneway in stops:
        # Melintang di seluruh jalan satu arah, atau hanya paruh kiri di jalan dua arah.
        lx, lz = math.sin(h), -math.cos(h)
        right = -(half - 0.3) if oneway else 0.1
        shapes.append(LineString([(x + lx * (half - 0.3), z + lz * (half - 0.3)), (x + lx * right, z + lz * right)]).buffer(0.17, cap_style="flat"))
    shapes += _lane_arrows(roads, stops)
    return unary_union(shapes).intersection(asphalt.buffer(-0.1)).intersection(area)


def _lane_arrows(roads: list[Road], stops) -> list:
    """Panah lurus di tiap lajur menjelang garis henti."""
    out = []
    for x, z, h, half, oneway in stops:
        tx, tz = math.cos(h), math.sin(h)
        lx, lz = math.sin(h), -math.cos(h)
        lanes = max(1, round((half * 2 if oneway else half) / 3.2))
        width = (half * 2 if oneway else half) / lanes
        for i in range(lanes):
            off = half - width * (i + 0.5)
            bx, bz = x - tx * 9 + lx * off, z - tz * 9 + lz * off

            def at(f, s):
                return bx + tx * f + lx * s, bz + tz * f + lz * s

            out.append(Polygon([at(-1.6, -0.09), at(0.7, -0.09), at(0.7, -0.34), at(1.8, 0), at(0.7, 0.34), at(0.7, 0.09), at(-1.6, 0.09)]))
    return out


def _overlaps(roads: list[Road]) -> BaseGeometry:
    """Area tempat dua ruas utama saling menimpa; marka lajurnya akan bertabrakan."""
    strips = [r.line().buffer(r.width / 2 - 0.3, cap_style="flat") for r in roads if r.main]
    tree = STRtree(strips)
    found = []
    for i, s in enumerate(strips):
        for j in tree.query(s, predicate="intersects"):
            if j > i:
                shared = s.intersection(strips[j])
                if shared.area > 6:
                    found.append(shared)
    return unary_union(found)


def _crossings(osm: OsmData, roads: list[Road], area) -> list[dict]:
    wanted = {n for n, t in osm.node_tags.items() if t.get("highway") == "crossing"}
    result: list[dict] = []
    placed: list[tuple[float, float]] = []
    # Jalan terlebar dahulu supaya zebra cross di simpang rapat tidak bertumpuk.
    for r in sorted(roads, key=lambda r: (-r.width, r.way)):
        if not r.main:
            continue
        for i, n in enumerate(r.nodes):
            if n not in wanted or not area.contains(Point(r.pts[i])):
                continue
            a, b = r.pts[max(0, i - 1)], r.pts[min(len(r.pts) - 1, i + 1)]
            d = math.hypot(b[0] - a[0], b[1] - a[1])
            if d < 1e-3:
                continue
            tx, tz = (b[0] - a[0]) / d, (b[1] - a[1]) / d
            cx, cz = r.pts[i]
            if any(math.hypot(cx - a, cz - b) < 9 for a, b in placed):
                continue
            placed.append((cx, cz))
            bars, k = [], -r.width / 2 + 0.55
            while k < r.width / 2 - 0.3:
                px, pz = cx - tz * k, cz + tx * k
                bars.append(LineString([(px - tx * 1.6, pz - tz * 1.6), (px + tx * 1.6, pz + tz * 1.6)]).buffer(0.24, cap_style="flat"))
                k += 0.98
            zone = LineString([(cx - tx * 3.6, cz - tz * 3.6), (cx + tx * 3.6, cz + tz * 3.6)]).buffer(r.width / 2 + 1, cap_style="flat")
            result.append({"bars": bars, "zone": zone})
    return result
