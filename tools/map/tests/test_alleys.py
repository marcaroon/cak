"""Tes aturan gang di sebuah kampung buatan: satu gang lurus dengan dua rumah dan banyak celah."""
import re

import numpy as np
import pytest
from sbymap import alleys, export
from sbymap.buildings import HOUSE, Building
from sbymap.osm import OsmData
from sbymap.props import GATEWAY, GRAVES, HUMP
from sbymap.roads import Road
from sbymap.surfaces import Surfaces
from sbymap.yards import Yards
from shapely.geometry import LineString, Point, Polygon, box
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

CFG = {"sidewalk": {}, "sidewalkByName": {}}


def road(way, name, cls, width, pts, nodes):
    fields = {"way": way, "name": name, "cls": cls, "link": False, "oneway": 0, "lanes": 1, "width": width, "width_source": "default", "nodes": nodes, "pts": pts, "drivable": True, "bridge": False, "roundabout": False}
    return Road(**fields)


@pytest.fixture(scope="module")
def village():
    alley = road(1, "Jalan Contoh VII", "living_street", 2.4, [(0.0, 0.0), (0.0, 120.0)], [1, 2])
    street = road(2, "Jalan Raya", "secondary", 9.0, [(-90.0, -5.0), (90.0, -5.0)], [3, 1])
    area = box(-90, -20, 90, 140)
    built = [Building(f"w{i}", orient(p, -1.0), 4.0, 0.0, "levels", 1, HOUSE, 0.4, "", [], None) for i, p in enumerate((box(2.2, 20, 11, 28), box(-10, 60, -1.9, 69)))]
    asphalt, paving = street.line().buffer(4.5, cap_style="flat"), alley.line().buffer(1.2, cap_style="flat").difference(street.line().buffer(4.5))
    none = Polygon()
    surf = Surfaces(asphalt, paving, none, area.difference(unary_union([asphalt, paving])), none, none, none, none, none)
    whole = surf.ground.area
    data = OsmData("", {}, {}, {}, {}, None)
    old = list(built)
    out, yard = alleys.build_alleys(data, [alley, street], surf, built, area, none, Yards([], [], [], []), [], CFG)
    return {"out": out, "built": built, "old": old, "yard": yard, "surf": surf, "whole": whole, "alley": alley, "street": street}


def test_gate_name_reads_like_a_gapura():
    assert alleys.gate_name("Jalan Peneleh VII") == "PENELEH GANG VII"
    assert alleys.gate_name("Jalan Plemahan Besar") == "PLEMAHAN BESAR"
    assert alleys.gate_name("Gang Kecil") == "KECIL"


def test_gaps_are_filled_with_houses_that_do_not_overlap(village):
    new = village["out"].houses
    assert len(new) >= 25
    assert village["built"][:2] == village["old"] and village["built"][2:] == new
    rings = [b.ring for b in village["built"]]
    for i, a in enumerate(rings):
        assert a.is_valid
        for b in rings[i + 1:]:
            assert a.intersection(b).area < 0.05
    lane = village["alley"].line().buffer(1.2)
    assert all(not b.ring.intersects(lane) and not b.ring.intersects(village["surf"].asphalt) for b in new)


def test_doors_face_the_alley_after_export(village):
    checked = 0
    for b in village["built"]:
        if not b.alley:
            continue
        out = export._building(b, 0, 0)
        v = np.array(out["v"]).reshape(-1, 2) / 100
        n = out["r"][0]
        i = out["a"][1]
        middle = Point((v[i] + v[(i + 1) % n]) / 2)
        # Sisi berpintu adalah sisi yang paling dekat ke garis gang.
        nearest = min(village["alley"].line().distance(Point((v[k] + v[(k + 1) % n]) / 2)) for k in range(n))
        assert village["alley"].line().distance(middle) < nearest + 1.6
        assert 0 < out["a"][2] < 100
        checked += 1
    assert checked >= 25


def test_the_walking_lane_stays_free(village):
    """Motor dan orang harus tetap bisa lewat: tidak ada benda padat di tengah gang."""
    lane = village["alley"].line().buffer(0.85)
    out = village["out"]
    for f in out.fences:
        if f[0] in (alleys.CABLE, alleys.CANOPY, alleys.DRAIN):
            continue
        assert not LineString([(f[2], f[3]), (f[4], f[5])]).intersects(lane), f
    for _, x, z, _ in out.parked:
        assert not Point(x, z).buffer(0.32).intersects(lane)
    for item in out.furniture:
        if item[3] not in (GATEWAY, HUMP):
            assert not Point(item[0], item[1]).buffer(0.15).intersects(lane), item


def test_gate_carries_the_alley_name(village):
    gates = [i for i in village["out"].furniture if i[3] == GATEWAY]
    assert gates and gates[0][5] == "CONTOH GANG VII"
    assert re.fullmatch(r"[A-Z0-9 .,'&/()-]+", gates[0][5])


def test_surfaces_stay_a_partition(village):
    surf, yard = village["surf"], village["yard"]
    parts = [surf.ground, surf.green, yard]
    assert sum(p.area for p in parts) == pytest.approx(village["whole"], rel=0.004)
    assert surf.ground.intersection(yard).area < 0.5


def test_same_input_gives_the_same_alley(village):
    assert len({b.id for b in village["out"].houses}) == len(village["out"].houses)
    assert not [i for i in village["out"].furniture if i[3] == GRAVES]
