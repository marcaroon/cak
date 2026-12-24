"""Marka jalan. Tata letak marka adalah estimasi dari jumlah lajur, bukan survei."""
from __future__ import annotations

import math

from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon
from shapely.geometry.base import BaseGeometry
from shapely.ops import substring, unary_union

from .osm import OsmData
from .roads import Road
from .sizes import size

DASH, GAP = size("dashLength"), size("dashGap")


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


def bay_lines(lot: Polygon) -> list:
    """Garis petak di satu deretan parkir: petak mobil bila cukup dalam, selain itu petak motor."""
    ring = list(lot.minimum_rotated_rectangle.exterior.coords)
    if len(ring) < 5:
        return []
    (ax, az), (bx, bz), (cx, cz) = ring[0], ring[1], ring[2]
    along, across = math.hypot(bx - ax, bz - az), math.hypot(cx - bx, cz - bz)
    if along < across:
        (ax, az), (bx, bz), (cx, cz) = ring[1], ring[2], ring[3]
        along, across = across, along
    # Sudut yang membulat di pertemuan lorong bukan deretan petak.
    if lot.area < along * across * 0.6:
        return []
    car = across >= size("carBayLength") - 0.3
    if not car and across < size("motorBayLength") * 0.8:
        return []
    step = size("carBayWidth") if car else size("motorBayWidth")
    count = int((along - 0.4) / step)
    if count < 3:
        return []
    ux, uz, vx, vz = (bx - ax) / along, (bz - az) / along, (cx - bx) / across, (cz - bz) / across
    start = (along - count * step) / 2
    lines = []
    for i in range(count + 1):
        x, z = ax + ux * (start + i * step), az + uz * (start + i * step)
        lines.append(LineString([(x, z), (x + vx * across, z + vz * across)]).buffer(0.05, cap_style="flat").intersection(lot))
    return lines


def service_patches(roads: list[Road], surf_asphalt: BaseGeometry, junctions: BaseGeometry, area) -> BaseGeometry:
    """Bekas galian kabel dan pipa yang ditambal: lajur sempit memanjang di dekat kerb, kadang melintang."""
    from .buildings import stable_hash

    shapes = []
    for r in roads:
        if r.paved_alley or r.cls in ("service", "living_street") or r.bridge or not r.line().intersects(area):
            continue
        line = r.line()
        for i in range(int(line.length / 55) + 1):
            h = [stable_hash(f"galian{r.way}/{i}/{k}") for k in range(5)]
            if h[0] > 0.55:
                continue
            s = min(line.length, i * 55 + h[1] * 40)
            if h[0] < 0.1:
                # Melintang dari kerb ke kerb.
                e = min(line.length, s + 0.7 + h[2] * 0.5)
                if e - s > 0.6:
                    shapes.append(substring(line, s, e).buffer(r.width / 2, cap_style="flat"))
                continue
            e = min(line.length, s + 7 + h[2] * 30)
            if e - s < 5:
                continue
            side = -1 if h[3] < 0.5 else 1
            path = substring(line, s, e).offset_curve(side * (r.width / 2 - 0.9 - h[4] * 0.7), join_style="mitre")
            if isinstance(path, LineString) and not path.is_empty:
                shapes.append(path.buffer(0.3 + h[1] * 0.25, cap_style="flat"))
    return unary_union(shapes).intersection(surf_asphalt.buffer(-0.36)).difference(junctions).intersection(area)


def build_markings(osm: OsmData, roads: list[Road], asphalt: BaseGeometry, junctions: BaseGeometry, area, stops=(), lots=()) -> BaseGeometry:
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
                    shapes.append(_strip(part, size("centreLine")))
                else:
                    shapes += [_strip(d, size("laneLine")) for d in _dashes(part)]
        if r.cls in ("primary", "trunk", "secondary") and not r.link:
            for sign in (-1, 1):
                edge = line.offset_curve(sign * (r.width / 2 - 0.35), join_style="mitre")
                shapes += [_strip(p, size("edgeLine")) for p in _parts(edge.difference(keep_out).intersection(kerb_zone)) if p.length > 4]
    for c in crossings:
        shapes += c["bars"]
    for lot in lots:
        shapes += bay_lines(lot)
    for x, z, h, half, oneway in stops:
        # Melintang di seluruh jalan satu arah, atau hanya paruh kiri di jalan dua arah.
        lx, lz = math.sin(h), -math.cos(h)
        right = -(half - 0.3) if oneway else 0.1
        shapes.append(LineString([(x + lx * (half - 0.3), z + lz * (half - 0.3)), (x + lx * right, z + lz * right)]).buffer(size("stopLine") / 2, cap_style="flat"))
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

            half_len = size("laneArrow") / 2
            neck = half_len - 1.7
            out.append(Polygon([at(-half_len, -0.09), at(neck, -0.09), at(neck, -0.38), at(half_len, 0), at(neck, 0.38), at(neck, 0.09), at(-half_len, 0.09)]))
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
            reach, bar = size("zebraLength") / 2, size("zebraBar")
            bars, k = [], -r.width / 2 + 0.45
            while k < r.width / 2 - 0.3:
                px, pz = cx - tz * k, cz + tx * k
                bars.append(LineString([(px - tx * reach, pz - tz * reach), (px + tx * reach, pz + tz * reach)]).buffer(bar / 2, cap_style="flat"))
                k += bar + size("zebraGap")
            zone = LineString([(cx - tx * 3.6, cz - tz * 3.6), (cx + tx * 3.6, cz + tz * 3.6)]).buffer(r.width / 2 + 1, cap_style="flat")
            result.append({"bars": bars, "zone": zone})
    return result
