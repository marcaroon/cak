"""
Olah rekaman di tools/audio/source menjadi putaran pendek untuk game.

    python tools/audio/build.py        (perlu NumPy dan ffmpeg)

Hasilnya public/audio dan src/game/audio/clips.json. Sumber dan lisensinya ada
di docs/CREDITS.md. Putaran disambung dengan silang pudar, lalu diberi bantalan
di kedua ujung: penyandi MP3 menggeser awal berkas beberapa puluh milidetik, dan
dengan bantalan itu titik putarnya tetap jatuh di dalam rekaman.
"""
import json
import subprocess
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "tools/audio/source"
OUT = ROOT / "public/audio"
SR = 44100
PAD = 0.12


def load(name, channels):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(SOURCE / name), "-f", "f32le", "-ac", str(channels), "-ar", str(SR), "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, channels).astype(np.float64)


def band(x, low, high):
    """Potong frekuensi di luar low..high dengan tepi landai setengah oktaf."""
    hz = np.fft.rfftfreq(len(x), 1 / SR) + 1e-6
    keep = np.clip(1 + 2 * np.log2(hz / low), 0, 1) * np.clip(1 + 2 * np.log2(high / hz), 0, 1)
    return np.fft.irfft(np.fft.rfft(x, axis=0) * keep[:, None], len(x), axis=0)


def envelope(x, seconds):
    n = int(seconds * SR)
    power = np.concatenate([[0], np.cumsum((x**2).mean(1))])
    i = np.arange(len(x))
    a, b = np.maximum(0, i - n // 2), np.minimum(len(x), i + n // 2)
    return np.sqrt((power[b] - power[a]) / (b - a)) + 1e-6


def level(x, seconds):
    """Ratakan keras pelannya, supaya motor yang lewat menjadi motor yang menetap."""
    return x / envelope(x, seconds)[:, None]


def calm(x, length, fade):
    """Awal bagian yang paling rata: tanpa klik, sentuhan mikrofon, atau klakson."""
    env = envelope(band(x, 900, 12000), 0.03)[:: SR // 100]
    n = int((length + fade) * 100)
    scores = [env[i : i + n].max() / np.median(env[i : i + n]) for i in range(0, len(env) - n, 10)]
    return int(np.argmin(scores)) * 10 * (SR // 100)


def loop(x, start, length, fade, tonal=False):
    """Putaran tanpa sambungan. Suara bernada dicari panjangnya supaya gelombangnya bertemu."""
    n, f = int(length * SR), int(fade * SR)
    if tonal:
        head = x[start : start + f, 0]
        reach = SR // 12
        scores = [head @ x[start + n + d : start + n + d + f, 0] for d in range(-reach, reach)]
        n += int(np.argmax(scores)) - reach
    t = np.linspace(0, 1, f)[:, None]
    # Gelombang yang sudah sefase dijumlahkan lurus, sedangkan derau memakai daya tetap.
    rise, fall = (t, 1 - t) if tonal else (np.sqrt(t), np.sqrt(1 - t))
    out = x[start : start + n].copy()
    out[:f] = out[:f] * rise + x[start + n : start + n + f] * fall
    return out


def loudness(x, db):
    x = x * 10 ** (db / 20) / np.sqrt((x**2).mean())
    return x * min(1, 0.89 / np.abs(x).max())


def mp3(name, x, kbps):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ac", str(x.shape[1]), "-ar", str(SR), "-i", "-", "-map_metadata", "-1", "-c:a", "libmp3lame", "-b:a", f"{kbps}k", str(OUT / f"{name}.mp3")], input=x.astype(np.float32).tobytes(), check=True)


clips = {}


def save_loop(name, x, kbps, db=-20, **extra):
    x = loudness(x, db)
    pad = int(PAD * SR)
    mp3(name, np.concatenate([x[-pad:], x, x[:pad]]), kbps)
    clips[name] = {"file": f"{name}.mp3", "start": PAD, "length": round(len(x) / SR, 5), **extra}


def noise_loop(name, source, channels, span, length, low, high, kbps, fade=1.5, even=0):
    x = band(load(source, channels), low, high)[int(span[0] * SR) : int(span[1] * SR)]
    if even:
        x = level(x, even)
    save_loop(name, loop(x, calm(x, length, fade), length, fade), kbps)


def engine_loop(name, source, span, length, low, high, kbps, fires):
    x = level(band(load(source, 1), low, high)[int(span[0] * SR) : int(span[1] * SR)], 0.35)
    save_loop(name, loop(x, 0, length, 0.35, tonal=True), kbps, fires=fires)


def shots():
    """Bunyi pendek disatukan dalam WAV: tanpa pergeseran penyandi, langkah kaki jatuh tepat waktu."""
    rate, at, parts, marks = 22050, 0, [], {}
    names = {"doorOpen": ["door_opening.wav"], "doorClose": ["door_closing.wav"], "step": ["01-footstep_0.ogg", *(f"0{i}-footstep.ogg" for i in range(2, 7))]}
    for key, files in names.items():
        marks[key] = []
        for file in files:
            x = load(file, 1)
            x = band(x, 60, 9000)
            loud = np.abs(x[:, 0]) > np.abs(x).max() * 0.06
            first = max(0, int(np.argmax(loud)) - SR // 500)
            x = x[first : first + int(0.8 * SR)]
            tail = min(len(x), SR // 25)
            x[-tail:] *= np.linspace(1, 0, tail)[:, None]
            x = loudness(x, -20 if key == "step" else -17)[:, 0]
            x = np.interp(np.arange(0, len(x), SR / rate), np.arange(len(x)), x)
            marks[key].append([round(at / rate, 4), round(len(x) / rate, 4)])
            parts += [x, np.zeros(rate // 50)]
            at += len(x) + rate // 50
    with wave.open(str(OUT / "shots.wav"), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes((np.concatenate(parts) * 32767).astype("<i2").tobytes())
    clips["shots"] = {"file": "shots.wav", "marks": marks}


def thunder():
    """Satu sambaran dengan ekornya. Guntur jauh diputar dari tengah, sesudah sambarannya."""
    x = band(load("124548_1038806-hq.mp3", 1), 28, 9000)[int(2.2 * SR) : int(19.5 * SR)]
    t = np.arange(len(x)) / SR
    x *= np.clip((17.3 - t) / 7, 0, 1)[:, None]
    mp3("thunder", loudness(x, -17), 64)
    clips["thunder"] = {"file": "thunder.mp3", "roll": 7.6}


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    noise_loop("rain", "amb_rain_loop_1.ogg", 2, (0, 18), 12, 120, 12000, 96, even=2)
    noise_loop("street", "611054_10094482-hq.mp3", 2, (0, 30), 18, 55, 7500, 80, 2, even=4)
    noise_loop("birds", "395780_4577213-hq.mp3", 1, (0, 40), 22, 1700, 10500, 64, 2)
    noise_loop("cabin", "556692_5620304-hq.mp3", 1, (3, 49), 9, 32, 3000, 64, even=1.5)
    engine_loop("scooter", "509522_1665834-hq.mp3", (3.95, 8.2), 3, 40, 7000, 64, 74.7)
    engine_loop("single", "773004_16625906-hq.mp3", (1.7, 5.3), 2.6, 45, 9000, 64, 24)
    thunder()
    shots()
    (ROOT / "src/game/audio/clips.json").write_text(json.dumps(clips, indent=2) + "\n", encoding="utf-8")
    for f in sorted(OUT.iterdir()):
        print(f"{f.name:14}{f.stat().st_size / 1024:8.0f} KB")
    print(f"jumlah        {sum(f.stat().st_size for f in OUT.iterdir()) / 1024:8.0f} KB")
