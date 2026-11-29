# Cover-art pictures (no titles). blender -b --factory-startup -P scenes.py -- A B ...
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from covlib import *

ARGS = sys.argv[sys.argv.index("--") + 1:]
DRAFT = "draft" in ARGS
OUT = TEX


def start(**k):
    return reset(960 if DRAFT else 1920, 540 if DRAFT else 1080, samples=40 if DRAFT else 160, **k)


def pages():
    """Email pages, blank on the back (the sheets' printed side is their +Z side)."""
    ms = [img_mat("pg%d" % i, TEX + "page%d.png" % i, emit=0.12) for i in range(3)]
    for m in ms:
        nt = m.node_tree
        b = nt.nodes["Principled BSDF"]
        t = next(n for n in nt.nodes if n.type == 'TEX_IMAGE')
        g, x = nt.nodes.new("ShaderNodeNewGeometry"), nt.nodes.new("ShaderNodeMix")
        x.data_type = 'RGBA'
        x.inputs[7].default_value = (0.9, 0.9, 0.87, 1)
        nt.links.new(g.outputs["Backfacing"], x.inputs[0])
        nt.links.new(t.outputs[0], x.inputs[6])
        nt.links.new(x.outputs[2], b.inputs["Base Color"])
        nt.links.new(x.outputs[2], b.inputs["Emission Color"])
    return ms


def paper_mat(e=0.06):
    return mat("paper", (0.93, 0.93, 0.9), 0.9, emit=e)


def clip(objs, drop):
    """Remove furniture that would stand in front of the lens. drop(x, y, z) -> True removes the whole connected piece."""
    for o in objs:
        if o.type != 'MESH':
            continue
        bm = bmesh.new()
        bm.from_mesh(o.data)
        mw = o.matrix_world
        seen, dead = set(), []
        for v0 in bm.verts:
            if v0 in seen:
                continue
            isle, st = [], [v0]
            seen.add(v0)
            while st:
                v = st.pop()
                isle.append(v)
                for ed in v.link_edges:
                    w = ed.other_vert(v)
                    if w not in seen:
                        seen.add(w)
                        st.append(w)
            if any(drop(*(mw @ v.co)) for v in isle):
                dead += isle
        bmesh.ops.delete(bm, geom=dead, context='VERTS')
        bm.to_mesh(o.data)
        bm.free()


def arena(drop=None, debris=True):
    objs = load("arena/arena_maze.glb")
    if not debris:
        bpy.data.objects.remove(next(o for o in objs if o.name.startswith("Arena_Debris")))
        objs = [o for o in bpy.data.objects if o.type == 'MESH']
    if drop:
        bpy.context.view_layer.update()
        clip(objs, drop)
    load("arena/arena_enclosure.glb")
    ground(carpet(), 40, 0.17)


def burst(origin, cam, n, seed, ms, near=2.0, far=7.5, spread=(3.2, 1.8), wmin=0.35, wmax=0.5, centre=(0, 0), keepout=None):
    """Pages flying from the printer towards the camera."""
    r = random.Random(seed)
    o = Vector(origin)
    cm = cam.matrix_world
    k = 0
    while k < n:
        t = r.uniform(0.12, 0.9) ** 0.8
        tgt = cm @ Vector((centre[0] + r.uniform(-1, 1) * spread[0], centre[1] + r.uniform(-1, 1) * spread[1], -near))
        p = o.lerp(tgt, t)
        lc = cm.inverted() @ p
        x, y = lc.x / -lc.z, lc.y / -lc.z
        if keepout and any(x0 < x < x1 and y0 < y < y1 for x0, y0, x1, y1 in keepout):
            k += 0.1
            continue
        sheet(p, r.choice(ms), r.uniform(wmin, wmax), (r.uniform(20, 120), r.uniform(-50, 50), r.uniform(0, 360)), r.uniform(0.3, 0.9), r.randint(0, 99))
        k += 1


def A():
    """Rampage: low hero angle in the arena, printer on the right, pages blasting left and out."""
    start()
    world((0.035, 0.012, 0.05), 1.0)
    arena(lambda x, y, z: (y < -4.2 and abs(x) < 6 and z > 0.5) or (y < -5.0 and abs(x) < 5) or (y < -3.2 and abs(x + 0.2) < 2.2 and z > 0.75))
    root, hp, parts = printer((2.1, 0, 0.18), yaw=-22, trays=(0.55, 0.15, 0.75), lean=(0, 3))
    cam = camera((-0.2, -7.4, 0.75), (-0.1, 0, 2.65), 27, roll=-3)
    head_to(root, hp, (-0.4, -7.4, 1.6))
    hp.rotation_euler[1] += math.radians(5)
    ms = pages()
    burst((0.2, -0.2, 1.8), cam, 60, 3, ms, near=2.6, spread=(3.4, 1.9), centre=(-0.3, 0), keepout=[(-0.64, -0.17, -0.02, 0.34), (0.04, -0.14, 0.56, 0.36)])
    pm = paper_mat()
    r = random.Random(5)
    for i in range(9):
        paper_ball((r.uniform(-4, 0.6), r.uniform(-3.8, -2), 0.18 + 0.11), 0.13, pm, i)
    for i, (x, y, z, s) in enumerate(((0.5, -3.1, 2.15, .15), (3.4, -2.6, 2.3, .14))):
        paper_ball((x, y, z), s, pm, i + 20)
    st = mat("steam", (0.9, 0.88, 0.9), 1, emit=0.12)
    h = hp.matrix_world.translation + Vector((0, 0, 0.9))
    ax = (hp.matrix_world.to_3x3() @ Vector((1, 0, 0))).normalized()
    steam(h + ax * 0.9, ax, st, 8, 1.9, up=1.1, seed=1)
    steam(h - ax * 0.9, -ax, st, 8, 1.9, up=1.1, seed=2)
    for i, (x, y, s) in enumerate(((4.6, 1.0, 1.7), (5.4, 0.2, 1.2), (-4.7, 1.8, 1.3), (-5.6, 2.4, 1.8), (-1.6, 4.2, 1.4), (0.1, 5.0, 1.0))):
        flame((x, y, 0.15), s, i)
        point((x, y - 0.5, 1.2), (1, 0.35, 0.08), 90)
    area((-4, -6, 5), (2, 0, 2), (1, 0.62, 0.42), 480, 3)
    area((6, 5, 6), (2, 0, 3), (0.45, 0.3, 1), 1000, 3)
    area((1.0, -3.2, 3.6), (2.1, -0.6, 2.2), (1, 0.06, 0.03), 120, 1.2)
    area((0, -8, 2), (0, 0, 2), (0.6, 0.5, 0.9), 160, 4)
    render(OUT + "bgA.png")


def B():
    """The battle as the overhead camera sees it: rings of pages, co-workers throwing."""
    start()
    world((0.3, 0.32, 0.38), 0.35)
    arena(lambda x, y, z: y < -8 and abs(x) < 9 and z > 0.6, debris=False)
    root, hp, parts = printer((0, 0, 0.18), yaw=14, scale=1.45, trays=(0.5, 0.2, 0.7))
    cam = camera((0, -10.6, 12.6), (0, -0.35, 1.35), 30)
    head_to(root, hp, cam.location, 1.0)
    hp.location.z += 0.18
    ms = pages()
    r = random.Random(2)
    red = img_mat("spray", ROOT + "assets/images/paper-sheet.png", emit=0.6)
    for ring, (rad, n, ph) in enumerate(((4.1, 30, 0.1), (5.9, 40, 0.2), (7.8, 52, 0.0))):
        for i in range(n):
            a = 2 * math.pi * (i + ph) / n
            if i % (n // 4) in (0, 1, 2)[:2 + ring % 2]:
                continue   # the gaps players slip through
            sheet((rad * math.cos(a), rad * math.sin(a), 1.0), red, 0.56, (r.uniform(-14, 14), r.uniform(-14, 14), math.degrees(a) + 90), 0.35, i, ratio=1.35)
    pm = paper_mat(0.2)
    people = [((-4.7, -2.5), (0.05, 0.25, 0.8), (0.02, 0.02, 0.05), (0.75, 0.48, 0.34), (0.1, 0.04, 0.02), "throw", False),
              ((4.8, -2.2), (0.85, 0.1, 0.1), (0.05, 0.05, 0.08), (0.32, 0.17, 0.1), (0.01, 0.01, 0.01), "throw", True),
              ((-6.6, 1.9), (0.95, 0.65, 0.05), (0.08, 0.06, 0.04), (0.85, 0.6, 0.45), (0.5, 0.2, 0.05), "run", True),
              ((6.6, 1.9), (0.1, 0.6, 0.3), (0.03, 0.03, 0.06), (0.6, 0.36, 0.24), (0.02, 0.02, 0.02), "throw", False)]
    for (x, y), sh, pa, sk, ha, pose, lh in people:
        yaw = math.degrees(math.atan2(x, -y))
        worker((x, y, 0.18), yaw + (70 if pose == "run" else 0), sh, pa, sk, ha, pose, pm, 1.15, lh)
    # balls in flight
    for i, (x, y) in enumerate(((-4.7, -2.5), (4.8, -2.2), (6.6, 1.9))):
        for k, t in enumerate((0.35, 0.6)):
            p = Vector((x, y, 2.2)).lerp(Vector((0, 0, 2.8)), t) + Vector((0, 0, 1.2 * math.sin(math.pi * t)))
            paper_ball(p, 0.22, pm, i * 3 + k)
    for i in range(3):
        a = math.radians(30 + 60 * i)
        x, y = 8.6 * math.cos(a), 8.6 * math.sin(a)
        flame((x, y, 0.15), 1.5, i)
        point((x, y, 1.4), (1, 0.35, 0.08), 160)
    sun((28, 18, 0), (1, 0.93, 0.85), 1.15, 6)
    area((-9, 4, 7), (0, 0, 1), (0.2, 0.45, 1), 1500, 4)
    area((9, 4, 7), (0, 0, 1), (1, 0.25, 0.5), 1300, 4)
    area((0, -5, 6.5), (0, 0, 3), (1, 0.2, 0.1), 200, 2)
    render(OUT + "bgB.png")


def C():
    """Cut-out for the pop-art poster: printer square on, transparent."""
    start(transparent=True)
    world((1, 1, 1), 0.55)
    root, hp, parts = printer((0, 0, 0), yaw=-24, trays=(0.75, 0.25, 0.5), lean=(0, -4), face_emit=1.6)
    cam = camera((0, -11.5, 2.1), (0, 0, 2.15), 42)
    head_to(root, hp, (0, -9.5, 2.6))
    hp.rotation_euler[1] -= math.radians(6)
    hp.scale = (1.22,) * 3
    sun((35, -30, 0), (1, 0.97, 0.9), 1.9, 1)
    s = bpy.context.scene
    s.render.use_freestyle = True
    vl = bpy.context.view_layer
    vl.use_freestyle = True
    fs = vl.freestyle_settings
    ls = fs.linesets.new("L") if not fs.linesets else fs.linesets[0]
    ls.select_silhouette = ls.select_border = ls.select_crease = True
    ls.linestyle = ls.linestyle or bpy.data.linestyles.new("LS")
    ls.linestyle.thickness = 2.5 if DRAFT else 5
    ls.linestyle.color = (0.02, 0.02, 0.05)
    render(OUT + "bgC.png")


def CP():
    """Loose cut-outs for the pop-art poster: one ball and three pages."""
    for name in ("ball", "pg0", "pg1", "pg2"):
        reset(700, 700, samples=96, transparent=True)
        world((0.8, 0.88, 1), 0.28)
        camera((0, -4, 0), (0, 0, 0), 60)
        sun((40, -35, 0), (1, 1, 1), 2.0, 2)
        if name == "ball":
            paper_ball((0, 0, 0), 0.92, mat("p", (0.95, 0.95, 0.93), 0.9), 4)
        else:
            i = int(name[-1])
            sheet((0, 0, 0), img_mat("p", TEX + "page%d.png" % i, emit=0.1), 1.25, ((70, 25, 20), (110, -30, -35), (60, -10, 60))[i], 0.75, i * 3 + 1)
        render(OUT + "cut_%s.png" % name)


def D():
    """The printout: the page with the title pours out of the output slot towards the camera."""
    start()
    world((0.02, 0.03, 0.07), 1.0)
    arena(lambda x, y, z: (y < -6 and abs(x) < 7 and z > 0.6) or (y < -3.0 and abs(x) < 2.75 and z > 0.22))
    root, hp, parts = printer((0, 0, 0.18), yaw=90, trays=(0.1, 0.5, 0.2))   # output side (-X) towards -Y camera
    for n in ("Printer_Output_Paper",):
        parts[n].hide_render = True
    cam = camera((0.0, -12.6, 6.4), (0.0, -1.0, 1.36), 31.5)
    head_to(root, hp, (0, -12.6, 6.4), 0.9)
    hp.scale = (1.3,) * 3
    # ribbon path in (y, z, half width); the slot is at y -1.9, z 1.74
    path = [(-1.86, 1.75, .60), (-2.1, 1.86, .72), (-2.4, 1.90, 1.0), (-2.75, 1.80, 1.4), (-3.15, 1.52, 1.8), (-3.6, 1.14, 2.1),
            (-4.2, 0.74, 2.35), (-4.8, 0.46, 2.5), (-5.35, 0.33, 2.55)]
    # Catmull-Rom through the points
    pts = []
    for i in range(len(path) - 1):
        p = [Vector(path[max(0, min(len(path) - 1, i + k))]) for k in (-1, 0, 1, 2)]
        for s in range(8):
            t = s / 8
            pts.append(0.5 * ((2 * p[1]) + (p[2] - p[0]) * t + (2 * p[0] - 5 * p[1] + 4 * p[2] - p[3]) * t * t + (3 * p[1] - p[0] - 3 * p[2] + p[3]) * t ** 3))
    pts.append(Vector(path[-1]))
    L = [0]
    for a, b in zip(pts, pts[1:]):
        L.append(L[-1] + (a.xy - b.xy).length)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UV")
    nx = 20
    rows = []
    for q, l in zip(pts, L):
        v = l / L[-1]
        rows.append([(bm.verts.new(((i / nx - 0.5) * 2 * q.z, q.x, q.y + 0.05 * v * math.sin(i / nx * 6.3 + 5 * v))), (i / nx, 1 - v)) for i in range(nx + 1)])
    for a, b in zip(rows, rows[1:]):
        for i in range(nx):
            q4 = (b[i], b[i + 1], a[i + 1], a[i])
            f = bm.faces.new([x[0] for x in q4])
            for lo, x in zip(f.loops, q4):
                lo[uv].uv = x[1]
    rib = mesh(bm, img_mat("memo", TEX + "memo.png", emit=0.16), smooth=True)
    print("RIBBON LEN", L[-1])
    # the paper ball sits on the sheet where the i's dot belongs (COVER_DOT = u,v of the memo picture)
    u, v = [float(x) for x in os.environ.get("COVER_DOT", "0.7,0.5").split(",")]
    k = min(range(len(L)), key=lambda i: abs(L[i] / L[-1] - v))
    q, q2 = pts[k], pts[min(k + 1, len(pts) - 1)]
    tan = Vector((0, q2.x - q.x, q2.y - q.y)).normalized()
    nrm = Vector((1, 0, 0)).cross(tan)
    nrm = nrm if nrm.z > 0 else -nrm
    br = float(os.environ.get("COVER_BALL", "0.105"))
    paper_ball(Vector(((u - 0.5) * 2 * q.z, q.x, q.y)) + nrm * br * 0.8, br, mat("pb", (0.62, 0.61, 0.58), 0.9), 4)
    ms = pages()
    burst((0, -1.9, 1.9), cam, 34, 8, ms, near=2.6, spread=(3.2, 1.5), centre=(0, 0.5), keepout=[(-0.3, -0.5, 0.3, 0.4)])
    pm = paper_mat()
    st = mat("steam", (0.9, 0.9, 0.95), 1, emit=0.1)
    h = hp.matrix_world.translation + Vector((0, 0, 0.9))
    ax = (hp.matrix_world.to_3x3() @ Vector((1, 0, 0))).normalized()
    steam(h + ax * 0.9, ax, st, 8, 2.2, up=0.9, seed=1)
    steam(h - ax * 0.9, -ax, st, 8, 2.2, up=0.9, seed=2)
    area((-3.5, -6, 5.5), (0, -3, 1), (1, 0.93, 0.8), 400, 2.5)
    area((5, 4, 5), (0, 0, 2.5), (0.25, 0.5, 1), 900, 3)
    area((-6, 3, 4), (0, 0, 2.5), (1, 0.15, 0.1), 650, 3)
    area((0, -12, 7), (0, -2, 1.5), (0.75, 0.8, 1), 260, 6)
    area((0, -2.6, 4.2), (0, -2.6, 1.2), (1, 0.07, 0.04), 18, 1.0)
    render(OUT + "bgD.png")


def E():
    """Co-workers versus the boss: backs to us, the printer towering in red haze."""
    start()
    world((0.16, 0.012, 0.01), 0.7)
    ground(mat("floor", (0.07, 0.03, 0.035), 0.35), 80, 0.0)
    root, hp, parts = printer((0, 3.2, 0), yaw=-12, scale=1.36, trays=(0.4, 0.1, 0.6), face_emit=3.2)
    cam = camera((0, -11.0, 1.6), (0, 0, 1.95), 30)
    head_to(root, hp, (0, -8.4, 0.2))
    hp.scale = (1.2,) * 3
    pm = paper_mat(0.25)
    P = [(-4.15, -2.6, -22, (0.06, 0.2, 0.7), (0.1, 0.04, 0.02), "throw", False), (-2.15, -3.4, -12, (0.8, 0.55, 0.06), (0.45, 0.18, 0.05), "throw", True),
         (2.15, -3.4, 12, (0.75, 0.08, 0.08), (0.01, 0.01, 0.01), "throw", False), (4.0, -2.4, 22, (0.08, 0.5, 0.28), (0.02, 0.01, 0.01), "throw", True)]
    for x, y, yaw, sh, ha, pose, lh in P:
        worker((x, y, 0), yaw, sh, (0.02, 0.02, 0.04), (0.6, 0.38, 0.27), ha, pose, pm, 1.1, lh)
    for i, (x, y, z) in enumerate(((-2.6, -0.4, 3.0), (2.5, 0.2, 2.6), (3.4, -0.9, 3.5), (-1.5, 0.8, 3.7), (-3.6, 0.2, 2.2))):
        paper_ball((x, y, z), 0.18, pm, i + 2)
    ms = pages()
    burst((0, 2.0, 3.6), cam, 46, 12, ms, near=2.8, spread=(4.6, 2.4), centre=(0, 0.9), keepout=[(-0.21, -0.1, 0.21, 0.45), (-0.8, -0.5, 0.8, 0.07)])
    st = mat("steam", (0.8, 0.55, 0.5), 1, emit=0.08)
    h = hp.matrix_world.translation + Vector((0, 0, 1.5))
    ax = (hp.matrix_world.to_3x3() @ Vector((1, 0, 0))).normalized()
    steam(h + ax * 1.5, ax, st, 9, 3.2, 0.25, 0.8, up=1.2, seed=1)
    steam(h - ax * 1.5, -ax, st, 9, 3.2, 0.25, 0.8, up=1.2, seed=2)
    for i, (x, y, s) in enumerate(((-6.2, 3, 2.4), (-7.6, 4.5, 3.0), (6.2, 3, 2.3), (7.8, 4.5, 3.1), (-4.6, 6, 2.0), (4.7, 6, 2.1), (-9.6, 6, 3.2), (9.8, 6, 3.2))):
        flame((x, y, -0.05), s, i)
        point((x, y - 0.6, 1.5), (1, 0.3, 0.06), 260)
    # glowing haze behind the boss
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=30)
    m = bpy.data.materials.new("haze")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out, em, rp, gr, mp, tc = [nt.nodes.new(n) for n in ("ShaderNodeOutputMaterial", "ShaderNodeEmission", "ShaderNodeValToRGB", "ShaderNodeTexGradient", "ShaderNodeMapping", "ShaderNodeTexCoord")]
    gr.gradient_type = 'SPHERICAL'
    mp.inputs["Scale"].default_value = (0.07, 0.085, 1)
    mp.inputs["Location"].default_value = (0, -0.0, 0)
    rp.color_ramp.elements[0].color = (0.03, 0.002, 0.012, 1)
    rp.color_ramp.elements[1].color = (1.0, 0.36, 0.05, 1)
    rp.color_ramp.elements.new(0.45).color = (0.42, 0.02, 0.015, 1)
    for a, b in ((tc.outputs["Object"], mp.inputs[0]), (mp.outputs[0], gr.inputs[0]), (gr.outputs[0], rp.inputs[0]), (rp.outputs[0], em.inputs[0]), (em.outputs[0], out.inputs[0])):
        nt.links.new(a, b)
    o = mesh(bm, m)
    o.location = (0, 13, 4.5)
    o.rotation_euler = (math.radians(90), 0, 0)
    area((-5, -5, 6), (0, 3, 3), (1, 0.75, 0.6), 520, 3)
    area((6, -3, 5), (0, 3, 3), (1, 0.2, 0.1), 520, 3)
    area((0, 9, 9), (0, -2, 1), (1, 0.3, 0.1), 2200, 5)
    area((0, -9, 4), (0, -2, 1), (0.5, 0.45, 0.8), 200, 5)
    render(OUT + "bgE.png")


for a in ARGS:
    if a in globals() and a.isupper():
        globals()[a]()
