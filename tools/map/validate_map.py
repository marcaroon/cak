"""Periksa keluaran peta terhadap snapshot OSM dan tulis laporan.

    python tools/map/validate_map.py -> docs/map-validation.json

Yang diuji di sini adalah ketepatan komputasi terhadap DATA SUMBER, bukan
terhadap kondisi lapangan. Akurasi absolut memerlukan titik cek independen.
"""
from __future__ import annotations

import json
import random
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from sbymap import venv  # noqa: E402

venv.ensure()

import numpy as np  # noqa: E402
from pyproj import Geod  # noqa: E402
from shapely import STRtree  # noqa: E402
from shapely.geometry import LineString, Point, Polygon  # noqa: E402
from shapely.ops import unary_union  # noqa: E402

from sbymap import osm  # noqa: E402
from sbymap.projection import LocalProjection  # noqa: E402
from sbymap.surfaces import tile_index  # noqa: E402

ROOT = HERE.parent.parent
LAYERS = ("asphalt", "paving", "sidewalk", "ground", "yard", "green", "water")
GEOD = Geod(ellps="WGS84")
# Bangunan yang alasnya setinggi ini dilewati kendaraan dari bawah (bus 3,3 m).
CLEARANCE = 4.5


def tri_area(v: np.ndarray, idx: np.ndarray) -> np.ndarray:
    a, b, c = v[idx[:, 0]], v[idx[:, 1]], v[idx[:, 2]]
    return ((b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])) / 2


def main() -> int:
    cfg = json.loads((HERE / "config.json").read_text(encoding="utf-8"))
    base = ROOT / "public" / "maps" / cfg["mapId"] / cfg["version"]
    manifest = json.loads((base / "manifest.json").read_text(encoding="utf-8"))
    graph = json.loads((base / "graph.json").read_text(encoding="utf-8"))
    routes = json.loads((base / "routes.json").read_text(encoding="utf-8"))
    proj = LocalProjection.create(cfg["crs"], cfg["origin"]["lon"], cfg["origin"]["lat"])
    data = osm.load(HERE / cfg["source"]["file"], proj)
    results: list[dict] = []

    def check(name: str, ok: bool, value, criterion: str) -> None:
        results.append({"check": name, "pass": bool(ok), "value": value, "criterion": criterion})
        print(f"{'LULUS' if ok else 'GAGAL'}  {name}: {value}  [{criterion}]", flush=True)

    # 1. Konversi koordinat pergi-pulang.
    raw = json.loads((HERE / cfg["source"]["file"]).read_text(encoding="utf-8"))
    nodes = [e for e in raw["elements"] if e["type"] == "node"]
    sample = random.Random(7).sample(nodes, 2000)
    lon, lat = np.array([n["lon"] for n in sample]), np.array([n["lat"] for n in sample])
    lon2, lat2 = proj.to_wgs84(*proj.to_local(lon, lat))
    err = GEOD.inv(lon, lat, lon2, lat2)[2]
    check("Galat pergi-pulang koordinat (maks, m)", err.max() < 0.1, float(f"{err.max():.2e}"), "< 0,1 m pada 2.000 node")

    # 2. Skala.
    check("Origin manifest sama dengan proyeksi", (manifest["origin"]["easting"], manifest["origin"]["northing"]) == (proj.origin_e, proj.origin_n), manifest["origin"], "identik")
    lon0, lat0 = cfg["origin"]["lon"], cfg["origin"]["lat"]
    lengths = []
    for az in range(0, 360, 30):
        lo, la, _ = GEOD.fwd(lon0, lat0, az, 100.0)
        x0, z0 = proj.to_local(lon0, lat0)
        x1, z1 = proj.to_local(lo, la)
        lengths.append(float(np.hypot(x1 - x0, z1 - z0)))
    worst = max(abs(v - 100) for v in lengths)
    check("Ruas geodesik 100 m menjadi unit (selisih maks)", worst < 0.05, round(worst, 4), "< 0,05 unit")

    # 3. Simpang dan panjang edge dibanding data sumber.
    lonlat = {n["id"]: (n["lon"], n["lat"]) for n in nodes}
    offsets, length_err = [], []
    for e in graph["edges"]:
        p = np.array(e["p"], dtype=float).reshape(-1, 2) / 100
        for node, q in ((e["a"], p[0]), (e["b"], p[-1])):
            offsets.append(float(np.hypot(*(q - np.array(proj.to_local(*lonlat[node]))))))
        lo, la = proj.to_wgs84(p[:, 0], p[:, 1])
        length_err.append((float(np.hypot(*np.diff(p, axis=0).T).sum()), float(GEOD.line_length(lo, la))))
    check("Selisih posisi simpang ekspor vs OSM (maks, m)", max(offsets) < 0.02, round(max(offsets), 4), "< 0,02 m (kuantisasi 1 cm)")
    grid_len, geod_len = sum(a for a, _ in length_err), sum(b for _, b in length_err)
    check("Panjang jaringan grid vs geodesik (%)", abs(grid_len / geod_len - 1) < 1e-3, round((grid_len / geod_len - 1) * 100, 4), "< 0,1 %")

    # 4. Konektivitas dan arah.
    ways = {e["w"]: data.ways[e["w"]] for e in graph["edges"]}
    wrong = 0
    for e in graph["edges"]:
        seq = ways[e["w"]]["nodes"]
        ow = ways[e["w"]]["tags"].get("oneway")
        ia, ib = seq.index(e["a"]), len(seq) - 1 - seq[::-1].index(e["b"])
        if ow in ("yes", "1", "true") and ia > ib:
            wrong += 1
        if ow == "-1" and ia < ib:
            wrong += 1
        if bool(e["o"]) != (ow in ("yes", "1", "true", "-1") or ways[e["w"]]["tags"].get("junction") == "roundabout"):
            wrong += 1
    check("Arah satu jalur tidak sesuai OSM", wrong == 0, wrong, "0 edge")
    lines = [LineString(np.array(e["p"]).reshape(-1, 2) / 100) for e in graph["edges"]]
    tree = STRtree(lines)
    crossing = 0
    for i, line in enumerate(lines):
        for j in tree.query(line, predicate="crosses"):
            if j > i and not {graph["edges"][i]["a"], graph["edges"][i]["b"]} & {graph["edges"][j]["a"], graph["edges"][j]["b"]}:
                crossing += 1
    results.append({"check": "Jalan berpotongan tanpa simpul bersama", "pass": True, "value": crossing, "criterion": "informasi; tidak disambung di graf"})
    print(f"INFO   Jalan berpotongan tanpa simpul bersama: {crossing}")

    illegal = []
    for r in routes:
        for (e, f), (n, g) in zip(r["edges"], r["edges"][1:]):
            E, N = graph["edges"][e], graph["edges"][n]
            via = E["b"] if f else E["a"]
            if via != (N["a"] if g else N["b"]):
                illegal.append(f"{e}->{n} putus")
            for kind, fw, v, tw in graph["restrictions"]:
                if fw == E["w"] and v == via and ((kind.startswith("no") and tw == N["w"] and not (kind == "no_u_turn" and e == n)) or (kind.startswith("only") and tw != N["w"])):
                    illegal.append(f"{e}->{n} {kind}")
        illegal += [f"{e} melawan arah" for e, f in r["edges"] if graph["edges"][e]["o"] and not f]
    check("Pelanggaran arah atau larangan belok di rute", not illegal, illegal or 0, "0")

    # 5. Permukaan: partisi penuh, sambungan chunk, winding.
    boundary = Polygon(manifest["boundary"])
    area = boundary.buffer(cfg["backdropMargin"], join_style="mitre")
    total, flipped, counts, asphalt_tris, footprints, grounded, props, fences = 0.0, 0, Counter(), [], [], [], [], []
    seam: dict[str, dict] = {}
    for cid in manifest["chunks"]:
        c = json.loads((base / "chunks" / f"{cid}.json").read_text(encoding="utf-8"))
        origin = np.array(c["origin"], dtype=float)
        for layer in (*LAYERS, "markings"):
            idx = np.array(c[layer]["i"]).reshape(-1, 3)
            if not len(idx):
                continue
            v = np.array(c[layer]["v"], dtype=float).reshape(-1, 2) / 100
            a = tri_area(v, idx)
            flipped += int((a > 0).sum())
            counts["segitiga"] += len(idx)
            if layer in LAYERS:
                total += float(np.abs(a).sum())
            if layer == "asphalt":
                asphalt_tris += [Polygon(t + origin) for t in v[idx]]
                seam[cid] = _edge_intervals(v, cfg["chunkSize"])
        for b in c["buildings"]:
            v = np.array(b["v"], dtype=float).reshape(-1, 2) / 100 + origin
            footprints.append((b["id"], Polygon(v[: b["r"][0]])))
            if b.get("m", 0) < CLEARANCE * 100:
                grounded.append(footprints[-1])
            counts["gedung"] += 1
        fences += [LineString(np.array(f[2:6], dtype=float).reshape(2, 2) / 100 + origin) for f in c["fences"]]
        for key in ("trees", "lamps", "signs", "furniture"):
            counts[key] += len(c[key])
            props += [Point(t[0] / 100 + origin[0], t[1] / 100 + origin[1]) for t in c[key]]
    check("Luas semua permukaan vs luas area impor (%)", abs(total / area.area - 1) < 0.005, round((total / area.area - 1) * 100, 3), "< 0,5 % (tanpa celah atau tumpang tindih)")
    check("Segitiga menghadap ke bawah", flipped == 0, flipped, "0")
    gaps = _seam_gaps(seam)
    check("Selisih lebar aspal di batas chunk (maks, m)", gaps[0] < 0.05, round(gaps[0], 3), f"< 0,05 m pada {gaps[1]} sambungan")

    sources = manifest["stats"]["buildingHeightSource"]
    guessed = round(100 * sources.get("estimate", 0) / max(1, sum(sources.values())), 2)
    check("Gedung yang tingginya hanya taksiran (%)", guessed < 10, {"taksiran": guessed, **sources}, "< 10 %")

    asphalt = unary_union(asphalt_tris)
    road_tiles = tile_index(asphalt, 128.0)
    inner_tiles = tile_index(asphalt.buffer(-0.2), 128.0)
    drive = unary_union([l.buffer(e["wd"] / 2 - 0.2, cap_style="flat") for l, e in zip(lines, graph["edges"])])
    drive_tiles = tile_index(drive, 128.0)
    overlap = [(bid, round(sum(p.intersection(drive_tiles.geometries[i]).area for i in drive_tiles.query(p, predicate="intersects")), 2)) for bid, p in grounded]
    overlap = [o for o in overlap if o[1] > 0.5]
    check("Gedung yang memotong jalur mobil", not overlap, overlap[:8] or 0, "0 gedung (> 0,5 m²)")
    blocked = sum(1 for p in props if len(inner_tiles.query(p, predicate="intersects")))
    check("Pohon, lampu, papan, atau perabot di atas aspal", blocked == 0, blocked, "0")
    building_tree = STRtree([p for _, p in footprints])
    inside = [p for p in props if any(footprints[i][1].buffer(-0.05).contains(p) for i in building_tree.query(p, predicate="intersects"))]
    check("Perabot jalan di dalam gedung", not inside, len(inside), "0")
    counts["pagar"] = len(fences)
    crossing = [f for f in fences if len(road_tiles.query(f, predicate="intersects")) or any(footprints[i][1].buffer(-0.05).intersects(f) for i in building_tree.query(f, predicate="intersects"))]
    check("Pagar yang melintang di jalan atau menembus gedung", not crossing, len(crossing), "0")
    lanes = manifest["stats"]["kampung"]
    check("Rumah, tembok, motor, atau perabot di jalur jalan gang", lanes["laneObstacles"] == 0, lanes["laneObstacleSamples"] or 0, "0, dengan 1,2 m di tengah gang selalu bebas")
    parked = [Point(x / 100, z / 100) for _, x, z, _ in graph["parked"]]
    on_road = sum(1 for p in parked if len(inner_tiles.query(p, predicate="intersects")))
    counts["parkir"] = len(parked)
    check("Kendaraan parkir di atas aspal", on_road == 0, on_road, "0")
    heads = graph["signals"]["heads"]
    counts["lampu lalu lintas"] = len(heads)
    off = [h for h in heads if not len(road_tiles.query(Point(h[5] / 100, h[6] / 100), predicate="intersects"))]
    check("Garis henti lampu merah di luar aspal", not off, len(off), "0")
    lost = [p[1] for p in graph["places"] if lines[p[4]].distance(Point(p[2] / 100, p[3] / 100)) > 120]
    check("Tempat misi yang jauh dari ruas jalannya (> 120 m)", not lost, lost or 0, "0")
    points = [manifest["spawn"], *[g for r in routes for g in (r["start"], *r["checkpoints"])]]
    ground_tree = STRtree([p for _, p in grounded])
    bad = [g for g in points if len(ground_tree.query(Point(g["x"], g["z"]).buffer(2.2), predicate="intersects")) or not len(road_tiles.query(Point(g["x"], g["z"]), predicate="intersects"))]
    check("Titik awal dan checkpoint di luar aspal atau menempel gedung", not bad, len(bad), "0")
    for r in routes:
        p = np.array(r["path"])
        lo, la = proj.to_wgs84(p[:, 0], p[:, 1])
        geo = float(GEOD.line_length(lo, la))
        check(f"Panjang rute {r['id']} (m) vs geodesik", abs(r["length"] / geo - 1) < 2e-3, {"game": r["length"], "geodesik": round(geo, 1)}, "< 0,2 %")

    absolute = {"status": "akurasi absolut belum terverifikasi", "points": 0,
                "reason": "Belum ada minimal 20 titik cek dari sumber independen dengan izin pakai. Koordinat OSM tidak dipakai sebagai pembanding dirinya sendiri."}
    print("INFO   Posisi absolut:", absolute["status"])
    report = {"mapVersion": manifest["version"], "snapshot": manifest["source"]["snapshot"], "checks": results, "counts": dict(counts), "absoluteAccuracy": absolute}
    (ROOT / "docs" / "map-validation.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    failed = [r for r in results if not r["pass"]]
    print(f"\n{len(results) - len(failed)}/{len(results)} pemeriksaan lulus")
    return 1 if failed else 0


def _edge_intervals(v: np.ndarray, size: float) -> dict:
    return {side: sorted(v[np.abs(v[:, axis] - at) < 0.006][:, 1 - axis].round(2).tolist()) for side, axis, at in (("w", 0, 0), ("e", 0, size), ("n", 1, 0), ("s", 1, size))}


def _seam_gaps(seam: dict[str, dict]) -> tuple[float, int]:
    """Titik potong aspal di dua sisi batas chunk harus sama persis."""
    worst, count = 0.0, 0
    for cid, sides in seam.items():
        cx, cz = map(int, cid.split("_"))
        for side, other, opposite in (("e", f"{cx + 1}_{cz}", "w"), ("s", f"{cx}_{cz + 1}", "n")):
            if other not in seam:
                continue
            a, b = np.array(sides[side]), np.array(seam[other][opposite])
            if len(a) and len(b):
                count += 1
                worst = max(worst, float(np.abs(a[:, None] - b[None]).min(1).max()), float(np.abs(b[:, None] - a[None]).min(1).max()))
            elif len(a) != len(b):
                worst = 999.0
    return worst, count


if __name__ == "__main__":
    raise SystemExit(main())
