# Wreckage round the printer (owner request 2026-11-29): broken office furniture, paper and toner
# littering the plaza inside the inner ring, thickest next to the printer. Run by arena_environment.py
# (shares its globals) once the cables are laid, so the cables never move because of it.
#   - The wrecks are the office's own models (P[...]), snapped, crushed, toppled and torn apart here.
#   - Visual only: no colliders. The paper spray is ray-cast against the maze colliders, so a solid
#     wreck next to the printer would swallow the attack.
#   - Wrecks stay inside DEBRIS_R; from there to PAPER_R only flat sheets and small chips, so the
#     corridor and the deploy ring stay clear.
#   - Nothing but toner lies on a cable, and nothing cuts into a divider.
import random
from mathutils import noise as _noise

DEBRIS_R0 = 3.15          # cable collar (2.95) + a gap
DEBRIS_R = 8.5            # wrecks end where the printer corridor starts
PAPER_R = 10.2            # sheets and chips end before the deploy / respawn ring
DEBRIS_MAX_H = 1.35
_rng = random.Random(29)
C_DEBRIS = new_coll("Layout_Debris")

M_SPLINTER = mat("M_Debris_Splinter", (0.93, 0.80, 0.58), 0.95)   # raw wood / foam inside a break
M_TONER = mat("M_Debris_Toner", (0.035, 0.03, 0.045), 0.95)
M_CRACK = mat("M_Debris_Crack", (0.80, 0.95, 1.0), 0.4)


# ------------------------------------------------ breaking tools (a piece = bmesh + material list)
def lighten(bm, deg=2.0):
    """Merge coplanar faces of one material (the cuts leave many)."""
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(deg), use_dissolve_boundaries=False, verts=bm.verts[:],
                             edges=bm.edges[:], delimit={'MATERIAL'})


def piece(pname):
    bm = bmesh.new()
    me = P[pname]["mesh"]
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    for f in bm.faces:
        f.smooth = False
    lighten(bm)
    return bm, list(me.materials)


def slot(mats, m):
    if m not in mats:
        mats.append(m)
    return mats.index(m)


def axis_vec(i, v=1.0):
    a = Vector((0, 0, 0))
    a[i] = v
    return a


def _cut(bm, co, no, mi):
    """Remove everything on the +no side and cap the cut with material mi."""
    r = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-5, plane_co=co,
                               plane_no=no, clear_outer=True)
    edges = [e for e in r["geom_cut"] if isinstance(e, bmesh.types.BMEdge) and len(e.link_faces) == 1]
    if not edges:
        return
    for f in bmesh.ops.triangle_fill(bm, use_beauty=True, edges=edges)["geom"]:
        if isinstance(f, bmesh.types.BMFace):
            f.normal_update()
            if f.normal.dot(no) < 0:
                f.normal_flip()
            f.material_index = mi
            f.smooth = False


def snap(pc, axis, along, t, side, teeth=4, amp=0.1, slant=0.0, seed=0, inner=None):
    """Break a piece across `axis` at t with a zigzag edge running `along`; keeps the low (side -1) or
    high (side +1) half. Two halves of one break use the same seed, so they fit together."""
    bm, mats = pc
    rnd = random.Random(seed)
    third = 3 - axis - along
    lo = min(v.co[along] for v in bm.verts) - 1e-3
    hi = max(v.co[along] for v in bm.verts) + 1e-3
    cuts = [lo + (hi - lo) * (k + (rnd.uniform(-0.3, 0.3) if 0 < k < teeth else 0)) / teeth for k in range(teeth + 1)]
    off = [t + amp * (1 if k % 2 else -1) * rnd.uniform(0.45, 1.0) for k in range(teeth + 1)]
    mi = slot(mats, inner or M_SPLINTER)
    JOINT = 9999
    out = bmesh.new()
    for k in range(teeth):
        s = bm.copy()
        if k > 0:
            _cut(s, axis_vec(along, cuts[k]), axis_vec(along, -1), JOINT)
        if k < teeth - 1:
            _cut(s, axis_vec(along, cuts[k + 1]), axis_vec(along, 1), JOINT)
        p0 = axis_vec(along, cuts[k])
        p0[axis] = off[k]
        d = axis_vec(along, cuts[k + 1] - cuts[k])
        d[axis] = off[k + 1] - off[k]
        c = axis_vec(third)
        c[axis] = slant
        no = d.cross(c)
        if no[axis] * side > 0:
            no = -no
        _cut(s, p0, no.normalized(), mi)
        bmesh.ops.delete(s, geom=[f for f in s.faces if f.material_index == JOINT], context='FACES_ONLY')
        me = bpy.data.meshes.new("tmp_snap")
        s.to_mesh(me)
        s.free()
        out.from_mesh(me)
        bpy.data.meshes.remove(me)
    bm.free()
    bmesh.ops.remove_doubles(out, verts=out.verts, dist=1e-4)
    lighten(out)
    return out, mats


def slice_at(pc, axis, values):
    """Extra edge loops, so a crush has something to bend."""
    bm = pc[0]
    for v in values:
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-5,
                               plane_co=axis_vec(axis, v), plane_no=axis_vec(axis))
    return pc


def crush(pc, amount, scale=2.5, seed=0):
    """Dent a piece with smooth noise."""
    for v in pc[0].verts:
        v.co += _noise.noise_vector(v.co * scale + Vector((seed * 7.3, seed * 3.1, seed))) * amount
    return pc


def warp(pc, fn):
    for v in pc[0].verts:
        v.co = Vector(fn(*v.co))
    return pc


def bite(pc, co, no, inner):
    """Break one corner off."""
    _cut(pc[0], Vector(co), Vector(no).normalized(), slot(pc[1], inner))
    return pc


def cracks(pc, x, z, reach, n, seed=0):
    """Thin light wedges radiating over a screen's display (front = -Y)."""
    bm, mats = pc
    rnd = random.Random(seed)
    mi = slot(mats, M_CRACK)
    y = min(v.co.y for v in bm.verts if v.co.z > 0.2) - 0.003
    o = Vector((x, y, z))
    for k in range(n):
        a = 2 * math.pi * (k + rnd.uniform(-0.3, 0.3)) / n
        d = Vector((math.cos(a), 0, math.sin(a)))
        s = Vector((-math.sin(a), 0, math.cos(a)))
        mid = o + d * reach * rnd.uniform(0.35, 0.5) + s * rnd.uniform(-0.03, 0.03)
        end = o + d * reach * rnd.uniform(0.75, 1.0)
        for q in ((o - s * 0.008, mid - s * 0.006, mid + s * 0.006, o + s * 0.008), (mid - s * 0.006, end, mid + s * 0.006)):
            f = bm.faces.new([bm.verts.new(p) for p in q])
            f.normal_update()
            if f.normal.y > 0:
                f.normal_flip()
            f.material_index = mi
    return pc


def debris(name, pc):
    """Register a broken piece; origin at the middle of its bounds, unused materials dropped."""
    bm, mats = pc
    cs = [v.co for v in bm.verts]
    mid = Vector([(min(c[i] for c in cs) + max(c[i] for c in cs)) / 2 for i in range(3)])
    for v in bm.verts:
        v.co -= mid
    used = sorted({f.material_index for f in bm.faces})
    for f in bm.faces:
        f.material_index = used.index(f.material_index)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    make_proto("debris_" + name, bm, [mats[k] for k in used])


def boxes(*specs):
    """New piece from printer-style boxes: (size, centre, material, bevel, matrix)."""
    bm = bmesh.new()
    for s in specs:
        prop_box(bm, s[0], s[1], s[2], s[3] if len(s) > 3 else 0.0, xf=s[4] if len(s) > 4 else None)
    return bm, list(PROP_MATS)


# ------------------------------------------------ broken furniture
P_BLACK = PROP_MATS[BLACK]
for nm, side in (("desk_l", -1), ("desk_r", 1)):
    debris(nm, snap(piece("desk"), 0, 1, 0.12, side, 5, 0.13, 0.3, 3))
debris("desk_leg", snap(piece("desk"), 0, 1, -0.45, -1, 4, 0.1, 0.4, 8))
debris("table_l", snap(piece("meeting_table"), 0, 1, -0.25, -1, 6, 0.16, 0.4, 5))
debris("table_r", snap(piece("meeting_table"), 0, 1, 0.45, 1, 5, 0.18, -0.4, 6))
for nm, src_, w, t, side, sd in (("panel_blue_a", "panel_blue", 1.5, 0.9, -1, 11),
                                 ("panel_blue_b", "panel_blue", 1.5, 0.75, 1, 12),
                                 ("panel_grey_a", "panel_grey", 1.6, 0.95, -1, 13),
                                 ("panel_grey_b", "panel_grey", 1.3, 0.6, 1, 14),
                                 ("panel_dark_a", "panel_divider", 1.4, 1.0, -1, 15)):
    debris(nm, snap(warp(piece(src_), lambda x, y, z, w=w: (x * w, y, z)), 2, 0, t, side, 5, 0.2, 0.5, sd))
for nm, src_, sd in (("scrap_blue", "panel_blue", 33), ("scrap_grey", "panel_grey", 34), ("scrap_dark", "panel_divider", 35)):
    pc = snap(warp(piece(src_), lambda x, y, z: (x * 0.8, y, z)), 2, 0, 0.55, -1, 3, 0.16, 0.5, sd)
    debris(nm, snap(pc, 0, 2, 0.12, -1, 3, 0.14, -0.4, sd + 5))
pc = slice_at(warp(piece("panel_blue"), lambda x, y, z: (x * 1.6, y, z)), 2, (0.45, 0.7, 0.95))
pc = warp(pc, lambda x, y, z: (x, y + 0.55 * max(0.0, z - 0.45) ** 1.4, z))
debris("panel_bent", snap(pc, 0, 2, 0.35, -1, 4, 0.14, 0.5, 16))
debris("glass_frame", snap(piece("glass_wall"), 0, 2, 0.1, -1, 6, 0.25, 0.3, 17))
debris("chair_top", snap(piece("chair_red"), 2, 0, 0.36, 1, 3, 0.04, 0.0, 18, M_PANEL_FRAME))
debris("chair_base", snap(piece("chair_red"), 2, 0, 0.36, -1, 3, 0.04, 0.0, 18, M_PANEL_FRAME))
debris("chair_yellow", crush(piece("chair_yellow"), 0.07, 2.2, 2))
debris("chair_blue", warp(piece("chair_blue"), lambda x, y, z: (x + 0.35 * max(0.0, z - 0.5), y + 0.5 * max(0.0, z - 0.5) ** 1.3, z)))
debris("chair_wood", snap(piece("chair_wood"), 0, 1, 0.05, -1, 3, 0.07, 0.4, 19))
debris("chair_wood_back", snap(piece("chair_wood"), 2, 0, 0.5, 1, 4, 0.07, 0.3, 20))


def cabinet(open_drawers, missing):
    """The office filing cabinet closed on every side (the standing one has no back/bottom faces)."""
    sp = [((CAB_W, _bd + 0.02, 0.08), (0, _yb - (_bd + 0.02) / 2, 0.04), BASE),
          ((CAB_W - 0.02, _bd, CAB_H - 0.12), (0, _yb - _bd / 2, 0.08 + (CAB_H - 0.12) / 2), BODY, 0.014),
          ((CAB_W, _bd + 0.02, 0.018), (0, _yb - (_bd + 0.02) / 2, CAB_H - 0.075), BLUE),
          ((CAB_W, _bd + 0.02, 0.05), (0, _yb - (_bd + 0.02) / 2, CAB_H - 0.025), DARK, 0.012)]
    for k in range(3):
        zc = 0.245 + k * 0.31
        if k in missing:
            sp.append(((0.31, 0.012, 0.275), (0, _yf - 0.004, zc), BLACK))      # the empty slot
            continue
        pull = open_drawers.get(k, 0.0)
        sp += [((0.31, 0.03, 0.275), (0, _yf - 0.015 - pull, zc), BODY),
               ((0.15, 0.035, 0.032), (0, -CAB_D / 2 + 0.0175 - pull, zc + 0.06), BLUE),
               ((0.10, 0.004, 0.05), (0, _yf - 0.032 - pull, zc - 0.02), PAPER)]
        if pull:
            sp += [((0.29, pull, 0.20), (0, _yf - pull / 2, zc - 0.03), BASE),
                   ((0.25, pull * 0.9, 0.03), (0, _yf - pull / 2, zc + 0.085), PAPER)]
    return boxes(*sp)


debris("cabinet_a", crush(slice_at(cabinet({2: 0.28, 1: 0.12}, (0,)), 2, (0.4, 0.75)), 0.06, 2.0, 1))
debris("cabinet_b", crush(warp(slice_at(cabinet({}, (1,)), 2, (0.35, 0.6, 0.85)),
                               lambda x, y, z: (x * (1.15 if z < 0.7 else 1.0) + 0.16 * max(0.0, z - 0.5), y, z * 0.85)), 0.05, 2.4, 4))
debris("cabinet_half", snap(cabinet({0: 0.2}, ()), 2, 0, 0.62, -1, 4, 0.1, 0.4, 21, P_BLACK))
debris("drawer", crush(boxes(((0.31, 0.03, 0.275), (0, -0.25, 0.14), BODY), ((0.15, 0.035, 0.032), (0, -0.275, 0.19), BLUE),
                             ((0.28, 0.46, 0.02), (0, 0, 0.02), BASE), ((0.015, 0.46, 0.2), (-0.14, 0, 0.11), BASE),
                             ((0.015, 0.46, 0.2), (0.14, 0, 0.11), BASE), ((0.28, 0.015, 0.2), (0, 0.23, 0.11), BASE),
                             ((0.25, 0.3, 0.12), (0, 0.02, 0.09), PAPER)), 0.03, 3.0, 2))
debris("screen_head", cracks(snap(piece("screen"), 2, 0, 0.10, 1, 2, 0.015, 0, 22, M_PANEL_FRAME), -0.07, 0.30, 0.2, 7, 1))
debris("screen_stand", snap(piece("screen"), 2, 0, 0.10, -1, 2, 0.015, 0, 22, M_PANEL_FRAME))
debris("screen_half", cracks(snap(piece("screen"), 0, 2, 0.06, -1, 5, 0.06, 0.3, 23, M_CRACK), -0.10, 0.28, 0.15, 6, 2))
debris("laptop_lid", snap(piece("laptop"), 2, 0, 0.05, 1, 3, 0.012, 0, 24, M_PANEL_FRAME))
debris("laptop_base", snap(snap(piece("laptop"), 2, 0, 0.05, -1, 3, 0.012, 0, 24, M_PANEL_FRAME),
                           0, 1, 0.1, -1, 2, 0.05, 0.3, 25, M_PANEL_FRAME))
debris("box", crush(warp(piece("box"), lambda x, y, z: (x * 1.12, y * 1.1, z * (0.62 + 0.25 * x))), 0.06, 3.0, 5))
debris("box_flat", crush(warp(piece("box"), lambda x, y, z: (x * 1.35, y * 1.3, z * 0.22)), 0.04, 4.0, 6))
debris("plant_top", snap(piece("plant"), 2, 0, 0.34, 1, 3, 0.05, 0.2, 26))
debris("plant_pot", snap(piece("plant"), 2, 0, 0.30, -1, 4, 0.08, 0.2, 27, bpy.data.materials["K_woodDark"]))
_cac = piece("cactus")
lighten(_cac[0], 14)
debris("cactus", snap(_cac, 2, 0, 0.12, 1, 3, 0.05, 0.3, 32, bpy.data.materials["K_woodDark"]))
debris("shelf_a", snap(piece("bookcase_open"), 2, 0, 1.05, -1, 5, 0.16, 0.4, 28))
debris("shelf_b", snap(piece("bookcase_open"), 2, 0, 1.2, 1, 5, 0.16, 0.4, 28))
debris("drawers_l", snap(piece("drawers"), 0, 2, 0.1, -1, 4, 0.14, 0.4, 29))
debris("counter", snap(piece("counter"), 0, 2, 0.15, -1, 5, 0.12, 0.4, 30))
debris("coffee", crush(bite(piece("coffee"), (0.14, -0.1, 0.3), (1, -0.6, 0.8), P_BLACK), 0.03, 5, 7))
debris("fridge", crush(slice_at(piece("fridge"), 2, (0.45, 0.9)), 0.09, 1.8, 8))
# The office copier is the boss's little brother: one of them has been torn in two.
_to = bpy.data.objects.new("tmp_cop", P["copier"]["mesh"].copy())
scn.collection.objects.link(_to)
_md = _to.modifiers.new("d", 'DECIMATE')
_md.ratio = 0.42
_me2 = bpy.data.meshes.new_from_object(_to.evaluated_get(bpy.context.evaluated_depsgraph_get()))
bpy.data.objects.remove(_to)
for nm, side in (("copier_l", -1), ("copier_r", 1)):
    bm = bmesh.new()
    bm.from_mesh(_me2)
    for f in bm.faces:
        f.smooth = False
    lighten(bm, 6)
    debris(nm, crush(snap((bm, list(P["copier"]["mesh"].materials)), 0, 1, 0.10, side, 4, 0.12, 0.35, 31, P_BLACK), 0.03, 2.5, 9))


# ------------------------------------------------ small change: splinters, chips, paper, toner
def chip(sx, sy, sz, m, seed):
    rnd = random.Random(seed)
    bm = bmesh.new()
    b = [bm.verts.new((sx * (x + rnd.uniform(-.15, .15)), sy * (y + rnd.uniform(-.15, .15)), 0))
         for x, y in ((-0.5, -0.35), (0.15, -0.5), (0.5, 0.1), (-0.1, 0.5))]
    t = [bm.verts.new((v.co.x * rnd.uniform(.6, 1), v.co.y * rnd.uniform(.6, 1), sz)) for v in b]
    bm.faces.new(b[::-1])
    bm.faces.new(t)
    for k in range(4):
        bm.faces.new((b[k], b[(k + 1) % 4], t[(k + 1) % 4], t[k]))
    return bm, [m]


_wood = bpy.data.materials["K_wood"]
CHIPS = []
for k, (sx, sy, sz, m) in enumerate(((0.42, 0.07, 0.035, _wood), (0.30, 0.10, 0.03, M_SPLINTER), (0.55, 0.13, 0.04, _wood),
                                     (0.22, 0.18, 0.05, PROP_MATS[BODY]), (0.16, 0.12, 0.06, PROP_MATS[BLUE]),
                                     (0.26, 0.2, 0.04, M_CUBE_BLUE), (0.24, 0.17, 0.05, M_CUBE_GREY),
                                     (0.18, 0.14, 0.04, PROP_MATS[DARK]))):
    debris("chip_%d" % k, chip(sx, sy, sz, m, 40 + k))
    CHIPS.append("debris_chip_%d" % k)

SHEETS = []
for k, curl in enumerate((0.0, 0.10, 0.16)):
    bm = bmesh.new()
    xs, zs = ((-0.15, 0.15), (0.0, 0.0)) if curl == 0 else ((-0.15, 0.04, 0.15), (0.0, curl * 0.25, curl))
    rows = [[bm.verts.new((x, y, z)) for x, z in zip(xs, zs)] for y in (-0.105, 0.105)]
    for q in range(len(xs) - 1):
        bm.faces.new((rows[0][q], rows[0][q + 1], rows[1][q + 1], rows[1][q]))
    if curl:                                            # the lifted end also shows its underside
        bm.faces.new([bm.verts.new(v.co) for v in (rows[1][1], rows[1][2], rows[0][2], rows[0][1])])
    debris("sheet_%d" % k, (bm, [M_PAPER]))
    SHEETS.append("debris_sheet_%d" % k)
bm = bmesh.new()
bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.085)
for v in bm.verts:
    v.co *= 1 + 0.35 * _noise.noise(v.co * 30)
debris("paper_ball", (bm, [M_PAPER]))
debris("ream", crush(boxes(*[((0.30, 0.21, 0.03), (0.05 * k - 0.05, 0.02 * (k % 2), 0.015 + 0.03 * k), PAPER if k else BLUE, 0.0,
                              Matrix.Rotation(0.18 * k, 4, 'Z')) for k in range(4)]), 0.01, 4, 3))
for k in range(3):                                      # toner bursts: spiky flat splats, long end = +X
    rnd = random.Random(60 + k)
    bm = bmesh.new()
    vs = []
    for q in range(18):
        a = 2 * math.pi * q / 18
        r_ = (0.8 if q % 2 else 0.48) * rnd.uniform(0.7, 1.15)
        vs.append(bm.verts.new((r_ * math.cos(a) * (1.7 if math.cos(a) > 0 else 0.8), r_ * math.sin(a) * 0.75, 0)))
    c = bm.verts.new((0, 0, 0))
    for q in range(18):
        bm.faces.new((c, vs[q], vs[(q + 1) % 18]))
    debris("toner_%d" % k, (bm, [M_TONER]))


# ------------------------------------------------ 2D helpers
def convex(pts):
    pts = sorted(set((round(x, 4), round(y, 4)) for x, y in pts))
    if len(pts) < 3:
        return pts

    def half(ps):
        o = []
        for q in ps:
            while len(o) > 1 and (o[-1][0] - o[-2][0]) * (q[1] - o[-2][1]) - (o[-1][1] - o[-2][1]) * (q[0] - o[-2][0]) <= 0:
                o.pop()
            o.append(q)
        return o[:-1]
    return half(pts) + half(pts[::-1])


def edges_of(poly):
    return list(zip(poly, poly[1:] + poly[:1]))


def poly_pt(poly, x, y):
    """Distance from a point to a convex polygon (0 inside)."""
    inside, best = True, 1e9
    for a, b in edges_of(poly):
        dx, dy = b[0] - a[0], b[1] - a[1]
        if dx * (y - a[1]) - dy * (x - a[0]) < 0:
            inside = False
        ln = dx * dx + dy * dy
        t = max(0, min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / ln)) if ln else 0
        best = min(best, math.hypot(x - a[0] - t * dx, y - a[1] - t * dy))
    return 0.0 if inside else best


def apart(p, q, gap):
    """Convex polygons at least gap apart along some edge normal."""
    for a_, b_ in ((p, q), (q, p)):
        for a, b in edges_of(a_):
            ln = math.dist(a, b) or 1e-9
            nx, ny = (b[1] - a[1]) / ln, (a[0] - b[0]) / ln
            if min((v[0] - a[0]) * nx + (v[1] - a[1]) * ny for v in b_) >= gap:
                return True
    return False


# ------------------------------------------------ resting poses
_poses = {}


def poses(name):
    """Every way the piece can lie on the floor without rocking: (local direction facing down, rotation)."""
    if name in _poses:
        return _poses[name]
    bm = bmesh.new()
    bm.from_mesh(P[name]["mesh"])
    tot, com = 0.0, Vector()
    for f in bm.faces:                                  # surface centroid stands in for the centre of mass
        a = f.calc_area()
        tot += a
        com += f.calc_center_median() * a
    com /= tot or 1
    h = bmesh.ops.convex_hull(bm, input=bm.verts[:], use_existing_faces=False)
    hull = [f for f in h["geom"] if isinstance(f, bmesh.types.BMFace)]
    co = [v.co.copy() for v in {v for f in hull for v in f.verts}]
    mid = sum(co, Vector()) / len(co)
    seen, res = [], []
    for f in hull:
        f.normal_update()
        n = f.normal.copy()
        if n.dot(f.calc_center_median() - mid) < 0:
            n = -n
        if f.calc_area() < 1e-5 or any(n.dot(s) > 0.995 for s in seen):
            continue
        seen.append(n)
        d = max(c.dot(n) for c in co)
        q = n.rotation_difference(Vector((0, 0, -1)))
        base = convex([(q @ c).xy[:] for c in co if d - c.dot(n) < 0.025])
        cx, cy = (q @ com).xy
        if len(base) >= 3 and all((b[0] - a[0]) * (cy - a[1]) - (b[1] - a[1]) * (cx - a[0]) > 0.005 * math.dist(a, b)
                                  for a, b in edges_of(base)):
            res.append((n, q))
    bm.free()
    if not res:
        n = Vector((0, 0, -1))
        res = [(n, n.rotation_difference(n))]
    _poses[name] = res
    return res


def outline(name, q, yaw):
    r = Matrix.Rotation(yaw, 3, 'Z') @ q.to_matrix()
    co = [r @ v.co for v in P[name]["mesh"].vertices]
    return r, convex([(c.x, c.y) for c in co]), min(c.z for c in co), max(c.z for c in co)


_cable_pts = [(a[0] + (b[0] - a[0]) * k / 4, a[1] + (b[1] - a[1]) * k / 4)
              for pts3 in CABLE_POINTS for pa, pb in zip(pts3, pts3[1:]) for a, b in ((pa, pb),)
              if min(math.hypot(*a[:2]), math.hypot(*b[:2])) < 11.5 for k in range(5)]
_wall_polys = [convex(footprint(o)) for o in C_MAZE.objects if o.location.xy.length < 13.5]
DEBRIS_POLYS = []
debris_missed = []


def lay(name, r, a, yaw, up=None, flat=False, gap=0.06, rmax=DEBRIS_R, sink=0.012, search=1.3, tries=160, z=0.0, cable=0.08):
    """Lay a piece at polar (r, a deg), yaw (deg) from pointing away from the printer, on the resting pose
    whose local `up` ends up highest; nudged to the nearest clear spot."""
    if flat:
        q = Vector((0, 0, 1)).rotation_difference(Vector((0, 0, 1)))
    elif up:
        n, q = min(poses(name), key=lambda nq: nq[0].dot(Vector(up)))
        if n.dot(Vector(up).normalized()) > -0.6:       # no such resting pose: lay it that way up regardless
            q = Vector(up).rotation_difference(Vector((0, 0, 1)))
    else:
        q = _rng.choice(poses(name))[1]
    x0, y0 = r * math.cos(math.radians(a)), r * math.sin(math.radians(a))
    for k in range(tries):
        d = search * math.sqrt(k / tries)
        x, y = x0 + d * math.cos(k * 2.4), y0 + d * math.sin(k * 2.4)
        rot, poly, z0, z1 = outline(name, q, math.radians(yaw + 23 * (k % 8)) + math.atan2(y, x))
        poly = [(px + x, py + y) for px, py in poly]
        if max(math.hypot(*p) for p in poly) > rmax or poly_pt(poly, 0, 0) < DEBRIS_R0:
            continue
        if cable and any(abs(cx - x) < 2 and abs(cy - y) < 2 and poly_pt(poly, cx, cy) < cable for cx, cy in _cable_pts):
            continue
        if any(not apart(poly, w, 0.06) for w in _wall_polys):
            continue
        if gap is not None and any(not apart(poly, w, gap) for w in DEBRIS_POLYS):
            continue
        o = bpy.data.objects.new(name, P[name]["mesh"])
        C_DEBRIS.objects.link(o)
        o.matrix_world = Matrix.Translation((x, y, FLOOR_Z - z0 - sink + z)) @ rot.to_4x4()
        o["proto"], o["tag"], o["top"] = name, "Debris", z1 - z0
        if gap is not None:
            DEBRIS_POLYS.append(poly)
        if z1 - z0 > DEBRIS_MAX_H:
            problems.append((name, "debris too tall", round(z1 - z0, 2)))
        return o
    debris_missed.append((name, round(r, 1), round(a)))
    return None


# ------------------------------------------------ layout: wrecks (name, r, angle, yaw, local up)
WRECKS = (
    ("copier_l", 4.6, 62, 20, (0, -1, 0.3)), ("copier_r", 5.6, 48, 130, (1, 0, 0.2)),
    ("table_l", 5.0, 118, 80, (0, 0.4, 1)), ("table_r", 6.6, 104, 30, (0.2, 0.3, -1)),
    ("desk_l", 4.6, 192, 35, (0, 0.3, 1)), ("desk_r", 6.0, 206, 150, (0, 1, 0.2)),
    ("desk_l", 5.8, 330, 250, (0, 1, 0.1)), ("desk_r", 4.6, 312, 100, (0, 0, 1)), ("desk_leg", 7.5, 72, 60, (0, 0.5, -1)),
    ("cabinet_a", 4.2, 20, 75, (0, -1, 0)), ("cabinet_b", 7.0, 178, 15, (0, -0.3, 1)), ("cabinet_half", 5.3, 250, 200, (0.3, -0.9, 0)),
    ("cabinet_a", 6.9, 296, 160, (0.9, -0.3, 0)), ("cabinet_b", 4.3, 228, 110, (0.2, -1, 0)),
    ("shelf_a", 4.3, 148, 50, (0, -1, 0)), ("shelf_b", 6.2, 168, 110, (0, -1, 0.2)),
    ("drawers_l", 6.8, 10, 40, (0, -0.3, 1)), ("counter", 7.2, 240, 100, (0, -1, 0)), ("fridge", 6.4, 350, 70, (0, -1, 0)),
    ("glass_frame", 6.9, 132, 85, (0, -1, 0)),
    ("chair_top", 4.0, 88, 0, (0, -1, 0)), ("chair_base", 5.2, 80, 40, (0.2, 0, -1)), ("chair_yellow", 7.4, 88, 120, (1, 0, 0)),
    ("chair_blue", 3.9, 275, 60, (0, -1, 0)), ("chair_yellow", 5.4, 220, 250, (0, 1, 0)), ("chair_top", 6.0, 285, 200, (0.5, 0, 1)),
    ("chair_base", 7.8, 330, 0, (0, 0.2, 1)), ("chair_blue", 7.3, 45, 300, (-1, 0, 0)), ("chair_wood", 7.5, 160, 45, (0, 0.5, -1)),
    ("chair_wood_back", 3.8, 352, 100, (0, -1, 0)), ("chair_wood", 3.9, 300, 190, (0, 1, 0)),
    ("panel_blue_a", 6.4, 60, 100, (0, -1, 0)), ("panel_blue_b", 4.0, 172, 60, (0, 1, 0)), ("panel_grey_a", 5.2, 262, 20, (0, -1, 0)),
    ("panel_grey_b", 7.6, 200, 140, (0, 1, 0)), ("panel_dark_a", 5.2, 2, 120, (0, -1, 0)), ("panel_bent", 7.4, 312, 60, (0, -1, 0.3)),
    ("panel_blue_a", 7.4, 260, 250, (0, 1, 0)), ("panel_grey_b", 5.4, 35, 30, (0, -1, 0)),
    ("panel_blue_b", 7.2, 150, 60, (0, -1, 0)),
    ("plant_top", 5.6, 70, 120, (1, 0, 0)), ("plant_pot", 5.0, 100, 0, (0.8, 0, 0.6)), ("plant_top", 7.7, 225, 40, (0, 1, 0)),
    ("plant_pot", 6.5, 222, 90, (0, 1, 0.3)), ("cactus", 4.6, 340, 40, (0, 1, 0)),
    ("box", 4.8, 134, 20, (0, 0, 1)), ("box_flat", 6.5, 320, 60, (0, 0, 1)), ("box", 7.9, 350, 160, (1, 0, 0)),
    ("box_flat", 5.7, 186, 10, (0, 0, 1)), ("box", 7.0, 80, 200, (0, 1, 0)), ("box_flat", 3.7, 246, 70, (0, 0, 1)),
    ("drawer", 3.8, 38, 40, (0, 0, 1)), ("drawer", 6.1, 240, 140, (0, 0, -1)), ("drawer", 6.2, 22, 250, (1, 0, 0)),
    ("drawer", 7.6, 186, 90, (0, 0, 1)),
    ("screen_head", 3.9, 108, 30, (0, -1, 0)), ("screen_stand", 4.6, 46, 70, (0, 0, 1)), ("screen_half", 5.0, 178, 110, (0, -1, 0)),
    ("screen_head", 5.9, 305, 200, (0, 1, 0)), ("screen_half", 4.6, 290, 20, (0, -1, 0)), ("screen_stand", 6.2, 150, 70, (0, 1, 0)),
    ("screen_head", 6.4, 90, 160, (0, -1, 0)), ("screen_half", 8.0, 246, 160, (0, 1, 0)), ("screen_head", 5.0, 236, 60, (0, -1, 0)),
    ("laptop_lid", 4.2, 130, 70, (0, -1, 0)), ("laptop_base", 4.4, 206, 10, (0, 0, 1)), ("laptop_lid", 5.6, 342, 140, (0, -1, 0)),
    ("laptop_base", 6.0, 115, 10, (0, 0, 1)), ("laptop_lid", 7.4, 212, 20, (0, 1, 0)), ("laptop_base", 3.6, 318, 10, (0, 0, -1)),
    ("coffee", 6.2, 258, 50, (1, 0, 0)), ("coffee", 4.1, 5, 90, (0, -1, 0)),
    ("ream", 4.9, 25, 0, (0, 0, 1)), ("ream", 5.4, 155, 50, (0, 0, 1)), ("ream", 4.2, 262, 90, (0, 0, 1)),
    ("ream", 6.6, 340, 20, (0, 0, 1)), ("ream", 7.9, 100, 20, (0, 0, 1)),
    ("scrap_grey", 4.2, 250, 70, (0, -1, 0)), ("scrap_dark", 3.8, 120, 15, (0, 1, 0)), ("scrap_blue", 3.8, 332, 45, (0, -1, 0)),
    ("scrap_grey", 3.8, 204, 120, (0, 1, 0)), ("scrap_blue", 3.8, 72, 80, (0, -1, 0)), ("scrap_dark", 5.6, 178, 20, (0, -1, 0)),
    ("scrap_blue", 4.4, 160, 10, (0, -1, 0)), ("scrap_dark", 4.5, 300, 70, (0, 1, 0)), ("scrap_grey", 5.4, 92, 40, (0, -1, 0)),
    ("scrap_dark", 4.9, 218, 60, (0, 1, 0)), ("scrap_blue", 5.2, 278, 150, (0, 1, 0)), ("scrap_grey", 5.2, 338, 20, (0, 1, 0)),
    ("scrap_blue", 6.4, 214, 33, (0, 1, 0)), ("scrap_grey", 6.8, 122, 33, (0, -1, 0)), ("scrap_dark", 7.4, 60, 33, (0, -1, 0)),
    ("drawer", 4.0, 160, 30, (0, 0, 1)), ("box_flat", 3.8, 190, 60, (0, 0, 1)), ("box", 3.9, 60, 60, (0, 0, 1)),
    ("ream", 3.7, 80, 60, (0, 0, 1)), ("ream", 3.6, 210, 60, (0, 0, 1)), ("ream", 3.7, 350, 60, (0, 0, 1)),
    ("drawer", 3.7, 282, 60, (1, 0, 0)), ("box_flat", 3.8, 306, 20, (0, 0, 1)), ("cabinet_half", 6.2, 72, 60, (0, -1, 0)),
)
for nm, r, a, yaw, up in WRECKS:
    lay("debris_" + nm, r, a, yaw, up)
_wrecks_n = len(C_DEBRIS.objects)
# Toner bursts pointing away from the printer; they run under everything, each on its own thin level.
for k in range(15):
    o = lay("debris_toner_%d" % (k % 3), (3.9, 5.0, 4.3, 6.3, 7.4)[k % 5], k * 24 + _rng.uniform(-7, 7), 0, flat=True,
            gap=None, rmax=9.2, sink=0.0, z=0.006 + 0.0015 * k, cable=None)
    if o:
        s = _rng.uniform(0.6, 1.0)
        o.matrix_world = o.matrix_world @ Matrix.Diagonal((s, s, 1, 1))


def litter_r(rmax, bias):
    """Random distance from the printer; a higher bias crowds the litter closer to it."""
    return DEBRIS_R0 + 0.15 + (rmax - DEBRIS_R0 - 0.3) * _rng.random() ** bias


for k in range(95):
    lay(CHIPS[k % len(CHIPS)], litter_r(PAPER_R - 0.6, 1.5), _rng.uniform(0, 360), _rng.uniform(0, 360),
        (0, 0, 1) if k % 3 else None, gap=0.0, rmax=PAPER_R - 0.5, search=0.6, tries=25)
for k in range(24):
    lay("debris_paper_ball", litter_r(PAPER_R, 1.2), _rng.uniform(0, 360), _rng.uniform(0, 360), gap=0.0, rmax=PAPER_R,
        search=0.6, tries=25)
for k in range(170):
    lay(SHEETS[(0, 1, 0, 2)[k % 4]], litter_r(PAPER_R, 1.15), _rng.uniform(0, 360), _rng.uniform(0, 360), flat=True,
        gap=0.0, rmax=PAPER_R, search=0.6, tries=20, sink=0.0, z=0.032 + 0.0004 * (k % 25), cable=0.05)

# ------------------------------------------------ one mesh for the GLB (join() only yaws, so not used)
bm = bmesh.new()
_mats = []
for o in C_DEBRIS.objects:
    me = o.data.copy()
    remap = [slot(_mats, m) for m in me.materials]
    for pl_ in me.polygons:
        pl_.material_index = remap[pl_.material_index]
    me.transform(o.matrix_world)
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)
_me = bpy.data.meshes.new("Arena_Debris")
bm.to_mesh(_me)
bm.free()
for m in _mats:
    _me.materials.append(m)
E_DEBRIS = bpy.data.objects.new("Arena_Debris", _me)
C_EXPORT.objects.link(E_DEBRIS)
debris_info = {"wrecks": _wrecks_n, "pieces": len(C_DEBRIS.objects), "missed": [m for m in debris_missed if "sheet" not in m[0]],
               "missed_sheets": sum("sheet" in m[0] for m in debris_missed),
               "wreck_tris": {n_: P[n_]["tris"] for n_ in sorted(P, key=lambda n_: -P[n_]["tris"]) if n_.startswith("debris_")},
               "tris": sum(len(p.vertices) - 2 for p in _me.polygons), "materials": len(_mats),
               "tallest": round(max(o["top"] for o in C_DEBRIS.objects), 2),
               "outer_r": round(max(math.hypot(v.co.x, v.co.y) for v in _me.vertices), 2)}
C_DEBRIS.hide_render = True
C_DEBRIS.hide_viewport = True
