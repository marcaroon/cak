"""Siapkan karakter dan animasi Microsoft Rocketbox (MIT) untuk web.

    node tools/models/run-blender.mjs people avatar <Nama> <keluaran> [--ratio 0.5] [--cell 1024] [--normal 512] [--quality 84] [--tan 0.8]
    node tools/models/run-blender.mjs people clips
    node tools/models/run-blender.mjs people warga
    node tools/models/run-blender.mjs people player-clips   # gerakan khusus pemain, clips-player.bin
    node tools/models/build-people.mjs      # semuanya, berjalan paralel

Sumber di tools/models/source/rocketbox tidak ikut repo; lihat docs/CREDITS.md.
Hasil avatar: satu GLB (mesh dan 52 tulang) dan satu atlas WebP berisi badan,
kepala, dan rambut berdampingan, sehingga satu orang cukup satu draw call.
Hasil klip: rotasi lokal tiap tulang, berlaku untuk semua avatar karena
seluruh Rocketbox memakai susunan tulang Biped yang sama.
"""
import json
import os
import struct
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bmesh
import bpy
import numpy as np
from common import MODELS, ROOT, activate, reset
from mathutils import Matrix, Quaternion, Vector

# Worktree tidak memuat sumbernya; MODEL_SOURCE menunjuk ke folder source di tempat kerja utama.
SOURCE = Path(os.environ.get("MODEL_SOURCE") or ROOT / "tools" / "models" / "source") / "rocketbox"
OUT = MODELS / "people"
CELLS = ("body", "head", "opacity")
# Blender Z atas, depan -Y menjadi glTF Y atas, depan +Z.
Y_UP = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))

# nama klip: (berkas, fps contoh, berulang, batas detik atau None)
CLIPS = {
    "walk": ("walk_neutral", 30, True, None),
    "stroll": ("walk_stroll_01", 30, True, None),
    "run": ("run_neutral", 30, True, None),
    "breathe": ("idle_breathe_01", 10, True, None),
    "idle": ("idle_neutral_01", 8, True, None),
    "look": ("idle_look_around_01", 15, False, None),
    "wave": ("wave_01", 20, False, None),
    "listen": ("gestic_listen_accept_01", 15, False, None),
    "shrug": ("gestic_shrug_01", 20, False, None),
}
MALE_ONLY = {
    "sit": ("sit_chair_breathe_01", 10, True, 5.0),
    "sitDown": ("sit_down_chair_left", 20, False, None),
    "standUp": ("sit_stand_up_chair_left", 20, False, None),
    "door": ("try_door_outwards", 20, False, 2.4),
}
# Khusus pemain: (berkas, fps contoh, berulang, batas detik). Yang tidak berulang membawa jejak akarnya.
PLAYER = {
    "walkStart": ("walk_start", 30, False, None),
    "walkStop": ("walk_stop", 30, False, None),
    "runStart": ("run_start", 30, False, None),
    "runStop": ("run_stop", 30, False, None),
    "sprint": ("run_fast_01", 30, True, None),
    "turnLeft90": ("turn_left_90", 30, False, None),
    "turnRight90": ("turn_right_90", 30, False, None),
    "turnLeft180": ("turn_left_180", 30, False, None),
    "turnRight180": ("turn_right_180", 30, False, None),
    "crouchIn": ("crouch_in", 20, False, None),
    "crouchIdle": ("crouch_idle", 10, True, 6.0),
    "crouchOut": ("crouch_out", 20, False, None),
    "sitDownChair": ("sit_down_chair_01", 20, False, None),
    "standUpChair": ("sit_stand_up_chair_01", 20, False, None),
    "take": ("documents_take", 15, False, None),
    "waveBig": ("wave_02", 20, False, None),
    "deny": ("gestic_listen_deny_01", 15, False, None),
    "accept": ("gestic_listen_accept_02", 15, False, None),
    "dust": ("idle_dust_01", 15, False, None),
    "cheer": ("cheer_03", 20, False, None),
}

# Kegiatan warga; disimpan terpisah di clips-warga.bin dan dimuat setelah permainan berjalan.
# Klip berulang yang dipotong disambung halus di ujungnya.
WARGA = {
    "sip": ("drink_drinking", 15, False, 9.0),
    "cup": ("drink_idle", 8, True, 6.0),
    "laugh": ("gestic_laugh_low", 15, False, None),
    "guffaw": ("gestic_laugh_loud", 15, False, None),
    "tell": ("gestic_talk_neutral_01", 12, True, 11.0),
    "chatter": ("gestic_talk_relaxed_01", 12, True, 11.0),
    "argue": ("gestic_talk_excited_01", 12, True, 11.0),
    "hear": ("gestic_listen_neutral_01", 8, True, 9.0),
    "nodding": ("gestic_listen_relaxed_01", 8, True, 9.0),
    "ponder": ("gestic_thoughtful_01", 12, False, None),
    "umbrella": ("umbrella_idle_01", 6, True, 6.0),
    "wait": ("idle_waiting_01", 8, True, 14.0),
    "shift": ("idle_neutral_02", 8, True, 9.0),
    "scratch": ("idle_scratch_head_01", 15, False, None),
    "yawn": ("idle_yawn_01", 12, False, None),
    "stretch": ("idle_stretch_arms_01", 12, False, None),
    "dust": ("idle_dust_01", 15, False, None),
    "snap": ("take_picture", 12, False, None),
    "present": ("gestic_presentation_right_01", 12, False, 8.0),
    "serve": ("work_mid", 12, True, 9.0),
    "give": ("documents_out", 15, False, None),
    "take": ("documents_take", 15, False, None),
    "invite": ("invite_sit", 15, False, None),
    "sitLook": ("sit_chair_idle_look_around", 10, False, None),
    "table": ("sit_table_breathe_01", 6, True, 6.0),
    "tableThink": ("sit_table_gestic_thoughtful", 12, False, None),
    "tableEasy": ("sit_table_idle_relaxed_01", 8, True, 10.0),
    "walk2": ("walk_neutral_02", 24, True, None),
    "walk3": ("walk_neutral_03", 24, True, None),
    "walkSlow": ("walk_slow_01", 24, True, None),
    "call": ("cell_phone_talk_01", 10, True, 10.0),
}
# Hanya ada, atau hanya diperlukan, untuk satu rangka.
WARGA_ONLY = {
    "m": {
        "callHear": ("cell_phone_listen_01", 8, True, 8.0),
        "bag": ("hold_bag_idle", 6, True, 5.0),
        "crouch": ("crouch_idle", 8, True, 6.0),
        "crouchTalk": ("crouch_gestic", 12, False, None),
    },
    "f": {
        "bag": ("hold_bag_idle_01", 6, True, 5.0),
        "sit": ("sit_chair_breathe_01", 8, True, 5.0),
    },
}
# Lama sambungan klip berulang yang dipotong, detik.
SEAM = 0.8


def short(name):
    return name.replace("Bip01 ", "").replace(" ", "")


def is_face(name):
    n = name.replace("Bip01 ", "")
    return n[0] in "LRM" and n[1:2] != " " and n[:1].isupper() and " " not in n


def load(path):
    reset()
    bpy.ops.import_scene.fbx(filepath=str(path))
    return next(o for o in bpy.data.objects if o.type == "ARMATURE")


# ------------------------------------------------------------------ avatar
def pixels(path, size):
    """Gambar TGA 2048 px diperkecil dengan rata-rata kotak, asal bawah-kiri."""
    image = bpy.data.images.load(str(path))
    w, h = image.size
    data = np.empty(w * h * 4, dtype=np.float32)
    image.pixels.foreach_get(data)
    data = data.reshape(h, w, 4)
    k = 1024 if size >= 1024 else 512
    # Sumber yang lebih kecil dari sel atlas digandakan dulu, bukan dipotong habis.
    if min(h, w) < k:
        data = data.repeat(max(1, k // h), axis=0).repeat(max(1, k // w), axis=1)
        h, w = data.shape[:2]
    data = data[: h // k * k, : w // k * k].reshape(k, h // k, k, w // k, 4)
    alpha = data[..., 3:4]
    weight = alpha.sum(axis=(1, 3))
    rgb = np.where(weight > 1e-3, (data[..., :3] * alpha).sum(axis=(1, 3)) / np.maximum(weight, 1e-3), data[..., :3].mean(axis=(1, 3)))
    bpy.data.images.remove(image)
    return np.concatenate([rgb, alpha.mean(axis=(1, 3))], axis=-1)


def save(array, path, quality):
    h, w = array.shape[:2]
    image = bpy.data.images.new(path.stem, w, h, alpha=True)
    image.alpha_mode = "STRAIGHT"
    image.pixels.foreach_set(array.astype(np.float32).ravel())
    image.filepath_raw = str(path)
    image.file_format = "WEBP"
    image.save(quality=quality)
    print(f"{path.name}: {w}x{h}, {path.stat().st_size / 1024:.0f} KB")


def tan(rgb, amount):
    """Gelapkan warna kulit menjadi sawo matang. Kain dan rambut dikenali dari rona dan kejenuhannya."""
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    spread = np.maximum(r - b, 1e-4)
    ramp = lambda v, a, z: np.clip((v - a) / (z - a), 0, 1)  # noqa: E731
    hue = (g - b) / spread * 60
    full = spread / np.maximum(r, 1e-4)
    skin = (r > g) & (g > b)
    weight = skin * ramp(hue, 6, 13) * ramp(hue, 38, 32) * ramp(full, 0.14, 0.24) * ramp(full, 0.72, 0.6) * ramp(r, 0.3, 0.5)
    return rgb * (1 - weight[..., None] * (1 - np.array([0.86, 0.79, 0.7])) * amount)


def bleed(rgb, alpha, steps=6):
    """Rambatkan warna rambut ke piksel kosong supaya tepinya tidak bergaris."""
    known = alpha > 0.02
    rgb = np.where(known[..., None], rgb, 0)
    for _ in range(steps):
        total = sum(np.roll(known, d, a) for d in (1, -1) for a in (0, 1)).astype(np.float32)
        spread = sum(np.roll(rgb, d, a) for d in (1, -1) for a in (0, 1)) / np.maximum(total, 1)[..., None]
        fresh = ~known & (total > 0)
        rgb = np.where(fresh[..., None], spread, rgb)
        known = known | fresh
    mean = rgb[known].mean(axis=0) if known.any() else np.zeros(3)
    return np.where(known[..., None], rgb, mean)


def face_out(body, rig, first):
    """Hadapkan helai rambut ke luar kepala. Lembaran yang terbalik memantulkan langit di tepinya."""
    me = body.data
    uv = me.uv_layers[0].data
    c = rig.data.bones["Head"].head_local + Vector((0, 0, 0.09))
    # Di bawah pusat kepala arahnya mendatar, supaya rambut panjang tidak menghadap tanah.
    out = lambda p: (p - Vector((c.x, c.y, min(c.z, p.z)))).normalized()  # noqa: E731
    cards = [p.index for p in me.polygons if min(uv[i].uv.x for i in p.loop_indices) >= first]
    for i in cards:
        if me.polygons[i].normal.dot(out(me.polygons[i].center)) < 0:
            me.polygons[i].flip()
    me.update()
    normals = [n.vector.copy() for n in me.corner_normals]
    for i in cards:
        for k in me.polygons[i].loop_indices:
            normals[k] = out(me.vertices[me.loops[k].vertex_index].co)
    me.normals_split_custom_set(normals)


def avatar(source, target, ratio, cell, normal, quality, skin):
    rig = load(SOURCE / "avatars" / source / f"{source}.fbx")
    for o in list(bpy.data.objects):
        if o.type == "EMPTY":
            bpy.data.objects.remove(o)
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    body = max(meshes, key=lambda o: len(o.data.polygons))
    for o in meshes:
        if o is not body:
            bpy.data.objects.remove(o)

    # Bobot tulang wajah dipindah ke kepala, lalu tulangnya dibuang.
    head = body.vertex_groups["Bip01 Head"]
    face = {g.index for g in body.vertex_groups if g.name.startswith("Bip01 ") and is_face(g.name)}
    for v in body.data.vertices:
        extra = sum(g.weight for g in v.groups if g.group in face)
        if extra:
            head.add([v.index], extra, "ADD")
    for g in [g for g in body.vertex_groups if g.index in face]:
        body.vertex_groups.remove(g)
    activate(rig)
    bpy.ops.object.mode_set(mode="EDIT")
    for b in list(rig.data.edit_bones):
        if is_face(b.name):
            rig.data.edit_bones.remove(b)
    bpy.ops.object.mode_set(mode="OBJECT")

    # Perlengkapan seperti sabuk dan sarung senjata satpam dibuang; tidak ada senjata di permainan ini.
    cell_of = lambda m: next((c for c in CELLS if m.name.lower().split(".")[0].endswith(c)), None)  # noqa: E731
    extra = {i for i, m in enumerate(body.data.materials) if cell_of(m) is None}
    if extra:
        bm = bmesh.new()
        bm.from_mesh(body.data)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in extra], context="FACES")
        bm.to_mesh(body.data)
        bm.free()
        print(f"{target}: {len(extra)} bahan perlengkapan dibuang")

    # Satu UV atlas: badan | kepala | rambut.
    names = [cell_of(m) or CELLS[0] for m in body.data.materials]
    present = [c for c in CELLS if c in names]
    uv = body.data.uv_layers[0].data
    inset = 1.5 / cell
    for p in body.data.polygons:
        k = present.index(names[p.material_index])
        for i in p.loop_indices:
            u, v = uv[i].uv
            uv[i].uv = ((k + min(1 - inset, max(inset, u))) / len(present), min(1 - inset, max(inset, v)))
    folder = SOURCE / "avatars" / source
    find = lambda kind, use: next(iter(sorted(folder.glob(f"*_{kind}_{use}.tga"))), None)  # noqa: E731
    sheets, bumps = [], []
    for kind in present:
        c = pixels(find(kind, "color"), cell)
        if kind == "opacity":
            c[..., :3] = bleed(c[..., :3], c[..., 3])
        else:
            c[..., 3] = 1
            if skin:
                c[..., :3] = tan(c[..., :3], skin)
        sheets.append(c)
        if not normal:
            continue
        flat = np.zeros((normal, normal, 4), dtype=np.float32)
        flat[..., :] = (0.5, 0.5, 1, 1)
        bump = find(kind, "normal")
        bumps.append(pixels(bump, normal) if bump else flat)
        bumps[-1][..., 3] = 1
    save(np.concatenate(sheets, axis=1), OUT / f"{target}.webp", quality)
    if normal:
        save(np.concatenate(bumps, axis=1), OUT / f"{target}-normal.webp", 80)

    body.data.materials.clear()
    body.data.materials.append(bpy.data.materials.new("person"))
    for p in body.data.polygons:
        p.material_index = 0
    if ratio < 1:
        activate(body)
        mod = body.modifiers.new("d", "DECIMATE")
        mod.ratio = ratio
        # Pengurangan harus dihitung pada pose asli, sebelum tulang bekerja.
        bpy.ops.object.modifier_move_to_index(modifier="d", index=0)
        bpy.ops.object.modifier_apply(modifier="d")

    # Skala 0,01 dari FBX dibakar ke mesh dan tulang.
    bpy.ops.object.select_all(action="DESELECT")
    for o in (rig, body):
        o.select_set(True)
    bpy.context.view_layer.objects.active = rig
    rig.animation_data_clear()
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for b in rig.data.bones:
        b.name = short(b.name)
    if "opacity" in present:
        face_out(body, rig, present.index("opacity") / len(present))
    rig.name, body.name = "Rig", "Person"
    path = OUT / f"{target}.glb"
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", use_selection=True, export_yup=True, export_skins=True, export_animations=False,
                              export_materials="NONE", export_cameras=False, export_lights=False, export_extras=False)
    tris = sum(len(p.vertices) - 2 for p in body.data.polygons)
    print(f"{path.name}: {path.stat().st_size / 1024:.0f} KB, {tris} segitiga, {len(rig.data.bones)} tulang, tinggi {max(v.co.z for v in body.data.vertices):.2f} m")


# ------------------------------------------------------------------ klip
def clip(path, fps, loop, limit, trail=None):
    """`trail` diisi jejak akar tiap contoh: maju, ke kiri, dan putaran; ketiganya dikeluarkan dari pose."""
    rig = load(path)
    scene = bpy.context.scene
    base = scene.render.fps / scene.render.fps_base
    f0, f1 = (int(round(f)) for f in rig.animation_data.action.frame_range)
    seam = 0
    if limit and f1 - f0 > (limit + SEAM) * base and loop:
        # Contoh sebelum awal klip dipakai untuk menutup sambungannya.
        seam = int(round(SEAM * fps))
        f0 += int(round(SEAM * base))
    if limit:
        f1 = min(f1, f0 + int(limit * base))
    count = max(2, int(round((f1 - f0) / base * fps)) + 1)
    bones = [b for b in rig.pose.bones if not is_face(b.name) and not b.name.endswith("Nub")]
    # Transformasi rig mengandung skala 0,01; hanya rotasi dan posisi meter yang diambil.
    turns, places, roots = [], [], []
    for i in range(-seam, count):
        at = f0 + (f1 - f0) * i / (count - 1)
        scene.frame_set(int(at), subframe=at - int(at))
        frame = {}
        root = Y_UP @ rig.matrix_world
        roots.append((tuple(root.to_translation()), root.to_quaternion().normalized()))
        for b in bones:
            m = Y_UP @ rig.matrix_world @ b.matrix
            frame[b.name] = (m.to_quaternion().normalized(), m.to_translation())
        row = []
        for b in bones:
            q = frame[b.name][0]
            if b.parent:
                q = frame[b.parent.name][0].inverted() @ q
            row.append((q.x, q.y, q.z, q.w))
        turns.append(row)
        places.append(tuple(frame["Bip01 Pelvis"][1]))
    turns = np.array(turns)
    places = np.array(places)
    if seam:
        early, turns = turns[: seam + 1], turns[seam:].copy()
        early_at, places = places[: seam + 1], places[seam:].copy()
        for k in range(seam + 1):
            w = k / seam
            w = w * w * (3 - 2 * w)
            i = count - 1 - seam + k
            sign = np.where((turns[i] * early[k]).sum(axis=1, keepdims=True) < 0, -1, 1)
            mixed = turns[i] * (1 - w) + early[k] * sign * w
            turns[i] = mixed / np.linalg.norm(mixed, axis=1, keepdims=True)
            places[i] = places[i] * (1 - w) + early_at[k] * w
    seconds = (f1 - f0) / base
    travel = places[-1] - places[0]
    if trail is not None and not loop:
        # Akar Biped menyimpan perpindahan dan putaran; pose disisakan di sekitar titik nol menghadap +Z.
        first = roots[0][1].inverted()
        swing = [2 * np.arctan2((q @ first).y, (q @ first).w) for _, q in roots]
        swing = np.unwrap(swing)
        for i, ((x, _, z), _) in enumerate(roots):
            dx, dz = x - roots[0][0][0], z - roots[0][0][2]
            trail.append((float(dz), float(dx), float(swing[i])))
            c, s = np.cos(-swing[i]), np.sin(-swing[i])
            px, pz = places[i][0] - x, places[i][2] - z
            places[i][0], places[i][2] = c * px + s * pz, -s * px + c * pz
            back = Quaternion((np.cos(-swing[i] / 2), 0, np.sin(-swing[i] / 2), 0))
            x0, y0, z0, w0 = turns[i][0]
            q = back @ Quaternion((w0, x0, y0, z0))
            turns[i][0] = (q.x, q.y, q.z, q.w)
    elif loop:
        # Gerak maju dikeluarkan dari klip; game yang memindahkan badannya.
        t = np.linspace(0, 1, count)[:, None]
        places[:, [0, 2]] -= t * travel[[0, 2]]
        places[:, [0, 2]] -= places[:, [0, 2]].mean(axis=0)
        turns[-1], places[-1] = turns[0], places[0]
    else:
        places[:, [0, 2]] -= places[0, [0, 2]]
    # Tanda kuaternion dibuat sinambung agar interpolasi tidak memutar jauh.
    for i in range(1, count):
        flip = (turns[i] * turns[i - 1]).sum(axis=1) < 0
        turns[i][flip] *= -1
    rest = {b.name: b.bone.matrix_local.to_translation() for b in bones}
    scale = rig.matrix_world.to_scale().x
    legs = sum((rest[a] - rest[b]).length for a, b in (("Bip01 L Thigh", "Bip01 L Calf"), ("Bip01 L Calf", "Bip01 L Foot"))) * scale
    speed = float(np.hypot(travel[0], travel[2]) / seconds) if loop else 0.0
    print(f"{path.name}: {seconds:.2f} s, {count} contoh, {speed:.2f} m/s, pindah {np.round(places[-1] - places[0], 2).tolist()}, tinggi panggul {places[:, 1].min():.2f}-{places[:, 1].max():.2f}", flush=True)
    return [short(b.name) for b in bones], turns, places, seconds, speed, legs


def pack(name, rows):
    """Tulis klip ke satu berkas; `rows` berisi (jenis kelamin, nama, berkas, fps, berulang, batas, pakai jejak)."""
    header = {"bones": None, "clips": []}
    blob = b""
    for sex, title, stem, fps, loop, limit, rooted in rows:
        trail = [] if rooted else None
        bones, turns, places, seconds, speed, legs = clip(SOURCE / "animations" / f"{sex}_{stem}.max.fbx", fps, loop, limit, trail)
        if header["bones"] is None:
            header["bones"] = bones
        order = [bones.index(b) for b in header["bones"]]
        packed = np.round(turns[:, order] * 32767).astype("<i2").tobytes() + np.round(places * 10000).astype("<i2").tobytes()
        entry = {"sex": sex, "name": title, "frames": len(turns), "seconds": round(seconds, 4), "speed": round(speed, 4), "legs": round(legs, 4), "loop": loop, "offset": len(blob)}
        if trail:
            entry["trail"] = [round(v, 3) for row in trail for v in row]
        header["clips"].append(entry)
        blob += packed
    text = json.dumps(header, separators=(",", ":")).encode()
    text += b" " * (-(len(text) + 4) % 4)
    path = OUT / name
    path.write_bytes(struct.pack("<I", len(text)) + text + blob)
    print(f"{name}: {path.stat().st_size / 1024:.0f} KB, {len(header['bones'])} tulang, {len(header['clips'])} klip")


def clips():
    pack("clips.bin", [(sex, name, *row, False) for sex in ("m", "f") for name, row in {**CLIPS, **(MALE_ONLY if sex == "m" else {})}.items()])


def citizen_clips():
    pack("clips-warga.bin", [(sex, name, *row, False) for sex in ("m", "f") for name, row in {**WARGA, **WARGA_ONLY[sex]}.items()])


def player_clips():
    pack("clips-player.bin", [("m", name, *row, True) for name, row in PLAYER.items()])


args = sys.argv[sys.argv.index("--") + 1 :]
OUT.mkdir(parents=True, exist_ok=True)
if args[0] == "clips":
    clips()
elif args[0] == "warga":
    citizen_clips()
elif args[0] == "player-clips":
    player_clips()
else:
    option = lambda name, default: type(default)(args[args.index(name) + 1]) if name in args else default  # noqa: E731
    avatar(args[1], args[2], option("--ratio", 1.0), option("--cell", 1024), option("--normal", 0), option("--quality", 84), option("--tan", 0.0))
