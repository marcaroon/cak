"""WGS 84 <-> koordinat lokal game.

Kontrak yang sama dipakai di src/game/geo/projection.ts:
    X = easting - originE
    Z = -(northing - originN)
sehingga utara = -Z dan satu unit = satu meter grid UTM 49S.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from pyproj import Transformer


@dataclass(frozen=True)
class LocalProjection:
    crs: str
    origin_e: float
    origin_n: float
    _forward: Transformer
    _inverse: Transformer

    @staticmethod
    def create(crs: str, lon: float, lat: float) -> "LocalProjection":
        forward = Transformer.from_crs("EPSG:4326", crs, always_xy=True)
        inverse = Transformer.from_crs(crs, "EPSG:4326", always_xy=True)
        e, n = forward.transform(lon, lat)
        # Origin dibulatkan ke meter penuh agar mudah diperiksa ulang.
        return LocalProjection(crs, float(round(e)), float(round(n)), forward, inverse)

    def to_local(self, lon, lat):
        e, n = self._forward.transform(lon, lat)
        return np.asarray(e) - self.origin_e, -(np.asarray(n) - self.origin_n)

    def to_wgs84(self, x, z):
        return self._inverse.transform(np.asarray(x) + self.origin_e, self.origin_n - np.asarray(z))
