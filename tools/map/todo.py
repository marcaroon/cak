"""Daftar pekerjaan untuk sebuah wilayah peta.

Setiap peningkatan di wilayah sekarang dicatat di tools/map/expansion/*.json.
Skrip ini menggabungkan catatan itu dengan isi peta yang sudah dibangun, lalu
menulis apa yang ikut otomatis dan apa yang masih harus dikerjakan di sana.

    python tools/map/todo.py [--write docs/PERLUASAN-PETA.md]
"""
from __future__ import annotations

import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TOOLS = ROOT / "tools" / "map"
MODES = {"auto": "Ikut otomatis", "data": "Perlu data wilayah", "hand": "Dibuat satu per satu"}
FIELDS = {"id", "task", "mode", "what", "where", "how"}
# Tempat yang dikenali orang, di luar toko dan kantor biasa.
KNOWN = {"amenity": {"townhall", "marketplace", "theatre", "arts_centre", "library", "university"}, "tourism": {"museum", "hotel", "attraction", "artwork"}, "shop": {"mall", "department_store"}, "historic": None}


def load_items(folder: Path = TOOLS / "expansion") -> list[dict]:
    items, seen = [], set()
    for path in sorted(folder.glob("*.json")):
        for item in json.loads(path.read_text(encoding="utf-8")):
            missing = FIELDS - item.keys()
            if missing or item["mode"] not in MODES or item["id"] in seen or item.get("check") not in (None, *CHECKS):
                raise SystemExit(f"{path.name}: catatan '{item.get('id')}' salah {sorted(missing) or '(id kembar, mode, atau check tidak dikenal)'}")
            seen.add(item["id"])
            items.append(item)
    return items


def number(n: int) -> str:
    return f"{n:,}".replace(",", ".")


def heights(area: dict) -> list[str]:
    by = area["manifest"]["stats"]["buildingHeightSource"]
    total, guess = sum(by.values()), by.get("estimate", 0)
    return [f"{number(guess)} dari {number(total)} gedung masih taksiran"]


def places(area: dict) -> list[str]:
    config = area["config"]
    done = {v["osm"] for group in ("landmarks", "facades", "icons") for v in config.get(group, {}).values()}
    done |= {osm for group in ("facades", "icons") for v in config.get(group, {}).values() for osm in v.get("covers", {})}
    built = {b["id"].split(".")[0].split("_")[0] for b in area["buildings"]}
    names = []
    for e in area["osm"]:
        key, tags = f"{e['type'][0]}{e['id']}", e.get("tags", {})
        if key in built and key not in done and tags.get("name") and any(k in tags and (kinds is None or tags[k] in kinds) for k, kinds in KNOWN.items()):
            names.append(tags["name"])
    return [f"Belum dibuat khusus ({len(names)}): {', '.join(sorted(names))}"] if names else []


def sidewalks(area: dict) -> list[str]:
    graph, known = area["graph"], area["config"]["sidewalkByName"]
    length: Counter = Counter()
    for e in graph["edges"]:
        name = graph["names"][e["n"]] if e.get("n", -1) >= 0 else ""
        if name and name not in known and e["c"] in ("trunk", "primary", "secondary"):
            p = e["p"]
            length[name] += sum(((p[i] - p[i - 2]) ** 2 + (p[i + 1] - p[i - 1]) ** 2) ** 0.5 for i in range(2, len(p), 2)) / 100
    return [f"Belum diukur ({len(length)}): {', '.join(n for n, _ in length.most_common())}"] if length else []


CHECKS = {"heights": heights, "places": places, "sidewalks": sidewalks}


def load_area() -> dict:
    config = json.loads((TOOLS / "config.json").read_text(encoding="utf-8"))
    folder = ROOT / "public" / "maps" / config["mapId"] / config["version"]
    read = lambda name: json.loads((folder / name).read_text(encoding="utf-8"))  # noqa: E731
    buildings = [b for p in sorted((folder / "chunks").glob("*.json")) for b in json.loads(p.read_text(encoding="utf-8")).get("buildings", [])]
    osm = json.loads((TOOLS / config["source"]["file"]).read_text(encoding="utf-8"))["elements"]
    return {"config": config, "manifest": read("manifest.json"), "graph": read("graph.json"), "buildings": buildings, "osm": osm}


def report(items: list[dict], area: dict) -> str:
    config = area["config"]
    out = [
        "# Pekerjaan untuk perluasan peta", "",
        "Berkas ini dibuat oleh `npm run map:todo`. Jangan diubah dengan tangan; ubah catatannya di `tools/map/expansion`.", "",
        "Setiap peningkatan di peta sekarang dicatat di sini, jadi wilayah baru tidak perlu direncanakan dari nol. Setelah peta wilayah baru dibangun, jalankan `npm run map:todo` lagi: yang otomatis sudah ikut, dan sisanya menjadi daftar kerja wilayah itu.", "",
        f"Wilayah yang diperiksa: **{config['title']}**, versi `{config['version']}`.", "",
    ]
    for mode, title in MODES.items():
        group = [i for i in items if i["mode"] == mode]
        out += [f"## {title} ({len(group)})", ""]
        for i in group:
            box = "" if mode == "auto" else "[ ] "
            out.append(f"- {box}**{i['what']}** ({i['task']}). {i['how']} Lokasi: `{i['where']}`.")
            out += [f"  - {line}" for line in (CHECKS[i["check"]](area) if "check" in i else [])]
        out.append("")
    return "\n".join(out)


def main() -> None:
    text = report(load_items(), load_area())
    if "--write" in sys.argv:
        target = ROOT / sys.argv[sys.argv.index("--write") + 1]
        target.write_text(text, encoding="utf-8", newline="\n")
        print(f"Ditulis ke {target.relative_to(ROOT)}")
    else:
        sys.stdout.reconfigure(encoding="utf-8")
        print(text)


if __name__ == "__main__":
    main()
