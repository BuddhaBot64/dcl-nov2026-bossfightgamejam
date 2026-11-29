# Office waste paper basket (GDD 5.4), in the printer boss's style, with everything needed to burn.
# Run headless from the project folder:
#   blender --background --factory-startup --python blender/waste_basket.py
# Writes blender/waste_basket.blend and assets/models/arena/waste_basket.glb.
#
# One model, three animation clips (pick with Animator):
#   Unlit   ordinary basket full of paper (the resting pose too, so it looks right with no Animator)
#   Ignite  1 s, play once: the paper flares up and chars
#   Burn    2 s loop: flames, embers and smoke; starts exactly where Ignite ends
# The fire stays inside the basket's footprint. Origin at bottom centre, front (label) -Y.
# The collider is a solid prism the shape of the basket.
import math
import os
import random

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))).replace("\\", "/") + "/"
OUT = ROOT + "assets/models/arena/waste_basket.glb"
FPS = 24
SIDES = 8
R0, R1, H = 0.185, 0.245, 0.60        # bottom radius, top radius, height
FILL_Z = 0.50                         # top of the paper inside
HIDE = 0.001                          # scale of a hidden part

scn = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
scn.name = "Waste_Basket"
scn.render.fps = FPS
scn.unit_settings.system = 'METRIC'


# ------------------------------------------------------------------ materials (printer palette)
def mat(name, rgb, rough=0.65, glow=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1) if not glow else (*(c * 0.25 for c in rgb), 1)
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
PAPER = mat("M_Printer_Paper", (1.0, 1.0, 1.0), 0.9)
SMOKE = mat("M_Fire_Smoke", (0.16, 0.16, 0.17), 1.0)
SMOKE.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.45
SMOKE.surface_render_method = 'BLENDED'
RED = mat("M_Fire_Red", (0.95, 0.10, 0.01), 1.0, 1.0)
ORANGE = mat("M_Fire_Orange", (1.0, 0.32, 0.02), 1.0, 1.0)
YELLOW = mat("M_Fire_Yellow", (1.0, 0.75, 0.12), 1.0, 1.0)


# ------------------------------------------------------------------ mesh helpers
def obj(name, bm, mats, loc=(0, 0, 0)):
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    o = bpy.data.objects.new(name, me)
    scn.collection.objects.link(o)
    o.location = loc
    return o


def ring(bm, r, z, n=SIDES, cx=0.0, cy=0.0, phase=0.5):
    return [bm.verts.new((cx + r * math.cos(2 * math.pi * (k + phase) / n), cy + r * math.sin(2 * math.pi * (k + phase) / n), z))
            for k in range(n)]


def band(bm, a, b, m):
    """Quads between two rings, facing outwards when b is above a."""
    n = len(a)
    for k in range(n):
        bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k])).material_index = m


def radius(z):
    return R0 + (R1 - R0) * z / H


def wall_quad(bm, k, z0, z1, wf, out, m):
    """Flat plate lying on side k of the basket."""
    a0, a1 = (2 * math.pi * (k + q) / SIDES for q in (0.5, 1.5))
    pts = []
    for z, flip in ((z0, False), (z1, True)):
        r = radius(z) + out
        p, q = (Vector((r * math.cos(a), r * math.sin(a), z)) for a in (a0, a1))
        mid = (p + q) / 2
        e = [mid + (p - mid) * wf, mid + (q - mid) * wf]
        pts += e[::-1] if flip else e
    bm.faces.new([bm.verts.new(p) for p in pts]).material_index = m


def ball(bm, c, r, m, seed, rough=0.35):
    tb = bmesh.new()
    bmesh.ops.create_icosphere(tb, subdivisions=1, radius=r)
    for v in tb.verts:
        v.co = v.co * (1 + rough * noise.noise(v.co * 14 + Vector((seed * 5.1, 0, 0)))) + Vector(c)
    for f in tb.faces:
        f.material_index = m
    me = bpy.data.meshes.new("tmp")
    tb.to_mesh(me)
    tb.free()
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)


def sheet(bm, c, yaw, tilt, m, w=0.15, d=0.20):
    """Paper sheet poking out of the basket, bent once, visible from both sides."""
    mx = Matrix.Translation(c) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Rotation(tilt, 4, 'X')
    rows = [[mx @ Vector((x, y, z)) for x in (-w / 2, w / 2)] for y, z in ((-d / 2, 0), (0.02, 0.0), (d / 2, 0.035))]
    for a, b in zip(rows, rows[1:]):
        q = (a[0], a[1], b[1], b[0])
        for pts in (q, q[::-1]):
            bm.faces.new([bm.verts.new(p) for p in pts]).material_index = m


# ------------------------------------------------------------------ the basket
bm = bmesh.new()
# mats: 0 body, 1 base, 2 dark, 3 blue, 4 paper
foot0, foot1 = ring(bm, R0 + 0.022, 0.0), ring(bm, R0 + 0.022, 0.055)
foot2 = ring(bm, R0 + 0.006, 0.07)
band(bm, foot0, foot1, 1)
band(bm, foot1, foot2, 1)
band(bm, ring(bm, radius(0.07), 0.07), ring(bm, radius(H - 0.075), H - 0.075), 0)
band(bm, ring(bm, radius(H - 0.075) + 0.012, H - 0.085), ring(bm, radius(H - 0.05) + 0.012, H - 0.05), 3)
rim = [ring(bm, radius(H - 0.05) + 0.004, H - 0.05), ring(bm, R1 + 0.024, H - 0.04), ring(bm, R1 + 0.024, H - 0.012),
       ring(bm, R1 + 0.012, H), ring(bm, R1 - 0.012, H)]
for a, b in zip(rim, rim[1:]):
    band(bm, a, b, 2)
band(bm, rim[-1], ring(bm, radius(FILL_Z) - 0.018, FILL_Z - 0.06), 2)          # inside wall, seen from above
FRONT = 5                                                                    # side facing -Y: the label
for k in range(SIDES):
    if k != FRONT:
        wall_quad(bm, k, 0.15, 0.40, 0.26, 0.004, 2)                          # vent slots, like the printer's back
wall_quad(bm, FRONT, 0.17, 0.38, 0.86, 0.004, 3)
wall_quad(bm, FRONT, 0.195, 0.355, 0.70, 0.007, 4)
for z in (0.235, 0.275, 0.315):
    wall_quad(bm, FRONT, z - 0.008, z + 0.008, 0.50, 0.010, 2)                # printed lines
obj("Basket_Shell", bm, [BODY, BASE, DARK, BLUE, PAPER])

# Fresh paper filling it
bm = bmesh.new()
for k, c in enumerate(((-0.075, -0.08, 0.51), (0.085, -0.06, 0.52), (0.05, 0.085, 0.51), (-0.085, 0.06, 0.52))):
    ball(bm, c, 0.095, 0, k)
sheet(bm, (0.13, -0.02, 0.61), 1.2, 1.05, 0)
sheet(bm, (-0.10, 0.10, 0.60), 0.5, 0.95, 0)
under = ring(bm, radius(FILL_Z) - 0.02, FILL_Z - 0.04)
bm.faces.new(under).material_index = 0
PAPER_Z = FILL_Z - 0.04              # it shrinks towards this height, inside the basket
bmesh.ops.translate(bm, verts=bm.verts[:], vec=(0, 0, -PAPER_Z))
paper = obj("Basket_Paper", bm, [PAPER], (0, 0, PAPER_Z))

# Charred contents with glowing embers, and soot over the top of the shell
bm = bmesh.new()
glow = ring(bm, radius(FILL_Z) - 0.02, FILL_Z - 0.04)                         # heap of embers, black in the hollows
mid = bm.verts.new((0, 0, FILL_Z))
for k in range(SIDES):
    bm.faces.new((glow[k], glow[(k + 1) % SIDES], mid)).material_index = 1 + k % 2
for k, c in enumerate(((-0.10, -0.08, 0.475), (0.12, -0.03, 0.475), (-0.01, 0.12, 0.475))):
    ball(bm, c, 0.06, 0, k + 20, 0.6)
lo, hi = [], []
rnd = random.Random(5)
for k in range(SIDES * 2):                                                   # ragged soot skirt
    a = 2 * math.pi * (k / 2 + 0.5) / SIDES
    flat = 1.0 if k % 2 == 0 else math.cos(math.pi / SIDES)
    z = H - 0.085 - (rnd.uniform(0.13, 0.22) if k % 2 else rnd.uniform(0.02, 0.07))
    r = (radius(z) + 0.0095) * flat
    lo.append(bm.verts.new((r * math.cos(a), r * math.sin(a), z)))
    r = (radius(H - 0.085) + 0.0095) * flat
    hi.append(bm.verts.new((r * math.cos(a), r * math.sin(a), H - 0.085)))
band(bm, lo, hi, 0)
soot = [ring(bm, radius(H - 0.085) + 0.016, H - 0.087), ring(bm, R1 + 0.028, H - 0.042), ring(bm, R1 + 0.028, H - 0.012),
        ring(bm, R1 + 0.014, H + 0.003), ring(bm, R1 - 0.016, H + 0.003)]
for a, b in zip(soot, soot[1:]):
    band(bm, a, b, 0)
band(bm, soot[-1], ring(bm, radius(FILL_Z) - 0.022, FILL_Z - 0.04), 2)        # inside wall lit by the fire
char = obj("Basket_Charred", bm, [BLACK, ORANGE, RED])


# ------------------------------------------------------------------ fire
def tongue(bm, cx, cy, z0, w, h, lean, seed, sides=4):
    """One faceted flame: narrow foot, belly, point leaning away from the middle."""
    rnd = random.Random(seed)
    d = Vector((cx, cy, 0)).normalized() if (cx or cy) else Vector((0.3, 0.2, 0))
    rings = []
    for t, f in ((0.0, 0.70), (0.24, 1.05), (0.62, 0.62)):
        off = d * lean * (t ** 1.5) * h + Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), 0)) * 0.10 * w * t
        rings.append(ring(bm, w * f, z0 + h * t, sides, cx + off.x, cy + off.y, 0.35 * t + seed * 0.37))
    for a, b in zip(rings, rings[1:]):
        band(bm, a, b, 0)
    tip = bm.verts.new((cx + d.x * lean * h + 0.02, cy + d.y * lean * h, z0 + h))
    for k in range(sides):
        bm.faces.new((rings[-1][k], rings[-1][(k + 1) % sides], tip))


FIRE_Z = FILL_Z - 0.03                # flames grow from here, so scaling keeps their feet in the basket
fire = {}
bm = bmesh.new()
for k in range(4):
    a = math.radians(20 + 90 * k)
    tongue(bm, 0.145 * math.cos(a), 0.145 * math.sin(a), 0, 0.068, (0.34, 0.27, 0.36, 0.30)[k], 0.10, k + 1)
fire["Flame_Red"] = obj("Flame_Red", bm, [RED], (0, 0, FIRE_Z))
bm = bmesh.new()
for k in range(3):
    a = math.radians(65 + 120 * k)
    tongue(bm, 0.095 * math.cos(a), 0.095 * math.sin(a), 0, 0.080, (0.46, 0.38, 0.42)[k], 0.04, k + 11)
fire["Flame_Orange"] = obj("Flame_Orange", bm, [ORANGE], (0, 0, FIRE_Z))
bm = bmesh.new()
tongue(bm, 0, 0, 0, 0.085, 0.56, 0.05, 21, 5)
fire["Flame_Core"] = obj("Flame_Core", bm, [YELLOW], (0, 0, FIRE_Z))

embers = []
for k in range(4):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=3, radius1=0.018, radius2=0.0, depth=0.03)
    embers.append(obj("Ember_%d" % (k + 1), bm, [YELLOW if k % 2 else ORANGE], (0, 0, FIRE_Z)))
puffs = []
for k in range(3):
    bm = bmesh.new()
    ball(bm, (0, 0, 0), 0.10, 0, k + 40, 0.5)
    puffs.append(obj("Smoke_%d" % (k + 1), bm, [SMOKE], (0, 0, FIRE_Z)))

# ------------------------------------------------------------------ collider
bm = bmesh.new()
a, b = ring(bm, R0 + 0.03, 0.0, 8), ring(bm, R1 + 0.024, H, 8)
band(bm, a, b, 0)
bm.faces.new(b)
bm.faces.new(a[::-1])
collider = obj("Waste_Basket_collider", bm, [])
collider.hide_render = True
collider.display_type = 'WIRE'

# ------------------------------------------------------------------ animation
# Every clip keys every moving part, so switching clips never leaves one in the wrong state.
IGNITE, BURN = FPS, 2 * FPS
MOVING = [paper, char] + list(fire.values()) + embers + puffs
TAU = 2 * math.pi


def wave(t, *terms):
    """Sum of (amplitude, whole cycles per loop, phase): seamless over t = 0..1."""
    return sum(a * math.sin(TAU * (c * t + p)) for a, c, p in terms)


def burning(o, t):
    """(location, yaw, scale) of a part at t (0..1) of the Burn loop."""
    n = o.name
    if n == "Basket_Paper":
        return (0, 0, PAPER_Z), 0.0, (HIDE,) * 3
    if n == "Basket_Charred":
        return (0, 0, 0), 0.0, (1, 1, 1)
    if n.startswith("Flame"):
        p = {"Flame_Red": 0.0, "Flame_Orange": 0.31, "Flame_Core": 0.63}[n]
        z = 1 + wave(t, (0.13, 3, p), (0.08, 5, p * 1.7), (0.05, 8, p * 2.3))
        w = 1 - 0.35 * (z - 1) + wave(t, (0.04, 4, p))
        x, y = wave(t, (0.010, 2, p), (0.006, 5, p)), wave(t, (0.010, 3, p + 0.2))
        return (x, y, FIRE_Z), wave(t, (0.22, 1, p), (0.12, 3, p)), (w, w, z)
    k = int(n[-1]) - 1
    if n.startswith("Ember"):                           # two flights each per loop
        u = (2 * t + k * 0.29) % 1.0
        a = k * 2.1 + 1.6 * u
        r = 0.05 + 0.10 * u
        s = max(HIDE, min(1.0, u * 8) * (1 - u) ** 0.7)
        return (r * math.cos(a), r * math.sin(a), FIRE_Z + 0.15 + 0.75 * u), 6 * u, (s, s, s)
    u = (t + k / 3) % 1.0                               # smoke: one slow rise per loop
    a = k * 2.4 + 0.6 * u
    r = 0.03 + 0.07 * u
    s = max(HIDE, math.sin(math.pi * min(1.0, u * 1.02)) ** 0.8 * (0.55 + 0.45 * u)) if 0 < u < 0.98 else HIDE
    return (r * math.cos(a), r * math.sin(a), FIRE_Z + 0.38 + 0.62 * u), 1.2 * u, (s, s, s)


def unlit(o, t):
    loc = burning(o, 0)[0]
    s = 1.0 if o is paper else HIDE
    return loc, 0.0, (s, s, s)


def ignite(o, t):
    """From Unlit to the first frame of Burn, with a flare on the way."""
    loc, yaw, s1 = burning(o, 0)
    if o is paper:
        s = max(HIDE, 1 - max(0.0, (t - 0.25) / 0.35))
        w = 1.0 if s > HIDE else HIDE
        return (0, 0, PAPER_Z), 0.0, (w, w, s)
    if o is char:
        s = 1.0 if t >= 0.3 else HIDE                   # swaps in behind the flare
        return (0, 0, 0), 0.0, (s, s, s)
    if o.name.startswith("Flame"):
        start = {"Flame_Core": 0.0, "Flame_Orange": 0.08, "Flame_Red": 0.16}[o.name]
        u = max(0.0, min(1.0, (t - start) / (1 - start)))
        grow = u * u * (3 - 2 * u) if u >= 1 else min(1.0, u / 0.35)
        flare = 1 + 0.35 * math.sin(math.pi * min(1.0, max(0.0, (u - 0.1) / 0.9)))
        w = 1 + 0.12 * (flare - 1)
        g = max(HIDE, grow)
        return loc, yaw, (max(HIDE, s1[0] * g * w), max(HIDE, s1[1] * g * w), max(HIDE, s1[2] * g * flare))
    u = max(0.0, (t - 0.6) / 0.4)
    return loc, yaw, tuple(max(HIDE, c * u) for c in s1)


CLIPS = (("Unlit", unlit, 2), ("Ignite", ignite, IGNITE), ("Burn", burning, BURN))
for o in MOVING:
    o.rotation_mode = 'QUATERNION'
    ad = o.animation_data_create()
    strips = []
    for name, fn, length in CLIPS:
        act = bpy.data.actions.new("%s_%s" % (name, o.name))
        ad.action = act
        for f in range(length + 1):
            loc, yaw, s = fn(o, f / length)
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
        tr.mute = name != "Unlit"                       # the .blend opens unlit
    loc, yaw, s = unlit(o, 0)
    o.location, o.scale = loc, s
    o.rotation_quaternion = (1, 0, 0, 0)

# ------------------------------------------------------------------ save + export
scn.frame_start, scn.frame_end = 0, BURN
scn.frame_set(0)
bpy.ops.wm.save_as_mainfile(filepath=ROOT + "blender/waste_basket.blend")
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_apply=False, export_animations=True,
                          export_animation_mode='NLA_TRACKS', export_force_sampling=True, export_frame_range=False,
                          export_optimize_animation_size=True, export_optimize_animation_keep_anim_object=True, export_lights=False, export_cameras=False)
print("TRIS", {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in scn.objects if o.type == 'MESH'},
      "TOTAL", sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in scn.objects if o.type == 'MESH' and o is not collider))

# ------------------------------------------------------------------ previews (only with WB_PREVIEW=folder)
if os.environ.get("WB_PREVIEW"):
    P = os.environ["WB_PREVIEW"].replace("\\", "/") + "/"
    w = bpy.data.worlds.new("W")
    scn.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.75, 0.82, 0.95, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.6
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", 'SUN'))
    sun.data.energy = 2.2
    sun.rotation_euler = (math.radians(35), math.radians(15), math.radians(-30))
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=4)
    obj("Floor", bm, [mat("M_Floor", (0.25, 0.25, 0.26))])
    for o in (sun, cam):
        scn.collection.objects.link(o)
    scn.camera = cam
    scn.render.engine = 'BLENDER_EEVEE'
    scn.view_settings.view_transform = 'Standard'
    scn.render.resolution_x, scn.render.resolution_y = 460, 620

    def shot(name, clip, frame, loc=(0.55, -1.9, 1.35), tgt=(0, 0, 0.50)):
        for o in MOVING:
            for tr in o.animation_data.nla_tracks:
                tr.mute = tr.name != clip
        scn.frame_set(frame)
        cam.location = loc
        cam.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        cam.data.lens = 50
        scn.render.filepath = P + name + ".png"
        bpy.ops.render.render(write_still=True)

    shot("wb_0", "Unlit", 0)
    for k, f in enumerate((4, 9, 15)):
        shot("wb_%d" % (k + 1), "Ignite", f)
    for k, f in enumerate((2, 18, 36)):
        shot("wb_%d" % (k + 4), "Burn", f)
    shot("wb_7", "Burn", 30, (0.2, -1.3, 2.6), (0, 0, 0.5))
