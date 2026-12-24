"""Catatan perluasan peta harus terbaca dan menghasilkan daftar kerja."""
import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import todo  # noqa: E402

AREA = {
    "config": {"title": "Uji", "version": "1", "streets": {"Jalan A": {"sidewalk": 4}}, "landmarks": {"x": {"osm": "w1"}}, "facades": {}},
    "manifest": {"stats": {"buildingHeightSource": {"estimate": 1500, "height": 20}}},
    "graph": {"names": ["Jalan A", "Jalan B"], "edges": [{"n": 0, "c": "primary", "p": [0, 0, 900, 0]}, {"n": 1, "c": "primary", "p": [0, 0, 900, 0]}]},
    "buildings": [{"id": "w1"}, {"id": "w2.1"}],
    "osm": [{"type": "way", "id": 1, "tags": {"name": "Sudah", "tourism": "museum"}}, {"type": "way", "id": 2, "tags": {"name": "Belum", "tourism": "museum"}}, {"type": "way", "id": 3, "tags": {"name": "Di luar peta", "tourism": "museum"}}],
}


def test_semua_catatan_sah():
    items = todo.load_items()
    assert {i["mode"] for i in items} == set(todo.MODES)


def test_wilayah_menyebut_yang_belum_dikerjakan():
    text = todo.report(todo.load_items(), AREA)
    assert "1.500 dari 1.520 gedung" in text
    assert "Belum dibuat khusus (1): Belum" in text
    assert "Belum diukur (1): Jalan B" in text


def test_catatan_salah_ditolak(tmp_path):
    good = todo.load_items()[0]
    (tmp_path / "a.json").write_text(json.dumps([good, good]), encoding="utf-8")
    with pytest.raises(SystemExit):
        todo.load_items(tmp_path)
