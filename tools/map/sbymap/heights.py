"""Tinggi gedung terukur dari raster Google Open Buildings 2.5D Temporal.

Rasternya hasil taksiran citra satelit: tepinya kabur beberapa meter dan nilainya
mentok sekitar 95 m. Karena itu tinggi dibaca dari sebaran nilai di dalam denah,
menara dipisahkan dari kakinya, dan hasilnya tetap dibandingkan dengan tag OSM.
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from shapely import affinity, contains_xy
from shapely.geometry import Polygon, box
from shapely.ops import unary_union

from .surfaces import polygons

# Di bawah peluang ini satelit tidak melihat gedung di denah itu.
MIN_PRESENCE = 0.3
# Dekat batas raster, jadi menara sebenarnya bisa lebih tinggi.
SATURATED = 92.0


@dataclass
class Reading:
    p25: float
    median: float
    p75: float
    p90: float
    presence: float

    @property
    def height(self) -> float:
        """Gedung rendah dibaca dari nilai tengah; menara dari kuartil atas karena tepinya kabur."""
        t = min(1.0, max(0.0, (self.median - 12) / 14))
        return self.median + (self.p75 - self.median) * t


@dataclass
class Mass:
    """Satu bagian gedung yang tingginya kira-kira rata."""
    ring: Polygon
    height: float
    tower: bool


class HeightField:
    def __init__(self, height: np.ndarray, presence: np.ndarray, corner: tuple[float, float], step: float):
        self.height, self.presence, self.step = height, presence, step
        self.x0, self.z0 = corner

    @classmethod
    def load(cls, path: Path) -> "HeightField":
        with np.load(path) as f:
            return cls(f["height"].astype(np.float32) / 2, f["presence"].astype(np.float32) / 10, tuple(map(float, f["corner"])), float(f["step"]))

    def _window(self, shape):
        a, b, c, d = shape.bounds
        i0, i1 = max(0, math.floor((a - self.x0) / self.step)), min(self.height.shape[1], math.ceil((c - self.x0) / self.step))
        j0, j1 = max(0, math.floor((b - self.z0) / self.step)), min(self.height.shape[0], math.ceil((d - self.z0) / self.step))
        if i1 <= i0 or j1 <= j0:
            return None
        xs = self.x0 + (np.arange(i0, i1) + 0.5) * self.step
        zs = self.z0 + (np.arange(j0, j1) + 0.5) * self.step
        gx, gz = np.meshgrid(xs, zs)
        return self.height[j0:j1, i0:i1], self.presence[j0:j1, i0:i1], contains_xy(shape, gx, gz), xs, zs

    def read(self, shape) -> Reading | None:
        """None bila denahnya di luar raster, terlalu kecil, atau satelit tidak melihat gedung."""
        w = self._window(shape)
        if w is None or w[2].sum() < 12:
            return None
        values, seen = w[0][w[2]], float(w[1][w[2]].mean())
        if seen < MIN_PRESENCE:
            return None
        p25, median, p75, p90 = (float(v) for v in np.percentile(values, [25, 50, 75, 90]))
        # Denah kecil di kaki menara ikut terbaca tinggi karena raster tetangganya merembes.
        if shape.area < 220 and median > 11 and p90 - p25 > 0.45 * median:
            low = min(p25, 11.0)
            return Reading(low, low, low, low, seen)
        return Reading(p25, median, p75, p90, seen)

    def split(self, ring: Polygon) -> list[Mass]:
        """Pisahkan menara dari kakinya. Kosong bila gedungnya satu tinggi saja."""
        if ring.area < 420:
            return []
        now = self.read(ring)
        w = self._window(ring)
        if now is None or w is None or now.p90 < 24:
            return []
        values, _, inside, xs, zs = w
        top = float(np.percentile(values[inside], 95))
        low = float(np.percentile(values[inside], 15))
        if top - low < max(12.0, 0.34 * top):
            return []
        # Raster menara melandai di tepinya, jadi batas dindingnya ada di setengah tinggi.
        line = (top + max(low, 0.25 * top)) / 2
        towers = []
        for blob in _outlines((values > line) & inside, xs, zs, self.step):
            shape = _regular(blob, ring)
            if shape is None or shape.area < 130:
                continue
            core = shape.buffer(-2.5)
            reading = self.read(core if core.area > 40 else shape)
            if reading and reading.p75 > low + 10:
                towers.append((shape, reading.p75))
        # Beda tinggi yang kecil hanyalah riak raster di atas satu atap yang luas.
        around = ring.difference(unary_union([t[0] for t in towers]).buffer(4)) if towers else Polygon()
        foot = self.read(around) if around.area > 60 else None
        towers = [t for t in towers if t[1] > 1.45 * (foot.median if foot else low)]
        if not towers:
            return []
        towers.sort(key=lambda t: -t[1])
        taken, masses = Polygon(), []
        for shape, height in towers:
            for part in polygons(shape.difference(taken.buffer(0.4))):
                part = part.buffer(-1.5, join_style="mitre").buffer(1.5, join_style="mitre")
                for p in polygons(part):
                    if p.area > 130:
                        masses.append(Mass(p, height, True))
            taken = taken.union(shape)
        towers_area = unary_union([m.ring for m in masses])
        rest = ring.difference(towers_area.buffer(0.02))
        if rest.area < 0.14 * ring.area or not masses:
            return []
        for p in polygons(rest.buffer(-0.9, join_style="mitre").buffer(0.9, join_style="mitre").intersection(ring)):
            if p.area < 14:
                continue
            away = p.difference(towers_area.buffer(4))
            reading = self.read(away) if away.area > 30 else None
            height = reading.median if reading else min(low, 0.4 * top)
            masses.append(Mass(p, max(4.0, height), False))
        return masses


def _outlines(mask: np.ndarray, xs: np.ndarray, zs: np.ndarray, step: float) -> list[Polygon]:
    """Gabungkan sel yang benar menjadi poligon, lewat deretan sel per baris."""
    runs = []
    for j in range(mask.shape[0]):
        edge = np.flatnonzero(np.diff(np.concatenate([[0], mask[j].astype(np.int8), [0]])))
        for a, b in zip(edge[::2], edge[1::2]):
            runs.append(box(xs[0] + (a - 0.5) * step, zs[j] - step / 2, xs[0] + (b - 0.5) * step, zs[j] + step / 2))
    if not runs:
        return []
    smooth = unary_union(runs).buffer(-2).buffer(4).buffer(-2)
    return [Polygon(p.exterior) for p in polygons(smooth) if p.area > 60]


def _regular(blob: Polygon, ring: Polygon) -> Polygon | None:
    """Luruskan gumpalan menjadi persegi yang searah dinding gedungnya bila bentuknya memang mendekati itu."""
    angle = _main_angle(ring)
    turned = affinity.rotate(blob, -angle, origin=(0, 0), use_radians=True)
    x0, z0, x1, z1 = turned.bounds
    frame = box(x0, z0, x1, z1)
    if turned.area > 0.7 * frame.area:
        # Luasnya disamakan dengan gumpalan, karena sudutnya membulat di raster.
        k = math.sqrt(turned.area / frame.area)
        shape = affinity.rotate(affinity.scale(frame, k, k), angle, origin=(0, 0), use_radians=True)
    else:
        shape = blob.simplify(1.8)
    # Dinding menara yang hampir berimpit dengan dinding gedung dianggap memang satu dinding.
    grown = shape.buffer(2.2, join_style="mitre").intersection(ring)
    shape = shape.intersection(ring).union(grown.difference(ring.buffer(-2.2, join_style="mitre")).buffer(0.01))
    parts = polygons(shape.buffer(0.05, join_style="mitre").buffer(-0.05, join_style="mitre").intersection(ring))
    return max(parts, key=lambda p: p.area).simplify(0.4) if parts else None


def _main_angle(ring: Polygon) -> float:
    """Arah dinding terbanyak, dihitung menurut panjangnya, dalam seperempat putaran."""
    pts = list(ring.exterior.coords)
    x = y = 0.0
    for (ax, az), (bx, bz) in zip(pts, pts[1:]):
        length, a = math.hypot(bx - ax, bz - az), 4 * math.atan2(bz - az, bx - ax)
        x += length * math.cos(a)
        y += length * math.sin(a)
    return math.atan2(y, x) / 4
