"""Gambar keluaran peta menjadi SVG untuk pemeriksaan visual.

    python tools/map/preview.py [x z radius] -> tools/map/preview.svg
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
MAPS = HERE.parent.parent / "public" / "maps" / "surabaya-pusat"
COLORS = {"ground": "#d9d3c3", "green": "#9cc08a", "sidewalk": "#b9b2a4", "water": "#7fb0b8", "paving": "#a89f90", "asphalt": "#4a4d52", "markings": "#ffffff"}
STYLES = ["#c98f6b", "#d8b878", "#8fa3b5", "#b59ac0", "#93b58f", "#b3263a"]


def main() -> None:
    base = MAPS / json.loads((MAPS / "latest.json").read_text())["version"]
    manifest = json.loads((base / "manifest.json").read_text(encoding="utf-8"))
    x, z, radius = (float(v) for v in (sys.argv[1:4] or (0, 500, 1300)))
    layers: dict[str, list[str]] = {k: [] for k in (*COLORS, "buildings", "props")}
    for cid in manifest["chunks"]:
        c = json.loads((base / "chunks" / f"{cid}.json").read_text(encoding="utf-8"))
        ox, oz = c["origin"]
        if not (x - radius - 256 < ox < x + radius and z - radius - 256 < oz < z + radius):
            continue
        for name in COLORS:
            v, idx = c[name]["v"], c[name]["i"]
            d = "".join("M" + "L".join(f"{ox + v[2 * k] / 100:.2f} {oz + v[2 * k + 1] / 100:.2f}" for k in idx[t : t + 3]) + "Z" for t in range(0, len(idx), 3))
            if d:
                layers[name].append(f'<path d="{d}" fill="{COLORS[name]}" stroke="{COLORS[name]}" stroke-width=".04"/>')
        for b in c["buildings"]:
            n = b["r"][0]
            pts = [(ox + b["v"][2 * k] / 100, oz + b["v"][2 * k + 1] / 100) for k in range(n)]
            layers["buildings"].append(f'<path d="M{"L".join(f"{a:.2f} {c_:.2f}" for a, c_ in pts)}Z" fill="{STYLES[b["s"]]}" stroke="#333" stroke-width=".15"/>')
            for i in b.get("f", []):
                (ax, az), (bx, bz) = pts[i], pts[(i + 1) % n]
                layers["buildings"].append(f'<path d="M{ax:.2f} {az:.2f}L{bx:.2f} {bz:.2f}" stroke="#e00" stroke-width=".5"/>')
        for t in c["trees"]:
            layers["props"].append(f'<circle cx="{ox + t[0] / 100}" cy="{oz + t[1] / 100}" r="{1.6 * t[2]:.1f}" fill="{["#3c7a3c", "#d66a9c", "#7ab84a"][t[3]]}" opacity=".6"/>')
        for t in c["lamps"]:
            layers["props"].append(f'<circle cx="{ox + t[0] / 100}" cy="{oz + t[1] / 100}" r=".4" fill="#fc0"/>')
        for t in c["signs"]:
            layers["props"].append(f'<text x="{ox + t[0] / 100}" y="{oz + t[1] / 100}" font-size="4" fill="#060">{t[3]}</text>')
    for r in json.loads((base / "routes.json").read_text(encoding="utf-8")):
        layers["props"].append(f'<path d="M{"L".join(f"{a} {b}" for a, b in r["path"])}" fill="none" stroke="#0af" stroke-width="1.2"/>')
        for g in [r["start"], *r["checkpoints"]]:
            w = g["halfWidth"]
            layers["props"].append(f'<path d="M{g["x"] - g["dz"] * w} {g["z"] + g["dx"] * w}L{g["x"] + g["dz"] * w} {g["z"] - g["dx"] * w}" stroke="#0f0" stroke-width="1"/>')
    b = "L".join(f"{p[0]} {p[1]}" for p in manifest["boundary"])
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x - radius} {z - radius} {2 * radius} {2 * radius}" style="background:#eee;width:100vmin;height:100vmin">'
    svg += "".join("".join(v) for v in layers.values()) + f'<path d="M{b}Z" fill="none" stroke="#f0f" stroke-width="2"/></svg>'
    (HERE / "preview.svg").write_text(svg, encoding="utf-8")
    print(f"preview.svg {len(svg) / 1e6:.1f} MB")


main()
