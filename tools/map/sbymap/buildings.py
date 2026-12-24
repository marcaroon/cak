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

from .heights import HeightField, SATURATED
from .osm import OsmData
from .roads import Road, parse_float
from .surfaces import polygons, tile_index
from .uses import Uses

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
    height_source: str  # height | levels | satellite | estimate | landmark
    levels: int
    style: int
    seed: float
    name: str
    front: list[int]  # indeks sisi yang menghadap jalan utama
    roof: list[float] | None  # cx, cz, setengah panjang, setengah lebar, sudut
    landmark: str = ""
    solid: bool = False  # model fasad yang menutup pandangan sampai setinggi `height`
    use: str = ""  # kegunaan gedung umum, lihat uses.py
    main: bool = False  # gedung utama di lahannya: yang memasang kubah, papan nama, atau tiang bendera
    alley: list[int] | None = None  # watak kampung, sisi muka di gang, letak pintu (persen), lalu sisi gang lain; diisi alleys.py


@dataclass
class Part:
    """Bagian gedung dengan tingginya sendiri: menara, kaki menara, atau seluruh gedung."""
    ring: Polygon
    tags: dict
    measured: float | None = None
    tower: bool = False
    split: bool = False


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


def osm_parts(places: OsmData | None) -> list[tuple[Polygon, dict]]:
    """Bagian gedung (`building:part`) yang berdiri di tanah, dari yang tertinggi."""
    found = []
    for wid, w in (places.ways.items() if places else ()):
        pts = places.coords(wid)
        if w["tags"].get("building:part") in (None, "no") or w["tags"].get("min_height") or len(pts) < 4:
            continue
        shape = Polygon(pts)
        found.append((shape if shape.is_valid else shape.buffer(0), w["tags"]))
    return sorted(found, key=lambda p: -(_tagged_height(p[1]) or 0))


def build_buildings(osm: OsmData, roads: list[Road], main_road: BaseGeometry, area: Polygon, cfg: dict, places: OsmData | None = None, field: HeightField | None = None):
    report = BuildingReport(by_source={})
    street_lines = [r.line() for r in roads if r.main]
    street_tree = STRtree(street_lines)
    street_half = [r.width / 2 for r in roads if r.main]
    # Jalan kecil yang bisa dilalui juga harus bebas dari gedung.
    keep_clear = unary_union([main_road.buffer(0.5), *[r.line().buffer(r.width / 2 + 0.15, cap_style="flat") for r in roads if r.drivable and not r.main]])
    clear_index = tile_index(keep_clear, 128.0)
    landmarks = {v["osm"]: (k, v["height"], 0.0) for k, v in cfg["landmarks"].items()}
    for k, v in {**cfg.get("facades", {}), **cfg.get("icons", {})}.items():
        landmarks[v["osm"]] = (k, v["height"], v.get("clearance", 0.0))
        # Bangunan tetangga yang ikut tergambar di model yang sama.
        landmarks.update({osm_id: ("", height, 0.0) for osm_id, height in v.get("covers", {}).items()})
    # Menara gedung khas dari satelit, untuk gedung yang bagian-bagiannya belum digambar di OSM.
    by_masses = {v["osm"] for v in cfg.get("icons", {}).values() if v.get("masses")}
    uses, storeys = Uses(places), osm_parts(places)
    storey_tree = STRtree([p for p, _ in storeys])
    result: list[Building] = []
    grounds: dict[int, Building] = {}
    for key, shape, tags in [*raw_footprints(osm), *_monuments(osm, cfg)]:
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
        inside = [storeys[i] for i in sorted(storey_tree.query(shape, predicate="intersects")) if storeys[i][0].intersection(shape).area > 0.7 * storeys[i][0].area and storeys[i][0].area < 0.97 * shape.area]
        for i, part in enumerate(parts):
            ring = orient(part.simplify(0.18), -1.0)
            if ring.area < 7 or not ring.is_valid:
                report.dropped_small += 1
                continue
            bid = key if i == 0 else f"{key}.{i}"
            use, ground = uses.find(ring, tags)
            masses = [Part(ring, tags)] if key in landmarks else _masses(ring, tags, inside, field)
            built = [_describe(bid if n == 0 else f"{bid}~{n}", key, m, landmarks, street_tree, street_lines, street_half, cfg) for n, m in enumerate(masses)]
            if key in landmarks and landmarks[key][0]:
                split = key in by_masses
                built += _landmark_towers(bid, ring, [(m.ring, {"height": str(m.measured)}) for m in _masses(ring, tags, inside, field) if m.measured] if split else inside, landmarks[key][1])
            elif key not in landmarks and use:
                for b in built:
                    b.use = use
                    b.front = [i for i in b.front if not _buried(b, i, built)]
                # Papan nama dan kubah cukup di satu gedung: yang paling luas dan terdekat ke jalan.
                chief = max(built, key=lambda b: (bool(b.front), b.ring.area))
                rival = grounds.get(ground) if ground >= 0 else None
                chief.main = rival is None or _rank(chief) > _rank(rival)
                if rival and chief.main:
                    rival.main = False
                if ground >= 0 and chief.main:
                    grounds[ground] = chief
            result += built
    for b in result:
        report.by_source[b.height_source] = report.by_source.get(b.height_source, 0) + 1
    report.total = len(result)
    return result, report


def _buried(b: Building, side: int, built: list[Building]) -> bool:
    """Sisi muka yang tertutup bagian lain gedung yang sama; papan nama di sana tidak terlihat dari jalan."""
    (ax, az), (bx, bz) = b.ring.exterior.coords[side], b.ring.exterior.coords[side + 1]
    reach = 1.0 / (math.hypot(bx - ax, bz - az) or 1.0)
    mx, mz, nx, nz = (ax + bx) / 2, (az + bz) / 2, (bz - az) * reach, (ax - bx) * reach
    sides = [Point(mx + nx * s, mz + nz * s) for s in (1, -1)]
    return any(o is not b and any(o.ring.contains(p) for p in sides) for o in built)


def _rank(b: Building) -> float:
    return b.ring.area * (2.5 if b.front else 1.0)


def _monuments(osm: OsmData, cfg: dict):
    """Tugu yang di OSM hanya berupa titik diberi denah bundar supaya bisa ditabrak dan ditempati model."""
    for v in cfg.get("icons", {}).values():
        if "at" in v:
            x, z = map(float, osm.projection.to_local(*v["at"]))
            yield v["osm"], Point(x, z).buffer(v["radius"], quad_segs=3), {"name": v.get("name", "")}


def _landmark_towers(bid: str, ring: Polygon, parts, height: float) -> list[Building]:
    """Menara di atas gedung khas: digambar oleh modelnya, tetapi tetap meneduhi dan menutup pandangan."""
    out = []
    for n, (shape, tags) in enumerate(parts):
        tall = _tagged_height(tags) or 0.0
        if tall > height + 8:
            for p in polygons(shape.intersection(ring)):
                if p.area > 60:
                    out.append(Building(f"{bid}^{n}", orient(p.simplify(0.4), -1.0), tall, 0.0, "landmark", int(parse_float(tags.get("building:levels")) or 1), LANDMARK, stable_hash(f"{bid}^{n}"), tags.get("name", ""), [], None, "", True))
    return out


def _tagged_height(tags: dict) -> float | None:
    height, levels = parse_float(tags.get("height")), parse_float(tags.get("building:levels"))
    return height or (_storey_height(levels) if levels else None)


def _storey_height(levels: float) -> float:
    """Gedung bertingkat banyak memakai lantai 4 m; angka ini cocok dengan tinggi terukurnya."""
    return levels * 4.02 if levels >= 5 else levels * 3.4 + 0.8


def _masses(ring: Polygon, tags: dict, parts, field: HeightField | None) -> list[Part]:
    """Pecah satu denah menjadi menara dan kakinya: dari OSM bila digambar di sana, kalau tidak dari satelit."""
    whole = field.read(ring) if field else None
    single = [Part(ring, tags, whole.height if whole else None)]
    if parts:
        taken, out = Polygon(), []
        for shape, own in parts:
            for p in polygons(shape.intersection(ring).difference(taken.buffer(0.05))):
                if p.area > 40:
                    reading = field.read(p.buffer(-2) if p.area > 300 else p) if field else None
                    out.append(Part(p, own, reading.p75 if reading else None, True, True))
            taken = taken.union(shape)
        for p in polygons(ring.difference(taken.buffer(0.02)).buffer(-0.5, join_style="mitre").buffer(0.5, join_style="mitre")):
            if p.area > 25:
                away = p.difference(taken.buffer(5))
                reading = field.read(away) if field and away.area > 40 else None
                out.append(Part(p, tags, reading.median if reading else None, False, True))
    else:
        out = [Part(m.ring, tags, m.height, m.tower, True) for m in (field.split(ring) if field else [])]
    clean = []
    for m in out:
        for p in polygons(m.ring.simplify(0.18)):
            if p.area > 12 and p.is_valid:
                clean.append(Part(orient(p, -1.0), m.tags, m.measured, m.tower, True))
    return clean if len(clean) > 1 else single


def _height(part: Part, by_street: bool, seed: float, cfg: dict) -> tuple[float, int, str]:
    """Tinggi, jumlah lantai, dan asalnya. Tag OSM dan hasil satelit saling memeriksa."""
    tags, seen, a = part.tags, part.measured, part.ring.area
    levels, height = parse_float(tags.get("building:levels")), parse_float(tags.get("height"))

    def agrees(expected: float) -> bool:
        return seen is None or 0.55 < seen / expected < 1.8 or (seen > SATURATED - 12 and expected > seen)

    if height and agrees(height):
        return height, int(levels or max(1, round(height / cfg["towerLevelHeight"]))), "height"
    if levels and seen and not agrees(_storey_height(levels)):
        # Jumlah lantai rendah pada gedung tinggi biasanya milik kakinya; selain itu orang yang menghitung lebih dipercaya.
        if levels < 4 or (part.split and (levels <= 6 or not part.tower)):
            levels = None
        else:
            seen = None
    if seen is not None:
        return seen, int(levels or 0), "satellite"
    if levels:
        return _storey_height(levels), int(levels), "levels"
    guess = _guess_levels(a, by_street, seed)
    return guess * (3.1 if a < 150 else cfg["levelHeight"]) + 0.5 + seed * 0.9, guess, "estimate"


def _describe(bid, key, part: Part, landmarks, tree, lines, halves, cfg) -> Building:
    ring, tags = part.ring, part.tags
    seed = stable_hash(bid)
    c = ring.centroid
    near = tree.nearest(c)
    street_gap = lines[near].distance(ring) - halves[near]
    by_street = street_gap < 14
    kind = tags.get("building", "yes")
    a = ring.area
    landmark, base = "", parse_float(tags.get("min_height")) or 0.0
    if key in landmarks:
        landmark, height, base = landmarks[key]
        source, levels = "landmark", int(parse_float(tags.get("building:levels")) or 3)
    else:
        height, levels, source = _height(part, by_street, seed, cfg)
    roof = None
    if source == "satellite":
        roof = _pitched_roof(ring) if height < 9.5 and a < 420 else None
        # Satelit mengukur muka atap; permainan menyimpan tinggi dinding dan menambah atap miring di atasnya.
        height = max(3.0, height - ((roof[3] + 0.45) * 0.29 - 0.2 if roof else 0.3))
        levels = levels or max(1, round((height - 0.4) / 3.4) if height < 16 else round(height / 3.9))
    if key in landmarks:
        style = LANDMARK
    elif kind in CIVIC_KINDS or tags.get("amenity") in ("place_of_worship", "school", "townhall"):
        style = CIVIC
    elif a > 4500 and levels < 12:
        style = MALL
    elif levels >= 5 or kind in OFFICE_KINDS or tags.get("tourism") == "hotel" or a > 900:
        style = OFFICE
    elif by_street and levels >= 2:
        style = SHOP
    else:
        style = HOUSE
    front = _street_sides(ring, tree, lines, halves) if by_street else []
    if source != "satellite":
        roof = _pitched_roof(ring) if levels <= 2 and a < 420 else None
    if style not in (HOUSE, CIVIC) or levels > 2:
        roof = None
    custom = {**cfg["facades"], **cfg.get("icons", {})}
    return Building(bid, ring, round(height, 2), base, source, levels, style, seed, tags.get("name", ""), front, roof, landmark, landmark in custom and not base and not custom[landmark].get("open"))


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
