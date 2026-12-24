"""Klasifikasi jalan, estimasi lebar, dan graf berarah yang bisa dilalui mobil."""
from __future__ import annotations

import math
import re
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from statistics import median

from shapely.geometry import LineString, Point, Polygon

from .osm import OsmData

CLASSES = ("trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street", "service")
MAIN_CLASSES = {"trunk", "primary", "secondary", "tertiary"}
NO_ACCESS = {"private", "no"}
MIN_DRIVABLE_WIDTH = 3.0
# Belokan setajam ini di satu simpul bukan manuver wajar walau OSM tidak melarangnya.
MAX_TURN_DEG = 150.0


def parse_float(value: str | None) -> float | None:
    if not value:
        return None
    m = re.match(r"\s*(\d+(?:[.,]\d+)?)", value)
    return float(m.group(1).replace(",", ".")) if m else None


@dataclass
class Road:
    way: int
    name: str
    cls: str
    link: bool
    oneway: bool
    lanes: int
    width: float
    width_source: str  # source | per_lane | lanes | inherited | class
    nodes: list[int]
    pts: list[tuple[float, float]]
    drivable: bool
    bridge: bool
    roundabout: bool
    lanes_known: bool = True
    sidewalk: float = 0.0  # lebar trotoar di tiap sisi, meter
    style: dict = field(default_factory=dict)  # data jalan ini di "streets" pada config.json

    @property
    def main(self) -> bool:
        return self.cls in MAIN_CLASSES

    @property
    def paved_alley(self) -> bool:
        """Gang kampung: digambar sebagai paving, bukan aspal."""
        return self.cls == "living_street" or (self.cls == "residential" and self.width < 4.0)

    def line(self) -> LineString:
        return LineString(self.pts)


def estimate_width(tags: dict, cls: str, link: bool, oneway: bool, cfg: dict) -> tuple[int, float, str, bool]:
    """Kembalikan (lajur, lebar total, asal nilai, lajur diketahui).

    Survei OSM di Surabaya memakai `width` dengan dua arti: lebar total, atau
    lebar per lajur (contoh Jalan Tunjungan: lanes=4 width=4). Jika width/lanes
    di bawah 2,5 m, nilai itu mustahil sebagai lebar total sehingga dibaca
    sebagai lebar per lajur dan dibatasi maxLaneWidth.
    """
    lanes_tag = parse_float(tags.get("lanes"))
    width_tag = parse_float(tags.get("width"))
    default = cfg["linkLanes"] if link else cfg["defaultLanes"][cls][0 if oneway else 1]
    lanes = int(lanes_tag) if lanes_tag and lanes_tag >= 1 else default
    lane_w = cfg["laneWidth"][cls]
    known = lanes_tag is not None
    if width_tag:
        if lanes >= 2 and width_tag / lanes < 2.5:
            return lanes, lanes * min(max(width_tag, 2.6), cfg["maxLaneWidth"]), "per_lane", known
        return lanes, width_tag, "source", known
    if known:
        return lanes, lanes * lane_w, "lanes", True
    return lanes, lanes * lane_w, "class", False


def extract_roads(osm: OsmData, cfg: dict) -> list[Road]:
    roads: list[Road] = []
    for wid, way in osm.ways.items():
        tags = way["tags"]
        hw = tags.get("highway")
        if not hw or tags.get("area") == "yes":
            continue
        link = hw.endswith("_link")
        cls = hw.removesuffix("_link")
        if cls not in CLASSES:
            continue
        if cls == "service" and (tags.get("access") in NO_ACCESS or tags.get("tunnel") or tags.get("layer") not in (None, "0")):
            continue
        nodes = [n for n in way["nodes"] if n in osm.node_xy]
        if len(nodes) < 2:
            continue
        ow = tags.get("oneway")
        roundabout = tags.get("junction") == "roundabout"
        if ow == "-1":
            nodes = nodes[::-1]
        oneway = ow in ("yes", "1", "true", "-1") or roundabout
        lanes, width, source, known = estimate_width(tags, cls, link, oneway, cfg)
        name = tags.get("name", "")
        style = cfg.get("streets", {}).get(name, {})
        blocked = (
            tags.get("access") in NO_ACCESS
            or tags.get("motor_vehicle") in NO_ACCESS
            or tags.get("motorcar") in NO_ACCESS
            or tags.get("tunnel") == "building_passage"
        )
        roads.append(
            Road(wid, name, cls, link, oneway, lanes, width, source, nodes,
                 [osm.node_xy[n] for n in nodes], not blocked and width >= MIN_DRIVABLE_WIDTH,
                 tags.get("bridge") not in (None, "no"), roundabout, known, style.get("sidewalk", cfg["sidewalk"].get(cls, 0)), style)
        )
    _inherit_widths(roads)
    for r in roads:
        # Lebar lajur yang ditentukan untuk jalan ini mengalahkan taksiran umum.
        if "lane" in r.style:
            r.width = r.lanes * r.style["lane"]
            r.width_source = "street"
    return roads


def _inherit_widths(roads: list[Road]) -> None:
    """Ruas tanpa lanes/width mewarisi ruas bernama sama agar lebar tidak melompat."""
    groups: dict[tuple, list[Road]] = defaultdict(list)
    for r in roads:
        if r.name and r.width_source != "class":
            groups[(r.name, r.oneway)].append(r)
    for r in roads:
        peers = groups.get((r.name, r.oneway)) if r.width_source == "class" and r.name else None
        if peers:
            r.width = float(median(p.width for p in peers))
            r.lanes = int(median(p.lanes for p in peers))
            r.width_source = "inherited"
            r.lanes_known = True


@dataclass
class Edge:
    id: int
    way: int
    name: str
    cls: str
    link: bool
    a: int
    b: int
    oneway: bool
    lanes: int
    width: float
    width_source: str
    pts: list[tuple[float, float]]
    length: float
    core: bool = False
    sidewalk: float = 0.0


@dataclass
class RoadGraph:
    edges: list[Edge]
    nodes: dict[int, tuple[float, float]]
    out: dict[int, list[tuple[int, bool]]]  # node -> [(edge, forward)]
    restrictions: list[tuple[str, int, int, int]]  # kind, from_way, via_node, to_way
    unsupported_restrictions: int = 0
    degree: Counter = field(default_factory=Counter)

    def end(self, edge: int, forward: bool) -> int:
        e = self.edges[edge]
        return e.b if forward else e.a

    def start(self, edge: int, forward: bool) -> int:
        e = self.edges[edge]
        return e.a if forward else e.b

    def allowed(self, edge: int, forward: bool, nxt: int, nxt_forward: bool) -> bool:
        if edge == nxt and forward != nxt_forward:
            return False  # putar balik di tempat bukan manuver rute
        if self.turn_angle(edge, forward, nxt, nxt_forward) > MAX_TURN_DEG:
            return False
        via = self.end(edge, forward)
        fw, tw = self.edges[edge].way, self.edges[nxt].way
        only = [r for r in self.restrictions if r[0].startswith("only") and r[1] == fw and r[2] == via]
        if only and not any(r[3] == tw for r in only):
            return False
        return not any(r[0].startswith("no") and r[1] == fw and r[2] == via and r[3] == tw for r in self.restrictions)

    def turn_angle(self, edge: int, forward: bool, nxt: int, nxt_forward: bool) -> float:
        """Perubahan arah dalam derajat; 0 berarti lurus, 180 berarti berbalik."""
        a = self.edges[edge].pts if forward else self.edges[edge].pts[::-1]
        b = self.edges[nxt].pts if nxt_forward else self.edges[nxt].pts[::-1]
        ha = math.atan2(a[-1][1] - a[-2][1], a[-1][0] - a[-2][0])
        hb = math.atan2(b[1][1] - b[0][1], b[1][0] - b[0][0])
        return abs(math.degrees(math.remainder(hb - ha, math.tau)))

    def successors(self, edge: int, forward: bool) -> list[tuple[int, bool]]:
        via = self.end(edge, forward)
        return [(e, f) for e, f in self.out[via] if self.allowed(edge, forward, e, f)]


def build_graph(osm: OsmData, roads: list[Road], boundary: Polygon) -> RoadGraph:
    drivable = [r for r in roads if r.drivable and r.line().intersects(boundary)]
    usage: Counter = Counter()
    for r in drivable:
        for i, n in enumerate(r.nodes):
            usage[n] += 2 if i in (0, len(r.nodes) - 1) else 1
    edges: list[Edge] = []
    nodes: dict[int, tuple[float, float]] = {}
    inside = {n: boundary.contains(Point(osm.node_xy[n])) for r in drivable for n in r.nodes}
    for r in drivable:
        start = 0
        for i in range(1, len(r.nodes)):
            cut = usage[r.nodes[i]] > 1 or i == len(r.nodes) - 1 or inside[r.nodes[i]] != inside[r.nodes[i - 1]]
            if not cut:
                continue
            seg = r.nodes[start : i + 1]
            pts = r.pts[start : i + 1]
            start = i
            if not (inside[seg[0]] and inside[seg[-1]]):
                continue
            length = LineString(pts).length
            if length < 0.05:
                continue
            e = Edge(len(edges), r.way, r.name, r.cls, r.link, seg[0], seg[-1], r.oneway, r.lanes, r.width, r.width_source, pts, length, sidewalk=0.0 if r.paved_alley else r.sidewalk)
            edges.append(e)
            nodes[seg[0]], nodes[seg[-1]] = pts[0], pts[-1]
    out: dict[int, list[tuple[int, bool]]] = defaultdict(list)
    degree: Counter = Counter()
    for e in edges:
        out[e.a].append((e.id, True))
        if not e.oneway:
            out[e.b].append((e.id, False))
        degree[e.a] += 1
        degree[e.b] += 1
    ways_in_graph = {e.way for e in edges}
    restrictions, unsupported = [], 0
    for rel in osm.relations.values():
        if rel["tags"].get("type") != "restriction":
            continue
        kind = rel["tags"].get("restriction", "")
        role = {m["role"]: m for m in rel["members"]}
        if not kind or "from" not in role or "to" not in role or "via" not in role:
            continue
        fw, tw = role["from"]["ref"], role["to"]["ref"]
        if fw not in ways_in_graph or tw not in ways_in_graph:
            continue
        if role["via"]["type"] == "node":
            restrictions.append((kind, fw, role["via"]["ref"], tw))
        else:
            unsupported += 1
    graph = RoadGraph(edges, nodes, out, restrictions, unsupported, degree)
    _mark_core(graph)
    return graph


def _mark_core(graph: RoadGraph) -> None:
    """Tandai komponen terhubung kuat terbesar (bisa pergi dan kembali secara legal)."""
    adj: dict[int, list[int]] = defaultdict(list)
    radj: dict[int, list[int]] = defaultdict(list)
    for n, outs in graph.out.items():
        for e, f in outs:
            m = graph.end(e, f)
            adj[n].append(m)
            radj[m].append(n)
    seen: set[int] = set()
    order: list[int] = []
    for root in graph.nodes:
        if root in seen:
            continue
        stack = [(root, iter(adj[root]))]
        seen.add(root)
        while stack:
            node, it = stack[-1]
            nxt = next((m for m in it if m not in seen), None)
            if nxt is None:
                order.append(node)
                stack.pop()
            else:
                seen.add(nxt)
                stack.append((nxt, iter(adj[nxt])))
    comp: dict[int, int] = {}
    for root in reversed(order):
        if root in comp:
            continue
        stack2 = [root]
        comp[root] = root
        while stack2:
            node = stack2.pop()
            for m in radj[node]:
                if m not in comp:
                    comp[m] = root
                    stack2.append(m)
    if not comp:
        return
    best = Counter(comp.values()).most_common(1)[0][0]
    for e in graph.edges:
        e.core = comp.get(e.a) == best and comp.get(e.b) == best
