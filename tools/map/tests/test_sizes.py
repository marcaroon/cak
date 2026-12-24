"""Ukuran yang digambar pipeline harus sama dengan tabel di src/game/world/streetSizes.json."""
import json
import math
from pathlib import Path

import pytest
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

from sbymap import markings, props, roads, surfaces, yards
from sbymap.osm import OsmData
from sbymap.projection import LocalProjection
from sbymap.sizes import size

CFG = json.loads((Path(__file__).resolve().parents[1] / "config.json").read_text(encoding="utf-8"))
AREA = box(-60, -60, 460, 60)


def town(name="Jalan Uji", cls="secondary", tags=None, **extra):
    proj = LocalProjection.create(CFG["crs"], CFG["origin"]["lon"], CFG["origin"]["lat"])
    nodes = {1: (0.0, 0.0), 2: (200.0, 0.0), 3: (400.0, 0.0)}
    way = {"highway": cls, "name": name, "oneway": "yes", "lanes": "3", **extra}
    osm = OsmData("uji", nodes, tags or {}, {10: {"nodes": [1, 2, 3], "tags": way}}, {}, proj)
    found = roads.extract_roads(osm, CFG)
    return osm, found, surfaces.build_surfaces(osm, found, Polygon(), AREA, CFG)


def sides(shape):
    ring = list(shape.minimum_rotated_rectangle.exterior.coords)
    return sorted((math.dist(ring[0], ring[1]), math.dist(ring[1], ring[2])))


def marks(osm, found, surf, stops=(), lots=()):
    return surfaces.polygons(markings.build_markings(osm, found, surf.asphalt, surf.junctions, AREA, stops, lots))


def test_garis_lajur_dan_tepi():
    shapes = [sides(p) for p in marks(*town())]
    dashes = [s for s in shapes if s[1] < 10]
    assert dashes and all(s[0] == pytest.approx(size("laneLine"), abs=0.01) for s in dashes)
    assert max(s[1] for s in dashes) == pytest.approx(size("dashLength"), abs=0.02)
    edges = [s for s in shapes if s[1] > 100]
    assert edges and all(s[0] == pytest.approx(size("edgeLine"), abs=0.01) for s in edges)


def test_jarak_garis_putus():
    rows = {}
    for p in marks(*town()):
        if sides(p)[1] < 10:
            rows.setdefault(round(p.centroid.y, 1), []).append(p.bounds)
    for row in rows.values():
        row.sort()
        for a, b in zip(row, row[1:]):
            assert b[0] - a[2] == pytest.approx(size("dashGap"), abs=0.05)


def test_garis_tengah_dua_arah():
    shapes = marks(*town(oneway="no", lanes="4"))
    centre = [sides(p) for p in shapes if abs(p.centroid.y) < 0.05 and sides(p)[1] > 100]
    assert centre and all(s[0] == pytest.approx(size("centreLine"), abs=0.01) for s in centre)


def test_zebra_cross():
    bars = [p for p in marks(*town(tags={2: {"highway": "crossing"}})) if abs(p.centroid.x - 200) < 0.2 and sides(p)[1] < 10]
    assert len(bars) > 5
    for p in bars:
        assert sides(p) == pytest.approx([size("zebraBar"), size("zebraLength")], abs=0.02)
    rows = sorted(p.bounds for p in bars)
    rows.sort(key=lambda b: b[1])
    for a, b in zip(rows, rows[1:]):
        assert b[1] - a[3] == pytest.approx(size("zebraGap"), abs=0.02)


def test_garis_henti_dan_panah():
    osm, found, surf = town()
    half = found[0].width / 2
    before = unary_union(marks(osm, found, surf))
    after = unary_union(marks(osm, found, surf, [(200.0, 0.0, 0.0, half, True)]))
    added = surfaces.polygons(after.difference(before.buffer(0.02)))
    stop = after.intersection(box(199, -half, 201, half)).difference(before.buffer(0.02))
    assert stop.bounds[2] - stop.bounds[0] == pytest.approx(size("stopLine"), abs=0.02)
    arrows = [p for p in added if 185 < p.centroid.x < 197 and p.area > 0.5]
    assert arrows and all(p.bounds[2] - p.bounds[0] == pytest.approx(size("laneArrow"), abs=0.03) for p in arrows)


@pytest.mark.parametrize("deep, step", [(size("motorBayLength"), "motorBayWidth"), (size("carBayLength"), "carBayWidth")])
def test_petak_parkir(deep, step):
    lines = sorted(p.centroid.x for p in markings.bay_lines(box(0, 0, 30, deep)))
    assert len(lines) > 5
    for a, b in zip(lines, lines[1:]):
        assert b - a == pytest.approx(size(step), abs=0.01)


def test_trotoar_jalan_utama_menurut_data():
    for name, style in CFG["streets"].items():
        assert style["sidewalk"] >= size("sidewalkMin"), name
        assert style["basis"] in ("standar", "kutipan", "cuplikan", "taksiran"), name
        assert style["basis"] == "taksiran" or style.get("note"), name
        _, found, surf = town(name)
        cut = surf.sidewalk.intersection(LineString([(100, 0), (100, 40)]))
        assert cut.length == pytest.approx(style["sidewalk"], abs=0.06), name


def make_props(name="Jalan Yos Sudarso", cls="secondary", tags=None):
    tags = tags or {3: {"highway": "crossing"}}
    osm, found, surf = town(name, cls, tags)
    far = [box(0, 200, 10, 210)]
    items = props.build_props(osm, found, surf.sidewalk, surf.asphalt, surf.junctions, far, {}, AREA)
    return found[0], surf, items


def test_jarak_perabot_dari_aspal():
    road, _, items = make_props(tags={2: {"highway": "crossing"}})
    off = lambda rows: [abs(r[1]) - road.width / 2 for r in rows]  # noqa: E731
    assert items["trees"] and items["signs"]
    assert off(items["trees"]) == pytest.approx([size("treeSetback")] * len(items["trees"]), abs=0.02)
    assert off(items["signs"]) == pytest.approx([size("signSetback")] * len(items["signs"]), abs=0.02)
    bollards = [i for i in items["furniture"] if i[3] == props.BOLLARD]
    # Beberapa tempat bisa sudah ditempati perabot lain.
    assert len(bollards) >= 8
    assert off(bollards) == pytest.approx([size("bollardSetback")] * len(bollards), abs=0.02)


@pytest.mark.parametrize("cls, kind, spacing", [("secondary", props.LAMP_STREET, "lampSpacing"), ("primary", props.LAMP_ARTERIAL, "lampArterialSpacing")])
def test_jarak_lampu(cls, kind, spacing):
    _, _, items = make_props(cls=cls)
    row = sorted(l[0] for l in items["lamps"] if l[1] < 0)
    assert {l[3] for l in items["lamps"]} == {kind}
    gaps = sorted(b - a for a, b in zip(row, row[1:]))
    assert gaps[len(gaps) // 2] == pytest.approx(size(spacing), abs=0.05)


def test_jarak_pohon():
    _, _, items = make_props()
    row = sorted(t[0] for t in items["trees"] if t[1] < 0)
    for a, b in zip(row, row[1:]):
        assert (b - a) / size("treeSpacing") == pytest.approx(round((b - a) / size("treeSpacing")), abs=0.01)


def test_jalur_pemandu():
    _, found, surf = town("Jalan Kranggan")
    path = yards.guiding_path(found, surf, [], [box(0, 200, 10, 210)])
    if not path.is_empty:
        assert min(abs(v) for p in surfaces.polygons(path) for v in (p.bounds[1], p.bounds[3])) >= found[0].width / 2 + size("guidingClear") - size("guidingWidth")
    _, found, surf = town("Jalan Yos Sudarso")
    strips = surfaces.polygons(yards.guiding_path(found, surf, [], [box(0, 200, 10, 210)]))
    assert strips and all(sides(p)[0] == pytest.approx(size("guidingWidth"), abs=0.02) for p in strips)


def test_lorong_parkir_tanpa_kerb_di_selanya():
    proj = LocalProjection.create(CFG["crs"], CFG["origin"]["lon"], CFG["origin"]["lat"])
    nodes, ways = {1: (0.0, 0.0), 2: (0.0, 40.0)}, {}
    for i in range(4):
        x = i * 6.0
        nodes |= {10 + i: (x, 0.0), 20 + i: (x, 40.0)}
        ways[100 + i] = {"nodes": [10 + i, 20 + i], "tags": {"highway": "service"}}
    ways[200] = {"nodes": [10, 11, 12, 13], "tags": {"highway": "service"}}
    ways[201] = {"nodes": [20, 21, 22, 23], "tags": {"highway": "service"}}
    osm = OsmData("uji", nodes, {}, ways, {}, proj)
    surf = surfaces.build_surfaces(osm, roads.extract_roads(osm, CFG), Polygon(), AREA, CFG)
    assert surf.lots
    assert surf.asphalt.contains(Point(3, 20)) and surf.asphalt.contains(Point(9, 20))


def test_jalan_setapak_taman():
    from sbymap import parks

    osm, _, _ = town()
    osm.node_xy.update({30: (50.0, 12.0), 31: (170.0, 12.0), 32: (170.0, 58.0), 33: (50.0, 58.0)})
    osm.ways[300] = {"nodes": [30, 31, 32, 33, 30], "tags": {"leisure": "park", "name": "Taman Uji"}}
    found = roads.extract_roads(osm, CFG)
    surf = surfaces.build_surfaces(osm, found, Polygon(), AREA, CFG)
    lawn = surf.green
    far = parks.Building("w1", box(0, 200, 10, 210), 5, 0, "estimate", 1, 0, 0.1, "", [], None)
    out = parks.build_parks(osm, surf, [far], AREA, CFG, osm.projection, [])
    assert out.names == ["Taman Uji"] and out.trees and out.lamps and out.furniture
    path = lawn.intersection(surf.sidewalk)
    across = path.intersection(LineString([(135, 14), (135, 32)]))
    assert across.length == pytest.approx(size("parkPath"), abs=0.1)
    for x, z, *_ in out.trees:
        assert surf.green.contains(Point(x, z))
