"""Bangun peta siap main dari snapshot OSM lokal.

    python tools/map/build_map.py

Keluaran deterministik: snapshot, konfigurasi, dan kode yang sama menghasilkan berkas yang sama.
"""
from __future__ import annotations

import gzip
import hashlib
import json
import shutil
import sys
import time
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from sbymap import venv  # noqa: E402

venv.ensure()

from shapely.geometry import Polygon  # noqa: E402
from shapely.ops import unary_union  # noqa: E402

from sbymap import buildings as bld  # noqa: E402
from sbymap.heights import HeightField  # noqa: E402
from sbymap import alleys, export, grounds, markings, osm, parks, props, roads, routes, surfaces, traffic, yards  # noqa: E402
from sbymap.projection import LocalProjection  # noqa: E402

ROOT = HERE.parent.parent


def main() -> None:
    t0 = time.time()

    def log(msg: str) -> None:
        print(f"[{time.time() - t0:5.1f}s] {msg}", flush=True)

    cfg = json.loads((HERE / "config.json").read_text(encoding="utf-8"))
    src = HERE / cfg["source"]["file"]
    proj = LocalProjection.create(cfg["crs"], cfg["origin"]["lon"], cfg["origin"]["lat"])
    data = osm.load(src, proj)
    log(f"OSM dibaca: {len(data.ways)} way, snapshot {data.snapshot}")

    boundary = Polygon([tuple(map(float, proj.to_local(lon, lat))) for lon, lat in cfg["playableBoundary"]])
    area = boundary.buffer(cfg["backdropMargin"], join_style="mitre")
    all_roads = [r for r in roads.extract_roads(data, cfg) if r.line().intersects(area)]
    graph = roads.build_graph(data, all_roads, boundary)
    signals = traffic.build_signals(data, graph)
    log(f"Graf: {len(graph.edges)} edge, {sum(e.core for e in graph.edges)} inti, {len(graph.restrictions)} larangan belok")

    footprints = unary_union([p.buffer(0) for _, p, _ in bld.raw_footprints(data) if p.intersects(area)])
    surf = surfaces.build_surfaces(data, all_roads, footprints, area, cfg)
    log("Permukaan selesai")
    places_osm = osm.load(HERE / cfg["placesSource"]["file"], proj)
    # Gedung yang punya model sendiri tidak dipotong untuk memberi ruang trotoar.
    custom = [v for group in ("landmarks", "facades", "icons") for v in cfg[group].values()]
    modelled = {v["osm"] for v in custom} | {i for v in custom for i in v.get("covers", {})}
    models = unary_union([p.buffer(0) for key, p, _ in bld.raw_footprints(data) if key in modelled])
    built, report = bld.build_buildings(data, all_roads, surfaces.frontage_clear(all_roads, surf.main_road, models), area, cfg, places_osm, HeightField.load(HERE / cfg["heightSource"]["file"]))
    log(f"Gedung: {report}")
    posts = parks.police_posts(data, built, all_roads, boundary)
    report.total = len(built)
    report.by_source = dict(Counter(b.height_source for b in built))
    marks = markings.build_markings(data, all_roads, surf.asphalt, surf.junctions, area, _stop_lines(graph, signals), surf.lots)
    patches = markings.service_patches(all_roads, surf.asphalt, surf.junctions, area)
    centers = {b.landmark: (b.ring.centroid.x, b.ring.centroid.y) for b in built if b.landmark}
    furniture = props.build_props(data, all_roads, surf.sidewalk, surf.asphalt, surf.junctions, [b.ring for b in built], centers, boundary)
    furniture["furniture"] += [[round(x, 2), round(z, 2), round(ang, 3), props.POLICE_POST, half] for x, z, ang, half in posts]
    used = [(i[0], i[1]) for key in ("trees", "lamps", "signs", "furniture") for i in furniture[key]] + [(p[1], p[2]) for p in furniture["parked"]]
    green = parks.build_parks(data, surf, built, boundary, cfg, proj, used, grounds.reserved(cfg, centers))
    for key in ("trees", "lamps", "signs", "furniture"):
        furniture[key] += getattr(green, key)
    log(f"Taman: {len(green.names)} bernama, {green.paths:.0f} m2 jalan setapak, {len(green.trees)} pohon, {len(green.furniture)} perabot, {len(green.lamps)} lampu, {green.medians} median ditanami")
    occupied = [(i[0], i[1]) for key in ("trees", "lamps", "signs", "furniture") for i in furniture[key]] + [(p[1], p[2]) for p in furniture["parked"]]
    forecourt = parks.tidy_frontage(surf, built, all_roads, yards.pave_forecourts(surf, built))
    estate = grounds.dress_grounds(cfg, surf, forecourt, built)
    forecourt = unary_union([forecourt.difference(surf.green), estate.plaza])
    tactile = yards.guiding_path(all_roads, surf, occupied, [b.ring for b in built])
    plots = yards.build_yards(all_roads, surf, built, boundary, occupied)
    kampung, forecourt = alleys.build_alleys(data, all_roads, surf, built, boundary, forecourt, plots, occupied, cfg)
    for key in ("furniture", "trees", "parked"):
        furniture[key] += grounds.keep_clear(getattr(plots, key) + getattr(kampung, key), estate.whole, int(key == "parked"))
    furniture["trees"] += estate.trees
    plots.fences = grounds.keep_clear(plots.fences + kampung.fences, estate.whole, 2) + estate.fences
    log(f"Halaman: {forecourt.area:.0f} m2 pelataran, {len(plots.fences)} ruas pagar, {len(plots.furniture)} isi halaman, {len(plots.trees)} pohon, {len(plots.parked)} motor, {tactile.area / 0.3:.0f} m ubin pemandu")
    log(f"Kampung: {kampung.stats}")
    bridges = props.footbridges(data, area)
    log(f"Properti: {len(furniture['trees'])} pohon, {len(furniture['lamps'])} lampu, {len(furniture['signs'])} papan nama, {len(bridges)} JPO, {len(furniture['furniture'])} perabot, {len(furniture['wires'])} bentang kabel, {len(furniture['parked'])} kendaraan parkir")
    places = traffic.build_places(data, graph, boundary)
    log(f"Lalu lintas: {len(signals['junctions'])} simpang berlampu, {len(signals['heads'])} pendekatan, {len(places)} tempat bernama")

    size = cfg["chunkSize"]
    chunks = export.build_chunks(area, size, surf, marks, built, furniture, bridges, forecourt, tactile, plots.fences, patches)
    route_list = []
    for spec in cfg["routes"]:
        pts = [tuple(map(float, proj.to_local(lon, lat))) for lon, lat in spec["waypoints"]]
        route = routes.build_route(graph, spec, pts)
        problems = routes.check_legal(graph, route["edges"])
        if problems:
            raise SystemExit("Rute tidak legal: " + "; ".join(problems))
        route_list.append(route)
        log(f"Rute {route['id']}: {route['length']} m, {len(route['checkpoints'])} checkpoint, {' > '.join(route['streets'])}")

    sx, sz = map(float, proj.to_local(cfg["spawn"]["lon"], cfg["spawn"]["lat"]))
    eid, s = routes.nearest_edge(graph, sx, sz, cfg["spawn"]["road"])
    spawn_edge = graph.edges[eid]
    gate = routes._gate(graph, spawn_edge_line(spawn_edge), [(0.0, spawn_edge.length, eid)], s)

    out_root = ROOT / "public" / "maps" / cfg["mapId"]
    out = out_root / cfg["version"]
    if out.exists():
        shutil.rmtree(out)
    sizes: dict[str, int] = {}
    for cid, chunk in chunks.items():
        sizes[f"chunks/{cid}.json"] = export.write_json(out / "chunks" / f"{cid}.json", chunk)
    names = sorted({e.name for e in graph.edges})
    name_index = {n: i for i, n in enumerate(names)}
    graph_json = {
        "names": names,
        "edges": [{
            "w": e.way, "n": name_index[e.name], "c": e.cls + ("_link" if e.link else ""), "a": e.a, "b": e.b, "o": int(e.oneway),
            "l": e.lanes, "wd": round(e.width, 2), "sw": e.sidewalk, "ws": e.width_source, "k": int(e.core),
            "p": [round(v * 100) for p in e.pts for v in p],
        } for e in graph.edges],
        "restrictions": [list(r) for r in graph.restrictions],
        "signals": signals,
        "crossings": traffic.build_crossings(data, graph),
        "places": places,
        "parked": [[k, round(x * 100), round(z * 100), h] for k, x, z, h in furniture["parked"]],
        "water": [[round(v * 10) for p in poly.exterior.simplify(1).coords for v in p] for poly in surfaces.polygons(surf.water) if poly.area > 60],
        "minor": [[round(v * 10) for p in r.line().simplify(0.5).coords for v in p] for r in all_roads if not r.drivable and r.line().within(boundary)],
    }
    sizes["graph.json"] = export.write_json(out / "graph.json", graph_json)
    sizes["routes.json"] = export.write_json(out / "routes.json", route_list)
    digest = hashlib.sha256(src.read_bytes()).hexdigest()
    manifest = {
        "schema": 1, "mapId": cfg["mapId"], "version": cfg["version"], "title": cfg["title"],
        "crs": cfg["crs"], "origin": {"easting": proj.origin_e, "northing": proj.origin_n},
        "axes": "X=easting-originE, Y=elevasi relatif, Z=-(northing-originN), 1 unit = 1 m",
        "chunkSize": size, "chunks": sorted(chunks), "waterLevel": cfg["river"]["waterLevel"],
        "boundary": [[round(x, 2), round(z, 2)] for x, z in boundary.exterior.coords[:-1]],
        "boundaryWgs84": cfg["playableBoundary"],
        "barriers": [[round(v, 2) for xy in l.coords for v in xy] for l in export.lines_in(boundary.exterior.intersection(surf.asphalt.union(surf.paving))) if l.length > 0.5],
        "spawn": gate, **{group: {k: [round(v, 2) for v in centers[k]] for k in cfg[group]} for group in ("landmarks", "facades", "icons")},
        "skyline": export.skyline(built),
        "parks": green.names,
        "source": {**{k: cfg["source"][k] for k in ("provider", "license", "attribution", "attributionUrl")}, "snapshot": data.snapshot, "sha256": digest},
        "heights": {**{k: cfg["heightSource"][k] for k in ("provider", "license", "attribution", "attributionUrl")}, "sha256": hashlib.sha256((HERE / cfg["heightSource"]["file"]).read_bytes()).hexdigest()},
        "elevation": "datar (0 m); data elevasi belum dipakai",
        "stats": {
            "playableAreaKm2": round(boundary.area / 1e6, 3), "importedAreaKm2": round(area.area / 1e6, 3),
            "drivableKm": round(sum(e.length for e in graph.edges) / 1000, 2), "coreKm": round(sum(e.length for e in graph.edges if e.core) / 1000, 2),
            "edges": len(graph.edges), "buildings": report.total, "buildingHeightSource": report.by_source,
            "buildingsClippedByRoad": report.clipped_by_road, "buildingsDroppedOnRoad": report.dropped_on_road,
            "widthSourceKm": {k: round(v / 1000, 2) for k, v in _km_by_source(graph).items()},
            "kampung": kampung.stats,
            "restrictions": len(graph.restrictions), "viaWayRestrictionsIgnored": graph.unsupported_restrictions,
        },
    }
    sizes["manifest.json"] = export.write_json(out / "manifest.json", manifest)
    export.write_json(out_root / "latest.json", {"version": cfg["version"]})
    gz = sum(len(gzip.compress((out / f).read_bytes(), 6)) for f in sizes)
    log(f"Ditulis {len(sizes)} berkas ke {out.relative_to(ROOT)}: {sum(sizes.values()) / 1e6:.2f} MB, gzip {gz / 1e6:.2f} MB")
    print(json.dumps(manifest["stats"], indent=1, ensure_ascii=False))


def _stop_lines(graph, signals) -> list:
    """(x, z, arah, setengah lebar) garis henti untuk tiap pendekatan lampu merah."""
    out = []
    for _, _, eid, _, _, x, z, h in signals["heads"]:
        e = graph.edges[eid]
        out.append((x / 100, z / 100, h, e.width / 2, e.oneway))
    return out


def spawn_edge_line(edge):
    from shapely.geometry import LineString

    return LineString(edge.pts)


def _km_by_source(graph) -> Counter:
    c: Counter = Counter()
    for e in graph.edges:
        c[e.width_source] += e.length
    return c


if __name__ == "__main__":
    main()
