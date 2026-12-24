"""Pemotongan chunk, triangulasi, dan penulisan berkas siap main."""
from __future__ import annotations

import json
import math
from collections import defaultdict
from pathlib import Path

import mapbox_earcut as earcut
import numpy as np
from shapely.geometry import LineString, Point, Polygon, box
from shapely.geometry.base import BaseGeometry
from shapely.geometry.polygon import orient
from shapely.prepared import prep

from .surfaces import polygons

CM = 100


def chunk_id(cx: int, cz: int) -> str:
    return f"{cx}_{cz}"


def triangulate(polys: list[Polygon], ox: float, oz: float) -> dict:
    """Vertex dalam sentimeter bulat relatif ke pojok chunk; segitiga menghadap +Y."""
    verts: list[int] = []
    index: list[int] = []
    for poly in polys:
        poly = orient(poly, 1.0)
        rings = [np.asarray(poly.exterior.coords)[:-1]] + [np.asarray(r.coords)[:-1] for r in poly.interiors]
        rings = [r for r in rings if len(r) >= 3]
        flat = np.vstack(rings)
        ends = np.cumsum([len(r) for r in rings]).astype(np.uint32)
        tris = earcut.triangulate_float64(flat, ends).reshape(-1, 3)
        base = len(verts) // 2
        q = np.rint((flat - (ox, oz)) * CM).astype(int)
        verts += q.ravel().tolist()
        for a, b, c in tris:
            pa, pb, pc = q[a], q[b], q[c]
            cross = (pb[0] - pa[0]) * (pc[1] - pa[1]) - (pb[1] - pa[1]) * (pc[0] - pa[0])
            if cross == 0:
                continue
            # Sumbu Z menghadap selatan: putaran positif di (x, z) menghadap -Y, jadi dibalik.
            index += [base + int(a), base + int(c), base + int(b)] if cross > 0 else [base + int(a), base + int(b), base + int(c)]
    return {"v": verts, "i": index}


def lines_in(g: BaseGeometry) -> list[LineString]:
    if g.is_empty:
        return []
    if isinstance(g, LineString):
        return [g]
    return [l for p in getattr(g, "geoms", []) for l in lines_in(p)]


def quantize_line(line: LineString, ox: float, oz: float) -> list[int]:
    return np.rint((np.asarray(line.coords) - (ox, oz)) * CM).astype(int).ravel().tolist()


def road_side(line: LineString, on_road) -> LineString:
    """Arahkan garis tepi supaya aspal selalu berada di sisi (-dz, dx)."""
    votes = 0
    pts = list(line.coords)
    for (ax, az), (bx, bz) in zip(pts, pts[1:]):
        length = math.hypot(bx - ax, bz - az)
        if length < 0.05:
            continue
        nx, nz = -(bz - az) / length * 0.12, (bx - ax) / length * 0.12
        votes += length if on_road.contains(Point((ax + bx) / 2 + nx, (az + bz) / 2 + nz)) else -length
    return line if votes >= 0 else LineString(pts[::-1])


def grid(area: Polygon, size: float) -> list[tuple[int, int]]:
    x0, z0, x1, z1 = area.bounds
    shape = prep(area)
    return [(cx, cz) for cx in range(math.floor(x0 / size), math.ceil(x1 / size)) for cz in range(math.floor(z0 / size), math.ceil(z1 / size))
            if shape.intersects(box(cx * size, cz * size, (cx + 1) * size, (cz + 1) * size))]


def build_chunks(area, size, surfaces, markings, buildings, props, bridges, yard, tactile, fences, patches) -> dict[str, dict]:
    by_chunk = defaultdict(lambda: defaultdict(list))

    def bucket(x: float, z: float) -> tuple[int, int]:
        return math.floor(x / size), math.floor(z / size)

    for b in buildings:
        c = b.ring.representative_point()
        by_chunk[bucket(c.x, c.y)]["buildings"].append(b)
    for key in ("trees", "lamps", "signs", "furniture", "wires", "lids"):
        for item in props[key]:
            by_chunk[bucket(item[0], item[1])][key].append(item)
    for item in fences:
        by_chunk[bucket(item[2], item[3])]["fences"].append(item)
    for line in bridges:
        by_chunk[bucket(*line[len(line) // 2])]["bridges"].append(line)
    edge = surfaces.asphalt.boundary.difference(area.boundary.buffer(0.3))
    alley = surfaces.paving.buffer(0.08)
    kerb, ramp = edge.difference(alley), edge.intersection(alley)
    banks = surfaces.water.boundary.difference(area.boundary.buffer(0.3))
    chunks = {}
    for cx, cz in grid(area, size):
        ox, oz = cx * size, cz * size
        cell = box(ox, oz, ox + size, oz + size)
        own = by_chunk[(cx, cz)]
        data: dict = {"id": chunk_id(cx, cz), "origin": [ox, oz]}
        for name in ("asphalt", "paving", "sidewalk", "ground", "green", "water"):
            data[name] = triangulate([p for p in polygons(getattr(surfaces, name).intersection(cell)) if p.area > 0.01], ox, oz)
        for name, shape in (("yard", yard), ("tactile", tactile), ("patches", patches)):
            data[name] = triangulate([p for p in polygons(shape.intersection(cell)) if p.area > 0.01], ox, oz)
        data["markings"] = triangulate([p for p in polygons(markings.intersection(cell)) if p.area > 0.01], ox, oz)
        on_road = prep(surfaces.asphalt.intersection(cell.buffer(1)))
        for name, source in (("kerbs", kerb), ("ramps", ramp)):
            data[name] = [quantize_line(road_side(l, on_road), ox, oz) for l in lines_in(source.intersection(cell)) if l.length > 0.2]
        data["banks"] = [quantize_line(l, ox, oz) for l in lines_in(banks.intersection(cell)) if l.length > 0.2]
        data["buildings"] = [_building(b, ox, oz) for b in own["buildings"]]
        data["trees"] = [[round((t[0] - ox) * CM), round((t[1] - oz) * CM), t[2], t[3]] for t in own["trees"]]
        data["lamps"] = [[round((t[0] - ox) * CM), round((t[1] - oz) * CM), t[2], t[3]] for t in own["lamps"]]
        data["signs"] = [[round((t[0] - ox) * CM), round((t[1] - oz) * CM), *t[2:]] for t in own["signs"]]
        data["lids"] = [[round((t[0] - ox) * CM), round((t[1] - oz) * CM), t[2]] for t in own["lids"]]
        data["furniture"] = [[round((t[0] - ox) * CM), round((t[1] - oz) * CM), *t[2:]] for t in own["furniture"]]
        data["fences"] = [[f[0], f[1], *(round((v - o) * CM) for v, o in zip(f[2:6], (ox, oz, ox, oz))), *f[6:]] for f in own["fences"]]
        data["wires"] = [[round((v - o) * CM) for v, o in zip(w, (ox, oz, ox, oz))] for w in own["wires"]]
        data["footbridges"] = [[round((v - o) * CM) for p in line for v, o in zip(p, (ox, oz))] for line in own["bridges"]]
        chunks[data["id"]] = data
    return chunks


def _building(b, ox: float, oz: float) -> dict:
    mesh = triangulate([b.ring], ox, oz)
    rings = [len(b.ring.exterior.coords) - 1] + [len(r.coords) - 1 for r in b.ring.interiors]
    out = {"id": b.id, "r": rings, "v": mesh["v"], "i": mesh["i"], "h": round(b.height * CM), "s": b.style, "l": b.levels, "k": round(b.seed, 3)}
    if b.min_height:
        out["m"] = round(b.min_height * CM)
    if b.front:
        # triangulate() membalik cincin ke CCW, jadi indeks sisi ikut dipetakan.
        n = rings[0]
        out["f"] = sorted((n - 1 - i) % n for i in b.front)
    if b.alley:
        n, (character, main, door, *others) = rings[0], b.alley
        out["a"] = [character, (n - 1 - main) % n, door, *((n - 1 - i) % n for i in others)]
    if b.roof:
        cx, cz, hl, hw, ang = b.roof
        out["p"] = [round((cx - ox) * CM), round((cz - oz) * CM), round(hl * CM), round(hw * CM), ang]
    if b.landmark:
        out["lm"] = b.landmark
    if b.solid:
        out["o"] = 1
    if b.height_source == "estimate":
        out["e"] = 1
    if b.use:
        out["u"] = [b.use, int(b.main)]
    return out


def skyline(buildings, lowest: float = 26.0) -> list[dict]:
    """Gedung tinggi untuk garis langit kota; tetap digambar di luar jangkauan chunk, dari titik asal peta."""
    return [_building(b, 0, 0) for b in buildings if b.height >= lowest and not b.landmark and b.style != 5]


def write_json(path: Path, data) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(data, separators=(",", ":"), ensure_ascii=False)
    path.write_text(text, encoding="utf-8", newline="\n")
    return len(text.encode())
