# The participation station (GDD 13.2): the printer's little sibling with a big red button.
# Run headless from the project folder:
#   blender --background --factory-startup --python blender/participation_station.py
# Writes blender/participation_station.blend and assets/models/lounge/participation_station.glb.
#
# Front (the side players stand on) -Y = DCL +Z. Origin at bottom centre.
# Clips, one at a time with Animator:
#   Ready    2 s loop: the button breathes, its ring pulses
#   Press    1.2 s, play once: the button slams down, the ring bursts, the slip prints out, the beacon spins up
#   Joined   2 s loop: button down and lit, slip out, beacon turning; starts where Press ends
#   Release  0.8 s, play once: back to Ready
# The screen is blank: code writes on it (SCREEN_* below).
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))).replace("\\", "/") + "/"
OUT = ROOT + "assets/models/lounge/participation_station.glb"
FPS = 24
HIDE = 0.001
scn = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
scn.render.fps = FPS
scn.unit_settings.system = 'METRIC'


def mat(name, rgb, rough=0.65, glow=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*(c * (0.5 if glow else 1) for c in rgb), 1)
    b.inputs["Roughness"].default_value = rough
    if glow:
        b.inputs["Emission Color"].default_value = (*rgb, 1)
        b.inputs["Emission Strength"].default_value = glow
    m.use_backface_culling = True
    return m


BODY = mat("M_Printer_Body", (0.93, 0.90, 0.82))
BASE = mat("M_Printer_Base", (0.28, 0.30, 0.35))
DARK = mat("M_Printer_Dark", (0.16, 0.17, 0.20))
BLACK = mat("M_Printer_Black", (0.04, 0.04, 0.05), 0.8)
BLUE = mat("M_Printer_Blue", (0.18, 0.48, 0.95))
ORANGE = mat("M_Printer_Orange", (1.0, 0.55, 0.12))
PAPER = mat("M_Printer_Paper", (1, 1, 1), 0.9)
BUTTON = mat("M_Station_Button", (0.85, 0.03, 0.02), 0.3, 0.12)
LIT = mat("M_Station_Button_Lit", (1.0, 0.06, 0.02), 0.4, 0.3)
RING = mat("M_Station_Ring", (1.0, 0.55, 0.06), 0.6, 0.25)
SCREEN = mat("M_Station_Screen", (0.02, 0.07, 0.10), 0.3, 0.1)
GREEN = mat("M_Printer_Light_Green", (0.2, 1.0, 0.35), 0.4, 0.6)
MATS = [BODY, BASE, DARK, BLACK, BLUE, ORANGE, PAPER, BUTTON, LIT, RING, SCREEN, GREEN]
IDX = {m: k for k, m in enumerate(MATS)}


def absorb(bm, tb, m, local):
    tb.transform(local)
    for f in tb.faces:
        f.material_index = IDX[m]
    me = bpy.data.meshes.new("tmp")
    tb.to_mesh(me)
    tb.free()
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)


def box(bm, m, size, c, bevel=0.02, tilt=0.0):
    tb = bmesh.new()
    bmesh.ops.create_cube(tb, size=1.0)
    bmesh.ops.scale(tb, vec=size, verts=tb.verts[:])
    if bevel:
        bmesh.ops.bevel(tb, geom=tb.edges[:], offset=min(bevel, min(size) * 0.3), segments=1, affect='EDGES', profile=0.5)
    absorb(bm, tb, m, Matrix.Translation(c) @ Matrix.Rotation(math.radians(tilt), 4, 'X'))


def cone(bm, m, r, r2, z, h, seg=16, mx=Matrix.Identity(4), cap=True):
    tb = bmesh.new()
    bmesh.ops.create_cone(tb, cap_ends=cap, segments=seg, radius1=r, radius2=r2, depth=h)
    absorb(bm, tb, m, mx @ Matrix.Translation((0, 0, z + h / 2)))


def wedge(bm, m, w, pts):
    """Prism across X from a side profile of (y, z), listed anticlockwise seen from +X."""
    a = [bm.verts.new((w / 2, y, z)) for y, z in pts]
    b = [bm.verts.new((-w / 2, y, z)) for y, z in pts]
    n = len(pts)
    fs = [bm.faces.new(a), bm.faces.new(b[::-1])] + [bm.faces.new((a[k], b[k], b[(k + 1) % n], a[(k + 1) % n])) for k in range(n)]
    for f in fs:
        f.material_index = IDX[m]


def obj(name, bm, loc=(0, 0, 0), parent=None, tilt=0.0):
    bm.normal_update()
    used = sorted({f.material_index for f in bm.faces})
    for f in bm.faces:
        f.material_index = used.index(f.material_index)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for k in used:
        me.materials.append(MATS[k])
    o = bpy.data.objects.new(name, me)
    scn.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (math.radians(tilt), 0, 0)
    o.parent = parent
    return o


# ------------------------------------------------------------------ the machine
bm = bmesh.new()
box(bm, BASE, (2.2, 1.35, 0.16), (0, 0, 0.18))
for x in (-0.9, 0.9):
    for y in (-0.48, 0.48):
        cone(bm, BLACK, 0.08, 0.08, -0.06, 0.12, 8, Matrix.Translation((x, y, 0.08)) @ Matrix.Rotation(math.pi / 2, 4, 'Y'))
box(bm, BODY, (2.0, 1.2, 0.55), (0, 0, 0.53), 0.03)
box(bm, BLUE, (2.06, 1.26, 0.06), (0, 0, 0.66), 0.01)
# paper tray, like the printer's
box(bm, BODY, (1.1, 0.08, 0.26), (-0.35, -0.62, 0.43))
box(bm, BLUE, (0.45, 0.07, 0.06), (-0.35, -0.67, 0.47), 0.012)
box(bm, PAPER, (0.16, 0.02, 0.09), (0.06, -0.665, 0.46), 0)
# slip printer
box(bm, DARK, (0.62, 0.06, 0.26), (0.62, -0.61, 0.43))
box(bm, BLACK, (0.46, 0.03, 0.06), (0.62, -0.635, 0.50), 0)
# toner door and vents on the sides
box(bm, ORANGE, (0.04, 0.6, 0.34), (1.015, 0.1, 0.45), 0.012)
box(bm, DARK, (0.04, 0.06, 0.16), (1.045, 0.28, 0.45), 0.01)
for k in range(3):
    box(bm, DARK, (0.03, 0.6, 0.05), (-1.01, 0.1, 0.34 + k * 0.11), 0.008)
    box(bm, DARK, (1.0, 0.03, 0.05), (0, 0.61, 0.34 + k * 0.11), 0.008)
# sloping console
TILT = 22
wedge(bm, DARK, 1.96, [(-0.58, 0.80), (0.58, 0.80), (0.58, 1.24), (0.34, 1.24), (-0.58, 0.87)])
SLOPE = math.atan2(1.24 - 0.87, 0.92)
top = Matrix.Translation((0, -0.12, 1.055)) @ Matrix.Rotation(SLOPE, 4, 'X')
face = Matrix.Translation((0, -0.12, 1.055))
for k, m in enumerate((BLUE, ORANGE, PAPER)):          # ordinary buttons either side, for scale
    for s in (-1, 1):
        tb = bmesh.new()
        bmesh.ops.create_cube(tb, size=1.0)
        bmesh.ops.scale(tb, vec=(0.17, 0.12, 0.06), verts=tb.verts[:])
        absorb(bm, tb, m, top @ Matrix.Translation((s * 0.80, -0.22 + 0.22 * k, 0.02)))
cone(bm, BASE, 0.56, 0.52, -0.01, 0.06, 20, top)
cone(bm, BLACK, 0.40, 0.40, 0.05, 0.05, 20, top, cap=False)
for k in range(20):                                    # hazard stripes round the button
    a0, a1 = (2 * math.pi * (k + q) / 20 for q in (0, 1))
    pts = [(r * math.cos(a), r * math.sin(a), 0.054) for r, a in ((0.40, a0), (0.515, a0), (0.515, a1), (0.40, a1))]
    f = bm.faces.new([bm.verts.new(top @ Vector(p)) for p in pts])
    f.material_index = IDX[ORANGE if k % 2 else BLACK]
# head: neck, bezel, screen, lights (leans back like the printer's)
cone(bm, BASE, 0.13, 0.13, 1.2, 0.35, 10, Matrix.Translation((0, 0.44, 0)))
head = Matrix.Translation((0, 0.44, 1.5)) @ Matrix.Rotation(math.radians(-8), 4, 'X')
tb = bmesh.new()
box(tb, DARK, (2.0, 0.22, 0.95), (0, 0, 0.475), 0.04)
for k in range(3):
    box(tb, BASE, (1.1, 0.03, 0.06), (0, 0.12, 0.28 + k * 0.16), 0.01)
box(tb, GREEN, (0.14, 0.10, 0.07), (0.75, 0, 0.98), 0.012)
box(tb, BLUE, (0.14, 0.10, 0.07), (-0.75, 0, 0.98), 0.012)
cone(tb, BASE, 0.17, 0.15, 0.94, 0.07, 12)
SW, SH, SY, SZ = 0.90, 0.39, -0.115, 0.475
f = tb.faces.new([tb.verts.new((x, SY, SZ + z)) for x, z in ((-SW, -SH), (SW, -SH), (SW, SH), (-SW, SH))])
f.material_index = IDX[SCREEN]
tb.transform(head)
me = bpy.data.meshes.new("tmp")
tb.to_mesh(me)
tb.free()
bm.from_mesh(me)
obj("Station", bm)
sc = head @ Vector((0, SY, SZ))
print("SCREEN centre, DCL local:", (round(-sc.x, 3), round(sc.z, 3), round(-sc.y, 3)), "size", 2 * SW, 2 * SH, "leans back 8 degrees")

# ------------------------------------------------------------------ moving parts
pad = bpy.data.objects.new("Station_Pad", None)        # the console's surface: local Z = out of it
scn.collection.objects.link(pad)
pad.location = (0, -0.12, 1.055)
pad.rotation_euler = (SLOPE, 0, 0)


def dome(m, grow=0.0):
    bm = bmesh.new()
    prof = [(0.36, 0.0), (0.36, 0.10), (0.33, 0.165), (0.23, 0.215), (0.10, 0.24)]
    rings = []
    for r, z in prof:
        rings.append([bm.verts.new(((r + grow) * math.cos(2 * math.pi * k / 16), (r + grow) * math.sin(2 * math.pi * k / 16), z + grow)) for k in range(16)])
    for a, b in zip(rings, rings[1:]):
        for k in range(16):
            bm.faces.new((a[k], a[(k + 1) % 16], b[(k + 1) % 16], b[k])).material_index = IDX[m]
    bm.faces.new(rings[-1]).material_index = IDX[m]
    return bm


UP, DOWN = 0.05, -0.06
button = obj("Station_Button", dome(BUTTON), (0, 0, UP), pad)
lit = obj("Station_Button_Lit", dome(LIT, 0.004), (0, 0, 0), button)
bm = bmesh.new()                                       # flat ring that bursts outwards
for k in range(24):
    a0, a1 = (2 * math.pi * (k + q) / 24 for q in (0, 1))
    pts = [(r * math.cos(a), r * math.sin(a), 0) for r, a in ((0.375, a0), (0.40, a0), (0.40, a1), (0.375, a1))]
    bm.faces.new([bm.verts.new(p) for p in pts]).material_index = IDX[RING]
RING_Z = 0.112
ring = obj("Station_Ring", bm, (0, 0, RING_Z), pad)
SLIP = (0.62, -0.60, 0.50)                             # prints out along -Y, drooping
bm = bmesh.new()
rows = [[(x, -y, z) for x in (-0.18, 0.18)] for y, z in ((0, 0), (0.16, -0.012), (0.30, -0.055), (0.40, -0.13))]
for a, b in zip(rows, rows[1:]):
    for q in ((a[0], b[0], b[1], a[1]), (a[1], b[1], b[0], a[0])):
        bm.faces.new([bm.verts.new(p) for p in q]).material_index = IDX[PAPER]
for y, z, w in ((0.08, 0.0, 0.22), (0.16, -0.006, 0.26)):
    pts = ((-w / 2, -y - 0.022, z - 0.001), (w / 2, -y - 0.022, z - 0.001), (w / 2, -y, z + 0.003), (-w / 2, -y, z + 0.003))
    bm.faces.new([bm.verts.new(p) for p in pts]).material_index = IDX[BLUE]
slip = obj("Station_Slip", bm, SLIP)
bm = bmesh.new()                                       # beacon: dome with a light on one side
cone(bm, ORANGE, 0.13, 0.11, 0, 0.12, 10)
cone(bm, ORANGE, 0.11, 0.05, 0.12, 0.06, 10)
for a in (0, math.pi):
    tb = bmesh.new()
    bmesh.ops.create_cube(tb, size=1.0)
    bmesh.ops.scale(tb, vec=(0.06, 0.12, 0.09), verts=tb.verts[:])
    absorb(bm, tb, LIT, Matrix.Rotation(a, 4, 'Z') @ Matrix.Translation((0.105, 0, 0.065)))
beacon = obj("Station_Beacon", bm, head @ Vector((0, 0, 1.01)))
BEACON = tuple(beacon.location)

# ------------------------------------------------------------------ collider
bm = bmesh.new()
box(bm, BASE, (2.2, 1.35, 0.85), (0, 0, 0.425), 0)
wedge(bm, BASE, 2.0, [(-0.6, 0.80), (0.6, 0.80), (0.6, 1.3), (0.34, 1.3), (-0.6, 0.95)])
box(bm, BASE, (2.0, 0.34, 1.25), (0, 0.5, 1.85), 0)
box(bm, BASE, (0.74, 0.74, 0.42), (0, -0.14, 1.13), 0, math.degrees(SLOPE))
c = obj("Station_collider", bm)
c.data.materials.clear()
c.hide_render = True
c.display_type = 'WIRE'

# ------------------------------------------------------------------ animation
# Every clip keys every moving part, so switching clips never leaves one in the wrong state.
MOVING = [button, lit, ring, slip, beacon]
TAU = 2 * math.pi
IN = (SLIP[0], SLIP[1] + 0.42, SLIP[2])


def ease(u):
    u = max(0.0, min(1.0, u))
    return u * u * (3 - 2 * u)


def mix(a, b, u):
    return tuple(p + (q - p) * u for p, q in zip(a, b))


def ready(o, t):
    """(location, yaw, scale) at t seconds."""
    w = 0.5 - 0.5 * math.cos(TAU * t / 2)
    if o is button:
        return (0, 0, UP + 0.012 * w), 0, (1, 1, 1)
    if o is lit:
        return (0, 0, 0), 0, (HIDE,) * 3
    if o is ring:
        s = 1 + 0.24 * (t % 1.0)
        return (0, 0, RING_Z - 0.05), 0, (s, s, 1)
    if o is slip:
        return IN, 0, (1, HIDE, 1)
    return BEACON, 0, (1, 1, 1)


def joined(o, t):
    w = 0.5 - 0.5 * math.cos(TAU * t)
    if o is button:
        return (0, 0, DOWN + 0.004 * w), 0, (1, 1, 1)
    if o is lit:
        return (0, 0, 0), 0, (1, 1, 1)
    if o is ring:
        s = 1.22 - 0.2 * ((t * 2) % 1.0) if t < 2 else 1.22
        return (0, 0, RING_Z - 0.05), 0, (s, s, 1)
    if o is slip:
        return SLIP, 0, (1, 1, 1)
    return BEACON, TAU * 2 * t / 2, (1, 1, 1)


def press(o, t):
    u = t / 1.2
    if o is button:                                    # slam, squash, small bounce, settle
        pts = ((0, UP), (0.10, DOWN - 0.035), (0.22, DOWN - 0.035), (0.38, DOWN + 0.05), (0.52, DOWN - 0.01), (0.65, DOWN), (1.21, DOWN))
        for (t0, a), (t1, b) in zip(pts, pts[1:]):
            if t0 <= t <= t1:
                z = a + (b - a) * ease((t - t0) / (t1 - t0))
        sq = 0.10 * max(0.0, 1 - abs(t - 0.15) / 0.12)
        return (0, 0, z), 0, (1 + sq * 0.5, 1 + sq * 0.5, 1 - sq)
    if o is lit:
        on = t >= 0.10 and not (0.45 < t < 0.55 or 0.75 < t < 0.85)
        return (0, 0, 0), 0, (1, 1, 1) if on else (HIDE,) * 3
    if o is ring:
        s = 1 + 2.2 * ease((t - 0.08) / 0.45) if t < 0.55 else 1.22
        return (0, 0, RING_Z + 0.02 * (t < 0.55) - 0.05 * (t >= 0.55)), 0, (s, s, 1)
    if o is slip:                                      # prints in three jerks
        k = sum(ease((t - s) / 0.16) for s in (0.35, 0.60, 0.85)) / 3
        return mix(IN, SLIP, k), 0, (1, max(HIDE, min(1.0, k * 2)), 1)
    return BEACON, TAU * 2 * max(0.0, u) ** 2, (1 + 0.15 * math.sin(math.pi * u), 1 + 0.15 * math.sin(math.pi * u), 1 + 0.25 * math.sin(math.pi * u))


def release(o, t):
    u = ease(t / 0.8)
    a, b = joined(o, 0), ready(o, 0)
    if o is button:
        k = t / 0.8
        z = DOWN + (UP - DOWN) * (1 - (1 - min(1, k * 2)) ** 2) + 0.03 * math.sin(math.pi * k) * (k < 1)
        return (0, 0, z), 0, (1, 1, 1)
    if o is lit:
        return a[0], 0, b[2] if t > 0.15 else a[2]
    if o is beacon:
        return BEACON, TAU * u, (1, 1, 1)
    return mix(a[0], b[0], u), 0, mix(a[2], b[2], u)


CLIPS = (("Ready", ready, 2.0), ("Press", press, 1.2), ("Joined", joined, 2.0), ("Release", release, 0.8))
for o in MOVING:
    o.rotation_mode = 'QUATERNION'
    ad = o.animation_data_create()
    strips = []
    for name, fn, secs in CLIPS:
        act = bpy.data.actions.new("%s_%s" % (name, o.name))
        ad.action = act
        n = round(secs * FPS)
        for f in range(n + 1):
            loc, yaw, s = fn(o, f / n * secs)
            o.location = loc
            o.rotation_quaternion = Matrix.Rotation(yaw, 3, 'Z').to_quaternion()
            o.scale = s
            for path in ("location", "rotation_quaternion", "scale"):
                o.keyframe_insert(path, frame=f)
        strips.append((name, act, ad.action_slot))
        ad.action = None
    for name, act, sl in strips:
        tr = ad.nla_tracks.new()
        tr.name = name
        st = tr.strips.new(name, 0, act)
        st.action_slot = sl
        tr.mute = name != "Ready"
    loc, yaw, s = ready(o, 0)
    o.location, o.scale = loc, s
    o.rotation_quaternion = (1, 0, 0, 0)

scn.frame_start, scn.frame_end = 0, 2 * FPS
scn.frame_set(0)
bpy.ops.wm.save_as_mainfile(filepath=ROOT + "blender/participation_station.blend")
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_apply=False, export_animations=True,
                          export_animation_mode='NLA_TRACKS', export_force_sampling=True, export_frame_range=False,
                          export_optimize_animation_size=True, export_optimize_animation_keep_anim_object=True,
                          export_lights=False, export_cameras=False, export_texcoords=False)
print("TRIS", {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in scn.objects if o.type == 'MESH'})

# ------------------------------------------------------------------ previews (only with STATION_PREVIEW=folder)
if os.environ.get("STATION_PREVIEW"):
    P = os.environ["STATION_PREVIEW"].replace("\\", "/") + "/"
    w = bpy.data.worlds.new("W")
    scn.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.75, 0.82, 0.95, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.7
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", 'SUN'))
    sun.data.energy = 2
    sun.rotation_euler = (math.radians(35), math.radians(15), math.radians(-30))
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    for o in (sun, cam):
        scn.collection.objects.link(o)
    scn.camera = cam
    scn.render.engine = 'BLENDER_EEVEE'
    scn.view_settings.view_transform = 'Standard'
    scn.render.resolution_x, scn.render.resolution_y = 640, 560
    for name, clip, frame in (("st_ready", "Ready", 12), ("st_press", "Press", 5), ("st_press2", "Press", 10), ("st_joined", "Joined", 12)):
        for o in MOVING:
            for tr in o.animation_data.nla_tracks:
                tr.mute = tr.name != clip
        scn.frame_set(frame)
        cam.location = (1.6, -4.0, 2.6)
        cam.rotation_euler = (Vector((0, 0, 1.15)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        cam.data.lens = 42
        scn.render.filepath = P + name + ".png"
        bpy.ops.render.render(write_still=True)
