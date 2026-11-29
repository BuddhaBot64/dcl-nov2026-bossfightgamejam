# Cartoon fire wall (GDD 8): one radial row of small fires, for all three rotating walls.
# Run headless from the project folder:
#   blender --background --factory-startup --python blender/fire_wall.py
# Writes blender/fire_wall.blend and assets/models/arena/fire_wall.glb.
#
# Origin at the arena centre on the floor; the row runs along +X (Blender), which is local -X in DCL.
# Cartoon look: every flame is a yellow core inside larger orange and red shells whose faces point
# INWARDS. The Explorer culls back faces, so only the far side of a shell shows and it reads as a
# coloured outline around the core from any direction, with no transparency.
# One skinned mesh; one clip, Burn (2 s loop). Scene triangles are nearly used up: keep it light.
import math
import os
import random

import bmesh
import bpy
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))).replace("\\", "/") + "/"
OUT = ROOT + "assets/models/arena/fire_wall.glb"
FPS, LOOP = 24, 48
FIRES, FIRST, STEP = 9, 3.45, 2.3     # fires span about r 2.3 (printer base) to 23.0 (arena wall)
THICK = 0.82                          # flattened across the wall, to match the 0.8 m damage box
GLOW = 0.38
HIDE = 0.001
TAU = 2 * math.pi

scn = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
scn.name = "Fire_Wall"
scn.render.fps = FPS


def mat(name, rgb):                   # deeper than waste_basket.py: at this size full glow blooms to peach in the Explorer
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*(c * 0.25 for c in rgb), 1)
    b.inputs["Roughness"].default_value = 1.0
    b.inputs["Emission Color"].default_value = (*rgb, 1)
    b.inputs["Emission Strength"].default_value = GLOW
    m.use_backface_culling = True
    return m


RED = mat("M_FireWall_Red", (0.90, 0.02, 0.0))
ORANGE = mat("M_FireWall_Orange", (1.0, 0.20, 0.0))
YELLOW = mat("M_FireWall_Yellow", (1.0, 0.66, 0.06))

bm = bmesh.new()
weights = []                          # per vertex: {bone: weight}
bones = []                            # (name, head, tail, parent)


def vert(p, w):
    weights.append(w)
    return bm.verts.new(p)


def shell(c, rings, tip, lean, m, flip, weigh, sides=4, cap=False):
    """Pointed shell: rings of (radius, height), then the tip. lean(z) shifts it along the wall."""
    made = []
    for k, (r, z) in enumerate(rings):
        made.append([vert((c[0] + lean(z) + r * math.cos(TAU * (i + 0.5 * (k % 2)) / sides),
                           c[1] + THICK * r * math.sin(TAU * (i + 0.5 * (k % 2)) / sides), z), weigh(z))
                     for i in range(sides)])
    faces = []
    for k, (a, b) in enumerate(zip(made, made[1:])):
        for i in range(sides):        # rings are turned half a side, so the sides are triangles
            j = (i + 1) % sides
            if k % 2 == 0:
                faces += [(a[i], a[j], b[i]), (a[j], b[j], b[i])]
            else:
                faces += [(a[i], b[j], b[i]), (a[i], a[j], b[j])]
    t = vert((c[0] + lean(tip), c[1], tip), weigh(tip))
    faces += [(made[-1][i], made[-1][(i + 1) % sides], t) for i in range(sides)]
    if cap:                           # red footprint facing up, so no floor shows between the shells from above
        faces.append(tuple(made[0][::-1]))
    for f in faces:
        bm.faces.new(f[::-1] if flip else f).material_index = m


rnd = random.Random(11)
fires = []                            # (kind, bone, seed) for the animation
for n in range(FIRES):
    x, y = FIRST + STEP * n, 0.07 * (-1) ** n
    s = (1.0, 0.84, 1.14, 0.92, 1.06, 0.82, 1.12, 0.95, 1.04)[n]
    side = 1 if n % 2 else -1
    base, tipb = "Fire%d" % n, "Fire%d_Tip" % n
    top = 3.0 * s
    bones.append((base, (x, y, 0), (x, y, 0.40 * top), None))
    bones.append((tipb, (x, y, 0.40 * top), (x, y, top), base))

    def bend(z, side=side, top=top):  # S-curve, the point curling over
        u = z / top
        return side * (0.28 * u ** 3 - 0.16 * math.sin(math.pi * u))

    def weigh(z, base=base, tipb=tipb, top=top):
        u = min(1.0, max(0.0, (z / top - 0.12) / 0.5))
        return {base: 1 - u, tipb: u}

    shell((x, y), ((0.72, 0.05), (0.74, 0.60 * s), (0.42, 1.55 * s)), top, bend, 0, True, weigh, cap=True)
    shell((x, y), ((0.40, 0.0), (0.54, 0.53 * s), (0.28, 1.20 * s)), 2.2 * s, bend, 1, True, weigh)
    shell((x, y), ((0.27, 0.0), (0.37, 0.46 * s)), 1.5 * s, bend, 2, False, weigh)
    fires += [("base", base, n), ("tip", tipb, n)]

    for q, d in (("A", -1), ("B", 1)):
        lick = "Lick%d%s" % (n, q)
        lx, ly = x + d * 0.84, y - d * 0.16
        h = rnd.uniform(1.3, 1.75)
        bones.append((lick, (lx, ly, 0), (lx, ly, h), None))
        lean = lambda z, d=d, h=h: d * 0.22 * (z / h) ** 2
        only = lambda z, b=lick: {b: 1.0}
        shell((lx, ly), ((0.49, 0.04), (0.50, 0.40)), h, lean, 0, True, only, 3, True)
        shell((lx, ly), ((0.26, 0.0), (0.31, 0.32)), h * 0.66, lean, 1 + (n + (d > 0)) % 2, False, only, 3)
        fires.append(("lick", lick, n * 2 + (d > 0)))

    if n % 2 == 0:                    # a flamelet that breaks off the point, rises and shrinks away
        puff = "Puff%d" % n
        px, pz = x + bend(top), top - 0.25
        bones.append((puff, (px, y, pz), (px, y, pz + 0.3), None))
        w = {puff: 1.0}
        ring = [vert((px + 0.26 * math.cos(TAU * i / 3), y + 0.26 * math.sin(TAU * i / 3), pz), w) for i in range(3)]
        up, dn = vert((px, y, pz + 0.55), w), vert((px, y, pz - 0.2), w)
        for i in range(3):
            j = (i + 1) % 3
            bm.faces.new((ring[i], ring[j], up)).material_index = 1
            bm.faces.new((ring[j], ring[i], dn)).material_index = 1
        fires.append(("puff", puff, n))

# ------------------------------------------------------------------ mesh + skeleton
me = bpy.data.meshes.new("Fire_Wall")
bm.to_mesh(me)
bm.free()
for m in (RED, ORANGE, YELLOW):
    me.materials.append(m)
wall = bpy.data.objects.new("Fire_Wall", me)
scn.collection.objects.link(wall)
arm = bpy.data.objects.new("Fire_Rig", bpy.data.armatures.new("Fire_Rig"))
scn.collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='EDIT')
for name, head, tail, parent in bones:
    b = arm.data.edit_bones.new(name)
    b.head, b.tail, b.roll = head, tail, 0
    if parent:
        b.parent = arm.data.edit_bones[parent]
bpy.ops.object.mode_set(mode='OBJECT')
for name, *_ in bones:
    wall.vertex_groups.new(name=name)
for i, w in enumerate(weights):
    for name, v in w.items():
        if v > 0:
            wall.vertex_groups[name].add([i], v, 'REPLACE')
wall.parent = arm
wall.modifiers.new("Rig", 'ARMATURE').object = arm


# ------------------------------------------------------------------ animation
def wave(t, *terms):
    """Sum of (amplitude, whole cycles per loop, phase): seamless over t = 0..1."""
    return sum(a * math.sin(TAU * (c * t + p)) for a, c, p in terms)


def pose(kind, seed, t):
    """(location, rotation about the across-wall axis, scale); bone axes: X along the wall, Y up, Z across."""
    p = (seed * 0.381966) % 1.0
    if kind == "base":                # squash and stretch, keeping the volume
        h = 1 + wave(t, (0.13, 2, p), (0.07, 3, p * 1.7), (0.04, 7, p * 2.9))
        w = 1 - 0.55 * (h - 1)
        return (0, 0, 0), wave(t, (0.06, 2, p + 0.3)), (w, h, w)
    if kind == "tip":                 # the point whips from side to side, behind the base
        h = 1 + wave(t, (0.16, 4, p + 0.2))
        return (0, 0, 0), wave(t, (0.20, 2, p + 0.12), (0.12, 4, p * 1.3)), (1 - 0.2 * (h - 1), h, 1 - 0.2 * (h - 1))
    if kind == "lick":
        h = 1 + wave(t, (0.26, 3, p), (0.12, 5, p * 2.1))
        w = 1 - 0.35 * (h - 1)
        return (0, 0, 0), wave(t, (0.16, 3, p + 0.25)), (w, h, w)
    u = (2 * t + p) % 1.0             # puff: two flights per loop
    s = max(HIDE, min(1.0, u * 5) * (1 - u) ** 0.8) if u < 0.97 else HIDE
    return (0.14 * math.sin(TAU * 1.0 * u + seed), 1.05 * u - 0.15, 0), 0.5 * math.sin(TAU * u), (s, s * 1.15, s)


ad = arm.animation_data_create()
act = bpy.data.actions.new("Burn")
ad.action = act
for pb in arm.pose.bones:
    pb.rotation_mode = 'QUATERNION'
for f in range(0, LOOP + 1, 2):
    for kind, name, seed in fires:
        pb = arm.pose.bones[name]
        loc, rot, s = pose(kind, seed, f / LOOP)
        pb.location, pb.scale = loc, s
        pb.rotation_quaternion = Matrix.Rotation(rot, 3, 'Z').to_quaternion()
        for path in ("location", "rotation_quaternion", "scale"):
            pb.keyframe_insert(path, frame=f)
slot = ad.action_slot
ad.action = None
tr = ad.nla_tracks.new()
tr.name = "Burn"
tr.strips.new("Burn", 0, act).action_slot = slot

# ------------------------------------------------------------------ save + export
scn.frame_start, scn.frame_end = 0, LOOP
scn.frame_set(0)
bpy.ops.wm.save_as_mainfile(filepath=ROOT + "blender/fire_wall.blend")
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_apply=False, export_animations=True,
                          export_animation_mode='NLA_TRACKS', export_force_sampling=True, export_frame_step=2,
                          export_frame_range=False, export_optimize_animation_size=True, export_lights=False,
                          export_cameras=False, export_texcoords=False)
print("TRIS", sum(len(p.vertices) - 2 for p in me.polygons), "BONES", len(bones), "KB", os.path.getsize(OUT) // 1024)

# ------------------------------------------------------------------ previews (only with FW_PREVIEW=folder)
if os.environ.get("FW_PREVIEW"):
    P = os.environ["FW_PREVIEW"].replace("\\", "/") + "/"
    w = bpy.data.worlds.new("W")
    scn.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.5, 0.55, 0.62, 1)
    fl = bpy.data.meshes.new("Floor")
    fl.from_pydata([(-4, -14, 0), (28, -14, 0), (28, 14, 0), (-4, 14, 0)], [], [(0, 1, 2, 3)])
    fl.materials.append(mat("M_Floor", (0.10, 0.10, 0.11)))
    fo = bpy.data.objects.new("Floor", fl)
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    for o in (fo, cam):
        scn.collection.objects.link(o)
    scn.camera = cam
    scn.render.engine = 'BLENDER_EEVEE'
    scn.view_settings.view_transform = 'Standard'
    scn.render.resolution_x, scn.render.resolution_y = 1000, 420

    def shot(name, frame, loc, tgt, lens=35):
        scn.frame_set(frame)
        cam.location = loc
        cam.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        cam.data.lens = lens
        scn.render.filepath = P + name + ".png"
        bpy.ops.render.render(write_still=True)

    shot("fw_side", 0, (12.7, -20, 5), (12.7, 0, 1.2))
    shot("fw_close0", 6, (9, -7, 3), (9, 0, 1.2))
    shot("fw_close1", 14, (9, -7, 3), (9, 0, 1.2))
    shot("fw_top", 22, (12.7, -13, 17), (12.7, 0, 0.5))
    shot("fw_end", 30, (0, -2.5, 3.2), (10, 0, 0.8))
