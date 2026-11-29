# 3D titles on transparent pictures. blender -b --factory-startup -P titles.py -- A B C E
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from covlib import *

ARGS = sys.argv[sys.argv.index("--") + 1:]
LAST = {"cap": 0.7}
FONT = {"blk": "C:/Windows/Fonts/ariblk.ttf", "imp": "C:/Windows/Fonts/impact.ttf"}


def glyph(ch, font, depth, bevel, mats, parent):
    c = bpy.data.curves.new("T", 'FONT')
    c.body, c.font = ch, font
    c.extrude, c.bevel_depth, c.bevel_resolution, c.resolution_u = depth, bevel, 3, 10
    o = link(bpy.data.objects.new("T", c), parent)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(o)
    xs = [v.co.x for v in me.vertices]
    ys = [v.co.y for v in me.vertices]
    x0, w = min(xs), max(xs) - min(xs)
    for v in me.vertices:
        v.co.x -= x0
    me.materials.clear()
    for m in mats:
        me.materials.append(m)
    for p in me.polygons:
        p.material_index = 0 if p.normal.z > 0.5 else 1
    o = link(bpy.data.objects.new("G", me), parent)
    return o, w, max(ys)


def line(text, font, mats, ball, depth=0.12, bevel=0.012, gap=0.045, word=0.3, jitter=0, seed=0, sx=1.0, stem=0.62, balls=0.225, fat=1.15, parent=None):
    """Lower-case i = capital stem, shortened, with a paper ball for its dot. Returns (root, width, cap height)."""
    r = random.Random(seed)
    root = empty(parent=parent)
    x = 0
    cap = 0.7
    for ch in text:
        if ch == " ":
            x += word
            continue
        o, w, top = glyph("I" if ch == "i" else ch, font, depth, bevel, mats, root)
        if ch in "PEi":
            cap = LAST["cap"] = top
        k = sx * (fat if ch == "i" else 1)
        w *= k
        rad = balls * cap
        cell = max(w, 2.05 * rad) if ch == "i" else w
        o.scale = (k, stem if ch == "i" else 1, 1)
        hold = empty((x + cell / 2, 0, 0), (0, 0, r.uniform(-jitter, jitter)), parent=root)
        o.parent = hold
        o.location = (-w / 2, 0, 0)
        hold.location.y = r.uniform(-jitter, jitter) * 0.006
        if ch == "i":
            paper_ball((0, stem * cap + rad * 1.06, depth * 0.6), rad, ball, 4, parent=hold, rot=(0.6, 1.1, 0.2))
        x += cell + gap
    return root, x - gap


def centre(lines, lead, cap=0.72):
    """lines: [(root, width, scale)] top to bottom, centred."""
    y = 0
    for i, (r, w, s) in enumerate(lines):
        r.scale = (s,) * 3
        y -= (cap * s + lead) if i else 0
        r.location = (-w * s / 2, y, 0)


def setup(w, h, lens=70, dist=12):
    reset(w, h, samples=128, transparent=True)
    world((0.75, 0.8, 1), 0.3)
    camera((0, 0, dist), (0, 0, 0), lens)
    bpy.context.scene.camera.rotation_mode = 'XYZ'
    bpy.context.scene.camera.rotation_euler = (0, 0, 0)
    sun((-30, -28, 0), (1, 0.98, 0.94), 3.3, 2)


def fit(root, margin=1.06):
    """Scale and shift so everything just fills the frame."""
    from bpy_extras.object_utils import world_to_camera_view
    s = bpy.context.scene

    def box():
        bpy.context.view_layer.update()
        p = [world_to_camera_view(s, s.camera, o.matrix_world @ v.co) for o in bpy.data.objects if o.type == 'MESH' for v in o.data.vertices]
        return min(a.x for a in p), max(a.x for a in p), min(a.y for a in p), max(a.y for a in p)

    fw = 2 * s.camera.location.z * math.tan(s.camera.data.angle_x / 2)
    fh = fw * s.render.resolution_y / s.render.resolution_x
    for _ in range(6):
        x0, x1, y0, y1 = box()
        k = 1 / max(x1 - x0, y1 - y0) / margin
        root.scale = [a * k for a in root.scale]
        x0, x1, y0, y1 = box()
        root.location.x -= ((x0 + x1) / 2 - 0.5) * fw
        root.location.y -= ((y0 + y1) / 2 - 0.5) * fh


def paper():
    return mat("ball", (0.93, 0.92, 0.88), 0.9)


def A():
    setup(1100, 900)
    f = bpy.data.fonts.load(FONT["blk"])
    root = empty(rot=(8, 20, 4))
    white, red, dark = mat("w", (0.95, 0.93, 0.9), 0.6), mat("r", (0.9, 0.05, 0.02), 0.5), mat("d", (0.22, 0.005, 0.02), 0.6)
    L = [line(t, f, [m, dark], paper(), depth=0.16, jitter=3, seed=i, parent=root) for i, (t, m) in enumerate((("PAPER", white), ("JAM", white), ("PANiC", red)))]
    W = L[0][1]
    centre([(r, w, min(1.35, W / w)) for r, w in L], 0.13, LAST["cap"])
    fit(root)
    render(TEX + "titleA.png")


def B():
    """Each letter printed on one of the game's red-bordered Paper Spray sheets."""
    setup(1800, 420)
    f = bpy.data.fonts.load(FONT["blk"])
    root = empty(rot=(-10, 0, 0))
    r = random.Random(11)
    ink, inkr = mat("ink", (0.015, 0.015, 0.03), 0.8), mat("inkr", (0.8, 0.02, 0.01), 0.8)
    pg, edge = mat("pg", (0.95, 0.95, 0.93), 0.9), mat("edge", (0.9, 0.02, 0.01), 0.8)
    x = 0
    for k, ch in enumerate("PAPER JAM PANiC"):
        if ch == " ":
            x += 0.3
            continue
        h = empty((x, r.uniform(-0.07, 0.07), r.uniform(0, 0.12)), (r.uniform(-8, 8), r.uniform(-12, 12), r.uniform(-7, 7)), parent=root)
        for m, sx, sy, z in ((edge, 1.0, 1.36, 0), (pg, 0.90, 1.26, 0.008)):
            bm = bmesh.new()
            bmesh.ops.create_grid(bm, x_segments=8, y_segments=8, size=0.5)
            for v in bm.verts:
                v.co.z = 0.035 * (v.co.x * 2) ** 2 * (0.5 + v.co.y)
                v.co.x *= sx
                v.co.y *= sy
            mesh(bm, m, h, smooth=True).location.z = z
        low = ch == "i"
        g, w, top = glyph("I" if low else ch, f, 0.03, 0.0, [inkr if k > 9 else ink] * 2, h)
        H = 0.98                                  # capital height on the page
        sy = H / (LAST["cap"] if ch in "JC" else top) * (0.6 if low else 1)
        if ch == "P":
            LAST["cap"] = top
        sx = 1.5 if low else 0.8 / w
        g.scale = (sx, sy, 1)
        g.location = (-w * sx / 2, -H / 2, 0.065)
        if low:
            paper_ball((0.0, -H / 2 + 0.6 * H + 0.27, 0.06), 0.25, mat("ball2", (0.6, 0.6, 0.6), 0.9), 4, parent=h, rot=(0.6, 1.1, 0.2))
        x += 1.04
    fit(root)
    render(TEX + "titleB.png")


def C():
    """Flat-fronted comic letters; the outline comes from compose.mjs."""
    setup(1150, 900)
    f = bpy.data.fonts.load(FONT["imp"])
    root = empty(rot=(0, 0, 5))
    yel, dk, wh = mat("y", (1, 0.7, 0.02), 1, emit=0.25), mat("k", (0.02, 0.02, 0.04), 1), mat("wh", (1, 1, 1), 1, emit=0.2)
    L = [line(t, f, [m, dk], paper(), depth=0.10, bevel=0, jitter=5, seed=20 + i, sx=1.15, parent=root) for i, (t, m) in enumerate((("PAPER", wh), ("JAM", wh), ("PANiC", yel)))]
    W = L[2][1]
    centre([(r, w, min(1.3, W / w)) for r, w in L], 0.17, LAST["cap"])
    fit(root)
    render(TEX + "titleC.png")


def E():
    setup(1800, 420)
    f = bpy.data.fonts.load(FONT["imp"])
    root = empty(rot=(-14, 0, 0))
    white, hot, dark = mat("w", (0.97, 0.95, 0.9), 0.5), mat("h", (1, 0.36, 0.01), 0.5, emit=0.3), mat("d", (0.2, 0.01, 0.005), 0.5)
    a, wa = line("PAPER JAM", f, [white, dark], paper(), depth=0.17, word=0.2, parent=root)
    b, wb = line("PANiC", f, [hot, dark], paper(), depth=0.17, parent=root, seed=2)
    b.location.x = wa + 0.24
    fit(root)
    render(TEX + "titleE.png")


for a in ARGS:
    if a in globals() and a.isupper() and len(a) == 1:
        globals()[a]()
