"""Pembaca JSON Overpass. Hanya membaca, tidak mengubah data sumber."""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

from .projection import LocalProjection


@dataclass
class OsmData:
    snapshot: str
    node_xy: dict[int, tuple[float, float]]
    node_tags: dict[int, dict]
    ways: dict[int, dict]
    relations: dict[int, dict]
    projection: LocalProjection = field(repr=False)

    def coords(self, way_id: int) -> list[tuple[float, float]]:
        return [self.node_xy[n] for n in self.ways[way_id]["nodes"] if n in self.node_xy]


def load(path: Path, projection: LocalProjection) -> OsmData:
    raw = json.loads(path.read_text(encoding="utf-8"))
    nodes = [e for e in raw["elements"] if e["type"] == "node"]
    x, z = projection.to_local(np.array([n["lon"] for n in nodes]), np.array([n["lat"] for n in nodes]))
    node_xy = {n["id"]: (float(a), float(b)) for n, a, b in zip(nodes, x, z)}
    node_tags: dict[int, dict] = {n["id"]: n["tags"] for n in nodes if n.get("tags")}
    ways: dict[int, dict] = {}
    relations: dict[int, dict] = {}
    for e in raw["elements"]:
        if e["type"] == "way" and (e["id"] not in ways or e.get("tags")):
            ways[e["id"]] = {"nodes": e.get("nodes", []), "tags": e.get("tags", {})}
        elif e["type"] == "relation":
            relations[e["id"]] = {"members": e.get("members", []), "tags": e.get("tags", {})}
    return OsmData(raw["osm3s"]["timestamp_osm_base"], node_xy, node_tags, ways, relations, projection)
