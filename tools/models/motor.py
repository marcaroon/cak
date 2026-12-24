"""Skuter matik orisinal, dan alat pembuat roda dua lain di bikes.py. Tidak meniru merek yang ada.

    node tools/models/run-blender.mjs motor detail [--preview folder]

Menulis motor.glb (Body, Helm, Wheel, Helmet) untuk dikendarai pemain. Versi
lalu lintas semua roda dua berikut orang-orangnya dibuat oleh bikes.py.
"""
import math
import os
import sys
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bmesh
import bpy
import numpy as np
from carkit import M, lathe, picture, use
from common import MODELS, ROOT, activate, apply_modifiers, apply_transform, box, cylinder, export_glb, join, material, mesh_object, preview_dir, render_views, reset, smooth_by_angle
from mathutils import Matrix, Vector

AXLE_F, AXLE_R, WHEEL = 0.64, -0.62, 0.285
# Titik putar stang (y, z) dan kemiringan garpu.
HEAD = Vector((0, 0.40, 0.86))
RAKE = math.radians(24)
# Titik pegang di koordinat kendaraan; sama dengan MOTOR di src/game/vehicle/config.ts.
GRIP = Vector((0.31, 0.27, 1.02))
FOOT = Vector((0.125, 0.16, 0.335))
SEAT = Vector((0, -0.26, 0.80))
# Avatar Rocketbox tidak ikut di repositori; MODEL_SOURCE menunjuk ke salinannya di tempat lain.
SOURCE = Path(os.environ.get("MODEL_SOURCE") or ROOT / "tools" / "models" / "source") / "rocketbox"


def paint_set():
    use(SimpleNamespace(paint="#1f5fa8", stripe="#e8e4da"))


def ring(center, half_w, half_h, power, n, tilt=0.0):
    """Superelips tegak lurus sumbu Y, dimiringkan `tilt` pada sumbu X."""
    out = []
    for i in range(n):
        a = i * math.tau / n
        c, s = math.cos(a), math.sin(a)
        x = math.copysign(abs(c) ** (2 / power), c) * half_w
        z = math.copysign(abs(s) ** (2 / power), s) * half_h
        out.append(Vector((center[0] + x, center[1] - z * math.sin(tilt), center[2] + z * math.cos(tilt))))
    return out


def tube(name, sections, mat, n, levels):
    """Kulit di antara cincin; tiap bagian (y, z, setengah lebar, setengah tinggi, pangkat, miring)."""
    verts, faces = [], []
    for y, z, w, h, p, t in sections:
        verts += ring((0, y, z), w, h, p, n, t)
    for i in range(len(sections) - 1):
        for k in range(n):
            j = (k + 1) % n
            faces.append((i * n + k, i * n + j, (i + 1) * n + j, (i + 1) * n + k))
    faces.append(tuple(range(n)))
    faces.append(tuple(range((len(sections) - 1) * n, len(sections) * n))[::-1])
    ob = mesh_object(name, verts, faces, [mat], smooth=True)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()
    if levels:
        mod = ob.modifiers.new("s", "SUBSURF")
        mod.levels = mod.render_levels = levels
        apply_modifiers(ob)
    return ob


def shield(name, rows, mat, thick, levels):
    """Tameng kaki melengkung; tiap baris (z, y tengah, setengah lebar, lekuk ke belakang)."""
    verts, faces = [], []
    cols = 7
    for z, y, w, bend in rows:
        for k in range(cols):
            t = k / (cols - 1) * 2 - 1
            verts.append((t * w, y - bend * t * t, z))
    for i in range(len(rows) - 1):
        for k in range(cols - 1):
            a = i * cols + k
            faces.append((a, a + 1, a + cols + 1, a + cols))
    ob = mesh_object(name, verts, faces, [mat], smooth=True)
    sol = ob.modifiers.new("t", "SOLIDIFY")
    sol.thickness = thick
    sol.offset = 0
    if levels:
        mod = ob.modifiers.new("s", "SUBSURF")
        mod.levels = mod.render_levels = levels
    apply_modifiers(ob)
    return ob


def fender(name, axle, a0, a1, radius, half, mat, n, hub=WHEEL):
    verts, faces = [], []
    for i in range(n + 1):
        a = math.radians(a0 + (a1 - a0) * i / n)
        for x, r in ((-half, radius - 0.03), (-half * 0.8, radius), (half * 0.8, radius), (half, radius - 0.03)):
            verts.append((x, axle + math.cos(a) * r, hub + math.sin(a) * r))
    for i in range(n):
        for k in range(3):
            q = i * 4 + k
            faces.append((q, q + 1, q + 5, q + 4))
    ob = mesh_object(name, verts, faces, [mat], smooth=True)
    sol = ob.modifiers.new("t", "SOLIDIFY")
    sol.thickness = 0.008
    apply_modifiers(ob)
    return ob


def rod(name, a, b, r, mat, seg=10):
    a, b = Vector(a), Vector(b)
    ob = cylinder(name, (a + b) / 2, r, (b - a).length, mat, "Z", seg)
    ob.rotation_euler = (b - a).to_track_quat("Z", "Y").to_euler()
    return ob


def body(full):
    n, lv = (16, 1) if full else (14, 0)
    paint, trim, gloss = M["paint"], M["trim"], M["gloss"]
    seg = 14 if full else 6
    parts = [
        shield("shield", [(0.33, 0.33, 0.17, 0.02), (0.45, 0.385, 0.20, 0.05), (0.66, 0.405, 0.215, 0.07), (0.84, 0.385, 0.185, 0.07), (0.93, 0.355, 0.12, 0.05)], paint, 0.035, lv),
        shield("inner", [(0.35, 0.30, 0.15, 0.0), (0.60, 0.345, 0.185, 0.03), (0.88, 0.315, 0.14, 0.03)], trim, 0.05, lv),
        # Hidung di atas roda depan.
        tube("nose", [(0.40, 0.70, 0.12, 0.16, 2.6, 0.2), (0.47, 0.70, 0.105, 0.13, 2.4, 0.2), (0.53, 0.69, 0.06, 0.07, 2.2, 0.2)], paint, n, lv),
        box("floor", (0, 0.15, 0.30), (0.33, 0.40, 0.055), trim, 0.02, 2 if full else 1),
        box("floorside", (0, 0.13, 0.262), (0.27, 0.46, 0.06), paint, 0.025, 2 if full else 1),
        # Bodi bawah jok sampai buntut.
        tube("tailbody", [(0.02, 0.47, 0.115, 0.17, 3.2, 0.1), (-0.10, 0.52, 0.145, 0.20, 3.2, 0.05), (-0.30, 0.575, 0.158, 0.165, 3.0, 0), (-0.52, 0.645, 0.145, 0.115, 2.8, 0), (-0.74, 0.715, 0.105, 0.075, 2.6, 0), (-0.90, 0.765, 0.055, 0.035, 2.4, 0)], paint, n, lv),
        tube("seat", [(0.045, 0.735, 0.075, 0.035, 2.8, 0), (-0.06, 0.755, 0.125, 0.055, 3, 0), (-0.28, 0.752, 0.148, 0.052, 3.2, 0), (-0.38, 0.775, 0.150, 0.055, 3.2, 0), (-0.60, 0.805, 0.135, 0.052, 3.2, 0), (-0.76, 0.815, 0.085, 0.030, 2.8, 0)], trim, n, lv),
        # Mesin, CVT di kiri, knalpot di kanan.
        box("engine", (-0.02, -0.30, 0.335), (0.20, 0.34, 0.20), trim, 0.05, 2 if full else 1),
        tube("cvt", [(-0.12, 0.30, 0.05, 0.075, 2.6, 0), (-0.35, 0.295, 0.055, 0.095, 2.6, 0), (-0.62, 0.285, 0.05, 0.105, 2.4, 0), (-0.72, 0.285, 0.035, 0.06, 2.2, 0)], trim, n, lv),
        rod("exhaust", (0.145, -0.34, 0.27), (0.165, -0.86, 0.385), 0.052, gloss, seg),
        rod("tip", (0.163, -0.80, 0.372), (0.168, -0.90, 0.394), 0.026, M["chrome"], seg),
        fender("hugger", AXLE_R, 35, 170, WHEEL + 0.045, 0.062, trim, 8 if full else 4),
        box("plateholder", (0, -0.945, 0.60), (0.20, 0.014, 0.22), trim, rot=(math.radians(-18), 0, 0)),
        box("plate", (0, -0.962, 0.565), (0.235, 0.006, 0.085), M["plate"], rot=(math.radians(-18), 0, 0)),
        box("plate2", (0, 0.545, 0.52), (0.215, 0.006, 0.075), M["plate"], rot=(math.radians(12), 0, 0)),
        tube("lamp", [(-0.875, 0.755, 0.085, 0.030, 2.8, 0.2), (-0.915, 0.750, 0.070, 0.024, 2.8, 0.2)], M["taillight"], n, 0),
    ]
    parts[8].location.x = 0
    cvt = next(p for p in parts if p.name.startswith("cvt"))
    cvt.location.x = -0.115
    for s in (1, -1):
        parts.append(box("sein", (s * 0.115, -0.86, 0.755), (0.035, 0.06, 0.028), M["amber"], 0.01, 1))
        parts.append(box("seinf", (s * 0.125, 0.468, 0.80), (0.05, 0.025, 0.028), M["amber"], 0.008, 1))
        parts.append(rod("rail", (s * 0.115, -0.60, 0.80), (s * 0.075, -0.90, 0.855), 0.011, M["rim"], 6))
    parts.append(rod("railend", (0.075, -0.90, 0.855), (-0.075, -0.90, 0.855), 0.011, M["rim"], 6))
    parts.append(rod("stand", (-0.12, -0.02, 0.27), (-0.20, 0.10, 0.10), 0.010, trim, 8 if full else 4))
    parts.append(rod("shock", (-0.115, -0.60, 0.33), (-0.11, -0.52, 0.62), 0.020, M["rim"], 10 if full else 6))
    if full:
        text_plate(parts)
    else:
        plate_art(parts, (0, -0.9665, 0.566), -18, 1)
        plate_art(parts, (0, 0.5495, 0.5215), 12, -1)
        for s in (1, -1):
            stripe_art(parts, s, (-0.16, 0.160, 0.60), (-0.66, 0.128, 0.695), 0.042)
    out = join(parts, "Body")
    apply_transform(out)
    smooth_by_angle(out, 42)
    return out


def plate_art(parts, at, tilt, way, w=0.112, h=0.039):
    """Bidang nomor polisi; nomornya digambar game. `way` 1 menghadap belakang, -1 menghadap depan."""
    t = math.radians(tilt)
    parts.append(picture("tag", at, (w * way, 0, 0), (0, -math.sin(t) * h, math.cos(t) * h), M["tag"]))


def stripe_art(parts, s, a, b, h):
    """Stiker di bodi samping dari titik (y, x, z) depan ke belakang."""
    a, b = Vector((s * (a[1] + 0.006), a[0], a[2])), Vector((s * (b[1] + 0.006), b[0], b[2]))
    half = (a - b) / 2 * s
    parts.append(picture("stripe", (a + b) / 2, half, (0, 0, h), M["decal"], 0))


def text_plate(parts):
    for at, tilt, turn, size in (((0, -0.9655, 0.568), -18, 0, 0.044), ((0, 0.5487, 0.522), 12, math.pi, 0.040)):
        curve = bpy.data.curves.new("t", "FONT")
        curve.body, curve.size, curve.resolution_u, curve.align_x, curve.align_y = "L 1293 SM", size, 1, "CENTER", "CENTER"
        ob = bpy.data.objects.new("t", curve)
        ob.location, ob.rotation_euler = at, (math.pi / 2 + math.radians(tilt) * (1 if turn == 0 else -1), 0, turn)
        bpy.context.scene.collection.objects.link(ob)
        activate(ob)
        bpy.ops.object.convert(target="MESH")
        ob = bpy.context.view_layer.objects.active
        ob.data.materials.clear()
        ob.data.materials.append(M["trim"])
        parts.append(ob)


def helm(full):
    """Garpu, spatbor depan, dan stang; origin di komstir supaya bisa dibelokkan."""
    paint, trim = M["paint"], M["trim"]
    seg = 12 if full else 6
    n, lv = (16, 1) if full else (14, 0)
    parts = [
        rod("neck", (0, AXLE_F - 0.17, 0.62), (0, 0.36, 0.96), 0.026, trim, seg),
        rod("bar", (-GRIP.x - 0.07, GRIP.y, GRIP.z), (GRIP.x + 0.07, GRIP.y, GRIP.z), 0.013, trim, seg),
        # Batok lampu dan panel meter.
        tube("cowl", [(0.27, 0.985, 0.135, 0.045, 2.8, 0.1), (0.34, 0.985, 0.165, 0.062, 2.8, 0.1), (0.42, 0.965, 0.135, 0.058, 2.6, 0.15), (0.465, 0.950, 0.085, 0.036, 2.4, 0.15)], paint, n, lv),
        tube("headlamp", [(0.425, 0.958, 0.112, 0.040, 2.6, 0.15), (0.472, 0.948, 0.080, 0.030, 2.6, 0.15)], M["headlight"], n, 0),
        box("meter", (0, 0.285, 1.028), (0.17, 0.09, 0.012), M["gloss"], 0.004, 1, (math.radians(24), 0, 0)),
        fender("fenderf", AXLE_F, 20, 165, WHEEL + 0.028, 0.068, paint, 12 if full else 5),
    ]
    for s in (1, -1):
        parts.append(rod("fork", (s * 0.072, AXLE_F, WHEEL), (s * 0.072, AXLE_F - 0.17, 0.62), 0.017, M["rim"], seg))
        parts.append(rod("grip", (s * (GRIP.x - 0.055), GRIP.y, GRIP.z), (s * (GRIP.x + 0.075), GRIP.y, GRIP.z), 0.018, M["tyre"], seg))
        parts.append(rod("mirrorarm", (s * 0.22, 0.29, 1.03), (s * 0.29, 0.27, 1.17), 0.006, trim, 6))
        parts.append(box("mirror", (s * 0.305, 0.265, 1.19), (0.115, 0.022, 0.07), trim, 0.02, 2 if full else 1))
        parts.append(box("mirrorglass", (s * 0.305, 0.253, 1.19), (0.095, 0.003, 0.052), M["chrome"]))
        parts.append(rod("lever", (s * 0.20, 0.31, 1.005), (s * 0.34, 0.335, 1.0), 0.006, M["rim"], 6 if full else 4))
    parts.append(rod("crown", (-0.072, AXLE_F - 0.17, 0.62), (0.072, AXLE_F - 0.17, 0.62), 0.02, trim, 8))
    out = join(parts, "Helm")
    apply_transform(out)
    smooth_by_angle(out, 42)
    out.data.transform(Matrix.Translation(-HEAD))
    out.location = HEAD
    return out


def wheel(radius=WHEEL, segments=36, spokes=5):
    k = radius / 0.285
    p = lambda rows: [(x * k, r * k) for x, r in rows]  # noqa: E731
    parts = [
        lathe("tyre", p([(-0.036, 0.215), (-0.046, 0.236), (-0.040, 0.265), (-0.018, 0.284), (0.018, 0.284), (0.040, 0.265), (0.046, 0.236), (0.036, 0.215)]), M["tyre"], segments),
        lathe("rim", p([(0.036, 0.218), (0.030, 0.203), (-0.030, 0.203), (-0.036, 0.218)]), M["rimdark"], segments),
        lathe("hub", p([(0.045, 0.0), (0.045, 0.040), (-0.045, 0.040), (-0.045, 0.0)]), M["rim"], 12),
        lathe("disc", p([(0.040, 0.105), (0.040, 0.060)]), M["chrome"], 20),
    ]
    for i in range(spokes):
        s = box("spoke", (0, 0, 0.12 * k), (0.022 * k, 0.034 * k, 0.17 * k), M["rimdark"])
        apply_transform(s)
        s.data.transform(Matrix.Rotation(i * math.tau / spokes, 4, "X"))
        parts.append(s)
    out = join(parts, "Wheel")
    apply_transform(out)
    smooth_by_angle(out, 35)
    return out


def helmet(center, scale=1.0, full=True):
    """Helm half-face dengan kaca terbuka. Origin di pusat kepala."""
    u, v = (24, 12) if full else (12, 7)
    verts, faces, mats = [], [], []
    for j in range(v + 1):
        b = math.pi / 2 - j / v * math.radians(128)
        for i in range(u):
            a = i * math.tau / u
            verts.append((math.cos(b) * math.cos(a) * 0.132, math.cos(b) * math.sin(a) * 0.155 - 0.012, math.sin(b) * 0.142 + 0.012))
    for j in range(v):
        for i in range(u):
            k = (i + 1) % u
            c = (Vector(verts[j * u + i]) + Vector(verts[(j + 1) * u + k])) / 2
            # Bukaan wajah di depan bawah.
            if c.y > 0.055 and c.z < 0.052:
                continue
            faces.append((j * u + i, (j + 1) * u + i, (j + 1) * u + k, j * u + k))
            mats.append(1 if c.y > 0.05 and c.z < 0.085 else 0)
    shell = mesh_object("helmet", verts, faces, [M["helmet"], M["trim"]], mats, smooth=True)
    sol = shell.modifiers.new("t", "SOLIDIFY")
    sol.thickness = 0.018
    sol.offset = -1
    if full:
        apply_modifiers(shell)
    else:
        shell.modifiers.clear()
    visor, vf = [], []
    for j in range(4):
        b = math.radians(24 - j * 15)
        for i in range(9):
            a = math.radians(28 + i * 15.5)
            visor.append((math.cos(b) * math.cos(a) * 0.140, math.cos(b) * math.sin(a) * 0.170 - 0.012, math.sin(b) * 0.150 + 0.012))
    for j in range(3):
        for i in range(8):
            vf.append((j * 9 + i, (j + 1) * 9 + i, (j + 1) * 9 + i + 1, j * 9 + i + 1))
    glass = mesh_object("visor", visor, vf, [M["glass"]], smooth=True)
    out = join([shell, glass], "Helmet")
    out.scale = (scale,) * 3
    apply_transform(out)
    out.location = center
    return out


# ------------------------------------------------------------------ pengendara
def texture(folder, kind):
    path = next(iter(sorted(folder.glob(f"*_{kind}_color.tga"))), None)
    if not path:
        return None
    image = bpy.data.images.load(str(path))
    w, h = image.size
    data = np.empty(w * h * 4, dtype=np.float32)
    image.pixels.foreach_get(data)
    # Rata-rata per petak, bukan satu titik, supaya lipatan kain tidak menjadi bercak warna.
    return data.reshape(h, w, 4)[: h // 8 * 8, : w // 8 * 8, :3].reshape(h // 8, 8, w // 8, 8, 3).mean(axis=(1, 3))


def swing(rig, bone, a, b, goal):
    """Putar tulang di sekitar `a` sehingga titik `b` mengarah ke `goal`."""
    pb = rig.pose.bones[bone]
    turn = (b - a).rotation_difference(goal - a).to_matrix().to_4x4()
    world = rig.matrix_world @ pb.matrix
    pb.matrix = rig.matrix_world.inverted() @ Matrix.Translation(a) @ turn @ Matrix.Translation(-a) @ world
    bpy.context.view_layer.update()


def limb(rig, upper, lower, end, target, hint):
    """IK dua tulang dari posisi sendi; ujung tulang FBX Rocketbox tidak bisa dipakai."""
    at = lambda n: (rig.matrix_world @ rig.pose.bones[n].head).copy()  # noqa: E731
    a, b, c = at(upper), at(lower), at(end)
    l1, l2 = (b - a).length, (c - b).length
    line = target - a
    reach = min(line.length, (l1 + l2) * 0.998)
    if line.length > l1 + l2:
        print(f"  {end}: target {line.length:.2f} m, jangkauan {l1 + l2:.2f} m")
    line.normalize()
    goal = a + line * reach
    along = (l1 * l1 - l2 * l2 + reach * reach) / (2 * reach)
    out = hint - a
    out = (out - line * out.dot(line)).normalized()
    knee = a + line * along + out * math.sqrt(max(0, l1 * l1 - along * along))
    swing(rig, upper, a, b, knee)
    swing(rig, lower, at(lower), at(end), goal)


def rider(source, name, target_tris, pose):
    """Avatar berpose duduk, dibekukan menjadi mesh diam.

    `pose`: hip letak panggul; grip dan foot untuk tangan dan pergelangan kaki kanan (sisi kiri dicerminkan,
    atau `foot_l` bila berbeda); knee dan elbow arah tekukan; bend bungkuk punggung dalam derajat;
    helmet memakai helm; legs False membuang kaki yang tidak pernah terlihat.
    """
    before = set(bpy.data.objects)
    folder = SOURCE / "avatars" / source
    bpy.ops.import_scene.fbx(filepath=str(folder / f"{source}.fbx"))
    fresh = [o for o in bpy.data.objects if o not in before]
    rig = next(o for o in fresh if o.type == "ARMATURE")
    rig.animation_data_clear()
    mesh = max((o for o in fresh if o.type == "MESH"), key=lambda o: len(o.data.polygons))
    # Rocketbox menghadap -Y; putar agar menghadap +Y seperti kendaraan.
    rig.rotation_mode = "XYZ"
    rig.matrix_world = Matrix.Rotation(math.pi, 4, "Z") @ rig.matrix_world
    bpy.context.view_layer.update()
    bones = rig.pose.bones
    at = lambda b: rig.matrix_world @ bones[b].head  # noqa: E731
    rig.matrix_world = Matrix.Translation(Vector(pose["hip"]) - at("Bip01 Pelvis")) @ rig.matrix_world
    bpy.context.view_layer.update()
    activate(rig)
    bpy.ops.object.mode_set(mode="POSE")
    # Punggung membungkuk ke depan (nilai negatif bersandar), leher menahan supaya tetap memandang jalan.
    bend = pose.get("bend", 13)
    for b, deg in (("Bip01 Spine", bend * 0.2), ("Bip01 Spine1", bend * 0.42), ("Bip01 Spine2", bend * 0.38), ("Bip01 Neck", -bend * 0.62)):
        if b not in bones:
            continue
        pb = bones[b]
        world = rig.matrix_world @ pb.matrix
        turn = Matrix.Translation(world.translation) @ Matrix.Rotation(math.radians(-deg), 4, "X") @ Matrix.Translation(-world.translation)
        pb.matrix = rig.matrix_world.inverted() @ turn @ world
        bpy.context.view_layer.update()
    side = {s: (1 if at(f"Bip01 {s} Thigh").x > 0 else -1) for s in "LR"}
    grip, knee, elbow = pose["grip"], pose.get("knee", (0.42, 1.2, 0.95)), pose.get("elbow", (0.75, -0.45, 0.55))
    for s in "LR":
        k = side[s]
        foot = pose["foot"] if k > 0 else pose.get("foot_l", pose["foot"])
        limb(rig, f"Bip01 {s} Thigh", f"Bip01 {s} Calf", f"Bip01 {s} Foot", Vector((foot[0] * k, foot[1], foot[2])), Vector((knee[0] * k, knee[1], knee[2])))
        limb(rig, f"Bip01 {s} UpperArm", f"Bip01 {s} Forearm", f"Bip01 {s} Hand", Vector((grip[0] * k, grip[1], grip[2])), Vector((elbow[0] * k, elbow[1], elbow[2])))
    # Telapak kaki dan tangan disejajarkan.
    for s in "LR":
        flat_hand(rig, s, side[s], pose.get("fist", True))
    bpy.context.view_layer.update()
    head = rig.matrix_world @ bones["Bip01 Head"].head
    knees = at("Bip01 L Calf").z
    bpy.ops.object.mode_set(mode="OBJECT")
    group = {g.index: g.name for g in mesh.vertex_groups}
    kinds = [next(c for c in ("body", "head", "opacity") if m.name.lower().split(".")[0].endswith(c)) for m in mesh.data.materials]
    sheets = {k: texture(folder, k) for k in set(kinds)}
    torso = ("Spine", "Clavicle", "UpperArm", "Forearm", "Neck")
    jacket = []
    for v in mesh.data.vertices:
        best = max(v.groups, key=lambda g: g.weight, default=None)
        jacket.append(best is not None and any(t in group[best.group] for t in torso))
    dg = bpy.context.evaluated_depsgraph_get()
    baked = bpy.data.meshes.new_from_object(mesh.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    baked.transform(mesh.matrix_world)
    uv = baked.uv_layers[0].data
    colors, cloth, drop = [], [], []
    for p in baked.polygons:
        kind = kinds[p.material_index]
        sheet = sheets[kind]
        u = sum(uv[i].uv.x for i in p.loop_indices) / p.loop_total % 1
        w = sum(uv[i].uv.y for i in p.loop_indices) / p.loop_total % 1
        c = sheet[min(sheet.shape[0] - 1, int(w * sheet.shape[0])), min(sheet.shape[1] - 1, int(u * sheet.shape[1]))]
        colors.append(tuple(float(x) ** 2.2 for x in c))
        cloth.append(kind == "body" and all(jacket[i] for i in p.vertices))
        # Rambut dan ubun-ubun tertutup helm; betis sopir tertutup bodi mobil.
        drop.append(kind == "opacity" or (pose.get("helmet", True) and kind == "head" and p.center.z > head.z + 0.14) or (not pose.get("legs", True) and p.center.z < knees - 0.12))
    ob = bpy.data.objects.new(name, baked)
    bpy.context.scene.collection.objects.link(ob)
    for o in fresh:
        bpy.data.objects.remove(o)
    baked.materials.clear()
    # Material per kelompok warna supaya `encode` bisa menuliskannya ke vertex.
    palette, index = [], {}
    for p, c, j in zip(baked.polygons, colors, cloth):
        key = "jacket" if j else tuple(round(x ** (1 / 2.2) * 18) for x in c)
        if key not in index:
            index[key] = len(palette)
            m = material("jacket" if j else "skin", "#ffffff", 0.8)
            if not j:
                next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = (*[(k / 18) ** 2.2 for k in key], 1)
            palette.append(m)
            baked.materials.append(m)
        p.material_index = index[key]
    bm = bmesh.new()
    bm.from_mesh(baked)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i, d in enumerate(drop) if d], context="FACES")
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bm.to_mesh(baked)
    bm.free()
    count = sum(len(p.vertices) - 2 for p in baked.polygons)
    activate(ob)
    mod = ob.modifiers.new("d", "DECIMATE")
    mod.ratio = min(1, target_tris / count)
    apply_modifiers(ob)
    for p in ob.data.polygons:
        p.use_smooth = True
    out = ob
    if pose.get("helmet", True):
        lid = helmet((0, 0, 0), 1.0, False)
        lid.location = head + Vector((0, 0.018, 0.085))
        apply_transform(lid)
        out = join([ob, lid], name)
    print(f"{name}: kepala {[round(v, 2) for v in head]}, {sum(len(p.vertices) - 2 for p in out.data.polygons)} segitiga", flush=True)
    return out


def flat_hand(rig, s, k, fist=True):
    """Telapak kaki rata di pijakan dan jari menggenggam ke depan bawah."""
    at = lambda n: (rig.matrix_world @ rig.pose.bones[n].head).copy()  # noqa: E731
    for bone, tip, way in ((f"Bip01 {s} Foot", f"Bip01 {s} Toe0", Vector((0.02 * k, 0.12, -0.055))), (f"Bip01 {s} Hand", f"Bip01 {s} Finger2", Vector((0.0, 0.09, -0.02)))):
        if tip in rig.pose.bones:
            swing(rig, bone, at(bone), at(tip), at(bone) + way)
    # Ruas jari ditekuk agar melingkari grip.
    for i in range(1, 5) if fist else ():
        for part, deg in (("", 45), ("1", 70)):
            name = f"Bip01 {s} Finger{i}{part}"
            if name in rig.pose.bones:
                a = at(name)
                pb = rig.pose.bones[name]
                world = rig.matrix_world @ pb.matrix
                pb.matrix = rig.matrix_world.inverted() @ Matrix.Translation(a) @ Matrix.Rotation(math.radians(-deg), 4, "X") @ Matrix.Translation(-a) @ world
                bpy.context.view_layer.update()


def ground():
    mesh_object("ground", [(-30, -30, 0), (30, -30, 0), (30, 30, 0), (-30, 30, 0)], [(0, 1, 2, 3)], [material("g", "#6b6e72", 0.9)])


VIEWS = {"front": (1.9, 2.5, 1.35), "side": (3.3, 0.0, 1.0), "back": (-1.8, -2.5, 1.35)}


def detail():
    reset()
    paint_set()
    M["helmet"] = material("helmet", "#e9e7e0", 0.25)
    made = [body(True), helm(True), wheel(), helmet((0, 0, 0))]
    export_glb(MODELS / "vehicles" / "motor.glb", made)
    folder = preview_dir()
    if folder:
        made[2].location = (0, AXLE_F, WHEEL)
        back = made[2].copy()
        back.location = (0, AXLE_R, WHEEL)
        bpy.context.scene.collection.objects.link(back)
        made[3].location = (0, -0.3, 1.45)
        ground()
        render_views(folder, "motor", (0, 0, 0.62), VIEWS, size=(760, 520), lens=48, samples=10)


if __name__ == "__main__":
    detail()
