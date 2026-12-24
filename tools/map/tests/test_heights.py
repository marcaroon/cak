"""Uji pembacaan tinggi gedung dengan raster buatan; tidak memerlukan berkas asli."""
import json
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest
from shapely.geometry import Polygon, box
from shapely.geometry.polygon import orient

from sbymap.buildings import Part, _buried, _height, _masses
from sbymap.heights import HeightField
from sbymap.uses import Uses, use_of

CFG = json.loads((Path(__file__).resolve().parents[1] / "config.json").read_text(encoding="utf-8"))


def field(*blocks, blur=5):
    """Raster 200 m x 200 m berisi balok (x0, z0, x1, z1, tinggi), dikaburkan seperti citra satelit."""
    h = np.zeros((400, 400), np.float32)
    for x0, z0, x1, z1, top in blocks:
        h[int(z0 * 2):int(z1 * 2), int(x0 * 2):int(x1 * 2)] = top
    kernel = np.ones(blur * 2) / (blur * 2)
    for axis in (0, 1):
        h = np.apply_along_axis(lambda v: np.convolve(v, kernel, "same"), axis, h)
    return HeightField(h, (h > 1.5).astype(np.float32), (0.0, 0.0), 0.5)


def test_menara_dipisahkan_dari_kakinya():
    f = field((20, 20, 100, 80, 18), (40, 30, 70, 55, 80))
    masses = f.split(box(20, 20, 100, 80))
    towers = [m for m in masses if m.tower]
    feet = [m for m in masses if not m.tower]
    assert len(towers) == 1
    assert towers[0].height == pytest.approx(80, abs=4)
    assert towers[0].ring.intersection(box(40, 30, 70, 55)).area > 0.85 * 750
    assert towers[0].ring.area < 1.25 * 750
    assert max(feet, key=lambda m: m.ring.area).height == pytest.approx(18, abs=3)
    # Tidak ada bagian yang bertumpuk, supaya dindingnya tidak berkedip.
    for i, a in enumerate(masses):
        for b in masses[i + 1:]:
            assert a.ring.intersection(b.ring).area < 0.5


def test_gedung_rata_tidak_dipecah():
    f = field((20, 20, 100, 80, 30))
    assert f.split(box(20, 20, 100, 80)) == []


def test_rumah_kecil_tidak_ikut_setinggi_menara_di_sebelahnya():
    f = field((50, 50, 90, 90, 80), (40, 60, 49, 70, 5))
    assert f.read(box(40, 60, 49, 70)).height <= 11
    assert f.read(box(50, 50, 90, 90)).height > 70


def test_denah_tanpa_gedung_di_citra_tidak_punya_tinggi():
    assert field((20, 20, 40, 40, 10)).read(box(100, 100, 120, 120)) is None


def test_tag_dan_satelit_saling_memeriksa():
    lot = box(0, 0, 30, 30)
    pick = lambda tags, seen, **k: _height(Part(lot, tags, seen, **k), True, 0.5, CFG)
    assert pick({"height": "60.3"}, 62.0) == (60.3, 15, "height")
    # Tag 6 m pada gedung yang terlihat setinggi 25 m jelas jumlah lantai yang salah tempat.
    assert pick({"height": "6"}, 25.0)[2] == "satellite"
    assert pick({"building:levels": "10"}, 41.0) == (41.0, 10, "satellite")
    # Orang yang menghitung sepuluh lantai lebih dipercaya daripada bayangan menara di sebelahnya.
    assert pick({"building:levels": "10"}, 85.0) == (pytest.approx(40.2), 10, "levels")
    # Lantai kaki menara tidak berlaku untuk menaranya.
    assert pick({"building:levels": "5"}, 85.0, tower=True, split=True) == (85.0, 0, "satellite")
    assert pick({}, None)[2] == "estimate"


def test_bagian_gedung_osm_didahulukan():
    ring = box(20, 20, 100, 80)
    tower = box(40, 30, 70, 55)
    parts = _masses(ring, {"name": "Hotel"}, [(tower, {"building:levels": "20"})], field((20, 20, 100, 80, 16), (40, 30, 70, 55, 78)))
    assert [p.tower for p in parts] == [True, False]
    assert parts[0].ring.area == pytest.approx(750, rel=0.02)
    assert parts[1].ring.area == pytest.approx(4800 - 750, rel=0.02)
    assert parts[1].measured == pytest.approx(16, abs=3)


def test_kegunaan_gedung():
    assert use_of({"amenity": "place_of_worship", "religion": "muslim"}) == "mosque"
    assert use_of({"shop": "convenience"}) == "minimarket"
    assert use_of({"building": "yes"}) == ""
    uses = Uses(None)
    uses.grounds = [("school", Polygon([(0, 0), (50, 0), (50, 50), (0, 50)]))]
    from shapely import STRtree
    uses.ground_tree = STRtree([g for _, g in uses.grounds])
    assert uses.find(box(10, 10, 20, 20), {"building": "yes"}) == ("school", 0)
    assert uses.find(box(60, 10, 70, 20), {"building": "yes"}) == ("", -1)


def test_muka_yang_tertutup_bagian_lain_bukan_muka():
    tower, foot = [SimpleNamespace(ring=orient(r, -1.0)) for r in (box(0, 0, 20, 20), box(0, 20, 20, 24))]
    middle = lambda b, i: [(b.ring.exterior.coords[i][k] + b.ring.exterior.coords[i + 1][k]) / 2 for k in (0, 1)]
    hidden = [middle(tower, i) for i in range(4) if _buried(tower, i, [tower, foot])]
    assert hidden == [[10, 20]]
    assert [middle(foot, i) for i in range(4) if _buried(foot, i, [tower, foot])] == [[10, 20]]
