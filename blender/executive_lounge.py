# The Executive Lounge (GDD 2.2): where management has a drink and watches the employees.
# Run headless from the project folder:
#   blender --background --factory-startup --python blender/executive_lounge.py
# Writes blender/executive_lounge.blend and assets/models/lounge/executive_lounge.glb.
#
# Modelled in Decentraland directions: X = east, Y = north, Z up, origin = arena centre at the lounge's
# floor height. Place it there yawed 180 degrees (glTF import turns it round), like the arena models.
# Spawn looks south from the north end: the conference side and office are on +X (left), the bar on -X (right).
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))).replace("\\", "/") + "/"
OUT = ROOT + "assets/models/lounge/executive_lounge.glb"
W = 12.0                  # half width of the room
G = 6.0                   # half width of the glass floor
D = 23.5                  # depth: south window at y 0 (above the arena's centre), elevators at y D
H = 13.0                  # ceiling: well above the third-person camera (6.5 m over the feet) of someone jumping on the furniture (see LID_Y in loungeRoom.ts)
OH = 4.0                  # top of the closed corner office, which has its own roof
BANDS = [4.0, 7.0, 10.0]   # beams that split the tall walls into storeys
OY = 17.0                 # south wall of the corner office (x G..W, y OY..D)

scn = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
scn.unit_settings.system = 'METRIC'
MATS = []


def mat(name, rgb, rough=0.65, glow=0.0, alpha=1.0, fill=0.06):
    """fill: share of its own colour it gives off, because the Explorer leaves shaded indoor faces nearly black."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*(c * (0.4 if glow else 1) for c in rgb), 1)
    b.inputs["Roughness"].default_value = rough
    if glow:
        b.inputs["Emission Color"].default_value = (*rgb, 1)
        b.inputs["Emission Strength"].default_value = glow
    elif fill and alpha == 1:
        b.inputs["Emission Color"].default_value = (*(c * fill for c in rgb), 1)
        b.inputs["Emission Strength"].default_value = 1.0
    if alpha < 1:
        b.inputs["Alpha"].default_value = alpha
        m.surface_render_method = 'BLENDED'
    m.use_backface_culling = alpha == 1
    m.diffuse_color = (*rgb, alpha)
    MATS.append(m)
    return len(MATS) - 1


CREAM = mat("M_Printer_Body", (0.93, 0.90, 0.82))
BASE = mat("M_Printer_Base", (0.28, 0.30, 0.35))
DARK = mat("M_Printer_Dark", (0.10, 0.11, 0.13))
BLUE = mat("M_Printer_Blue", (0.18, 0.48, 0.95))
PAPER = mat("M_Printer_Paper", (1, 1, 1), 0.9)
RED = mat("M_Printer_Red", (0.90, 0.18, 0.16))
WOOD = mat("M_Lounge_Walnut", (0.24, 0.105, 0.048), 0.45, fill=0.08)
FLOOR = mat("M_Lounge_Floor", (0.34, 0.17, 0.08), 0.4, fill=0.02)
CARPET = mat("M_Lounge_Carpet", (0.05, 0.12, 0.20), 0.95, fill=0.03)
LEATHER = mat("M_Lounge_Leather", (0.32, 0.06, 0.05), 0.5)
BRASS = mat("M_Lounge_Brass", (0.80, 0.52, 0.16), 0.35)
STEEL = mat("M_Lounge_Steel", (0.55, 0.58, 0.62), 0.35)
MARBLE = mat("M_Lounge_Marble", (0.85, 0.84, 0.82), 0.25)
LIGHT = mat("M_Lounge_Light", (1.0, 0.86, 0.62), 1.0, 0.8)
LEAF = mat("M_Lounge_Leaf", (0.10, 0.42, 0.14))
BOTTLE = mat("M_Lounge_Bottle", (0.06, 0.28, 0.13), 0.2)
AMBER = mat("M_Lounge_Amber", (0.75, 0.28, 0.04), 0.2)
GLINT = mat("M_Lounge_Glint", (0.80, 0.93, 1.0), 0.9, 0.35)
GLASS = mat("M_Lounge_Glass", (0.60, 0.85, 1.0), 0.1, alpha=0.14)

room = bmesh.new()
col = bmesh.new()
X = Matrix.Identity(4)        # where the piece being built stands


def at(x, y, yaw=0.0, z=0.0):
    global X
    X = Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(yaw), 4, 'Z')


def absorb(bm, tb, m, local=None):
    tb.transform(X @ local if local is not None else X)
    for f in tb.faces:
        f.material_index = m
    me = bpy.data.meshes.new("tmp")
    tb.to_mesh(me)
    tb.free()
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)


def box(m, x, y, z, sx, sy, sz, bevel=0.0, rot=None, skip=""):
    """Box centred on x, y standing on z. skip: faces left out (b bottom, t top, n, s, e, w)."""
    tb = bmesh.new()
    bmesh.ops.create_cube(tb, size=1.0)
    dirs = {"b": (0, 0, -1), "t": (0, 0, 1), "n": (0, 1, 0), "s": (0, -1, 0), "e": (1, 0, 0), "w": (-1, 0, 0)}
    tb.normal_update()
    gone = [f for f in tb.faces for k in skip if f.normal.dot(Vector(dirs[k])) > 0.9]
    bmesh.ops.scale(tb, vec=(sx, sy, sz), verts=tb.verts[:])
    if bevel:
        bmesh.ops.bevel(tb, geom=tb.edges[:], offset=min(bevel, min(sx, sy, sz) * 0.3), segments=1, affect='EDGES', profile=0.5)
    elif gone:
        bmesh.ops.delete(tb, geom=gone, context='FACES')
    local = Matrix.Translation((x, y, z + sz / 2))
    if rot:
        local = local @ Matrix.Rotation(math.radians(rot[1]), 4, rot[0])
    absorb(room, tb, m, local)


def solid(x, y, z, sx, sy, sz):
    tb = bmesh.new()
    bmesh.ops.create_cube(tb, size=1.0)
    bmesh.ops.scale(tb, vec=(sx, sy, sz), verts=tb.verts[:])
    absorb(col, tb, 0, Matrix.Translation((x, y, z + sz / 2)))


def rod(m, x, y, z, r, h, seg=8, r2=None, cap=True, axis=None):
    """Upright cylinder or cone standing on z; axis='X'/'Y' lays it down, centred."""
    tb = bmesh.new()
    bmesh.ops.create_cone(tb, cap_ends=cap, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
    local = Matrix.Translation((x, y, z + (h / 2 if axis is None else 0)))
    if axis:
        local = local @ Matrix.Rotation(math.radians(90), 4, 'Y' if axis == 'X' else 'X')
    absorb(room, tb, m, local)


def quad(bm, m, pts):
    f = bm.faces.new([bm.verts.new(X @ Vector(p)) for p in pts])
    f.material_index = m


panes = {}


def pane(group, pts):
    """One sheet of glass (drawn from both sides); groups become separate objects so they sort properly."""
    quad(panes.setdefault(group, bmesh.new()), 0, pts)


def glints(axis, fixed, a0, a1, z0, z1, n):
    """Cartoon glass: two slanted streaks of light in each of n window panes, seen from both sides."""
    name = "Glass_%s_%g" % (axis, fixed)
    p = [(a0, z0), (a1, z0), (a1, z1), (a0, z1)]
    pane(name, [(u, fixed, z) if axis == 'x' else (fixed, u, z) for u, z in p])
    w = (a1 - a0) / n
    for k in range(n):
        for off, thick, share in ((0.16, 0.10, 0.34), (0.30, 0.035, 0.26)):
            top, foot = z1 - 0.18, z1 - 0.18 - (z1 - z0) * share
            lean = (top - foot) * 0.55
            a = a0 + w * k + off + lean
            p = [(a, top), (a + thick, top), (a + thick - lean, foot), (a - lean, foot)]
            p = [(u, fixed, z) if axis == 'x' else (fixed, u, z) for u, z in p]
            quad(room, GLINT, p)
            quad(room, GLINT, p[::-1])


# ------------------------------------------------------------------ floor and ceiling
at(0, 0)
for s in (-1, 1):
    box(FLOOR, s * (G + W) / 2, D / 2, -0.3, W - G, D, 0.3)
    box(BRASS, s * (G + 0.06), D / 2, 0.0, 0.12, D, 0.012, skip="b")
    box(CREAM, s * (G + W) / 2, D / 2, H, W - G, D, 0.2)
    for k in range(5):
        box(LIGHT, s * 9, 2.4 + k * 4.6, H - 0.03, 2.2, 0.5, 0.03, skip="t")
box(LIGHT, 9.3, 20.2, OH - 0.03, 2.2, 0.5, 0.03, skip="t")     # the office's own
for k in range(6):                                    # beams under the glass floor, and the skylight's (flush, so the camera can't get in among them)
    y = 0.06 + k * (D - 0.12) / 5
    box(STEEL, 0, y, -0.3, 2 * G, 0.12, 0.28, skip="b")
    box(WOOD, 0, y, H, 2 * G, 0.16, 0.1)
for x in (-2, 2):
    box(STEEL, x, D / 2, -0.3, 0.10, D, 0.28, skip="b")
    box(WOOD, x, D / 2, H, 0.12, D, 0.1)
pane("Floor_Glass", [(-G, 0, 0), (G, 0, 0), (G, D, 0), (-G, D, 0)])
pane("Skylight_Glass", [(-G, 0, H + 0.01), (-G, D, H + 0.01), (G, D, H + 0.01), (G, 0, H + 0.01)])
solid(0, D / 2, -0.3, 2 * W, D, 0.3)
solid(0, D / 2, H, 2 * W, D, 0.2)

# ------------------------------------------------------------------ outer walls


def storeys(z0, z1):
    """The window openings between z0 and z1, storey by storey: (bottom, top)."""
    edges = [z0] + [b for b in BANDS] + [z1]
    return [(a + (0.15 if k else 0), b - (0.15 if k < len(edges) - 2 else 0)) for k, (a, b) in enumerate(zip(edges, edges[1:]))]


# South: full-height observation window above the arena.
box(BASE, 0, 0.1, 0, 2 * W, 0.2, 0.14, skip="b")
box(WOOD, 0, 0.1, H - 0.3, 2 * W, 0.2, 0.3)
for k in range(7):
    box(WOOD, -W + 0.12 + k * (2 * W - 0.24) / 6, 0.1, 0.14, 0.18, 0.2, H - 0.44, skip="tb")
box(BRASS, 0, 0.26, 1.02, 2 * W - 0.3, 0.06, 0.06)    # leaning rail
for k in range(7):
    box(BRASS, -W + 0.3 + k * (2 * W - 0.6) / 6, 0.2, 1.03, 0.04, 0.14, 0.04)
for z in BANDS:
    box(WOOD, 0, 0.1, z - 0.15, 2 * W, 0.2, 0.3)
for z0, z1 in storeys(0.14, H - 0.3):
    glints('x', 0.1, -W + 0.2, W - 0.2, z0, z1, 6)
solid(0, 0.1, 0, 2 * W, 0.2, H)


def side_wall(s, y0, y1, n, window=True):
    """West/east wall from y0 to y1: walnut wainscot, n windows between piers, or plain panelling."""
    x = s * (W - 0.1)
    out = "e" if s > 0 else "w"                       # outer face is never seen
    mid, ln = (y0 + y1) / 2, y1 - y0
    if not window:
        box(CREAM, x, mid, 0, 0.2, ln, H, skip=out + "b")
        box(WOOD, x - s * 0.02, mid, 0, 0.2, ln, 0.95, skip=out + "b")
        for z in BANDS:
            box(WOOD, x - s * 0.02, mid, z - 0.15, 0.2, ln, 0.3, skip=out)
    else:
        box(WOOD, x, mid, 0, 0.2, ln, 0.8, skip=out + "b")
        box(BRASS, x - s * 0.03, mid, 0.8, 0.22, ln, 0.04, skip=out)
        box(CREAM, x, mid, H - 0.45, 0.2, ln, 0.45, skip=out + "t")
        for k in range(n + 1):
            box(WOOD, x, y0 + k * ln / n + (0.1 if k == 0 else -0.1 if k == n else 0), 0.8, 0.2, 0.2, H - 1.25, skip="tb")
        for z in BANDS:
            box(WOOD, x, mid, z - 0.15, 0.2, ln, 0.3, skip=out)
        for z0, z1 in storeys(0.8, H - 0.45):
            glints('y', x, y0 + 0.1, y1, z0, z1, n)
    solid(x, mid, 0, 0.2, ln, H)


side_wall(1, 0.2, OY, 4)
side_wall(1, OY, D - 0.2, 1)
side_wall(-1, 0.2, 15.2, 4)
side_wall(-1, 15.2, D - 0.2, 1, window=False)

# North: panelled wall with the two elevators behind the spawn.
NY = D - 0.2                                           # its inner face
box(WOOD, 0, D - 0.1, 0, 2 * W, 0.2, H, skip="nb")
solid(0, D - 0.1, 0, 2 * W, 0.2, H)
box(CREAM, 0, NY - 0.01, 0.0, 2 * G - 0.2, 0.02, H - 0.2, skip="nb")
box(BRASS, 0, NY - 0.02, 3.35, 2 * G - 0.2, 0.04, 0.05, skip="n")
for z in BANDS:
    box(WOOD, 0, NY - 0.03, z - 0.15, 2 * W - 0.4, 0.06, 0.3, skip="n")
box(WOOD, 0, NY - 0.02, 0, 2 * G - 0.2, 0.04, 0.2, skip="nb")
for ex in (-2.0, 2.0):
    box(BRASS, ex, NY - 0.05, 0, 2.5, 0.10, 2.95, skip="nb")
    box(DARK, ex, NY - 0.06, 0, 2.16, 0.11, 2.76, skip="nb")
    for s in (-1, 1):
        box(STEEL, ex + s * 0.53, NY - 0.065, 0.03, 1.04, 0.13, 2.70, bevel=0.015)
        box(BRASS, ex + s * 0.53, NY - 0.135, 0.5, 0.62, 0.012, 0.04, skip="n")
        box(BRASS, ex + s * 0.53, NY - 0.135, 2.2, 0.62, 0.012, 0.04, skip="n")
    box(DARK, ex, NY - 0.07, 3.02, 0.8, 0.12, 0.26, bevel=0.02)          # floor indicator (text in code)
    box(STEEL, ex, NY - 0.35, 0.0, 2.2, 0.5, 0.012, skip="b")            # sill
box(BRASS, 0, NY - 0.03, 1.0, 0.26, 0.05, 0.5, skip="n")                 # call buttons
for z in (1.14, 1.32):
    rod(LIGHT, 0, NY - 0.06, z + 0.02, 0.055, 0.03, 8, axis='Y')
box(DARK, 0, NY - 0.04, 1.85, 1.0, 0.05, 0.55, skip="n")                 # notice (text in code)

# ------------------------------------------------------------------ furniture


def office_chair(x, y, yaw, big=False):
    """Front -Y."""
    at(x, y, yaw)
    k = 1.15 if big else 1.0
    box(LEATHER, 0, 0, 0.42, 0.56 * k, 0.54 * k, 0.11)
    box(LEATHER, 0, 0.27 * k, 0.50, 0.54 * k, 0.10, (0.95 if big else 0.62), 0.03, rot=('X', -7))
    for s in (-1, 1):
        box(DARK, s * 0.31 * k, 0.02, 0.66, 0.06, 0.38, 0.04, skip="b")
        box(DARK, s * 0.31 * k, 0.12, 0.45, 0.05, 0.05, 0.21, skip="tb")
    rod(STEEL, 0, 0, 0.06, 0.04, 0.37, 5, cap=False)
    box(DARK, 0, 0, 0.02, 0.56, 0.07, 0.05, skip="b")
    box(DARK, 0, 0, 0.02, 0.07, 0.56, 0.05, skip="b")


def armchair(x, y, yaw, width=0.62):
    """Club chair, or a sofa when wider. Front -Y."""
    at(x, y, yaw)
    box(DARK, 0, 0, 0.0, width + 0.2, 0.72, 0.10, skip="bt")
    box(LEATHER, 0, 0.02, 0.10, width + 0.1, 0.74, 0.18, skip="b")
    n = max(1, round(width / 0.65))
    for k in range(n):
        box(LEATHER, (k - (n - 1) / 2) * width / n, -0.06, 0.28, width / n - 0.015, 0.66, 0.15, 0.04)
    box(LEATHER, 0, 0.36, 0.10, width + 0.2, 0.20, 0.82, 0.05, rot=('X', -6))
    for s in (-1, 1):
        box(LEATHER, s * (width / 2 + 0.11), 0, 0.10, 0.20, 0.82, 0.52, skip="b")
        box(BRASS, s * (width / 2 + 0.11), -0.415, 0.16, 0.14, 0.02, 0.38, skip="n")
    solid(0, 0.02, 0, width + 0.42, 0.86, 0.55)
    solid(0, 0.38, 0.5, width + 0.2, 0.22, 0.4)


def tumbler(x, y, z):
    rod(AMBER, x, y, z, 0.037, 0.09, 6)


def side_table(x, y):
    at(x, y)
    rod(MARBLE, 0, 0, 0.50, 0.28, 0.04, 10)
    rod(BRASS, 0, 0, 0.02, 0.035, 0.48, 6, cap=False)
    rod(BRASS, 0, 0, 0, 0.18, 0.03, 10)
    tumbler(0.08, 0.05, 0.54)
    solid(0, 0, 0, 0.5, 0.5, 0.54)


def plant(x, y, size=1.0):
    at(x, y)
    rod(CREAM, 0, 0, 0, 0.20 * size, 0.5 * size, 8, 0.27 * size)
    rod(BLUE, 0, 0, 0.36 * size, 0.262 * size, 0.06 * size, 8, 0.268 * size, cap=False)
    for k in range(9):
        a, up = k * 2.4, (0.55, 0.95, 1.3)[k % 3] * size
        r = (0.52, 0.42, 0.22)[k % 3] * size
        d = Vector((math.cos(a), math.sin(a), 0))
        n = Vector((-d.y, d.x, 0)) * 0.12 * size
        root, tip = Vector((0, 0, 0.46 * size)), d * r * 1.25 + Vector((0, 0, 0.42 * size + up))
        mid = d * r * 0.75 + Vector((0, 0, 0.52 * size + up * 0.75))
        for tri in ((root, mid + n, tip), (root, tip, mid - n)):
            quad(room, LEAF, tri)
            quad(room, LEAF, tri[::-1])
    solid(0, 0, 0, 0.5 * size, 0.5 * size, 1.0)


def rug(x, y, sx, sy):
    at(x, y)
    box(CARPET, 0, 0, 0.0, sx, sy, 0.012, skip="b")
    for s in (-1, 1):
        box(BRASS, s * (sx / 2 - 0.12), 0, 0.012, 0.04, sy - 0.2, 0.004, skip="b")
        box(BRASS, 0, s * (sy / 2 - 0.12), 0.012, sx - 0.2, 0.04, 0.004, skip="b")


def pendant(x, y, z):
    at(x, y)
    box(DARK, 0, 0, z + 0.3, 0.02, 0.02, H - z - 0.3, skip="tb")
    rod(BRASS, 0, 0, z, 0.24, 0.3, 8, 0.06, cap=False)
    rod(LIGHT, 0, 0, z + 0.02, 0.2, 0.06, 8)


def laptop(x, y, yaw, z):
    """Keyboard side -Y, within the piece being built."""
    global X
    keep = X
    X = X @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(yaw), 4, 'Z')
    box(BASE, 0, 0, 0, 0.36, 0.25, 0.02, skip="b")
    box(DARK, 0, 0.15, 0.02, 0.36, 0.02, 0.24, rot=('X', -14), skip="b")
    X = keep


def telescope(x, y, yaw):
    """Pointing -Y, down at the employees."""
    global X
    at(x, y, yaw)
    for a in (90, 210, 330):
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        n = Vector((-s, c, 0)) * 0.025
        o = Vector((c, s, 0)) * 0.025
        top, foot = Vector((0, 0, 1.2)), Vector((c * 0.42, s * 0.42, 0))
        t, f = (top + n, top - o * 2, top - n), (foot + n, foot - o * 2, foot - n)
        for k in range(3):
            j = (k + 1) % 3
            quad(room, WOOD, (t[k], t[j], f[j], f[k]))
    rod(BRASS, 0, 0, 1.18, 0.06, 0.10, 8)
    solid(0, 0, 0, 0.5, 0.5, 1.4)
    X = X @ Matrix.Translation((0, 0, 1.36)) @ Matrix.Rotation(math.radians(28), 4, 'X')
    rod(BRASS, 0, -0.10, 0, 0.085, 0.85, 8, axis='Y')
    rod(DARK, 0, -0.54, 0, 0.105, 0.16, 8, axis='Y')
    rod(DARK, 0, 0.40, 0, 0.05, 0.22, 8, axis='Y')


# ---- left (east): conference table, lengthways
TX, TY, TL = 9.0, 8.4, 9.6
rug(TX, TY, 5.0, 12.6)
at(TX, TY)
box(WOOD, 0, 0, 0.70, 1.7, TL, 0.09, 0.03)
box(BRASS, 0, 0, 0.665, 1.5, TL - 0.2, 0.035, skip="t")
box(DARK, 0, 0, 0.786, 0.34, TL - 2.4, 0.01, skip="b")
for y in (-3.2, 0, 3.2):
    box(WOOD, 0, y, 0.08, 0.7, 0.9, 0.59, skip="tb")
    box(DARK, 0, y, 0.012, 0.8, 1.0, 0.07, skip="b")
for y in (-2.4, 2.4):                                  # conference phones
    rod(BASE, 0, y, 0.796, 0.17, 0.05, 6, 0.12)
    rod(LIGHT, 0, y, 0.846, 0.03, 0.01, 6)
for k in range(6):
    y = -3.75 + k * 1.5
    for s in (-1, 1):
        if (k + (s > 0)) % 3 == 0:
            laptop(s * 0.56, y, s * 90, 0.79)
        else:
            box(PAPER, s * 0.58, y, 0.79, 0.21, 0.30, 0.012, rot=('Z', 7 * s * (k % 3 - 1)), skip="b")
        if k % 2:
            tumbler(s * 0.62, y + 0.3, 0.79)
solid(0, 0, 0, 1.7, TL, 0.79)
for k in range(6):
    for s in (-1, 1):
        office_chair(TX + s * 1.28, TY - 3.75 + k * 1.5, -s * 90)
        solid(0, 0.05, 0, 0.6, 0.6, 0.55)
office_chair(TX, TY + TL / 2 + 0.5, 0, big=True)
solid(0, 0.05, 0, 0.7, 0.7, 0.9)
office_chair(TX, TY - TL / 2 - 0.5, 180)
solid(0, 0.05, 0, 0.6, 0.6, 0.55)
for y in (5.2, 8.4, 11.6):
    pendant(TX, y, 2.45)

# ---- left corner: executive office, door closed
at(0, 0)
T = 0.14
SILL, HEAD = 0.45, 3.1


def office_wall(axis, fixed, a0, a1, n):
    """Window wall from a0 to a1 along the axis."""
    def b(m, a, z, la, t, h, skip=""):
        if axis == 'x':
            box(m, a, fixed, z, la, t, h, skip=skip)
        else:
            box(m, fixed, a, z, t, la, h, skip=skip)
    mid, ln = (a0 + a1) / 2, a1 - a0
    b(WOOD, mid, 0, ln, T, SILL, "b")
    b(BRASS, mid, SILL, ln, T + 0.05, 0.035)
    b(WOOD, mid, HEAD, ln, T, OH - HEAD)
    for k in range(n + 1):
        b(WOOD, a0 + k * ln / n + (0.06 if k == 0 else -0.06 if k == n else 0), SILL, 0.10, T, HEAD - SILL, "tb")
    glints(axis, fixed, a0 + 0.06, a1, SILL, HEAD, n)


WX = G + T / 2 + 0.14                                  # west wall line, clear of the brass floor strip
DOOR0, DOOR1 = 20.9, 22.2
dy = (DOOR0 + DOOR1) / 2
office_wall('x', OY, WX - T / 2, W - 0.2, 3)
office_wall('y', WX, OY - T / 2, DOOR0, 2)
box(WOOD, WX, (DOOR1 + NY) / 2, 0, T, NY - DOOR1, OH, skip="b")
box(WOOD, WX, dy, 2.5, T, DOOR1 - DOOR0, OH - 2.5)
for y in (DOOR0, DOOR1):
    box(BRASS, WX, y, 0, T + 0.06, 0.08, 2.5, skip="b")
box(BRASS, WX, dy, 2.46, T + 0.06, DOOR1 - DOOR0 + 0.08, 0.08)
box(FLOOR, WX, dy, 0.0, 0.08, DOOR1 - DOOR0 - 0.08, 2.46, skip="b")
for z in (0.25, 1.3):                                  # raised panels
    for s in (-1, 1):
        box(WOOD, WX + s * 0.04, dy, z, 0.03, 0.85, 0.85 if z < 1 else 0.5)
for s in (-1, 1):
    box(BRASS, WX + s * 0.07, dy + 0.5, 0.95, 0.08, 0.05, 0.28, 0.01)
box(BRASS, WX - 0.055, dy, 1.95, 0.03, 0.96, 0.30, 0.01)                  # name plate (text in code)
box(CREAM, (WX + W) / 2, (OY + D) / 2, OH, W - WX, D - OY, 0.14)     # its roof, with a brass edge
box(BRASS, (WX + W) / 2 - 0.1, OY - T / 2, OH, W - WX, 0.04, 0.16)
box(BRASS, WX - T / 2, (OY + D) / 2 - 0.1, OH, 0.04, D - OY, 0.16)
solid((WX + W) / 2, OY, 0, W - WX, T, OH)
solid(WX, (OY + D) / 2, 0, T + 0.06, D - OY, OH)
solid((WX + W) / 2, (OY + D) / 2, OH, W - WX, D - OY, 0.16)

rug(9.3, 20.1, 4.2, 4.6)
at(9.7, 20.1)
box(WOOD, 0, 0, 0.72, 1.15, 2.6, 0.09, 0.03)
box(WOOD, -0.42, 0, 0.0, 0.06, 2.3, 0.72, skip="bt")
box(BRASS, -0.456, 0, 0.14, 0.012, 1.9, 0.03)
box(BRASS, -0.456, 0, 0.56, 0.012, 1.9, 0.03)
for s in (-1, 1):
    box(WOOD, 0, s * 0.95, 0, 0.9, 0.5, 0.72, skip="bt")
box(LEATHER, 0.15, 0, 0.81, 0.6, 0.9, 0.006, skip="b")
laptop(0.12, 0, 90, 0.815)
box(PAPER, 0.1, -0.85, 0.81, 0.30, 0.22, 0.09, skip="b")                  # work for somebody else
box(PAPER, 0.1, 0.62, 0.81, 0.30, 0.22, 0.02, rot=('Z', 12), skip="b")
rod(BRASS, -0.25, 1.05, 0.81, 0.10, 0.03, 8)                              # desk lamp
rod(BRASS, -0.25, 1.05, 0.84, 0.015, 0.30, 5, cap=False)
rod(BOTTLE, -0.25, 1.05, 1.10, 0.16, 0.14, 8, 0.09)
box(BRASS, -0.45, 0, 0.81, 0.08, 0.5, 0.09, 0.02)                         # name block
office_chair(10.75, 20.1, -90, big=True)
for y in (19.4, 20.8):
    armchair(7.9, y, 90, 0.5)
at(8.6, NY - 0.17)                                     # bookcase
box(WOOD, 0, 0.10, 0, 2.4, 0.06, 2.5, skip="bn")
for x in (-1.2, -0.4, 0.4, 1.2):
    box(WOOD, x, 0, 0, 0.06, 0.32, 2.5, skip="bn")
for k in range(5):
    box(WOOD, 0, 0, 0.08 + k * 0.58, 2.4, 0.32, 0.05, skip="n")
books = (RED, BLUE, BASE, LEATHER, BOTTLE, CREAM)
for k in range(4):
    for j in range(3):
        x0 = -1.12 + j * 0.8
        if (k * 3 + j) % 4 == 3:
            rod(BRASS, x0 + 0.3, 0, 0.13 + k * 0.58, 0.07, 0.10, 6, 0.03)  # trophy
            rod(BRASS, x0 + 0.3, 0, 0.23 + k * 0.58, 0.03, 0.18, 6, 0.10)
            continue
        for i in range(3):
            w = 0.16 + 0.05 * ((k + i + j) % 2)
            box(books[(k * 2 + j + i * 5) % 6], x0 + 0.06 + w / 2 + i * 0.22, -0.02, 0.13 + k * 0.58, w, 0.2, 0.34 + 0.05 * ((i + j + k) % 3), skip="bn")
at(11.3, 22.75)                                        # safe, with the bonus pool on top
box(BASE, 0, 0, 0, 0.8, 0.8, 1.0, 0.03)
box(DARK, 0, -0.41, 0.1, 0.62, 0.04, 0.8)
rod(BRASS, 0.12, -0.45, 0.52, 0.11, 0.06, 8, axis='Y')
box(BRASS, 0.12, -0.49, 0.50, 0.30, 0.02, 0.04)
box(BRASS, 0, 0, 1.0, 0.26, 0.16, 0.10)
box(BRASS, 0.02, 0, 1.10, 0.22, 0.12, 0.08)
plant(11.3, 17.8, 0.9)

# ---- right (west): bar towards the spawn, lounging chairs towards the window
BL = 4.8
at(-W + 0.2, 19.2)                                     # back bar, on the wall; +X is into the room
box(WOOD, 0.27, 0, 0, 0.54, BL, 0.95, skip="bw")
box(MARBLE, 0.29, 0, 0.95, 0.60, BL + 0.1, 0.05, skip="w")
for k in range(4):
    y = -BL / 2 + BL * (k + 0.5) / 4
    box(FLOOR, 0.55, y, 0.12, 0.02, BL / 4 - 0.12, 0.72)
    box(BRASS, 0.57, y, 0.72, 0.03, 0.22, 0.03)
box(BASE, 0.02, 0, 1.0, 0.04, BL, 2.0, skip="wb")
for z in (1.55, 2.15, 2.75):
    box(WOOD, 0.18, 0, z, 0.34, BL, 0.05, skip="w")
    box(LIGHT, 0.345, 0, z + 0.01, 0.012, BL - 0.1, 0.025, skip="w")
for y in (-BL / 2, BL / 2):
    box(WOOD, 0.18, y, 1.0, 0.36, 0.08, 2.0, skip="wb")
box(WOOD, 0.2, 0, 3.0, 0.44, BL + 0.2, 0.18, skip="w")
for r, z in enumerate((1.0, 1.6, 2.2)):
    for k in range(9):
        y = -BL / 2 + 0.36 + k * (BL - 0.72) / 8 + 0.05 * math.sin(k * 5 + r * 2)
        m = (BOTTLE, AMBER, PAPER, AMBER, LEATHER)[(k * 3 + r * 2) % 5]
        if (k + r) % 4 == 3:
            box(m, 0.20, y, z, 0.12, 0.14, 0.20, skip="bw")                # decanter
            rod(BRASS, 0.20, y, z + 0.20, 0.03, 0.09, 5)
        else:
            rod(m, 0.20, y, z, 0.055, 0.22, 5, cap=False)
            rod(m, 0.20, y, z + 0.22, 0.055, 0.08, 5, 0.02, cap=False)
            rod(BRASS if k % 2 else DARK, 0.20, y, z + 0.30, 0.022, 0.08, 4)
solid(0.27, 0, 0, 0.56, BL, 1.0)
solid(0.15, 0, 1.0, 0.36, BL, 2.2)
at(-9.6, 19.2)                                         # counter
box(WOOD, 0, 0, 0, 0.56, BL - 0.3, 1.04, skip="bt")
box(MARBLE, 0.04, 0, 1.04, 0.80, BL, 0.07, 0.02)
box(BRASS, 0.295, 0, 0.94, 0.03, BL - 0.3, 0.06)
box(DARK, 0.02, 0, 0, 0.60, BL - 0.26, 0.10, skip="b")
for k in range(5):
    box(LEATHER, 0.285, -BL / 2 + 0.15 + (BL - 0.3) * (k + 0.5) / 5, 0.22, 0.05, (BL - 0.3) / 5 - 0.1, 0.62, 0.02)
rod(BRASS, 0.46, 0, 0.22, 0.025, BL - 0.4, 6, axis='Y')
for y in (-1.6, 0, 1.6):
    box(BRASS, 0.38, y, 0.21, 0.16, 0.03, 0.03)
for y in (-1.5, -0.1, 1.3):
    tumbler(0.15, y, 1.11)
rod(STEEL, -0.1, 1.95, 1.11, 0.12, 0.18, 8, 0.15)      # ice bucket
rod(BOTTLE, -0.08, 1.95, 1.20, 0.04, 0.26, 6, 0.02)
rod(STEEL, -0.1, -1.9, 1.11, 0.06, 0.18, 6, 0.045)     # shaker
rod(STEEL, -0.1, -1.9, 1.29, 0.045, 0.06, 6, 0.02)
solid(0.02, 0, 0, 0.8, BL, 1.11)
for k in range(4):
    at(-8.5, 19.2 - 1.65 + k * 1.1)
    rod(LEATHER, 0, 0, 0.72, 0.20, 0.09, 8, 0.22)
    rod(BRASS, 0, 0, 0.70, 0.215, 0.03, 8)
    rod(STEEL, 0, 0, 0.03, 0.035, 0.68, 5, cap=False)
    rod(BRASS, 0, 0, 0.36, 0.15, 0.02, 8)
    rod(STEEL, 0, 0, 0, 0.21, 0.03, 8, 0.17)
    solid(0, 0, 0, 0.4, 0.4, 0.81)
for y in (17.7, 19.2, 20.7):
    pendant(-9.5, y, 2.35)

rug(-9.2, 10.6, 4.6, 4.8)                              # sofa group, looking out over the glass floor
armchair(-11.0, 10.6, 90, 2.0)
armchair(-9.0, 12.5, 0)
armchair(-9.0, 8.7, 180)
at(-9.2, 10.6)
box(MARBLE, 0, 0, 0.36, 0.8, 1.3, 0.06, 0.02)
for x in (-0.3, 0.3):
    for y in (-0.5, 0.5):
        box(BRASS, x, y, 0.012, 0.05, 0.05, 0.35, skip="tb")
tumbler(0.1, 0.3, 0.42)
tumbler(-0.15, -0.35, 0.42)
box(RED, 0.1, -0.1, 0.42, 0.22, 0.30, 0.02, rot=('Z', 15), skip="b")
box(PAPER, 0.1, -0.1, 0.44, 0.21, 0.29, 0.015, rot=('Z', 4), skip="b")
solid(0, 0, 0, 0.8, 1.3, 0.42)
rug(-9.0, 4.0, 5.0, 3.0)                               # three chairs at the window
for x, yaw in ((-10.7, 14), (-9.0, 0), (-7.3, -14)):
    armchair(x, 4.0 - abs(x + 9) * 0.1, yaw)
side_table(-9.85, 3.75)
side_table(-8.15, 3.75)
telescope(-10.4, 1.25, 10)
telescope(-7.2, 1.25, 8)
telescope(9.0, 1.1, -8)

for x, y, s in ((-11.4, 0.9, 1.2), (11.4, 0.9, 1.2), (-11.4, 15.0, 1.2), (-6.7, 22.7, 1.2), (5.3, 22.7, 1.0), (-11.3, 7.0, 1.0)):
    plant(x, y, s)

# ------------------------------------------------------------------ objects
objs = []


def finish(name, bm, mats):
    bm.normal_update()
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    o = bpy.data.objects.new(name, me)
    scn.collection.objects.link(o)
    objs.append(o)
    return o


# Triangles nobody in the room can see (backs against walls, undersides, buried ends) are dropped: kept are those
# with a clear line, through open air or glass, to somewhere a camera can be. Nobody can enter the office.
bmesh.ops.triangulate(room, faces=room.faces[:])
room.normal_update()
room.faces.ensure_lookup_table()
tree = BVHTree.FromBMesh(room)
EYES = [Vector((x, y, z)) for z in (0.4, 1.7, 3.2) for x in range(-11, 12, 2) for y in range(1, 24, 2) if not (x > 6 and y > 16)]
EYES += [Vector((x, y, z)) for z in (0.8, 2.5) for x in (-5.9, 5.9) for y in (16.5, 18, 20, 21.5, 22.9)]
EYES += [Vector((x, y, z)) for z in (5.5, 8, 10, 12.5) for x in range(-11, 12, 2) for y in range(1, 24, 2)]     # cameras high up


def seen(f):
    n = f.normal
    c = f.calc_center_median()
    for p in [c] + [v.co.lerp(c, 0.08) for v in f.verts]:
        p = p + n * 0.0008
        for e in EYES:
            d = e - p
            if n.dot(d) <= 0:
                continue
            far = d.length
            d.normalize()
            o = p.copy()
            while True:
                hit, _, k, dist = tree.ray_cast(o, d, far)
                if hit is None:
                    return True
                if room.faces[k].normal.dot(d) > 0:
                    break                              # turned to the camera: in the way
                o = hit + d * 0.0005
                far -= dist + 0.0005
                if far <= 0:
                    return True
    return False


gone = [f for f in room.faces if not seen(f)]
print("HIDDEN", len(gone), "of", len(room.faces))
bmesh.ops.delete(room, geom=gone, context='FACES')
finish("Lounge", room, MATS)
for k, bm in panes.items():
    finish(k, bm, [MATS[GLASS]])
c = finish("Lounge_collider", col, [])
c.display_type = 'WIRE'
c.hide_render = True
bpy.ops.wm.save_as_mainfile(filepath=ROOT + "blender/executive_lounge.blend")
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_apply=False, export_animations=False,
                          export_lights=False, export_cameras=False, export_texcoords=False)
print("TRIS", {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs})

# ------------------------------------------------------------------ previews (only with LOUNGE_PREVIEW=folder)
if os.environ.get("LOUNGE_PREVIEW"):
    P = os.environ["LOUNGE_PREVIEW"].replace("\\", "/") + "/"
    w = bpy.data.worlds.new("W")
    scn.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.8, 0.87, 1, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.9
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", 'SUN'))
    sun.data.energy = 1.5
    sun.rotation_euler = (math.radians(25), math.radians(10), 0)
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    for o in (sun, cam):
        scn.collection.objects.link(o)
    scn.camera = cam
    scn.render.engine = 'BLENDER_EEVEE'
    scn.view_settings.view_transform = 'Standard'
    scn.render.resolution_x, scn.render.resolution_y = 1100, 620
    for name, loc, tgt, lens in (("spawn", (0, 21.5, 2.2), (0, 0, 1.0), 18), ("back", (0, 4, 2.2), (0, 23, 1.5), 20),
                                 ("left", (2, 14, 2.4), (10, 6, 0.6), 20), ("right", (-1, 15, 2.4), (-11, 6, 0.6), 20),
                                 ("bar", (-4.5, 17, 2.1), (-11, 20, 1.1), 20), ("office", (3.5, 15.5, 2.2), (9.5, 20.5, 1.0), 22)):
        cam.location = loc
        cam.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        cam.data.lens = lens
        scn.render.filepath = P + name + ".png"
        bpy.ops.render.render(write_still=True)
