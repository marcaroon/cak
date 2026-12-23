"""Jalankan ulang skrip dengan virtualenv GIS bila dipanggil lewat Python sistem."""
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent


def ensure() -> None:
    if ".venv" in sys.prefix:
        return
    for exe in (HERE / ".venv/Scripts/python.exe", HERE / ".venv/bin/python"):
        if exe.exists():
            raise SystemExit(subprocess.call([str(exe), *sys.argv]))
