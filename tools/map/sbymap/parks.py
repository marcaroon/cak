"""Taman, median, dan halaman di tepi jalan utama.

Batas taman dan sebagian jalan setapaknya dari OSM. Jalur keliling, pohon,
bangku, dan lampunya disusun aturan dengan acakan tetap; bukan survei.
"""
from __future__ import annotations

import math
import re
from collections import defaultdict
from dataclasses import dataclass, field

from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon
from shapely.geometry.base import BaseGeometry
from shapely.ops import unary_union
from shapely.prepared import prep

from .buildings import CIVIC, HOUSE, OFFICE, Building, raw_footprints, stable_hash
from .osm import OsmData
from .props import BENCH, BIN, LAMP_PARK, PALM, SHADE, SHRUB, TABEBUYA
from .roads import Road
from .sizes import size
from .surfaces import Surfaces, clean, polygons, tile_index
from .yards import REACH, GRAND, _fronts, _reach

PATHS = ("footway", "path", "pedestrian", "steps", "cycleway")
# Taman lebih kecil dari ini hanya mendapat pohon dan semak.
LOOP_AREA = 900.0
GATE_GAP = 45.0


@dataclass
class Parks:
    names: list = field(default_factory=list)
    furniture: list = field(default_factory=list)
    trees: list = field(default_factory=list)
    lamps: list = field(default_factory=list)
    signs: list = field(default_factory=list)
    paths: float = 0.0  # m2
    medians: int = 0


class _Spots:
    """Tempat yang sudah terisi, dicari per petak 8 m."""

    def __init__(self, taken) -> None:
        self.cells: dict[tuple[int, int], list[tuple[float, float]]] = defaultdict(list)
        for x, z in taken:
            self.add(x, z)

    def add(self, x: float, z: float) -> None:
        self.cells[(int(x // 8), int(z // 8))].append((x, z))

    def free(self, x: float, z: float, gap: float) -> bool:
        cx, cz = int(x // 8), int(z // 8)
        return all(math.hypot(x - a, z - b) >= gap for i in (-1, 0, 1) for j in (-1, 0, 1) for a, b in self.cells[(cx + i, cz + j)])


def park_shapes(osm: OsmData, cfg: dict) -> list[tuple[str, str, Polygon]]:
    """(id, nama, batas) taman dari OSM, dari yang terluas."""
    skip = set(cfg.get("parks", {}).get("skip", []))
    found = []
    for wid, w in osm.ways.items():
        t = w["tags"]
        if t.get("leisure") not in ("park", "garden") or t.get("building") or f"w{wid}" in skip or len(w["nodes"]) < 4 or w["nodes"][0] != w["nodes"][-1]:
            continue
        shape = Polygon(osm.coords(wid)).buffer(0)
        if shape.area > 60:
            found.append((f"w{wid}", t.get("name", ""), shape))
    return sorted(found, key=lambda p: (-p[2].area, p[0]))


def _grid(shape: BaseGeometry, cell: float, key: str):
    """Titik acak yang tetap, satu per petak, di dalam `shape`."""
    if shape.is_empty:
        return
    x0, z0, x1, z1 = shape.bounds
    inside = prep(shape)
    for i in range(math.floor(x0 / cell), math.ceil(x1 / cell)):
        for j in range(math.floor(z0 / cell), math.ceil(z1 / cell)):
            h = [stable_hash(f"{key}/{i}/{j}/{k}") for k in range(3)]
            x, z = (i + 0.5 + (h[0] - 0.5) * 0.7) * cell, (j + 0.5 + (h[1] - 0.5) * 0.7) * cell
            if inside.contains(Point(x, z)):
                yield x, z, h[2]


def _along(line: LineString, step: float, start: float):
    """Titik di sepanjang garis beserta normal kirinya."""
    s = start
    while s < line.length - 0.5:
        a, b = line.interpolate(max(0.0, s - 0.4)), line.interpolate(min(line.length, s + 0.4))
        n = math.hypot(b.x - a.x, b.y - a.y) or 1.0
        p = line.interpolate(s)
        yield p.x, p.y, (b.y - a.y) / n, -(b.x - a.x) / n
        s += step


def _loop(lawn: BaseGeometry) -> LineString | None:
    """Jalur keliling di dalam tepi taman, dengan tikungan yang lembut."""
    inner = polygons(lawn.buffer(-6.5, quad_segs=6).buffer(3.2, quad_segs=6))
    if not inner:
        return None
    best = max(inner, key=lambda p: p.area)
    return LineString(best.exterior.simplify(0.15).coords) if best.exterior.length > 60 else None


def _gates(lawn: BaseGeometry, street: STRtree, ring: LineString) -> list[LineString]:
    """Jalan masuk dari trotoar ke jalur keliling."""
    gates: list[LineString] = []
    for p in polygons(lawn):
        for x, z, nx, nz in _along(LineString(p.exterior.coords), 3.0, 8.0):
            here = Point(x, z)
            if street.geometries[street.nearest(here)].distance(here) > 1.2 or any(g.distance(here) < GATE_GAP for g in gates):
                continue
            q = ring.interpolate(ring.project(here))
            d = math.hypot(q.x - x, q.y - z)
            if 1 < d < 14:
                ux, uz = (x - q.x) / d, (z - q.y) / d
                gates.append(LineString([(q.x, q.y), (x + ux * 1.4, z + uz * 1.4)]))
    return gates[:6]


def build_parks(osm: OsmData, surf: Surfaces, built: list[Building], boundary: Polygon, cfg: dict, proj, taken: list, reserve: BaseGeometry = Polygon()) -> Parks:
    """`reserve`: halaman tempat khas yang diisi grounds.py."""
    out = Parks()
    spots = _Spots(taken)
    inside = prep(boundary.buffer(-4).difference(reserve.buffer(0.6)))
    street = tile_index(unary_union([surf.asphalt, surf.sidewalk, surf.paving]), 64.0)
    # Halaman dalam sebuah gedung ikut dihitung tertutup; isinya milik model gedung itu.
    solid = [Polygon(b.ring.exterior) for b in built if not b.min_height]
    shapes = STRtree(solid)
    courts = unary_union([Polygon(osm.coords(i)).buffer(0) for i, w in osm.ways.items() if w["tags"].get("leisure") == "pitch" and len(w["nodes"]) > 3 and w["nodes"][0] == w["nodes"][-1]])
    plazas = [Point(*map(float, proj.to_local(lon, lat))).buffer(r, quad_segs=8) for lon, lat, r in cfg.get("parks", {}).get("plazas", [])]
    trails = []
    for wid, w in osm.ways.items():
        t = w["tags"]
        if t.get("highway") in PATHS and t.get("footway") not in ("crossing", "sidewalk") and t.get("bridge") in (None, "no") and not t.get("indoor") and not t.get("tunnel"):
            trails.append(LineString(osm.coords(wid)))
    width = size("parkPath")
    walkways = []

    def wall(x: float, z: float) -> float:
        p = Point(x, z)
        return solid[shapes.nearest(p)].distance(p)

    def put(x: float, z: float, ang: float, kind: int, gap: float) -> bool:
        if not inside.contains(Point(x, z)) or not spots.free(x, z, gap):
            return False
        out.furniture.append([round(x, 2), round(z, 2), round(ang, 3), kind])
        spots.add(x, z)
        return True

    for key, name, shape in park_shapes(osm, cfg):
        if not boundary.intersects(shape):
            continue
        lawn = surf.green.intersection(shape.buffer(0.5)).difference(unary_union([solid[i] for i in shapes.query(shape)]))
        lawn = unary_union([p for p in polygons(lawn) if p.area > 30])
        if lawn.is_empty:
            continue
        lines = [part for t in trails if t.intersects(lawn) for part in _lines(t.intersection(lawn.buffer(1.0))) if part.length > 6]
        gates: list[LineString] = []
        ring = _loop(lawn) if lawn.area > LOOP_AREA else None
        if ring:
            gates = _gates(lawn, street, ring)
            lines.append(ring)
        circles = [c for c in plazas if c.intersects(lawn)]
        ways = unary_union([*[l.buffer(width / 2, quad_segs=5) for l in lines], *[g.buffer(width / 2 + 0.3, cap_style="flat") for g in gates], *circles])
        ways = ways.difference(unary_union([solid[i] for i in shapes.query(lawn)]).buffer(0.2)).intersection(unary_union([lawn, surf.ground.intersection(shape.buffer(6))]))
        ways = clean(ways.difference(reserve), tol=0.03, min_area=2.0)
        walkways.append(ways)
        near_way = prep(ways.buffer(0.35)) if not ways.is_empty else None
        open_lawn = lawn.difference(ways)
        if name:
            out.names.append(name)
        # Papan nama di samping jalan masuk pertama, menghadap jalan.
        for g in gates:
            (qx, qz), (ex, ez) = g.coords[0], g.coords[-1]
            d = math.hypot(ex - qx, ez - qz)
            ux, uz = (ex - qx) / d, (ez - qz) / d
            x, z = ex - ux * 2.5 - uz * 3.0, ez - uz * 2.5 + ux * 3.0
            if name and open_lawn.contains(Point(x, z).buffer(1.3)) and inside.contains(Point(x, z)) and spots.free(x, z, 2.5) and wall(x, z) > 1.5:
                out.signs.append([round(x, 2), round(z, 2), round(math.atan2(uz, ux), 3), name, 1])
                for s in (-1.0, 0.0, 1.0):
                    spots.add(x - uz * s, z + ux * s)
                break
        # Lampu di satu sisi jalur, bangku dan tempat sampah di sisi lainnya.
        off = width / 2 + 0.5
        for line in lines:
            for i, (x, z, nx, nz) in enumerate(_along(line, 21.0, 5.0)):
                px, pz = x + nx * off, z + nz * off
                p = Point(px, pz)
                if lawn.contains(p) and not near_way.contains(p) and inside.contains(p) and wall(px, pz) > 0.8 and spots.free(px, pz, 3.0):
                    out.lamps.append([round(px, 2), round(pz, 2), round(math.atan2(-nz, -nx), 3), LAMP_PARK])
                    spots.add(px, pz)
            for i, (x, z, nx, nz) in enumerate(_along(line, 13.0, 9.0)):
                px, pz = x - nx * off, z - nz * off
                p = Point(px, pz)
                if lawn.contains(p) and not near_way.contains(p) and wall(px, pz) > 0.8:
                    put(px, pz, math.atan2(nz, nx), BIN if i % 4 == 3 else BENCH, 2.0)
        # Pohon rindang, dengan palem dan tabebuya di antaranya.
        room = prep(open_lawn.buffer(-1.3))
        for x, z, h in _grid(open_lawn.difference(courts), 7.6, key):
            if h < 0.2 or not room.contains(Point(x, z)) or not inside.contains(Point(x, z)) or wall(x, z) < 2.6 or not spots.free(x, z, 3.2):
                continue
            kind = PALM if h > 0.9 else TABEBUYA if h > 0.76 else SHADE
            out.trees.append([round(x, 2), round(z, 2), round(0.8 + (h * 7 % 1) * 0.5, 2), kind])
            spots.add(x, z)
        # Semak di sepanjang tepi, terputus di jalan masuk.
        bed = prep(open_lawn.difference(ways.buffer(0.8)))
        for part in polygons(lawn.buffer(-0.95)):
            for i, (x, z, nx, nz) in enumerate(_along(LineString(part.exterior.coords), 1.75, 1.0)):
                if stable_hash(f"{key}/semak/{i // 5}") < 0.66 and bed.contains(Point(x, z)) and wall(x, z) > 0.8:
                    put(x, z, math.atan2(nz, nx) + stable_hash(f"{key}/{i}") * 0.6, SHRUB, 1.3)
    walk = unary_union(walkways)
    out.paths = walk.area
    surf.green = clean(surf.green.difference(walk), tol=0.02, min_area=0.3)
    surf.ground = clean(surf.ground.difference(walk), tol=0.02, min_area=0.2)
    surf.sidewalk = clean(unary_union([surf.sidewalk, walk.difference(unary_union([surf.asphalt, surf.paving, surf.water]))]), tol=0.01, min_area=0.2)
    _plant_medians(out, osm, surf, inside, put, spots, unary_union([s for _, _, s in park_shapes(osm, cfg)]), wall)
    return out


def _lines(g: BaseGeometry) -> list[LineString]:
    if isinstance(g, LineString):
        return [] if g.is_empty else [g]
    return [l for p in getattr(g, "geoms", []) for l in _lines(p)]


def _plant_medians(out: Parks, osm: OsmData, surf: Surfaces, inside, put, spots: _Spots, parks: BaseGeometry, wall) -> None:
    """Semak dan pohon di median dan pulau jalan. Ujungnya dibiarkan rendah supaya simpang terlihat."""
    crossings = [Point(osm.node_xy[n]) for n, t in osm.node_tags.items() if t.get("highway") == "crossing" and n in osm.node_xy]
    index = STRtree(crossings)
    for m in surf.medians:
        c = m.representative_point()
        core = m.buffer(-0.5)
        if core.is_empty or core.area < 1.5 or not inside.contains(c) or parks.contains(c):
            continue
        planted = 0
        key = f"median{c.x:.0f}/{c.y:.0f}"
        clear = lambda x, z, gap: crossings[index.nearest(Point(x, z))].distance(Point(x, z)) > gap  # noqa: E731
        for x, z, h in _grid(m.buffer(-1.05), 9.0, key + "p"):
            if h < 0.7 and inside.contains(Point(x, z)) and clear(x, z, 9) and spots.free(x, z, 6) and wall(x, z) > 2:
                out.trees.append([round(x, 2), round(z, 2), round(0.62 + h * 0.3, 2), PALM if stable_hash(key) < 0.3 else TABEBUYA])
                spots.add(x, z)
                planted += 1
        for x, z, h in _grid(core, 1.7, key):
            if h < 0.62 and clear(x, z, 4) and wall(x, z) > 0.6:
                planted += put(x, z, h * 9, SHRUB, 1.2)
        out.medians += planted > 0


def tidy_frontage(surf: Surfaces, built: list[Building], roads: list[Road], yard: BaseGeometry) -> BaseGeometry:
    """Rapikan tanah kosong di depan gedung di tepi jalan utama: semen, atau rumput di depan kantor dan rumah.

    Lahan kosong yang memang tidak berbangunan dibiarkan; pagar seng dan
    ilalangnya diurus yards.py.
    """
    main = [r for r in roads if r.main and r.name and not r.link]
    lines = STRtree([r.line() for r in main])
    street = tile_index(unary_union([surf.sidewalk, surf.asphalt, surf.paving]), 128.0)
    paved, lawns = [], []
    for b in built:
        if b.min_height:
            continue
        for a, c, (nx, nz), _ in _fronts(b):
            mid = Point((a[0] + c[0]) / 2, (a[1] + c[1]) / 2)
            r = main[lines.nearest(mid)]
            if r.line().distance(mid) > r.width / 2 + r.sidewalk + 24:
                continue
            far = 30.0 if b.style in GRAND else REACH
            da, dc = _reach(street, *a, nx, nz, far), _reach(street, *c, nx, nz, far)
            if da is None and dc is None:
                continue
            da, dc = da or dc, dc or da
            apron = Polygon([a, c, (c[0] + nx * (dc + 1), c[1] + nz * (dc + 1)), (a[0] + nx * (da + 1), a[1] + nz * (da + 1))]).buffer(0.15, join_style="mitre")
            grass = b.style in (HOUSE, CIVIC, OFFICE) and da + dc > 7 and stable_hash(b.id + "rumput") < 0.5
            (lawns if grass else paved).append(apron)
    solid = unary_union([b.ring for b in built if not b.min_height])
    ground = surf.ground
    # Sela sempit di antara dua pelataran ikut disemen.
    hard = unary_union([yard, *paved])
    hard = unary_union([hard, hard.buffer(2.0, quad_segs=2).buffer(-2.0, quad_segs=2)]).intersection(ground).difference(solid.buffer(-0.4))
    lawn = unary_union(lawns).intersection(ground).difference(hard).difference(solid.buffer(-0.4))
    band = unary_union([r.line().buffer(r.width / 2 + r.sidewalk + 7, cap_style="flat") for r in main])
    # Serpihan tanah di tepi jalan utama yang terlalu kecil untuk disebut lahan.
    scraps = [p for p in polygons(ground.difference(hard).difference(lawn)) if p.area < 55 and p.intersects(band)]
    hard = clean(unary_union([hard, *scraps]), tol=0.03, min_area=0.6)
    lawn = clean(lawn.difference(hard), tol=0.03, min_area=4.0)
    surf.green = clean(unary_union([surf.green, lawn]), tol=0.01, min_area=0.3)
    surf.ground = clean(ground.difference(hard).difference(lawn), tol=0.02, min_area=0.2)
    return unary_union([yard, hard])


def police_posts(osm: OsmData, built: list[Building], roads: list[Road], boundary: Polygon) -> list:
    """Pos polisi dari OSM diganti gardu; gedung kotaknya dikeluarkan dari `built`."""
    posts = {key: shape for key, shape, tags in raw_footprints(osm) if tags.get("amenity") == "police" and shape.area < 70 and boundary.contains(shape.centroid)}
    main = [r for r in roads if r.main and not r.link]
    items = []
    for b in [b for b in built if re.split(r"[.~^]", b.id)[0] in posts]:
        built.remove(b)
        if re.search(r"[~^]", b.id):
            continue  # bagian lain dari gedung yang sama
        c = b.ring.centroid
        line = min((r.line() for r in main), key=lambda l: l.distance(c))
        p = line.interpolate(line.project(c))
        box = list(b.ring.minimum_rotated_rectangle.exterior.coords)
        half = min(math.dist(box[0], box[1]), math.dist(box[1], box[2])) / 2
        # Sejajar denahnya, muka ke jalan terdekat.
        want = math.atan2(p.y - c.y, p.x - c.x)
        base = math.atan2(box[1][1] - box[0][1], box[1][0] - box[0][0])
        turn = base + round((want - base) / (math.pi / 2)) * math.pi / 2
        items.append((c.x, c.y, turn, round(min(max(half, 1.1), 2.2), 2)))
    return items
