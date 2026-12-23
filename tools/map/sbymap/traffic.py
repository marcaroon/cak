"""Data lalu lintas dari OSM: lampu merah, penyeberangan, halte, dan tempat bernama.

Posisi lampu, penyeberangan, halte, dan tempat berasal dari OSM. Pembagian fase
dan lama hijau adalah aturan, bukan data dinas perhubungan.
"""
from __future__ import annotations

import math
from collections import Counter, defaultdict

from shapely.geometry import LineString, Point

from .osm import OsmData
from .roads import Edge, RoadGraph

GREEN = {"trunk": 15, "primary": 14, "secondary": 12, "tertiary": 10}
MINOR_GREEN = 8
CROSSING_GREEN, CROSSING_RED = 26, 8
CLUSTER = 50.0
SAME_APPROACH = 20.0
STOP_BEFORE_CROSSING = 3.2


def _heading(e: Edge, forward: bool, end: bool) -> float:
    p = e.pts if forward else e.pts[::-1]
    a, b = (p[-2], p[-1]) if end else (p[0], p[1])
    return math.atan2(b[1] - a[1], b[0] - a[0])


def _turn(a: float, b: float) -> float:
    return abs(math.degrees(math.remainder(a - b, math.tau)))


class _Net:
    """Pencarian simpang terdekat ke hulu dan ke hilir sepanjang jalan yang sama."""

    def __init__(self, graph: RoadGraph):
        self.g = graph
        self.degree: Counter = Counter()
        self.into: dict[int, list[tuple[int, bool]]] = defaultdict(list)
        for e in graph.edges:
            if e.cls != "service":
                self.degree[e.a] += 1
                self.degree[e.b] += 1
            self.into[e.b].append((e.id, True))
            if not e.oneway:
                self.into[e.a].append((e.id, False))

    def junction(self, node: int) -> bool:
        return self.degree[node] >= 3

    def reach(self, edge: int, forward: bool, left: float, downstream: bool, limit: float = 90.0) -> float:
        """Jarak ke simpang terdekat; `left` adalah sisa panjang ruas ke arah pencarian."""
        total = left
        while total < limit:
            node = self.g.end(edge, forward) if downstream else self.g.start(edge, forward)
            if self.junction(node):
                return total
            options = self.g.out[node] if downstream else self.into[node]
            nxt = [(e, f) for e, f in options if e != edge]
            if len(nxt) != 1:
                return limit
            edge, forward = nxt[0]
            total += self.g.edges[edge].length
        return limit


def build_signals(osm: OsmData, graph: RoadGraph) -> dict:
    net = _Net(graph)
    signal = {n for n, t in osm.node_tags.items() if t.get("highway") == "traffic_signals" or t.get("crossing") == "traffic_signals"}
    crossing = {osm.node_xy[n] for n, t in osm.node_tags.items() if t.get("highway") == "crossing" and n in osm.node_xy}
    heads = []
    for n in sorted(signal):
        if n not in osm.node_xy:
            continue
        x, z = osm.node_xy[n]
        for e in graph.edges:
            if e.cls == "service" or (x, z) not in e.pts:
                continue
            k = e.pts.index((x, z))
            s = LineString(e.pts[: k + 1]).length if k else 0.0
            for forward in ([True] if e.oneway else [True, False]):
                ahead = e.length - s if forward else s
                behind = e.length - ahead
                if behind < 2.5:
                    continue  # simpul di awal ruas: pendekatannya ada di ruas sebelumnya
                down = net.reach(e.id, forward, ahead, True)
                up = net.reach(e.id, forward, behind, False)
                own = net.junction(n)
                # Lampu tepat sesudah simpang akan menahan mobil di tengah persimpangan.
                if not own and up < 24 and down > up + 6:
                    continue
                if not e.oneway and not own and down > up:
                    continue
                at_crossing = (x, z) in crossing
                clear = STOP_BEFORE_CROSSING if at_crossing else 1.0
                if own:
                    others = [o.width for o in graph.edges if n in (o.a, o.b) and o.id != e.id and _turn(_heading(o, True, o.b == n), _heading(e, forward, True)) % 180 > 30]
                    clear = max(clear, max(others, default=0) / 2 + 2.2)
                stop = max(min(1.0, behind / 2), behind - clear)
                line = LineString(e.pts if forward else e.pts[::-1])
                p, q = line.interpolate(max(0, stop - 1)), line.interpolate(min(e.length, stop + 1))
                heads.append({"edge": e.id, "f": forward, "s": stop, "h": math.atan2(q.y - p.y, q.x - p.x), "p": line.interpolate(stop), "cls": e.cls, "alone": not own and down > 60, "at": (x, z)})
    # Satu pendekatan cukup satu garis henti: yang paling hulu.
    heads.sort(key=lambda h: (h["edge"], h["f"], h["s"]))
    kept: list[dict] = []
    for h in sorted(heads, key=lambda h: h["s"]):
        ux, uz = math.cos(h["h"]), math.sin(h["h"])
        duplicate = False
        for o in kept:
            dx, dz = h["p"].x - o["p"].x, h["p"].y - o["p"].y
            if math.hypot(dx, dz) < SAME_APPROACH and _turn(h["h"], o["h"]) < 35 and abs(dx * uz - dz * ux) < 5:
                if dx * ux + dz * uz >= 0:
                    duplicate = True
                else:
                    o["drop"] = True
        if not duplicate:
            kept.append(h)
    heads = [h for h in kept if not h.get("drop")]

    parent = list(range(len(heads)))

    def root(i: int) -> int:
        while parent[i] != i:
            i = parent[i]
        return i

    for i, a in enumerate(heads):
        for j in range(i):
            if heads[j]["p"].distance(a["p"]) < CLUSTER:
                parent[root(i)] = root(j)
    groups: dict[int, list[dict]] = defaultdict(list)
    for i, h in enumerate(heads):
        groups[root(i)].append(h)

    junctions, out = [], []
    for members in sorted(groups.values(), key=lambda m: (round(m[0]["p"].x), round(m[0]["p"].y))):
        members.sort(key=lambda h: (h["h"], h["edge"]))
        phases: list[list[dict]] = []
        for h in members:
            fit = next((p for p in phases if _turn(p[0]["h"], h["h"]) < 42), None)
            if fit:
                fit.append(h)
            else:
                phases.append([h])
        lone = len(phases) == 1
        green = [CROSSING_GREEN] if lone else [max(GREEN.get(h["cls"], MINOR_GREEN) for h in p) for p in phases]
        jx, jz = sum(h["p"].x for h in members) / len(members), sum(h["p"].y for h in members) / len(members)
        for i, phase in enumerate(phases):
            for h in phase:
                e = graph.edges[h["edge"]]
                out.append([len(junctions), i, e.id, int(h["f"]), round(h["s"] * 100), round(h["p"].x * 100), round(h["p"].y * 100), round(h["h"], 3)])
        junctions.append({"x": round(jx, 1), "z": round(jz, 1), "green": green, "red": CROSSING_RED if lone else 0})
    return {"junctions": junctions, "heads": out}


def build_crossings(osm: OsmData, graph: RoadGraph) -> list:
    """[ruas, jarak dari awal ruas (cm)] untuk tiap zebra cross di ruas utama."""
    found = []
    for n, t in sorted(osm.node_tags.items()):
        if t.get("highway") != "crossing" or n not in osm.node_xy:
            continue
        p = osm.node_xy[n]
        for e in graph.edges:
            if e.cls in ("trunk", "primary", "secondary", "tertiary") and p in e.pts:
                k = e.pts.index(p)
                s = LineString(e.pts[: k + 1]).length if k else 0.0
                if 4 < s < e.length - 4:
                    found.append([e.id, round(s * 100)])
    return found


FOOD_WORDS = ("warung", "depot", "kedai", "rumah makan", "rm ", "warkop", "warkob", "restoran", "kuliner", "soto", "rawon", "bakso", "nasi", "sate")
KINDS = {
    "food": {"restaurant", "cafe", "fast_food", "food_court"},
    "market": {"marketplace", "mall", "supermarket", "department_store"},
    "hotel": {"hotel", "guest_house", "hostel"},
    "public": {"museum", "townhall", "train_station", "library", "theatre", "arts_centre", "hospital", "clinic", "attraction", "events_venue", "community_centre", "post_office"},
    "worship": {"place_of_worship"},
    "school": {"school", "college", "university"},
    "office": {"office", "commercial", "bank", "government_office"},
}


def build_places(osm: OsmData, graph: RoadGraph, boundary) -> list:
    """Tempat bernama yang cukup dekat dengan jalan inti. Merek dagang dilewati."""
    core = [e for e in graph.edges if e.core]
    lines = [LineString(e.pts) for e in core]
    items = [(t, osm.node_xy[n]) for n, t in osm.node_tags.items() if n in osm.node_xy]
    for wid, w in osm.ways.items():
        if w["tags"].get("name") and "highway" not in w["tags"]:
            xy = osm.coords(wid)
            if len(xy) >= 3:
                c = LineString(xy).centroid
                items.append((w["tags"], (c.x, c.y)))
    out, seen = [], set()
    for t, (x, z) in items:
        name = " ".join(t.get("name", "").split())
        if not name or "brand" in t or not 4 <= len(name) <= 34 or not boundary.contains(Point(x, z)):
            continue
        values = {t.get(k) for k in ("amenity", "shop", "tourism", "building", "office")}
        kind = "food" if any(name.lower().startswith(w) for w in FOOD_WORDS) else "hotel" if "hotel" in name.lower() else next((k for k, v in KINDS.items() if values & v), None)
        if not kind or name.lower() in seen:
            continue
        p = Point(x, z)
        i = min(range(len(lines)), key=lambda i: lines[i].distance(p) - (2 if core[i].name else 0))
        if lines[i].distance(p) > 65:
            continue
        seen.add(name.lower())
        s = lines[i].project(p)
        s = min(max(s, 5.0), max(5.0, core[i].length - 5.0))
        out.append([kind, name, round(x * 100), round(z * 100), core[i].id, round(s * 100)])
    return sorted(out, key=lambda r: (r[0], r[1]))
