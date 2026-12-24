"""Ambil tinggi gedung wilayah peta dari Google Open Buildings 2.5D Temporal (CC BY 4.0).

    python tools/map/fetch_heights.py            # hanya menghitung ukuran unduhan
    python tools/map/fetch_heights.py --unduh    # mengunduh, setelah pemilik mengizinkan

Berkas aslinya belasan gigabita, tetapi tersusun per petak 256 m. Hanya petak di
wilayah peta yang diambil, lalu disimpan ringkas sebagai satu berkas di folder raw.
"""
from __future__ import annotations

import argparse
import json
import struct
import sys
import urllib.request
import zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from sbymap import venv  # noqa: E402

venv.ensure()

import numpy as np  # noqa: E402
from shapely.geometry import Polygon  # noqa: E402

from sbymap.projection import LocalProjection  # noqa: E402

BASE = "https://storage.googleapis.com/open-buildings-temporal-data/v1/"
SIZES = {1: 1, 2: 1, 3: 2, 4: 4, 16: 8}
CODES = {3: "H", 4: "I", 16: "Q"}


class RemoteTiff:
    """Pembaca GeoTIFF berpetak seperlunya: Deflate dengan prediktor titik mengambang."""

    def __init__(self, url: str):
        self.url = url
        head = self.read(0, 65536)
        self.endian = "<" if head[:2] == b"II" else ">"
        at = struct.unpack(self.endian + "I", head[4:8])[0]
        if struct.unpack(self.endian + "H", head[2:4])[0] != 42 or at + 4096 > len(head):
            raise SystemExit(f"Susunan berkas tidak dikenal: {url}")
        self.tags = {}
        for i in range(struct.unpack(self.endian + "H", head[at:at + 2])[0]):
            p = at + 2 + i * 12
            tag, kind, count = struct.unpack(self.endian + "HHI", head[p:p + 8])
            self.tags[tag] = (kind, count, head[p + 8:p + 12])
        if self.numbers(259) != [8] or self.numbers(317) != [3] or self.numbers(284) != [2]:
            raise SystemExit(f"Pemampatan berkas berubah, pembacanya perlu disesuaikan: {url}")
        self.tile = self.numbers(322)[0]
        self.across = -(-self.numbers(256)[0] // self.tile)
        self.down = -(-self.numbers(257)[0] // self.tile)

    def read(self, start: int, length: int) -> bytes:
        request = urllib.request.Request(self.url, headers={"Range": f"bytes={start}-{start + length - 1}"})
        with urllib.request.urlopen(request, timeout=60) as reply:
            return reply.read()

    def numbers(self, tag: int) -> list[int]:
        kind, count, raw = self.tags[tag]
        size = SIZES[kind] * count
        data = raw[:size] if size <= 4 else self.read(struct.unpack(self.endian + "I", raw)[0], size)
        return list(struct.unpack(f"{self.endian}{count}{CODES[kind]}", data))

    def block(self, offset: int, length: int) -> np.ndarray:
        t = self.tile
        rows = np.frombuffer(zlib.decompress(self.read(offset, length)), np.uint8).reshape(t, t * 4)
        planes = np.cumsum(rows, axis=1, dtype=np.uint8).reshape(t, 4, t)
        return np.ascontiguousarray(planes.transpose(0, 2, 1)[:, :, ::-1]).view("<f4").reshape(t, t)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--unduh", action="store_true", help="benar-benar mengunduh")
    parser.add_argument("--batas", type=float, default=200.0, help="batas unduhan dalam MB")
    args = parser.parse_args()
    cfg = json.loads((HERE / "config.json").read_text(encoding="utf-8"))
    source = cfg["heightSource"]
    proj = LocalProjection.create(cfg["crs"], cfg["origin"]["lon"], cfg["origin"]["lat"])
    area = Polygon([tuple(map(float, proj.to_local(lon, lat))) for lon, lat in cfg["playableBoundary"]]).buffer(cfg["backdropMargin"] + 30, join_style="mitre")
    x0, z0, x1, z1 = area.bounds
    west, east, south, north = proj.origin_e + x0, proj.origin_e + x1, proj.origin_n - z1, proj.origin_n - z0
    with urllib.request.urlopen(BASE + source["index"], timeout=60) as reply:
        index = json.loads(reply.read())
    prefix = index["uriPrefix"].replace("gs://open-buildings-temporal-data/v1/", BASE)

    step = 0.5
    width, height = int(np.ceil((east - west) / step)), int(np.ceil((north - south) / step))
    bands = {1: np.zeros((height, width), np.float32), 2: np.zeros((height, width), np.float32)}
    jobs = []
    for tile in (s for t in index["tilesets"] for s in t["sources"]):
        at, size = tile["affineTransform"], tile["dimensions"]
        left, top = at["translateX"], at["translateY"]
        if left >= east or top <= south or left + size["width"] * step <= west or top - size["height"] * step >= north:
            continue
        tiff = RemoteTiff(prefix + tile["uris"][0])
        offsets, lengths = tiff.numbers(324), tiff.numbers(325)
        span = tiff.tile * step
        for row in range(max(0, int((top - north) // span)), min(tiff.down, int((top - south) // span) + 1)):
            for col in range(max(0, int((west - left) // span)), min(tiff.across, int((east - left) // span) + 1)):
                for band in bands:
                    k = (band * tiff.down + row) * tiff.across + col
                    if lengths[k]:
                        jobs.append((tiff, band, offsets[k], lengths[k], round((left + col * span - west) / step), round((north - top + row * span) / step)))
    total = sum(j[3] for j in jobs) / 1e6
    print(f"{len({j[0].url for j in jobs})} berkas sumber, {len(jobs)} petak, {total:.1f} MB")
    if not args.unduh:
        print("Belum mengunduh. Jalankan lagi dengan --unduh setelah pemilik mengizinkan.")
        return
    if total > args.batas:
        raise SystemExit(f"Lebih besar dari batas {args.batas:.0f} MB")

    def fetch(job) -> None:
        tiff, band, offset, length, px, pz = job
        data = tiff.block(offset, length)
        a, b, c, d = max(0, px), max(0, pz), min(width, px + tiff.tile), min(height, pz + tiff.tile)
        if c > a and d > b:
            bands[band][b:d, a:c] = data[b - pz:d - pz, a - px:c - px]

    with ThreadPoolExecutor(6) as pool:
        list(pool.map(fetch, jobs))
    # Tinggi bertingkat 0,5 m dan peluang adanya gedung per sepersepuluh sudah cukup teliti.
    out = HERE / source["file"]
    np.savez_compressed(
        out,
        height=np.rint(np.clip(bands[1], 0, 120) * 2).astype(np.uint8),
        presence=np.rint(np.clip(bands[2], 0, 1) * 10).astype(np.uint8),
        corner=np.array([west - proj.origin_e, proj.origin_n - north]),
        step=np.array(step),
    )
    print(f"Ditulis {out.relative_to(HERE.parent.parent)}: {out.stat().st_size / 1e6:.2f} MB")


if __name__ == "__main__":
    main()
