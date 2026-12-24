"""Kegunaan gedung umum: masjid, sekolah, bank, dan seterusnya, dari tag OSM di gedung, lahan, atau titiknya."""
from __future__ import annotations

from shapely import STRtree
from shapely.geometry import Point, Polygon

from .osm import OsmData

# Halaman sekolah boleh luas; bank dan minimarket yang lahannya lebih luas dari ini pasti salah gambar.
MAX_AREA = {"school": 60000, "government": 30000, "market": 30000, "church": 12000, "mosque": 12000}
WORSHIP = {"muslim": "mosque", "christian": "church", "buddhist": "temple", "confucian": "temple", "taoist": "temple", "hindu": "temple"}
BUILDING_KINDS = {"mosque": "mosque", "church": "church", "cathedral": "church", "temple": "temple", "school": "school", "kindergarten": "school", "university": "school", "hotel": "hotel", "government_office": "government", "governor_office": "government", "village_office": "government", "government": "government"}
# Yang tampil lebih khas didahulukan bila satu gedung memuat beberapa tempat.
RANK = ("mosque", "church", "temple", "market", "school", "hotel", "government", "bank", "dealer", "minimarket")


def use_of(tags: dict) -> str:
    amenity, shop = tags.get("amenity"), tags.get("shop")
    if amenity == "place_of_worship":
        return WORSHIP.get(tags.get("religion", ""), "")
    if amenity in ("school", "kindergarten", "college", "university"):
        return "school"
    if amenity == "marketplace":
        return "market"
    if amenity == "bank":
        return "bank"
    if amenity in ("townhall", "police", "post_office", "courthouse") or tags.get("office") == "government":
        return "government"
    if tags.get("tourism") in ("hotel", "hostel", "guest_house", "motel"):
        return "hotel"
    if shop in ("car", "motorcycle"):
        return "dealer"
    if shop in ("convenience", "supermarket"):
        return "minimarket"
    return BUILDING_KINDS.get(tags.get("building", ""), "")


class Uses:
    """Menjawab kegunaan sebuah denah. Titik harus di dalam denah; lahan harus memuat titik tengahnya."""

    def __init__(self, places: OsmData | None):
        self.grounds: list[tuple[str, Polygon]] = []
        self.spots: list[tuple[str, Point]] = []
        if places:
            for nid, tags in places.node_tags.items():
                use = use_of(tags)
                if use and nid in places.node_xy:
                    self.spots.append((use, Point(places.node_xy[nid])))
            for wid, way in places.ways.items():
                use = use_of(way["tags"])
                pts = places.coords(wid)
                if not use or "building" in way["tags"] or len(pts) < 4 or way["nodes"][0] != way["nodes"][-1]:
                    continue
                ground = Polygon(pts).buffer(0)
                if ground.area <= MAX_AREA.get(use, 5000):
                    self.grounds.append((use, ground))
        self.ground_tree = STRtree([g for _, g in self.grounds])
        self.spot_tree = STRtree([p for _, p in self.spots])

    def find(self, ring: Polygon, tags: dict) -> tuple[str, int]:
        """Kegunaan dan nomor lahannya; -1 bila gedung itu berdiri sendiri."""
        own = use_of(tags)
        middle = ring.representative_point()
        grounds = [int(i) for i in self.ground_tree.query(middle, predicate="intersects")]
        if own:
            return own, next((i for i in grounds if self.grounds[i][0] == own), -1)
        found = [(self.grounds[i][0], i) for i in grounds] + [(self.spots[i][0], -1) for i in self.spot_tree.query(ring, predicate="intersects")]
        # Gedung kecil di lahan besar biasanya pos atau kantin; gedung besar jarang seluruhnya minimarket.
        found = [f for f in found if not (f[0] in ("minimarket", "bank") and ring.area > 1500)]
        return min(found, key=lambda f: (RANK.index(f[0]), f[1])) if found else ("", -1)
