"""Gedung dari footprint OSM dengan tinggi sumber atau estimasi yang ditandai."""
from __future__ import annotations

import hashlib
import math
from dataclasses import dataclass

from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon
from shapely.geometry.base import BaseGeometry
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

from .osm import OsmData
from .roads import Road, parse_float
from .surfaces import polygons, tile_index

HOUSE, SHOP, OFFICE, MALL, CIVIC, LANDMARK = range(6)
OFFICE_KINDS = {"office", "hotel", "commercial", "bank", "hospital", "apartments", "government_office"}
CIVIC_KINDS = {"school", "mosque", "church", "civic", "public", "governor_office", "temple", "university", "village_office"}


def stable_hash(key: str) -> float:
    return int.from_bytes(hashlib.sha1(key.encode()).digest()[:4], "big") / 2**32


@dataclass
class Building:
    id: str
    ring: Polygon
    height: float
    min_height: float
    height_source: str  # height | levels | estimate | landmark
    levels: int
    style: int
    seed: float
    name: str
    front: list[int]  # indeks sisi yang menghadap jalan utama
    roof: list[float] | None  # cx, cz, setengah panjang, setengah lebar, sudut
    landmark: str = ""
    solid: bool = False  # model fasad yang menutup pandangan sampai setinggi `height`
    alley: list[int] | None = None  # watak kampung, sisi muka di gang, letak pintu (persen), lalu sisi gang lain; diisi alleys.py


@dataclass
class BuildingReport:
    total: int = 0
    by_source: dict | None = None
    clipped_by_road: int = 0
    dropped_on_road: int = 0
    dropped_small: int = 0


def raw_footprints(osm: OsmData) -> list[tuple[str, Polygon, dict]]:
    found = []
    for wid, w in osm.ways.items():
        if w["tags"].get("building") not in (None, "no") and len(w["nodes"]) > 3 and w["nodes"][0] == w["nodes"][-1]:
            found.append((f"w{wid}", Polygon(osm.coords(wid)), w["tags"]))
    for rid, rel in osm.relations.items():
        if rel["tags"].get("building") in (None, "no"):
            continue
        rings = {"outer": [], "inner": []}
        for m in rel["members"]:
            if m["type"] == "way" and m["role"] in rings and m["ref"] in osm.ways:
                pts = osm.coords(m["ref"])
                if len(pts) > 3:
                    rings[m["role"]].append(Polygon(pts).buffer(0))
        if rings["outer"]:
            shape = unary_union(rings["outer"])
            if rings["inner"]:
                shape = shape.difference(unary_union(rings["inner"]))
            for i, p in enumerate(polygons(shape)):
                found.append((f"r{rid}" + (f"_{i}" if i else ""), p, rel["tags"]))
    return found


def build_buildings(osm: OsmData, roads: list[Road], main_road: BaseGeometry, area: Polygon, cfg: dict):
    report = BuildingReport(by_source={})
    street_lines = [r.line() for r in roads if r.main]
    street_tree = STRtree(street_lines)
    street_half = [r.width / 2 for r in roads if r.main]
    # Jalan kecil yang bisa dilalui juga harus bebas dari gedung.
    keep_clear = unary_union([main_road.buffer(0.5), *[r.line().buffer(r.width / 2 + 0.15, cap_style="flat") for r in roads if r.drivable and not r.main]])
    clear_index = tile_index(keep_clear, 128.0)
    landmarks = {v["osm"]: (k, v["height"], 0.0) for k, v in cfg["landmarks"].items()}
    for k, v in cfg.get("facades", {}).items():
        landmarks[v["osm"]] = (k, v["height"], v.get("clearance", 0.0))
        # Bangunan tetangga yang ikut tergambar di model yang sama.
        landmarks.update({osm_id: ("", height, 0.0) for osm_id, height in v.get("covers", {}).items()})
    result: list[Building] = []
    for key, shape, tags in raw_footprints(osm):
        if not shape.is_valid:
            shape = shape.buffer(0)
        if shape.is_empty or not area.contains(shape.representative_point()):
            continue
        hits = [clear_index.geometries[i] for i in clear_index.query(shape, predicate="intersects")]
        clear = unary_union(hits)
        # Jembatan layang melintas di atas jalan, jadi denahnya tidak dipotong.
        overlap = 0.0 if landmarks.get(key, ("", 0, 0))[2] else shape.intersection(clear).area
        parts = polygons(shape)
        if overlap > 0.05:
            parts = [p for p in polygons(shape.difference(clear).buffer(-0.3).buffer(0.3, join_style="mitre")) if p.area > 6]
            if sum(p.area for p in parts) < shape.area * 0.35:
                report.dropped_on_road += 1
                continue
            report.clipped_by_road += 1
        for i, part in enumerate(parts):
            ring = orient(part.simplify(0.18), -1.0)
            if ring.area < 7 or not ring.is_valid:
                report.dropped_small += 1
                continue
            bid = key if i == 0 else f"{key}.{i}"
            result.append(_describe(bid, key, ring, tags, landmarks, street_tree, street_lines, street_half, cfg))
    for b in result:
        report.by_source[b.height_source] = report.by_source.get(b.height_source, 0) + 1
    report.total = len(result)
    return result, report


def _describe(bid, key, ring, tags, landmarks, tree, lines, halves, cfg) -> Building:
    seed = stable_hash(bid)
    c = ring.centroid
    near = tree.nearest(c)
    street_gap = lines[near].distance(ring) - halves[near]
    by_street = street_gap < 14
    kind = tags.get("building", "yes")
    levels_tag, height_tag = parse_float(tags.get("building:levels")), parse_float(tags.get("height"))
    lh, a = cfg["levelHeight"], ring.area
    landmark, base = "", parse_float(tags.get("min_height")) or 0.0
    if key in landmarks:
        landmark, height, base = landmarks[key]
        source, levels = "landmark", int(levels_tag or 3)
    elif height_tag:
        height, source, levels = height_tag, "height", int(levels_tag or max(1, round(height_tag / lh)))
    elif levels_tag:
        levels = int(levels_tag)
        height, source = levels * lh + 0.8, "levels"
    else:
        levels, source = _guess_levels(a, by_street, seed), "estimate"
        height = levels * (3.1 if a < 150 else lh) + 0.5 + seed * 0.9
    if key in landmarks:
        style = LANDMARK
    elif kind in CIVIC_KINDS or tags.get("amenity") in ("place_of_worship", "school", "townhall"):
        style = CIVIC
    elif a > 4500 and levels < 10:
        style = MALL
    elif levels >= 5 or kind in OFFICE_KINDS or tags.get("tourism") == "hotel" or a > 900:
        style = OFFICE
    elif by_street and levels >= 2:
        style = SHOP
    else:
        style = HOUSE
    front = _street_sides(ring, tree, lines, halves) if by_street else []
    roof = _pitched_roof(ring) if style in (HOUSE, CIVIC) and levels <= 2 and a < 420 else None
    return Building(bid, ring, round(height, 2), base, source, levels, style, seed, tags.get("name", ""), front, roof, landmark, landmark in cfg["facades"] and not base and not cfg["facades"][landmark].get("open"))


def _guess_levels(area: float, by_street: bool, seed: float) -> int:
    if area < 45:
        return 1  # Pos, kios, gardu.
    if by_street:
        if area < 60:
            return 2
        return 2 + int(seed * 2.4) if area < 900 else 3 + int(seed * 2)
    if area < 140:
        return 1 if seed < 0.68 else 2
    return 2 if area < 1500 else 3


def _street_sides(ring: Polygon, tree, lines, halves) -> list[int]:
    pts = list(ring.exterior.coords)
    sides = []
    for i in range(len(pts) - 1):
        (ax, az), (bx, bz) = pts[i], pts[i + 1]
        length = math.hypot(bx - ax, bz - az)
        if length < 2.6:
            continue
        mx, mz = (ax + bx) / 2, (az + bz) / 2
        near = tree.nearest(Point(mx, mz))
        d = lines[near].distance(Point(mx, mz))
        if d - halves[near] > 14:
            continue
        # Cincin searah jarum jam (y ke atas): normal luar ada di kiri arah gerak.
        nx, nz = -(bz - az) / length, (bx - ax) / length
        ahead = lines[near].distance(Point(mx + nx * 2, mz + nz * 2))
        if ahead < d - 1.2 and not ring.contains(Point(mx + nx * 0.4, mz + nz * 0.4)):
            sides.append(i)
    return sides


def _pitched_roof(ring: Polygon) -> list[float] | None:
    if len(ring.interiors):
        return None
    rect = ring.minimum_rotated_rectangle
    if not isinstance(rect, Polygon) or rect.area <= 0 or ring.area / rect.area < 0.86:
        return None
    p = list(rect.exterior.coords)
    e1, e2 = LineString(p[0:2]), LineString(p[1:3])
    long, short = (e1, e2) if e1.length >= e2.length else (e2, e1)
    if short.length < 2.5 or short.length > 14:
        return None
    (ax, az), (bx, bz) = long.coords
    c = rect.centroid
    return [round(c.x, 2), round(c.y, 2), round(long.length / 2, 2), round(short.length / 2, 2), round(math.atan2(bz - az, bx - ax), 4)]
