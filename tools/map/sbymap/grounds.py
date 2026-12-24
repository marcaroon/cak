"""Halaman tempat khas: rumput, plaza, pagar, dan deretan palem di sekitar gedungnya.

Ukurannya ditulis di `icons.*.grounds` pada config.json dalam arah hadap gedung:
u ke kanan dan v ke arah muka, dalam meter dari titik berat denahnya. Bentuk akhirnya
selalu dipotong jalan, trotoar, dan gedung, jadi rumput tidak pernah menimpa jalan.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

from shapely.geometry import LineString, Point, Polygon
from shapely.geometry.base import BaseGeometry
from shapely.ops import linemerge, unary_union
from shapely.prepared import prep

from .props import PALM
from .surfaces import Surfaces, clean, polygons

#: Pagar tempat khas; nomor yang sama dengan FENCE.palace di src/game/world/layers.ts.
PALACE = 11
FENCE_INSET = 0.45


@dataclass
class Grounds:
    plaza: BaseGeometry = field(default_factory=Polygon)
    whole: BaseGeometry = field(default_factory=Polygon)
    fences: list = field(default_factory=list)
    trees: list = field(default_factory=list)


class Frame:
    """Arah hadap gedung: `angle` derajat dari timur, berlawanan jarum jam."""

    def __init__(self, x: float, z: float, angle: float):
        self.x, self.z = x, z
        self.c, self.s = math.cos(math.radians(angle)), math.sin(math.radians(angle))

    def at(self, u: float, v: float) -> tuple[float, float]:
        return self.x + u * self.c + v * self.s, self.z - u * self.s + v * self.c

    def rect(self, u0: float, u1: float, v0: float, v1: float) -> Polygon:
        return Polygon([self.at(u0, v0), self.at(u1, v0), self.at(u1, v1), self.at(u0, v1)])


def reserved(cfg: dict, centers: dict) -> BaseGeometry:
    """Rumput dan plaza tempat khas sebelum dipotong jalan. Taman umum tidak mengisi atau membuat jalan setapak di sini."""
    parts = []
    for key, spec in cfg.get("icons", {}).items():
        plan = spec.get("grounds")
        if plan:
            f = Frame(*centers[key], spec["angle"])
            parts += [f.rect(*r) for r in (*plan.get("plaza", []), *plan.get("lawn", []))]
            parts += [Point(f.at(u, v)).buffer(r) for u, v, r in plan.get("discs", [])]
    return unary_union(parts)


def dress_grounds(cfg: dict, surf: Surfaces, forecourt: BaseGeometry, built: list) -> Grounds:
    """Ubah tanah kosong di sekitar tempat khas menjadi halamannya; `surf` ikut diperbarui."""
    out = Grounds()
    solid = unary_union([b.ring for b in built if not b.min_height])
    street = unary_union([surf.sidewalk, surf.asphalt, surf.paving])
    for key, spec in cfg.get("icons", {}).items():
        plan = spec.get("grounds")
        if not plan:
            continue
        own = next(b for b in built if b.landmark == key)
        f = Frame(own.ring.centroid.x, own.ring.centroid.y, spec["angle"])
        open_land = unary_union([surf.ground, surf.green, forecourt]).intersection(Point(f.x, f.z).buffer(200))
        plaza = unary_union([*(f.rect(*r) for r in plan.get("plaza", [])), *(Point(f.at(u, v)).buffer(r) for u, v, r in plan.get("discs", []))]).intersection(open_land)
        lawn = unary_union([f.rect(*r) for r in plan.get("lawn", [])]).intersection(open_land).difference(plaza)
        surf.green = clean(unary_union([surf.green.difference(plaza), lawn]), tol=0.02, min_area=0.5)
        surf.ground = clean(surf.ground.difference(unary_union([plaza, lawn])), tol=0.02, min_area=0.2)
        forecourt = forecourt.difference(lawn)
        out.plaza = unary_union([out.plaza, plaza])
        out.whole = unary_union([out.whole, plaza, lawn])
        if "fence" in plan:
            yard = f.rect(*plan["fence"]["rect"]).difference(solid.buffer(0.3))
            gates = unary_union([f.rect(*r) for r in plan["fence"]["gates"]])
            out.fences += _railing(yard.difference(street), street, gates, plan["fence"]["tone"])
        free = prep(open_land.buffer(-0.9).difference(solid.buffer(1.4)))
        for u0, v0, u1, v1, n in plan.get("palms", []):
            for i in range(n):
                t = i / max(1, n - 1)
                x, z = f.at(u0 + (u1 - u0) * t, v0 + (v1 - v0) * t)
                if free.contains(Point(x, z)):
                    out.trees.append([round(x, 2), round(z, 2), round(0.92 + 0.12 * math.sin(i * 2.4), 2), PALM])
    out.plaza = clean(out.plaza, tol=0.02, min_area=0.5) if not out.plaza.is_empty else out.plaza
    return out


def _railing(yard: BaseGeometry, street: BaseGeometry, gates: BaseGeometry, tone: float) -> list:
    """Pagar mengikuti tepi trotoar, terputus di gerbang."""
    near = street.buffer(FENCE_INSET + 0.35)
    fences = []
    for p in polygons(yard.buffer(-FENCE_INSET, join_style="mitre")):
        line = p.simplify(0.3).exterior.intersection(near).difference(gates)
        merged = linemerge(line) if line.geom_type == "MultiLineString" else line
        for part in getattr(merged, "geoms", [merged]):
            pts = list(part.coords) if isinstance(part, LineString) else []
            for a, b in zip(pts, pts[1:]):
                if math.dist(a, b) > 0.8:
                    fences.append([PALACE, tone, *(round(v, 2) for v in (*a, *b))])
    return fences


def keep_clear(items: list, whole: BaseGeometry, at: int) -> list:
    """Buang gerobak, ilalang, dan pagar acak yang jatuh di halaman tempat khas. `at`: letak x di tiap isi."""
    if whole.is_empty:
        return items
    inside = prep(whole.buffer(0.7))
    return [i for i in items if not inside.contains(Point(i[at], i[at + 1]))]
