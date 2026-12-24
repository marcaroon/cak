"""Kampung dan gang: rumah pengisi, teras, pagar, dan isi gang.

Denah OSM di kampung Surabaya renggang, padahal rumah aslinya berhimpitan. Berkas
ini menutup celahnya dengan aturan umum dan acakan tetap. Letak tiap rumah pengisi
dan perabotnya karangan yang wajar, bukan survei. Tidak ada daftar gang: wilayah
baru ikut terisi dengan sendirinya.
"""
from __future__ import annotations

import math
import re
from collections import defaultdict
from dataclasses import dataclass, field

import numpy as np
import shapely
from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon
from shapely.geometry.base import BaseGeometry
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
from shapely.prepared import prep

from .buildings import CIVIC, HOUSE, LANDMARK, MALL, OFFICE, Building, _pitched_roof, stable_hash
from .osm import OsmData
from .parks import park_shapes
from .props import (BANANA, CAGE, CHAIRS, DRUMS, GATEWAY, GRAVES, HUMP, KAMLING, LAUNDRY, ALLEY_POLE, PRAYER, SHADE,
                    STALL)
from .roads import Road, parse_float
from .surfaces import Surfaces, clean, polygons, tile_index
from .yards import BARS, HEDGE, WALL, ZINC

# Jenis ruas; lanjutan nomor pagar di yards.py, dipakai juga oleh FENCE di src/game/world/layers.ts.
DRAIN, PORCH, CANOPY, PLANTS, SCREEN, CABLE, PAINT = range(4, 11)
# Watak kampung.
OLD, DENSE, ESTATE = range(3)

GRAND = (OFFICE, MALL, CIVIC, LANDMARK)
STEP = 0.5
REACH = 15.0
# Petak permukaan untuk kueri. Kecil, karena irisan sinar dengan poligon besar lambat.
TILE = 16.0
# Kampung tua Surabaya tumbuh di tepi Kali Mas; di luar jarak ini kampungnya lebih muda dan padat.
OLD_FROM_RIVER = 350.0
# Denah rata-rata sebesar ini berarti rumah perumahan berhalaman, bukan kampung.
ESTATE_AREA = 135.0

# Tiap watak: lebar persil, jarak muka rumah ke tepi gang (rapat dan berteras), peluang berteras, kedalaman rumah, peluang dua lantai.
LOTS = {
    OLD: ((5.0, 8.2), (0.7, 1.15), (1.6, 2.9), 0.52, (7.5, 12.5), 0.2),
    DENSE: ((3.6, 6.2), (0.6, 1.1), (1.5, 2.2), 0.34, (6.0, 10.5), 0.46),
    ESTATE: ((7.5, 12.0), (1.6, 2.4), (3.0, 4.6), 0.8, (8.5, 13.0), 0.45),
}
MIN_LOT = 2.6
MIN_DEPTH = 3.0


@dataclass
class Lane:
    key: str
    name: str
    line: LineString
    half: float  # setengah lebar lajur termasuk trotoarnya
    paved: bool  # gang berpaving atau jalan setapak, bukan aspal
    foot: bool = False
    character: int = DENSE
    nodes: tuple = ()


@dataclass
class Alleys:
    houses: list = field(default_factory=list)
    fences: list = field(default_factory=list)
    furniture: list = field(default_factory=list)
    trees: list = field(default_factory=list)
    parked: list = field(default_factory=list)
    stats: dict = field(default_factory=dict)


class Crowd:
    """Bentuk-bentuk yang sudah menempati tanah, dicari lewat petak 8 m."""

    def __init__(self) -> None:
        self.cells: dict[tuple[int, int], list[BaseGeometry]] = defaultdict(list)

    def _keys(self, g: BaseGeometry):
        x0, z0, x1, z1 = g.bounds
        for i in range(int(x0 // 8), int(x1 // 8) + 1):
            for j in range(int(z0 // 8), int(z1 // 8) + 1):
                yield i, j

    def add(self, g: BaseGeometry) -> None:
        for k in self._keys(g):
            self.cells[k].append(g)

    def over(self, g: BaseGeometry) -> list[BaseGeometry]:
        """Bentuk yang tersentuh `g`, masing-masing sekali."""
        return list({id(o): o for k in self._keys(g) for o in self.cells.get(k, ()) if o.intersects(g)}.values())

    def hits(self, g: BaseGeometry) -> bool:
        return not g.is_empty and any(o.intersects(g) for k in self._keys(g) for o in self.cells.get(k, ()))


def gate_name(road: str) -> str:
    """Nama di gapura: "Jalan Peneleh VII" menjadi "PENELEH GANG VII"."""
    text = re.sub(r"^(Jalan|Jl\.?|Gang|Gg\.?)\s+", "", road.strip())
    parts = text.split()
    if len(parts) > 1 and re.fullmatch(r"[IVXL]+(-?[A-Z])?|\d+[A-Za-z]?", parts[-1]) and "Gang" not in parts:
        parts.insert(-1, "Gang")
    return " ".join(parts).upper()


def find_lanes(data: OsmData, roads: list[Road], surf: Surfaces, built: list[Building], boundary: Polygon, cfg: dict) -> list[Lane]:
    """Gang, jalan kecil, dan jalan setapak di antara rumah, beserta wataknya."""
    near = boundary.buffer(12)
    houses = [b.ring for b in built if b.style == HOUSE and not b.min_height]
    house_tree = STRtree(houses)
    areas = np.array([h.area for h in houses])
    river = unary_union([p for p in polygons(surf.water) if p.area > 2500])
    named = cfg.get("alleys", {}).get("characters", {})
    lanes: list[Lane] = []
    for r in roads:
        if r.main or r.link or r.bridge or r.cls not in ("living_street", "residential", "unclassified") or not r.line().intersects(near):
            continue
        side = 0.0 if r.paved_alley else r.sidewalk
        lanes.append(Lane(f"a{r.way}", r.name, r.line(), r.width / 2 + side, r.paved_alley, nodes=(r.nodes[0], r.nodes[-1])))
    streets = unary_union([r.line().buffer(r.width / 2 + 4) for r in roads if r.main])
    # Jalan setapak taman sudah dipotong dari rumputnya, jadi batas tamannya ikut dihitung.
    green = prep(unary_union([surf.green, *(shape for *_, shape in park_shapes(data, cfg))]).buffer(0.5))
    for wid, w in sorted(data.ways.items()):
        t = w["tags"]
        if t.get("highway") not in ("footway", "path", "steps") or t.get("footway") in ("sidewalk", "crossing") or any(t.get(k) not in (None, "no", "0") for k in ("bridge", "tunnel", "indoor", "layer", "area")):
            continue
        line = LineString(data.coords(wid)) if len(w["nodes"]) > 1 else None
        if line is None or line.length < 10 or not line.intersects(near) or green.intersects(line.interpolate(0.5, normalized=True)):
            continue
        line = max(polygons_or_lines(line.difference(streets)), key=lambda g: g.length, default=None)
        # Jalan setapak hanya dianggap gang bila memang diapit rumah.
        if line is None or line.length < 10 or len(house_tree.query(line.buffer(9), predicate="intersects")) < line.length / 14:
            continue
        lanes.append(Lane(f"f{wid}", t.get("name", ""), line, min(1.4, (parse_float(t.get("width")) or 1.6) / 2), True, True))
    for lane in lanes:
        around = house_tree.query(lane.line.buffer(lane.half + 16), predicate="intersects")
        typical = float(np.median(areas[around])) if len(around) else 80.0
        if named.get(lane.name) is not None:
            lane.character = {"old": OLD, "dense": DENSE, "estate": ESTATE}[named[lane.name]]
        elif typical > ESTATE_AREA:
            lane.character = ESTATE
        elif not river.is_empty and river.distance(lane.line) < OLD_FROM_RIVER:
            lane.character = OLD
    return lanes


def polygons_or_lines(g: BaseGeometry) -> list:
    if g.is_empty:
        return []
    if isinstance(g, LineString):
        return [g]
    return [p for part in getattr(g, "geoms", []) for p in polygons_or_lines(part)]


def _stations(line: LineString):
    """Titik tiap STEP meter di garis, beserta arah satuannya."""
    s = np.arange(STEP / 2, line.length, STEP)
    p = shapely.get_coordinates(shapely.line_interpolate_point(line, s))
    a = shapely.get_coordinates(shapely.line_interpolate_point(line, np.maximum(0, s - 0.7)))
    b = shapely.get_coordinates(shapely.line_interpolate_point(line, np.minimum(line.length, s + 0.7)))
    t = (b - a) / np.maximum(np.linalg.norm(b - a, axis=1, keepdims=True), 1e-6)
    return s, p, t


def _ahead(p: np.ndarray, n: np.ndarray, reach: float, tree: STRtree) -> tuple[np.ndarray, np.ndarray]:
    """Jarak ke bentuk pertama di depan tiap titik, dan nomor bentuknya (-1 bila tidak ada)."""
    best, who = np.full(len(p), reach), np.full(len(p), -1)
    if not len(p) or not len(tree.geometries):
        return best, who
    rays = shapely.linestrings(np.stack([p, p + n * reach], axis=1))
    i, j = tree.query(rays, predicate="intersects")
    if len(i):
        d = shapely.distance(shapely.points(p[i]), shapely.intersection(rays[i], tree.geometries[j]))
        for k in np.argsort(-d):
            best[i[k]], who[i[k]] = d[k], j[k]
    return best, who


def _runs(mask: np.ndarray):
    """Pasangan (awal, akhir) deretan yang benar berurutan."""
    start = None
    for i, on in enumerate([*mask, False]):
        if on and start is None:
            start = i
        elif not on and start is not None:
            yield start, i
            start = None


def _tiles(g: BaseGeometry) -> STRtree:
    return STRtree([]) if g.is_empty else tile_index(g, TILE)


class Builder:
    def __init__(self, data: OsmData, roads: list[Road], surf: Surfaces, built: list[Building], boundary: Polygon, forecourt: BaseGeometry, yards, occupied: list, cfg: dict) -> None:
        self.data, self.roads, self.surf, self.built, self.cfg = data, roads, surf, built, cfg
        self.boundary = boundary
        self.inside = prep(boundary.buffer(-4))
        self.out = Alleys()
        self.lanes = find_lanes(data, roads, surf, built, boundary, cfg)
        self.solid = [b for b in built if b.min_height < 3]
        self.solid_tree = STRtree([b.ring for b in self.solid])
        street = unary_union([surf.asphalt, surf.paving, surf.sidewalk])
        self.street = _tiles(street)
        self.asphalt = _tiles(surf.asphalt)
        paths = [lane.line.buffer(lane.half, cap_style="flat") for lane in self.lanes if lane.foot]
        self.walkable = STRtree([*self.street.geometries, *paths])
        # Yang tidak boleh ditempati rumah pengisi: jalan, air, taman, pelataran toko, pagar, dan pohon.
        blocked = [*self.street.geometries, *paths, *_tiles(surf.water.buffer(1.5)).geometries]
        blocked += [*_tiles(surf.green).geometries, *_tiles(forecourt).geometries]
        self.crowd = Crowd()
        for f in yards.fences:
            g = LineString([(f[2], f[3]), (f[4], f[5])]).buffer(0.12)
            blocked.append(g)
            self.crowd.add(g)
        for x, z in [*occupied, *((i[0], i[1]) for i in (*yards.furniture, *yards.trees)), *((p[1], p[2]) for p in yards.parked)]:
            g = Point(x, z).buffer(0.5, quad_segs=3)
            blocked.append(g)
            self.crowd.add(g)
        self.filled = Crowd()
        self.graveyards = self._graveyards()
        blocked += [g.buffer(0.4) for g in self.graveyards]
        self.blocked = STRtree(blocked)
        self.aprons: list[Polygon] = []
        self.posts: list[tuple[float, float]] = []  # pos kamling yang sudah berdiri

    # ------------------------------------------------------------ alat bantu
    def _touches(self, tree: STRtree, g: BaseGeometry) -> bool:
        return len(tree.query(g, predicate="intersects")) > 0

    def _fence(self, kind: int, tone: float, a, b, *extra) -> None:
        self.out.fences.append([kind, round(tone, 3), *(round(float(v), 2) for v in (*a, *b)), *extra])

    def _put(self, x: float, z: float, ang: float, kind: int, *extra) -> None:
        self.out.furniture.append([round(float(x), 2), round(float(z), 2), round(ang, 3), kind, *extra])

    @staticmethod
    def _apart(spots: list, p, least: float) -> bool:
        return all(math.hypot(p[0] - x, p[1] - z) >= least for x, z in spots)

    def _open(self, g: BaseGeometry, gap: float = 0.0) -> bool:
        """Belum ada tembok, benda, atau jalan di bentuk ini."""
        wide = g.buffer(gap) if gap else g
        return not self._touches(self.solid_tree, wide) and not self.crowd.hits(g)

    # ------------------------------------------------------------ rumah pengisi
    def fill(self) -> None:
        """Deretkan rumah di ruang kosong kedua sisi gang."""
        houses: list[Building] = []
        grand = STRtree([b.ring for b in self.solid if b.style in GRAND])
        for lane in self.lanes:
            s, p, t = _stations(lane.line)
            if len(s) < 6:
                continue
            within = shapely.contains_xy(self.boundary.buffer(8), p[:, 0], p[:, 1])
            for side in (1, -1):
                n = np.stack([-t[:, 1], t[:, 0]], axis=1) * side
                edge = p + n * (lane.half + 0.06)
                own = STRtree([h.ring for h in houses]) if houses else STRtree([])
                room = np.minimum.reduce([_ahead(edge, n, REACH, tree)[0] for tree in (self.solid_tree, self.blocked, own)])
                room[~within] = 0
                # Di depan sekolah, kantor, dan masjid cukup tembok; jangan menutupi mukanya dengan rumah.
                far, _ = _ahead(edge, n, 34.0, grand)
                near, _ = _ahead(edge, n, 34.0, STRtree([b.ring for b in self.solid if b.style not in GRAND]))
                room[(far < 33.9) & (far < near)] = 0
                houses += self._row(lane, side, s, edge, n, room)
        self.out.houses = houses

    def _row(self, lane: Lane, side: int, s, edge, n, room) -> list[Building]:
        widths, tight, deep, porch, depths, upper = LOTS[lane.character]
        made: list[Building] = []
        ready = room >= MIN_DEPTH + tight[0]
        i = 0
        while i < len(s):
            if not ready[i]:
                i += 1
                continue
            end = i
            while end < len(s) and ready[end]:
                end += 1
            key = f"{lane.key}{'r' if side > 0 else 'l'}{int(s[i] * 10)}"
            h = [stable_hash(f"{key}/{k}") for k in range(6)]
            # Sesekali persil dibiarkan kosong: kebun kecil atau pos kamling.
            if 0.955 < h[5] and end - i > 9 and s[i] > 8:
                i += 8
                continue
            want = widths[0] + (widths[1] - widths[0]) * h[0]
            placed = None
            for w in (want, want * 0.72, 3.4, MIN_LOT):
                j = i + max(4, round(w / STEP))
                if j > end:
                    j = end
                # Sisa yang terlalu sempit untuk rumah lain digabung saja.
                if 0 < (end - j) * STEP < MIN_LOT and (end - i) * STEP < widths[1] * 1.35:
                    j = end
                if (j - i) * STEP < MIN_LOT - 0.3:
                    break
                free = float(room[i:j].min())
                setback = deep[0] + (deep[1] - deep[0]) * h[2] if h[1] < porch and free > MIN_DEPTH + deep[1] + 1.5 else tight[0] + (tight[1] - tight[0]) * h[2]
                depth = min(free - 0.12, setback + depths[0] + (depths[1] - depths[0]) * h[3])
                if depth - setback < MIN_DEPTH - 0.4:
                    continue
                ring = self._lot(edge, n, i, j, setback, depth)
                if ring is not None:
                    placed = self._house(key, ring, lane.character, h, upper)
                    break
            if placed:
                made.append(placed)
                self.filled.add(placed.ring)
                i = j
            else:
                i += 1
        return made

    def _lot(self, edge, n, i: int, j: int, setback: float, depth: float) -> Polygon | None:
        """Denah satu rumah; bagian yang menyentuh tetangganya dipotong."""
        t0, t1 = edge[i] - edge[min(i + 1, len(edge) - 1)], edge[j - 1] - edge[max(j - 2, 0)]
        a, b = edge[i] + t0 * 0.48, edge[j - 1] + t1 * 0.48
        ring = Polygon([a + n[i] * setback, b + n[j - 1] * setback, b + n[j - 1] * depth, a + n[i] * depth])
        if not ring.is_valid or ring.area < 8:
            return None
        near = [self.solid_tree.geometries[k].buffer(0.05, join_style="mitre") for k in self.solid_tree.query(ring, predicate="intersects")]
        near += [g.buffer(0.03, join_style="mitre") for g in self.filled.over(ring)]
        near += [self.blocked.geometries[k].buffer(0.45) for k in self.blocked.query(ring.buffer(0.4), predicate="intersects")]
        full = ring.area
        if near:
            left = polygons(ring.difference(unary_union(near)).buffer(-0.4, join_style="mitre").buffer(0.4, join_style="mitre"))
            ring = max(left, key=lambda g: g.area, default=None)
            if ring is None or ring.area < max(8.0, full * 0.6) or len(ring.interiors):
                return None
            ring = ring.simplify(0.12)
        return orient(ring, -1.0) if ring.is_valid and isinstance(ring, Polygon) else None

    def _house(self, key: str, ring: Polygon, character: int, h: list[float], upper: float) -> Building:
        area = ring.area
        levels = 1 if area < 14 else 3 if character == DENSE and h[4] < 0.05 else 2 if h[4] < upper else 1
        height = levels * (3.45 if character == OLD else 3.05) + 0.35 + h[0] * 0.7
        return Building(key, ring, round(height, 2), 0.0, "infill", levels, HOUSE, round(stable_hash(key), 4), "", [], _pitched_roof(ring) if levels <= 2 else None)

    # ------------------------------------------------------------ muka rumah
    def fronts(self) -> None:
        """Tandai sisi rumah yang menghadap gang, lalu beri teras, kanopi, atau pagar."""
        self.solid = [*self.solid, *self.out.houses]
        rings = [b.ring for b in self.solid]
        self.solid_tree = STRtree(rings)
        lane_tree = STRtree([lane.line for lane in self.lanes])
        halves = [lane.half for lane in self.lanes]
        self.prayers: list[tuple[float, float]] = []
        counts = defaultdict(int)
        for b in self.solid:
            if b.style != HOUSE or b.min_height or b.front:
                continue
            pts = list(b.ring.exterior.coords)
            found = []
            for i in range(len(pts) - 1):
                (ax, az), (bx, bz) = pts[i], pts[i + 1]
                length = math.hypot(bx - ax, bz - az)
                if length < 1.7:
                    continue
                nx, nz = -(bz - az) / length, (bx - ax) / length
                mx, mz = (ax + bx) / 2 + nx * 0.08, (az + bz) / 2 + nz * 0.08
                probe = Point(mx + nx * 1.6, mz + nz * 1.6)
                k = int(lane_tree.nearest(probe))
                line = lane_tree.geometries[k]
                gap = line.distance(Point(mx, mz)) - halves[k]
                if gap > 7.5:
                    continue
                q = line.interpolate(line.project(Point(mx, mz)))
                away = math.hypot(q.x - mx, q.y - mz)
                if away > 0.05 and ((q.x - mx) * nx + (q.y - mz) * nz) / away < 0.72:
                    continue
                sight = LineString([(mx, mz), (mx + nx * max(0.1, gap), mz + nz * max(0.1, gap))])
                if self._touches(self.solid_tree, sight):
                    continue
                ends = [line.distance(Point(x, z)) - halves[k] for x, z in ((ax, az), (bx, bz))]
                found.append((min(gap, *ends) - length * 0.12, i, k, length, min(gap, *ends), (nx, nz)))
            if not found:
                continue
            found.sort()
            _, i, k, length, gap, normal = found[0]
            lane = self.lanes[k]
            h = [stable_hash(f"{b.id}/muka/{j}") for j in range(6)]
            door = 0.18 + 0.64 * h[0] if length > 3 else 0.5
            b.alley = [lane.character, i, round(door * 100), *(f[1] for f in found[1:])]
            counts["muka"] += 1
            self._dress(b, lane, pts[i], pts[i + 1], normal, length, gap, door, h, counts)
        self.out.stats["fronts"] = counts["muka"]
        self.out.stats["porches"] = counts["teras"]
        self.out.stats["stalls"] = counts["warung"]
        self.out.stats["prayerHouses"] = counts["musala"]

    def _dress(self, b: Building, lane: Lane, a, c, n, length, gap, door, h, counts) -> None:
        if not self.inside.contains(Point(a)) or not self.inside.contains(Point(c)):
            return
        t = ((c[0] - a[0]) / length, (c[1] - a[1]) / length)
        at = lambda u, d: (a[0] + t[0] * u + n[0] * d, a[1] + t[1] * u + n[1] * d)  # noqa: E731
        ang = math.atan2(n[1], n[0])
        if gap > 0.5:
            self.aprons.append(Polygon([at(-0.1, -0.1), at(length + 0.1, -0.1), at(length + 0.1, gap + 0.3), at(-0.1, gap + 0.3)]))
        cap = {OLD: 2.5, DENSE: 1.8, ESTATE: 3.2}[lane.character]
        deep = min(gap - 0.4, cap)
        chance = {OLD: 0.9, DENSE: 0.75, ESTATE: 0.92}[lane.character]
        if deep >= 0.95 and h[1] < chance:
            # Rumah yang sangat panjang berteras di sekitar pintunya saja.
            u0, u1 = 0.06, length - 0.06
            if length > 9:
                mid = min(max(length * door, 3.6), length - 3.6)
                u0, u1 = mid - 3.5, mid + 3.5
            shape = Polygon([at(u0, 0.03), at(u1, 0.03), at(u1, deep), at(u0, deep)])
            if self._clear_strip(shape):
                self._fence(PORCH, h[2], at(u0, 0.05), at(u1, 0.05), round(deep * 100), round((length * door - u0) / (u1 - u0) * 100), lane.character)
                self.crowd.add(shape)
                counts["teras"] += 1
                # Motor yang dimasukkan ke teras, sejajar tembok di seberang pintunya.
                room = (u0, length * door - 0.75) if door > 0.5 else (length * door + 0.75, u1)
                if deep > 1.45 and room[1] - room[0] > 2.05 and h[5] < 0.5:
                    x, z = at((room[0] + room[1]) / 2, 0.62)
                    self.out.parked.append(["motor", round(x, 2), round(z, 2), round(math.atan2(t[1], t[0]) + (0 if h[5] < 0.25 else math.pi), 3)])
                if gap - deep > 1.5:
                    self._front_fence(at, length, gap - 0.25, door, h, lane)
                return
        # Jalan masuk ke pintu jangan tertutup pot atau motor.
        self.crowd.add(Polygon([at(length * door - 0.45, 0.02), at(length * door + 0.45, 0.02), at(length * door + 0.45, 0.8), at(length * door - 0.45, 0.8)]))
        if gap > 2.6:
            self._front_fence(at, length, gap - 0.25, door, h, lane)
        if gap > 0.55 and 3.6 < length < 9.5 and lane.name and lane.line.length > 60 and h[3] > 0.8 and self._apart(self.prayers, at(length / 2, 0), 190):
            front = Polygon([at(0.1, 0.02), at(length - 0.1, 0.02), at(length - 0.1, 0.3), at(0.1, 0.3)])
            if self._clear_strip(front):
                self._put(*at(length / 2, 0.14), ang, PRAYER, round(length / 2 - 0.1, 2))
                self.prayers.append(at(length / 2, 0))
                counts["musala"] += 1
                return
        # Warung rumahan: jendela rumah yang menjadi toko.
        spot = Point(at(length * (door + 0.5 if door < 0.5 else door - 0.5), 0.36))
        if gap > 0.8 and length > 3.4 and h[3] < 0.13:
            stand = Polygon([at(length * (door + 0.5 if door < 0.5 else door - 0.5) + u, d) for u, d in ((-0.9, 0.04), (0.9, 0.04), (0.9, 0.75), (-0.9, 0.75))])
            if self._clear_strip(stand):
                self._put(spot.x, spot.y, ang, STALL)
                self.crowd.add(stand)
                counts["warung"] += 1
        if gap > -0.05 and h[4] < 0.72:
            out = min(0.6 + h[5] * 0.5, max(0.45, gap + 0.3))
            line = LineString([at(0.1, 0.03), at(length - 0.1, 0.03)])
            if not self._touches(self.solid_tree, line) and not self._touches(self.asphalt, line.buffer(0.05)):
                self._fence(CANOPY, h[2], *line.coords, round(out * 100))

    def _clear_strip(self, g: Polygon) -> bool:
        return not self._touches(self.solid_tree, g.buffer(-0.02)) and not self._touches(self.walkable, g.buffer(-0.02)) and not self.crowd.hits(g.buffer(-0.25))

    def _front_fence(self, at, length: float, d: float, door: float, h, lane: Lane) -> None:
        kind = BARS if h[4] < 0.6 else WALL if h[4] < 0.85 else HEDGE
        gate = min(1.3 if lane.character != ESTATE else 2.6, length * 0.5)
        mid = min(max(length * door, gate / 2 + 0.1), length - gate / 2 - 0.1)
        for u0, u1 in ((0.0, mid - gate / 2), (mid + gate / 2, length)):
            if u1 - u0 < 0.5:
                continue
            line = LineString([at(u0, d), at(u1, d)])
            if self._clear_strip(line.buffer(0.1)):
                self._fence(kind, h[2], *line.coords)
                self.crowd.add(line.buffer(0.12))

    # ------------------------------------------------------------ celah
    def close_gaps(self) -> None:
        """Celah yang tidak muat rumah ditutup tembok, seng, pagar, atau tanaman."""
        total = 0
        for lane in self.lanes:
            s, p, t = _stations(lane.line)
            if len(s) < 4:
                continue
            within = shapely.contains_xy(self.boundary.buffer(-4.5), p[:, 0], p[:, 1])
            for side in (1, -1):
                n = np.stack([-t[:, 1], t[:, 0]], axis=1) * side
                edge = p + n * (lane.half + 0.06)
                wall, who = _ahead(edge, n, 7.0, self.solid_tree)
                road, _ = _ahead(edge, n, 3.2, self.blocked)
                gap = (wall > 5.6) & (road > 1.5) & within
                for i, j in _runs(gap):
                    if (j - i) * STEP < 0.9:
                        continue
                    sides = [min(2.6, max(0.55, wall[k])) for k in (i - 1, j) if 0 <= k < len(s) and wall[k] < 5.6]
                    back = min(sides) if sides else 0.75
                    back = min(back, float(road[i:j].min()) - 0.35)
                    if back < 0.4:
                        continue
                    h = stable_hash(f"{lane.key}/{side}/{i}/celah")
                    front = self.solid[who[i]] if who[i] >= 0 else None
                    open_yard = front is not None and front.style == CIVIC
                    kind = BARS if open_yard or h < 0.24 else HEDGE if h < 0.34 else ZINC if h < 0.44 else SCREEN
                    total += self._stretch(edge, n, t, i, j, back, kind, stable_hash(f"{h}"))
                    self._green(edge, n, i, j, back + 0.5, h)
        self.out.stats["gapFences"] = total

    def _stretch(self, edge, n, t, i: int, j: int, back: float, kind: int, tone: float) -> int:
        knots = list(range(i, j, 9))
        if not knots or knots[-1] != j - 1:
            knots.append(j - 1)
        pts = [edge[k] + n[k] * back for k in knots]
        pts[0] = pts[0] - t[knots[0]] * 0.3
        pts[-1] = pts[-1] + t[knots[-1]] * 0.3
        path = LineString(pts)
        walls = [self.solid_tree.geometries[k].buffer(0.04, join_style="mitre") for k in self.solid_tree.query(path, predicate="intersects")]
        roads = [self.walkable.geometries[k].buffer(0.12) for k in self.walkable.query(path, predicate="intersects")]
        if walls or roads:
            path = path.difference(unary_union([*walls, *roads]))
        made = 0
        for part in polygons_or_lines(path):
            for a, b in zip(part.coords, part.coords[1:]):
                piece = LineString([a, b])
                if piece.length > 0.45 and not self.crowd.hits(piece):
                    self._fence(kind, tone, a, b)
                    self.crowd.add(piece.buffer(0.1))
                    made += 1
        return made

    def _green(self, edge, n, i: int, j: int, back: float, h: float) -> None:
        """Pohon dan pisang di balik tembok, tajuknya terlihat dari gang."""
        for k in range(i + 2, j - 1, 9):
            g = stable_hash(f"{h}/{k}")
            x, z = edge[k] + n[k] * (back + 0.9 + g * 1.2)
            spot = Point(x, z).buffer(0.55, quad_segs=3)
            if g > 0.62 or not self._open(spot, 0.35) or self._touches(self.walkable, spot) or not self.inside.contains(spot):
                continue
            if g < 0.2:
                self._put(x, z, g * 30, BANANA)
            else:
                self.out.trees.append([round(float(x), 2), round(float(z), 2), round(0.36 + g * 0.42, 2), SHADE])
            self.crowd.add(spot)

    # ------------------------------------------------------------ gapura dan perabot gang
    def gateways(self, existing: list) -> None:
        """Nama untuk gapura yang ada, dan gapura baru di mulut gang bernama."""
        spots: list[tuple[float, float]] = []

        alleys = [lane for lane in self.lanes if lane.paved and not lane.foot]
        for item in existing:
            if item[3] != GATEWAY:
                continue
            spots.append((item[0], item[1]))
            lane = min((l for l in alleys if l.name), key=lambda l: l.line.distance(Point(item[0], item[1])), default=None)
            if lane and lane.line.distance(Point(item[0], item[1])) < 1.0:
                item.append(gate_name(lane.name))
        wide: dict[int, list[Road]] = defaultdict(list)
        for r in self.roads:
            for node in r.nodes:
                wide[node].append(r)
        for lane in alleys:
            if not lane.name or lane.line.length < 38 or not 0.95 <= lane.half <= 2.6:
                continue
            for s, node, step in ((0.0, lane.nodes[0], 1), (lane.line.length, lane.nodes[1], -1)):
                stem = _stem(lane.name)
                if not any(r.name != lane.name and (not r.paved_alley or _stem(r.name) != stem and r.width > lane.half * 2 + 0.6) for r in wide[node]):
                    continue
                for d in range(3, 14):
                    p, q = lane.line.interpolate(s + step * d), lane.line.interpolate(s + step * (d + 1))
                    heading = math.atan2(q.y - p.y, q.x - p.x)
                    half = lane.half + 0.3
                    feet = [Point(p.x - math.sin(heading) * half * k, p.y + math.cos(heading) * half * k).buffer(0.3, quad_segs=2) for k in (-1, 1)]
                    if not self.inside.contains(p) or any(math.hypot(p.x - x, p.y - z) < 40 for x, z in spots) or not all(self._open(f) and not self._touches(self.asphalt, f.buffer(0.7)) for f in feet):
                        continue
                    self._put(p.x, p.y, heading + (math.pi if step > 0 else 0), GATEWAY, round(half, 2), gate_name(lane.name))
                    spots.append((p.x, p.y))
                    for f in feet:
                        self.crowd.add(f)
                    break
        self.out.stats["gates"] = len(spots)

    def furnish(self) -> None:
        """Selokan, tiang, pot, motor, kursi, dan jemuran di sela tembok dan lajur jalan kaki."""
        for lane in self.lanes:
            s, p, t = _stations(lane.line)
            if len(s) < 6:
                continue
            within = shapely.contains_xy(self.boundary.buffer(-5), p[:, 0], p[:, 1])
            self._poles(lane, s, p, t, within)
            self._humps(lane, s, p, t, within)
            for side in (1, -1):
                n = np.stack([-t[:, 1], t[:, 0]], axis=1) * side
                edge = p + n * (lane.half + 0.02)
                wall, _ = _ahead(edge, n, 7.0, self.solid_tree)
                if lane.paved and not lane.foot:
                    self._drain(lane, side, edge, n, wall, within)
                self._pavilion(lane, side, s, edge, n, t, wall, within)
                self._line_up(lane, side, s, edge, n, t, wall, within)

    def _drain(self, lane: Lane, side: int, edge, n, wall, within) -> None:
        tone = stable_hash(f"{lane.name or lane.key}/selokan")
        for i, j in _runs((wall > 0.62) & within):
            for k in range(i, j - 2, 10):
                m = min(j - 1, k + 10)
                a, b = edge[k] + n[k] * 0.24, edge[m] + n[m] * 0.24
                strip = LineString([a, b])
                if strip.length < 1 or self._touches(self.solid_tree, strip.buffer(0.2)) or self._touches(self.walkable, strip.buffer(0.05)):
                    continue
                # Sisi bergaris cat menghadap jalan.
                self._fence(DRAIN, tone, *((b, a) if side > 0 else (a, b)))

    def paint(self) -> None:
        """Paving bercat warna-warni, seperti di kampung yang ikut lomba kebersihan."""
        chosen = [l for l in self.lanes if l.paved and not l.foot and l.name and l.half <= 2.1 and l.character != ESTATE and stable_hash(f"{_stem(l.name)}/cat") < 0.42]
        tree = STRtree([l.line for l in self.lanes])
        for lane in chosen:
            # Persimpangan dibiarkan polos supaya dua warna tidak bertumpuk.
            others = [self.lanes[k] for k in tree.query(lane.line.buffer(lane.half + 3), predicate="intersects") if self.lanes[k] is not lane]
            line = lane.line.intersection(self.boundary.buffer(-2)).difference(unary_union([o.line.buffer(o.half + 0.15) for o in others] or [Point(1e6, 1e6)]))
            tone = stable_hash(f"{_stem(lane.name)}/warna")
            for part in polygons_or_lines(line):
                pts = list(part.simplify(0.06).coords)
                if part.length < 4:
                    continue
                turns = [math.atan2(b[1] - a[1], b[0] - a[0]) for a, b in zip(pts, pts[1:])]
                skew = [0.0, *(math.remainder(b - a, math.tau) / 2 for a, b in zip(turns, turns[1:])), 0.0]
                along = 0.0
                for k, (a, b) in enumerate(zip(pts, pts[1:])):
                    length = math.hypot(b[0] - a[0], b[1] - a[1])
                    count = max(1, math.ceil(length / 24))
                    for q in range(count):
                        c0, c1 = ((a[0] + (b[0] - a[0]) * w / count, a[1] + (b[1] - a[1]) * w / count) for w in (q, q + 1))
                        middle = LineString([c0, c1])
                        if not self._touches(self.asphalt, middle.buffer(lane.half)) and not self._touches(self.solid_tree, middle):
                            self._fence(PAINT, tone, c0, c1, round(lane.half * 100) - 2, round(math.degrees(skew[k])) if q == 0 else 0, round(math.degrees(skew[k + 1])) if q == count - 1 else 0, round((along + length * q / count) % 100 * 100))
                    along += length

    def _poles(self, lane: Lane, s, p, t, within) -> None:
        """Tiang ramping di tepi gang; kabelnya menyambung ke tiang berikutnya dan ke rumah."""
        if not lane.paved:
            return
        side = 1 if stable_hash(f"{lane.key}/tiang") < 0.5 else -1
        previous = None
        i = int(6 / STEP)
        while i < len(s):
            n = np.array([-t[i][1], t[i][0]]) * side
            x, z = p[i] + n * (lane.half + 0.2)
            spot = Point(x, z).buffer(0.13, quad_segs=2)
            if not within[i] or not self._open(spot) or self._touches(self.asphalt, spot.buffer(0.3)):
                i += 3
                continue
            self._put(x, z, math.atan2(-n[1], -n[0]), ALLEY_POLE, round(lane.half, 2))
            self.crowd.add(spot)
            span = LineString([previous, (x, z)]) if previous else None
            # Di tikungan kabelnya tidak boleh memotong rumah atau jalan beraspal.
            if span and span.length < 46 and not self._touches(self.solid_tree, span) and not self._touches(self.asphalt, span):
                self._fence(CABLE, stable_hash(f"{lane.key}/{i}/kabel"), previous, (x, z), 580, 580)
            self._drops(float(x), float(z))
            previous = (float(x), float(z))
            i += int(27 / STEP)

    def _drops(self, x: float, z: float) -> None:
        """Sambungan rumah: dari tiang ke tembok terdekat, melendut rendah."""
        spot = Point(x, z)
        made = 0
        for k in sorted(self.solid_tree.query(spot.buffer(11), predicate="intersects"), key=lambda k: self.solid[k].ring.distance(spot)):
            b = self.solid[k]
            if b.style in GRAND or made == 4:
                continue
            q = b.ring.exterior.interpolate(b.ring.exterior.project(Point(x + (made - 1.5) * 1.3, z + (made % 2) * 1.1)))
            line = LineString([(x, z), (q.x + (x - q.x) * 0.03, q.y + (z - q.y) * 0.03)])
            if line.length < 1.0 or self._touches(self.solid_tree, line) or self._touches(self.asphalt, line):
                continue
            self._fence(CABLE, stable_hash(f"{b.id}/kabel"), *line.coords, 560, round(min(b.height - 0.35, 5.2) * 100))
            made += 1

    def _humps(self, lane: Lane, s, p, t, within) -> None:
        """Polisi tidur dengan tanda motor harap dituntun di dekat mulut gang."""
        if not lane.paved or lane.foot or lane.line.length < 48:
            return
        i = int((11 + 6 * stable_hash(f"{lane.key}/polisi")) / STEP)
        for i in (i, len(s) - i):
            for shift in range(0, 12, 2):
                k = min(len(s) - 1, i + shift)
                n = np.array([-t[k][1], t[k][0]])
                x, z = p[k] - n * (lane.half + 0.2)
                spot = Point(x, z).buffer(0.12, quad_segs=2)
                if within[k] and self._open(spot) and not self._touches(self.asphalt, spot.buffer(1.0)):
                    self._put(x, z, math.atan2(n[1], n[0]), HUMP, round(lane.half, 2))
                    self.crowd.add(spot)
                    break

    def _pavilion(self, lane: Lane, side: int, s, edge, n, t, wall, within) -> None:
        """Pos kamling dan musala kecil di ruang yang cukup dalam."""
        if lane.line.length < 60 or lane.character == ESTATE and not lane.paved:
            return
        h = stable_hash(f"{lane.name or lane.key}/{side}/pos")
        if h > 0.5:
            return
        for i in range(12, len(s) - 12, 2):
            if not within[i] or wall[i] < 2.3:
                continue
            x, z = edge[i] + n[i] * 1.25
            u, v = t[i], n[i]
            shape = Polygon([(x + u[0] * a + v[0] * d, z + u[1] * a + v[1] * d) for a, d in ((-1.3, -1.0), (1.3, -1.0), (1.3, 1.0), (-1.3, 1.0))])
            if self._apart(self.posts, (x, z), 110) and self._clear_strip(shape) and not self.crowd.hits(shape):
                self._put(x, z, math.atan2(-v[1], -v[0]), KAMLING)
                self.posts.append((x, z))
                self.crowd.add(shape)
                self.out.stats["kamling"] = self.out.stats.get("kamling", 0) + 1
                return

    def _line_up(self, lane: Lane, side: int, s, edge, n, t, wall, within) -> None:
        """Isi tepi gang satu demi satu: pot, motor, kursi, drum, jemuran, dan sangkar."""
        green, motor = {OLD: (0.52, 0.2), DENSE: (0.4, 0.32), ESTATE: (0.34, 0.12)}[lane.character]
        i = 3
        while i < len(s) - 3:
            h = stable_hash(f"{lane.key}/{side}/{int(s[i] * 2)}/isi")
            g = stable_hash(f"{h}/b")
            if not within[i]:
                i += 4
                continue
            # Jalan setapak dan gang selebar semeter hanya diisi di satu sisi.
            if lane.half < 0.8 and side < 0 and h < 0.7:
                i += 5
                continue
            if h < green:
                size, deep, kind = 1.1 + g * 2.6, 0.46, PLANTS
            elif h < green + motor:
                size, deep, kind = 1.9, 0.68, None
            elif h < green + motor + 0.07:
                size, deep, kind = 1.5, 0.7, CHAIRS
            elif h < green + motor + 0.12:
                size, deep, kind = 1.2, 0.5, DRUMS
            elif h < green + motor + 0.16:
                size, deep, kind = 2.5, 0.75, LAUNDRY
            elif h < green + motor + 0.19:
                size, deep, kind = 0.5, 0.4, CAGE
            else:
                i += 3 + int(g * 5)
                continue
            j = min(len(s) - 1, i + max(1, round(size / STEP)))
            if not self._stand(lane, i, j, edge, n, t, deep, kind, g):
                i += 1
                continue
            i = j + 1 + int(g * 2)

    def _stand(self, lane: Lane, i: int, j: int, edge, n, t, deep: float, kind, g: float) -> bool:
        """Sandarkan satu benda ke tembok atau teras terdekat; lajur jalan kaki tetap bebas."""
        m = (i + j) // 2
        chord = edge[j] - edge[i]
        length = float(np.linalg.norm(chord))
        if length < 0.4:
            return False
        u = chord / length
        v = np.array([-u[1], u[0]])
        if v @ n[m] < 0:
            v = -v
        a, b = edge[i], edge[j]
        # Cari tempat terjauh dari jalan yang masih kosong dan menempel pada sesuatu.
        best = None
        for d in np.arange(-0.12, 3.0, 0.14):
            shape = Polygon([a + v * d, b + v * d, b + v * (d + deep), a + v * (d + deep)])
            if self._touches(self.solid_tree, shape) or self.crowd.hits(shape):
                break
            best = (d, shape)
        if best is None or best[0] > 2.75 or self._touches(self.asphalt, best[1]):
            return False
        d, shape = best
        # Di jalan beraspal trotoarnya dibiarkan kosong.
        if not lane.paved and self._touches(self.street, shape):
            return False
        c = (a + b) / 2 + v * (d + deep / 2)
        toward = math.atan2(-v[1], -v[0])
        if kind == PLANTS:
            p, q = a + v * (d + deep / 2), b + v * (d + deep / 2)
            # Garisnya diarahkan supaya sisi (-dz, dx) menghadap gang.
            ends = (p, q) if -(q - p)[1] * v[0] + (q - p)[0] * v[1] < 0 else (q, p)
            self._fence(PLANTS, g, *ends)
        elif kind is None:
            heading = math.atan2(u[1], u[0]) + (0 if g < 0.5 else math.pi) + (g - 0.5) * 0.16
            self.out.parked.append(["motor", round(float(c[0]), 2), round(float(c[1]), 2), round(heading, 3)])
        else:
            self._put(c[0], c[1], toward, kind)
        self.crowd.add(shape)
        return True

    # ------------------------------------------------------------ makam
    def _graveyards(self) -> list[Polygon]:
        """Pemakaman: dari tag OSM, atau blok tanah kosong luas di tepi jalan bernama Makam."""
        tagged = [Polygon(self.data.coords(wid)).buffer(0) for wid, w in self.data.ways.items()
                  if (w["tags"].get("landuse") == "cemetery" or w["tags"].get("amenity") == "grave_yard") and len(w["nodes"]) > 3 and w["nodes"][0] == w["nodes"][-1]]
        signs = [r.line() for r in self.roads if re.search(r"\b(Makam|Kuburan|Pemakaman)\b", r.name)]
        found = [p for g in tagged for p in polygons(g.intersection(self.surf.ground)) if p.area > 60]
        if signs and not tagged:
            street = unary_union(signs)
            around = street.buffer(260).intersection(self.boundary)
            near = [self.solid_tree.geometries[k] for k in self.solid_tree.query(around, predicate="intersects")]
            left = around.intersection(self.surf.ground).difference(unary_union(near).buffer(5, quad_segs=2)).buffer(-11, quad_segs=2).buffer(10, quad_segs=2)
            blocks = [p for p in polygons(left) if p.area > 6000 and p.distance(street) < 20]
            found += sorted(blocks, key=lambda p: -p.area)[:1]
        return [p.simplify(0.6) for p in found]

    def bury(self) -> None:
        """Tembok keliling, gerbang, nisan berjajar, dan pohon peneduh di pemakaman."""
        graves = 0
        for yard in self.graveyards:
            ring = yard.exterior
            entry = min((lane.line for lane in self.lanes), key=lambda l: l.distance(yard), default=None)
            gate = ring.interpolate(ring.project(entry.interpolate(entry.project(yard.centroid)))) if entry else None
            tone = stable_hash(f"makam{yard.centroid.x:.0f}")
            colonial = any(r.name in self.cfg.get("alleys", {}).get("colonialCemeteries", ()) and r.line().distance(yard) < 30 for r in self.roads)
            for a, b in zip(ring.coords, ring.coords[1:]):
                part = LineString([a, b])
                if gate is not None:
                    part = part.difference(gate.buffer(2.2))
                for piece in polygons_or_lines(part):
                    for k in range(max(1, math.ceil(piece.length / 14))):
                        c0, c1 = (piece.interpolate(min(1, (k + q) / max(1, math.ceil(piece.length / 14))), normalized=True) for q in (0, 1))
                        line = LineString([c0, c1])
                        if line.length > 0.5 and not self._touches(self.solid_tree, line.buffer(0.1)) and not self._touches(self.walkable, line) and self.inside.contains(line):
                            self._fence(BARS if stable_hash(f"{tone}/{k}/{a[0]:.0f}") < 0.45 else WALL, tone, *line.coords)
                            self.crowd.add(line.buffer(0.12))
            box = yard.minimum_rotated_rectangle
            q = np.array(box.exterior.coords)
            ang = math.atan2(q[1][1] - q[0][1], q[1][0] - q[0][0])
            (ux, uz), (vx, vz) = (math.cos(ang), math.sin(ang)), (-math.sin(ang), math.cos(ang))
            c, room = yard.centroid, prep(yard.buffer(-3.2))
            reach = int(math.hypot(box.bounds[2] - box.bounds[0], box.bounds[3] - box.bounds[1]) / 10) + 1
            for i in range(-reach, reach + 1):
                for j in range(-reach, reach + 1):
                    h = stable_hash(f"{tone}/{i}/{j}")
                    x, z = c.x + ux * i * 6.4 + vx * j * 5.2, c.y + uz * i * 6.4 + vz * j * 5.2
                    spot = Point(x, z)
                    # Lorong di tiap baris kelima; bagian dalam yang jauh dari tembok lebih jarang.
                    if j % 5 == 0 or not room.contains(spot) or not self.inside.contains(spot) or h > (0.86 if ring.distance(spot) < 38 else 0.4):
                        continue
                    if h < 0.07:
                        self.out.trees.append([round(x, 2), round(z, 2), round(0.62 + h * 5, 2), SHADE])
                    else:
                        self._put(x, z, ang + (h - 0.5) * 0.08, GRAVES, 1 if colonial else 0)
                        graves += 1
        self.out.stats["graves"] = graves

    # ------------------------------------------------------------ permukaan
    def pave(self, forecourt: BaseGeometry) -> BaseGeometry:
        """Semen di antara lajur gang dan muka rumah, serta rumput di pemakaman."""
        surf = self.surf
        strips = [lane.line.buffer(lane.half + (0.0 if lane.foot else 0.85), cap_style="flat", quad_segs=2) for lane in self.lanes if lane.paved]
        near = unary_union([*strips, *self.aprons]).intersection(surf.ground).difference(unary_union(self.graveyards) if self.graveyards else Polygon())
        yard = clean(near, tol=0.06, min_area=0.6)
        surf.ground = clean(surf.ground.difference(yard), tol=0.02, min_area=0.1)
        if self.graveyards:
            grass = clean(unary_union(self.graveyards).intersection(surf.ground), tol=0.02, min_area=1)
            surf.ground = clean(surf.ground.difference(grass), tol=0.02, min_area=0.1)
            surf.green = unary_union([surf.green, grass])
        return unary_union([forecourt, yard])


def _stem(name: str) -> str:
    """Nama kampung tanpa nomor gang."""
    return re.sub(r"\s+([IVXL]+(-?[A-Z])?|\d+[A-Za-z]?)$", "", name)


def obstacles(lanes: list[Lane], out: Alleys) -> list[tuple[str, int]]:
    """Isi kampung yang berdiri di jalur jalan gang: 1,2 m di tengah harus selalu bebas untuk motor dan orang."""
    # Kanopi dan kabel ada di atas kepala; selokan dan cat rata dengan jalan; gapura dan polisi tidur memang melintang.
    solid = [("houses", k, h.ring) for k, h in enumerate(out.houses)]
    solid += [("fences", k, LineString([(f[2], f[3]), (f[4], f[5])])) for k, f in enumerate(out.fences) if f[0] not in (DRAIN, CANOPY, CABLE, PAINT)]
    solid += [("furniture", k, Point(i[0], i[1]).buffer(0.15)) for k, i in enumerate(out.furniture) if i[3] not in (GATEWAY, HUMP)]
    solid += [("parked", k, Point(m[1], m[2]).buffer(0.32)) for k, m in enumerate(out.parked)]
    tree = STRtree([g for *_, g in solid])
    hits = {int(k) for l in lanes for k in tree.query(l.line.buffer(min(0.6, l.half * 0.7)), predicate="intersects")}
    return [solid[k][:2] for k in sorted(hits)]


def clear_lanes(lanes: list[Lane], out: Alleys) -> int:
    """Buang barang di tepi satu gang yang ternyata menghalangi gang lain di persimpangan."""
    gone = [h for h in obstacles(lanes, out) if h[0] != "houses"]
    for kind in ("fences", "furniture", "parked"):
        drop = {k for name, k in gone if name == kind}
        setattr(out, kind, [v for k, v in enumerate(getattr(out, kind)) if k not in drop])
    return len(gone)


def build_alleys(data: OsmData, roads: list[Road], surf: Surfaces, built: list[Building], boundary: Polygon, forecourt: BaseGeometry, yards, occupied: list, cfg: dict) -> tuple[Alleys, BaseGeometry]:
    """Isi kampung. Rumah pengisi ditambahkan ke `built`, dan pelataran yang baru dikembalikan."""
    b = Builder(data, roads, surf, built, boundary, forecourt, yards, occupied, cfg)
    b.gateways(yards.furniture)
    b.fill()
    b.fronts()
    b.close_gaps()
    b.paint()
    b.furnish()
    b.bury()
    built += b.out.houses
    out = b.out
    cleared = clear_lanes(b.lanes, out)
    blocked = obstacles(b.lanes, out)
    out.stats = {"laneObstacles": len(blocked), "laneObstacleSamples": blocked[:6], "laneCleared": cleared, "lanes": len(b.lanes), "laneKm": round(sum(l.line.length for l in b.lanes) / 1000, 2),
                 "characters": {n: sum(1 for l in b.lanes if l.character == k) for n, k in (("old", OLD), ("dense", DENSE), ("estate", ESTATE))},
                 "infillHouses": len(out.houses), "motorcycles": len(out.parked), "items": len(out.furniture), "strips": len(out.fences), **out.stats}
    return out, b.pave(forecourt)
