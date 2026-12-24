"""Kendaraan roda empat orisinal. Tidak meniru model atau merek yang ada.

    node tools/models/run-blender.mjs cars <jenis di DRIVABLE> [--preview folder]
    node tools/models/run-blender.mjs cars traffic [--preview folder]

Yang pertama membuat versi detail untuk dikendarai pemain; `traffic` membuat
versi ringan semua jenis dalam satu GLB untuk lalu lintas dan kendaraan parkir,
berikut roda dan benda tambahan seperti papan taksi dan muatan bak.
"""
import math
import sys
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
from carkit import (M, S, Skin, apply_scale, arch_lip, body, capped_wheel, cut_arches, encode, far_copy, front, helm, lining, number_plate, picture, plain_alloy, rear, section, side, split_door, steel_wheel, step, top, use, wheel,
                    wheel_well)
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


def shaped(row, y=None, x=1.0, low=0.0, belt=0.0, roof=0.0):
    """Baris yang sama dengan lebar dan tinggi lain: bagian bawah, garis kaca, dan atap digeser sendiri-sendiri."""
    lift = [low, low, low, (low + belt) / 2, belt, belt, belt, roof, roof, roof, roof]
    return (row[0] if y is None else y, [(px * x, z + dz) for (px, z), dz in zip(row[1], lift)])


H = HATCHBACK
# Mobil kota: hidung pendek, atap tinggi, buntut tegak.
CITYCAR = [
    shaped(H[0], 1.765, 0.93, 0.01, 0.03, 0.03), shaped(H[1], 1.715, 0.94, 0, 0.025, 0.03), shaped(H[2], 1.545, 0.95, 0, 0.02, 0.02), shaped(H[3], 1.17, 0.95, 0, 0.01, 0.01), shaped(H[4], 0.84, 0.95),
    shaped(H[5], 0.16, 0.95, 0, 0, 0.05), shaped(H[6], None, 0.95, 0, 0, 0.06), shaped(H[7], None, 0.95, 0, 0, 0.06), shaped(H[8], None, 0.95, 0, 0, 0.075), shaped(H[9], -1.19, 0.95, 0, 0, 0.085),
    shaped(H[10], -1.47, 0.95, 0, 0, 0.125), shaped(H[11], -1.64, 0.95, 0, 0.03, 0.05), shaped(H[12], -1.715, 0.95, 0, 0.03, 0.05), shaped(H[13], -1.765, 0.94, 0, 0.02, 0.03),
]
# Sedan tiga kotak: atap lebih rendah dan bagasi terpisah.
SEDAN = [(y + 0.18, p) for y, p in H[:4]] + [H[4], raised(H[5], -0.03), raised(H[6], -0.035), raised(H[7], -0.035), raised(H[8], -0.04), raised(H[9], -0.05, -1.25)] + [
    (-1.74, [(0.70, .20), (0.80, .23), (0.850, .39), (0.872, .66), (0.858, .93), (0.816, 1.00), (0.765, 1.030), (0.590, 1.046), (0.50, 1.052), (0.26, 1.058), (0, 1.060)]),
    (-2.04, [(0.68, .22), (0.78, .25), (0.836, .40), (0.858, .65), (0.846, .915), (0.806, .985), (0.755, 1.010), (0.585, 1.026), (0.49, 1.032), (0.25, 1.038), (0, 1.040)]),
    (-2.17, [(0.62, .26), (0.72, .29), (0.785, .42), (0.812, .60), (0.805, .82), (0.775, .90), (0.735, .935), (0.56, .955), (0.45, .963), (0.23, .970), (0, .972)]),
    (-2.235, [(0.44, .30), (0.56, .32), (0.63, .42), (0.66, .55), (0.65, .70), (0.625, .76), (0.585, .785), (0.47, .80), (0.34, .808), (0.17, .813), (0, .815)]),
]
# SUV: garis kaca dan kap tinggi, muka tegak, kolong lega.
SUV = [
    shaped(H[0], 2.13, 1.03, 0.13, 0.20, 0.20), shaped(H[1], 2.085, 1.03, 0.11, 0.20, 0.22), shaped(H[2], 1.93, 1.02, 0.10, 0.19, 0.205), shaped(H[3], 1.44, 1.02, 0.10, 0.16, 0.17), shaped(H[4], None, 1.02, 0.10, 0.13, 0.14),
    shaped(H[5], None, 1.02, 0.10, 0.13, 0.23), shaped(H[6], None, 1.02, 0.10, 0.13, 0.235), shaped(H[7], None, 1.02, 0.10, 0.13, 0.235), shaped(H[8], None, 1.02, 0.10, 0.105, 0.25), shaped(H[8], -1.10, 1.02, 0.10, 0.105, 0.25),
    (-1.78, [(0.714, .30), (0.816, .33), (0.867, .47), (0.887, .72), (0.873, 1.02), (0.836, 1.10), (0.800, 1.130), (0.678, 1.62), (0.622, 1.668), (0.326, 1.695), (0, 1.703)]),
    (-2.02, [(0.694, .32), (0.796, .35), (0.853, .48), (0.875, .74), (0.863, 1.04), (0.828, 1.12), (0.790, 1.150), (0.688, 1.210), (0.612, 1.230), (0.306, 1.240), (0, 1.243)]),
    (-2.12, [(0.653, .36), (0.755, .39), (0.816, .50), (0.843, .70), (0.836, .94), (0.806, 1.01), (0.765, 1.040), (0.653, 1.055), (0.459, 1.065), (0.235, 1.072), (0, 1.075)]),
    (-2.17, [(0.469, .40), (0.592, .42), (0.663, .52), (0.689, .64), (0.678, .79), (0.653, .84), (0.612, .860), (0.510, .875), (0.347, .885), (0.173, .890), (0, .892)]),
]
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
# Minibus: hidung pendek miring, dinding tegak, dipakai juga oleh ambulans.
MINIBUS = [
    section(2.42, 0.74, 0.36, 0.84, 0.93, 0.66, 0.62, 0.02), section(2.36, 0.82, 0.30, 0.93, 1.03, 0.78, 0.75, 0.02), section(2.22, 0.85, 0.27, 1.01, 1.13, 0.815, 0.78, 0.02), section(1.92, 0.86, 0.25, 1.07, 1.24, 0.83, 0.79, 0.02),
    section(1.20, 0.86, 0.25, 1.08, 2.00, 0.83, 0.74), section(1.08, 0.86, 0.25, 1.08, 2.04, 0.83, 0.745), section(0.30, 0.86, 0.25, 1.08, 2.07, 0.83, 0.745), section(0.20, 0.86, 0.25, 1.08, 2.07, 0.83, 0.745),
    section(-0.95, 0.86, 0.25, 1.08, 2.07, 0.83, 0.745), section(-1.05, 0.86, 0.25, 1.08, 2.07, 0.83, 0.745), section(-2.12, 0.86, 0.26, 1.08, 2.05, 0.83, 0.74), section(-2.33, 0.85, 0.28, 1.08, 2.01, 0.82, 0.725), section(-2.43, 0.80, 0.34, 1.05, 1.93, 0.76, 0.66, 0.02),
]
# Kabin truk ringan di atas mesin; bak atau boksnya dibuat terpisah.
CAB = [
    section(2.92, 0.80, 0.56, 1.28, 1.38, 0.72, 0.68, 0.02), section(2.86, 0.90, 0.48, 1.36, 1.46, 0.85, 0.82, 0.02), section(2.76, 0.925, 0.44, 1.42, 1.54, 0.885, 0.85, 0.02),
    section(2.42, 0.93, 0.42, 1.44, 2.24, 0.89, 0.79), section(2.30, 0.93, 0.42, 1.44, 2.30, 0.89, 0.795), section(1.62, 0.93, 0.42, 1.44, 2.31, 0.89, 0.795), section(1.40, 0.93, 0.43, 1.44, 2.30, 0.89, 0.79), section(1.28, 0.89, 0.48, 1.42, 2.22, 0.84, 0.75, 0.02),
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


# Muka mobil: garis luar (kiri-bawah, kanan-bawah, kanan-atas, kiri-atas) untuk sisi kanan, dilihat dari depan.
FACE = dict(
    house=[(0.40, 0.640), (0.745, 0.672), (0.735, 0.775), (0.44, 0.735)], lamp=[(0.445, 0.660), (0.725, 0.690), (0.72, 0.752), (0.47, 0.718)],
    drl=[(0.545, 0.372), (0.645, 0.380), (0.648, 0.400), (0.555, 0.392)], fog=[(0.50, 0.335), (0.66, 0.345), (0.67, 0.43), (0.53, 0.42)],
    grille=[(-0.43, 0.615), (0.43, 0.615), (0.40, 0.690), (-0.40, 0.690)], bars=(0.648,), intake=[(-0.46, 0.315), (0.46, 0.315), (0.40, 0.475), (-0.40, 0.475)], slats=(0.35, 0.385, 0.42),
    plate=(0.475, 0.595), hood=[(0.70, 0.86), (0.68, 1.30), (0.60, 1.66), (0.44, 1.80)], nose=1.845, cowl=0.865)
# Isi lampu belakang tegak: rem di atas, sein di tengah, lampu mundur di bawah. (bahan, kiri, kanan, bawah, atas) dalam proporsi.
STACK = (("taillight", 0.05, 0.95, 0.42, 0.97), ("amber", 0.08, 0.92, 0.22, 0.38), ("chrome", 0.10, 0.90, 0.04, 0.18))


def city(face=None, **extra):
    base = dict(paint="#c8102e", stripe="#e8e4da", front_shift=0.0, tail=0.0, lift=0.0, axles=(1.24, -1.24), track=0.735, wheel=0.305, arch=0.062, half=0.87,
                door=[*CITY_DOOR, (-0.245, 1.412), (0.045, 1.398), (0.42, 1.205), (0.80, 0.985)], door2=[(-0.245, 0.29), (-0.86, 0.30), (-0.90, 0.60), (-1.03, 0.86), (-1.05, 1.01)], fuel=-1.42,
                hinge=(0.845, 0.80, 0.0), helm=(0.36, 0.47, 0.88), helm_size=1.0, helm_tilt=-23, rear_door=[(-0.62, 0.985), (-0.60, 0.80), (-0.52, 0.57), (0.52, 0.57), (0.60, 0.80), (0.62, 0.985)],
                cabin=(-1.80, 0.93), plates=(0.535, 0.667), dash=(0.80, 0.80, 1.42), seats=(-0.02, 0.33), benches=((-0.98, 0.37),), stack=STACK, rails=False, rims=(5, 0.16, 1.0), sticker=[(0.18, 0.80), (0.58, 0.80), (0.58, 0.90), (0.18, 0.90)],
                emblem=[(-0.86, 0.44), (0.66, 0.44), (0.66, 0.74), (-0.86, 0.74)], kind="city")
    return SimpleNamespace(**{**base, **extra, "face": {**FACE, **(face or {})}})


SPECS = {
    "hatchback": city(
        stations=HATCHBACK, region=region_for({4, 5, 7, 8}, {6}, 4, 10, (2, 10)), spoiler=(-1.52, -1.775, 1.075), tail_lamp=[(0.615, 0.72), (0.755, 0.72), (0.785, 0.955), (0.60, 0.945)]),
    "mpv": city(
        stations=MPV, region=region_for({4, 5, 7, 9}, {6, 8}, 4, 10, (2, 11)), front_shift=0.20, tail=-0.20, axles=(1.42, -1.38), arch=0.066, spoiler=(-1.62, -2.03, 1.15), cabin=(-1.98, 0.93),
        door=[*CITY_DOOR, (-0.245, 1.552), (0.045, 1.525), (0.42, 1.265), (0.80, 0.985)], plates=(0.535, 0.62), benches=((-0.98, 0.40), (-1.62, 0.46)), fuel=-1.62, rims=(7, 0.0, 1.5),
        tail_lamp=[(0.655, 0.80), (0.795, 0.80), (0.765, 1.10), (0.68, 1.10)]),
    "citycar": city(
        stations=CITYCAR, paint="#d8a11e", region=region_for({4, 5, 7, 8}, {6}, 4, 10, (2, 10)), front_shift=-0.18, tail=0.15, axles=(1.12, -1.14), track=0.70, wheel=0.285, arch=0.058, half=0.827, cabin=(-1.62, 0.93),
        door=[*CITY_DOOR, (-0.245, 1.470), (0.145, 1.438), (0.42, 1.250), (0.80, 0.985)], hinge=(0.80, 0.80, 0.0), helm=(0.34, 0.47, 0.88), fuel=-1.36, spoiler=(-1.42, -1.62, 1.12), plates=(0.52, 0.66), rims=(8, 0.0, 1.1),
        face=dict(house=[(0.36, 0.615), (0.695, 0.645), (0.69, 0.800), (0.42, 0.775)], lamp=[(0.40, 0.640), (0.675, 0.665), (0.67, 0.780), (0.44, 0.752)], grille=[(-0.34, 0.655), (0.34, 0.655), (0.30, 0.700), (-0.30, 0.700)], bars=(),
                  intake=[(-0.50, 0.300), (0.50, 0.300), (0.36, 0.455), (-0.36, 0.455)], hood=[(0.66, 0.87), (0.64, 1.30), (0.56, 1.64), (0.42, 1.77)], plate=(0.462, 0.580)),
        tail_lamp=[(0.625, 0.80), (0.735, 0.80), (0.715, 1.045), (0.605, 1.045)], sticker=[(0.16, 0.82), (0.54, 0.82), (0.54, 0.915), (0.16, 0.915)]),
    "sedan": city(
        stations=SEDAN, paint="#a9adb1", region=region_for({4, 5, 7, 8}, {6}, 4, 9, (2, 10)), front_shift=0.18, tail=-0.28, axles=(1.41, -1.32), wheel=0.31, spoiler=None, brake3=(-1.70, 1.088), cabin=(-1.72, 0.93),
        door=[*CITY_DOOR, (-0.245, 1.378), (0.045, 1.365), (0.42, 1.188), (0.80, 0.985)], door2=[(-0.245, 0.29), (-0.88, 0.30), (-0.93, 0.60), (-1.08, 0.86), (-1.10, 1.01)], fuel=-1.52, plates=(0.535, 0.60), rims=(10, 0.0, 0.8),
        rear_door=[(-0.60, 0.965), (-0.60, 0.79), (-0.36, 0.74), (0.36, 0.74), (0.60, 0.79), (0.60, 0.965)], deck=((0.585, -1.76), (0.60, -2.10)),
        face=dict(house=[(0.36, 0.665), (0.755, 0.690), (0.74, 0.775), (0.40, 0.735)], lamp=[(0.39, 0.680), (0.735, 0.703), (0.725, 0.758), (0.42, 0.720)], grille=[(-0.37, 0.575), (0.37, 0.575), (0.34, 0.715), (-0.34, 0.715)], bars=(0.605, 0.640, 0.675),
                  fog=[(0.52, 0.330), (0.70, 0.340), (0.70, 0.395), (0.56, 0.390)], plate=(0.445, 0.560), intake=[(-0.46, 0.305), (0.46, 0.305), (0.42, 0.425), (-0.42, 0.425)], slats=(0.335, 0.370)),
        tail_lamp=[(0.40, 0.800), (0.765, 0.790), (0.765, 0.905), (0.42, 0.895)], stack=(("taillight", 0.34, 0.98, 0.06, 0.94), ("amber", 0.18, 0.31, 0.10, 0.90), ("chrome", 0.03, 0.15, 0.10, 0.90)), sticker=[(0.06, 0.845), (0.36, 0.845), (0.36, 0.920), (0.06, 0.920)]),
    "suv": city(
        stations=SUV, paint="#4b5a4a", region=region_for({4, 5, 7, 9}, {6, 8}, 4, 10, (1, 11)), front_shift=0.18, tail=-0.22, lift=0.13, axles=(1.38, -1.38), track=0.745, wheel=0.35, arch=0.075, half=0.888, cabin=(-1.98, 0.93),
        door=[(0.80, 1.065), (0.79, 0.64), (0.70, 0.42), (-0.22, 0.41), (-0.245, 0.72), (-0.245, 1.645), (0.045, 1.622), (0.42, 1.383), (0.80, 1.122)], door2=[(-0.245, 0.41), (-0.84, 0.42), (-0.88, 0.72), (-1.03, 0.98), (-1.05, 1.13)],
        hinge=(0.862, 0.80, 0.0), helm=(0.37, 0.47, 1.04), dash=(0.80, 0.95, 1.46), seats=(-0.02, 0.50), benches=((-0.98, 0.53),), spoiler=(-1.70, -2.05, 1.235), plates=(0.600, 0.80), rails=True, rims=(6, 0.0, 1.9),
        rear_door=[(-0.64, 1.12), (-0.63, 0.92), (-0.56, 0.68), (0.56, 0.68), (0.63, 0.92), (0.64, 1.12)],
        face=dict(house=[(0.40, 0.885), (0.775, 0.905), (0.765, 0.975), (0.42, 0.950)], lamp=[(0.42, 0.897), (0.755, 0.917), (0.747, 0.962), (0.44, 0.938)], beam=[(0.575, 0.680), (0.735, 0.695), (0.735, 0.800), (0.585, 0.790)],
                  drl=None, fog=None, grille=[(-0.50, 0.685), (0.50, 0.685), (0.385, 0.945), (-0.385, 0.945)], bars=(0.735, 0.790, 0.845, 0.900), intake=[(-0.54, 0.420), (0.54, 0.420), (0.50, 0.545), (-0.50, 0.545)], slats=(0.455, 0.500), plate=(0.545, 0.660),
                  hood=[(0.70, 1.02), (0.69, 1.44), (0.62, 1.78), (0.46, 1.90)], nose=1.93, cowl=1.00),
        tail_lamp=[(0.655, 0.86), (0.800, 0.86), (0.780, 1.115), (0.665, 1.115)], stack=(("taillight", 0.05, 0.95, 0.52, 0.97), ("amber", 0.08, 0.92, 0.27, 0.46), ("chrome", 0.10, 0.90, 0.05, 0.21)),
        sticker=[(0.18, 0.96), (0.56, 0.96), (0.56, 1.055), (0.18, 1.055)], emblem=[(-0.86, 0.62), (0.66, 0.62), (0.66, 0.92), (-0.86, 0.92)]),
    "angkot": SimpleNamespace(
        kind="van", paint="#1f7a4d", stripe="#f2c230", stations=ANGKOT, region=region_for({3, 4, 6, 8}, {2, 5, 7}, 2, None, (2, 9)), axles=(1.22, -1.05), track=0.66, wheel=0.275, arch=0.055, half=0.785,
        door=[(1.24, 0.98), (0.93, 0.70), (0.88, 0.30), (0.12, 0.29), (0.10, 0.70), (0.10, 1.755), (1.06, 1.735), (1.14, 1.50)], hinge=(0.765, 1.20, 0.0), helm=(0.34, 1.10, 0.95), helm_size=1.05, helm_tilt=-48,
        cabin=(-1.72, 1.60), plates=(0.40, 0.42), dash=(1.42, 0.86, 1.36), seats=(0.52, 0.42), benches=(), side_benches=(-0.65, 1.5), lamps=(0.44, 0.67, 0.60, 0.78), tails=(0.58, 0.71, 0.52, 0.90), bumper=(0.36, 1.50), back_glass=(0.52, 1.10, 1.62), board="LYN  TUNJUNGAN",
        opening=[(0.02, 0.34), (-0.64, 0.34), (-0.64, 1.70), (0.02, 1.70)], emblem=(0.80, 0.44, 0.78, 0.94)),
    "pickup": SimpleNamespace(
        kind="van", paint="#e9e7e0", stripe="#2f5d8a", stations=PICKUP, region=region_for({3, 4}, {2, 5}, 2, None, (2, 5)), axles=(1.38, -1.30), track=0.71, wheel=0.315, arch=0.055, half=0.84,
        door=[(1.42, 1.04), (1.08, 0.76), (1.02, 0.34), (0.64, 0.33), (0.60, 0.72), (0.60, 1.815), (1.26, 1.80), (1.36, 1.55)], hinge=(0.82, 1.38, 0.0), helm=(0.36, 1.30, 1.02), helm_size=1.05, helm_tilt=-45,
        cabin=(0.36, 1.80), plates=(0.46, 0.60), dash=(1.62, 0.92, 1.46), seats=(0.80, 0.50), benches=(), lamps=(0.48, 0.73, 0.66, 0.85), tails=None, bumper=(0.41, 1.60), back_glass=(0.52, 1.20, 1.66), board=None, load="flatbed", bed_end=-2.10),
    "minibus": SimpleNamespace(
        kind="van", paint="#e4e4e0", stripe="#2f5d8a", stations=MINIBUS, region=region_for({3, 5, 7, 9}, {4, 6, 8, 10}, 3, None, (2, 10)), axles=(1.62, -1.42), track=0.74, wheel=0.325, arch=0.055, half=0.86,
        door=[(1.17, 1.05), (1.16, 0.80), (1.10, 0.34), (0.30, 0.33), (0.25, 0.75), (0.25, 1.985), (1.08, 1.965), (1.17, 1.90)], hinge=(0.84, 1.17, 0.0), helm=(0.38, 1.42, 1.06), helm_size=1.05, helm_tilt=-42,
        cabin=(-2.36, 1.90), plates=(0.50, 0.68), dash=(1.70, 0.98, 1.50), seats=(0.86, 0.55), benches=((-0.10, 0.56), (-0.95, 0.56), (-1.75, 0.58)), lamps=(0.50, 0.77, 0.70, 0.86), tails=(0.70, 0.80, 0.86, 1.34), bumper=(0.41, 1.66), back_glass=(0.60, 1.18, 1.82), board=None,
        slide=[(0.20, 1.08), (0.20, 0.36), (-0.95, 0.36), (-0.95, 1.08)], emblem=(0.10, 1.10, 0.70, 0.98), badge=(0.0, 0.92, 0.42, 0.10)),
    "boxtruck": SimpleNamespace(
        kind="van", paint="#e9e7e0", stripe="#2f5d8a", stations=CAB, region=region_for({3, 4}, {2, 5}, 2, None, (2, 5)), axles=(2.05, -1.35), track=0.79, wheel=0.38, arch=0.055, half=0.93,
        door=[(2.42, 1.42), (2.40, 1.10), (2.38, 0.90), (1.64, 0.90), (1.60, 1.10), (1.60, 2.21), (2.27, 2.19), (2.37, 1.92)], hinge=(0.91, 2.38, 0.0), helm=(0.42, 2.30, 1.50), helm_size=1.15, helm_tilt=-48,
        cabin=(1.32, 2.72), plates=(0.62, 0.74), dash=(2.52, 1.38, 1.62), seats=(1.72, 0.98), benches=(), lamps=(0.54, 0.80, 0.88, 1.04), tails=None, bumper=(0.60, 1.80), back_glass=(0.52, 1.62, 2.02), board=None, load="box", bed_end=-3.06, tall_mirror=True, visor=True),
    "truck": None,
    "bus": SimpleNamespace(
        kind="van", paint="#b81f2b", stripe="#f3efe6", stations=BUS, region=region_for({3, 4, 6, 8, 10, 12, 14}, {2, 5, 7, 9, 11, 13, 15}, 2, None, (2, 16), stripe=(5,)), axles=(2.72, -2.55), track=1.02, wheel=0.48, arch=0.07, half=1.225,
        door=[(4.08, 1.16), (4.08, 0.50), (3.44, 0.50), (3.44, 2.76), (4.08, 2.72)], hinge=(1.20, 4.06, 0.0), helm=(0.62, 4.02, 1.42), helm_size=1.28, helm_tilt=-58,
        cabin=(-4.7, 4.45), plates=(0.62, 0.66), dash=(4.30, 1.20, 2.1), seats=(3.42, 0.95), benches=(), coach=True, lamps=(0.70, 1.02, 0.60, 0.80), tails=(0.86, 1.06, 0.72, 1.30), bumper=(0.46, 2.36), back_glass=(0.86, 1.45, 2.30), board="TUNJUNGAN", emblem=(-4.35, -1.05, 0.64, 1.06), badge=(0.0, 1.20, 1.10, 0.15)),
}
SPECS["truck"] = SimpleNamespace(**{**SPECS["boxtruck"].__dict__, "paint": "#d9b11f", "load": "dump", "bed_end": -3.10})
# Punya versi detail untuk dikendarai pemain. Sisanya hanya di lalu lintas.
DRIVABLE = ("hatchback", "mpv", "citycar", "sedan", "suv", "angkot", "pickup", "boxtruck", "bus")


def cell(outline, u0, u1, v0, v1, s=1):
    """Potongan panel empat sisi menurut proporsi, untuk menyusun lampu berlapis. `s` -1 mencerminkannya."""
    a, b, c, d = (Vector((p[0] * s, p[1])) for p in outline)
    at = lambda u, v: tuple(a.lerp(b, u).lerp(d.lerp(c, u), v))  # noqa: E731
    return [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)]


def mirrored(outline, s):
    return [(x * s, z) for x, z in outline]


def head_lamp(skin, face, s):
    """Rumah lampu, bingkai krom, dua mata lampu, dan sein di sudut luar."""
    parts = [skin.patch("lampf", mirrored(face["house"], s), front, M["gloss"], 0.004, 12, 6)]
    eye = face["lamp"]
    parts.append(skin.patch("lampc", cell(eye, 0.0, 0.80, 0.0, 1.0, s), front, M["chrome"], 0.008, 12, 4))
    for u0, u1 in ((0.04, 0.38), (0.43, 0.77)):
        parts.append(skin.patch("lamp", cell(eye, u0, u1, 0.10, 0.90, s), front, M["headlight"], 0.013, 6, 4))
    parts.append(skin.patch("seinf", cell(eye, 0.85, 1.0, 0.08, 0.92, s), front, M["amber"], 0.011, 4, 4))
    if face.get("beam"):
        parts.append(skin.patch("beamf", cell(face["beam"], -0.10, 1.10, -0.12, 1.12, s), front, M["gloss"], 0.005, 6, 4))
        parts.append(skin.patch("beam", mirrored(face["beam"], s), front, M["headlight"], 0.012, 6, 4))
    return parts


def underbody(tail, full):
    """Kolong: gardan, knalpot, dan tangki; terlihat saat mobil dilihat dari rendah atau terguling."""
    z, trim, metal = S.wheel, M["trim"], M["rim"]
    seg = 10 if full else 5
    x = S.half * 0.42
    parts = [cylinder("axle", (0, S.axles[1], z), 0.045, S.track * 2, trim, "X", seg), cylinder("axlef", (0, S.axles[0], z), 0.032, S.track * 2, trim, "X", seg)]
    low = max(0.16, z - 0.10)
    parts.append(cylinder("pipe", (x, (S.axles[0] + tail) / 2, low), 0.026, S.axles[0] - tail, metal, "Y", seg))
    parts.append(box("muffler", (x, tail + 0.42, low + 0.01), (0.22, 0.46, 0.13), metal, 0.04 if full else 0, 2))
    parts.append(box("tank", (-x, S.axles[1] + 0.62, low + 0.04), (0.42, 0.62, 0.14), trim, 0.03 if full else 0, 1))
    return parts


def city_details(ob, full=True):
    """Mobil penumpang. Kembalikan (bagian bodi, bagian pintu kanan depan)."""
    skin = Skin(ob, 1.0 if full else 0.34)
    f, r, up, face = S.front_shift, S.tail, S.lift, S.face
    wide = S.half / 0.87
    parts, door = [], []
    for s in (1, -1):
        v = side(s)
        # Pintu depan dan belakang.
        parts.append(skin.ribbon("door", [*S.door[:5], (S.door[4][0], S.door2[-1][1] - 0.04)], v, M["trim"]))
        parts.append(skin.ribbon("door2", S.door2, v, M["trim"]))
        fuel = S.fuel
        if full or s < 0:
            parts.append(skin.ribbon("fuel", [(fuel, 0.80 + up), (fuel - 0.13, 0.80 + up), (fuel - 0.13, 0.92 + up), (fuel, 0.92 + up), (fuel, 0.80 + up)], v, M["trim"], 0.005))
        for y in (-0.09, -0.83):
            (door if s > 0 and y > -0.5 else parts).append(skin.patch("handle", [(y - 0.075, 0.822 + up), (y + 0.075, 0.818 + up), (y + 0.075, 0.850 + up), (y - 0.075, 0.854 + up)], v, M["paint"] if full else M["gloss"], 0.022, 6, 2))
        # Lampu depan membungkus sudut; diproyeksikan dari depan.
        parts += head_lamp(skin, face, s)
        if face["fog"]:
            parts.append(skin.patch("fog", mirrored(face["fog"], s), front, M["gloss"], 0.005, 6, 4))
        if face["drl"]:
            parts.append(skin.patch("drl", mirrored(face["drl"], s), front, M["headlight"], 0.011, 5, 2))
        # Lampu belakang: rumah gelap berisi rem, sein, dan lampu mundur.
        parts.append(skin.patch("tailf", cell(S.tail_lamp, -0.04, 1.04, -0.03, 1.03, s), rear, M["gloss"], 0.006, 6, 10))
        for mat, u0, u1, v0, v1 in S.stack:
            parts.append(skin.patch("tail", cell(S.tail_lamp, u0, u1, v0, v1, s), rear, M[mat], 0.014, 5, 8 if mat == "taillight" else 3))
        parts.append(skin.patch("reflector", [(s * 0.50 * wide, 0.41 + up), (s * 0.68 * wide, 0.42 + up), (s * 0.68 * wide, 0.445 + up), (s * 0.50 * wide, 0.435 + up)], rear, M["taillight"], 0.008, 6, 1))
        # Kap mesin.
        parts.append(skin.ribbon("hood", [(s * x, y + (f if i else 0)) for i, (x, y) in enumerate(face["hood"])], top, M["trim"]))
    x = face["hood"][-1][0]
    parts.append(skin.ribbon("hoodf", [(-x, face["hood"][-1][1] + f), (0, face["nose"] + f), (x, face["hood"][-1][1] + f)], top, M["trim"]))
    parts.append(skin.ribbon("cowl", [(-0.70, 0.865), (0, 0.90), (0.70, 0.865)], top, M["trim"], 0.03))
    parts.append(skin.patch("grille", face["grille"], front, M["gloss"], 0.005, 20, 4))
    for z in face["bars"]:
        a, b, c, d = face["grille"]
        k = (z - a[1]) / (c[1] - a[1])
        w = b[0] + (c[0] - b[0]) * k - 0.02
        parts.append(skin.patch("grilleline", [(-w, z - 0.004), (w, z - 0.004), (w, z + 0.005), (-w, z + 0.005)], front, M["chrome"], 0.010, 20, 1))
    # Lambang polos tanpa merek.
    mark = skin.hit(*front((0, (face["grille"][0][1] + face["grille"][2][1]) / 2)), 0.012)
    parts.append(cylinder("mark", mark, 0.030, 0.012, M["chrome"], "Y", 16 if full else 8))
    parts.append(skin.patch("intake", face["intake"], front, M["gloss"], 0.004, 16, 5))
    for z in face["slats"]:
        w = face["intake"][2][0] - 0.01
        parts.append(skin.patch("slat", [(-w, z), (w, z), (w, z + 0.008), (-w, z + 0.008)], front, M["trim"] if full else M["rimdark"], 0.012, 12, 1))
    a, b = face["plate"]
    parts.append(skin.patch("platef", [(-0.215, a), (0.215, a), (0.215, b), (-0.215, b)], front, M["gloss"], 0.006, 6, 3))
    parts.append(skin.patch("diffuser", [(-0.50 * wide, 0.295 + up), (0.50 * wide, 0.295 + up), (0.56 * wide, 0.40 + up), (-0.56 * wide, 0.40 + up)], rear, M["trim"], 0.005, 14, 4))
    z = S.plates[1]
    parts.append(skin.patch("plater", [(-0.24, z - 0.067), (0.24, z - 0.067), (0.24, z + 0.068), (-0.24, z + 0.068)], rear, M["gloss"], 0.005, 6, 3))
    parts.append(skin.ribbon("hatch", S.rear_door, rear, M["trim"]))
    if S.spoiler:
        # Spoiler atap menutup tepi atas kaca belakang.
        roof_z = skin.hit(*top((0, S.spoiler[0])), 0).z
        parts.append(box("spoiler", (0, S.spoiler[0] - 0.08, roof_z - 0.012), (1.02 * wide, 0.26, 0.05), M["paint"], 0.022, 3 if full else 1, (math.radians(7), 0, 0)))
        parts.append(box("brake3", (0, S.spoiler[0] - 0.212, roof_z - 0.030), (0.26, 0.012, 0.016), M["taillight"]))
        parts.append(box("wiperr", (0.05, S.spoiler[1], S.spoiler[2]), (0.36, 0.014, 0.014), M["trim"], rot=(0, math.radians(-6), 0)))
        fin = S.spoiler[0] + 0.24
    else:
        # Sedan: garis tutup bagasi, bibir bagasi, dan lampu rem ketiga di dalam kaca.
        (x0, y0), (x1, y1) = S.deck
        for s in (1, -1):
            parts.append(skin.ribbon("deck", [(s * x0, y0), (s * x1, y1)], top, M["trim"]))
        lip = skin.hit(*top((0, y1 - 0.02)), 0.0)
        parts.append(box("lip", (0, y1 + 0.02, lip.z + 0.012), (1.10, 0.09, 0.022), M["paint"], 0.009, 2 if full else 1))
        parts.append(box("brake3", (0, *S.brake3), (0.26, 0.02, 0.016), M["taillight"]))
        fin = -1.08
    for x in (-0.30, 0.22):
        at = skin.hit(*top((x, 0.70)), 0.012) if S.lift or S.half < 0.85 else Vector((x, 0.775, 1.035))
        parts.append(box("wiper", at, (0.50, 0.016, 0.014), M["trim"], rot=(0, math.radians(7), math.radians(4))))
    for s in (1, -1):
        owner = door if s > 0 else parts
        x = s * 0.955 * wide
        owner.append(box("mirror", (x, 0.565, 1.015 + up), (0.155, 0.095, 0.115), M["paint"], 0.036, 3 if full else 1))
        owner.append(box("mirrorglass", (x, 0.514, 1.015 + up), (0.125, 0.008, 0.085), M["chrome"], 0.003 if full else 0, 1))
        owner.append(box("mirrorarm", (s * 0.850 * wide, 0.580, 0.975 + up), (0.10, 0.045, 0.03), M["trim"], 0.01 if full else 0, 1))
        # Bibir lengkung roda dari plastik hitam.
        for y in S.axles:
            parts.append(arch_lip(s, y, skin, 26 if full else 10))
            parts.append(wheel_well(s, y, 20 if full else 7))
        parts.append(box("mudflap", (s * 0.74 * wide, S.axles[1] - S.wheel - 0.095, S.wheel - 0.07), (0.15, 0.012, 0.15), M["trim"]))
        if S.rails:
            roof = [skin.hit(*top((s * 0.585, y)), 0.045) for y in (0.0, -0.8, -1.60)]
            parts.append(box("rail", (s * 0.585, -0.80, roof[1].z), (0.035, 1.62, 0.028), M["chrome"], 0.010, 2 if full else 1))
            for p in roof:
                parts.append(box("post", (p.x, p.y, p.z - 0.03), (0.04, 0.09, 0.05), M["trim"]))
    parts.append(cylinder("exhaust", (0.46 * wide, S.stations[-1][0] + 0.055, 0.285 + up * 0.5), 0.032, 0.14, M["chrome"], "Y", 14 if full else 7))
    fin_z = skin.hit(*top((0, fin)), 0).z
    parts.append(box("antenna", (0, fin, fin_z + 0.022), (0.024, 0.13, 0.055), M["gloss"], 0.010 if full else 0, 2, (math.radians(-14), 0, 0)))
    if S.rails:
        parts.append(skin.patch("skid", [(-0.40, 0.355), (0.40, 0.355), (0.36, 0.415), (-0.36, 0.415)], front, M["chrome"], 0.010, 10, 2))
    parts += underbody(S.stations[-1][0], full)
    parts += number_plate(skin, full)
    if not full:
        # Bidang gambar: lambang di pintu dan stiker di pintu bagasi.
        for s in (1, -1):
            a, b, c, d = S.emblem
            outline = [a, b, c, d] if s > 0 else [b, a, d, c]
            parts.append(skin.patch("emblem", outline, side(s), M["decal"], 0.0045, 12, 3, art=0))
        parts.append(skin.patch("sticker", S.sticker, rear, M["decal"], 0.006, 5, 1, art=1))
    return parts, door


def van_details(ob, full=True):
    """Kendaraan berhidung datar: angkot, pikap, minibus, truk, dan bus."""
    skin = Skin(ob, 1.0 if full else 0.34)
    parts, door = [], []
    nose, tail = S.stations[0][0], S.stations[-1][0]
    x0, x1, z0, z1 = S.lamps
    bz, bw = S.bumper
    big = S.half > 1
    soft = 3 if full else 1
    for s in (1, -1):
        v = side(s)
        parts.append(skin.patch("lampf", [(s * (x0 - 0.03), z0 - 0.03), (s * (x1 + 0.02), z0 - 0.02), (s * (x1 + 0.02), z1 + 0.02), (s * (x0 - 0.03), z1 + 0.03)], front, M["gloss"], 0.004, 8, 5))
        eye = [(x0, z0), (x1, z0 + 0.01), (x1, z1), (x0, z1)]
        parts.append(skin.patch("lampc", mirrored(eye, s), front, M["chrome"], 0.009, 8, 4))
        for u0, u1 in ((0.06, 0.47), (0.53, 0.94)):
            parts.append(skin.patch("lamp", cell(eye, u0, u1, 0.10, 0.90, s), front, M["headlight"], 0.015, 6, 4))
        parts.append(skin.patch("sein", [(s * (x1 - 0.12), z0 - 0.09), (s * (x1 + 0.01), z0 - 0.08), (s * (x1 + 0.01), z0 - 0.045), (s * (x1 - 0.12), z0 - 0.045)], front, M["amber"], 0.012, 3, 1))
        if S.tails:
            a, b, c, d = S.tails
            stack = [(a, c), (b, c), (b, d), (a, d)]
            parts.append(skin.patch("tailf", cell(stack, -0.10, 1.10, -0.04, 1.04, s), rear, M["gloss"], 0.007, 3, 6))
            for mat, u0, u1, v0, v1 in STACK:
                parts.append(skin.patch("tail", cell(stack, u0, u1, v0, v1, s), rear, M[mat], 0.015, 3, 5 if mat == "taillight" else 2))
        for y in S.axles:
            if skin.hit(*v((y, S.wheel + S.arch + 0.08)), 0) is None:
                continue
            parts.append(arch_lip(s, y, skin, 24 if full else 10))
            parts.append(wheel_well(s, y, 20 if full else 7))
        owner = door if s > 0 and not big else parts
        hz = S.door[0][1]
        owner.append(skin.patch("handle", [(S.door[4][0] + 0.09, hz - 0.16), (S.door[4][0] + 0.23, hz - 0.16), (S.door[4][0] + 0.23, hz - 0.125), (S.door[4][0] + 0.09, hz - 0.125)], v, M["trim"], 0.02, 4, 1))
        edge = S.door if big else S.door[:5]
        parts.append(skin.ribbon("door", edge + (edge[:1] if big else []), v, M["trim"], 0.008))
        # Spion bertangkai.
        tall = 0.34 if hasattr(S, "tall_mirror") else 0.17
        my, mz = S.hinge[1] + (0.42 if big else 0.10), S.helm[2] + (0.62 if big else 0.13 + tall * 0.4)
        parts.append(box("mirror", (s * (S.half + 0.13), my, mz), (0.20 if big else 0.13, 0.06, 0.40 if big else tall), M["trim"], 0.025 if full else 0.018, 2 if full else 1))
        parts.append(box("mirrorglass", (s * (S.half + 0.13), my - 0.033, mz), (0.16 if big else 0.10, 0.006, 0.34 if big else tall * 0.8), M["chrome"]))
        parts.append(box("mirrorarm", (s * (S.half + 0.03), my, mz - 0.03), (0.16, 0.025, 0.025), M["trim"]))
    # Muka: gril, bumper, dan pelat.
    parts.append(skin.patch("grille", [(-x0 + 0.05, z0 + 0.01), (x0 - 0.05, z0 + 0.01), (x0 - 0.05, z1 - 0.02), (-x0 + 0.05, z1 - 0.02)], front, M["gloss"], 0.006, 12, 3))
    for i in range(3):
        z = z0 + 0.03 + i * (z1 - z0) * 0.3
        parts.append(skin.patch("slat", [(-x0 + 0.07, z), (x0 - 0.07, z), (x0 - 0.07, z + 0.014), (-x0 + 0.07, z + 0.014)], front, M["chrome"], 0.012, 10, 1))
    parts.append(box("bumperf", (0, nose - 0.005, bz), (bw, 0.13, 0.17), M["trim"], 0.04, soft))
    if S.tails:
        parts.append(box("bumperr", (0, tail + 0.01, bz), (bw, 0.12, 0.15), M["trim"], 0.04, soft))
    w, a, b = S.back_glass
    parts.append(skin.patch("backglass", [(-w, a), (w, a), (w * 0.93, b), (-w * 0.93, b)], rear, M["gloss"], 0.006 if full else 0.03, 10, 6))
    if S.tails and not big:
        # Garis pintu belakang dan wiper kacanya.
        parts.append(skin.ribbon("gate", [(-w - 0.05, b + 0.05), (-w - 0.05, bz + 0.13), (w + 0.05, bz + 0.13), (w + 0.05, b + 0.05), (-w - 0.05, b + 0.05)], rear, M["trim"], 0.008))
        p = skin.hit(*rear((0.08, a + 0.05)), 0.035)
        parts.append(box("wiperr", p, (w * 0.8, 0.014, 0.014), M["trim"], rot=(0, math.radians(-8), 0)))
    for x in (-S.half * 0.4, S.half * 0.25):
        p = skin.hit(*front((x, S.helm[2] + 0.18)), 0.014)
        if p:
            parts.append(box("wiper", p, (S.half * 0.62, 0.014, 0.014), M["trim"], rot=(0, math.radians(9), 0)))
    if S.board:
        top_z = S.stations[3][1][9][1]
        if big:
            parts.append(skin.patch("led", [(-0.86, top_z - 0.36), (0.86, top_z - 0.36), (0.84, top_z - 0.10), (-0.84, top_z - 0.10)], front, M["gloss"], 0.02, 12, 2))
            if full:
                lettering(parts, skin, S.board, 0.20, top_z - 0.23, 0.075)
            else:
                parts.append(skin.patch("board", [(0.84, top_z - 0.345), (-0.84, top_z - 0.345), (-0.82, top_z - 0.115), (0.82, top_z - 0.115)], front, M["led"], 0.05, 10, 2, art=2))
        else:
            y = S.stations[3][0] - 0.05
            parts.append(box("board", (0, y, top_z + 0.10), (0.80, 0.05, 0.17), M["stripe"], 0.012 if full else 0, 1))
            if full:
                text(parts, S.board, 0.085, (0, y + 0.028, top_z + 0.10), M["trim"])
            else:
                parts.append(picture("board", (0, y + 0.028, top_z + 0.10), (-0.39, 0, 0), (0, 0, 0.08), M["sticker"], 2))
    if hasattr(S, "opening"):
        # Pintu penumpang di kiri dibiarkan terbuka, kebiasaan angkot.
        parts.append(box("step", (-0.80, -0.31, 0.27), (0.16, 0.66, 0.035), M["trim"]))
        parts.append(cylinder("pole", (-0.72, 0.0, 1.05), 0.014, 1.30, M["chrome"], "Z", 8 if full else 5))
        parts.append(skin.patch("line", [(0.86, 0.62), (0.10, 0.62), (0.10, 0.74), (0.96, 0.74)], side(-1), M["stripe"], 0.004, 8, 1))
        parts.append(skin.patch("line", [(0.0, 0.62), (-1.60, 0.62), (-1.60, 0.74), (0.0, 0.74)], side(1), M["stripe"], 0.004, 12, 1))
        parts.append(skin.patch("line2", [(-0.72, 0.62), (-1.60, 0.62), (-1.60, 0.74), (-0.72, 0.74)], side(-1), M["stripe"], 0.004, 8, 1))
    if hasattr(S, "slide"):
        # Pintu geser di kiri beserta relnya, dan panel yang sama di kanan.
        for s in (1, -1):
            parts.append(skin.ribbon("slide", S.slide, side(s), M["trim"], 0.008))
        parts.append(skin.ribbon("track", [(-0.98, 0.98), (-2.10, 0.98)], side(-1), M["trim"], 0.022))
        parts.append(skin.patch("handle", [(0.02, 0.90), (0.15, 0.90), (0.15, 0.935), (0.02, 0.935)], side(-1), M["trim"], 0.02, 4, 1))
        parts.append(skin.ribbon("cowl", [(-0.76, 1.86), (0, 1.93), (0.76, 1.86)], top, M["trim"], 0.03))
        parts.append(skin.ribbon("bonnet", [(-0.70, 1.88), (-0.66, 2.24), (0, 2.31), (0.66, 2.24), (0.70, 1.88)], top, M["trim"]))
    if big:
        v = side(-1)
        for y0, y1 in ((4.08, 3.44), (0.55, -0.62)):
            parts.append(skin.patch("pdoor", [(y0, 0.42), (y1, 0.42), (y1, 2.66), (y0, 2.66)], v, M["trim"], 0.010, 6, 12))
            m = (y0 + y1) / 2
            for a, b in ((y0 - 0.05, m + 0.025), (m - 0.025, y1 + 0.05)):
                parts.append(skin.patch("pglass", [(a, 0.60), (b, 0.60), (b, 2.58), (a, 2.58)], v, M["gloss"], 0.018, 3, 10))
        for s in (1, -1):
            for y in (2.0, -1.2, -3.8):
                parts.append(skin.patch("marker", [(y, 0.50), (y - 0.14, 0.50), (y - 0.14, 0.54), (y, 0.54)], side(s), M["amber"], 0.01, 1, 1))
            for y0, y1 in ((-3.3, -4.4), (1.9, 0.9)):
                if s > 0 or y0 < 0:
                    parts.append(skin.ribbon("hatch", [(y0, 0.46), (y1, 0.46), (y1, 0.60), (y0, 0.60), (y0, 0.46)], side(s), M["trim"], 0.008))
        parts.append(box("ac", (0, -0.6, 3.05), (1.7, 2.6, 0.20), M["stripe"], 0.07, soft))
        parts.append(box("tailbar", (0, tail + 0.02, 2.52), (0.6, 0.02, 0.04), M["taillight"]))
        parts.append(skin.patch("engine", [(-0.62, 0.62), (0.62, 0.62), (0.62, 1.06), (-0.62, 1.06)], rear, M["trim"], 0.012, 8, 4))
    if S.tails is None:
        parts += flatbed(full) if S.load == "flatbed" else truck_body(full)
    if getattr(S, "visor", False):
        parts.append(box("visor", (0, 2.66, 2.27), (1.52, 0.30, 0.035), M["trim"], 0.012 if full else 0, 1, (math.radians(-18), 0, 0)))
        for s in (1, -1):
            parts.append(box("clear", (s * 0.62, 2.20, 2.345), (0.10, 0.05, 0.04), M["amber"]))
    parts += underbody(tail if S.tails else S.bed_end + 0.2, full)
    parts += number_plate(skin if S.tails else Rear(skin, S.bed_end), full)
    if not full:
        parts += van_art(skin)
    return parts, door


def van_art(skin):
    """Bidang gambar: 0 di kedua sisi dan 1 di belakang."""
    parts = []
    if hasattr(S, "emblem"):
        y0, y1, z0, z1 = S.emblem
        for s in (1, -1):
            a, b = (y0, y1) if s > 0 else (y1, y0)
            if hasattr(S, "opening"):
                # Kode trayek angkot di pintu depan.
                a, b = (y1, y0) if s > 0 else (y0, y1)
            parts.append(skin.patch("emblem", [(a, z0), (b, z0), (b, z1), (a, z1)], side(s), M["decal"], 0.0045 if S.half < 1 else 0.03, 12, 3, art=0))
    if hasattr(S, "badge"):
        x, z, w, h = S.badge
        parts.append(skin.patch("badge", [(x - w, z - h), (x + w, z - h), (x + w, z + h), (x - w, z + h)], rear, M["decal"], 0.02, 8, 2, art=1))
    return parts


class Rear:
    """Pelat belakang pikap menempel di ujung bak, bukan di kabin."""

    def __init__(self, skin, y):
        self.skin, self.y = skin, y

    def hit(self, origin, direction, lift):
        return self.skin.hit(origin, direction, lift) if direction[1] < 0 else Vector((origin[0], self.y, origin[2]))


def flatbed(full=True):
    paint, trim = M["paint"], M["trim"]
    y0, y1, w = 0.26, S.bed_end + 0.02, 0.83
    mid, length = (y0 + y1) / 2, y0 - y1
    bevel = 0.012 if full else 0
    parts = [box("bed", (0, mid, 0.76), (w * 2, length, 0.07), trim), box("frame", (0, mid + 0.1, 0.52), (0.78, length + 0.4, 0.14), trim), box("head", (0, y0 - 0.02, 1.02), (w * 2, 0.05, 0.50), paint, bevel, 1), box("gate", (0, y1 + 0.02, 0.98), (w * 2, 0.05, 0.40), paint, bevel, 1)]
    for s in (1, -1):
        parts.append(box("panel", (s * w, mid, 0.98), (0.05, length, 0.40), paint, bevel, 1))
        parts += truck_lamp(s, full)
        parts.append(box("guard", (s * 0.72, S.axles[1], 0.70), (0.24, 0.80, 0.03), trim))
        parts.append(box("mudflap", (s * 0.70, S.axles[1] - 0.44, 0.36), (0.22, 0.014, 0.30), trim))
        for i in range(4):
            parts.append(box("rib", (s * (w + 0.03), y0 - 0.25 - i * (length - 0.5) / 3, 0.98), (0.02, 0.05, 0.38), paint))
        # Rangka penahan muatan di belakang kabin.
        parts.append(box("post", (s * (w - 0.05), y0 - 0.02, 1.52), (0.04, 0.04, 0.62), trim))
        parts.append(box("latch", (s * (w + 0.005), y1 + 0.03, 1.10), (0.06, 0.07, 0.05), M["chrome"]))
    parts.append(box("bar", (0, y0 - 0.02, 1.81), (w * 2 - 0.06, 0.04, 0.04), trim))
    if not full:
        parts.append(picture("art", (0, y1 - 0.007, 0.985), (0.62, 0, 0), (0, 0, 0.15), M["decal"], 1))
    return parts


def lamp_block(x, y, z, w, h, full):
    """Lampu belakang truk: kotak gelap berisi rem, sein, dan lampu mundur."""
    s = 1 if x > 0 else -1
    parts = [box("tailf", (x, y, z), (w, 0.03, h), M["trim"], 0.01 if full else 0, 1)]
    for mat, a, b in (("taillight", 0.42, 0.96), ("amber", 0.18, 0.38), ("chrome", 0.04, 0.14)):
        mid = s * w * ((a + b) / 2 - 0.5)
        parts.append(box("cell", (x + mid, y - 0.017, z), (w * (b - a), 0.012, h * 0.78), M[mat], 0.004 if full else 0, 1))
    return parts


def truck_lamp(s, full):
    if S.load == "flatbed":
        return lamp_block(s * 0.62, S.bed_end + 0.008, 0.66, 0.36, 0.10, full)
    return lamp_block(s * 0.74, S.bed_end + 0.01, 0.74, 0.40, 0.11, full)


def truck_body(full=True):
    """Rangka, tangki, dan bak atau boks truk ringan."""
    paint, trim, metal = M["paint"], M["trim"], M["rim"]
    y0, y1, w = 1.12, S.bed_end + 0.02, 0.97
    mid, length = (y0 + y1) / 2, y0 - y1
    bevel = 0.014 if full else 0
    parts = [box("frame", (s * 0.36, mid + 0.3, 0.72), (0.09, length + 0.9, 0.20), trim) for s in (1, -1)]
    parts += [box("cross", (0, y, 0.72), (0.70, 0.08, 0.14), trim) for y in (0.6, -0.5, -2.2)]
    parts.append(box("tank", (-0.66, 0.42, 0.62), (0.36, 0.72, 0.36), metal, 0.05 if full else 0, 2))
    parts.append(box("battery", (0.66, 0.55, 0.64), (0.32, 0.42, 0.30), trim, bevel, 1))
    parts.append(cylinder("shaft", (0, 0.35, 0.50), 0.045, 3.1, trim, "Y", 8 if full else 5))
    parts.append(cylinder("diff", (0, S.axles[1], S.wheel), 0.17, 0.30, trim, "X", 12 if full else 7))
    for s in (1, -1):
        parts.append(box("guard", (s * 0.76, S.axles[1], 0.86), (0.42, 0.98, 0.035), trim))
        parts.append(box("mudflap", (s * 0.76, S.axles[1] - 0.56, 0.52), (0.44, 0.016, 0.44), trim))
        parts.append(box("rail", (s * 0.93, 0.05, 0.62), (0.03, 1.30, 0.07), metal))
        parts.append(box("rail2", (s * 0.93, 0.05, 0.80), (0.03, 1.30, 0.07), metal))
        parts += truck_lamp(s, full)
        for y in (0.7, -1.0, -2.7):
            parts.append(box("marker", (s * (w + 0.008), y, 0.97), (0.012, 0.09, 0.035), M["amber"]))
    parts.append(box("under", (0, y1 + 0.02, 0.50), (1.70, 0.06, 0.09), metal))
    if S.load == "box":
        z0, z1 = 0.92, 2.93
        h, zm = z1 - z0, (z0 + z1) / 2
        parts.append(box("boks", (0, mid, zm), (w * 2, length, h), paint, 0.012 if full else 0, 1))
        for s in (1, -1):
            for y in (y0, y1):
                parts.append(box("corner", (s * (w - 0.015), y, zm), (0.055, 0.05, h + 0.02), metal))
            for z in (z0 + 0.02, z1 - 0.01):
                parts.append(box("edge", (s * (w - 0.01), mid, z), (0.045, length + 0.02, 0.06), metal))
            parts.append(box("top", (s * 0.80, y0 + 0.01, z1 - 0.06), (0.10, 0.04, 0.04), M["amber"]))
            parts.append(box("topr", (s * 0.80, y1 - 0.01, z1 - 0.06), (0.10, 0.04, 0.04), M["taillight"]))
            # Pintu ganda belakang: batang kunci, gagang, dan engsel.
            for x in (0.16, 0.62):
                parts.append(cylinder("rod", (s * x, y1 - 0.030, zm), 0.014, h - 0.10, metal, "Z", 8 if full else 4))
            parts.append(box("grip", (s * 0.16, y1 - 0.045, 1.42), (0.05, 0.03, 0.22), trim))
            for z in (1.2, 1.9, 2.6):
                parts.append(box("hinge", (s * 0.92, y1 - 0.018, z), (0.12, 0.03, 0.05), metal))
        parts.append(box("seam", (0, y1 - 0.004, zm), (0.014, 0.012, h - 0.06), trim))
        for x0, x1, z in ((-w, w, z0 + 0.02), (-w, w, z1 - 0.01)):
            parts.append(box("edger", (0, y1, z), (x1 - x0, 0.05, 0.07), metal))
            parts.append(box("edgef", (0, y0, z), (x1 - x0, 0.05, 0.07), metal))
        if full:
            livery(parts, "KERUPUK CAP REK", 0.36, w + 0.004, mid, 2.02)
        else:
            for s in (1, -1):
                parts.append(picture("side", (s * (w + 0.006), mid, 1.98), (0, s * 1.86, 0), (0, 0, 0.62), M["decal"], 0))
            parts.append(picture("back", (0, y1 - 0.022, 2.20), (0.56, 0, 0), (0, 0, 0.22), M["decal"], 1))
    else:
        # Bak kayu dan baja bersisi tinggi, terbuka di atas.
        z0, z1 = 0.92, 1.98
        h, zm = z1 - z0, (z0 + z1) / 2
        parts.append(box("floor", (0, mid, z0 + 0.03), (w * 2, length, 0.07), trim))
        parts.append(box("head", (0, y0 - 0.03, zm + 0.12), (w * 2, 0.06, h + 0.24), paint, bevel, 1))
        parts.append(box("gate", (0, y1 + 0.03, zm), (w * 2, 0.06, h), paint, bevel, 1))
        for s in (1, -1):
            parts.append(box("panel", (s * (w - 0.03), mid, zm), (0.06, length, h), paint, bevel, 1))
            for i in range(7):
                parts.append(box("rib", (s * (w + 0.018), y0 - 0.12 - i * (length - 0.24) / 6, zm), (0.04, 0.07, h), M["stripe"]))
            for z in (z0 + 0.36, z0 + 0.72):
                parts.append(box("plank", (s * (w + 0.003), mid, z), (0.012, length, 0.018), trim))
            parts.append(box("cap", (s * (w - 0.01), mid, z1 + 0.02), (0.09, length + 0.04, 0.05), M["stripe"]))
        parts.append(box("capr", (0, y1 + 0.03, z1 + 0.02), (w * 2, 0.09, 0.05), M["stripe"]))
        if not full:
            parts.append(picture("back", (0, y1 - 0.004, zm + 0.06), (0.86, 0, 0), (0, 0, 0.34), M["decal"], 1))
    return parts


def livery(parts, content, size, x, y, z):
    """Tulisan besar di kedua sisi boks untuk versi detail."""
    for s in (1, -1):
        text(parts, content, size, (s * x, y, z), M["stripe"], math.pi / 2 * s)
        parts.append(box("band", (s * (x - 0.002), y, z - 0.34), (0.006, 3.6, 0.07), M["stripe"]))


def text(parts, content, size, at, mat, turn=math.pi):
    curve = bpy.data.curves.new("t", "FONT")
    curve.body, curve.size, curve.resolution_u = content, size, 3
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


def lettering(parts, skin, content, size, z, lift):
    p = skin.hit(*front((0, z)), lift)
    if p is not None:
        text(parts, content, size, p, M["sign"])


def cabin(full=True):
    """Jok, dasbor, dan bangku. Versi ringan memakai kotak tanpa lengkungan karena hanya terlihat lewat kaca."""
    dark, soft = M["trim"], M["interior"]
    dy, dz, width = S.dash
    sy, sz = S.seats
    hx, hy, hzz = S.helm

    def block(name, center, size, mat, bevel, segments, rot=(0, 0, 0)):
        return box(name, center, size, mat, bevel if full else 0, segments, rot)

    parts = [block("dash", (0, dy, dz), (width, 0.34, 0.26), dark, 0.07, 3), block("cluster", (hx, dy - 0.14, dz + 0.155), (0.34, 0.14, 0.08), dark, 0.03, 2), cylinder("column", (hx, hy + 0.13, hzz - 0.04), 0.028, 0.26, dark, "Y", 10 if full else 5)]
    if S.kind == "city":
        parts.append(block("console", (0, 0.20, sz + 0.07), (0.20, 0.80, 0.24), dark, 0.05, 2))
    for s in (1, -1) if S.half < 1 else (1,):
        x = s * abs(hx)
        parts.append(block("cushion", (x, sy, sz), (0.49, 0.52, 0.17), soft, 0.06, 3))
        parts.append(block("back", (x, sy - 0.31, sz + 0.35), (0.47, 0.13, 0.62), soft, 0.055, 3, (math.radians(-11), 0, 0)))
        parts.append(block("rest", (x, sy - 0.405, sz + 0.74), (0.26, 0.09, 0.17), soft, 0.04, 3, (math.radians(-8), 0, 0)))
    for by, bz in S.benches:
        parts.append(block("bench", (0, by, bz), (1.22, 0.48, 0.18), soft, 0.06, 3))
        parts.append(block("benchback", (0, by - 0.29, bz + 0.33), (1.22, 0.14, 0.56), soft, 0.06, 3, (math.radians(-14), 0, 0)))
    if hasattr(S, "side_benches"):
        mid, length = S.side_benches
        for s in (1, -1):
            # Bangku kiri berhenti sebelum pintu.
            cut_in = 0.55 if s < 0 else 0
            parts.append(block("bench", (s * 0.50, mid - cut_in / 2, 0.55), (0.36, length - cut_in, 0.12), soft, 0.04, 2))
        parts.append(block("floor", (0, -0.5, 0.33), (1.40, 2.5, 0.03), dark, 0, 1))
    if hasattr(S, "coach"):
        parts.append(box("floor", (0, -0.1, 0.72), (2.2, 8.6, 0.04), dark))
        for i in range(9):
            y = 2.3 - i * 0.78
            for x in (-0.72, 0.72):
                if x < 0 and -0.7 < y < 0.7:
                    continue
                parts.append(block("seat", (x, y, 1.12), (0.86, 0.42, 0.10), soft, 0.03, 1))
                parts.append(block("seatb", (x, y - 0.22, 1.45), (0.86, 0.08, 0.66), M["paint"], 0.03, 1))
        for x in (-0.42, 0.42):
            parts.append(cylinder("rail", (x, -0.4, 2.55), 0.018, 6.4, M["chrome"], "Y", 6 if full else 3))
    return parts


def rim():
    if S.kind == "city":
        out = wheel(*S.rims)
        out.scale = (S.wheel / 0.305,) * 3
        apply_scale(out)
        return out
    return steel_wheel(S.wheel, 0.30 if S.half > 1 else 0.20 if S.half > 0.9 else 0.17, 32)


def build(name):
    """Versi detail: bodi, pintu, setir, dan roda sebagai objek terpisah."""
    reset()
    use(SPECS[name])
    shell = step("bodi", body)
    step("lengkung roda", cut_arches, shell)
    extra, fittings = step("detail", city_details if S.kind == "city" else van_details, shell)
    panel = step("pintu", split_door, shell)
    if hasattr(S, "opening"):
        bpy.data.objects.remove(split_door(shell, S.opening, -1))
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
        door.rotation_euler = (0, 0, math.radians(62) if "--open" in sys.argv else 0)
        place_wheels(round_wheel)
        ground()
        size = S.stations[0][0] - (S.stations[-1][0] if S.kind == "city" or S.tails else S.bed_end)
        h = 1.5 if S.kind == "city" else 2.0 if S.half < 0.9 else 2.9
        centre = S.stations[0][0] - size / 2
        render_views(folder, name, (0.1, centre, h * 0.45), {"front": (size * 0.62, centre + size * 0.98, h * 1.05), "back": (-size * 0.62, centre - size * 0.98, h * 1.05), "side": (size * 1.45, centre + 0.2, h * 0.7)}, size=(820, 480), lens=50, samples=10)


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
    """Versi ringan tanpa roda. Kembalikan (dekat, jauh); yang jauh tidak punya kabin maupun gambar."""
    use(SPECS[name])
    shell = body(1)
    cut_arches(shell, 12)
    extra, fittings = (city_details if S.kind == "city" else van_details)(shell, False)
    if hasattr(S, "opening"):
        bpy.data.objects.remove(split_door(shell, S.opening, -1))
    car = join([shell, *extra, *fittings], name)
    apply_transform(car)
    smooth_by_angle(car, 42)
    car.data.validate()
    encode(car, name)
    # Kotak lampu belakang truk terlalu kecil untuk diringankan; dipasang lagi utuh sesudahnya.
    truck = S.kind != "city" and S.tails is None
    far = far_copy(car, 1000 if S.half > 0.9 else 750, (4,) if truck else ())
    if truck:
        lamps = join([truck_lamp(s, False)[1] for s in (1, -1)], "lamps")
        apply_transform(lamps)
        far = join([far, encode(lamps, "lamps")], f"{name}_far")
        far.data.name = far.name
    turner = helm(12, 4)
    inner = join([*cabin(False), turner], "inner")
    apply_transform(inner)
    near = join([car, encode(inner, "inner")], name)
    near.data.name = name
    return near, far


# ------------------------------------------------------------------ benda tambahan
def sack(at, size, turn, mat):
    return box("sack", at, size, mat, min(size) * 0.42, 1, (0, 0, turn))


def cargo():
    """Muatan dan perlengkapan. Titik asal di tengah bawah; ukurannya cocok untuk bak pikap 1,6 x 2,3 m."""
    use(SPECS["pickup"])
    M["jute"] = material("jute", "#b79f74", 0.95)
    M["white"] = material("white", "#d9d6cc", 0.85)
    M["wood"] = material("wood", "#8a6239", 0.9)
    M["blue"] = material("blue", "#2b5f9e", 0.6)
    M["green"] = material("green", "#3f7a3a", 0.8)
    M["sand"] = material("sand", "#a58a60", 1.0)
    out = {}
    # Karung beras bertumpuk tiga lapis.
    parts = []
    for layer in range(3):
        for i in range(4 - (layer == 2)):
            for x in (-0.38, 0.38):
                parts.append(sack((x + 0.03 * math.sin(i * 3 + layer), 0.80 - i * 0.53 - layer * 0.05, 0.12 + layer * 0.21), (0.70, 0.48, 0.24), 0.05 * math.sin(i * 5 + layer * 2 + x), M["jute"] if (i + layer) % 3 else M["white"]))
    out["load_sacks"] = parts
    # Keranjang sayur dan peti kayu.
    parts = []
    for i in range(4):
        for k, x in enumerate((-0.50, 0.0, 0.50)):
            high = 2 if (i + k) % 3 else 1
            for n in range(high):
                parts.append(box("crate", (x, 0.82 - i * 0.55, 0.17 + n * 0.33), (0.46, 0.50, 0.31), M["wood"] if (i * k + n) % 2 else M["blue"]))
            parts.append(box("veg", (x, 0.82 - i * 0.55, 0.32 + (high - 1) * 0.33), (0.40, 0.44, 0.10), M["green"], 0.04, 1))
    out["load_crates"] = parts
    # Terpal menutup muatan tinggi.
    verts, faces = [], []
    n = 9
    for i in range(n):
        t = i / (n - 1)
        y = 1.12 - t * 2.24
        lift = 0.66 + 0.10 * math.sin(t * 9) + (0 if 0 < i < n - 1 else -0.45)
        for x, z in ((-0.80, 0.0), (-0.78, lift * 0.72), (-0.44, lift), (0.0, lift * 1.06), (0.44, lift * 0.98), (0.78, lift * 0.70), (0.80, 0.0)):
            verts.append((x, y, z))
    for i in range(n - 1):
        for k in range(6):
            faces.append((i * 7 + k, i * 7 + k + 1, i * 7 + k + 8, i * 7 + k + 7))
    tarp = [mesh_object("tarp", verts, faces, [M["blue"]], smooth=True)]
    for y in (0.7, 0.0, -0.7):
        tarp.append(box("rope", (0, y, 0.80), (0.9, 0.025, 0.02), M["white"]))
    out["load_tarp"] = tarp
    # Gundukan pasir untuk truk bak.
    verts, faces = [], []
    for i in range(9):
        for k in range(7):
            u, v = i / 8 * 2 - 1, k / 6 * 2 - 1
            verts.append((v * 0.80, u * 1.12, 0.08 + 0.52 * max(0, (1 - u ** 4) * (1 - v * v)) + 0.05 * math.sin(i * 2.1 + k * 1.7)))
    for i in range(8):
        for k in range(6):
            faces.append((i * 7 + k, i * 7 + k + 1, i * 7 + k + 8, i * 7 + k + 7))
    out["load_sand"] = [mesh_object("sand", verts, faces, [M["sand"]], smooth=True)]
    # Papan atap taksi; tulisannya menyala.
    out["roof_taxi"] = [box("base", (0, 0, 0.02), (0.44, 0.20, 0.04), M["trim"]), box("sign", (0, 0, 0.11), (0.40, 0.15, 0.15), M["white"], 0.02, 1), picture("f", (0, 0.077, 0.11), (-0.19, 0, 0), (0, 0, 0.065), M["led"], 2), picture("b", (0, -0.077, 0.11), (0.19, 0, 0), (0, 0, 0.065), M["led"], 2)]
    # Lampu rotator ambulans, padam karena tidak sedang bertugas.
    M["beacon"] = material("beacon", "#16418f", 0.15)
    M["beacon2"] = material("beacon2", "#8f1218", 0.15)
    out["roof_beacon"] = [box("base", (0, 0, 0.03), (1.15, 0.24, 0.06), M["trim"]), box("l", (-0.36, 0, 0.11), (0.42, 0.22, 0.12), M["beacon"], 0.03, 1), box("r", (0.36, 0, 0.11), (0.42, 0.22, 0.12), M["beacon2"], 0.03, 1), box("m", (0, 0, 0.10), (0.24, 0.18, 0.09), M["white"], 0.02, 1)]
    # Rak atap berisi koper dan kardus.
    rack = [box("bag", (-0.28, 0.25, 0.20), (0.50, 0.62, 0.24), M["blue"], 0.05, 1), box("card", (0.28, 0.18, 0.21), (0.46, 0.50, 0.28), M["wood"]), box("bag2", (0.05, -0.42, 0.19), (0.84, 0.46, 0.22), M["jute"], 0.05, 1)]
    for x in (-0.55, 0.55):
        rack.append(box("rail", (x, 0, 0.05), (0.03, 1.5, 0.03), M["trim"]))
    for y in (-0.6, 0.0, 0.6):
        rack.append(box("cross", (0, y, 0.05), (1.10, 0.03, 0.025), M["trim"]))
    out["roof_rack"] = rack
    done = []
    for name, parts in out.items():
        ob = join(parts, name)
        apply_transform(ob)
        done.append(encode(ob, name))
    return done


def wheels():
    """Enam gaya roda berjari-jari satu."""
    use(SPECS["angkot"])
    made = [("wheel", steel_wheel(1.0, 0.62, 16)), ("wheel_cap", capped_wheel()), ("wheel_five", plain_alloy(5, 0.20, 0.13)), ("wheel_ten", plain_alloy(10, 0.0, 0.13)), ("wheel_six", plain_alloy(6, 0.0, 0.26, dark=True))]
    return [encode(ob, name) for name, ob in made]


RARE = ("sedan", "suv", "minibus", "boxtruck", "truck", "load_sand", "load_tarp", "roof_taxi", "roof_beacon", "roof_rack", "wheel_ten", "wheel_six")


def traffic():
    reset()
    made = []
    for name in SPECS:
        near, far = step(name, lite, name)
        made += [near, far]
    made += wheels() + cargo()
    # Jenis yang jarang lewat menyusul setelah permainan mulai supaya unduhan awal tetap kecil.
    rare = [o for o in made if o.name.removesuffix("_far") in RARE]
    export_glb(MODELS / "vehicles" / "traffic.glb", [o for o in made if o not in rare])
    export_glb(MODELS / "vehicles" / "traffic-rare.glb", rare)
    for o in made:
        print(f"  {o.name}: {sum(len(p.vertices) - 2 for p in o.data.polygons)} segitiga, ukuran {[round(v, 2) for v in o.dimensions]}")
    folder = preview_dir()
    if folder:
        for i, o in enumerate(made):
            k = i // 2 if i < len(SPECS) * 2 else i - len(SPECS)
            o.location.x = (k - 8) * 2.9
            o.location.y = 0 if i % 2 or i >= len(SPECS) * 2 else 11
        ground()
        render_views(folder, "traffic", (0, 0, 1.0), {"front": (14, 46, 12), "back": (-14, -36, 12)}, size=(1500, 520), lens=42, samples=10)


args = sys.argv[sys.argv.index("--") + 1 :]
traffic() if args[0] == "traffic" else build(args[0])
