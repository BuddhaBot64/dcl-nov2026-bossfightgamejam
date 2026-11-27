# Builds the arena environment (office maze + enclosure) in the "Arena_Environment" scene.
# Run inside Blender (Text Editor > Run Script, or through the Blender MCP bridge). Rerunnable:
# it deletes and rebuilds the scene each time.
#
# Uses only the project's asset packs (Kenney Furniture Kit, KayKit Furniture Bits, the wooden
# office desk, and a scaled-down printer_boss_body as the office photocopier). The only hand-made
# geometry is the see-through ceiling glass and invisible collider boxes.
#
# Axes: Blender is Z-up; arena centre at the origin; +Y = north (DCL +Z), +X = east (DCL +X).
# In the scene the arena centre is DCL (24, 0, 24).
#
# Exports (assets/models/arena/):
#   arena_maze.glb       Everything that rides the rotating floor. Origin = the floor pivot
#                        (DCL (24, 0, 24)); furniture stands on FLOOR_Z (top of the floor collider).
#                        Parent it to the floor pivot. Box colliders are in "Arena_Maze_collider".
#   arena_enclosure.glb  Static perimeter wall + see-through ceiling, with colliders. Place at
#                        DCL (24, 0, 24), not parented to the floor.
#
# Layout (radii in metres from the printer):
#   0 - 6.5     printer plaza, clear
#   6.5 - 8.5   divider stubs only
#   8.5 - 11.5  ring corridor 1 (deploy ring is r = 10) -> route past every divider
#   11.5 - 15.5 inner furniture band
#   15.5 - 18   ring corridor 2 -> second route past every divider
#   18 - 22.9   outer furniture band; dividers run to the wall here
# Sections (GDD 5.1): North = Desk Department, South-East = Administration,
# South-West = Meeting and Support. Dividers sit at 30, 150 and 270 degrees.
import bpy, bmesh, math, re
from mathutils import Vector, Matrix

ROOT = "F:/Game Projects/dcl-nov2026-bossfightgamejam/"
A = ROOT + "assets/"
KEN = A + "kenney_furniture-kit/Models/GLTF format/"
KAY = A + "KayKit_Furniture_Bits_1.0_FREE/Assets/gltf/"
OUT = A + "models/arena/"
SCENE_NAME = "Arena_Environment"

FLOOR_Z = 0.18          # top of the floor collider (code: cylinder at y 0.08, height 0.18 -> 0.17)
FLOOR_R = 23.0          # rotating floor radius (rotationPrototype FLOOR_RADIUS)
WALL_R = 23.3           # centre line of the static perimeter wall
WALL_T = 0.15
WALL_H = 3.8            # wall height = ceiling height (arena camera stays above ~14 m)
DIVIDER_ANGLES = (30.0, 150.0, 270.0)
DIVIDER_SEGMENTS = ((6.5, 8.5), (11.5, 15.5), (18.0, 22.95))
CORRIDORS = ((8.5, 11.5), (15.5, 18.0))
SECTION_ANGLES = {"Desks": 90.0, "Admin": -30.0, "Meeting": 210.0}
K = 2.2                 # Kenney kit is ~0.45 scale

# ------------------------------------------------------------------ reset
for name in (SCENE_NAME, "Facing", "Measure"):
    sc = bpy.data.scenes.get(name)
    if sc:
        for o in list(sc.objects):
            bpy.data.objects.remove(o)
        for c in list(sc.collection.children_recursive):
            bpy.data.collections.remove(c)
        if len(bpy.data.scenes) > 1:
            bpy.data.scenes.remove(sc)
for _ in range(3):
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.cameras, bpy.data.lights):
        for d in list(coll):
            if d.users == 0:
                coll.remove(d)

scn = bpy.data.scenes.get(SCENE_NAME) or bpy.data.scenes.new(SCENE_NAME)
scn.name = SCENE_NAME
bpy.context.window.scene = scn
scn.unit_settings.system = 'METRIC'
for s in list(bpy.data.scenes):
    if s != scn:
        bpy.data.scenes.remove(s)


def new_coll(name, parent=None):
    c = bpy.data.collections.new(name)
    (parent or scn.collection).children.link(c)
    return c


C_PROTO = new_coll("Arena_Protos")
C_MAZE = new_coll("Layout_Maze")
C_ENCL = new_coll("Layout_Enclosure")
C_MARK = new_coll("Gameplay_Markers")
C_EXPORT = new_coll("Export")
C_PREVIEW = new_coll("Preview_Only")

# ------------------------------------------------------------------ materials


def mat(name, rgb, rough=0.85, alpha=1.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = 0.0
    b.inputs["Alpha"].default_value = alpha
    if alpha < 1:
        m.surface_render_method = 'BLENDED'
        m.use_backface_culling = False
    m.diffuse_color = (*rgb, alpha)
    return m


M_CUBE_BLUE = mat("M_Cubicle_Blue", (0.22, 0.40, 0.68))
M_CUBE_GREY = mat("M_Cubicle_Grey", (0.58, 0.61, 0.66))
M_CUBE_DARK = mat("M_Cubicle_Divider", (0.30, 0.33, 0.40))
M_WALL = mat("M_Wall_Light", (0.90, 0.88, 0.82))
M_GLASS = mat("M_Ceiling_Glass", (0.75, 0.90, 1.0), 0.05, 0.12)
M_CHAIR = {
    "red": None,
    "blue": mat("M_Chair_Blue", (0.20, 0.45, 0.85)),
    "green": mat("M_Chair_Green", (0.25, 0.70, 0.35)),
    "yellow": mat("M_Chair_Yellow", (0.95, 0.75, 0.20)),
}
M_PREVIEW_FLOOR = mat("M_Preview_Floor", (0.80, 0.80, 0.78))

_canon = {}


def canon(m, prefix):
    """One material per base name (Kenney imports repeat 'wood', 'wood.001', ...)."""
    if m is None:
        return None
    if m.name in _canon and _canon[m.name] is m:
        return m
    base = prefix + re.sub(r"\.\d+$", "", m.name)
    if base in _canon:
        return _canon[base]
    m.name = base
    _canon[base] = m
    return m

# ------------------------------------------------------------------ prototypes


P = {}


def proto(name, path, scale=(1, 1, 1), prefix="K_", recolor=None, collide=True, decimate=None):
    """Import a model, merge it into one mesh, put its origin at bottom-centre, scale it."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    bpy.context.view_layer.update()
    bm = bmesh.new()
    mats = []
    for o in new:
        if o.type != 'MESH':
            continue
        if any(s.material and "collider" in s.material.name for s in o.material_slots):
            continue
        me = o.data.copy()
        me.transform(o.matrix_world)
        remap = []
        for sm in me.materials:
            cm = canon(sm, prefix)
            if recolor and cm is not None and cm.name in recolor:
                cm = recolor[cm.name]
            if cm not in mats:
                mats.append(cm)
            remap.append(mats.index(cm))
        if remap:
            for p in me.polygons:
                p.material_index = remap[p.material_index]
        bm.from_mesh(me)
        bpy.data.meshes.remove(me)
    for o in new:
        d = o.data
        bpy.data.objects.remove(o)
        if d is not None and getattr(d, "users", 1) == 0 and isinstance(d, bpy.types.Mesh):
            bpy.data.meshes.remove(d)
    xs = [v.co.x for v in bm.verts]; ys = [v.co.y for v in bm.verts]; zs = [v.co.z for v in bm.verts]
    off = Vector(((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, min(zs)))
    for v in bm.verts:
        v.co = Vector(((v.co.x - off.x) * scale[0], (v.co.y - off.y) * scale[1], (v.co.z - off.z) * scale[2]))
    me = bpy.data.meshes.new("P_" + name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    if decimate:
        tmp = bpy.data.objects.new("tmp", me)
        scn.collection.objects.link(tmp)
        mod = tmp.modifiers.new("dec", 'DECIMATE')
        mod.ratio = decimate
        dg = bpy.context.evaluated_depsgraph_get()
        me2 = bpy.data.meshes.new_from_object(tmp.evaluated_get(dg))
        me2.name = "P_" + name
        bpy.data.objects.remove(tmp)
        bpy.data.meshes.remove(me)
        me = me2
    o = bpy.data.objects.new("Proto_" + name, me)
    C_PROTO.objects.link(o)
    o.location.x = len(P) * 3.0
    co = [v.co for v in me.vertices]
    size = Vector((max(c.x for c in co) - min(c.x for c in co),
                   max(c.y for c in co) - min(c.y for c in co),
                   max(c.z for c in co)))
    P[name] = dict(mesh=me, size=size, collide=collide, tris=sum(len(p.vertices) - 2 for p in me.polygons))
    return P[name]


def kp(file):
    return KEN + file + ".glb"


proto("desk", kp("desk"), (K, K, 2.0))
proto("desk_corner", kp("deskCorner"), (K, K, 2.0))
proto("screen", kp("computerScreen"), (1.6,) * 3, collide=False)
proto("laptop", kp("laptop"), (1.6,) * 3, collide=False)
for col, m in M_CHAIR.items():
    proto("chair_" + col, kp("chairDesk"), (1.9,) * 3, collide=False, decimate=0.3,
          recolor={"K_carpet": m} if m else None)
proto("chair_wood", kp("chair"), (K,) * 3, collide=False)
# Cubicle panels: Kenney wall, 1 m long (instances scale X to the wanted length).
proto("panel_blue", kp("wall"), (1.0, 0.08 / 0.05, 1.40 / 1.29), recolor={"K__defaultMat": M_CUBE_BLUE})
proto("panel_grey", kp("wall"), (1.0, 0.08 / 0.05, 1.40 / 1.29), recolor={"K__defaultMat": M_CUBE_GREY})
proto("panel_divider", kp("wall"), (1.0, 0.10 / 0.05, 1.75 / 1.29), recolor={"K__defaultMat": M_CUBE_DARK})
proto("glass_wall", kp("wallWindow"), (2.0, 1.4, 2.1 / 1.29))
proto("perimeter_wall", kp("wall"), (1.0, WALL_T / 0.05, WALL_H / 1.29), recolor={"K__defaultMat": M_WALL})
proto("bookcase_wide", kp("bookcaseClosedWide"), (K,) * 3)
proto("bookcase_open", kp("bookcaseOpen"), (K,) * 3)
proto("drawers", kp("sideTableDrawers"), (K, K, 2.0))
proto("box", kp("cardboardBoxClosed"), (K,) * 3)
proto("box_open", kp("cardboardBoxOpen"), (K,) * 3, collide=False)
proto("plant", kp("pottedPlant"), (K,) * 3)
proto("meeting_table", kp("table"), (3.0, 3.0, 2.2))
proto("counter", kp("kitchenBar"), (K,) * 3)
proto("coffee", kp("kitchenCoffeeMachine"), (K,) * 3, collide=False)
proto("fridge", kp("kitchenFridgeSmall"), (K,) * 3)
proto("coat_rack", kp("coatRackStanding"), (K,) * 3, collide=False)
proto("cabinet", KAY + "cabinet_medium.gltf", (0.85, 0.55, 1.25), prefix="KK_", decimate=0.5)
proto("cactus", KAY + "cactus_small_A.gltf", (1, 1, 1), prefix="KK_", collide=False)
proto("cactus_big", KAY + "cactus_medium_A.gltf", (0.8, 0.8, 1.1), prefix="KK_")
proto("copier", A + "models/printer_boss/printer_boss_body.glb", (0.42,) * 3, prefix="PB_")
C_PROTO.hide_render = True
C_PROTO.hide_viewport = True

DESK_H = P["desk"]["size"].z

# ------------------------------------------------------------------ placement helpers


def put(coll, pname, x, y, yaw_deg, sx=1.0, z=FLOOR_Z, tag=""):
    o = bpy.data.objects.new(pname + ("_" + tag if tag else ""), P[pname]["mesh"])
    coll.objects.link(o)
    o.location = (x, y, z)
    o.rotation_euler = (0, 0, math.radians(yaw_deg))
    o.scale = (sx, 1, 1)
    o["proto"] = pname
    o["tag"] = tag
    return o


class Frame:
    """Local frame of a furniture cluster: +v points away from the printer, +u is clockwise.
    Local yaw 0 = the model's front (Kenney -Y) faces the printer."""

    def __init__(self, r, theta_deg, tag):
        self.r, self.th, self.tag = r, math.radians(theta_deg), tag

    def xy(self, u, v):
        c, s = math.cos(self.th), math.sin(self.th)
        return self.r * c + u * s + v * c, self.r * s - u * c + v * s

    def put(self, pname, u, v, ly=0.0, sx=1.0, z=FLOOR_Z):
        x, y = self.xy(u, v)
        return put(C_MAZE, pname, x, y, math.degrees(self.th) - 90 + ly, sx, z, self.tag)


CHAIR_CYCLE = ["chair_red", "chair_blue", "chair_green", "chair_yellow"]
_chair_i = [0]


def chair():
    _chair_i[0] += 1
    return CHAIR_CYCLE[_chair_i[0] % 4]


def desk_pod(f, n, skip_chairs=()):
    """Two rows of n desks back to back, blue cubicle panels between and around them."""
    f.put("panel_blue", 0, 0, 0, sx=n * 1.6 + 0.08)
    k = 0
    for side in (-1, 1):
        ly = 0 if side < 0 else 180
        for i in range(n):
            u = (i - (n - 1) / 2) * 1.6
            f.put("desk", u, side * 0.47, ly)
            f.put("screen" if (i + side) % 3 else "laptop", u, side * 0.24 if (i + side) % 3 else side * 0.55, ly, z=FLOOR_Z + DESK_H)
            if k not in skip_chairs:
                f.put(chair(), u + 0.15 * side, side * 1.2, ly + 180 + 12 * side)
            k += 1
        for i in range(n + 1):
            f.put("panel_blue", (i - n / 2) * 1.6, side * 0.5, 90, sx=0.92)


def admin_desk(f, mirror=1):
    """L-shaped desk in a cubicle corner with a drawer unit."""
    f.put("desk_corner", 0, 0.15, 0 if mirror > 0 else 0)
    f.put("screen", 0.3 * mirror, 0.75, 0, z=FLOOR_Z + DESK_H)
    f.put(chair(), 0.2 * mirror, -0.85, 180)
    f.put("panel_blue", 1.66 * mirror, 0.1, 90, sx=2.4)
    f.put("drawers", -1.75 * mirror, 0.85, 0)
    f.put("box", -1.6 * mirror, 0.0, 15)


def archive_row(f, length=2):
    """Radial row of tall closed bookcases back to back (filing storage)."""
    for k in range(length):
        v = (k - (length - 1) / 2) * 1.76
        f.put("bookcase_wide", 0.28, v, 90)
        f.put("bookcase_wide", -0.28, v, -90)


def filing_block(f):
    for u in (-0.86, 0.86):
        f.put("cabinet", u, 0.3, 180)
        f.put("cabinet", u, -0.3, 0)
    f.put("box", -0.6, 0.2, 10, z=FLOOR_Z + P["cabinet"]["size"].z)
    f.put("box_open", 0.7, -0.1, -20, z=FLOOR_Z + P["cabinet"]["size"].z)


def meeting_room(f):
    """Glass-walled meeting room with doors on the printer side and one flank (walk-through)."""
    for u in (-2.0, 0.0, 2.0):
        f.put("glass_wall", u, 1.7, 180)            # back wall
    for u in (-2.0, 2.0):
        f.put("glass_wall", u, -1.7, 0)             # front wall, door in the middle
    for v in (-0.85, 0.85):
        f.put("glass_wall", -3.0, v, -90, sx=0.85)  # solid flank
    f.put("glass_wall", 3.0, 0.85, 90, sx=0.85)     # door at (3, -0.85)
    f.put("meeting_table", 0, 0, 0)
    for u in (-0.8, 0.0, 0.8):
        f.put("chair_wood", u, -1.05, 180)
        f.put("chair_wood", u, 1.05, 0)
    f.put("plant", -2.5, 1.3, 0)


def copier_station(f):
    f.put("copier", 0, 0.55, 0)
    for u in (-1.45, 1.45):
        f.put("counter", u, 0.9, 0)
        f.put("box", u, 0.9, 20, z=FLOOR_Z + P["counter"]["size"].z)
    f.put("box", -1.1, -0.25, 30)
    f.put("box_open", 1.2, -0.2, 40)


def coffee_point(f):
    for u in (-0.95, 0.0, 0.95):
        f.put("counter", u, 0.9, 0)
    f.put("coffee", 0.0, 0.95, 0, z=FLOOR_Z + P["counter"]["size"].z)
    f.put("fridge", 1.9, 0.8, 0)
    f.put("plant", -1.9, 0.9, 0)
    f.put("coat_rack", -1.9, -0.2, 0)

# ------------------------------------------------------------------ layout
OPEN_W = 2.4     # width of every opening in a ring wall, metres
RING_A, RING_B, RING_C = 11.5, 15.5, 18.0
# Openings per section, in degrees from the section centre. Staggered so paths zig-zag.
OPENINGS = {
    "Desks":   {"A": (-42, 0, 42), "B": (-50, -15, 15, 50), "C": (-32, 0, 32)},
    "Admin":   {"A": (-42, 0, 42), "B": (-50, -15, 15, 50), "C": (-32, 0, 32)},
    "Meeting": {"A": (-42, 0, 42), "B": (-50, -20, 20, 50), "C": (-32, 0, 32)},
}
CROSS_BAND1 = (-28, 28)   # radial cubicle walls between rings A and B
CROSS_BAND2 = (-16, 16)   # radial cubicle walls from ring C to r = 20.8 (perimeter walkway stays open)


def ang(name, off):
    return SECTION_ANGLES[name] + off


def sec(name, off, r):
    return Frame(r, ang(name, off), name)


def arc_wall(r, a0, a1, openings=(), pname="panel_grey", tag="Ring", max_len=1.7):
    """Cubicle wall along a circle from angle a0 to a1 (degrees), leaving OPEN_W gaps."""
    spans = [(a0, a1)]
    half = math.degrees(OPEN_W / 2 / r)
    for oc in openings:
        nxt = []
        for s0, s1 in spans:
            if oc + half <= s0 or oc - half >= s1:
                nxt.append((s0, s1))
                continue
            if oc - half > s0:
                nxt.append((s0, oc - half))
            if oc + half < s1:
                nxt.append((oc + half, s1))
        spans = nxt
    for s0, s1 in spans:
        n = max(1, math.ceil(math.radians(s1 - s0) * r / max_len))
        for i in range(n):
            t0 = s0 + (s1 - s0) * i / n
            t1 = s0 + (s1 - s0) * (i + 1) / n
            dt = math.radians(t1 - t0)
            mid = math.radians((t0 + t1) / 2)
            rc = r * math.cos(dt / 2)
            put(C_MAZE, pname, rc * math.cos(mid), rc * math.sin(mid), math.degrees(mid) + 90,
                sx=2 * r * math.sin(dt / 2) + 0.03, tag=tag)


def radial_wall(a, r0, r1, pname="panel_grey", tag="Cross"):
    t = math.radians(a)
    rm = (r0 + r1) / 2
    put(C_MAZE, pname, rm * math.cos(t), rm * math.sin(t), a, sx=r1 - r0, tag=tag)


def fit(r, a0, a1, width):
    """Centre angles for as many items of `width` metres as fit along the arc a0..a1."""
    step = math.degrees(width / r)
    n = int((a1 - a0) // step)
    if n <= 0:
        return []
    start = (a0 + a1) / 2 - step * (n - 1) / 2
    return [start + i * step for i in range(n)]


def desk_row(name, r_back, a0, a1, inside, skip=()):
    """Cubicle desks with their backs on a ring wall. inside=True: desks on the printer side."""
    s = -1 if inside else 1
    for i, a in enumerate(fit(r_back + s * 0.47, ang(name, a0), ang(name, a1), 1.68)):
        ly = 0 if inside else 180
        f = Frame(r_back + s * 0.47, a, name)
        f.put("desk", 0, 0, ly)
        if i % 3 == 1:
            f.put("laptop", 0, -s * 0.05, ly, z=FLOOR_Z + DESK_H)
        else:
            f.put("screen", 0, s * 0.25, ly, z=FLOOR_Z + DESK_H)
        if i not in skip:
            f.put(chair(), 0.12 * (1 if i % 2 else -1), s * 0.75, ly + 180 + (10 if i % 2 else -14))
        for u in (-0.83, 0.83):
            f.put("panel_blue", u, 0.0, 90, sx=0.95)


def cabinet_row(name, r_back, a0, a1, inside=True, boxes=True):
    s = -1 if inside else 1
    for i, a in enumerate(fit(r_back + s * 0.3, ang(name, a0), ang(name, a1), 1.75)):
        f = Frame(r_back + s * 0.3, a, name)
        f.put("cabinet", 0, 0, 0 if inside else 180)
        if boxes and i % 2 == 0:
            f.put("box", 0.3 * (1 if i % 4 else -1), 0, 20 * i, z=FLOOR_Z + P["cabinet"]["size"].z)


for name, c in SECTION_ANGLES.items():
    o = OPENINGS[name]
    for r, key in ((RING_A, "A"), (RING_B, "B"), (RING_C, "C")):
        d = math.degrees(0.06 / r)
        arc_wall(r, c - 60 + d, c + 60 - d, [c + x for x in o[key]])
    for x in CROSS_BAND1:
        radial_wall(c + x, RING_A + 0.04, RING_B - 0.04)
    for x in CROSS_BAND2:
        radial_wall(c + x, RING_C + 0.04, 20.8)

# North: Desk Department - rows of cubicle desks on both banks, plants and storage at the rim.
desk_row("Desks", RING_B, -45, -29, True, skip=(1,))
desk_row("Desks", RING_B, -27, -19.5, True)
desk_row("Desks", RING_B, -10.5, 10.5, True, skip=(2,))
desk_row("Desks", RING_B, 19.5, 27, True)
desk_row("Desks", RING_B, 29, 45, True, skip=(0,))
for a0, a1 in ((-58, -37), (-27, -17), (-15, -4.5), (4.5, 15), (17, 27), (37, 58)):
    desk_row("Desks", RING_C, a0, a1, False, skip=(1,) if a0 > 0 else (0,))
for x in (-52, -38, -22, 22, 38, 52):
    sec("Desks", x, 22.45).put("plant" if x % 4 else "cactus_big", 0, 0)
cabinet_row("Desks", FLOOR_R - 0.1, -11, -2.5, inside=True, boxes=True)
cabinet_row("Desks", FLOOR_R - 0.1, 2.5, 11, inside=True, boxes=False)

# South-East: Administration - L-desks and reception on the inner bank, tight archive aisles outside.
admin_desk(Frame(14.0, ang("Admin", -37), "Admin"), 1)
admin_desk(Frame(14.0, ang("Admin", 37), "Admin"), -1)
f = Frame(13.6, ang("Admin", 0), "Admin")
for u in (-0.8, 0.8):
    f.put("desk", u, 0.0, 0)
f.put("screen", 0.6, 0.18, 0, z=FLOOR_Z + DESK_H)
f.put("laptop", -0.7, -0.05, 0, z=FLOOR_Z + DESK_H)
f.put(chair(), 0.3, 0.95, 0)
f.put("plant", 2.1, 0.4)
f.put("plant", -2.1, 0.4)
cabinet_row("Admin", RING_B, -26.5, -19.5)
cabinet_row("Admin", RING_B, 19.5, 26.5)
cabinet_row("Admin", RING_B, -8.5, 8.5)
filing_block(Frame(20.2, ang("Admin", -8), "Admin"))
filing_block(Frame(20.2, ang("Admin", 8), "Admin"))
for x in (-52, -42, -24, 24, 42, 52):
    archive_row(Frame(20.35, ang("Admin", x), "Admin"))
for x, u, v in ((-47.5, 0, -1.2), (47.5, 0, 0.9), (-28, 0, 1.3), (28, 0, -1.0)):
    Frame(20.35, ang("Admin", x), "Admin").put("box", u, v, 25 * u + 10)
sec("Admin", 0, 22.3).put("cactus_big", 0, 0)

# South-West: Meeting and Support - glass meeting room, copier and coffee point, workstations outside.
meeting_room(Frame(13.4, ang("Meeting", 0), "Meeting"))
copier_station(Frame(14.15, ang("Meeting", -37), "Meeting"))
coffee_point(Frame(14.15, ang("Meeting", 37), "Meeting"))
desk_row("Meeting", RING_C, -58, -36.5, False, skip=(1,))
desk_row("Meeting", RING_C, 36.5, 58, False)
f = Frame(20.6, ang("Meeting", 0), "Meeting")
f.put("meeting_table", 0, 0, 0)
for u in (-0.8, 0.8):
    f.put("chair_wood", u, -1.05, 180)
    f.put("chair_wood", u, 1.05, 0)
for x in (-24, 24):
    Frame(20.3, ang("Meeting", x), "Meeting").put("bookcase_open", 0, 0.9, 0)
    Frame(20.3, ang("Meeting", x), "Meeting").put("plant", 1.0, 1.4, 0)
for x in (-52, 52, -9, 9):
    sec("Meeting", x, 22.45).put("plant", 0, 0)

# Dividers between the sections: taller dark cubicle walls with two gaps (the ring corridors).
for a in DIVIDER_ANGLES:
    for r0, r1 in DIVIDER_SEGMENTS:
        radial_wall(a, r0, r1, "panel_divider", "Divider")
    t = math.radians(a)
    put(C_MAZE, "cactus", 6.1 * math.cos(t), 6.1 * math.sin(t), 0, tag="Divider")

# Perimeter wall (static).
N_WALL = 72
seg = 2 * math.pi * WALL_R / N_WALL
for i in range(N_WALL):
    a = 360.0 * i / N_WALL
    t = math.radians(a)
    put(C_ENCL, "perimeter_wall", WALL_R * math.cos(t), WALL_R * math.sin(t), a + 90, sx=seg + 0.02, z=0.0, tag="Wall")

# ------------------------------------------------------------------ gameplay markers (not exported)


def marker(name, r, a, kind='SPHERE', size=0.6):
    e = bpy.data.objects.new(name, None)
    C_MARK.objects.link(e)
    e.empty_display_type = kind
    e.empty_display_size = size
    t = math.radians(a)
    e.location = (r * math.cos(t), r * math.sin(t), FLOOR_Z + 0.5)
    return e


for i, a in enumerate(DIVIDER_ANGLES):
    marker("Panel_%02d_suggested" % (i + 1), 16.75, a, 'CUBE', 0.5)   # bottleneck: outer divider gap
for i, (s, off, r) in enumerate((("Desks", -18, 13.5), ("Desks", 18, 20.0), ("Admin", -11, 13.5),
                                 ("Admin", 11, 18.5), ("Meeting", -18, 13.5), ("Meeting", 18, 20.0))):
    marker("Bundle_%02d_suggested" % (i + 1), r, SECTION_ANGLES[s] + off)

# ------------------------------------------------------------------ checks


def footprint(o):
    p = P[o["proto"]]
    sx, sy = p["size"].x * o.scale.x / 2, p["size"].y / 2
    c, s = math.cos(o.rotation_euler.z), math.sin(o.rotation_euler.z)
    return [(o.location.x + c * x - s * y, o.location.y + s * x + c * y) for x, y in ((-sx, -sy), (sx, -sy), (sx, sy), (-sx, sy))]


def angdiff(a, b):
    return abs((a - b + 180) % 360 - 180)


problems = []
for o in C_MAZE.objects:
    if o["tag"] in ("Divider", "Ring", "Cross"):
        continue
    for (x, y) in footprint(o):
        r = math.hypot(x, y)
        a = math.degrees(math.atan2(y, x))
        if r > 22.9:
            problems.append((o.name, "past floor edge", round(r, 2)))
        for c0, c1 in CORRIDORS:
            if c0 + 0.05 < r < c1 - 0.05:
                problems.append((o.name, "in corridor", round(r, 2)))
        if r < 11.5:
            problems.append((o.name, "in printer plaza", round(r, 2)))
        for d in DIVIDER_ANGLES:
            if angdiff(a, d) * math.pi / 180 * r < 0.5:
                problems.append((o.name, "too close to divider", round(r, 2), round(a, 1)))
problems = sorted(set(problems))

# ------------------------------------------------------------------ export meshes


def join(objs, name, coll, collider=False):
    bm = bmesh.new()
    mats = []
    for o in objs:
        mw = Matrix.Translation(o.location) @ Matrix.Rotation(o.rotation_euler.z, 4, 'Z') @ Matrix.Diagonal((o.scale.x, 1, 1, 1))
        if collider:
            p = P[o["proto"]]
            if not p["collide"]:
                continue
            me = bpy.data.meshes.new("tmp")
            tb = bmesh.new()
            bmesh.ops.create_cube(tb, size=1.0)
            for v in tb.verts:
                v.co = Vector((v.co.x * p["size"].x, v.co.y * p["size"].y, (v.co.z + 0.5) * p["size"].z))
            tb.to_mesh(me)
            tb.free()
        else:
            me = o.data.copy()
            remap = []
            for m in me.materials:
                if m not in mats:
                    mats.append(m)
                remap.append(mats.index(m))
            for poly in me.polygons:
                poly.material_index = remap[poly.material_index] if remap else 0
        me.transform(mw)
        bm.from_mesh(me)
        bpy.data.meshes.remove(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0001) if collider else None
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    o = bpy.data.objects.new(name, me)
    coll.objects.link(o)
    return o


def disc(name, r, z, m, coll, segs=96, thick=0.0):
    bm = bmesh.new()
    if thick:
        bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r, radius2=r, depth=thick)
        for v in bm.verts:
            v.co.z += z + thick / 2
    else:
        bmesh.ops.create_circle(bm, cap_ends=True, segments=segs, radius=r)
        for v in bm.verts:
            v.co.z = z
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if m:
        me.materials.append(m)
    o = bpy.data.objects.new(name, me)
    coll.objects.link(o)
    return o


maze_objs = list(C_MAZE.objects)
encl_objs = list(C_ENCL.objects)
E_MAZE = join(maze_objs, "Arena_Maze", C_EXPORT)
E_MAZE_COL = join(maze_objs, "Arena_Maze_collider", C_EXPORT, collider=True)
E_WALL = join(encl_objs, "Arena_Enclosure_Wall", C_EXPORT)
E_WALL_COL = join(encl_objs, "Arena_Enclosure_Wall_collider", C_EXPORT, collider=True)
E_GLASS = disc("Arena_Ceiling_Glass", WALL_R, WALL_H, M_GLASS, C_EXPORT)
E_GLASS_COL = disc("Arena_Ceiling_collider", WALL_R, WALL_H, None, C_EXPORT, segs=32, thick=0.2)
for o in (E_MAZE_COL, E_WALL_COL, E_GLASS_COL):
    o.display_type = 'WIRE'
    o.hide_render = True

C_MAZE.hide_render = True
C_ENCL.hide_render = True
C_MAZE.hide_viewport = True
C_ENCL.hide_viewport = True
disc("Preview_Floor", FLOOR_R, FLOOR_Z - 0.01, M_PREVIEW_FLOOR, C_PREVIEW)


def tris(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


# ------------------------------------------------------------------ save + export
# Save first and export from the window scene with no context override (a temp_override
# export crashed Blender 5.2 on 2026-11-27).
EXPORT = globals().get("EXPORT", True)
exported = []
if EXPORT and not problems:
    import os
    os.makedirs(OUT, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=ROOT + "blender/arena_environment.blend")
    for fname, objs in (("arena_maze.glb", (E_MAZE, E_MAZE_COL)),
                        ("arena_enclosure.glb", (E_WALL, E_WALL_COL, E_GLASS, E_GLASS_COL))):
        for o in scn.objects:
            o.select_set(False)
        for o in objs:
            o.hide_render = False
            o.select_set(True)
        bpy.ops.export_scene.gltf(filepath=OUT + fname, export_format='GLB', use_selection=True,
                                  use_active_scene=True, export_apply=True, export_yup=True,
                                  export_lights=False, export_cameras=False)
        exported.append((fname, os.path.getsize(OUT + fname)))
    for o in (E_MAZE_COL, E_WALL_COL, E_GLASS_COL):
        o.hide_render = True
        o.select_set(False)


result = {
    "problems": problems[:40],
    "n_problems": len(problems),
    "exported": exported,
    "maze_objects": len(maze_objs),
    "tris": {o.name: tris(o) for o in (E_MAZE, E_MAZE_COL, E_WALL, E_WALL_COL, E_GLASS, E_GLASS_COL)},
    "maze_materials": [m.name for m in E_MAZE.data.materials],
    "wall_materials": [m.name for m in E_WALL.data.materials],
    "proto_sizes": {k: [round(x, 2) for x in v["size"]] + [v["tris"]] for k, v in P.items()},
}
