"""Kit bodi kendaraan: loft penampang, pintu, kabin, roda, dan pelat.

Dipakai oleh cars.py. Sumbu Blender: +Y depan, +X kanan, +Z atas, z=0 permukaan jalan.
Sesudah ekspor glTF depan menjadi -Z; game memutarnya agar sesuai fisika.
"""
import math
import time
from types import SimpleNamespace

import bmesh
import bpy
from common import activate, apply_modifiers, apply_transform, box, cylinder, join, material, mesh_object, smooth_by_angle
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

M = {}
ORDER, MATS = [], []
# Spesifikasi kendaraan yang sedang dibuat; diisi lewat use().
S = SimpleNamespace()


def step(label, fn, *args):
    t = time.time()
    out = fn(*args)
    print(f"{label}: {time.time() - t:.1f} s", flush=True)
    return out


def use(spec):
    """Siapkan material dan spesifikasi. Dipanggil sekali sesudah reset()."""
    M.clear()
    M.update({
        "paint": material("paint", spec.paint, 0.32, 0.25, coat=1.0),
        "glass": material("glass", "#0b1116", 0.06, 0.4),
        "trim": material("trim", "#15171a", 0.62),
        "interior": material("interior", "#34363a", 0.88),
        "gloss": material("gloss", "#0a0b0d", 0.18, 0.2),
        "chrome": material("chrome", "#d8dade", 0.18, 1.0),
        "headlight": material("headlight", "#f4f8ff", 0.12, 0.1, emit=0.6),
        "taillight": material("taillight", "#c4000f", 0.2, 0.0, emit=0.5),
        "amber": material("amber", "#f08a1c", 0.3),
        "plate": material("plate", "#f3f3ee", 0.5),
        "tyre": material("tyre", "#111213", 0.92),
        "rim": material("rim", "#b9bdc2", 0.28, 0.9),
        "rimdark": material("rimdark", "#1c1e21", 0.45, 0.5),
        "stripe": material("stripe", spec.stripe, 0.4),
        "sign": material("sign", "#ffb347", 0.4, 0.0, emit=1.2),
        # Bidang bergambar; gambarnya disusun game dari UV "art" (lihat src/game/view/liveries.ts).
        "decal": material("decal", spec.paint, 0.4),
        "sticker": material("sticker", "#ffffff", 0.5),
        "led": material("led", "#0a0b0d", 0.3),
        "tag": material("tag", "#f3f3ee", 0.45),
    })
    # Kaca gelap yang tetap memperlihatkan orang di dalam.
    next(n for n in M["glass"].node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Alpha"].default_value = 0.5
    M["glass"].surface_render_method = "BLENDED"
    ORDER[:] = list(M)
    MATS[:] = [M[k] for k in ORDER]
    S.__dict__.clear()
    S.__dict__.update(spec.__dict__)


def section(y, w, floor, belt, top, wb, wt, crown=0.03):
    """Sebelas titik (x, z) dari sill ke garis tengah untuk satu penampang."""
    mid = floor + (belt - floor) * 0.55
    return (y, [(w - 0.14, floor), (w - 0.05, floor + 0.03), (w - 0.012, floor + (belt - floor) * 0.27), (w, mid), (w - 0.012, belt - 0.10), (w - 0.035, belt - 0.035),
                (wb, belt), (wt, top - 0.055), (wt - 0.055, top - 0.012), (wt * 0.52, top + crown * 0.75), (0, top + crown)])


def body(level=2):
    verts, faces, mats = [], [], []
    rows = 11
    width = rows * 2 - 1
    for y, prof in S.stations:
        verts += [Vector((x, y, z)) for x, z in prof] + [Vector((-x, y, z)) for x, z in reversed(prof[:-1])]
    for i in range(len(S.stations) - 1):
        for k in range(width - 1):
            a, b = i * width + k, i * width + k + 1
            faces.append((a, b, b + width, a + width))
            half = k if k < rows - 1 else width - 2 - k
            mats.append(ORDER.index(S.region(i, half)))
    # Tutup hidung dan ekor dengan kipas quad menuju garis tengah.
    for i, flip in ((0, True), (len(S.stations) - 1, False)):
        base = i * width
        for k in range(rows - 1):
            quad = (base + k, base + k + 1, base + width - 2 - k, base + width - 1 - k)
            if k == rows - 2:
                quad = (base + k, base + k + 1, base + k + 2)
            faces.append(tuple(reversed(quad)) if flip else quad)
            mats.append(ORDER.index("paint"))
    # Lantai.
    for i in range(len(S.stations) - 1):
        a = i * width
        faces.append((a + width, a + width + width - 1, a + width - 1, a))
        mats.append(ORDER.index("trim"))
    ob = mesh_object("Body", verts, faces, MATS, mats, smooth=True)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    crease = bm.edges.layers.float.get("crease_edge") or bm.edges.layers.float.new("crease_edge")
    for e in bm.edges:
        ms = {f.material_index for f in e.link_faces}
        if len(ms) > 1:
            e[crease] = 0.75 if ORDER.index("glass") in ms else 0.45
    bm.to_mesh(ob.data)
    bm.free()
    sub = ob.modifiers.new("s", "SUBSURF")
    sub.levels = sub.render_levels = level
    apply_modifiers(ob)
    return ob


def cut_arches(ob, segments=40):
    for y in S.axles:
        cutter = cylinder("cut", (0, y, S.wheel + 0.012), S.wheel + S.arch, 3.4, M["trim"], "X", segments)
        apply_transform(cutter)
        mod = ob.modifiers.new("b", "BOOLEAN")
        mod.object = cutter
        mod.operation = "DIFFERENCE"
        mod.solver = "EXACT"
        mod.use_self = True
        apply_modifiers(ob)
        bpy.data.objects.remove(cutter)


class Skin:
    """Proyeksi detail 2D ke permukaan bodi."""

    def __init__(self, ob, detail=1.0):
        # detail di bawah 1 mengurangi pembagian panel untuk versi ringan.
        self.detail = detail
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        self.tree = BVHTree.FromBMesh(bm)
        bm.free()

    def hit(self, origin, direction, lift):
        p, n, _, _ = self.tree.ray_cast(Vector(origin), Vector(direction))
        if p is None:
            return None
        if n.dot(Vector(direction)) > 0:
            n = -n
        return p + n * lift

    def ribbon(self, name, points, view, mat, width=0.007, lift=0.0018, step=0.03):
        """Garis tipis (celah pintu, kap) mengikuti permukaan."""
        if self.detail < 0.5:
            # Versi ringan: ruas lebih panjang, garis sedikit lebih tebal supaya tetap terbaca.
            step, width, lift = 0.16, width * 1.35, lift * 2.4
        pts = []
        for a, b in zip(points, points[1:]):
            a, b = Vector(a), Vector(b)
            n = max(1, int((b - a).length / step))
            pts += [a.lerp(b, i / n) for i in range(n)]
        pts.append(Vector(points[-1]))
        verts, faces = [], []
        for i, p in enumerate(pts):
            t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            s = Vector((-t.y, t.x)) * width / 2
            pair = [self.hit(*view(q), lift) for q in (p + s, p - s)]
            if None in pair:
                continue
            verts += pair
            if len(verts) >= 4:
                k = len(verts)
                faces.append((k - 4, k - 3, k - 1, k - 2))
        return mesh_object(name, verts, faces, [mat])

    def patch(self, name, outline, view, mat, lift=0.006, nu=14, nv=5, art=None):
        """Panel melengkung dari empat sisi: outline = (kiri-bawah, kanan-bawah, kanan-atas, kiri-atas).

        `art` adalah nomor bidang gambar; gambarnya terbaca dari titik pertama ke titik kedua.
        """
        a, b, c, d = (Vector(p) for p in outline)
        if art is None:
            nu, nv = max(1, round(nu * self.detail)), max(1, round(nv * self.detail))
        grid = [[self.hit(*view(a.lerp(b, u / nu).lerp(d.lerp(c, u / nu), v / nv)), lift) for u in range(nu + 1)] for v in range(nv + 1)]
        verts, index, faces, drawn = [], {}, [], []
        for v, row in enumerate(grid):
            for u, p in enumerate(row):
                if p is not None:
                    index[(u, v)] = len(verts)
                    verts.append(p)
                    drawn.append((u / nu, v / nv))
        for v in range(nv):
            for u in range(nu):
                q = [(u, v), (u + 1, v), (u + 1, v + 1), (u, v + 1)]
                if all(k in index for k in q):
                    faces.append([index[k] for k in q])
        # Garis tepi di sisi cermin berputar ke arah sebaliknya; tanpa dibalik, panelnya menghadap ke dalam bodi dan tidak tergambar.
        if faces:
            corner = [verts[i] for i in faces[len(faces) // 2]]
            if (corner[1] - corner[0]).cross(corner[2] - corner[0]).dot(Vector(view((a + c) / 2)[1])) > 0:
                faces = [f[::-1] for f in faces]
        # Tebalkan tepi ke dalam supaya panel tidak terlihat melayang.
        ob = mesh_object(name, verts, faces, [mat], smooth=True)
        if art is not None:
            paint_art(ob, drawn, art)
            return ob
        if self.detail < 0.5:
            return ob
        sol = ob.modifiers.new("t", "SOLIDIFY")
        sol.thickness = lift + 0.006
        sol.offset = -1
        apply_modifiers(ob)
        return ob


def paint_art(ob, coords, art):
    """Tulis koordinat gambar per titik ke lapisan UV "art"."""
    layer = ob.data.uv_layers.new(name="art")
    for loop in ob.data.loops:
        u, v = coords[loop.vertex_index]
        layer.data[loop.index].uv = (art + 0.002 + 0.996 * u, v)


def picture(name, center, right, up, mat, art=0):
    """Bidang datar bergambar. `right` dan `up` adalah setengah sisi menurut orang yang melihatnya."""
    c, r, u = Vector(center), Vector(right), Vector(up)
    ob = mesh_object(name, [c - r - u, c + r - u, c + r + u, c - r + u], [(0, 1, 2, 3)], [mat])
    paint_art(ob, [(0, 0), (1, 0), (1, 1), (0, 1)], art)
    return ob


def side(sign):
    return lambda p: ((sign * 3, p[0], p[1]), (-sign, 0, 0))


def front(p):
    return (p[0], 9, p[1]), (0, -1, 0)


def rear(p):
    return (p[0], -9, p[1]), (0, 1, 0)


def top(p):
    return (p[0], p[1], 6), (0, 0, -1)


def inside(y, z, outline=None):
    hit = False
    outline = outline or S.door
    for (ay, az), (by, bz) in zip(outline, outline[1:] + outline[:1]):
        if (az > z) != (bz > z) and y < (by - ay) * (z - az) / (bz - az) + ay:
            hit = not hit
    return hit


def split_door(ob, outline=None, sign=1):
    """Potong bodi di garis pintu, lalu pisahkan panelnya menjadi objek sendiri. `sign` -1 untuk sisi kiri."""
    outline = outline or S.door
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    for (ay, az), (by, bz) in zip(outline, outline[1:] + outline[:1]):
        along = Vector((0, by - ay, bz - az))
        length = along.length
        along.normalize()
        normal = Vector((0, -along.z, along.y))
        near = []
        for f in bm.faces:
            if min(v.co.x * sign for v in f.verts) < S.half * 0.52:
                continue
            ts = [(v.co - Vector((0, ay, az))).dot(along) for v in f.verts]
            if max(ts) > -0.01 and min(ts) < length + 0.01:
                near.append(f)
        geom = list({e for f in near for e in f.edges} | {v for f in near for v in f.verts}) + near
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, ay, az), plane_no=normal, dist=1e-4)
    panel = {f for f in bm.faces if f.calc_center_median().x * sign > S.half * 0.52 and f.normal.x * sign > 0.05 and inside(f.calc_center_median().y, f.calc_center_median().z, outline)}
    door = bm.copy()
    bm.faces.index_update()
    chosen = {f.index for f in panel}
    door.faces.ensure_lookup_table()
    bmesh.ops.delete(door, geom=[f for f in door.faces if f.index not in chosen], context="FACES")
    bmesh.ops.delete(bm, geom=list(panel), context="FACES")
    me = bpy.data.meshes.new("Door")
    for m in MATS:
        me.materials.append(m)
    door.to_mesh(me)
    for q in me.polygons:
        q.use_smooth = True
    door.free()
    bm.to_mesh(ob.data)
    bm.free()
    out = bpy.data.objects.new("Door", me)
    bpy.context.scene.collection.objects.link(out)
    return out


def lining(ob, name, depth, ratio, edge=False):
    """Lapisan dalam: salinan bodi yang digeser masuk dan dibalik, tanpa kaca."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    glass = ORDER.index("glass")
    drop = [f for f in bm.faces if f.material_index == glass or not (S.cabin[0] < f.calc_center_median().y < S.cabin[1])]
    bmesh.ops.delete(bm, geom=drop, context="FACES")
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    if edge:
        # Tepi pintu diberi tebal sehingga tidak tampak seperti kertas.
        rim = bmesh.ops.extrude_edge_only(bm, edges=[e for e in bm.edges if e.is_boundary])
        for v in (g for g in rim["geom"] if isinstance(g, bmesh.types.BMVert)):
            v.co.x -= depth
        for f in bm.faces:
            f.tag = True
    bm.normal_update()
    if edge:
        moved = {}
        faces = [f for f in bm.faces if abs(f.normal.x) > 0.25]
        for f in faces:
            moved[f] = [bm.verts.new(v.co - Vector((depth, 0, 0))) for v in f.verts]
        for f, vs in moved.items():
            bm.faces.new(vs[::-1])
        bmesh.ops.delete(bm, geom=faces, context="FACES")
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    else:
        for v in bm.verts:
            v.co -= v.normal * depth
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    for f in bm.faces:
        f.material_index = 0
        f.smooth = True
    me = bpy.data.meshes.new(name)
    me.materials.append(M["interior"])
    bm.to_mesh(me)
    bm.free()
    out = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(out)
    if ratio < 1:
        mod = out.modifiers.new("d", "DECIMATE")
        mod.ratio = ratio
        apply_modifiers(out)
    return out


def apply_scale(ob):
    activate(ob)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)


def helm(n=28, k=8):
    """Setir: bidangnya XZ, origin di pusat, dimiringkan lewat rotasi objek."""
    verts, faces = [], []
    for i in range(n):
        a = i * math.tau / n
        for j in range(k):
            b = j * math.tau / k
            r = 0.175 + math.cos(b) * 0.014
            verts.append((math.sin(a) * r, math.sin(b) * 0.014, math.cos(a) * r))
    for i in range(n):
        for j in range(k):
            faces.append((i * k + j, i * k + (j + 1) % k, (i + 1) % n * k + (j + 1) % k, (i + 1) % n * k + j))
    ring = mesh_object("ring", verts, faces, [M["trim"]], smooth=True)
    bm = bmesh.new()
    bm.from_mesh(ring.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ring.data)
    bm.free()
    parts = [ring, box("hub", (0, 0.012, -0.01), (0.12, 0.035, 0.09), M["trim"], 0.014, 2), box("arm", (0, 0.012, 0), (0.32, 0.016, 0.026), M["trim"], 0.006, 1), box("leg", (0, 0.012, -0.09), (0.03, 0.016, 0.15), M["trim"], 0.006, 1)]
    out = join(parts, "Helm")
    activate(out)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    out.location = S.helm
    out.scale = (S.helm_size,) * 3
    apply_scale(out)
    out.rotation_euler = (math.radians(S.helm_tilt), 0, 0)
    return out


def number_plate(skin, text=True):
    """Plat putih bergaya Indonesia. L = Surabaya, 1293 = tahun lahir kota.

    Tanpa `text`, nomornya digambar game supaya tiap kendaraan berbeda.
    """
    out = []
    for name, view, z, facing in (("f", front, S.plates[0], 1), ("r", rear, S.plates[1], -1)):
        p = skin.hit(*view((0, z)), 0)
        y = p.y + facing * 0.018
        out.append(box("plate" + name, (0, y, z), (0.39, 0.008, 0.115), M["plate"], 0.003 if text else 0, 1))
        if not text:
            out.append(picture("tag", (0, y + facing * 0.007, z), (-0.192 * facing, 0, 0), (0, 0, 0.056), M["tag"]))
        for body, size, dz in ((("L 1293 SD", 0.074, 0.004), ("12.31", 0.022, -0.042)) if text else ()):
            curve = bpy.data.curves.new("t", "FONT")
            curve.body = body
            curve.size = size
            curve.align_x = "CENTER"
            curve.align_y = "CENTER"
            curve.resolution_u = 2
            ob = bpy.data.objects.new("t", curve)
            ob.location = (0, y + facing * 0.0048, z + dz)
            ob.rotation_euler = (math.pi / 2, 0, math.pi if facing > 0 else 0)
            bpy.context.scene.collection.objects.link(ob)
            activate(ob)
            bpy.ops.object.convert(target="MESH")
            ob = bpy.context.view_layer.objects.active
            ob.data.materials.clear()
            ob.data.materials.append(M["trim"])
            out.append(ob)
    return out


def arch_lip(s, y, skin, segments=26):
    verts, faces = [], []
    n = segments
    for i in range(n + 1):
        a = math.radians(-14 + 208 * i / n)
        for r, lift in ((S.wheel + S.arch - 0.004, 0.006), (S.wheel + S.arch + 0.004, 0.016), (S.wheel + S.arch + 0.036, 0.016), (S.wheel + S.arch + 0.042, 0.002)):
            py, pz = y + math.cos(a) * r, S.wheel + 0.012 + math.sin(a) * r
            p, *_ = skin.tree.ray_cast(Vector((s * 3, y + math.cos(a) * (S.wheel + S.arch + 0.023), S.wheel + 0.012 + math.sin(a) * (S.wheel + S.arch + 0.023))), Vector((-s, 0, 0)))
            x = abs(p.x) if p and abs(p.x) > S.half * 0.7 else S.half - 0.07
            verts.append((s * (x + lift), py, pz))
    for i in range(n):
        for k in range(3):
            q = (i * 4 + k, i * 4 + k + 1, i * 4 + k + 5, i * 4 + k + 4)
            faces.append(q if s < 0 else q[::-1])
    ob = mesh_object("lip", verts, faces, [M["trim"]], smooth=True)
    return ob


def wheel_well(s, y, segments=20):
    """Setengah tabung gelap agar bagian dalam bodi tidak terlihat kosong."""
    verts, faces = [], []
    n, r = segments, S.wheel + S.arch + 0.001
    for i in range(n + 1):
        a = math.radians(-12 + 204 * i / n)
        for x in (S.half - 0.37, S.half - 0.025):
            verts.append((s * x, y + math.cos(a) * r, S.wheel + 0.012 + math.sin(a) * r))
    for i in range(n):
        q = (i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
        faces.append(q if s > 0 else q[::-1])
    c = len(verts)
    verts.append((s * (S.half - 0.37), y, S.wheel))
    for i in range(n):
        q = (c, i * 2, i * 2 + 2)
        faces.append(q if s > 0 else q[::-1])
    return mesh_object("well", verts, faces, [M["trim"]])


def wheel(spokes=5, spread=0.16, width=1.0):
    """Roda menghadap +X (sisi luar), berpusat di origin, jari-jari 0,305 m. `spread` jarak pasangan jari-jari."""
    parts = []
    # Profil ban diputar mengelilingi sumbu X.
    prof = [(-0.085, 0.205), (-0.098, 0.235), (-0.100, 0.272), (-0.088, 0.296), (-0.060, 0.304), (0.060, 0.304), (0.088, 0.296), (0.100, 0.272), (0.098, 0.235), (0.085, 0.208)]
    parts.append(lathe("tyre", prof, M["tyre"], 40))
    parts.append(lathe("barrel", [(0.092, 0.212), (0.088, 0.204), (0.070, 0.196), (-0.060, 0.186), (-0.085, 0.205)], M["rim"], 40))
    parts.append(lathe("back", [(-0.03, 0.190), (-0.03, 0.02)], M["rimdark"], 28))
    parts.append(lathe("disc", [(0.004, 0.135), (0.004, 0.05)], M["chrome"], 28))
    for i in range(spokes):
        a = i * math.tau / spokes
        for off in (-spread, spread) if spread else (0,):
            verts, faces = [], []
            # Jari-jari ganda meruncing dari pusat ke pelek.
            for r, w, x in ((0.035, 0.020, 0.058), (0.11, 0.015, 0.066), (0.200, 0.013, 0.078)):
                ang = a + off * (r / 0.2) ** 0.6
                c, s = math.cos(ang), math.sin(ang)
                for dw, dx in ((-w * width, -0.022), (-w * width * 0.7, 0), (w * width * 0.7, 0), (w * width, -0.022)):
                    verts.append((x + dx, c * r - s * dw, s * r + c * dw))
            for j in range(2):
                for k in range(3):
                    faces.append((j * 4 + k, j * 4 + k + 1, j * 4 + k + 5, j * 4 + k + 4))
            parts.append(mesh_object("spoke", verts, faces, [M["rim"]], smooth=False))
    parts.append(lathe("hub", [(0.030, 0.050), (0.062, 0.046), (0.070, 0.030), (0.070, 0.0)], M["rim"], 20))
    parts.append(lathe("cap", [(0.0715, 0.024), (0.0715, 0.0)], M["gloss"], 16))
    ob = join(parts, "Wheel")
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0004)
    bm.to_mesh(ob.data)
    bm.free()
    smooth_by_angle(ob, 32)
    return ob


def lathe(name, profile, mat, seg):
    verts, faces = [], []
    n = len(profile)
    for i in range(seg):
        a = i * math.tau / seg
        verts += [(x, math.cos(a) * r, math.sin(a) * r) for x, r in profile]
    for i in range(seg):
        j = (i + 1) % seg
        for k in range(n - 1):
            faces.append((i * n + k, j * n + k, j * n + k + 1, i * n + k + 1))
    ob = mesh_object(name, verts, faces, [mat], smooth=True)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    outward = sum((f.calc_center_median().dot(f.normal) + f.normal.x * 0.2) * f.calc_area() for f in bm.faces)
    if outward < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()
    return ob


def steel_wheel(radius, width, segments=32, dual=False):
    """Roda pelek kaleng untuk angkot, pikap, dan bus. Menghadap +X."""
    r, w = radius, width / 2
    parts = [
        lathe("tyre", [(-w * 0.8, r * 0.62), (-w, r * 0.72), (-w, r * 0.9), (-w * 0.8, r * 0.985), (w * 0.8, r * 0.985), (w, r * 0.9), (w, r * 0.72), (w * 0.8, r * 0.62)], M["tyre"], segments),
        lathe("rim", [(w * 0.86, r * 0.63), (w * 0.74, r * 0.59), (w * 0.2, r * 0.55), (w * 0.34, r * 0.34), (w * 0.62, r * 0.22), (w * 0.62, 0)], M["rim"], segments),
    ]
    for i in range(8):
        a = i * math.tau / 8
        parts.append(cylinder("hole", (w * 0.29, math.cos(a) * r * 0.45, math.sin(a) * r * 0.45), r * 0.06, 0.03, M["rimdark"], "X", 8))
    if dual:
        parts.append(lathe("inner", [(-w * 3.0, r * 0.9), (-w * 2.8, r * 0.985), (-w * 1.4, r * 0.985), (-w * 1.2, r * 0.9)], M["tyre"], segments))
    ob = join(parts, "Wheel")
    apply_transform(ob)
    smooth_by_angle(ob, 32)
    return ob


def plain_alloy(spokes=5, twin=0.0, width=0.16, segments=20, dark=False):
    """Pelek aluminium ringan untuk lalu lintas; jari-jari satu, sisi luar +X."""
    face = M["rimdark"] if dark else M["rim"]
    parts = [
        lathe("tyre", [(-0.25, 0.66), (-0.31, 0.76), (-0.31, 0.90), (-0.25, 0.985), (0.25, 0.985), (0.31, 0.90), (0.31, 0.76), (0.27, 0.69)], M["tyre"], segments),
        lathe("lip", [(0.27, 0.69), (0.29, 0.675), (0.26, 0.63), (-0.12, 0.60)], face, segments),
        lathe("back", [(-0.10, 0.61), (-0.10, 0.0)], M["trim"], 12),
        lathe("disc", [(0.02, 0.44), (0.02, 0.12)], M["chrome"], 14),
        lathe("hub", [(0.16, 0.15), (0.24, 0.12), (0.24, 0.0)], face, 10),
    ]
    for i in range(spokes):
        for off in (-twin, twin) if twin else (0,):
            verts, faces = [], []
            for r, w, x in ((0.10, width * 0.75, 0.20), (0.64, width * 0.5, 0.26)):
                a = i * math.tau / spokes + off * (r / 0.64)
                c, s = math.cos(a), math.sin(a)
                for dw, dx in ((-w * 0.5, -0.09), (-w * 0.36, 0), (w * 0.36, 0), (w * 0.5, -0.09)):
                    verts.append((x + dx, c * r - s * dw, s * r + c * dw))
            for k in range(3):
                faces.append((k, k + 1, k + 5, k + 4))
            parts.append(mesh_object("spoke", verts, faces, [face]))
    ob = join(parts, "alloy")
    apply_transform(ob)
    smooth_by_angle(ob, 32)
    return ob


def capped_wheel(slots=9, segments=20):
    """Pelek kaleng tertutup dop plastik; jari-jari satu, sisi luar +X."""
    parts = [
        lathe("tyre", [(-0.25, 0.62), (-0.31, 0.72), (-0.31, 0.90), (-0.25, 0.985), (0.25, 0.985), (0.31, 0.90), (0.31, 0.72), (0.27, 0.66)], M["tyre"], segments),
        lathe("cover", [(0.27, 0.66), (0.29, 0.62), (0.25, 0.50), (0.28, 0.24), (0.25, 0.10), (0.25, 0.0)], M["rim"], segments),
    ]
    for i in range(slots):
        a = i * math.tau / slots
        slot = box("slot", (0, 0, 0.50), (0.03, 0.10, 0.20), M["trim"])
        apply_transform(slot)
        slot.data.transform(Matrix.Translation((0.262, 0, 0)) @ Matrix.Rotation(a, 4, "X"))
        parts.append(slot)
    ob = join(parts, "cap")
    apply_transform(ob)
    smooth_by_angle(ob, 32)
    return ob


# ------------------------------------------------------------------ versi ringan
# Kelas permukaan untuk shader lalu lintas di src/game/view/FleetView.ts. Yang tidak disebut bernilai 1.
CLASS = {"paint": 0, "glass": 2, "headlight": 3, "taillight": 4, "amber": 5, "sign": 6, "jacket": 0, "helmet": 7, "gloss": 8, "plate": 9}
# Bidang bergambar: awal kelas ditambah nomor bidang dan letak mendatar 0..1; UV.y menjadi letak tegak.
ART = {"decal": 10, "sticker": 20, "tag": 30, "led": 40}


def fleet_material():
    """Satu material bersama; warna vertex harus dipakai node supaya ikut diekspor sebagai COLOR_0."""
    m = bpy.data.materials.get("fleet")
    if m is None:
        m = material("fleet", "#ffffff", 0.5)
        attr = m.node_tree.nodes.new("ShaderNodeVertexColor")
        attr.layer_name = "Color"
        b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        m.node_tree.links.new(attr.outputs["Color"], b.inputs["Base Color"])
    return m


DULL = {"rim": 0.36, "chrome": 0.5}


def encode(ob, name):
    """Satukan semua material: warna ke atribut vertex, kelas dan kekasaran ke UV."""
    activate(ob)
    me = ob.data
    table = []
    for m in me.materials:
        b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        key = m.name.split(".")[0]
        color = tuple(b.inputs["Base Color"].default_value)[:3]
        # Shader armada tidak memantulkan langit pada logam, jadi logam yang terang tampak seperti cat putih.
        color = tuple(c * DULL.get(key, 1) for c in color)
        table.append((color if key not in ("paint", "decal") else (1, 1, 1), ART.get(key, CLASS.get(key, 1)), b.inputs["Roughness"].default_value, key in ART))
    drawn = [tuple(d.uv) for d in me.uv_layers["art"].data] if "art" in me.uv_layers else None
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    uv = me.uv_layers.new(name="UVMap")
    for c in list(me.color_attributes):
        me.color_attributes.remove(c)
    col = me.color_attributes.new("Color", "BYTE_COLOR", "CORNER")
    for p in me.polygons:
        color, kind, rough, art = table[p.material_index]
        for i in p.loop_indices:
            col.data[i].color = (*color, 1)
            uv.data[i].uv = (kind + drawn[i][0], drawn[i][1]) if art else (kind, rough)
        p.material_index = 0
    me.color_attributes.active_color = col
    me.materials.clear()
    me.materials.append(fleet_material())
    ob.name = me.name = name
    return ob


def far_copy(ob, triangles, drop=()):
    """Salinan sangat ringan untuk jarak jauh; warna dan kelas permukaan ikut dipertahankan. Kelas `drop` dibuang."""
    copy = ob.copy()
    copy.data = ob.data.copy()
    bpy.context.scene.collection.objects.link(copy)
    # Gambar tidak terbaca dari jauh, dan peringanan akan merusak letaknya.
    bm = bmesh.new()
    bm.from_mesh(copy.data)
    uv = bm.loops.layers.uv.active
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.loops[0][uv].uv.x >= 9.5 or round(f.loops[0][uv].uv.x) in drop], context="FACES")
    bm.to_mesh(copy.data)
    bm.free()
    activate(copy)
    count = sum(len(p.vertices) - 2 for p in copy.data.polygons)
    mod = copy.modifiers.new("d", "DECIMATE")
    mod.ratio = min(1, triangles / count)
    apply_modifiers(copy)
    copy.data.validate()
    copy.name = copy.data.name = f"{ob.name}_far"
    return copy
