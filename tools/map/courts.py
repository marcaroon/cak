"""Lapangan basket dari OSM (`leisure=pitch`) menjadi berkas kecil yang dibaca permainan.

Hanya lapangan di dalam batas peta, yang lantainya terbuka, yang ditulis. Peta
tidak ikut berubah: ring, papan, dan garisnya digambar oleh CourtView.ts.

    python tools/map/courts.py
"""
from __future__ import annotations

import json
import math
from pathlib import Path

from sbymap import venv

venv.ensure()

from shapely.geometry import LineString, Point, Polygon  # noqa: E402
from shapely.ops import unary_union  # noqa: E402

from sbymap.projection import LocalProjection  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
MAP = ROOT / "public/maps/surabaya-pusat"
OUT = ROOT / "src/game/people/acts/courts.json"
# Ukuran lapangan yang masih bisa dipakai menembak; yang lebih besar dipotong ke ukuran baku.
SIZE = {"length": (12.0, 28.0), "width": (8.0, 15.0)}
CM = 0.01


def polygons(flat: dict, origin: list[float]) -> list[Polygon]:
    v, i = flat["v"], flat["i"]
    return [Polygon([(origin[0] + v[2 * k] * CM, origin[1] + v[2 * k + 1] * CM) for k in i[n:n + 3]]) for n in range(0, len(i), 3)]


def main() -> None:
    version = json.loads((MAP / "latest.json").read_text(encoding="utf-8"))["version"]
    folder = MAP / version
    manifest = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))
    origin = json.loads((ROOT / "tools/map/config.json").read_text(encoding="utf-8"))["origin"]
    projection = LocalProjection.create(manifest["crs"], origin["lon"], origin["lat"])
    osm = json.loads((ROOT / "tools/map/raw/tunjungan.osm.json").read_text(encoding="utf-8"))["elements"]
    nodes = {e["id"]: (e["lon"], e["lat"]) for e in osm if e["type"] == "node"}
    boundary = Polygon(manifest["boundary"])
    chunks = {}

    def around(x: float, z: float) -> list[dict]:
        out = []
        size = manifest["chunkSize"]
        for i in range(-1, 2):
            for j in range(-1, 2):
                key = f"{math.floor(x / size) + i}_{math.floor(z / size) + j}"
                if key not in chunks and key in manifest["chunks"]:
                    chunks[key] = json.loads((folder / "chunks" / f"{key}.json").read_text(encoding="utf-8"))
                if key in chunks:
                    out.append(chunks[key])
        return out

    courts, skipped = [], []
    for e in osm:
        tags = e.get("tags", {})
        if e["type"] != "way" or tags.get("leisure") != "pitch" or tags.get("sport") not in ("basketball", "multi"):
            continue
        ring = [projection.to_local(*nodes[n]) for n in e["nodes"] if n in nodes]
        area = Polygon([(float(x), float(z)) for x, z in ring])
        box = list(area.minimum_rotated_rectangle.exterior.coords)
        (ax, az), (bx, bz), (cx, cz) = box[0], box[1], box[2]
        a, b = math.dist((ax, az), (bx, bz)), math.dist((bx, bz), (cx, cz))
        (length, width), (dx, dz) = ((a, b), (bx - ax, bz - az)) if a > b else ((b, a), (cx - bx, cz - bz))
        x, z = area.centroid.x, area.centroid.y
        why = None
        if not boundary.buffer(-12).contains(Point(x, z)):
            why = "di luar batas"
        elif length < SIZE["length"][0] or width < SIZE["width"][0]:
            why = f"terlalu kecil {length:.1f} x {width:.1f}"
        if why:
            skipped.append((e["id"], why))
            continue
        near = around(x, z)
        length, width = min(length, SIZE["length"][1]), min(width, SIZE["width"][1])
        angle = math.atan2(dx, dz)
        ux, uz = math.sin(angle), math.cos(angle)
        corners = [(x + ux * s * length / 2 + uz * t * width / 2, z + uz * s * length / 2 - ux * t * width / 2) for s, t in ((1, 1), (1, -1), (-1, -1), (-1, 1))]
        floor = Polygon(corners)
        blocked = [p for c in near for b in c["buildings"] for p in polygons(b, c["origin"]) if p.is_valid and p.intersects(floor)]
        covered = floor.intersection(unary_union(blocked)).area / floor.area if blocked else 0
        trees = [t for c in near for t in c["trees"] if floor.contains(Point(c["origin"][0] + t[0] * CM, c["origin"][1] + t[1] * CM))]
        fences = [f for c in near for f in c["fences"] if LineString([(c["origin"][0] + f[2] * CM, c["origin"][1] + f[3] * CM), (c["origin"][0] + f[4] * CM, c["origin"][1] + f[5] * CM)]).intersects(floor)]
        if covered > 0.02 or trees or fences:
            skipped.append((e["id"], f"tertutup gedung {covered:.0%}, {len(trees)} pohon, {len(fences)} pagar"))
            continue
        courts.append({"osm": e["id"], "x": round(x, 2), "z": round(z, 2), "yaw": round(angle, 4), "length": round(length, 1), "width": round(width, 1)})
    courts.sort(key=lambda c: c["osm"])
    rows = ",\n".join(f"  {json.dumps(c)}" for c in courts)
    OUT.write_text(f"[\n{rows}\n]\n", encoding="utf-8", newline="\n")
    print(f"{len(courts)} lapangan ditulis ke {OUT.relative_to(ROOT)}")
    for way, why in skipped:
        print(f"lewat {way}: {why}")


if __name__ == "__main__":
    main()
