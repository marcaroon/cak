"""Roda dua dan becak orisinal, berikut pengendara dan sopir. Tidak meniru merek yang ada.

    node tools/models/run-blender.mjs bikes bebek [--preview folder]
    node tools/models/run-blender.mjs bikes traffic [--preview folder]
    node tools/models/run-blender.mjs bikes people [--preview folder]

`bebek` menulis versi detail untuk dikendarai pemain. `traffic` menulis bikes.glb
dan bikes-rare.glb: semua roda dua versi ringan dan rodanya. `people` menulis riders.glb
dan riders-rare.glb dari avatar
Rocketbox (lihat MODEL_SOURCE di motor.py), semuanya mesh diam berwarna per vertex.
Sumbu sama dengan motor.py: +Y depan, +X kanan, z=0 permukaan jalan.
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
import motor
from carkit import M, encode, far_copy, lathe, picture
from common import MODELS, apply_transform, box, cylinder, export_glb, join, material, mesh_object, preview_dir, render_views, reset, smooth_by_angle
from mathutils import Matrix, Vector
from motor import VIEWS, fender, ground, helmet, paint_set, plate_art, rider, rod, shield, stripe_art, text_plate, tube

# Titik penting tiap jenis (y, z): sumbu roda, jari-jari, komstir, dan genggaman. Sama dengan src/game/traffic/fleet.ts.
BEBEK = dict(front=0.62, rear=-0.60, wheel=0.30, head=(0.36, 0.84), grip=(0.32, 0.25, 1.00))
SPORT = dict(front=0.68, rear=-0.66, wheel=0.30, head=(0.40, 0.84), grip=(0.28, 0.36, 0.93))
ELECTRIC = dict(front=0.60, rear=-0.58, wheel=0.25, head=(0.38, 0.84), grip=(0.31, 0.24, 1.01))


def steer(p, full, cowl, wide=0.05):
    """Garpu, spatbor depan, stang, kaca spion, dan tuas; `cowl` membuat batok lampunya."""
    trim, metal = M["trim"], M["rim"]
    seg = 12 if full else 6
    gx, gy, gz = p["grip"]
    hy, hz = p["head"]
    crown = (p["front"] - 0.17, p["wheel"] + 0.335)
    parts = [rod("neck", (0, *crown), (0, hy - 0.04, hz + 0.10), 0.026, trim, seg), rod("bar", (-gx - 0.07, gy, gz), (gx + 0.07, gy, gz), 0.013, trim, seg),
             rod("crown", (-0.072, *crown), (0.072, *crown), 0.02, trim, 8 if full else 5), fender("fenderf", p["front"], 20, 165, p["wheel"] + 0.026, wide + 0.012, M["paint"], 12 if full else 6, p["wheel"])]
    for s in (1, -1):
        parts.append(rod("fork", (s * 0.072, p["front"], p["wheel"]), (s * 0.072, *crown), 0.017, metal, seg))
        parts.append(rod("grip", (s * (gx - 0.055), gy, gz), (s * (gx + 0.075), gy, gz), 0.018, M["tyre"], seg))
        parts.append(rod("mirrorarm", (s * (gx - 0.09), gy + 0.02, gz + 0.01), (s * (gx - 0.02), gy, gz + 0.15), 0.006, trim, 6 if full else 4))
        parts.append(box("mirror", (s * (gx - 0.005), gy - 0.005, gz + 0.17), (0.115, 0.022, 0.07), trim, 0.02, 2 if full else 1))
        parts.append(box("mirrorglass", (s * (gx - 0.005), gy - 0.017, gz + 0.17), (0.095, 0.003, 0.052), M["chrome"]))
        parts.append(rod("lever", (s * (gx - 0.11), gy + 0.04, gz - 0.015), (s * (gx + 0.03), gy + 0.065, gz - 0.02), 0.006, metal, 6 if full else 4))
    return parts + cowl


def rear_end(p, tail, full):
    """Spatbor belakang, pelat, lampu rem, dan sein."""
    y, z = tail
    parts = [box("plateholder", (0, y - 0.045, z - 0.155), (0.20, 0.014, 0.22), M["trim"], rot=(math.radians(-18), 0, 0)), box("plate", (0, y - 0.062, z - 0.190), (0.235, 0.006, 0.085), M["plate"], rot=(math.radians(-18), 0, 0)),
             box("lampr", (0, y - 0.012, z), (0.15, 0.05, 0.045), M["taillight"], 0.012, 2 if full else 1)]
    for s in (1, -1):
        parts.append(rod("seinarm", (s * 0.05, y + 0.02, z - 0.02), (s * 0.13, y, z - 0.02), 0.006, M["trim"], 6 if full else 4))
        parts.append(box("sein", (s * 0.145, y, z - 0.02), (0.055, 0.045, 0.034), M["amber"], 0.01, 1))
    if not full:
        plate_art(parts, (0, y - 0.0665, z - 0.189), -18, 1)
    return parts


def bebek(full):
    """Motor bebek: rangka rendah, sayap depan, mesin tidur yang terlihat, dan roda jari-jari."""
    p = BEBEK
    n, lv = (16, 1) if full else (12, 0)
    seg = 12 if full else 6
    paint, trim, metal, gloss = M["paint"], M["trim"], M["rim"], M["gloss"]
    r = p["wheel"]
    parts = [
        shield("wing", [(0.40, 0.285, 0.10, 0.02), (0.54, 0.355, 0.195, 0.06), (0.70, 0.385, 0.215, 0.075), (0.84, 0.365, 0.150, 0.05), (0.90, 0.350, 0.09, 0.03)], paint, 0.028, lv),
        shield("wingback", [(0.44, 0.265, 0.09, 0.0), (0.60, 0.325, 0.165, 0.03), (0.82, 0.315, 0.12, 0.02)], trim, 0.03, lv),
        tube("spine", [(0.34, 0.745, 0.050, 0.085, 2.6, 0.5), (0.18, 0.610, 0.058, 0.080, 2.8, 0.4), (0.02, 0.575, 0.072, 0.095, 3, 0.1), (-0.10, 0.620, 0.100, 0.120, 3, 0)], paint, n, lv),
        tube("tailbody", [(-0.04, 0.615, 0.105, 0.115, 3.2, 0), (-0.25, 0.660, 0.132, 0.100, 3.0, 0), (-0.50, 0.710, 0.118, 0.080, 2.8, 0), (-0.72, 0.755, 0.080, 0.055, 2.6, 0), (-0.88, 0.790, 0.045, 0.030, 2.4, 0)], paint, n, lv),
        tube("seat", [(0.06, 0.735, 0.070, 0.030, 2.8, 0), (-0.10, 0.762, 0.115, 0.045, 3, 0), (-0.35, 0.775, 0.130, 0.045, 3.2, 0), (-0.62, 0.800, 0.120, 0.044, 3.2, 0), (-0.80, 0.812, 0.070, 0.025, 2.8, 0)], trim, n, lv),
        # Mesin tidur bersirip, penutup kopling, dan pedal.
        box("engine", (0, 0.0, 0.315), (0.17, 0.34, 0.17), metal, 0.04, 2 if full else 1),
        cylinder("case", (0, -0.03, 0.300), 0.098, 0.255, metal, "X", 20 if full else 9),
        cylinder("head", (0, 0.245, 0.345), 0.062, 0.16, trim, "Y", 14 if full else 7),
        box("chain", (-0.085, -0.34, 0.325), (0.030, 0.52, 0.070), trim, 0.012, 1),
        rod("pipe", (0.055, 0.29, 0.29), (0.115, 0.02, 0.205), 0.020, metal, seg),
        rod("pipe2", (0.115, 0.02, 0.205), (0.130, -0.34, 0.235), 0.020, metal, seg),
        rod("exhaust", (0.130, -0.32, 0.235), (0.155, -0.84, 0.355), 0.042, gloss, seg + 2),
        rod("tip", (0.153, -0.80, 0.347), (0.157, -0.875, 0.364), 0.022, M["chrome"], seg),
        fender("hugger", p["rear"], 35, 165, r + 0.040, 0.058, trim, 8 if full else 5, r),
        box("plate2", (0, 0.462, 0.785), (0.215, 0.006, 0.075), M["plate"], rot=(math.radians(16), 0, 0)),
        rod("pegbar", (-0.235, 0.02, 0.285), (0.235, 0.02, 0.285), 0.012, trim, 6),
        rod("stand", (-0.10, -0.06, 0.25), (-0.20, -0.02, 0.09), 0.010, trim, 6 if full else 4),
        rod("kick", (0.125, -0.08, 0.30), (0.150, -0.20, 0.36), 0.009, metal, 6 if full else 4),
    ]
    for s in (1, -1):
        parts.append(rod("shock", (s * 0.105, p["rear"] + 0.03, r + 0.03), (s * 0.100, -0.47, 0.655), 0.021, metal, seg))
        parts.append(rod("arm", (s * 0.085, -0.10, 0.31), (s * 0.095, p["rear"], r), 0.016, trim, 6))
        parts.append(rod("rail", (s * 0.105, -0.60, 0.80), (s * 0.070, -0.88, 0.850), 0.010, metal, 6 if full else 4))
        parts.append(rod("peg", (s * 0.19, 0.02, 0.290), (s * 0.255, 0.02, 0.290), 0.017, M["tyre"], 6))
        parts.append(box("seinf", (s * 0.135, 0.405, 0.80), (0.055, 0.030, 0.030), M["amber"], 0.008, 1))
    parts.append(rod("railend", (0.070, -0.88, 0.850), (-0.070, -0.88, 0.850), 0.010, metal, 6 if full else 4))
    parts += rear_end(p, (-0.895, 0.755), full)
    if full:
        text_plate(parts)
        front, back = parts.pop(), parts.pop()
        back.location += Vector((0, 0.004, -0.004))
        front.location += Vector((0, -0.080, 0.263))
        parts += [front, back]
    else:
        plate_art(parts, (0, 0.4665, 0.786), 16, -1)
        for s in (1, -1):
            stripe_art(parts, s, (-0.10, 0.122, 0.645), (-0.66, 0.110, 0.735), 0.045)
    cowl = [tube("cowl", [(0.255, 0.970, 0.125, 0.045, 2.8, 0.1), (0.33, 0.970, 0.150, 0.075, 2.6, 0.1), (0.415, 0.945, 0.120, 0.080, 2.4, 0.15), (0.455, 0.930, 0.085, 0.060, 2.2, 0.15)], paint, n, lv),
            tube("headlamp", [(0.430, 0.935, 0.098, 0.066, 2.2, 0.15), (0.475, 0.925, 0.070, 0.048, 2.2, 0.15)], M["headlight"], n, 0), box("meter", (0, 0.262, 1.018), (0.15, 0.09, 0.012), gloss, 0.004, 1, (math.radians(24), 0, 0))]
    return parts, steer(p, full, cowl), p


def sport(full=False):
    """Motor sport berfairing: duduk membungkuk, tangki tinggi, dan buntut runcing."""
    p = SPORT
    n = 12
    paint, trim, metal, gloss = M["paint"], M["trim"], M["rim"], M["gloss"]
    r = p["wheel"]
    parts = [
        tube("fairing", [(0.88, 0.895, 0.055, 0.035, 2.2, 0.2), (0.78, 0.900, 0.140, 0.085, 2.6, 0.1), (0.62, 0.865, 0.185, 0.150, 2.8, 0), (0.44, 0.745, 0.190, 0.245, 3, 0), (0.24, 0.585, 0.170, 0.300, 3, 0), (0.06, 0.470, 0.150, 0.230, 3, 0), (-0.10, 0.400, 0.110, 0.140, 2.8, 0)], paint, n, 0),
        tube("belly", [(0.30, 0.300, 0.120, 0.070, 2.6, 0), (0.02, 0.265, 0.115, 0.070, 2.6, 0), (-0.22, 0.270, 0.080, 0.050, 2.4, 0)], trim, n, 0),
        shield("screen", [(0.955, 0.765, 0.125, 0.10), (1.055, 0.650, 0.120, 0.09), (1.125, 0.545, 0.080, 0.06)], gloss, 0.008, 0),
        tube("tank", [(0.34, 0.840, 0.090, 0.060, 2.6, 0), (0.20, 0.895, 0.140, 0.105, 2.8, 0), (0.04, 0.880, 0.145, 0.110, 2.8, 0), (-0.10, 0.815, 0.090, 0.070, 2.6, 0)], paint, n, 0),
        tube("seat", [(-0.08, 0.790, 0.090, 0.030, 3, 0), (-0.24, 0.785, 0.140, 0.035, 3, 0), (-0.40, 0.815, 0.125, 0.030, 3, 0)], trim, n, 0),
        tube("tail", [(-0.18, 0.690, 0.115, 0.080, 2.8, 0), (-0.42, 0.780, 0.130, 0.075, 2.8, 0), (-0.66, 0.875, 0.100, 0.055, 2.6, 0), (-0.86, 0.945, 0.050, 0.028, 2.4, 0)], paint, n, 0),
        tube("pillion", [(-0.46, 0.862, 0.085, 0.022, 3, 0), (-0.66, 0.925, 0.085, 0.022, 3, 0), (-0.78, 0.958, 0.045, 0.014, 2.8, 0)], trim, n, 0),
        box("engine", (0, -0.02, 0.44), (0.26, 0.36, 0.28), trim, 0.05, 1), cylinder("clutch", (0.13, -0.05, 0.40), 0.085, 0.05, metal, "X", 10),
        rod("swingr", (0.090, -0.16, 0.38), (0.100, p["rear"], r), 0.028, metal, 6), rod("swingl", (-0.090, -0.16, 0.38), (-0.100, p["rear"], r), 0.028, metal, 6),
        rod("shock", (0, -0.24, 0.42), (0, -0.33, 0.70), 0.034, M["amber"], 7),
        rod("pipe", (0.090, 0.16, 0.250), (0.130, -0.30, 0.300), 0.026, metal, 7), rod("exhaust", (0.150, -0.30, 0.320), (0.200, -0.72, 0.540), 0.055, gloss, 9), rod("tip", (0.196, -0.69, 0.525), (0.204, -0.755, 0.558), 0.036, M["chrome"], 9),
        fender("hugger", p["rear"], 40, 140, r + 0.035, 0.070, trim, 5, r), rod("stand", (-0.10, -0.08, 0.28), (-0.21, -0.02, 0.09), 0.012, trim, 4),
    ]
    for s in (1, -1):
        parts.append(box("lamp", (s * 0.075, 0.842, 0.905), (0.105, 0.050, 0.036), M["headlight"], 0.008, 1, (0, math.radians(s * 14), math.radians(-s * 32))))
        parts.append(box("seinf", (s * 0.185, 0.660, 0.880), (0.030, 0.085, 0.028), M["amber"], 0.008, 1))
        parts.append(rod("peg", (s * 0.13, -0.27, 0.375), (s * 0.235, -0.27, 0.375), 0.014, metal, 5))
        parts.append(rod("mirrorarm", (s * 0.13, 0.62, 1.000), (s * 0.245, 0.575, 1.075), 0.008, trim, 4))
        parts.append(box("mirror", (s * 0.290, 0.570, 1.085), (0.120, 0.025, 0.060), trim, 0.015, 1))
        parts.append(box("mirrorglass", (s * 0.290, 0.556, 1.085), (0.100, 0.003, 0.044), M["chrome"]))
        stripe_art(parts, s, (0.60, 0.192, 0.80), (0.10, 0.165, 0.52), 0.085)
    parts += rear_end(p, (-0.880, 0.905), False)
    seg = 7
    helm = [rod("neck", (0, 0.50, 0.62), (0, 0.37, 0.92), 0.030, trim, seg), fender("fenderf", p["front"], 30, 160, r + 0.026, 0.066, paint, 6, r), rod("crown", (-0.09, 0.47, 0.70), (0.09, 0.47, 0.70), 0.022, metal, 5)]
    gx, gy, gz = p["grip"]
    for s in (1, -1):
        helm.append(rod("fork", (s * 0.090, p["front"], r), (s * 0.090, 0.47, 0.72), 0.024, metal, seg))
        helm.append(rod("clip", (s * 0.090, gy + 0.04, gz - 0.01), (s * (gx + 0.06), gy, gz), 0.013, trim, 5))
        helm.append(rod("grip", (s * (gx - 0.06), gy + 0.006, gz - 0.002), (s * (gx + 0.065), gy, gz), 0.018, M["tyre"], 6))
    return parts, helm, p


def electric(full=False):
    """Motor listrik kota: bidang datar bersudut bulat, lantai rata, dan garis lampu."""
    p = ELECTRIC
    n = 12
    paint, trim, metal = M["paint"], M["trim"], M["rim"]
    r = p["wheel"]
    parts = [
        shield("apron", [(0.30, 0.34, 0.175, 0.0), (0.45, 0.365, 0.195, 0.01), (0.72, 0.385, 0.200, 0.015), (0.90, 0.365, 0.175, 0.01)], paint, 0.055, 0),
        shield("inner", [(0.34, 0.305, 0.150, 0.0), (0.62, 0.335, 0.165, 0.0), (0.86, 0.325, 0.140, 0.0)], trim, 0.04, 0),
        box("floor", (0, 0.13, 0.285), (0.34, 0.44, 0.075), trim, 0.02, 1), box("battery", (0, 0.06, 0.225), (0.26, 0.56, 0.075), metal, 0.02, 1),
        tube("tailbody", [(-0.06, 0.50, 0.135, 0.195, 5, 0), (-0.16, 0.53, 0.160, 0.195, 5, 0), (-0.52, 0.60, 0.160, 0.135, 5, 0), (-0.74, 0.65, 0.140, 0.090, 5, 0), (-0.80, 0.66, 0.110, 0.070, 5, 0)], paint, n, 0),
        tube("seat", [(-0.02, 0.735, 0.110, 0.030, 4, 0), (-0.12, 0.745, 0.150, 0.038, 4, 0), (-0.56, 0.765, 0.150, 0.036, 4, 0), (-0.78, 0.770, 0.120, 0.028, 4, 0)], trim, n, 0),
        box("strip", (0, -0.812, 0.700), (0.20, 0.014, 0.022), M["taillight"], 0.004, 1), box("swing", (-0.09, -0.40, 0.27), (0.045, 0.42, 0.07), metal, 0.015, 1),
        cylinder("hub", (0, p["rear"], r), 0.095, 0.13, metal, "X", 12), fender("hugger", p["rear"], 30, 150, r + 0.040, 0.070, trim, 5, r), rod("stand", (-0.10, -0.02, 0.24), (-0.20, 0.06, 0.08), 0.012, trim, 4),
        box("plate2", (0, 0.424, 0.500), (0.215, 0.006, 0.075), M["plate"], rot=(math.radians(6), 0, 0)),
    ]
    plate_art(parts, (0, 0.4285, 0.501), 6, -1)
    for s in (1, -1):
        parts.append(box("drl", (s * 0.150, 0.412, 0.70), (0.020, 0.014, 0.26), M["headlight"], 0.004, 1))
        parts.append(box("seinf", (s * 0.150, 0.412, 0.535), (0.024, 0.014, 0.050), M["amber"], 0.004, 1))
        parts.append(rod("shock", (s * 0.115, p["rear"] + 0.02, r + 0.02), (s * 0.115, -0.46, 0.50), 0.022, metal, 6))
        stripe_art(parts, s, (-0.14, 0.160, 0.60), (-0.62, 0.156, 0.655), 0.052)
    parts += rear_end(p, (-0.800, 0.640), False)
    cowl = [cylinder("lamphouse", (0, 0.405, 0.985), 0.092, 0.10, paint, "Y", 14), cylinder("headlamp", (0, 0.458, 0.985), 0.074, 0.012, M["headlight"], "Y", 14), cylinder("ring", (0, 0.462, 0.985), 0.034, 0.012, M["gloss"], "Y", 10), box("cowl", (0, 0.31, 0.985), (0.26, 0.16, 0.075), paint, 0.025, 1),
            box("meter", (0, 0.262, 1.040), (0.16, 0.012, 0.075), M["gloss"], 0.004, 1, (math.radians(-28), 0, 0))]
    return parts, steer(p, False, cowl), p


def becak():
    """Becak: penumpang di depan di antara dua roda, pengayuh di belakang, dan tudung terpal."""
    paint, trim, metal = M["paint"], M["trim"], M["rim"]
    M["canvas"] = material("canvas", "#2b4f86", 0.9)
    M["seat"] = material("seat", "#7c2f2a", 0.8)
    parts = [
        box("floor", (0, 0.62, 0.34), (0.74, 0.78, 0.04), M["trim"]), box("cushion", (0, 0.34, 0.60), (0.72, 0.46, 0.12), M["seat"], 0.04, 1), box("base", (0, 0.32, 0.45), (0.74, 0.46, 0.20), paint),
        box("back", (0, 0.075, 0.86), (0.72, 0.09, 0.50), M["seat"], 0.03, 1, (math.radians(10), 0, 0)), box("backboard", (0, 0.015, 0.84), (0.80, 0.03, 0.62), paint, 0, 1, (math.radians(10), 0, 0)), box("toe", (0, 1.00, 0.43), (0.74, 0.03, 0.22), paint, 0, 1, (math.radians(-18), 0, 0)),
        # Rangka belakang: tiang sadel, garpu, dan batang ke badan depan.
        rod("post", (0, -0.62, 0.93), (0, -0.48, 0.34), 0.018, metal, 6), rod("beam", (0, 0.02, 0.52), (0, -0.57, 0.74), 0.024, paint, 6), rod("beam2", (0, 0.05, 0.36), (0, -0.48, 0.34), 0.024, paint, 6),
        rod("push", (-0.34, -0.10, 1.05), (0.34, -0.10, 1.05), 0.015, metal, 6), box("saddle", (0, -0.63, 0.95), (0.19, 0.27, 0.06), trim, 0.025, 1),
        fender("fender", -0.98, 25, 165, 0.375, 0.045, paint, 6, 0.33), box("chain", (0.055, -0.73, 0.335), (0.014, 0.50, 0.075), trim), box("rack", (0, -0.98, 0.735), (0.16, 0.30, 0.02), metal),
        box("reflector", (0, -1.345, 0.52), (0.08, 0.012, 0.05), M["taillight"]), cylinder("bell", (0.24, -0.10, 1.085), 0.028, 0.03, M["chrome"], "Z", 7),
        cylinder("axle", (0, 0.45, 0.33), 0.018, 1.0, metal, "X", 5),
    ]
    # Tudung lipat: kain di atas tiga lengkung besi.
    verts, faces = [], []
    arcs = [(0.06, 1.10), (0.02, 1.42), (0.20, 1.63), (0.50, 1.68), (0.78, 1.60)]
    for y, z in arcs:
        for x, dz in ((-0.42, -0.34 if z > 1.2 else 0), (-0.40, -0.06), (-0.22, 0.02), (0.22, 0.02), (0.40, -0.06), (0.42, -0.34 if z > 1.2 else 0)):
            verts.append((x, y, z + dz))
    for i in range(len(arcs) - 1):
        for k in range(5):
            faces.append((i * 6 + k, i * 6 + k + 1, i * 6 + k + 7, i * 6 + k + 6))
    hood = mesh_object("hood", verts, faces, [M["canvas"]], smooth=True)
    sol = hood.modifiers.new("t", "SOLIDIFY")
    sol.thickness = 0.012
    motor.apply_modifiers(hood)
    parts.append(hood)
    for s in (1, -1):
        parts += [box("side", (s * 0.385, 0.36, 0.66), (0.03, 0.66, 0.44), paint, 0.012, 1), rod("arm", (s * 0.385, 0.05, 0.92), (s * 0.385, 0.70, 0.86), 0.020, metal, 6), rod("strut", (s * 0.41, 0.10, 0.90), (s * 0.41, 0.72, 1.32), 0.010, metal, 5),
                  rod("stay", (s * 0.06, -0.62, 0.74), (s * 0.05, -0.98, 0.33), 0.012, paint, 5), rod("chainstay", (s * 0.05, -0.48, 0.34), (s * 0.05, -0.98, 0.33), 0.012, paint, 5), rod("pushstay", (s * 0.30, -0.10, 1.05), (s * 0.30, 0.02, 0.88), 0.014, metal, 5),
                  fender("fenderf", 0.45, 20, 160, 0.375, 0.045, paint, 6, 0.33)]
        parts[-1].location.x = s * 0.48
        parts.append(picture("side", (s * 0.4025, 0.36, 0.665), (0, s * 0.30, 0), (0, 0, 0.17), M["sticker"], 0))
    return parts


def bicycle():
    """Sepeda kota dengan keranjang, boncengan, dan spatbor."""
    paint, trim, metal = M["paint"], M["trim"], M["rim"]
    r = 0.33
    parts = [
        rod("down", (0, 0.36, 0.72), (0, -0.08, 0.29), 0.017, paint, 6), rod("top", (0, 0.34, 0.80), (0, -0.15, 0.55), 0.014, paint, 6), rod("seatpost", (0, -0.08, 0.29), (0, -0.225, 0.88), 0.016, paint, 6), rod("headtube", (0, 0.375, 0.68), (0, 0.33, 0.86), 0.021, paint, 6),
        rod("stem", (0, 0.33, 0.86), (0, 0.315, 1.01), 0.013, metal, 6), rod("bar", (-0.20, 0.33, 1.03), (0.20, 0.33, 1.03), 0.012, metal, 6), box("saddle", (0, -0.235, 0.905), (0.17, 0.26, 0.055), trim, 0.022, 1),
        fender("fenderf", 0.52, 10, 160, r + 0.03, 0.026, paint, 6, r), fender("fenderr", -0.52, 25, 185, r + 0.03, 0.026, paint, 7, r), box("chain", (0.055, -0.30, 0.31), (0.012, 0.44, 0.075), trim),
        box("rack", (0, -0.55, 0.72), (0.13, 0.34, 0.016), metal), box("reflector", (0, -0.875, 0.55), (0.06, 0.012, 0.045), M["taillight"]), box("lamp", (0, 0.44, 0.86), (0.06, 0.05, 0.05), M["chrome"], 0.012, 1), cylinder("bell", (0.13, 0.33, 1.055), 0.022, 0.025, M["chrome"], "Z", 6),
        rod("stand", (-0.05, -0.50, 0.32), (-0.13, -0.56, 0.05), 0.008, metal, 4),
    ]
    # Keranjang kawat: rangka dan dua lapis batang.
    for z, w, d in ((0.98, 0.34, 0.25), (0.86, 0.31, 0.22), (0.74, 0.28, 0.19)):
        for y in (0.56 - d / 2, 0.56 + d / 2):
            parts.append(box("wire", (0, y, z), (w, 0.008, 0.008), trim))
        for x in (-w / 2, w / 2):
            parts.append(box("wire", (x, 0.56, z), (0.008, d, 0.008), trim))
    for i in range(5):
        x = -0.14 + i * 0.07
        for y0, y1 in ((0.665, 0.685), (0.465, 0.435)):
            parts.append(rod("wire", (x, y0, 0.74), (x * 1.2, y1, 0.98), 0.004, trim, 3))
    for s in (1, -1):
        parts += [rod("fork", (s * 0.045, 0.52, r), (s * 0.03, 0.385, 0.68), 0.011, paint, 5), rod("stay", (s * 0.045, -0.52, r), (0, -0.17, 0.66), 0.009, paint, 5), rod("chainstay", (s * 0.045, -0.52, r), (0, -0.08, 0.29), 0.010, paint, 5), rod("rackstay", (s * 0.05, -0.52, r), (s * 0.06, -0.62, 0.715), 0.007, metal, 4),
                  rod("sweep", (s * 0.20, 0.33, 1.03), (s * 0.27, 0.235, 1.02), 0.012, metal, 5), rod("grip", (s * 0.265, 0.25, 1.02), (s * 0.28, 0.12, 1.015), 0.017, M["tyre"], 6)]
    return parts


def crank():
    """Engkol dan pedal; titik asal di sumbunya supaya game bisa memutarnya."""
    metal, trim = M["rim"], M["trim"]
    parts = [cylinder("bb", (0, 0, 0), 0.02, 0.18, metal, "X", 6), cylinder("ring", (0.055, 0, 0), 0.085, 0.006, metal, "X", 14)]
    for s in (1, -1):
        parts += [rod("arm", (s * 0.085, 0, 0), (s * 0.095, s * 0.165, 0), 0.010, metal, 4), box("pedal", (s * 0.145, s * 0.165, 0), (0.09, 0.075, 0.022), trim)]
    return parts


def wire_wheel(spokes=14, segments=20, thick=1.0):
    """Roda jari-jari kawat berjari-jari satu."""
    k = thick
    parts = [lathe("tyre", [(-0.10 * k, 0.80), (-0.15 * k, 0.86), (-0.12 * k, 0.95), (0, 0.995), (0.12 * k, 0.95), (0.15 * k, 0.86), (0.10 * k, 0.80)], M["tyre"], segments), lathe("rim", [(0.10 * k, 0.81), (0.09 * k, 0.76), (-0.09 * k, 0.76), (-0.10 * k, 0.81)], M["rim"], segments),
             lathe("hub", [(0.16 * k, 0.0), (0.16 * k, 0.09), (-0.16 * k, 0.09), (-0.16 * k, 0.0)], M["rim"], 8)]
    for i in range(spokes):
        a = i * math.tau / spokes
        side = 0.13 * k if i % 2 else -0.13 * k
        lean = 0.22 if i % 4 < 2 else -0.22
        parts.append(rod("spoke", (side, math.cos(a + lean) * 0.08, math.sin(a + lean) * 0.08), (0, math.cos(a) * 0.77, math.sin(a) * 0.77), 0.008, M["rim"], 3))
    out = join(parts, "wire")
    apply_transform(out)
    smooth_by_angle(out, 40)
    return out


def ojek_box():
    """Boks antar di belakang jok ojek; titik asal di tengah bawah."""
    paint = M["paint"]
    parts = [box("box", (0, 0, 0.21), (0.44, 0.42, 0.42), paint, 0.025, 1), box("lid", (0, 0, 0.405), (0.455, 0.435, 0.045), M["trim"], 0.012, 1), box("strip", (0, -0.212, 0.10), (0.38, 0.006, 0.025), M["chrome"])]
    for s in (1, -1):
        parts.append(picture("side", (s * 0.2225, 0, 0.215), (0, s * 0.19, 0), (0, 0, 0.105), M["decal"], 0))
    parts.append(picture("back", (0, -0.2125, 0.235), (0.195, 0, 0), (0, 0, 0.105), M["decal"], 0))
    return parts


# Yang jarang lewat menyusul setelah permainan mulai supaya unduhan awal tetap kecil.
RARE = ("sport", "electric", "becak", "bicycle", "crank", "sport_m", "pedal_m", "guest_f", "guest_m")


def publish(stem, objects):
    rare = [o for o in objects if o.name.removesuffix("_far") in RARE]
    export_glb(MODELS / "vehicles" / f"{stem}.glb", [o for o in objects if o not in rare])
    export_glb(MODELS / "vehicles" / f"{stem}-rare.glb", rare)


def assemble(parts, name):
    out = join(parts, name)
    apply_transform(out)
    smooth_by_angle(out, 42)
    return out


def detail():
    """Motor bebek untuk pemain."""
    reset()
    paint_set()
    M["helmet"] = material("helmet", "#e9e7e0", 0.25)
    body, helm, p = bebek(True)
    frame, bar = assemble(body, "Body"), assemble(helm, "Helm")
    head = Vector((0, *p["head"]))
    bar.data.transform(Matrix.Translation(-head))
    bar.location = head
    round_wheel = wire_wheel(28, 36)
    round_wheel.data.transform(Matrix.Scale(p["wheel"], 4))
    round_wheel.name = "Wheel"
    made = [frame, bar, round_wheel, helmet((0, 0, 0))]
    export_glb(MODELS / "vehicles" / "bebek.glb", made)
    folder = preview_dir()
    if folder:
        round_wheel.location = (0, p["front"], p["wheel"])
        back = round_wheel.copy()
        back.location = (0, p["rear"], p["wheel"])
        bpy.context.scene.collection.objects.link(back)
        made[3].location = (0.9, -0.3, 0.2)
        ground()
        render_views(folder, "bebek", (0, 0, 0.62), VIEWS, size=(760, 520), lens=48, samples=10)


def traffic():
    reset()
    paint_set()
    kinds = {"motor": lambda: [motor.body(False), motor.helm(False)], "bebek": lambda: sum(bebek(False)[:2], []), "sport": lambda: sum(sport()[:2], []), "electric": lambda: sum(electric()[:2], []), "becak": becak, "bicycle": bicycle}
    done = []
    for name, make in kinds.items():
        near = encode(assemble(make(), name), name)
        done += [near, far_copy(near, 420 if name != "becak" else 520)]
    cast = motor.wheel(1.0, 14, 5)
    extra = {"wheel_cast": cast, "wheel_wire": wire_wheel(), "crank": assemble(crank(), "crank"), "box_ojek": assemble(ojek_box(), "box_ojek")}
    done += [encode(ob, name) for name, ob in extra.items()]
    publish("bikes", done)
    for o in done:
        print(f"  {o.name}: {sum(len(q.vertices) - 2 for q in o.data.polygons)} segitiga, ukuran {[round(v, 2) for v in o.dimensions]}")
    folder = preview_dir()
    if folder:
        ground()
        for i, o in enumerate(done):
            o.hide_render = o.name.startswith("wheel") or o.name == "crank"
            o.location = ((i // 2 - 2.8) * 1.35, 0 if i % 2 == 0 else -2.6, 0)
        layout = {"motor": ((0.64, -0.62), 0.285, "wheel_cast"), "bebek": ((0.62, -0.60), 0.30, "wheel_wire"), "sport": ((0.68, -0.66), 0.30, "wheel_cast"), "electric": ((0.60, -0.58), 0.25, "wheel_cast"), "bicycle": ((0.52, -0.52), 0.33, "wheel_wire")}
        named = {o.name: o for o in done}
        for name, (axles, r, style) in layout.items():
            for y in axles:
                w = named[style].copy()
                w.hide_render = False
                w.location, w.scale = (named[name].location.x, y, r), (r, r, r)
                bpy.context.scene.collection.objects.link(w)
        render_views(folder, "bikes", (0.2, -0.6, 0.6), {"front": (3.0, 7.4, 2.6), "back": (-3.0, -8.6, 2.6)}, size=(1500, 560), lens=44, samples=10)


# ------------------------------------------------------------------ orang
HIP = (0, -0.26, 0.90)
SCOOTER = dict(hip=HIP, grip=(0.31, 0.185, 1.055), foot=(0.125, 0.10, 0.42))
MOPED = dict(hip=(0, -0.26, 0.885), grip=(0.32, 0.165, 1.035), foot=(0.215, -0.03, 0.375), knee=(0.55, 1.2, 0.85), bend=11)
RACE = dict(hip=(0, -0.26, 0.905), grip=(0.28, 0.275, 0.965), foot=(0.205, -0.34, 0.465), knee=(0.45, 1.3, 0.55), elbow=(0.85, -0.25, 0.45), bend=52)
# Mengayuh: titik asalnya sadel sepeda. Becak memakai letak yang sama, digeser oleh game.
PEDAL = dict(hip=(0, -0.24, 1.00), grip=(0.285, 0.125, 1.055), foot=(0.145, 0.03, 0.375), foot_l=(0.145, -0.19, 0.375), knee=(0.20, 1.2, 0.95), bend=16, helmet=False)
# Sopir dan penumpang: titik asalnya panggul di jok.
DRIVE = dict(hip=(0, 0, 0), grip=(0.155, 0.47, 0.44), foot=(0.11, 0.66, -0.12), knee=(0.16, 0.9, 0.6), elbow=(0.55, 0.1, -0.4), bend=-14, helmet=False, legs=False)
GUEST = dict(hip=(0, 0, 0), grip=(0.10, 0.34, 0.17), foot=(0.10, 0.52, -0.36), knee=(0.12, 1.2, 0.3), elbow=(0.6, -0.2, -0.2), bend=-8, helmet=False, fist=False)
PEOPLE = {
    "rider_m": ("Male_Adult_08", 1500, SCOOTER), "rider_f": ("Female_Adult_03", 1500, {**SCOOTER, "hip": (0, -0.17, 0.90)}),
    "moped_m": ("Male_Adult_01", 1400, MOPED), "moped_f": ("Female_Adult_06", 1400, {**MOPED, "hip": (0, -0.20, 0.885)}),
    "sport_m": ("Male_Adult_15", 1400, RACE), "pedal_m": ("Male_Adult_17", 1400, PEDAL),
    "driver_m": ("Male_Adult_09", 800, DRIVE), "driver_f": ("Female_Adult_08", 800, DRIVE), "guest_f": ("Female_Adult_06", 700, GUEST), "guest_m": ("Male_Adult_01", 700, GUEST),
}
LIGHT = ("rider_m", "rider_f", "moped_m", "moped_f", "sport_m", "pedal_m")


def people():
    reset()
    paint_set()
    M["helmet"] = material("helmet", "#e9e7e0", 0.25)
    done = []
    for name, (source, tris, pose) in PEOPLE.items():
        ob = encode(rider(source, name, tris, pose), name)
        done.append(ob)
        if name in LIGHT:
            done.append(far_copy(ob, 420))
    publish("riders", done)
    for o in done:
        print(f"  {o.name}: {sum(len(q.vertices) - 2 for q in o.data.polygons)} segitiga")
    folder = preview_dir()
    if folder:
        ground()
        near = [o for o in done if not o.name.endswith("_far")]
        for o in done:
            o.hide_render = o not in near
        for i, o in enumerate(near):
            o.location = ((i - 4.5) * 1.05, 0, 0.55 if o.name.startswith(("driver", "guest")) else 0)
        render_views(folder, "people", (0, 0, 0.85), {"front": (2.2, 7.6, 1.9), "side": (-7.5, 4.6, 1.8)}, size=(1500, 460), lens=44, samples=10)


if __name__ == "__main__":
    {"bebek": detail, "traffic": traffic, "people": people}[sys.argv[sys.argv.index("--") + 1]]()
