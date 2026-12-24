"""Ukuran jalan dan perabotnya, satu berkas dengan game: src/game/world/streetSizes.json."""
from __future__ import annotations

import json
from pathlib import Path

TABLE: dict[str, dict] = json.loads((Path(__file__).resolve().parents[3] / "src/game/world/streetSizes.json").read_text(encoding="utf-8"))["sizes"]


def size(name: str) -> float:
    return TABLE[name]["value"]
