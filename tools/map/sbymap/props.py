"""Properti tepi jalan: pohon, lampu, papan nama. Posisi dibuat aturan, bukan survei."""
from __future__ import annotations

import math
from collections import defaultdict

from shapely import STRtree
from shapely.geometry import LineString, Point
from shapely.geometry.base import BaseGeometry
from shapely.prepared import prep

from .buildings import stable_hash
from .osm import OsmData
from .roads import Road
from .sizes import size

TREE_SPACING = size("treeSpacing")
KERB_CLEARANCE = 0.75
SHADE, TABEBUYA, PALM = 0, 1, 2
# Perabot jalan. Nomornya dipakai juga oleh FURNITURE di src/game/world/layers.ts.
UTILITY_POLE, CART, BIN, BENCH, PLANTER, SHELTER, STOP_SIGN, NO_PARKING, BILLBOARD, BECAK, TENT, POTS, CRATES, LAUNDRY, FLAG, BANNER, GATEWAY, BANANA, WEEDS = range(19)
# Isi gang kampung, lihat alleys.py.
ALLEY_POLE, KAMLING, STALL, CHAIRS, CAGE, HUMP, GRAVES, PRAYER, DRUMS = range(19, 28)
BOLLARD, SHRUB, POLICE_POST = range(28, 31)
# Jenis lampu; sama dengan LAMP di src/game/world/layers.ts.
LAMP_STREET, LAMP_CLASSIC, LAMP_ARTERIAL, LAMP_PARK = range(4)
POLE_SPACING = 36.0
MAX_WIRE = 58.0


def _side_points(r: Road, side: int, offset: float, spacing: float, phase: float):
    path = r.line().offset_curve(side * offset, join_style="mitre")
    if not isinstance(path, LineString) or path.is_empty:
        return
    s = spacing * phase
    while s < path.length:
        a, b = path.interpolate(max(0, s - 0.5)), path.interpolate(min(path.length, s + 0.5))
        p = path.interpolate(s)
        yield p.x, p.y, math.atan2(b.y - a.y, b.x - a.x)
        s += spacing


def build_props(osm: OsmData, roads: list[Road], sidewalk: BaseGeometry, asphalt: BaseGeometry, junctions: BaseGeometry,
                building_shapes: list, landmarks: dict[str, tuple[float, float]], boundary) -> dict:
    walk = prep(sidewalk)
    road_gap = prep(asphalt.buffer(KERB_CLEARANCE - 0.15))
    near_junction = prep(junctions.buffer(5))
    tree_index = STRtree(building_shapes)
    crossings = [Point(osm.node_xy[n]) for n, t in osm.node_tags.items() if t.get("highway") in ("crossing", "bus_stop")]
    crossing_index = STRtree(crossings)
    taken: dict[tuple[int, int], list[tuple[float, float]]] = defaultdict(list)

    def free(x: float, z: float, gap: float) -> bool:
        cx, cz = int(x // 8), int(z // 8)
        return all(math.hypot(x - a, z - b) >= gap for i in (-1, 0, 1) for j in (-1, 0, 1) for a, b in taken[(cx + i, cz + j)])

    def usable(x: float, z: float, wall_gap: float) -> bool:
        p = Point(x, z)
        if not walk.contains(p) or road_gap.contains(p) or near_junction.contains(p):
            return False
        if building_shapes[tree_index.nearest(p)].distance(p) < wall_gap:
            return False
        return crossings[crossing_index.nearest(p)].distance(p) > 6

    lamps, trees = [], []
    # Papan nama lebih dulu, supaya tiang lampu tidak berdempetan dengannya.
    signs = _name_signs(roads, junctions, walk, tree_index, building_shapes, boundary)
    for x, z, *_ in signs:
        taken[(int(x // 8), int(z // 8))].append((x, z))
    for r in roads:
        if not r.main or r.link or r.bridge:
            continue
        kind = LAMP_CLASSIC if r.style.get("lamps") == "classic" else LAMP_ARTERIAL if r.cls in ("trunk", "primary") else LAMP_STREET
        spacing = size("lampArterialSpacing" if kind == LAMP_ARTERIAL else "lampSpacing")
        for side in (-1, 1):
            phase = 0.3 if side < 0 else 0.8
            for x, z, ang in _side_points(r, side, r.width / 2 + 0.9, spacing, phase):
                # Bila tempatnya terisi, geser sedikit menyusuri trotoar.
                for shift in (0.0, 3.2, -3.2):
                    px, pz = x + math.cos(ang) * shift, z + math.sin(ang) * shift
                    if usable(px, pz, 0.5) and free(px, pz, 4 if shift else 5):
                        # Lengan lampu mengarah ke jalan.
                        lamps.append([round(px, 2), round(pz, 2), round(ang - side * math.pi / 2, 3), kind])
                        taken[(int(px // 8), int(pz // 8))].append((px, pz))
                        break
    maj = landmarks.get("majapahit")
    for r in roads:
        if not r.main or r.link or r.bridge:
            continue
        for side in (-1, 1):
            for x, z, _ in _side_points(r, side, r.width / 2 + size("treeSetback"), TREE_SPACING, 0.5):
                h = stable_hash(f"t{x:.1f},{z:.1f}")
                if h > 0.86 or not usable(x, z, 1.3) or not free(x, z, 4):
                    continue
                kind = TABEBUYA if stable_hash(r.name) < 0.45 and h < 0.34 else SHADE
                if maj and math.hypot(x - maj[0], z - maj[1]) < 100:
                    kind = PALM
                trees.append([round(x, 2), round(z, 2), round(0.8 + h * 0.55, 2), kind])
                taken[(int(x // 8), int(z // 8))].append((x, z))

    def wall(x: float, z: float) -> float:
        p = Point(x, z)
        return building_shapes[tree_index.nearest(p)].distance(p)

    def claim(x: float, z: float) -> None:
        taken[(int(x // 8), int(z // 8))].append((x, z))

    furniture, wires, parked = _furniture(osm, roads, boundary, walk, near_junction, crossings, crossing_index, free, claim, wall)
    furniture += _bollards(roads, crossings, prep(boundary.buffer(-6)), walk, asphalt, free, claim)
    lids = _lids(roads, prep(boundary), walk, free)
    return {"trees": trees, "lamps": lamps, "signs": signs, "furniture": furniture, "wires": wires, "parked": parked, "lids": lids}


def _bollards(roads, crossings, inside, walk, asphalt, free, claim) -> list:
    """Bolard di kedua sisi zebra cross, supaya motor tidak naik ke trotoar."""
    out = []
    edge = prep(asphalt.buffer(0.25))
    index = STRtree([r.line() for r in roads])
    for p in crossings:
        for i in index.query(p.buffer(0.3), predicate="intersects"):
            r = roads[i]
            if not r.main or r.link or r.bridge or r.sidewalk < 2.4 or not inside.contains(p):
                continue
            line = r.line()
            s0 = line.project(p)
            for side in (-1, 1):
                for ds in (-4.3, -3.1, -1.9, 1.9, 3.1, 4.3):
                    s = s0 + ds
                    if not 0.5 < s < line.length - 0.5:
                        continue
                    a, b, c = line.interpolate(s - 0.5), line.interpolate(s + 0.5), line.interpolate(s)
                    h = math.atan2(b.y - a.y, b.x - a.x)
                    off = r.width / 2 + size("bollardSetback")
                    x, z = c.x + math.sin(h) * off * side, c.y - math.cos(h) * off * side
                    if walk.contains(Point(x, z)) and not edge.contains(Point(x, z)) and free(x, z, 0.9):
                        out.append([round(x, 2), round(z, 2), round(h, 3), BOLLARD])
                        claim(x, z)
    return out


def _lids(roads, inside, walk, free) -> list:
    """Tutup bak kontrol saluran di trotoar, kadang berpasangan."""
    out = []
    for r in roads:
        if r.link or r.bridge or r.paved_alley or r.sidewalk < 1.2:
            continue
        # Di luar jalur pemandu bila trotoarnya lebar, di antara kerb dan jalur bila sempit.
        off = r.width / 2 + (2.65 if r.sidewalk >= 3.3 else min(1.2, r.sidewalk * 0.55))
        for side in (-1, 1):
            for x, z, ang in _side_points(r, side, off, 26.0 if r.main else 38.0, 0.62 if side > 0 else 0.15):
                h = stable_hash(f"got{x:.1f},{z:.1f}")
                if h > 0.72:
                    continue
                for k in range(2 if h < 0.2 else 1):
                    px, pz = x + math.cos(ang) * 0.8 * k, z + math.sin(ang) * 0.8 * k
                    spot = Point(px, pz)
                    if inside.contains(spot) and walk.contains(spot.buffer(0.52)) and free(px, pz, 0.75):
                        out.append([round(px, 2), round(pz, 2), round(ang, 3)])
    return out


def _furniture(osm, roads, boundary, walk, near_junction, crossings, crossing_index, free, claim, wall):
    """Perabot trotoar dan kendaraan parkir. Halte dari OSM; sisanya aturan dengan acakan tetap."""
    inside = prep(boundary.buffer(-6))
    items, wires, parked = [], [], []

    def put(x, z, ang, kind):
        items.append([round(x, 2), round(z, 2), round(ang, 3), kind])
        claim(x, z)

    def clear(x, z, gap, wall_gap, from_crossing=5.0):
        p = Point(x, z)
        return walk.contains(p) and not near_junction.contains(p) and wall(x, z) > wall_gap and free(x, z, gap) and crossings[crossing_index.nearest(p)].distance(p) > from_crossing

    main = [r for r in roads if r.main and not r.link and not r.bridge]
    # Halte lebih dulu karena letaknya nyata.
    for n, t in sorted(osm.node_tags.items()):
        if t.get("highway") != "bus_stop" or n not in osm.node_xy or not inside.contains(Point(osm.node_xy[n])):
            continue
        p = Point(osm.node_xy[n])
        r = min(main, key=lambda r: r.line().distance(p))
        if r.line().distance(p) > r.width / 2 + 12:
            continue
        line = r.line()
        s = line.project(p)
        a, b, c = line.interpolate(max(0, s - 1)), line.interpolate(min(line.length, s + 1)), line.interpolate(s)
        h = math.atan2(b.y - a.y, b.x - a.x)
        # Tanda positif: halte di kiri arah garis (x timur, z selatan).
        left = (p.x - c.x) * math.sin(h) - (p.y - c.y) * math.cos(h)
        side = 1 if left >= 0 else -1
        lx, lz = math.sin(h) * side, -math.cos(h) * side
        # Atap halte butuh trotoar lebar; bila tidak muat, cukup rambunya.
        for offset, kind in ((size("shelterDepth") / 2 + 0.85, SHELTER), (0.7, STOP_SIGN)):
            x, z = c.x + lx * (r.width / 2 + offset), c.y + lz * (r.width / 2 + offset)
            if walk.contains(Point(x, z)) and wall(x, z) > (size("shelterDepth") / 2 + 0.05 if kind == SHELTER else 0.25) and free(x, z, 3.6 if kind == SHELTER else 1.2):
                put(x, z, math.atan2(-lz, -lx), kind)
                break

    # Tiang listrik beton di jalan kecil, di satu sisi, dengan kabel antar tiang.
    for r in roads:
        if r.cls not in ("tertiary", "unclassified", "residential") or r.link or r.bridge or r.paved_alley and r.width < 3.2:
            continue
        side = 1 if stable_hash(f"pole{r.way}") < 0.5 else -1
        previous = None
        for x, z, ang in _side_points(r, side, r.width / 2 + (0.95 if r.main else 0.62), POLE_SPACING, 0.4):
            if not walk.contains(Point(x, z)) or near_junction.contains(Point(x, z)) or wall(x, z) < 0.22 or not free(x, z, 2.2) or not inside.contains(Point(x, z)):
                continue
            put(x, z, ang - side * math.pi / 2, UTILITY_POLE)
            if previous and math.hypot(x - previous[0], z - previous[1]) < MAX_WIRE:
                wires.append([round(v, 2) for v in (*previous, x, z)])
            previous = (x, z)

    # Kendaraan parkir di bahu trotoar, seperti kebiasaan di depan ruko.
    for r in roads:
        if r.link or r.bridge or r.cls not in ("primary", "secondary", "tertiary", "unclassified", "residential") or not r.line().intersects(boundary):
            continue
        wide = r.main and r.cls != "tertiary"
        for side in (-1, 1):
            for x, z, ang in _side_points(r, side, r.width / 2 + (1.12 if r.main else 0.62), 23.0, 0.35 if side > 0 else 0.7):
                if not inside.contains(Point(x, z)):
                    continue
                h = stable_hash(f"park{x:.1f},{z:.1f}")
                if h > (0.5 if wide else 0.42):
                    continue
                along = (math.cos(ang), math.sin(ang))
                if wide and h < 0.12 and clear(x, z, 3.4, 0.95, 9):
                    kind = "mpv" if h < 0.05 else "hatchback" if h < 0.085 else "angkot" if h < 0.105 else "pickup"
                    parked.append([kind, round(x, 2), round(z, 2), round(ang if side < 0 else ang + math.pi, 3)])
                    claim(x, z)
                    continue
                for k in range(1 + int(h * 1000) % 4):
                    mx, mz = x + along[0] * 0.85 * k, z + along[1] * 0.85 * k
                    if clear(mx, mz, 0.8 if k else 1.9, 0.75 if r.main else 0.3):
                        # Motor diparkir serong menghadap jalan.
                        parked.append(["motor", round(mx, 2), round(mz, 2), round(ang + side * (math.pi / 2 - (0.35 if r.main else 0.9)) + math.pi, 3)])
                        claim(mx, mz)

    # Gerobak, bangku, pot, tempat sampah, rambu, dan papan reklame.
    for r in main:
        if not r.line().intersects(boundary):
            continue
        lively = bool(r.style.get("lively"))
        for side in (-1, 1):
            for x, z, ang in _side_points(r, side, r.width / 2 + 1.05, 9.0, 0.6 if side < 0 else 0.2):
                if not inside.contains(Point(x, z)):
                    continue
                h = stable_hash(f"f{x:.1f},{z:.1f}")
                inward = ang - side * math.pi / 2
                if h < 0.10 and clear(x, z, 2.6, 1.6):
                    put(x, z, inward, CART)
                elif h < 0.16 and clear(x, z, 1.4, 0.6):
                    put(x, z, inward, BIN)
                elif h < (0.42 if lively else 0.2) and clear(x, z, 1.7, 0.9):
                    put(x, z, inward, BENCH if h < (0.27 if lively else 0.17) else PLANTER)
                elif 0.42 <= h < 0.47 and clear(x, z, 1.2, 0.5):
                    put(x, z, ang if side < 0 else ang + math.pi, NO_PARKING)
                elif 0.47 <= h < 0.482 and clear(x, z, 3, 1.4):
                    put(x, z, inward, BECAK)
                elif 0.5 <= h < 0.53 and r.cls in ("primary", "secondary") and clear(x, z, 3.5, 2.2) and all(math.hypot(x - i[0], z - i[1]) > 170 for i in items if i[3] == BILLBOARD):
                    put(x, z, inward, BILLBOARD)
    return items, wires, parked


def _name_signs(roads, junctions, walk, tree_index, shapes, boundary) -> list:
    signs, used = [], []
    for r in sorted(roads, key=lambda r: not r.main):
        if not r.name or r.link or r.cls == "service" or r.paved_alley:
            continue
        free_line = r.line().difference(junctions.buffer(3))
        for part in getattr(free_line, "geoms", [free_line]):
            if part.is_empty or part.length < 25 or not part.intersects(boundary):
                continue
            ends = [(6.0, 1)] if r.oneway else [(6.0, 1), (part.length - 6.0, -1)]
            for s, direction in ends:
                p, q = part.interpolate(s - 1), part.interpolate(s + 1)
                heading = math.atan2(q.y - p.y, q.x - p.x) + (0 if direction > 0 else math.pi)
                # Sisi kiri arah gerak: x ke timur, z ke selatan.
                lx, lz = math.sin(heading), -math.cos(heading)
                c = part.interpolate(s)
                off = r.width / 2 + (size("signSetback") if r.main else 0.6)
                x, z = c.x + lx * off, c.y + lz * off
                pt = Point(x, z)
                if not boundary.contains(pt) or not walk.contains(pt) or shapes[tree_index.nearest(pt)].distance(pt) < (0.5 if r.main else 0.3):
                    continue
                if any(n == r.name and math.hypot(x - a, z - b) < 90 for n, a, b in used):
                    continue
                used.append((r.name, x, z))
                signs.append([round(x, 2), round(z, 2), round(heading, 3), r.name])
    return signs


def footbridges(osm: OsmData, area) -> list:
    """Jembatan penyeberangan orang; tinggi deknya di streetSizes.json."""
    out = []
    for wid, w in osm.ways.items():
        t = w["tags"]
        if t.get("highway") == "footway" and t.get("bridge") == "yes" and not t.get("indoor"):
            line = LineString(osm.coords(wid))
            if area.contains(line) and line.length > 8:
                out.append([[round(x, 2), round(z, 2)] for x, z in line.simplify(0.3).coords])
    return out
