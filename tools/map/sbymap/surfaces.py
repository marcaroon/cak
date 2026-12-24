"""Partisi permukaan: aspal, paving gang, trotoar, tanah, dan air tanpa tumpang tindih."""
from __future__ import annotations

import math
from collections import defaultdict
from dataclasses import dataclass

from shapely import STRtree
from shapely.geometry import MultiPolygon, Point, Polygon, box
from shapely.geometry.base import BaseGeometry
from shapely.ops import unary_union

from .osm import OsmData
from .roads import Road
from .sizes import size

FILLET_RADIUS = 4.5
SLIVER = 0.35
# Sela selebar ini di antara dua lorong parkir adalah deretan petak, bukan pulau berumput.
LOT_GAP = 5.6
# Bangunan dengan model sendiri tidak dipotong demi trotoar; modelnya mengikuti denah OSM.
MODEL_GAP = 4.0


def polygons(g: BaseGeometry) -> list[Polygon]:
    if g.is_empty:
        return []
    if isinstance(g, Polygon):
        return [g]
    if isinstance(g, MultiPolygon):
        return list(g.geoms)
    return [p for part in getattr(g, "geoms", []) for p in polygons(part)]


def tile_index(g: BaseGeometry, size: float) -> STRtree:
    """Pecah satu polygon raksasa menjadi petak agar kueri per gedung murah."""
    x0, z0, x1, z1 = g.bounds
    parts = []
    for i in range(math.ceil((x1 - x0) / size)):
        column = g.intersection(box(x0 + i * size, z0, x0 + (i + 1) * size, z1))
        for j in range(math.ceil((z1 - z0) / size)):
            parts += polygons(column.intersection(box(x0 + i * size, z0 + j * size, x0 + (i + 1) * size, z0 + (j + 1) * size)))
    return STRtree(parts)


def clean(g: BaseGeometry, tol: float = 0.05, min_area: float = 0.5) -> BaseGeometry:
    g = g.simplify(tol).buffer(0)
    return MultiPolygon([p for p in polygons(g) if p.area >= min_area])


@dataclass
class Surfaces:
    asphalt: BaseGeometry
    paving: BaseGeometry
    sidewalk: BaseGeometry
    ground: BaseGeometry
    green: BaseGeometry
    water: BaseGeometry
    junctions: BaseGeometry
    main_road: BaseGeometry
    river_barrier: BaseGeometry
    medians: list  # pulau dan median di antara jalur
    lots: list  # deretan petak parkir di antara dua lorong


def water_area(osm: OsmData, area: Polygon) -> BaseGeometry:
    polys = []
    for w in osm.ways.values():
        if w["tags"].get("natural") == "water" and len(w["nodes"]) > 3 and w["nodes"][0] == w["nodes"][-1]:
            polys.append(Polygon([osm.node_xy[n] for n in w["nodes"]]).buffer(0))
    # Celah kecil antar polygon sungai (di bawah jembatan) disatukan.
    return unary_union(polys).buffer(6, quad_segs=2).buffer(-6, quad_segs=2).intersection(area)


def green_area(osm: OsmData) -> BaseGeometry:
    polys = []
    for w in osm.ways.values():
        t = w["tags"]
        if (t.get("leisure") in ("park", "garden", "playground", "pitch") or t.get("landuse") == "grass") and len(w["nodes"]) > 3 and w["nodes"][0] == w["nodes"][-1]:
            polys.append(Polygon([osm.node_xy[n] for n in w["nodes"]]).buffer(0))
    return unary_union(polys)


def junction_area(roads: list[Road]) -> BaseGeometry:
    """Lingkaran di simpul tempat tiga lengan atau lebih bertemu."""
    arms: dict[int, int] = defaultdict(int)
    widths: dict[int, list[float]] = defaultdict(list)
    xy: dict[int, tuple[float, float]] = {}
    for r in roads:
        if r.paved_alley or r.cls == "service":
            continue
        for i, n in enumerate(r.nodes):
            arms[n] += 1 if i in (0, len(r.nodes) - 1) else 2
            widths[n].append(r.width)
            xy[n] = r.pts[i]
    discs = [Point(xy[n]).buffer(max(widths[n]) / 2 + 3.0, quad_segs=6) for n, k in arms.items() if k >= 3]
    return unary_union(discs)


def parking_lots(roads: list[Road], buildings: BaseGeometry, area: Polygon) -> list[Polygon]:
    """Sela di antara lorong parkir yang berjajar.

    OSM menggambar tiap lorong sebagai jalan `service`. Bila selanya dibiarkan,
    tiap lorong mendapat kerb sendiri dan lahan parkir menjadi hamparan kerb.
    """
    lanes = unary_union([r.line().buffer(r.width / 2, quad_segs=6) for r in roads if r.cls == "service" and not r.paved_alley and r.line().intersects(area)])
    joined = lanes.buffer(LOT_GAP / 2, quad_segs=6).buffer(-LOT_GAP / 2 + 0.01, quad_segs=6)
    near = lanes.buffer(0.06)
    others = unary_union([r.line().buffer(r.width / 2 + max(r.sidewalk, 0.5)) for r in roads if r.cls != "service" and r.line().intersects(area)])
    gaps = polygons(joined.difference(lanes).difference(buildings).difference(others))
    return [p for p in gaps if p.area > 0.4 and p.exterior.intersection(near).length > p.exterior.length * 0.66]


def frontage_clear(roads: list[Road], main_road: BaseGeometry, models: BaseGeometry) -> BaseGeometry:
    """Ruang di tepi jalan utama yang tidak boleh ditempati gedung: aspal dan trotoar tersempitnya.

    Denah OSM dan lebar aspal sama-sama taksiran, jadi di beberapa jalan gedung
    menempel ke kerb. `build_buildings` menambah 0,5 m sendiri.
    """
    walks = [r.line().buffer(r.width / 2 + min(r.sidewalk, size("sidewalkMin")) - 0.5, cap_style="flat", quad_segs=6) for r in roads if r.main and r.name and r.sidewalk and not r.link and not r.bridge]
    return unary_union([main_road, unary_union(walks).difference(models.buffer(MODEL_GAP))])


def build_surfaces(osm: OsmData, roads: list[Road], buildings: BaseGeometry, area: Polygon, cfg: dict) -> Surfaces:
    asphalt_parts, paving_parts, main_parts, walk_parts = [], [], [], []
    for r in roads:
        line = r.line()
        if not line.intersects(area):
            continue
        strip = line.buffer(r.width / 2, cap_style="round" if not r.main else "flat", join_style="round", quad_segs=6)
        if r.main:
            # Tutup celah kecil di sambungan antar way tanpa memperpanjang ujung buntu.
            strip = unary_union([strip, line.buffer(r.width / 2 - 0.05, quad_segs=6)]) if len(r.nodes) > 1 else strip
            main_parts.append(strip)
        (paving_parts if r.paved_alley else asphalt_parts).append(strip)
        if r.sidewalk and not r.paved_alley:
            walk_parts.append(line.buffer(r.width / 2 + r.sidewalk, cap_style="flat", quad_segs=6))
    junctions = junction_area(roads)
    lots = parking_lots(roads, buildings, area)
    asphalt = unary_union(asphalt_parts + [p.buffer(0.03) for p in lots])
    # Radius sudut hanya diterapkan dekat simpang supaya median sempit tetap ada.
    fillet = asphalt.buffer(FILLET_RADIUS, quad_segs=6).buffer(-FILLET_RADIUS, quad_segs=6)
    asphalt = unary_union([asphalt, fillet.intersection(junctions.buffer(FILLET_RADIUS))])
    asphalt = asphalt.buffer(SLIVER).buffer(-SLIVER)
    main_road = unary_union(main_parts).union(fillet.intersection(junctions))
    asphalt = clean(asphalt.intersection(area))
    water = water_area(osm, area)
    paving = clean(unary_union(paving_parts).intersection(area).difference(asphalt).difference(buildings).difference(water))
    solid = unary_union([asphalt, paving])
    water = clean(water.difference(solid.buffer(0.6, join_style="mitre")))
    sidewalk = clean(unary_union(walk_parts).intersection(area).difference(solid).difference(water))
    rest = area.difference(unary_union([solid, water, sidewalk]))
    # Taman dari OSM ditambah pulau jalan kecil yang dikelilingi aspal.
    kerb_index = STRtree(polygons(asphalt.buffer(0.2)))
    islands = []
    for p in polygons(rest):
        if p.area < 900:
            near = [kerb_index.geometries[i] for i in kerb_index.query(p.exterior, predicate="intersects")]
            if near and sum(p.exterior.intersection(g).length for g in near) > p.exterior.length * 0.6:
                islands.append(p)
    parks = unary_union([green_area(osm), *islands])
    green = clean(rest.intersection(parks), tol=0.02, min_area=0.5)
    ground = clean(rest.difference(green), tol=0.02, min_area=0.2)
    barrier = water.boundary.difference(area.boundary.buffer(0.5))
    return Surfaces(asphalt, paving, sidewalk, ground, green, water, junctions, main_road, barrier, islands, lots)
