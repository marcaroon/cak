"""Uji pipeline dengan data sintetis kecil; tidak memerlukan snapshot OSM."""
import json
import math
from pathlib import Path

import numpy as np
import pytest
from shapely.geometry import Polygon, box

from sbymap import export, roads, routes
from sbymap.buildings import _street_sides
from sbymap.osm import OsmData
from sbymap.projection import LocalProjection

CFG = json.loads((Path(__file__).resolve().parents[1] / "config.json").read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def proj():
    return LocalProjection.create(CFG["crs"], CFG["origin"]["lon"], CFG["origin"]["lat"])


def make_osm(proj, nodes, ways, relations=None):
    return OsmData("uji", nodes, {}, {k: {"nodes": n, "tags": t} for k, (n, t) in ways.items()}, relations or {}, proj)


def way(nodes, **tags):
    return nodes, {"highway": "primary", **{k.replace("_", ":") if k.startswith("building") else k: v for k, v in tags.items()}}


def test_projection_axes_and_roundtrip(proj):
    lon, lat = CFG["origin"]["lon"], CFG["origin"]["lat"]
    x0, z0 = proj.to_local(lon, lat)
    x1, z1 = proj.to_local(lon + 0.001, lat)
    x2, z2 = proj.to_local(lon, lat + 0.001)
    assert abs(x0) < 1 and abs(z0) < 1
    assert x1 > x0 + 100  # timur = +X
    assert z2 < z0 - 100  # utara = -Z
    back = proj.to_wgs84(x1, z1)
    assert back[0] == pytest.approx(lon + 0.001, abs=1e-9) and back[1] == pytest.approx(lat, abs=1e-9)


def test_width_rule_distinguishes_per_lane_and_total():
    est = lambda tags, ow=True: roads.estimate_width(tags, "primary", False, ow, CFG)
    assert est({"lanes": "4", "width": "4"})[1:3] == (14.0, "per_lane")
    assert est({"lanes": "3", "width": "12"})[1:3] == (12.0, "source")
    assert est({"lanes": "2"})[1:3] == (6.5, "lanes")
    assert est({})[2] == "class"


def test_oneway_reverse_is_normalised(proj):
    nodes = {1: (0, 0), 2: (50, 0), 3: (100, 0)}
    osm = make_osm(proj, nodes, {10: way([1, 2, 3], oneway="-1")})
    r = roads.extract_roads(osm, CFG)[0]
    assert r.oneway and r.nodes == [3, 2, 1]
    g = roads.build_graph(osm, [r], box(-10, -10, 110, 10))
    assert g.edges[0].a == 3 and g.edges[0].b == 1
    assert 1 not in g.out


def test_bridge_crossing_without_shared_node_is_not_connected(proj):
    nodes = {1: (0, 0), 2: (100, 0), 3: (50, -50), 4: (50, 50)}
    osm = make_osm(proj, nodes, {10: way([1, 2]), 11: way([3, 4], bridge="yes", layer="1")})
    g = roads.build_graph(osm, roads.extract_roads(osm, CFG), box(-10, -60, 110, 60))
    assert len(g.edges) == 2
    assert all(g.successors(e.id, True) == [] for e in g.edges)


def cross(proj, restriction=None):
    nodes = {1: (0, 0), 2: (50, 0), 3: (100, 0), 4: (50, 60), 5: (100, 60)}
    ways = {10: way([1, 2]), 11: way([2, 3]), 12: way([2, 4]), 13: way([4, 5]), 14: way([5, 3])}
    rel = {}
    if restriction:
        rel = {99: {"tags": {"type": "restriction", "restriction": restriction[0]},
                    "members": [{"role": "from", "type": "way", "ref": 10}, {"role": "via", "type": "node", "ref": 2}, {"role": "to", "type": "way", "ref": restriction[1]}]}}
    osm = make_osm(proj, nodes, ways, rel)
    return roads.build_graph(osm, roads.extract_roads(osm, CFG), box(-10, -10, 110, 70))


def names(g, path):
    return [g.edges[e].way for e, _ in path]


def test_turn_restrictions_change_the_route(proj):
    g = cross(proj)
    start = next(e.id for e in g.edges if e.way == 10)
    goal = next(e.id for e in g.edges if e.way == 11)
    assert names(g, routes.shortest_path(g, (start, True), goal)) == [10, 11]
    g = cross(proj, ("no_straight_on", 11))
    assert names(g, routes.shortest_path(g, (start, True), goal)) == [10, 12, 13, 14, 11]
    g = cross(proj, ("only_right_turn", 12))
    assert names(g, routes.shortest_path(g, (start, True), goal))[1] == 12


def test_hairpin_at_a_node_is_rejected(proj):
    nodes = {1: (0, 0), 2: (50, 0), 3: (0, 3)}
    osm = make_osm(proj, nodes, {10: way([1, 2], oneway="yes"), 11: way([2, 3], oneway="yes")})
    g = roads.build_graph(osm, roads.extract_roads(osm, CFG), box(-10, -10, 60, 10))
    assert g.successors(0, True) == []


def test_triangulation_preserves_area_and_faces_up():
    poly = Polygon([(0, 0), (30, 0), (30, 20), (0, 20)], [[(5, 5), (5, 10), (10, 10), (10, 5)]])
    mesh = export.triangulate([poly], 0, 0)
    v = np.array(mesh["v"]).reshape(-1, 2) / 100
    total = 0.0
    for a, b, c in np.array(mesh["i"]).reshape(-1, 3):
        ab, ac = v[b] - v[a], v[c] - v[a]
        # Komponen Y dari (ab x ac) di ruang (x, y, z) = ab.z*ac.x - ab.x*ac.z.
        up = ab[1] * ac[0] - ab[0] * ac[1]
        assert up > 0
        total += up / 2
    assert total == pytest.approx(poly.area)


def test_street_side_faces_the_road():
    from shapely import STRtree
    from shapely.geometry import LineString
    from shapely.geometry.polygon import orient

    road = LineString([(-50, 0), (50, 0)])
    ring = orient(Polygon([(0, 8), (10, 8), (10, 20), (0, 20)]), -1.0)
    sides = _street_sides(ring, STRtree([road]), [road], [4.0])
    pts = list(ring.exterior.coords)
    assert len(sides) == 1
    assert {pts[sides[0]][1], pts[sides[0] + 1][1]} == {8.0}


def test_front_index_survives_ring_reversal():
    from sbymap.buildings import Building
    from shapely.geometry.polygon import orient

    ring = orient(Polygon([(0, 8), (10, 8), (10, 20), (0, 20)]), -1.0)
    pts = list(ring.exterior.coords)
    front = [i for i in range(4) if pts[i][1] == pts[i + 1][1] == 8.0]
    out = export._building(Building("x", ring, 6, 0, "levels", 2, 1, 0.5, "", front, None), 0, 0)
    v = np.array(out["v"]).reshape(-1, 2) / 100
    i = out["f"][0]
    assert v[i][1] == v[(i + 1) % 4][1] == 8.0


def test_gate_direction_is_unit_vector(proj):
    g = cross(proj)
    line = export.LineString(g.edges[0].pts)
    gate = routes._gate(g, line, [(0.0, line.length, 0)], 20.0)
    assert math.hypot(gate["dx"], gate["dz"]) == pytest.approx(1, abs=1e-4)
    assert gate["dx"] == pytest.approx(1, abs=1e-4)
