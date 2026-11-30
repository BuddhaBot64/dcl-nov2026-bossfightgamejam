# Low-poly HUD pieces for the UI mock-up (orthographic, transparent PNGs, 1 unit = 100 HUD px, rendered at 2x).
#   COVER_TMP=<scratch folder> blender -b --factory-startup -P blender/ui_mockup/parts.py -- [part ...]
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../cover_art"))
from covlib import *

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = TEX


def hexa(h):
    """sRGB hex to linear."""
    v = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(c / 12.92 if c < 0.04 else ((c + 0.055) / 1.055) ** 2.4 for c in v)


def M(h, rough=0.85, emit=0.0):
    return mat(h, hexa(h), rough, emit)


def stage(w, h):
    """w, h in HUD px."""
    s = reset(w * 2, h * 2, samples=64, transparent=True)
    world((0.82, 0.88, 1), 0.55)
    c = camera((0, 0, 20), (0, 0, 0))
    c.rotation_mode = 'XYZ'
    c.rotation_euler = (0, 0, 0)
    c.data.type = 'ORTHO'
    c.data.ortho_scale = max(w, h) / 100
    sun((-28, -32, 0), (1, 0.96, 0.9), 2.6, 4)
    return s


def block(parent, m, x, y, z, w, h, d, bev=0.06, seg=1):
    """Chamfered box; (x, y) centre, z = back."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co.x *= w
        v.co.y *= h
        v.co.z *= d
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(bev, w / 3, h / 3, d / 2.2), segments=seg, affect='EDGES')
    o = mesh(bm, m, parent)
    o.location = (x, y, z + d / 2)
    return o


def crumple(parent, m, w, h, nx, ny, amp, seed=1, fold=0.0, edge=0.0, jit=0.32):
    """Flat-shaded sheet of jittered triangles. fold turns the bottom-right corner over."""
    r = random.Random(seed)
    bm = bmesh.new()
    g = []
    for j in range(ny + 1):
        row = []
        for i in range(nx + 1):
            x, y = (i / nx - 0.5) * w, (j / ny - 0.5) * h
            if 0 < i < nx:
                x += r.uniform(-jit, jit) * w / nx
            elif edge:
                x += r.uniform(-edge, edge)
            if 0 < j < ny:
                y += r.uniform(-jit, jit) * h / ny
            elif edge:
                y += r.uniform(-edge, edge)
            z = r.uniform(0, amp)
            row.append(bm.verts.new((x, y, z)))
        g.append(row)
    if fold:                                      # bottom-right corner folded over
        a, b, c = g[0][nx - 1], g[0][nx], g[1][nx]
        a.co.x, c.co.y = w / 2 - fold, -h / 2 + fold
        a.co.z = c.co.z = amp
        b.co = Vector((w / 2 - fold * 0.9, -h / 2 + fold * 0.9, amp + 0.22))
        g[1][nx - 1].co.x = min(g[1][nx - 1].co.x, w / 2 - fold * 1.25)
        g[1][nx - 1].co.z = 0
    for j in range(ny):
        for i in range(nx):
            a, b, c, d = g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i]
            for t in (((a, b, c), (a, c, d)) if r.random() < 0.5 or (fold and j == 0 and i == nx - 1) else ((a, b, d), (b, c, d))):
                bm.faces.new(t)
    return mesh(bm, m, parent)


def lowball(parent, loc, r, m, seed):
    rr = random.Random(seed)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r)
    for v in bm.verts:
        v.co *= rr.uniform(0.80, 1.12)
    o = mesh(bm, m, parent)
    o.location = loc
    o.rotation_euler = (seed, seed * 1.7, seed * 0.6)
    return o


def head(face):
    """The boss's own head model, seen from the front."""
    stage(300, 190)
    h = load("printer_boss/printer_boss_head.glb")
    hp = next(o for o in h if o.type == 'EMPTY' and o.parent is None)
    hp.rotation_mode = 'XYZ'
    hp.rotation_euler = (0, 0, 0)
    hp.location = (0, 0, 0)
    piv = empty(rot=(-90, 0, 0))
    hp.parent = piv
    bpy.context.view_layer.update()
    sc = next(o for o in h if o.name.split(".")[0] == "Printer_Screen")
    if face != "neutral":
        p = ROOT + "assets/images/printer-face-%s.png" % face
        sc.data.materials[0] = img_mat("Face", p, emit=1.6, base=False, rough=0.3)
    for o in list(h):
        n = o.name.split(".")[0]
        if any(k in n for k in ("Neck", "Stand", "Base", "Post")):
            h.remove(o)
            bpy.data.objects.remove(o)
    print("HEAD", [o.name for o in h])
    pts = [o.matrix_world @ Vector(c) for o in h if o.type == 'MESH' for c in o.bound_box]
    lo = [min(p[i] for p in pts) for i in range(3)]
    hi = [max(p[i] for p in pts) for i in range(3)]
    k = min(2.8 / (hi[0] - lo[0]), 1.8 / (hi[1] - lo[1]))
    piv.scale = (k,) * 3
    piv.location = (-(lo[0] + hi[0]) / 2 * k, -(lo[1] + hi[1]) / 2 * k, 0)
    render(OUT + "ui_head_%s.png" % face)


def head_neutral(): head("neutral")
def head_annoyed(): head("annoyed")
def head_angry(): head("angry")


BEIGE, SHADE, SLATE, BLUE, AMBER, RED = "#efe6d8", "#cfc3b2", "#4b4a55", "#6f93c9", "#f2a93b", "#e0332b"


def jambar():
    stage(760, 130)
    r = empty(rot=(10, 0, 0))
    block(r, M(BEIGE), 0, 0.02, -0.6, 7.2, 0.92, 0.7, 0.12)
    block(r, M(SHADE), 0, -0.45, -0.6, 7.36, 0.16, 0.85, 0.05)
    block(r, M(BLUE), 0, -0.34, 0.0, 7.0, 0.05, 0.16, 0.02)
    block(r, M(SLATE), -0.18, 0.08, 0.0, 6.36, 0.56, 0.14, 0.06)
    for i, c in enumerate((AMBER, "#f3f0ea")):
        block(r, M(c), 3.3, 0.22 - i * 0.24, 0.08, 0.2, 0.15, 0.16, 0.04)
    render(OUT + "ui_jambar.png")


def fill(name, col, seed):
    stage(200, 36)
    crumple(None, M(col, 0.95, 0.12), 2.06, 0.40, 20, 3, 0.085, seed)
    render(OUT + "ui_fill_%s.png" % name)


def fill_1(): fill("1", "#e4decf", 3)
def fill_2(): fill("2", "#ffc43d", 5)
def fill_3(): fill("3", "#ff5a2e", 7)
def fill_hp(): fill("hp", "#5fd35a", 9)
def fill_low(): fill("low", "#ee3a30", 11)


def ball():
    stage(80, 80)
    lowball(None, (0, 0, 0), 0.335, M("#dcd8cc", 0.95), 4)
    render(OUT + "ui_ball.png")


def tray():
    """Paper tray the ammo balls sit in."""
    stage(400, 110)
    r = empty(rot=(16, 0, 0))
    block(r, M(SLATE), 0, 0.1, -0.5, 3.6, 0.62, 0.3, 0.06)
    block(r, M(BEIGE), 0, -0.28, -0.5, 3.8, 0.30, 0.75, 0.07)
    for x in (-1.82, 1.82):
        block(r, M(BEIGE), x, 0.06, -0.5, 0.18, 0.66, 0.6, 0.06)
    block(r, M(BLUE), 0, -0.28, 0.25, 0.9, 0.11, 0.12, 0.03)
    render(OUT + "ui_tray.png")


def badge():
    """Staff ID badge: portrait window left, name strip and health slot right."""
    stage(420, 190)
    r = empty(rot=(6, 0, 0))
    block(r, M("#f7f4ec"), 0, -0.14, -0.2, 3.9, 1.34, 0.16, 0.09)
    block(r, M(RED), 0.68, 0.33, -0.05, 2.42, 0.32, 0.04, 0.01)
    block(r, M(SLATE), -1.26, -0.14, -0.06, 1.14, 1.14, 0.06, 0.05)
    block(r, M(SLATE), 0.68, -0.12, -0.06, 2.42, 0.36, 0.06, 0.04)
    block(r, M("#b9bec8", 0.4), 0, 0.62, -0.05, 0.50, 0.40, 0.14, 0.05)
    block(r, M("#8e95a3", 0.4), 0, 0.72, 0.06, 0.30, 0.22, 0.12, 0.04)
    render(OUT + "ui_badge.png")


def portrait():
    """Stand-in for the player's own avatar picture."""
    stage(110, 110)
    sk, ha, sh, tie = M("#d79a6c"), M("#4a2d20"), M("#f1efe9"), M(RED)
    block(None, M("#8fb6df"), 0, 0, -2, 1.3, 1.3, 0.1, 0.01)
    block(None, sh, 0, -0.58, -0.6, 0.92, 0.5, 0.4, 0.14)
    block(None, tie, 0, -0.50, -0.3, 0.12, 0.34, 0.2, 0.03)
    block(None, sk, 0, 0.0, -0.4, 0.50, 0.56, 0.4, 0.13)
    block(None, ha, 0, 0.25, -0.42, 0.58, 0.22, 0.5, 0.08)
    block(None, ha, -0.22, 0.12, -0.42, 0.14, 0.22, 0.44, 0.05)
    for x in (-0.11, 0.11):
        block(None, M("#222222"), x, 0.02, 0.0, 0.07, 0.10, 0.03, 0.01)
    block(None, M("#8b3a2e"), 0, -0.15, 0.0, 0.18, 0.04, 0.03, 0.01)
    render(OUT + "ui_portrait.png")


def sheet_():
    """Banner: a printed page feeding out of a printer slot."""
    stage(1040, 260)
    crumple(None, M("#ded9cc", 0.95), 9.4, 1.95, 12, 4, 0.26, 8, fold=0.42, edge=0.03).location = (0, -0.22, 0)
    r = empty((0, 0.86, 0.15), (14, 0, 0))
    block(r, M(BEIGE), 0, 0.0, 0, 10.0, 0.38, 0.5, 0.09)
    block(r, M(SLATE), 0, -0.14, 0.1, 9.6, 0.09, 0.46, 0.03)
    for i, c in enumerate((BLUE, AMBER, "#f6f3ee")):
        block(r, M(c), 4.3 + i * 0.22, 0.05, 0.44, 0.14, 0.11, 0.12, 0.03)
    render(OUT + "ui_sheet.png")


def clip_(x, y):
    cu = bpy.data.curves.new("clip", 'CURVE')
    cu.dimensions, cu.bevel_depth, cu.bevel_resolution = '3D', 0.028, 1
    sp = cu.splines.new('POLY')
    pts = [(-.1, -.12), (-.1, .22), (-.05, .28), (.05, .28), (.1, .22), (.1, -.28), (.05, -.34), (-.03, -.34), (-.04, -.26), (-.04, .12)]
    sp.points.add(len(pts) - 1)
    for p, q in zip(sp.points, pts):
        p.co = (q[0], q[1], 0, 1)
    cu.materials.append(M("#7f9fd6", 0.4))
    link(bpy.data.objects.new("clip", cu)).location = (x, y, 0.3)


def slip(name, col):
    """Pink slip for the Involuntary Redundancy clock."""
    stage(360, 190)
    crumple(None, M(col, 0.95), 3.1, 1.5, 6, 4, 0.2, 6, fold=0.32, edge=0.025, jit=0.25).location = (0, -0.06, 0)
    clip_(-1.2, 0.62)
    render(OUT + "ui_slip_%s.png" % name)


def slip_pink(): slip("pink", "#f29db2")
def slip_red(): slip("red", "#c9231c")


def sticky():
    stage(240, 240)
    crumple(None, M("#f2c230", 0.95), 1.9, 1.9, 5, 5, 0.16, 12, fold=0.36, edge=0.02, jit=0.25)
    render(OUT + "ui_sticky.png")


def panel(on):
    stage(190, 90)
    r = empty(rot=(22, 0, 0))
    block(r, M("#6d6c78"), 0, 0, -0.2, 1.7, 0.7, 0.2, 0.07)
    block(r, M("#39ff14", 0.5, 0.75) if on else M("#15211a"), 0, 0.0, -0.03, 1.48, 0.50, 0.06, 0.03)
    render(OUT + "ui_panel_%s.png" % ("on" if on else "off"))


def report():
    """Results page: a tall printed report feeding out of a printer slot."""
    stage(920, 680)
    crumple(None, M("#ded9cc", 0.95), 8.2, 5.95, 11, 8, 0.24, 21, fold=0.55, edge=0.03).location = (0, -0.3, 0)
    r = empty((0, 2.95, 0.15), (14, 0, 0))
    block(r, M(BEIGE), 0, 0.0, 0, 9.0, 0.44, 0.5, 0.1)
    block(r, M(SLATE), 0, -0.17, 0.1, 8.5, 0.1, 0.46, 0.03)
    for i, c in enumerate((BLUE, AMBER, "#f6f3ee")):
        block(r, M(c), 3.75 + i * 0.24, 0.05, 0.44, 0.16, 0.13, 0.12, 0.03)
    render(OUT + "ui_report.png")


def prism(m, n, r_out, r_in, z, d, cone=0.0):
    """Star or polygon plate; cone raises its middle so every facet shades differently."""
    bm = bmesh.new()
    ring = [bm.verts.new(((r_out if i % 2 == 0 else r_in) * math.sin(i * math.pi / n), (r_out if i % 2 == 0 else r_in) * math.cos(i * math.pi / n), z)) for i in range(2 * n)]
    low = [bm.verts.new((v.co.x, v.co.y, z - d)) for v in ring]
    top = bm.verts.new((0, 0, z + cone))
    for i in range(2 * n):
        j = (i + 1) % (2 * n)
        bm.faces.new((ring[j], ring[i], top))
        bm.faces.new((ring[i], ring[j], low[j], low[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh(bm, m)


RANKS = {"S": ("#f5b81f", "#d98a0c", "#e0332b"), "A": ("#4fc24a", "#2f8f3a", "#2f8f3a"), "B": ("#4d8fe0", "#2f66b0", "#2f66b0"),
         "C": ("#a56fd0", "#7a47a6", "#7a47a6"), "D": ("#9a9aa6", "#6d6d78", "#6d6d78"), "F": ("#e0332b", "#a31d18", "#4b4a55")}


def medal(k):
    """Award rosette for one rank (the letter is added in atlas.mjs)."""
    stage(240, 260)
    face, rim, tail = RANKS[k]
    for s in (-1, 1):
        o = block(None, M(tail), s * 0.36, -0.82, -0.5, 0.5, 1.0, 0.1, 0.04)
        o.rotation_euler = (0, 0, s * 0.28)
    prism(M(rim), 14 if k == "S" else 11, 1.1, 0.92, 0.0, 0.3, 0.1).location = (0, 0.13, 0)
    prism(M(face), 8, 0.82, 0.80, 0.25, 0.2, 0.14).location = (0, 0.13, 0)
    render(OUT + "ui_medal_%s.png" % k)


def medals():
    for k in RANKS:
        medal(k)


def panel_on(): panel(True)
def panel_off(): panel(False)


ALL = "head_neutral head_annoyed head_angry jambar fill_1 fill_2 fill_3 fill_hp fill_low ball tray badge portrait sheet_ slip_pink slip_red sticky panel_on panel_off report medals".split()
for a in ARGS or ALL:
    globals()[a]()
