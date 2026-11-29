# Shared helpers for the cover-art renders (scenes.py, titles.py). Headless Blender, Cycles.
import math
import os
import random

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector, noise

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))).replace("\\", "/") + "/"
MODELS = ROOT + "assets/models/"
TEX = os.environ["COVER_TMP"].replace("\\", "/") + "/"
rnd = random.Random(7)


def reset(w=1920, h=1080, samples=96, transparent=False, exposure=0.0):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    try:
        p = bpy.context.preferences.addons['cycles'].preferences
        p.compute_device_type = 'OPTIX'
        p.get_devices()
        for d in p.devices:
            d.use = d.type == 'OPTIX'
        s.cycles.device = 'GPU'
    except Exception as e:
        print("GPU off", e)
    s.cycles.samples = samples
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 6
    s.render.resolution_x, s.render.resolution_y = w, h
    s.render.film_transparent = transparent
    s.view_settings.view_transform = 'Standard'
    s.view_settings.exposure = exposure
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_mode = 'RGBA' if transparent else 'RGB'
    return s


def world(rgb, strength=1.0):
    w = bpy.data.worlds.new("W")
    bpy.context.scene.world = w
    w.use_nodes = True
    b = w.node_tree.nodes["Background"]
    b.inputs[0].default_value = (*rgb, 1)
    b.inputs[1].default_value = strength


def mat(name, rgb, rough=0.8, emit=0.0, alpha=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Alpha"].default_value = alpha
    if emit:
        b.inputs["Emission Color"].default_value = (*rgb, 1)
        b.inputs["Emission Strength"].default_value = emit
    return m


def img_mat(name, path, emit=0.0, rough=0.85, base=True):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(path)
    t.extension = 'EXTEND'
    if base:
        nt.links.new(t.outputs[0], b.inputs["Base Color"])
    else:
        b.inputs["Base Color"].default_value = (0, 0, 0, 1)
        b.inputs["Specular IOR Level"].default_value = 0.0
    if emit:
        nt.links.new(t.outputs[0], b.inputs["Emission Color"])
        b.inputs["Emission Strength"].default_value = emit
    b.inputs["Roughness"].default_value = rough
    return m


def link(o, parent=None):
    bpy.context.scene.collection.objects.link(o)
    o.parent = parent
    return o


def empty(loc=(0, 0, 0), rot=(0, 0, 0), scale=1.0, parent=None):
    e = bpy.data.objects.new("E", None)
    e.location, e.scale = loc, (scale,) * 3
    e.rotation_euler = [math.radians(a) for a in rot]
    return link(e, parent)


def mesh(bm, m, parent=None, smooth=False):
    me = bpy.data.meshes.new("M")
    bm.to_mesh(me)
    bm.free()
    for x in (m if isinstance(m, list) else [m]):
        me.materials.append(x)
    if smooth:
        me.shade_smooth()
    return link(bpy.data.objects.new("M", me), parent)


def load(rel):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=MODELS + rel)
    new = [o for o in bpy.data.objects if o not in before]
    for o in list(new):
        if "collider" in o.name.lower() or o.name.startswith("Icosphere"):
            new.remove(o)
            bpy.data.objects.remove(o)
    return new


def by(objs, prefix):
    return next(o for o in objs if o.name.startswith(prefix))


def printer(loc=(0, 0, 0), yaw=0, head_yaw=0, head_pitch=0, head_roll=0, scale=1.0, face_emit=2.2, trays=(0, 0, 0), lean=(0, 0)):
    """The game's own boss models with the Stage 3 (angry) face. Head yaw is relative to the body."""
    root = empty(loc, (lean[0], lean[1], yaw), scale)
    b = load("printer_boss/printer_boss_body.glb")
    bp = by(b, "Printer")
    bp = next(o for o in b if o.type == 'EMPTY')
    bp.parent = root
    for i, d in enumerate(trays):
        by(b, "Printer_Tray_%02d" % (i + 1)).location.y -= d
    h = load("printer_boss/printer_boss_head.glb")
    hp = next(o for o in h if o.type == 'EMPTY' and o.parent is None)
    hp.parent = root
    hp.location = (0, 0, 2.68)
    hp.rotation_mode = 'XYZ'
    hp.rotation_euler = [math.radians(a) for a in (head_pitch, head_roll, head_yaw)]
    sc = by(h, "Printer_Screen")
    sc = next(o for o in h if o.name.split(".")[0] == "Printer_Screen")
    sc.data.materials[0] = img_mat("Angry", TEX + "face.png", emit=face_emit, base=False, rough=0.3)
    ls = by(h, "Printer_Light_Status")
    ls.data.materials[0] = mat("Alarm", (1, 0.08, 0.03), emit=6)
    by(h, "Printer_Light_Error").data.materials[0] = ls.data.materials[0]
    return root, hp, {o.name.split(".")[0]: o for o in b + h}


def paper_ball(loc, r, m, seed=0, rot=None, parent=None, sub=5):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)
    off = Vector((seed * 7.3, seed * 3.1, seed * 5.7))
    for v in bm.verts:
        n = v.co.normalized()
        w = n + 0.18 * Vector(noise.noise_vector(n * 1.6 + off))
        d1 = noise.voronoi(w * 1.75 + off)[0]
        d2 = noise.voronoi(w * 3.6 + off)[0]
        v.co = n * (0.60 + 0.46 * d1[0] + 0.20 * d2[0] + 0.10 * noise.noise(n * 1.3 + off))
    o = mesh(bm, m, parent)
    o.data.shade_auto_smooth(angle=math.radians(14)) if hasattr(o.data, "shade_auto_smooth") else None
    o.scale = (r,) * 3
    o.location = loc
    o.rotation_euler = rot or (seed, seed * 2.1, seed * 0.7)
    return o


def sheet(loc, m, w=0.42, rot=(0, 0, 0), bend=0.6, seed=0, parent=None, ratio=1.41):
    """A flying page: bent about a slanted axis with slightly fluttering edges. Both sides carry the texture."""
    n = 14
    h = w * ratio
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UV")
    a = seed * 1.7
    ax = Vector((math.cos(a), math.sin(a)))
    grid = []
    for j in range(n + 1):
        row = []
        for i in range(n + 1):
            x, y = (i / n - 0.5) * w, (j / n - 0.5) * h
            t = (x * ax.x + y * ax.y) / w
            z = bend * w * (t * t) + 0.05 * w * math.sin(5 * y / w + seed) * bend
            row.append(bm.verts.new((x * (1 - 0.15 * bend * t * t), y * (1 - 0.15 * bend * t * t), z)))
        grid.append(row)
    for j in range(n):
        for i in range(n):
            f = bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
            for l, (u, v) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))):
                l[uv].uv = (u / n, v / n)
    o = mesh(bm, m, parent, smooth=True)
    o.location = loc
    o.rotation_euler = [math.radians(x) for x in rot]
    return o


def puff(loc, r, m, seed=0):
    bm = bmesh.new()
    rr = random.Random(seed)
    for k in range(7):
        c = Vector((rr.uniform(-1, 1), rr.uniform(-1, 1), rr.uniform(-0.7, 0.7))) * r * 0.65
        bmesh.ops.create_icosphere(bm, subdivisions=3, radius=r * rr.uniform(0.45, 0.75), matrix=Matrix.Translation(c))
    o = mesh(bm, m, smooth=True)
    o.location = loc
    return o


def steam(head_world, side_dir, m, n=7, length=2.4, r0=0.16, r1=0.55, up=0.8, seed=0):
    rr = random.Random(seed)
    for i in range(n):
        t = i / (n - 1)
        p = head_world + side_dir * (0.25 + t * length) + Vector((0, 0, up * t * t)) + Vector((rr.uniform(-1, 1), rr.uniform(-1, 1), rr.uniform(-1, 1))) * 0.14 * t
        puff(p, r0 + (r1 - r0) * t, m, seed * 31 + i)


def flame(loc, s, seed=0):
    """A clump of low-poly tongues: red at the back, yellow in front (the camera is always towards -Y)."""
    rr = random.Random(seed)
    for k, (c, n, wide, tall, e) in enumerate((((0.75, 0.03, 0.01), 6, 0.75, 1.0, 1.0), ((1, 0.2, 0.01), 5, 0.6, 0.72, 1.15), ((1, 0.62, 0.06), 4, 0.42, 0.42, 1.5))):
        m = mat("fl", c, emit=e)
        m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0, 0, 0, 1)
        for i in range(n):
            u = (i / (n - 1) - 0.5) * 2
            h = tall * (1.0 - 0.5 * abs(u)) * rr.uniform(0.75, 1.15) * s * 1.35
            r = 0.21 * s * (1 - 0.15 * k)
            ph, dr = rr.uniform(0, 6), rr.choice((-1, 1))
            bm = bmesh.new()
            bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1)
            for v in bm.verts:
                t = (v.co.z + 1) / 2
                w = math.sin(math.pi * min(1, t * 1.02 + 0.12) ** 0.75) if t < 0.98 else 0
                a = math.atan2(v.co.y, v.co.x)
                q = math.hypot(v.co.x, v.co.y) / max(1e-4, math.sqrt(max(1e-6, 1 - v.co.z ** 2)))
                sw = 0.30 * s * t * t * math.sin(2.4 * t + ph) + 0.1 * u * s * -t
                v.co = Vector((max(0, w) * r * q * math.cos(a) + sw, max(0, w) * r * q * math.sin(a), t * h))
            o = mesh(bm, m, smooth=True)
            o.location = Vector(loc) + Vector((u * wide * s * 0.62, -0.22 * k * s + rr.uniform(-.05, .05), 0))


def prim(kind, parent, m, loc, size, rot=(0, 0, 0)):
    bm = bmesh.new()
    if kind == 'box':
        bmesh.ops.create_cube(bm, size=1)
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.12, segments=2, affect='EDGES')
    elif kind == 'ball':
        bmesh.ops.create_icosphere(bm, subdivisions=3, radius=0.5)
    else:
        bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=0.5, radius2=0.42, depth=1)
    o = mesh(bm, m, parent, smooth=kind != 'box')
    o.location, o.scale = loc, size
    o.rotation_euler = [math.radians(a) for a in rot]
    return o


def limb(parent, m, a, b, r, hand=None):
    a, b = Vector(a), Vector(b)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=14, radius1=r, radius2=r * 0.82, depth=(b - a).length)
    o = mesh(bm, m, parent, smooth=True)
    o.location = (a + b) / 2
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = (b - a).to_track_quat('Z', 'Y')
    prim('ball', parent, m, b, (r * 1.9,) * 3)
    if hand:
        prim('ball', parent, hand, b, (r * 2.5,) * 3)


def worker(loc, yaw, shirt, pants, skin, hair, pose="throw", ball=None, scale=1.0, long_hair=False):
    """Office worker facing local +Y. Returns the raised hand's local position."""
    r = empty(loc, (0, 0, yaw), scale)
    M = lambda c, n: mat(n, c, 0.85)
    sh, pa, sk, ha, bl = M(shirt, "sh"), M(pants, "pa"), M(skin, "sk"), M(hair, "ha"), M((0.02, 0.02, 0.025), "bl")
    if pose == "run":
        legs = [((-0.1, 0, 0.82), (-0.13, 0.28, 0.5), (-0.13, 0.2, 0.08)), ((0.1, 0, 0.82), (0.13, -0.12, 0.45), (0.13, -0.5, 0.34))]
    else:
        legs = [((-0.1, 0, 0.82), (-0.17, 0.22, 0.46), (-0.2, 0.24, 0.07)), ((0.1, 0, 0.82), (0.18, -0.1, 0.44), (0.22, -0.34, 0.07))]
    for h, k, f in legs:
        limb(r, pa, h, k, 0.095)
        limb(r, pa, k, f, 0.08)
        prim('box', r, bl, (f[0], f[1] + 0.06, f[2] - 0.01), (0.13, 0.28, 0.11))
    prim('box', r, pa, (0, 0, 0.84), (0.36, 0.24, 0.2))
    prim('box', r, sh, (0, 0.02, 1.15), (0.44, 0.27, 0.56), (-6, 0, 0))
    prim('cyl', r, sk, (0, 0.04, 1.46), (0.13, 0.13, 0.14))
    prim('ball', r, sk, (0, 0.06, 1.65), (0.31, 0.33, 0.38))
    prim('ball', r, ha, (0, 0.03, 1.70), (0.35, 0.36, 0.36))
    if long_hair:
        prim('box', r, ha, (0, -0.08, 1.52), (0.33, 0.14, 0.42))
    if pose == "throw":
        hand = (0.52, -0.22, 1.86)
        limb(r, sh, (0.22, 0.02, 1.36), (0.48, -0.1, 1.5), 0.075)
        limb(r, sh, (0.48, -0.1, 1.5), hand, 0.065, sk)
        limb(r, sh, (-0.22, 0.02, 1.36), (-0.42, 0.22, 1.25), 0.075)
        limb(r, sh, (-0.42, 0.22, 1.25), (-0.4, 0.5, 1.38), 0.065, sk)
    elif pose == "cheer":
        hand = (0.42, 0.05, 1.92)
        limb(r, sh, (0.22, 0.02, 1.36), (0.46, 0.0, 1.52), 0.075)
        limb(r, sh, (0.46, 0.0, 1.52), hand, 0.065, sk)
        limb(r, sh, (-0.22, 0.02, 1.36), (-0.46, 0.0, 1.52), 0.075)
        limb(r, sh, (-0.46, 0, 1.52), (-0.42, 0.05, 1.92), 0.065, sk)
    else:
        hand = (0.36, -0.22, 1.28)
        limb(r, sh, (0.22, 0.02, 1.36), (0.36, -0.22, 1.18), 0.075)
        limb(r, sh, (0.36, -0.22, 1.18), hand, 0.065, sk)
        limb(r, sh, (-0.22, 0.02, 1.36), (-0.4, 0.15, 1.15), 0.075)
        limb(r, sh, (-0.4, 0.15, 1.15), (-0.36, 0.38, 1.3), 0.065, sk)
    if ball:
        paper_ball(Vector(hand) + Vector((0, 0, 0.16)), 0.17, ball, seed=loc[0] + 3, parent=r)
    return r


def area(loc, target, rgb, power, size=3.0):
    l = bpy.data.lights.new("L", 'AREA')
    l.energy, l.color, l.size = power, rgb, size
    o = link(bpy.data.objects.new("L", l))
    o.location = loc
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y')
    return o


def point(loc, rgb, power, r=0.2):
    l = bpy.data.lights.new("P", 'POINT')
    l.energy, l.color, l.shadow_soft_size = power, rgb, r
    o = link(bpy.data.objects.new("P", l))
    o.location = loc
    return o


def sun(rot, rgb, e, angle=3):
    l = bpy.data.lights.new("S", 'SUN')
    l.energy, l.color, l.angle = e, rgb, math.radians(angle)
    o = link(bpy.data.objects.new("S", l))
    o.rotation_euler = [math.radians(a) for a in rot]
    return o


def camera(loc, target, lens=35, roll=0, shift=(0, 0), dof=None):
    c = bpy.data.cameras.new("C")
    c.lens = lens
    c.shift_x, c.shift_y = shift
    c.clip_end = 300
    if dof:
        c.dof.use_dof = True
        c.dof.focus_distance, c.dof.aperture_fstop = dof
    o = link(bpy.data.objects.new("C", c))
    o.location = loc
    q = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y')
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = q @ Quaternion((0, 0, 1), math.radians(roll))
    bpy.context.scene.camera = o
    bpy.context.view_layer.update()
    return o


def head_to(root, hp, target, pitch_gain=1.0):
    """Turn the head so its screen faces a point, as it does in the game."""
    bpy.context.view_layer.update()
    p = root.matrix_world.inverted() @ Vector(target) - Vector((0, 0, 3.55))
    hp.rotation_euler[2] = math.atan2(p.x, -p.y)
    el = math.atan2(p.z, math.hypot(p.x, p.y))
    hp.rotation_euler[0] = -(el - math.radians(8)) * pitch_gain
    bpy.context.view_layer.update()


def ground(m, size=60, z=0.0):
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=size)
    o = mesh(bm, m)
    o.location.z = z
    return o


def carpet():
    m = img_mat("Carpet", ROOT + "assets/images/floor-carpet.png")
    nt = m.node_tree
    t = next(n for n in nt.nodes if n.type == 'TEX_IMAGE')
    t.extension = 'REPEAT'
    tc, mp = nt.nodes.new("ShaderNodeTexCoord"), nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (0.35,) * 3
    nt.links.new(tc.outputs["Object"], mp.inputs[0])
    nt.links.new(mp.outputs[0], t.inputs[0])
    return m


def render(path):
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print("WROTE", path)
