"""Rute tantangan: jalur legal terpendek melewati titik arah, lalu checkpoint."""
from __future__ import annotations

import heapq
import math

from shapely.geometry import LineString, Point

from .roads import RoadGraph


def nearest_edge(graph: RoadGraph, x: float, z: float, name: str | None = None) -> tuple[int, float]:
    """Edge inti terdekat dan jarak sepanjang edge."""
    p = Point(x, z)
    candidates = [e for e in graph.edges if e.core and (name is None or e.name == name)]
    best = min(candidates, key=lambda e: LineString(e.pts).distance(p))
    return best.id, LineString(best.pts).project(p)


def shortest_path(graph: RoadGraph, start: tuple[int, bool], goal_edge: int) -> list[tuple[int, bool]]:
    """Dijkstra pada state (edge, arah) agar larangan belok ikut dihitung."""
    dist = {start: 0.0}
    prev: dict[tuple[int, bool], tuple[int, bool]] = {}
    heap = [(0.0, start)]
    done: set[tuple[int, bool]] = set()
    while heap:
        d, state = heapq.heappop(heap)
        if state in done:
            continue
        done.add(state)
        if state[0] == goal_edge and state != start:
            path = [state]
            while path[-1] in prev and path[-1] != start:
                path.append(prev[path[-1]])
            return path[::-1]
        for nxt in graph.successors(*state):
            e = graph.edges[nxt[0]]
            # Jalan kecil dan ruas link diberi biaya lebih agar rute memakai jalan utama.
            penalty = 1.0 if e.cls in ("trunk", "primary", "secondary", "tertiary") else 2.5
            nd = d + e.length * penalty
            if nd < dist.get(nxt, math.inf):
                dist[nxt] = nd
                prev[nxt] = state
                heapq.heappush(heap, (nd, nxt))
    raise ValueError(f"tidak ada jalur legal dari edge {start} ke {goal_edge}")


def edge_points(graph: RoadGraph, edge: int, forward: bool) -> list[tuple[float, float]]:
    pts = graph.edges[edge].pts
    return pts if forward else pts[::-1]


def build_route(graph: RoadGraph, spec: dict, waypoints_xy: list[tuple[float, float]]) -> dict:
    anchors = [nearest_edge(graph, x, z) for x, z in waypoints_xy]
    first = (anchors[0][0], True)
    path = [first]
    for edge, _ in anchors[1:]:
        if path[-1][0] == edge and len(path) > 1:
            continue
        path += shortest_path(graph, path[-1], edge)[1:]
    pts: list[tuple[float, float]] = []
    spans: list[tuple[float, float, int]] = []
    total = 0.0
    for edge, fwd in path:
        seg = edge_points(graph, edge, fwd)
        length = graph.edges[edge].length
        spans.append((total, total + length, edge))
        total += length
        pts += seg if not pts else seg[1:]
    line = LineString(pts)
    start_s = anchors[0][1]
    # Garis finis sedikit sebelum titik start agar satu putaran utuh dan tidak tumpang tindih.
    last = path[-1]
    end_local = anchors[-1][1] if last[1] else graph.edges[last[0]].length - anchors[-1][1]
    end_s = spans[-1][0] + end_local - 14.0
    count = max(3, round((end_s - start_s) / spec["checkpointSpacing"]))
    gates = []
    for i in range(1, count + 1):
        s = start_s + (end_s - start_s) * i / count
        if i < count:
            s = _avoid_junction(graph, path, spans, s)
        gates.append(_gate(graph, line, spans, s))
    trimmed = _substring(line, start_s, end_s)
    start = _gate(graph, line, spans, start_s)
    return {
        "id": spec["id"], "title": spec["title"], "subtitle": spec["subtitle"],
        "length": round(trimmed.length, 1),
        "start": start, "checkpoints": gates,
        "path": [[round(x, 2), round(z, 2)] for x, z in trimmed.simplify(0.05).coords],
        "edges": [[e, 1 if f else 0] for e, f in path],
        "streets": _streets(graph, path),
    }


def _avoid_junction(graph, path, spans, s: float) -> float:
    for (a, b, _edge) in spans:
        if a <= s <= b:
            margin = min(18.0, (b - a) / 2)
            return min(max(s, a + margin), b - margin)
    return s


def _gate(graph: RoadGraph, line: LineString, spans, s: float) -> dict:
    p, q = line.interpolate(max(0.0, s - 1.0)), line.interpolate(min(line.length, s + 1.0))
    c = line.interpolate(s)
    dx, dz = q.x - p.x, q.y - p.y
    n = math.hypot(dx, dz)
    edge = next(e for a, b, e in spans if a <= s <= b + 1e-6)
    ed = graph.edges[edge]
    return {
        "x": round(c.x, 2), "z": round(c.y, 2), "dx": round(dx / n, 5), "dz": round(dz / n, 5),
        "halfWidth": round(ed.width / 2 + 1.5, 2), "s": round(s, 1), "street": ed.name,
    }


def _substring(line: LineString, a: float, b: float) -> LineString:
    from shapely.ops import substring

    return substring(line, a, b)


def _streets(graph: RoadGraph, path) -> list[str]:
    names: list[str] = []
    for e, _ in path:
        n = graph.edges[e].name
        if n and (not names or names[-1] != n):
            names.append(n)
    return names


def check_legal(graph: RoadGraph, edges: list[list[int]]) -> list[str]:
    """Verifikasi ulang rute hasil ekspor: kontinuitas, arah, dan larangan belok."""
    problems = []
    for (e, f), (n, g) in zip(edges, edges[1:]):
        if graph.end(e, bool(f)) != graph.start(n, bool(g)):
            problems.append(f"edge {e}->{n} tidak bersambung")
        elif not graph.allowed(e, bool(f), n, bool(g)):
            problems.append(f"belokan {e}->{n} dilarang")
    for e, f in edges:
        if graph.edges[e].oneway and not f:
            problems.append(f"edge {e} dilalui melawan arah")
    return problems
