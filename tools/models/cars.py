"""Kendaraan roda empat orisinal. Tidak meniru model atau merek yang ada.

    node tools/models/run-blender.mjs cars <hatchback|mpv|angkot|pickup|bus> [--preview folder]
    node tools/models/run-blender.mjs cars traffic [--preview folder]

Yang pertama membuat versi detail untuk dikendarai pemain; `traffic` membuat
versi ringan semua jenis dalam satu GLB untuk lalu lintas dan kendaraan parkir.
"""
import math
import sys
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
from carkit import (M, S, Skin, arch_lip, body, cut_arches, encode, far_copy, front, helm, lining, number_plate, rear, section, side, split_door, steel_wheel, step, top, use, wheel, wheel_well)
from common import MODELS, apply_transform, box, cylinder, export_glb, join, material, mesh_object, preview_dir, render_views, reset, smooth_by_angle
from mathutils import Matrix, Vector

# Stasiun dari depan ke belakang. Tiap baris: y, lalu 11 titik (x, z) dari sill ke garis tengah.
HATCHBACK = [
    (1.965, [(0.40, .27), (0.52, .29), (0.585, .40), (0.60, .52), (0.585, .635), (0.56, .665), (0.52, .685), (0.42, .70), (0.30, .71), (0.15, .715), (0, .718)]),
    (1.90, [(0.60, .22), (0.70, .25), (0.755, .38), (0.77, .54), (0.75, .69), (0.715, .735), (0.66, .76), (0.52, .785), (0.36, .80), (0.18, .81), (0, .813)]),
    (1.70, [(0.68, .20), (0.775, .23), (0.825, .38), (0.845, .56), (0.825, .745), (0.785, .80), (0.725, .83), (0.56, .855), (0.38, .873), (0.19, .884), (0, .888)]),
    (1.24, [(0.70, .19), (0.80, .22), (0.850, .38), (0.872, .60), (0.850, .82), (0.805, .872), (0.74, .90), (0.57, .925), (0.39, .944), (0.19, .957), (0, .962)]),
    (0.84, [(0.70, .19), (0.80, .22), (0.846, .38), (0.866, .62), (0.850, .86), (0.812, .925), (0.765, .955), (0.712, .967), (0.650, .975), (0.33, .996), (0, 1.004)]),
    (0.06, [(0.70, .19), (0.80, .22), (0.842, .38), (0.862, .63), (0.846, .885), (0.812, .945), (0.782, .97), (0.632, 1.395), (0.575, 1.440), (0.31, 1.468), (0, 1.476)]),
    (-0.20, [(0.70, .19), (0.80, .22), (0.842, .38), (0.862, .635), (0.846, .895), (0.812, .955), (0.782, .98), (0.640, 1.418), (0.582, 1.465), (0.31, 1.494), (0, 1.502)]),
    (-0.29, [(0.70, .19), (0.80, .22), (0.842, .38), (0.862, .635), (0.846, .898), (0.812, .958), (0.782, .984), (0.640, 1.420), (0.582, 1.467), (0.31, 1.496), (0, 1.504)]),
    (-1.00, [(0.70, .19), (0.80, .22), (0.846, .38), (0.868, .65), (0.854, .925), (0.816, .995), (0.778, 1.025), (0.628, 1.402), (0.570, 1.446), (0.305, 1.474), (0, 1.482)]),
    (-1.28, [(0.70, .20), (0.80, .23), (0.850, .39), (0.872, .66), (0.858, .94), (0.816, 1.02), (0.770, 1.06), (0.612, 1.378), (0.556, 1.420), (0.30, 1.447), (0, 1.455)]),
    (-1.60, [(0.69, .22), (0.79, .25), (0.840, .40), (0.862, .66), (0.850, .94), (0.808, 1.03), (0.760, 1.075), (0.594, 1.300), (0.540, 1.350), (0.29, 1.380), (0, 1.388)]),
    (-1.80, [(0.66, .24), (0.76, .27), (0.812, .41), (0.838, .65), (0.832, .90), (0.800, .97), (0.758, 1.000), (0.640, 1.020), (0.45, 1.035), (0.23, 1.044), (0, 1.047)]),
    (-1.90, [(0.60, .27), (0.71, .30), (0.765, .43), (0.790, .60), (0.790, .80), (0.765, .86), (0.725, .885), (0.60, .90), (0.42, .91), (0.21, .917), (0, .919)]),
    (-1.955, [(0.42, .31), (0.54, .33), (0.61, .43), (0.635, .55), (0.625, .68), (0.60, .72), (0.56, .738), (0.46, .75), (0.32, .758), (0.16, .763), (0, .765)]),
]


def raised(row, dz, y=None):
    """Baris yang sama dengan atap lebih tinggi."""
    return (row[0] if y is None else y, [(x, z + (dz if i >= 7 else 0)) for i, (x, z) in enumerate(row[1])])


MPV = [(y + 0.20, p) for y, p in HATCHBACK[:4]] + [HATCHBACK[4], raised(HATCHBACK[5], 0.13), raised(HATCHBACK[6], 0.15), raised(HATCHBACK[7], 0.155)] + [
    raised(HATCHBACK[8], 0.185), raised(HATCHBACK[8], 0.185, -1.10),
    (-1.72, [(0.70, .20), (0.80, .23), (0.850, .39), (0.870, .66), (0.856, .95), (0.816, 1.02), (0.778, 1.045), (0.655, 1.560), (0.60, 1.605), (0.31, 1.632), (0, 1.640)]),
    (-2.00, [(0.68, .22), (0.78, .25), (0.836, .40), (0.858, .66), (0.846, .95), (0.812, 1.03), (0.775, 1.060), (0.670, 1.120), (0.60, 1.140), (0.30, 1.150), (0, 1.153)]),
    (-2.08, [(0.64, .25), (0.74, .28), (0.800, .42), (0.826, .62), (0.820, .86), (0.790, .92), (0.750, .950), (0.64, .965), (0.45, .975), (0.23, .982), (0, .985)]),
    (-2.14, [(0.46, .30), (0.58, .32), (0.65, .43), (0.675, .56), (0.665, .70), (0.64, .75), (0.60, .770), (0.50, .785), (0.34, .795), (0.17, .80), (0, .802)]),
]
ANGKOT = [
    section(1.80, 0.70, 0.31, 0.86, 0.93, 0.62, 0.58, 0.02), section(1.75, 0.765, 0.26, 0.93, 1.01, 0.72, 0.70, 0.02), section(1.66, 0.78, 0.24, 0.99, 1.08, 0.75, 0.715, 0.02),
    section(1.22, 0.785, 0.23, 1.00, 1.79, 0.755, 0.665), section(1.10, 0.785, 0.23, 1.00, 1.83, 0.755, 0.67), section(0.14, 0.785, 0.23, 1.00, 1.85, 0.755, 0.675), section(0.04, 0.785, 0.23, 1.00, 1.85, 0.755, 0.675),
    section(-0.68, 0.785, 0.23, 1.00, 1.85, 0.755, 0.675), section(-0.78, 0.785, 0.23, 1.00, 1.85, 0.755, 0.675), section(-1.52, 0.785, 0.24, 1.00, 1.84, 0.755, 0.67), section(-1.74, 0.78, 0.26, 1.00, 1.81, 0.75, 0.66), section(-1.83, 0.73, 0.30, 0.98, 1.74, 0.70, 0.61, 0.02),
]
PICKUP = [
    section(2.02, 0.74, 0.36, 0.92, 1.00, 0.66, 0.62, 0.02), section(1.96, 0.815, 0.30, 0.99, 1.08, 0.77, 0.75, 0.02), section(1.86, 0.835, 0.28, 1.05, 1.15, 0.80, 0.765, 0.02),
    section(1.42, 0.84, 0.27, 1.06, 1.86, 0.805, 0.705), section(1.30, 0.84, 0.27, 1.06, 1.90, 0.805, 0.71), section(0.62, 0.84, 0.27, 1.06, 1.91, 0.805, 0.71), section(0.40, 0.84, 0.28, 1.06, 1.90, 0.805, 0.705), section(0.32, 0.80, 0.32, 1.04, 1.84, 0.76, 0.67, 0.02),
]
_WINDOWS = [2.02, 0.62, -0.78, -2.18, -3.58]
BUS = [
    section(4.66, 1.10, 0.42, 1.02, 1.12, 1.02, 0.98, 0.02), section(4.60, 1.19, 0.36, 1.10, 1.22, 1.15, 1.12, 0.02), section(4.50, 1.215, 0.34, 1.16, 1.30, 1.185, 1.16, 0.02), section(4.28, 1.225, 0.33, 1.18, 2.72, 1.195, 1.115, 0.05), section(4.14, 1.225, 0.33, 1.18, 2.86, 1.195, 1.11, 0.06),
    section(3.40, 1.225, 0.33, 1.18, 2.90, 1.195, 1.11, 0.06),
    *[section(y + d, 1.225, 0.33, 1.18, 2.90, 1.195, 1.11, 0.06) for y in _WINDOWS for d in (1.26, 0.0)],
    section(-4.62, 1.22, 0.34, 1.18, 2.89, 1.19, 1.105, 0.06), section(-4.80, 1.19, 0.38, 1.18, 2.84, 1.15, 1.06, 0.05), section(-4.88, 1.10, 0.44, 1.16, 2.74, 1.06, 0.97, 0.03),
]


def region_for(side_glass, side_gloss, windscreen, rear_glass=None, skirt=None, stripe=()):
    """Material untuk sel antara stasiun i,i+1 dan baris k,k+1."""

    def region(i, k):
        if k == 0 or (k == 1 and skirt and skirt[0] <= i <= skirt[1]):
            return "trim"
        if k == 6 and i in side_glass:
            return "glass"
        if k == 6 and i in side_gloss:
            return "gloss"
        if i == windscreen and k >= 8 or rear_glass is not None and i == rear_glass and k >= 7:
            return "glass"
        if k in stripe and i > windscreen:
            return "stripe"
        return "paint"

    return region


CITY_DOOR = [(0.80, 0.93), (0.79, 0.52), (0.70, 0.30), (-0.22, 0.29), (-0.245, 0.60)]


def city(**extra):
    base = dict(paint="#c8102e", stripe="#e8e4da", front_shift=0.0, tail=0.0, axles=(1.24, -1.24), track=0.735, wheel=0.305, arch=0.062, half=0.87,
                door=[*CITY_DOOR, (-0.245, 1.412), (0.045, 1.398), (0.42, 1.205), (0.80, 0.985)], hinge=(0.845, 0.80, 0.0), helm=(0.36, 0.47, 0.88), helm_size=1.0, helm_tilt=-23,
                cabin=(-1.80, 0.93), plates=(0.535, 0.667), dash=(0.80, 0.80, 1.42), seats=(-0.02, 0.33), benches=((-0.98, 0.37),), kind="city")
    return SimpleNamespace(**{**base, **extra})


SPECS = {
    "hatchback": city(
        stations=HATCHBACK, region=region_for({4, 5, 7, 8}, {6}, 4, 10, (2, 10)), spoiler=(-1.52, -1.775, 1.075),
        tail_lamp=lambda s: [(s * 0.615, 0.72), (s * 0.755, 0.72), (s * 0.785, 0.955), (s * 0.60, 0.945)],
        tail_blink=lambda s: [(s * 0.635, 0.80), (s * 0.755, 0.80), (s * 0.760, 0.835), (s * 0.632, 0.835)]),
    "mpv": city(
        stations=MPV, region=region_for({4, 5, 7, 9}, {6, 8}, 4, 10, (2, 11)), front_shift=0.20, tail=-0.20, axles=(1.42, -1.38), arch=0.066, spoiler=(-1.62, -2.03, 1.15), cabin=(-1.98, 0.93),
        door=[*CITY_DOOR, (-0.245, 1.552), (0.045, 1.525), (0.42, 1.265), (0.80, 0.985)], plates=(0.535, 0.62), benches=((-0.98, 0.40), (-1.62, 0.46)),
        tail_lamp=lambda s: [(s * 0.655, 0.80), (s * 0.795, 0.80), (s * 0.765, 1.10), (s * 0.68, 1.10)],
        tail_blink=lambda s: [(s * 0.675, 0.88), (s * 0.790, 0.88), (s * 0.785, 0.925), (s * 0.675, 0.925)]),
    "angkot": SimpleNamespace(
        kind="van", paint="#1f7a4d", stripe="#f2c230", stations=ANGKOT, region=region_for({3, 4, 6, 8}, {2, 5, 7}, 2, None, (2, 9)), axles=(1.22, -1.05), track=0.66, wheel=0.275, arch=0.055, half=0.785,
        door=[(1.24, 0.98), (0.93, 0.70), (0.88, 0.30), (0.12, 0.29), (0.10, 0.70), (0.10, 1.755), (1.06, 1.735), (1.14, 1.50)], hinge=(0.765, 1.20, 0.0), helm=(0.34, 1.10, 0.95), helm_size=1.05, helm_tilt=-48,
        cabin=(-1.72, 1.60), plates=(0.40, 0.42), dash=(1.42, 0.86, 1.36), seats=(0.52, 0.42), benches=(), side_benches=(-0.65, 1.5), lamps=(0.44, 0.67, 0.60, 0.78), tails=(0.58, 0.71, 0.52, 0.90), bumper=(0.36, 1.50), back_glass=(0.52, 1.10, 1.62), board="LYN  TUNJUNGAN"),
    "pickup": SimpleNamespace(
        kind="van", paint="#e9e7e0", stripe="#2f5d8a", stations=PICKUP, region=region_for({3, 4}, {2, 5}, 2, None, (2, 5)), axles=(1.38, -1.30), track=0.71, wheel=0.315, arch=0.055, half=0.84,
        door=[(1.42, 1.04), (1.08, 0.76), (1.02, 0.34), (0.64, 0.33), (0.60, 0.72), (0.60, 1.815), (1.26, 1.80), (1.36, 1.55)], hinge=(0.82, 1.38, 0.0), helm=(0.36, 1.30, 1.02), helm_size=1.05, helm_tilt=-45,
        cabin=(0.36, 1.80), plates=(0.46, 0.60), dash=(1.62, 0.92, 1.46), seats=(0.80, 0.50), benches=(), lamps=(0.48, 0.73, 0.66, 0.85), tails=None, bumper=(0.41, 1.60), back_glass=(0.52, 1.20, 1.66), board=None),
    "bus": SimpleNamespace(
        kind="van", paint="#b81f2b", stripe="#f3efe6", stations=BUS, region=region_for({3, 4, 6, 8, 10, 12, 14}, {2, 5, 7, 9, 11, 13, 15}, 2, None, (2, 16), stripe=(5,)), axles=(2.72, -2.55), track=1.02, wheel=0.48, arch=0.07, half=1.225,
        door=[(4.08, 1.16), (4.08, 0.50), (3.44, 0.50), (3.44, 2.76), (4.08, 2.72)], hinge=(1.20, 4.06, 0.0), helm=(0.62, 4.02, 1.42), helm_size=1.28, helm_tilt=-58,
        cabin=(-4.7, 4.45), plates=(0.62, 0.66), dash=(4.30, 1.20, 2.1), seats=(3.42, 0.95), benches=(), coach=True, lamps=(0.70, 1.02, 0.60, 0.80), tails=(0.86, 1.06, 0.72, 1.30), bumper=(0.46, 2.36), back_glass=(0.86, 1.45, 2.30), board="TUNJUNGAN"),
}


def city_details(ob, full=True):
    """Mobil penumpang: hatchback dan MPV. Kembalikan (bagian bodi, bagian pintu kanan depan)."""
    skin = Skin(ob, 1.0 if full else 0.34)
    f, r = S.front_shift, S.tail
    parts, door = [], []
    for s in (1, -1):
        v = side(s)
        # Pintu depan dan belakang.
        if full:
            parts.append(skin.ribbon("door", [(0.80, 0.93), (0.79, 0.52), (0.70, 0.30), (-0.22, 0.29), (-0.245, 0.60), (-0.245, 0.97)], v, M["trim"]))
        if full:
            parts.append(skin.ribbon("door2", [(-0.245, 0.29), (-0.86, 0.30), (-0.90, 0.60), (-1.03, 0.86), (-1.05, 1.01)], v, M["trim"]))
        if full:
            parts.append(skin.ribbon("fuel", [(-1.42 + r, 0.80), (-1.55 + r, 0.80), (-1.55 + r, 0.92), (-1.42 + r, 0.92), (-1.42 + r, 0.80)], v, M["trim"], 0.005))
        for y in (-0.09, -0.83):
            (door if s > 0 and y > -0.5 else parts).append(skin.patch("handle", [(y - 0.075, 0.822), (y + 0.075, 0.818), (y + 0.075, 0.850), (y - 0.075, 0.854)], v, M["paint"], 0.022, 6, 2))
        # Lampu depan membungkus sudut; diproyeksikan dari depan dan samping.
        parts.append(skin.patch("lampf", [(s * 0.40, 0.640), (s * 0.745, 0.672), (s * 0.735, 0.775), (s * 0.44, 0.735)], front, M["gloss"], 0.004, 16, 6))
        parts.append(skin.patch("lamp", [(s * 0.445, 0.660), (s * 0.725, 0.690), (s * 0.72, 0.752), (s * 0.47, 0.718)], front, M["headlight"], 0.011, 14, 4))
        parts.append(skin.patch("fog", [(s * 0.50, 0.335), (s * 0.66, 0.345), (s * 0.67, 0.43), (s * 0.53, 0.42)], front, M["gloss"], 0.005, 6, 4))
        if full:
            parts.append(skin.patch("drl", [(s * 0.545, 0.372), (s * 0.645, 0.380), (s * 0.648, 0.400), (s * 0.555, 0.392)], front, M["headlight"], 0.011, 5, 2))
        # Lampu belakang vertikal dengan sirip ke pintu bagasi.
        parts.append(skin.patch("tail", S.tail_lamp(s), rear, M["taillight"], 0.012, 6, 10))
        if full:
            parts.append(skin.patch("reflector", [(s * 0.50, 0.41), (s * 0.68, 0.42), (s * 0.68, 0.445), (s * 0.50, 0.435)], rear, M["taillight"], 0.008, 6, 1))
        parts.append(skin.patch("sein", S.tail_blink(s), rear, M["amber"], 0.016, 3, 2))
        # Kap mesin.
        if full:
            parts.append(skin.ribbon("hood", [(s * 0.70, 0.86), (s * 0.68, 1.30 + f), (s * 0.60, 1.66 + f), (s * 0.44, 1.80 + f)], top, M["trim"]))
    if full:
        parts.append(skin.ribbon("hoodf", [(-0.44, 1.80 + f), (0, 1.845 + f), (0.44, 1.80 + f)], top, M["trim"]))
    if full:
        parts.append(skin.ribbon("cowl", [(-0.70, 0.865), (0, 0.90), (0.70, 0.865)], top, M["trim"], 0.03))
    parts.append(skin.patch("grille", [(-0.43, 0.615), (0.43, 0.615), (0.40, 0.690), (-0.40, 0.690)], front, M["gloss"], 0.005, 20, 4))
    if full:
        parts.append(skin.patch("grilleline", [(-0.40, 0.648), (0.40, 0.648), (0.40, 0.656), (-0.40, 0.656)], front, M["chrome"], 0.010, 20, 1))
    parts.append(skin.patch("intake", [(-0.46, 0.315), (0.46, 0.315), (0.40, 0.475), (-0.40, 0.475)], front, M["gloss"], 0.004, 16, 5))
    for i in range(3 if full else 0):
        z = 0.35 + i * 0.035
        parts.append(skin.patch("slat", [(-0.43, z), (0.43, z), (0.43, z + 0.008), (-0.43, z + 0.008)], front, M["trim"], 0.012, 12, 1))
    parts.append(skin.patch("platef", [(-0.215, 0.475), (0.215, 0.475), (0.215, 0.595), (-0.215, 0.595)], front, M["gloss"], 0.006, 6, 3))
    parts.append(skin.patch("diffuser", [(-0.50, 0.295), (0.50, 0.295), (0.56, 0.40), (-0.56, 0.40)], rear, M["trim"], 0.005, 14, 4))
    parts.append(skin.patch("plater", [(-0.24, 0.60), (0.24, 0.60), (0.24, 0.735), (-0.24, 0.735)], rear, M["gloss"], 0.005, 6, 3))
    if full:
        parts.append(skin.ribbon("hatch", [(-0.62, 0.985), (-0.60, 0.80), (-0.52, 0.57), (0.52, 0.57), (0.60, 0.80), (0.62, 0.985)], rear, M["trim"]))
    # Spoiler atap menutup tepi atas kaca belakang.
    roof_z = skin.hit(*top((0, S.spoiler[0])), 0).z
    spoiler = box("spoiler", (0, S.spoiler[0] - 0.08, roof_z - 0.012), (1.02, 0.26, 0.05), M["paint"], 0.022, 3, (math.radians(7), 0, 0))
    brake3 = box("brake3", (0, S.spoiler[0] - 0.212, roof_z - 0.030), (0.26, 0.012, 0.016), M["taillight"])
    wiper = box("wiperr", (0.05, S.spoiler[1], S.spoiler[2]), (0.36, 0.014, 0.014), M["trim"], rot=(0, math.radians(-6), 0))
    parts += [spoiler, brake3, wiper]
    for x, ang in ((-0.30, 7), (0.22, 7)) if full else ():
        parts.append(box("wiper", (x, 0.775, 1.035), (0.50, 0.016, 0.014), M["trim"], rot=(0, math.radians(ang), math.radians(4))))
    for s in (1, -1):
        owner = door if s > 0 else parts
        owner.append(box("mirror", (s * 0.955, 0.565, 1.015), (0.155, 0.095, 0.115), M["paint"], 0.036, 3))
        owner.append(box("mirrorglass", (s * 0.955, 0.514, 1.015), (0.125, 0.008, 0.085), M["chrome"], 0.003, 1))
        owner.append(box("mirrorarm", (s * 0.850, 0.580, 0.975), (0.10, 0.045, 0.03), M["trim"], 0.01, 1))
        # Bibir lengkung roda dari plastik hitam.
        for y in S.axles:
            parts.append(arch_lip(s, y, skin, 26 if full else 9))
            parts.append(wheel_well(s, y, 20 if full else 7))
        parts.append(box("mudflap", (s * 0.74, S.axles[1] - 0.40, 0.235), (0.15, 0.012, 0.15), M["trim"]))
    parts.append(cylinder("exhaust", (0.46, -1.90 + r, 0.285), 0.032, 0.14, M["chrome"], "Y", 14))
    fin_z = skin.hit(*top((0, S.spoiler[0] + 0.24)), 0).z
    parts.append(box("antenna", (0, S.spoiler[0] + 0.24, fin_z + 0.022), (0.024, 0.13, 0.055), M["gloss"], 0.010, 2, (math.radians(-14), 0, 0)))
    parts += number_plate(skin, full)
    return parts, door

def van_details(ob, full=True):
    """Kendaraan berhidung datar: angkot, pikap, dan bus."""
    skin = Skin(ob, 1.0 if full else 0.34)
    parts, door = [], []
    nose, tail = S.stations[0][0], S.stations[-1][0]
    x0, x1, z0, z1 = S.lamps
    bz, bw = S.bumper
    for s in (1, -1):
        v = side(s)
        parts.append(skin.patch("lampf", [(s * (x0 - 0.03), z0 - 0.03), (s * (x1 + 0.02), z0 - 0.02), (s * (x1 + 0.02), z1 + 0.02), (s * (x0 - 0.03), z1 + 0.03)], front, M["gloss"], 0.004, 8, 5))
        parts.append(skin.patch("lamp", [(s * x0, z0), (s * x1, z0 + 0.01), (s * x1, z1), (s * x0, z1)], front, M["headlight"], 0.013, 8, 4))
        parts.append(skin.patch("sein", [(s * (x1 - 0.05), z0 - 0.09), (s * (x1 + 0.01), z0 - 0.08), (s * (x1 + 0.01), z0 - 0.045), (s * (x1 - 0.05), z0 - 0.045)], front, M["amber"], 0.012, 2, 1))
        if S.tails:
            a, b, c, d = S.tails
            parts.append(skin.patch("tail", [(s * a, c), (s * b, c), (s * b, d), (s * a, d)], rear, M["taillight"], 0.012, 3, 6))
            parts.append(skin.patch("blink", [(s * a, c + (d - c) * 0.4), (s * b, c + (d - c) * 0.4), (s * b, c + (d - c) * 0.6), (s * a, c + (d - c) * 0.6)], rear, M["amber"], 0.016, 3, 1))
        for y in S.axles:
            if skin.hit(*v((y, S.wheel + S.arch + 0.08)), 0) is None:
                continue
            parts.append(arch_lip(s, y, skin, 24 if full else 9))
            parts.append(wheel_well(s, y, 20 if full else 7))
        owner = door if s > 0 and S.half < 1 else parts
        hz = S.door[0][1]
        owner.append(skin.patch("handle", [(S.door[4][0] + 0.09, hz - 0.16), (S.door[4][0] + 0.23, hz - 0.16), (S.door[4][0] + 0.23, hz - 0.125), (S.door[4][0] + 0.09, hz - 0.125)], v, M["trim"], 0.02, 4, 1))
        if full:
            edge = S.door if S.half > 1 else S.door[:5]
            parts.append(skin.ribbon("door", edge + (edge[:1] if S.half > 1 else []), v, M["trim"], 0.008))
        # Spion bertangkai.
        my, mz = S.hinge[1] + (0.42 if S.half > 1 else 0.10), S.helm[2] + (0.62 if S.half > 1 else 0.13)
        parts.append(box("mirror", (s * (S.half + 0.13), my, mz), (0.13 if S.half < 1 else 0.20, 0.06, 0.17 if S.half < 1 else 0.40), M["trim"], 0.025, 2))
        parts.append(box("mirrorarm", (s * (S.half + 0.03), my, mz - 0.03), (0.16, 0.025, 0.025), M["trim"]))
    # Muka: gril, bumper, dan pelat.
    parts.append(skin.patch("grille", [(-x0 + 0.05, z0 + 0.01), (x0 - 0.05, z0 + 0.01), (x0 - 0.05, z1 - 0.02), (-x0 + 0.05, z1 - 0.02)], front, M["gloss"], 0.006, 12, 3))
    for i in range(3 if full else 0):
        z = z0 + 0.03 + i * (z1 - z0) * 0.3
        parts.append(skin.patch("slat", [(-x0 + 0.07, z), (x0 - 0.07, z), (x0 - 0.07, z + 0.014), (-x0 + 0.07, z + 0.014)], front, M["chrome"], 0.012, 10, 1))
    parts.append(box("bumperf", (0, nose - 0.005, bz), (bw, 0.13, 0.17), M["trim"], 0.04, 3 if full else 1))
    if S.tails:
        parts.append(box("bumperr", (0, tail + 0.01, bz), (bw, 0.12, 0.15), M["trim"], 0.04, 3 if full else 1))
    w, a, b = S.back_glass
    parts.append(skin.patch("backglass", [(-w, a), (w, a), (w * 0.93, b), (-w * 0.93, b)], rear, M["gloss"], 0.006 if full else 0.035, 10, 6))
    if full:
        for x in (-S.half * 0.4, S.half * 0.25):
            p = skin.hit(*front((x, S.helm[2] + 0.18)), 0.01)
            if p:
                parts.append(box("wiper", p, (S.half * 0.62, 0.014, 0.014), M["trim"], rot=(0, math.radians(9), 0)))
    if S.board:
        top_z = S.stations[3][1][9][1]
        if S.half > 1:
            parts.append(skin.patch("led", [(-0.86, top_z - 0.36), (0.86, top_z - 0.36), (0.84, top_z - 0.10), (-0.84, top_z - 0.10)], front, M["gloss"], 0.02, 12, 2))
            lettering(parts, skin, S.board, 0.20, top_z - 0.23, 0.075, full)
        else:
            y = S.stations[3][0] - 0.05
            parts.append(box("board", (0, y, top_z + 0.10), (0.80, 0.05, 0.17), M["stripe"], 0.012, 1))
            if full:
                text(parts, S.board, 0.085, (0, y + 0.028, top_z + 0.10), M["trim"])
    if S.kind == "van" and S.half < 1 and S.tails:
        # Pintu penumpang di kiri dibiarkan terbuka, kebiasaan angkot.
        v = side(-1)
        parts.append(skin.patch("open", [(0.02, 0.34), (-0.64, 0.34), (-0.64, 1.70), (0.02, 1.70)], v, M["interior"], 0.004, 8, 10))
        parts.append(skin.patch("openin", [(-0.02, 0.40), (-0.60, 0.40), (-0.60, 1.66), (-0.02, 1.66)], v, M["gloss"], 0.009, 8, 10))
        parts.append(box("step", (-0.80, -0.31, 0.27), (0.16, 0.66, 0.035), M["trim"]))
        for s in (1, -1):
            parts.append(skin.patch("line", [(0.88 if s > 0 else 0.86, 0.62), (0.10, 0.62), (0.10, 0.74), (0.96, 0.74)], side(s), M["stripe"], 0.004, 8, 1) if s < 0 else skin.patch("line", [(0.0, 0.62), (-1.60, 0.62), (-1.60, 0.74), (0.0, 0.74)], side(s), M["stripe"], 0.004, 12, 1))
        parts.append(skin.patch("line2", [(-0.72, 0.62), (-1.60, 0.62), (-1.60, 0.74), (-0.72, 0.74)], v, M["stripe"], 0.004, 8, 1))
    if S.half > 1:
        v = side(-1)
        for y0, y1 in ((4.08, 3.44), (0.55, -0.62)):
            parts.append(skin.patch("pdoor", [(y0, 0.42), (y1, 0.42), (y1, 2.66), (y0, 2.66)], v, M["trim"], 0.010, 6, 12))
            m = (y0 + y1) / 2
            for a, b in ((y0 - 0.05, m + 0.025), (m - 0.025, y1 + 0.05)):
                parts.append(skin.patch("pglass", [(a, 0.60), (b, 0.60), (b, 2.58), (a, 2.58)], v, M["gloss"], 0.018, 3, 10))
        for s in (1, -1):
            parts.append(skin.patch("marker", [(-1.2, 0.80), (-1.34, 0.80), (-1.34, 0.84), (-1.2, 0.84)], side(s), M["amber"], 0.01, 1, 1))
        parts.append(box("ac", (0, -0.6, 3.05), (1.7, 2.6, 0.20), M["stripe"], 0.07, 3 if full else 1))
        parts.append(box("tailbar", (0, tail + 0.02, 2.52), (0.6, 0.02, 0.04), M["taillight"]))
    if S.tails is None:
        parts += flatbed()
    parts += number_plate(skin if S.tails else Rear(skin, S.bed_end), full)
    return parts, door


class Rear:
    """Pelat belakang pikap menempel di ujung bak, bukan di kabin."""

    def __init__(self, skin, y):
        self.skin, self.y = skin, y

    def hit(self, origin, direction, lift):
        return self.skin.hit(origin, direction, lift) if direction[1] < 0 else Vector((origin[0], self.y, origin[2]))


def flatbed():
    paint, trim = M["paint"], M["trim"]
    y0, y1, w = 0.26, S.bed_end + 0.02, 0.83
    mid, length = (y0 + y1) / 2, y0 - y1
    parts = [box("bed", (0, mid, 0.76), (w * 2, length, 0.07), trim), box("frame", (0, mid + 0.1, 0.52), (0.78, length + 0.4, 0.14), trim), box("head", (0, y0 - 0.02, 1.02), (w * 2, 0.05, 0.50), paint, 0.012, 1), box("gate", (0, y1 + 0.02, 0.98), (w * 2, 0.05, 0.40), paint, 0.012, 1)]
    for s in (1, -1):
        parts.append(box("panel", (s * w, mid, 0.98), (0.05, length, 0.40), paint, 0.012, 1))
        parts.append(box("tail", (s * 0.68, y1 - 0.012, 0.66), (0.24, 0.03, 0.10), M["taillight"], 0.01, 1))
        parts.append(box("blink", (s * 0.53, y1 - 0.013, 0.66), (0.06, 0.03, 0.10), M["amber"], 0.01, 1))
        parts.append(box("guard", (s * 0.72, S.axles[1], 0.70), (0.24, 0.80, 0.03), trim))
        for i in range(4):
            parts.append(box("rib", (s * (w + 0.03), y0 - 0.25 - i * (length - 0.5) / 3, 0.98), (0.02, 0.05, 0.38), paint))
    return parts


def text(parts, content, size, at, mat, turn=math.pi):
    curve = bpy.data.curves.new("t", "FONT")
    curve.body, curve.size, curve.resolution_u = content, size, 1
    curve.align_x = curve.align_y = "CENTER"
    ob = bpy.data.objects.new("t", curve)
    ob.location, ob.rotation_euler = at, (math.pi / 2, 0, turn)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.ops.object.convert(target="MESH")
    ob = bpy.context.view_layer.objects.active
    ob.data.materials.clear()
    ob.data.materials.append(mat)
    parts.append(ob)


def lettering(parts, skin, content, size, z, lift, full):
    p = skin.hit(*front((0, z)), lift)
    if p is None:
        return
    if full:
        text(parts, content, size, p, M["sign"])
    else:
        # Dari jauh tulisan LED terbaca sebagai garis menyala.
        parts.append(box("ledlite", p, (1.15, 0.01, 0.11), M["sign"]))


def cabin():
    """Jok, dasbor, dan bangku; sebagian besar hanya terlihat lewat kaca."""
    dark, soft = M["trim"], M["interior"]
    dy, dz, width = S.dash
    sy, sz = S.seats
    hx, hy, hzz = S.helm
    parts = [box("dash", (0, dy, dz), (width, 0.34, 0.26), dark, 0.07, 3), box("cluster", (hx, dy - 0.14, dz + 0.155), (0.34, 0.14, 0.08), dark, 0.03, 2), cylinder("column", (hx, hy + 0.13, hzz - 0.04), 0.028, 0.26, dark, "Y", 10)]
    if S.kind == "city":
        parts.append(box("console", (0, 0.20, 0.40), (0.20, 0.80, 0.24), dark, 0.05, 2))
    for s in (1, -1) if S.half < 1 else (1,):
        x = s * abs(hx)
        parts.append(box("cushion", (x, sy, sz), (0.49, 0.52, 0.17), soft, 0.06, 3))
        parts.append(box("back", (x, sy - 0.31, sz + 0.35), (0.47, 0.13, 0.62), soft, 0.055, 3, (math.radians(-11), 0, 0)))
        parts.append(box("rest", (x, sy - 0.405, sz + 0.74), (0.26, 0.09, 0.17), soft, 0.04, 3, (math.radians(-8), 0, 0)))
    for by, bz in S.benches:
        parts.append(box("bench", (0, by, bz), (1.22, 0.48, 0.18), soft, 0.06, 3))
        parts.append(box("benchback", (0, by - 0.29, bz + 0.33), (1.22, 0.14, 0.56), soft, 0.06, 3, (math.radians(-14), 0, 0)))
    if hasattr(S, "side_benches"):
        mid, length = S.side_benches
        for s in (1, -1):
            parts.append(box("bench", (s * 0.50, mid, 0.55), (0.36, length, 0.12), soft, 0.04, 2))
    if hasattr(S, "coach"):
        parts.append(box("floor", (0, -0.1, 0.72), (2.2, 8.6, 0.04), dark))
        for i in range(9):
            y = 2.3 - i * 0.78
            for x in (-0.72, 0.72):
                if x < 0 and -0.7 < y < 0.7:
                    continue
                parts.append(box("seat", (x, y, 1.12), (0.86, 0.42, 0.10), soft, 0.03, 1))
                parts.append(box("seatb", (x, y - 0.22, 1.45), (0.86, 0.08, 0.66), M["paint"], 0.03, 1))
        for x in (-0.42, 0.42):
            parts.append(cylinder("rail", (x, -0.4, 2.55), 0.018, 6.4, M["chrome"], "Y", 6))
    return parts


def rim(full=True):
    if S.kind == "city" and full:
        return wheel()
    return steel_wheel(S.wheel, 0.30 if S.half > 1 else 0.17, 32 if full else 12)


def build(name):
    """Versi detail: bodi, pintu, setir, dan roda sebagai objek terpisah."""
    reset()
    use(SPECS[name])
    if name == "pickup":
        S.bed_end = -2.10
    shell = step("bodi", body)
    step("lengkung roda", cut_arches, shell)
    extra, fittings = step("detail", city_details if S.kind == "city" else van_details, shell)
    panel = step("pintu", split_door, shell)
    extra.append(step("kabin", lining, shell, "lining", 0.022, 0.4 if S.half < 1 else 0.2))
    fittings.append(lining(panel, "card", 0.055, 1.0, True))
    car = join([shell, *extra, *cabin()], "Body")
    step("smooth", smooth_by_angle, car, 40)
    door = join([panel, *fittings], "Door")
    smooth_by_angle(door, 40)
    # Origin pintu dipindah ke engselnya supaya game cukup memutarnya.
    apply_transform(door)
    door.data.transform(Matrix.Translation(-Vector(S.hinge)))
    door.location = S.hinge
    round_wheel = step("roda", rim)
    turner = helm()
    car.data.validate()
    door.data.validate()
    target = MODELS / "hatchback.glb" if name == "hatchback" else MODELS / "vehicles" / f"{name}.glb"
    export_glb(target, [car, door, turner, round_wheel])
    folder = preview_dir()
    if folder:
        door.rotation_euler = (0, 0, math.radians(62))
        place_wheels(round_wheel)
        ground()
        size = S.stations[0][0] - S.stations[-1][0]
        h = S.stations[len(S.stations) // 2][1][-1][1]
        render_views(folder, name, (0.1, (S.stations[0][0] + S.stations[-1][0]) / 2, h * 0.48), {"front": (size * 0.85, size * 1.15, h * 1.15), "back": (-size * 0.85, -size * 1.15, h * 1.15), "side": (size * 1.55, 0.2, h * 0.8)}, size=(820, 480), lens=50)


def place_wheels(source):
    source.location = (S.track, S.axles[0], S.wheel)
    out = [source]
    for x, y in ((S.track, S.axles[1]), (-S.track, S.axles[0]), (-S.track, S.axles[1])):
        w = source.copy()
        w.data = source.data.copy()
        w.location, w.rotation_euler = (x, y, S.wheel), (0, 0, 0 if x > 0 else math.pi)
        bpy.context.scene.collection.objects.link(w)
        out.append(w)
    return out


def ground():
    mesh_object("ground", [(-30, -30, 0), (30, -30, 0), (30, 30, 0), (-30, 30, 0)], [(0, 1, 2, 3)], [material("g", "#6b6e72", 0.9)])


def lite(name):
    """Versi ringan satu mesh tanpa roda dan tanpa kabin."""
    use(SPECS[name])
    if name == "pickup":
        S.bed_end = -2.10
    shell = body(1)
    cut_arches(shell, 12)
    extra, fittings = (city_details if S.kind == "city" else van_details)(shell, False)
    car = join([shell, *extra, *fittings], name)
    apply_transform(car)
    smooth_by_angle(car, 42)
    car.data.validate()
    return encode(car, name)


def traffic():
    reset()
    made = []
    for name in SPECS:
        near = lite(name)
        made += [near, far_copy(near, 1000 if name == "bus" else 750)]
    use(SPECS["angkot"])
    unit = steel_wheel(1.0, 0.62, 14)
    made.append(encode(unit, "wheel"))
    export_glb(MODELS / "vehicles" / "traffic.glb", made)
    for o in made:
        print(f"  {o.name}: {sum(len(p.vertices) - 2 for p in o.data.polygons)} segitiga, ukuran {[round(v, 2) for v in o.dimensions]}")
    folder = preview_dir()
    if folder:
        for i, o in enumerate(made):
            o.location.x = (i // 2 - 2.5) * 3.0
            o.location.y = 0 if i % 2 else 11
        ground()
        render_views(folder, "traffic", (0, 0, 1.0), {"front": (12, 32, 9), "back": (-12, -22, 9)}, size=(1200, 520), lens=42)


args = sys.argv[sys.argv.index("--") + 1 :]
traffic() if args[0] == "traffic" else build(args[0])
