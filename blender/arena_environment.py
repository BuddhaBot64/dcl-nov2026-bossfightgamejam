# Builds the arena environment (office maze + enclosure) in the "Arena_Environment" scene.
# After running this, run blender/cull_hidden.py: it strips the exported GLBs' never-seen triangles.
# Run inside Blender (Text Editor > Run Script, or through the Blender MCP bridge). Rerunnable:
# it deletes and rebuilds the scene each time.
#
# Uses only the project's asset packs (Kenney Furniture Kit, KayKit Furniture Bits, the wooden
# office desk, and a scaled-down printer_boss_body as the office photocopier). Hand-made here: the
# filing cabinets and table-top props (printer-boss style), ammo dump, panel, cables, ceiling and
# collider boxes.
#
# Axes: Blender is Z-up; arena centre at the origin; +Y = north (DCL +Z), +X = east (DCL +X).
# In the scene the arena centre is DCL (24, 0, 24).
#
# Exports (assets/models/arena/):
#   arena_maze.glb       Everything that rides the rotating floor. Origin = the floor pivot
#                        (DCL (24, 0, 24)); furniture stands on FLOOR_Z (top of the floor collider).
#                        Parent it to the floor pivot. Box colliders are in "Arena_Maze_collider".
#   arena_enclosure.glb  Perimeter wall (turns with the floor since 2026-11-30) + invisible ceiling (collider only), with colliders. Place at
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
WALL_R = 23.3           # centre line of the perimeter wall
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
for c in list(bpy.data.curves):
    if c.name.startswith("Cable_Spline_") and c.users == 0:
        bpy.data.curves.remove(c)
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
C_MARK = new_coll("Gameplay_Pieces")   # ammo dumps + panels: shown here, exported as separate GLBs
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


def archive_row(f, length=1):
    """Radial row of tall closed bookcases back to back (filing storage). One pair by default: two
    pairs reached from ring C to the floor edge and sealed the aisles (walkway check, 2026-11-28)."""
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


MEET_A0, MEET_A1 = -14.0, 10.0      # room span, degrees from the Meeting section centre
MEET_R0 = 12.6                       # curved glass front; ring B (15.5) is the back wall
MEET_DOOR_W = 1.4
MEET_TABLE_BACK = 0.30                # table set back from the room centre: 1 m aisle at the front


def meeting_room_arc():
    """Glass meeting room shaped to the rings: curved glass front (door in the middle), radial glass
    flanks (door on the side facing the route to the centre), ring B as its back wall. A walkway runs
    between the front glass and ring A."""
    a0, a1 = ang("Meeting", MEET_A0), ang("Meeting", MEET_A1)
    r_back = RING_B - 0.04
    arc_wall(MEET_R0, a0, a1, [(a0 + a1) / 2], "glass_wall", "Meeting", max_len=1.6, open_w=MEET_DOOR_W)
    depth = r_back - MEET_R0
    for k in range(2):                                   # solid flank, two panes
        radial_wall(a0, MEET_R0 + depth * k / 2, MEET_R0 + depth * (k + 1) / 2, "glass_wall", "Meeting")
    radial_wall(a1, MEET_R0 + MEET_DOOR_W, r_back, "glass_wall", "Meeting")   # door at the front end
    mid = (a0 + a1) / 2
    rc = (MEET_R0 + r_back) / 2 + MEET_TABLE_BACK
    f = Frame(rc, mid, "Meeting")
    f.put("meeting_table", 0, 0, 0)
    for u in (-0.8, 0.0, 0.8):
        f.put("chair_wood", u, 0.89, 0)                     # back row, facing the door
    for u, ly in ((-1.6, -90), (1.6, 90)):
        f.put("chair_wood", u, 0.0, ly)                     # one at each end
    Frame(r_back - 0.45, a1 - 2.6, "Meeting").put("plant", 0, 0, 0)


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
    # Meeting ring A: the middle opening sits at +18 (not 0) so the route from ring B's +20 opening
    # runs straight to the centre, clear of the meeting room (owner markup 2026-11-28).
    "Meeting": {"A": (-42, 18, 42), "B": (-50, -20, 20, 50), "C": (-32, 0, 32)},
}
CROSS_BAND1 = (-28, 28)   # radial cubicle walls between rings A and B
CROSS_BAND2 = (-16, 16)   # radial cubicle walls from ring C to r = 20.8 (perimeter walkway stays open)


def ang(name, off):
    return SECTION_ANGLES[name] + off


def sec(name, off, r):
    return Frame(r, ang(name, off), name)


def arc_wall(r, a0, a1, openings=(), pname="panel_grey", tag="Ring", max_len=1.7, open_w=OPEN_W):
    """Cubicle wall along a circle from angle a0 to a1 (degrees), leaving open_w gaps."""
    spans = [(a0, a1)]
    half = math.degrees(open_w / 2 / r)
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
                sx=(2 * r * math.sin(dt / 2) + 0.03) / P[pname]["size"].x, tag=tag)


def radial_wall(a, r0, r1, pname="panel_grey", tag="Cross"):
    t = math.radians(a)
    rm = (r0 + r1) / 2
    put(C_MAZE, pname, rm * math.cos(t), rm * math.sin(t), a, sx=(r1 - r0) / P[pname]["size"].x, tag=tag)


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
            f.put("laptop", 0, s * 0.08, ly, z=FLOOR_Z + DESK_H)
        else:
            f.put("screen", 0, -s * 0.22, ly, z=FLOOR_Z + DESK_H)   # back edge, facing the user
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
# Reception: the receptionist sits on the cabinet side facing the printer, so the desks' user side
# and the screens face outward (owner fix 2026-11-28).
for u in (-0.8, 0.8):
    f.put("desk", u, 0.0, 180)
f.put("screen", 0.6, -0.2, 180, z=FLOOR_Z + DESK_H)
f.put("laptop", -0.7, 0.08, 180, z=FLOOR_Z + DESK_H)
f.put(chair(), 0.3, 0.95, 0)
f.put("plant", 2.1, 0.4)
f.put("plant", -2.1, 0.4)
cabinet_row("Admin", RING_B, -26.5, -19.5)
cabinet_row("Admin", RING_B, 19.5, 26.5)
cabinet_row("Admin", RING_B, -8.5, 8.5)
filing_block(Frame(20.2, ang("Admin", -8), "Admin"))
filing_block(Frame(20.2, ang("Admin", 8), "Admin"))
for x in (-52, -42, -24, 24, 42, 52):
    archive_row(Frame(20.3, ang("Admin", x), "Admin"))
sec("Admin", 0, 22.3).put("cactus_big", 0, 0)

# South-West: Meeting and Support - glass meeting room, copier and coffee point, workstations outside.
meeting_room_arc()
copier_station(Frame(14.15, ang("Meeting", -37), "Meeting"))
coffee_point(Frame(14.15, ang("Meeting", 37), "Meeting"))
desk_row("Meeting", RING_C, -58, -36.5, False, skip=(1,))
desk_row("Meeting", RING_C, 36.5, 58, False)
f = Frame(20.35, ang("Meeting", 8), "Meeting")   # beside the ring C opening; ~1 m clear inside and out
f.put("meeting_table", 0, 0, 0)
for u in (-0.8, 0.8):
    f.put("chair_wood", u, -1.05, 180)
    f.put("chair_wood", u, 1.05, 0)
for x in (-24, 24):
    Frame(20.3, ang("Meeting", x), "Meeting").put("bookcase_open", 0, 0.9, 0)
    Frame(20.3, ang("Meeting", x), "Meeting").put("plant", 0.75 if x > 0 else -0.75, 0.9, 0)
for x in (-52, 52, -9):   # the +9 plant (219 deg) removed at the owner's request, 2026-11-28
    sec("Meeting", x, 22.45).put("plant", 0, 0)

# Dividers between the sections: taller dark cubicle walls with two gaps (the ring corridors).
for a in DIVIDER_ANGLES:
    for r0, r1 in DIVIDER_SEGMENTS:
        radial_wall(a, r0, r1, "panel_divider", "Divider")
    t = math.radians(a)
    put(C_MAZE, "cactus", 6.1 * math.cos(t), 6.1 * math.sin(t), 0, tag="Divider")

# Extra walls from the owner's layout notes (Notes/layout.png, 2026-11-28), same grey cubicle
# walls as the rings. Two close the perimeter walkway (outer band cross walls run to the edge);
# four close ring corridor 2 between rings B and C. Angles are absolute Blender degrees.
EXTRA_WALLS = (
    (74.0, 20.8, 22.95),                  # Desks: outer band cross wall extended to the edge
    (194.0, 20.8, 22.95),                 # Meeting: outer band cross wall extended to the edge
    (110.0, RING_B + 0.04, RING_C - 0.04),  # Desks: corridor 2
    (8.0, RING_B + 0.04, RING_C - 0.04),    # Admin: corridor 2
    (-39.5, RING_B + 0.04, RING_C - 0.04),  # Admin: corridor 2
    (237.0, RING_B + 0.04, RING_C - 0.04),  # Meeting: corridor 2
)
for a, r0, r1 in EXTRA_WALLS:
    radial_wall(a, r0, r1)

# Perimeter wall (static).
N_WALL = 72
seg = 2 * math.pi * WALL_R / N_WALL
for i in range(N_WALL):
    a = 360.0 * i / N_WALL
    t = math.radians(a)
    put(C_ENCL, "perimeter_wall", WALL_R * math.cos(t), WALL_R * math.sin(t), a + 90, sx=seg + 0.02, z=0.0, tag="Wall")

# ------------------------------------------------------------------ gameplay pieces
# Ammo dumps (paper bundles) and activation panels change state in play, so they are NOT part of
# the maze GLB: each is its own small GLB placed by code, at the spots below (owner layout notes,
# Notes/layout.png, 2026-11-28). Spots are (radius, absolute Blender angle).
AMMO_SPOTS = (
    (20.15, 102.9), (20.2, 69.2), (19.97, 134.2), (13.35, 114.0), (13.7, 61.5), (20.18, 36.6),
    (22.0, 162.0), (13.22, 144.6), (12.27, 4.9), (12.61, -174.2), (19.28, -163.6), (19.4, -11.0),
    (12.19, -53.6), (12.27, -117.9), (19.3, -131.6), (14.05, -86.7), (19.3, -46.0), (19.35, -62.6),
    (21.71, -94.1),
)
PANEL_SPOTS = ((16.75, 90.0), (16.75, 140.0), (13.5, 22.5), (21.0, 178.0), (19.1, -29.5), (16.75, 270.0))
PANEL_SIZE = 1.8
M_PAPER = mat("M_Paper", (0.97, 0.97, 0.95), 0.9)
M_REAM = mat("M_Ream_Wrap", (0.35, 0.60, 0.95), 0.7)
M_PANEL_FRAME = mat("M_Panel_Frame", (0.22, 0.25, 0.30), 0.45)
M_PANEL_GLASS = mat("M_Panel_Glass", (0.35, 1.0, 0.55), 0.1, 0.45)
_pg = M_PANEL_GLASS.node_tree.nodes.get("Principled BSDF")
_pg.inputs["Emission Color"].default_value = (0.35, 1.0, 0.55, 1)
_pg.inputs["Emission Strength"].default_value = 0.6


def make_proto(name, bm, mats, collide=False):
    me = bpy.data.meshes.new("P_" + name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    o = bpy.data.objects.new("Proto_" + name, me)
    C_PROTO.objects.link(o)
    co = [v.co for v in me.vertices]
    size = Vector((max(c.x for c in co) - min(c.x for c in co), max(c.y for c in co) - min(c.y for c in co), max(c.z for c in co)))
    P[name] = dict(mesh=me, size=size, collide=collide, tris=sum(len(p.vertices) - 2 for p in me.polygons))


def add_box(bm, cx, cy, z0, sx, sy, sz, yaw, mat_index):
    r = bmesh.ops.create_cube(bm, size=1.0)
    m = Matrix.Translation((cx, cy, z0 + sz / 2)) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Diagonal((sx, sy, sz, 1))
    bmesh.ops.transform(bm, matrix=m, verts=r["verts"])
    for f in {f for v in r["verts"] for f in v.link_faces}:
        f.material_index = mat_index


def rounded_slab(bm, w, z0, h, radius, bevel, mat_index, segs=6, bevel_segs=3):
    """Square slab w x w with rounded corners (radius) and a rounded top edge (bevel)."""
    half = w / 2 - radius
    centres = ((half, half, 0), (-half, half, 90), (-half, -half, 180), (half, -half, 270))

    def ring(inset, z):
        out = []
        for cx, cy, a0 in centres:
            for i in range(segs + 1):
                t = math.radians(a0 + 90 * i / segs)
                out.append(bm.verts.new((cx + (radius - inset) * math.cos(t), cy + (radius - inset) * math.sin(t), z)))
        return out

    rings = [ring(0, z0), ring(0, z0 + h - bevel)]
    for k in range(1, bevel_segs + 1):
        th = math.radians(90 * k / bevel_segs)
        rings.append(ring(bevel * (1 - math.cos(th)), z0 + h - bevel + bevel * math.sin(th)))
    faces = [bm.faces.new(list(reversed(rings[0])))]
    for a, b in zip(rings, rings[1:]):
        n = len(a)
        for i in range(n):
            faces.append(bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i])))
    faces.append(bm.faces.new(rings[-1]))
    for f in faces:
        f.material_index = mat_index


# Ammo dump: three stacks of paper reams (white sheets, blue wrapper band). Placeholder.
bm = bmesh.new()
REAM = (0.60, 0.42, 0.10)
stacks = ((-0.22, 0.05, 5, 0.0), (0.40, 0.18, 3, 90.0), (0.12, -0.42, 2, 15.0))
jit = (0.0, 6.0, -4.0, 9.0, -7.0)
for sx_, sy_, n, yaw0 in stacks:
    for k in range(n):
        yaw = math.radians(yaw0 + jit[k % len(jit)])
        z = k * REAM[2]
        add_box(bm, sx_, sy_, z, REAM[0], REAM[1], REAM[2] - 0.004, yaw, 0)
        add_box(bm, sx_, sy_, z + 0.012, REAM[0] * 0.55, REAM[1] + 0.012, REAM[2] - 0.026, yaw, 1)
make_proto("ammo_dump", bm, [M_PAPER, M_REAM])

# Activation panel: rounded, bevelled square pad with a transparent bevelled square inset on top.
bm = bmesh.new()
rounded_slab(bm, PANEL_SIZE, 0.0, 0.10, 0.28, 0.035, 0)
rounded_slab(bm, 1.0, 0.06, 0.10, 0.16, 0.03, 1)
make_proto("activation_panel", bm, [M_PANEL_FRAME, M_PANEL_GLASS])
C_PROTO.hide_viewport = True


# ------------------------------------------------------------------ custom office props
# Hand-made props in the printer boss's style (blender/printer_boss.py): chunky boxes with single
# chamfers, flat colours, cream bodies on slate bases, dark lids, blue trim and handles, white labels,
# teal/cyan screens. They use the printer's own materials (imported with the office copier) so the
# palette always matches. Every prop's front is -Y, origin at bottom-centre.
# They replace the earlier third-party props at the same spots (owner request, 2026-11-28).
PROP_MATS = [bpy.data.materials["PB_M_Printer_" + n] for n in
             ("Body", "Base", "Dark", "Black", "Blue", "Orange", "Paper")]
PROP_MATS += [mat("M_Prop_Screen", (0.03, 0.14, 0.18), 0.3), mat("M_Prop_Glow", (0.35, 0.95, 1.0), 0.3)]
for _m in PROP_MATS[-2:]:
    _b = _m.node_tree.nodes.get("Principled BSDF")
    _b.inputs["Emission Color"].default_value = _b.inputs["Base Color"].default_value
    _b.inputs["Emission Strength"].default_value = 1.0
BODY, BASE, DARK, BLACK, BLUE, ORANGE, PAPER, SCREEN, GLOW = range(9)
_FACES = {"back": (0, 1, 0), "front": (0, -1, 0), "bottom": (0, 0, -1), "top": (0, 0, 1),
          "left": (-1, 0, 0), "right": (1, 0, 0)}


def prop_box(bm, size, center, m, bevel=0.0, drop=(), xf=None):
    """Chamfered box in the printer's style, added to bm. drop: sides nobody can see (saves triangles).
    xf: optional matrix applied last (e.g. a tilted laptop lid)."""
    tb = bmesh.new()
    bmesh.ops.create_cube(tb, size=1.0)
    for v in tb.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    if bevel > 0:
        bmesh.ops.bevel(tb, geom=list(tb.edges), offset=min(bevel, min(size) * 0.3), segments=1,
                        affect='EDGES', profile=0.5)
    tb.normal_update()
    gone = [f for f in tb.faces if any(f.normal.dot(Vector(_FACES[d])) > 0.5 for d in drop)]   # with its chamfers
    if gone:
        bmesh.ops.delete(tb, geom=gone, context='FACES')
    mx = (xf or Matrix.Identity(4)) @ Matrix.Translation(center)
    for v in tb.verts:
        v.co = mx @ v.co
    for f in tb.faces:
        f.material_index = m
        f.smooth = False
    me = bpy.data.meshes.new("tmp_prop")
    tb.to_mesh(me)
    tb.free()
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)


def finish_prop(name, bm, collide):
    xs = [v.co.x for v in bm.verts]; ys = [v.co.y for v in bm.verts]; zs = [v.co.z for v in bm.verts]
    off = Vector(((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, min(zs)))
    for v in bm.verts:
        v.co -= off
    make_proto(name, bm, PROP_MATS, collide=collide)


# Three-drawer filing cabinet, like a slice of the printer's paper-tray tower. The outer size
# (0.3798 x 0.5978 x 1.1394) is fixed: the cabinet runs are spaced by it.
CAB_W, CAB_D, CAB_H = 0.3798, 0.5978, 1.1394
bm = bmesh.new()
_yb = CAB_D / 2                                   # back plane
_yf = -CAB_D / 2 + 0.065                          # front of the body; drawers and handles stand proud of it
_bd = _yb - _yf
# Backs are against walls and undersides on the floor, so those faces are left out.
prop_box(bm, (CAB_W, _bd + 0.02, 0.08), (0, _yb - (_bd + 0.02) / 2, 0.04), BASE, drop=("bottom", "back"))
prop_box(bm, (CAB_W - 0.02, _bd, CAB_H - 0.10), (0, _yb - _bd / 2, 0.08 + (CAB_H - 0.10) / 2), BODY, 0.014,
         drop=("bottom", "top", "back"))
prop_box(bm, (CAB_W, _bd + 0.02, 0.018), (0, _yb - (_bd + 0.02) / 2, CAB_H - 0.075), BLUE, drop=("bottom", "back"))
prop_box(bm, (CAB_W, _bd + 0.02, 0.05), (0, _yb - (_bd + 0.02) / 2, CAB_H - 0.025), DARK, 0.012, drop=("bottom", "back"))
for _k in range(3):
    _zc = 0.245 + _k * 0.31
    prop_box(bm, (0.31, 0.04, 0.275), (0, _yf - 0.01, _zc), BODY, 0.009, drop=("back",))       # 1 cm into the body
    prop_box(bm, (0.15, 0.035, 0.032), (0, -CAB_D / 2 + 0.0175, _zc + 0.06), BLUE, drop=("back",))
    prop_box(bm, (0.10, 0.004, 0.05), (0, _yf - 0.031, _zc - 0.02), PAPER, drop=("back", "left", "right", "top", "bottom"))
finish_prop("filing_cabinet", bm, True)

# Laptop, open: cream base, dark keyboard, dark lid with the printer's teal/cyan screen. Display faces -Y.
bm = bmesh.new()
prop_box(bm, (0.41, 0.27, 0.022), (0, 0, 0.011), BODY, 0.006)
prop_box(bm, (0.34, 0.11, 0.004), (0, 0.045, 0.024), DARK, drop=("bottom",))
prop_box(bm, (0.11, 0.06, 0.003), (0, -0.075, 0.0235), BASE, drop=("bottom",))
prop_box(bm, (0.30, 0.025, 0.02), (0, 0.13, 0.026), BLUE, 0.004)
_lid = Matrix.Translation((0, 0.13, 0.03)) @ Matrix.Rotation(math.radians(-12), 4, 'X')
prop_box(bm, (0.41, 0.018, 0.26), (0, 0.0, 0.13), DARK, 0.006, xf=_lid)
prop_box(bm, (0.36, 0.004, 0.20), (0, -0.011, 0.135), SCREEN, drop=("back",), xf=_lid)
for _x, _z, _w, _h in ((-0.06, 0.185, 0.18, 0.016), (-0.09, 0.145, 0.12, 0.012), (-0.07, 0.115, 0.16, 0.012),
                       (0.10, 0.10, 0.08, 0.07)):
    prop_box(bm, (_w, 0.002, _h), (_x, -0.014, _z), GLOW, drop=("back",), xf=_lid)
prop_box(bm, (0.09, 0.004, 0.06), (0, 0.011, 0.14), ORANGE, drop=("front",), xf=_lid)
finish_prop("prop_laptop", bm, False)

# Laptop, closed: the same lid lying on the base, orange sticker like the printer's back.
bm = bmesh.new()
prop_box(bm, (0.41, 0.27, 0.020), (0, 0, 0.010), BODY, 0.005, drop=("bottom",))
prop_box(bm, (0.30, 0.022, 0.018), (0, 0.137, 0.020), BLUE, 0.004)
prop_box(bm, (0.41, 0.262, 0.016), (0, -0.002, 0.028), DARK, 0.005, drop=("bottom",))
prop_box(bm, (0.09, 0.06, 0.003), (0, -0.01, 0.037), ORANGE, drop=("bottom",))
finish_prop("prop_laptop_closed", bm, False)

# Tablet and phone, lying flat, screen up.
for _name, _w, _d, _h in (("prop_tablet", 0.17, 0.235, 0.014), ("prop_phone", 0.08, 0.142, 0.012)):
    bm = bmesh.new()
    prop_box(bm, (_w, _d, _h), (0, 0, _h / 2), DARK if _name == "prop_tablet" else BLUE, 0.004, drop=("bottom",))
    prop_box(bm, (_w * 0.84, _d * 0.80, 0.003), (0, 0.004, _h + 0.001), SCREEN, drop=("bottom",))
    for _j in range(3):
        prop_box(bm, (_w * (0.6 - 0.12 * _j), _d * 0.07, 0.002), (-_w * 0.06 * _j, _d * (0.22 - 0.16 * _j), _h + 0.003),
                 GLOW, drop=("bottom",))
    prop_box(bm, (_w * 0.2, _d * 0.04, 0.003), (0, -_d * 0.445, _h + 0.001), PAPER, drop=("bottom",))
    finish_prop(_name, bm, False)

# Administration, inner band: filing cabinets backed onto the cross wall at Admin +28 (358 deg),
# fronts facing clockwise into the alcove.
_cw = SECTION_ANGLES["Admin"] + CROSS_BAND1[1]
_fd = P["filing_cabinet"]["size"].y / 2 + 0.08
for k in range(3):
    Frame(12.45 + k * (P["filing_cabinet"]["size"].x + 0.02), _cw, "Props").put("filing_cabinet", _fd, 0, 90)

# Small dressing on the existing meeting tables. The meeting room's chairs are on the far side (+v), so
# its laptop and tablet face that way.
_mt = FLOOR_Z + P["meeting_table"]["size"].z
f = Frame((MEET_R0 + RING_B - 0.04) / 2 + MEET_TABLE_BACK, (ang("Meeting", MEET_A0) + ang("Meeting", MEET_A1)) / 2, "Props")
f.put("prop_laptop", -0.8, 0.22, 180, z=_mt)
f.put("prop_tablet", 0.5, 0.25, 180, z=_mt)
f.put("prop_phone", 0.9, -0.15, 30, z=_mt)
f = Frame(20.35, ang("Meeting", 8), "Props")
f.put("prop_laptop_closed", 0.3, 0.1, 15, z=_mt)
f.put("prop_phone", -0.5, -0.2, -20, z=_mt)


def rect_distance(px, py, o):
    """Distance from a point to an instance's footprint rectangle (0 inside)."""
    p = P[o["proto"]]
    sx, sy = p["size"].x * o.scale.x / 2, p["size"].y / 2
    a = -o.rotation_euler.z
    dx, dy = px - o.location.x, py - o.location.y
    lx, ly = dx * math.cos(a) - dy * math.sin(a), dx * math.sin(a) + dy * math.cos(a)
    return math.hypot(max(abs(lx) - sx, 0), max(abs(ly) - sy, 0))


CLEARANCE = 0.2   # gap kept between an ammo dump / panel and any maze piece


def sample_points(pname, x, y, yaw_deg):
    p = P[pname]
    hx, hy = p["size"].x / 2, p["size"].y / 2
    c, s = math.cos(math.radians(yaw_deg)), math.sin(math.radians(yaw_deg))
    return [(x + c * (i / 4 * 2 - 1) * hx - s * (j / 4 * 2 - 1) * hy,
             y + s * (i / 4 * 2 - 1) * hx + c * (j / 4 * 2 - 1) * hy) for i in range(5) for j in range(5)]


def clearance(pname, x, y, yaw_deg):
    pts = sample_points(pname, x, y, yaw_deg)
    if max(math.hypot(px, py) for px, py in pts) > 22.8:
        return -1.0
    return min(rect_distance(px, py, o) for o in C_MAZE.objects
               if abs(o.location.x - x) < 4 and abs(o.location.y - y) < 4 for px, py in pts)


def place_clear(pname, r, a, yaw_rel, name, tag):
    """Place at (r, a) or, if that touches the maze, at the nearest clear spot within ~1.2 m."""
    best = None
    for dr in [k * 0.2 for k in range(-6, 7)]:
        for ds in [k * 0.2 for k in range(-6, 7)]:
            move = math.hypot(dr, ds)
            if best and move >= best[0]:
                continue
            rr = r + dr
            aa = a + math.degrees(ds / rr)
            t = math.radians(aa)
            x, y = rr * math.cos(t), rr * math.sin(t)
            for extra in (0, 90):
                if clearance(pname, x, y, aa + yaw_rel + extra) >= CLEARANCE:
                    best = (move, x, y, aa + yaw_rel + extra, rr, aa)
                    break
    if best is None:
        t = math.radians(a)
        best = (None, r * math.cos(t), r * math.sin(t), a + yaw_rel, r, a)
    o = put(C_MARK, pname, best[1], best[2], best[3], tag=tag)
    o.name = name
    o["moved_m"] = -1 if best[0] is None else round(best[0], 2)
    return o


# Filing cabinets to fill wall space (owner 2026-11-28): runs of FILL_MIN_RUN..FILL_MAX_RUN cabinets
# backed onto cubicle walls, only where a cabinet overlaps nothing, has FILL_FRONT metres of clear
# floor in front (so no walkway is narrowed), stays in the furniture bands (not the corridors, the
# perimeter walkway or the plaza) and keeps away from dividers and from the dump / panel spots.
FILL_FRONT, FILL_MIN_RUN, FILL_MAX_RUN, FILL_CAP, FILL_GAP = 1.2, 2, 4, 40, 1.0
_fw = P["filing_cabinet"]["size"].x + 0.02
_fdp = P["filing_cabinet"]["size"].y
_keep = [(r * math.cos(math.radians(a)), r * math.sin(math.radians(a)), 1.9) for r, a in AMMO_SPOTS] + \
        [(r * math.cos(math.radians(a)), r * math.sin(math.radians(a)), 2.4) for r, a in PANEL_SPOTS]


def _band(x, y):
    r = math.hypot(x, y)
    return 11.62 < r < 15.38 or 18.12 < r < 20.7      # perimeter walkway (r > 20.8) stays clear


def _clear(x, y, near):
    return all(rect_distance(x, y, o) > 0.05 for o in near)


def _slot_ok(x, y, yaw):
    pts = sample_points("filing_cabinet", x, y, yaw)
    if not all(_band(px, py) for px, py in pts):
        return False
    r, a = math.hypot(x, y), math.degrees(math.atan2(y, x))
    if any(abs((a - dv + 180) % 360 - 180) * math.pi / 180 * r < 0.9 for dv in DIVIDER_ANGLES):
        return False
    if any(math.hypot(x - kx, y - ky) < kr for kx, ky, kr in _keep):
        return False
    near = [o for o in C_MAZE.objects if abs(o.location.x - x) < 4.5 and abs(o.location.y - y) < 4.5]
    if any(min(rect_distance(px, py, o) for px, py in pts) < 0.015 for o in near):
        return False
    fx, fy = math.sin(math.radians(yaw)), -math.cos(math.radians(yaw))
    for dd in (0.15, 0.5, 0.9, 1.2, FILL_FRONT):
        for lat in (-_fw / 2, 0.0, _fw / 2):
            qx, qy = x + fx * (_fdp / 2 + dd) + fy * lat, y + fy * (_fdp / 2 + dd) - fx * lat
            if math.hypot(qx, qy) > FLOOR_R - 0.3 or not _clear(qx, qy, near):
                return False
    return True


_runs = []
for w in [o for o in C_MAZE.objects if o["tag"] in ("Ring", "Cross") and o["proto"] == "panel_grey"]:
    L = P["panel_grey"]["size"].x * w.scale.x
    yw = w.rotation_euler.z
    dx, dy = math.cos(yw), math.sin(yw)
    n = int((L - 0.02) // _fw)
    for nx, ny in ((-dy, dx), (dy, -dx)):
        yaw = math.degrees(math.atan2(nx, -ny))
        off = P["panel_grey"]["size"].y / 2 + _fdp / 2 + 0.035
        slots = []
        for k in range(n):
            t = (k - (n - 1) / 2) * _fw
            x, y = w.location.x + dx * t + nx * off, w.location.y + dy * t + ny * off
            slots.append((x, y, yaw) if _slot_ok(x, y, yaw) else None)
        run = []
        for sl in slots + [None]:
            if sl:
                run.append(sl)
                continue
            if len(run) >= FILL_MIN_RUN:
                k0 = (len(run) - min(len(run), FILL_MAX_RUN)) // 2
                _runs.append(run[k0:k0 + FILL_MAX_RUN])
            run = []
# Longest runs first; keep runs apart from each other so they read as cabinet groups, not a wall.
_runs.sort(key=lambda r_: (-len(r_), round(math.degrees(math.atan2(r_[0][1], r_[0][0])) % 360, 1)))
FILL_PLACED = []
FILL_RUNS = []
for run in _runs:
    if len(FILL_PLACED) + len(run) > FILL_CAP:
        continue
    if any(math.hypot(x - px, y - py) < _fw * 0.9 + FILL_GAP for x, y, _ in run for px, py, _ in FILL_PLACED):
        continue
    if not all(_slot_ok(x, y, yaw) for x, y, yaw in run):   # earlier runs may now be in the way
        continue
    FILL_RUNS.append([put(C_MAZE, "filing_cabinet", x, y, yaw, tag="Props") for x, y, yaw in run])
    FILL_PLACED.extend(run)


# Filing cabinets at the owner's marked spots (Notes/layout 2.png markup, 2026-11-28). Each run has its
# back to the marked wall face and is as long as the marked stretch allows (whole cabinets, 0.40 m
# each), clipped to the wall's own extent. They have colliders (filing_cabinet collide=True: box collider in
# the maze collider mesh). The overlap and walkway checks below have the final say: a run that would
# block a walkway is trimmed one cabinet at a time from the end nearest the damage.
#   ("radial", wall angle, side, r_from, r_to)   side +1 = anticlockwise face, -1 = clockwise face
#   ("ring",   ring radius, side, a_from, a_to)  side +1 = outer face, -1 = inner face
MARKED_FILING = (
    ("radial", 110.0, +1, 16.21, 18.01),     # 1  Desks, corridor 2 wall
    ("radial", 118.0, +1, 12.10, 13.61),     # 2  Desks, inner-band cross wall
    ("ring", RING_A, +1, 63.7, 72.4),        # 3  Desks, outside ring A
    ("radial", 30.0, +1, 20.56, 22.22),      # 4  divider 30, outer
    ("radial", 150.0, -1, 20.33, 22.82),     # 5  divider 150, outer, clockwise face
    ("radial", 150.0, +1, 20.38, 22.59),     # 6  divider 150, outer, anticlockwise face
    ("radial", 150.0, +1, 11.86, 15.43),     # 7  divider 150, inner band
    ("radial", 30.0, +1, 11.98, 15.10),      # 8  divider 30, inner band
    ("radial", 8.0, +1, 15.53, 17.37),       # 9  Admin, corridor 2 wall
    ("ring", RING_C, +1, 184.8, 193.7),      # 10 Meeting, outside ring C, run into the corner at the 194 wall
    ("radial", 194.0, +1, 20.58, 22.52),     # 11 Meeting, perimeter cross wall
    ("radial", 238.0, -1, 11.88, 13.35),     # 12 Meeting, inner-band cross wall
    ("radial", 237.0, -1, 15.81, 17.45),     # 13 Meeting, corridor 2 wall, clockwise face
    ("radial", 237.0, +1, 15.83, 17.55),     # 14 Meeting, corridor 2 wall, anticlockwise face
    ("radial", 270.0, -1, 11.66, 14.52),     # 15 divider 270, inner band
)
_fw = P["filing_cabinet"]["size"].x + 0.02          # 0.40 m per cabinet along the wall
_fdp = P["filing_cabinet"]["size"].y                # depth


def _wall_at(kind, v0, side, lo, hi):
    """Wall pieces under the marked stretch, for the wall's thickness and true extent."""
    out = []
    for o in C_MAZE.objects:
        if o["tag"] not in ("Ring", "Cross", "Divider"):
            continue
        r, a = math.hypot(o.location.x, o.location.y), math.degrees(math.atan2(o.location.y, o.location.x)) % 360
        _dy = (math.degrees(o.rotation_euler.z) - v0) % 180
        if kind == "radial" and (_dy < 1.0 or _dy > 179.0) and abs((a - v0 + 180) % 360 - 180) < 2.0:
            out.append(o)
        if kind == "ring" and abs(r - v0) < 0.2 and min(abs((a - lo + 180) % 360 - 180), abs((a - hi + 180) % 360 - 180),
                                                         abs((a - (lo + hi) / 2 + 180) % 360 - 180)) < 6:
            out.append(o)
    return out


MARK_SKIPPED = []


def _marked_put(x, y, yaw, k):
    """Place one marked cabinet unless it would overlap something already there."""
    pts = sample_points("filing_cabinet", x, y, yaw)
    near = [o for o in C_MAZE.objects if abs(o.location.x - x) < 4 and abs(o.location.y - y) < 4]
    hit = [o.name for o in near if min(rect_distance(px, py, o) for px, py in pts) < 0.015]
    if hit:
        MARK_SKIPPED.append((k, hit[0]))
        return None
    o = put(C_MAZE, "filing_cabinet", x, y, yaw, tag="Props")
    o["marked"] = k
    return o


MARK_RUNS = []
for k, (kind, v0, side, lo, hi) in enumerate(MARKED_FILING, 1):
    walls_ = _wall_at(kind, v0, side, lo, hi)
    half_t = max((P[o["proto"]]["size"].y / 2 for o in walls_), default=0.04)
    off = half_t + _fdp / 2 + 0.035
    run = []
    if kind == "radial":
        # wall extent along its radius (pieces' ends), cabinets kept 0.05 m inside it and on the floor
        ends = []
        for o in walls_:
            L = P[o["proto"]]["size"].x * o.scale.x
            rc = math.hypot(o.location.x, o.location.y)
            ends += [rc - L / 2, rc + L / 2]
        w_lo, w_hi = (min(ends), max(ends)) if ends else (lo, hi)
        r0, r1 = max(lo, w_lo + 0.05), min(hi, w_hi - 0.05, FLOOR_R - 0.45)
        n = int((r1 - r0 + 1e-6) // _fw)
        rm = (r0 + r1) / 2
        t = math.radians(v0)
        nx, ny = -math.sin(t) * side, math.cos(t) * side
        yaw = math.degrees(math.atan2(nx, -ny))
        for i in range(n):
            rr = rm + (i - (n - 1) / 2) * _fw
            o = _marked_put(rr * math.cos(t) + nx * off, rr * math.sin(t) + ny * off, yaw, k)
            if o:
                run.append(o)
    else:
        rr = v0 + side * off
        r_tight = rr - _fdp / 2                                         # inner edge: where neighbours converge
        step = _fw / r_tight                                            # radians per cabinet
        n = int((math.radians(hi - lo) + 1e-9) // step)
        am = (lo + hi) / 2
        for i in range(n):
            a = math.radians(am) + (i - (n - 1) / 2) * step
            nx, ny = math.cos(a) * side, math.sin(a) * side
            yaw = math.degrees(math.atan2(nx, -ny))
            o = _marked_put(rr * math.cos(a), rr * math.sin(a), yaw, k)
            if o:
                run.append(o)
    MARK_RUNS.append(run)


for i, (r, a) in enumerate(AMMO_SPOTS):
    place_clear("ammo_dump", r, a, 90, "Arena_AmmoDump_%02d" % (i + 1), "Ammo")
for i, (r, a) in enumerate(PANEL_SPOTS):
    place_clear("activation_panel", r, a, 0, "Arena_Panel_%02d" % (i + 1), "Panel")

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
    marked = bool(o.get("marked"))     # owner-marked filing cabinets: placement chosen by the owner
    for (x, y) in footprint(o):
        r = math.hypot(x, y)
        a = math.degrees(math.atan2(y, x))
        if r > 22.9:
            problems.append((o.name, "past floor edge", round(r, 2)))
        for c0, c1 in CORRIDORS:
            if c0 + 0.05 < r < c1 - 0.05 and not marked:
                problems.append((o.name, "in corridor", round(r, 2)))
        if r < 11.5:
            problems.append((o.name, "in printer plaza", round(r, 2)))
        for d in DIVIDER_ANGLES:
            if angdiff(a, d) * math.pi / 180 * r < 0.5 and not marked:
                problems.append((o.name, "too close to divider", round(r, 2), round(a, 1)))


# Ammo dumps and panels must keep clear of every maze piece (walls and furniture).
for g in C_MARK.objects:
    if g["moved_m"] < 0 or clearance(g["proto"], g.location.x, g.location.y, math.degrees(g.rotation_euler.z)) < CLEARANCE:
        problems.append((g.name, "no clear spot near the requested position"))
# Walking routes: the office props must not lengthen or cut any route to the printer. Shortest walking
# distance to the centre (avatar radius ROUTE_R) from every dump, panel and ring opening, computed
# with and without the props; any route that is lost or more than ROUTE_SLACK longer is a problem.
import heapq as _hq
ROUTE_CELL, ROUTE_R, ROUTE_SLACK = 0.25, 0.38, 0.3


def route_field(objs):
    H = 23.0
    N = int(2 * H / ROUTE_CELL) + 1
    block = bytearray(N * N)
    for o in objs:
        p = P[o["proto"]]
        hx, hy = p["size"].x * o.scale.x / 2, p["size"].y / 2
        rr = math.hypot(hx, hy) + ROUTE_R
        i0 = max(0, int((o.location.x - rr + H) / ROUTE_CELL)); i1 = min(N - 1, int((o.location.x + rr + H) / ROUTE_CELL) + 1)
        j0 = max(0, int((o.location.y - rr + H) / ROUTE_CELL)); j1 = min(N - 1, int((o.location.y + rr + H) / ROUTE_CELL) + 1)
        for i in range(i0, i1 + 1):
            for j in range(j0, j1 + 1):
                c = i * N + j
                if not block[c] and rect_distance(-H + i * ROUTE_CELL, -H + j * ROUTE_CELL, o) < ROUTE_R:
                    block[c] = 1
    for c in range(N * N):
        if math.hypot(-H + (c // N) * ROUTE_CELL, -H + (c % N) * ROUTE_CELL) > FLOOR_R - ROUTE_R:
            block[c] = 1
    dist = {}
    pq = []
    for c in range(N * N):
        if not block[c] and math.hypot(-H + (c // N) * ROUTE_CELL, -H + (c % N) * ROUTE_CELL) < 4.0:
            dist[c] = 0.0
            pq.append((0.0, c))
    nb = [(di, dj, math.hypot(di, dj) * ROUTE_CELL) for di in (-1, 0, 1) for dj in (-1, 0, 1) if di or dj]
    while pq:
        g, c = _hq.heappop(pq)
        if g > dist[c]:
            continue
        ci, cj = divmod(c, N)
        for di, dj, ln in nb:
            ni, nj = ci + di, cj + dj
            if 0 <= ni < N and 0 <= nj < N:
                n = ni * N + nj
                if not block[n] and g + ln < dist.get(n, 1e9):
                    dist[n] = g + ln
                    _hq.heappush(pq, (g + ln, n))

    def at(x, y):
        best = None
        ci, cj = int(round((x + H) / ROUTE_CELL)), int(round((y + H) / ROUTE_CELL))
        for k in range(8):
            for di in range(-k, k + 1):
                for dj in range(-k, k + 1):
                    v = dist.get((ci + di) * N + cj + dj)
                    if v is not None and (best is None or v < best):
                        best = v
            if best is not None:
                return best + k * ROUTE_CELL
        return None
    at.dist, at.block, at.N, at.H = dist, block, N, H
    return at


def walkway_damage(base, new, slack):
    """Floor cells walkable in both fields that `new` cuts off from the printer or makes more than
    `slack` metres further to walk to. Returns (cut, detour) lists of cell centres."""
    cut, detour = [], []
    for c, d0 in base.dist.items():
        if new.block[c]:
            continue
        d1 = new.dist.get(c)
        x, y = -base.H + (c // base.N) * ROUTE_CELL, -base.H + (c % base.N) * ROUTE_CELL
        if d1 is None:
            cut.append((round(x, 1), round(y, 1)))
        elif d1 - d0 > slack:
            detour.append((round(x, 1), round(y, 1), round(d1 - d0, 2)))
    return cut, detour


# Office props must not overlap existing furniture or walls (items standing on a desk or table excepted).
for o in C_MAZE.objects:
    if o["tag"] != "Props" or o.location.z > FLOOR_Z + 0.05:
        continue
    pts = sample_points(o["proto"], o.location.x, o.location.y, math.degrees(o.rotation_euler.z))
    hit = [q.name for q in C_MAZE.objects if q is not o and q.location.z <= FLOOR_Z + 0.05
           and abs(q.location.x - o.location.x) < 4 and abs(q.location.y - o.location.y) < 4
           and min(rect_distance(px, py, q) for px, py in pts) < (0.01 if q["tag"] == "Props" else 0.02)]
    if hit:
        problems.append((o.name, "overlaps", hit[0]))

route_sources = {g.name: (g.location.x, g.location.y) for g in C_MARK.objects}
for name, c0 in SECTION_ANGLES.items():
    for key, rr in (("A", RING_A), ("B", RING_B), ("C", RING_C)):
        for o in OPENINGS[name][key]:
            t = math.radians(c0 + o)
            route_sources["%s_%s%+d" % (name, key, o)] = ((rr + 0.7) * math.cos(t), (rr + 0.7) * math.sin(t))
_without = route_field([o for o in C_MAZE.objects if o["tag"] != "Props"])
_with = route_field(list(C_MAZE.objects))
FILL_PRUNED = []
for _pass in range(60):
    _c0, _d0 = walkway_damage(_without, _with, ROUTE_SLACK)
    _bad = _c0 + [d[:2] for d in _d0]
    _ends = [(run, o) for run in MARK_RUNS if run for o in {id(run[0]): run[0], id(run[-1]): run[-1]}.values()]
    if not _bad or not _ends:
        break
    _sample = _bad[::max(1, len(_bad) // 150)]
    _ends.sort(key=lambda ro: min(math.hypot(ro[1].location.x - x, ro[1].location.y - y) for x, y in _sample))
    _done = False
    for run, o in _ends[:4]:
        trial = route_field([q for q in C_MAZE.objects if q is not o])
        _c1, _d1 = walkway_damage(_without, trial, ROUTE_SLACK)
        if len(_c1) + len(_d1) < len(_bad):
            run.remove(o)
            FILL_PRUNED.append(o["marked"])
            bpy.data.objects.remove(o)
            _with, _done = trial, True
            break
    if not _done:
        break
route_growth = {}
for k, (x, y) in route_sources.items():
    a, b = _without(x, y), _with(x, y)
    if a is None:
        continue
    if b is None:
        problems.append((k, "route to the printer cut by office props"))
    elif b - a > ROUTE_SLACK:
        problems.append((k, "route to the printer longer by", round(b - a, 2)))
    elif b - a > 0.01:
        route_growth[k] = round(b - a, 2)

# No walkway anywhere may be blocked by the office props (owner 2026-11-28): every floor spot an avatar
# can stand on without the props must still be reachable with them, and no further than ROUTE_SLACK
# more to walk to the printer.
_cut, _detour = walkway_damage(_without, _with, ROUTE_SLACK)
if _cut:
    problems.append(("office props", "cut off floor area (cells)", len(_cut), str(_cut[:4])))
if _detour:
    problems.append(("office props", "lengthen walks (cells)", len(_detour), str(sorted(_detour, key=lambda t: -t[2])[:4])))
# All furniture (owner 2026-11-28: no asset may block any walkway): compared with the walls alone, no
# floor area of FURN_CUT_AREA or more may be sealed off and no spot may need a FURN_DETOUR longer walk.
# Smaller pockets (between a desk and its partition) and short detours round desk rows are cubicle
# layout, not walkways.
FURN_CUT_AREA, FURN_DETOUR, FURN_DETOUR_AREA = 0.5, 2.0, 1.0
from collections import deque as _dq


def cell_clusters(cells):
    pts = {(round(c[0] / ROUTE_CELL), round(c[1] / ROUTE_CELL)): c for c in cells}
    seen, out = set(), []
    for k in pts:
        if k in seen:
            continue
        q = _dq([k]); seen.add(k); comp = []
        while q:
            u = q.popleft(); comp.append(pts[u])
            for d in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)):
                v = (u[0] + d[0], u[1] + d[1])
                if v in pts and v not in seen:
                    seen.add(v); q.append(v)
        cx = sum(c[0] for c in comp) / len(comp); cy = sum(c[1] for c in comp) / len(comp)
        out.append((round(len(comp) * ROUTE_CELL ** 2, 1), round(math.hypot(cx, cy), 1),
                    round(math.degrees(math.atan2(cy, cx)) % 360, 1)))
    return out


_walls_only = route_field([o for o in C_MAZE.objects if o["tag"] in ("Ring", "Cross", "Divider")
                          or o["proto"] == "glass_wall"])
_fc, _fd_ = walkway_damage(_walls_only, _with, FURN_DETOUR)
for area, r_, a_ in cell_clusters(_fc):
    if area >= FURN_CUT_AREA:
        problems.append(("furniture", "seals off floor (m2, r, deg)", area, r_, a_))
for area, r_, a_ in cell_clusters(_fd_):
    if area >= FURN_DETOUR_AREA:      # smaller ones are dead-end niches by a wall end, not walkways
        problems.append(("furniture", "forces a detour > %.1f m (m2, r, deg)" % FURN_DETOUR, area, r_, a_))
furniture_walkway_diag = {"small_pockets": [c for c in cell_clusters(_fc) if c[0] < FURN_CUT_AREA],
                          "small_detour_niches": [c for c in cell_clusters(_fd_) if c[0] < FURN_DETOUR_AREA]}

# Desks, seats and screens must make sense together (owner 2026-11-28). Every model's front is -Y:
# the user side of a desk, the display of a screen or laptop, the seat front of a chair.
DESK_PROTOS = ("desk", "desk_corner")
ON_DESK = ("screen", "laptop", "prop_laptop")
SEAT_PROTOS = tuple(q for q in P if q.startswith("chair_") and q != "chair_wood")


def front_of(o):
    return Vector((math.sin(o.rotation_euler.z), -math.cos(o.rotation_euler.z), 0.0))


_desks = [o for o in C_MAZE.objects if o["proto"] in DESK_PROTOS]
desk_audit = {"items": 0, "seats": 0}
for o in C_MAZE.objects:
    if o["proto"] in ON_DESK:
        desk_audit["items"] += 1
        under = [q for q in _desks if rect_distance(o.location.x, o.location.y, q) <= 0.0
                 and abs(o.location.z - (q.location.z + P[q["proto"]]["size"].z)) < 0.05]
        if not under:
            if not any(rect_distance(o.location.x, o.location.y, q) <= 0.0 for q in C_MAZE.objects
                       if q["proto"] in ("meeting_table",)):
                problems.append((o.name, "not standing on a desk or table"))
            continue
        q = under[0]
        fd = front_of(q)
        if front_of(o).dot(fd) < 0.7:
            problems.append((o.name, "faces away from the user side of", q.name))
        if o["proto"] == "screen" and q["proto"] != "desk_corner" and (o.location - q.location).dot(fd) > 0.05:
            problems.append((o.name, "screen on the user's half of", q.name))
    elif o["proto"] in SEAT_PROTOS:
        near_d = [q for q in _desks if (q.location - o.location).xy.length < 1.6]
        if not near_d:
            continue
        desk_audit["seats"] += 1
        q = min(near_d, key=lambda q: (q.location - o.location).xy.length)
        fd = front_of(q)
        if (o.location - q.location).dot(fd) < 0.2:
            problems.append((o.name, "seat on the wrong side of", q.name))
        if front_of(o).dot(fd) > -0.6:
            problems.append((o.name, "seat not facing", q.name))

# ------------------------------------------------------------------ cables
# Cables from every activation panel to a cable collar around the boss printer. The printer is a
# static scene entity (it does not ride the floor), so the cables end in a low collar ring on the
# floor around it, which turns with the floor like the rest of this GLB.
#   - The DRAPED_PANELS panels furthest from the printer: cables thrown carelessly over desks and
#     cubicle walls. Between supports they drop steeply to the floor (DRAPE_SLOPE), so no span is
#     left hanging where a player could walk into it (checked below).
#   - The rest: on the floor along the shortest walkable route, with slack wobble and a few loops.
# Visual only: no collider, players walk over the floor cables.
import heapq
import random
CABLE_R = 0.03
CABLE_SIDES = 6
COLLAR_R0, COLLAR_R1, COLLAR_H = 2.45, 2.95, 0.05
CELL = 0.15
GRID_HALF = 23.1
GN = int(round(2 * GRID_HALF / CELL)) + 1
FLOOR_CLEAR = 0.14        # floor cables keep this far from every piece's footprint
DRAPE_MAX_H = 1.8         # draped cables may go over pieces up to this tall (desks, cubicle walls)
DRAPE_SLOPE = 5.0         # metres of drop per metre: draped cable falls almost straight off an edge
DRAPED_PANELS = 2
AIR_REACH = 0.32          # a raised cable must stay this close to a support (narrower than a player)
M_CABLES = [mat("M_Cable_Black", (0.03, 0.03, 0.035), 0.55), mat("M_Cable_Grey", (0.28, 0.29, 0.31), 0.55),
            mat("M_Cable_Yellow", (0.95, 0.72, 0.08), 0.55)]
M_COLLAR = M_PANEL_FRAME


def dims(o):
    p = P[o["proto"]]
    return p["size"].x * o.scale.x / 2, p["size"].y / 2, o.location.z + p["size"].z


def is_support(o):
    return (o.users_collection[0] == C_MAZE and P[o["proto"]]["collide"]
            and dims(o)[2] <= DRAPE_MAX_H + FLOOR_Z)


BUCKET = 2.0
_buckets = {}
PIECES = list(C_MAZE.objects) + list(C_MARK.objects)
for o in PIECES:
    hx, hy, _ = dims(o)
    rr = math.hypot(hx, hy) + 1.0
    for bx in range(int(math.floor((o.location.x - rr) / BUCKET)), int(math.floor((o.location.x + rr) / BUCKET)) + 1):
        for by in range(int(math.floor((o.location.y - rr) / BUCKET)), int(math.floor((o.location.y + rr) / BUCKET)) + 1):
            _buckets.setdefault((bx, by), []).append(o)


def near(x, y):
    return _buckets.get((int(math.floor(x / BUCKET)), int(math.floor(y / BUCKET))), ())


def gxy(c):
    return -GRID_HALF + (c // GN) * CELL, -GRID_HALF + (c % GN) * CELL


def gcell(x, y):
    return int(round((x + GRID_HALF) / CELL)) * GN + int(round((y + GRID_HALF) / CELL))


# Distance fields on the grid (capped at CAP): to any piece, and to anything a draped cable must not
# cross (tall pieces, props without colliders such as screens and chairs, dumps and panels).
CAP = 1.0
d_all = [CAP] * (GN * GN)
d_drape = [CAP] * (GN * GN)
for o in PIECES:
    hx, hy, _ = dims(o)
    rr = math.hypot(hx, hy) + CAP
    blocks_drape = not is_support(o)
    i0, i1 = int((o.location.x - rr + GRID_HALF) / CELL), int((o.location.x + rr + GRID_HALF) / CELL) + 1
    j0, j1 = int((o.location.y - rr + GRID_HALF) / CELL), int((o.location.y + rr + GRID_HALF) / CELL) + 1
    for i in range(max(i0, 0), min(i1, GN - 1) + 1):
        for j in range(max(j0, 0), min(j1, GN - 1) + 1):
            c = i * GN + j
            x, y = gxy(c)
            d = rect_distance(x, y, o)
            if d < d_all[c]:
                d_all[c] = d
            if blocks_drape and d < d_drape[c]:
                d_drape[c] = d


def field(f, x, y):
    c = gcell(x, y)
    return f[c] if 0 <= c < GN * GN else 0.0


def astar(panel, draped):
    """Grid route from the panel centre to the collar edge. Floor: around everything, slightly
    preferring room to spare. Draped: straight over low supports, around everything else."""
    def passable(c):
        x, y = gxy(c)
        if math.hypot(x, y) > FLOOR_R - 0.35:
            return False
        if rect_distance(x, y, panel) <= 0.2:
            return True
        return (d_drape[c] > 0.12) if draped else (d_all[c] > FLOOR_CLEAR)

    def step_cost(c, length):
        if draped:
            return length
        return length * (1.0 + 0.8 * max(0.0, 0.6 - d_all[c]))

    start = gcell(panel.location.x, panel.location.y)
    goal_r = COLLAR_R1 + 0.05
    h = lambda c: max(0.0, math.hypot(*gxy(c)) - goal_r)
    g = {start: 0.0}
    came = {}
    openh = [(h(start), start)]
    nbrs = [(di, dj, math.hypot(di, dj) * CELL) for di in (-1, 0, 1) for dj in (-1, 0, 1) if di or dj]
    while openh:
        _, c = heapq.heappop(openh)
        if math.hypot(*gxy(c)) <= goal_r:
            out = [c]
            while out[-1] in came:
                out.append(came[out[-1]])
            return [gxy(k) for k in reversed(out)]
        ci, cj = divmod(c, GN)
        for di, dj, ln in nbrs:
            ni, nj = ci + di, cj + dj
            if not (0 <= ni < GN and 0 <= nj < GN):
                continue
            n = ni * GN + nj
            if not passable(n):
                continue
            ng = g[c] + step_cost(n, ln)
            if ng < g.get(n, 1e18):
                g[n] = ng
                came[n] = c
                heapq.heappush(openh, (ng + h(n), n))
    return None


def chaikin(pts, it=3):
    for _ in range(it):
        out = [pts[0]]
        for a, b in zip(pts, pts[1:]):
            out.append((0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]))
            out.append((0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]))
        out.append(pts[-1])
        pts = out
    return pts


def resample(pts, step):
    out = [pts[0]]
    acc = 0.0
    for a, b in zip(pts, pts[1:]):
        seg = math.hypot(b[0] - a[0], b[1] - a[1])
        if seg < 1e-9:
            continue
        t = step - acc
        while t <= seg:
            out.append((a[0] + (b[0] - a[0]) * t / seg, a[1] + (b[1] - a[1]) * t / seg))
            t += step
        acc = seg - (t - step)
    if math.hypot(out[-1][0] - pts[-1][0], out[-1][1] - pts[-1][1]) > step * 0.3:
        out.append(pts[-1])
    return out


def wobble(pts, amp, f, seed, margin):
    """Lateral slack: offset along the normal by a two-wave noise, never more than the clearance
    around the point allows (the distance field bounds how far it may move), tapered at both ends."""
    rnd = random.Random(seed)
    p1, p2 = rnd.uniform(0, 6.3), rnd.uniform(0, 6.3)
    w1, w2 = rnd.uniform(3.5, 6.0), rnd.uniform(1.4, 2.2)
    n = len(pts)
    out = []
    s = 0.0
    for k in range(n):
        if k:
            s += math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1])
        a, b = pts[max(k - 1, 0)], pts[min(k + 1, n - 1)]
        tx, ty = b[0] - a[0], b[1] - a[1]
        tl = math.hypot(tx, ty) or 1.0
        nx, ny = -ty / tl, tx / tl
        taper = min(1.0, k / 12.0, (n - 1 - k) / 12.0)
        off = amp * taper * (0.75 * math.sin(6.283 * s / w1 + p1) + 0.25 * math.sin(6.283 * s / w2 + p2))
        lim = max(0.0, field(f, *pts[k]) - margin)
        off = max(-lim, min(lim, off))
        out.append((pts[k][0] + nx * off, pts[k][1] + ny * off))
    return out


def add_loops(pts, zs, count, seed):
    """Coils of spare cable left on the floor where there is room (careless cable management)."""
    rnd = random.Random(seed)
    for _ in range(count):
        cands = [k for k in range(15, len(pts) - 15)
                 if field(d_all, *pts[k]) >= 0.95 and 3.6 < math.hypot(*pts[k]) < 9.0]
        if not cands:
            return pts, zs
        k = rnd.choice(cands)
        a, b = pts[k - 1], pts[k + 1]
        tx, ty = b[0] - a[0], b[1] - a[1]
        tl = math.hypot(tx, ty) or 1.0
        tx, ty = tx / tl, ty / tl
        side = rnd.choice((-1, 1))
        rad = rnd.uniform(0.28, 0.4)
        cx, cy = pts[k][0] - ty * side * rad, pts[k][1] + tx * side * rad
        a0 = math.atan2(pts[k][1] - cy, pts[k][0] - cx)
        loop, lz = [], []
        steps = 18
        for m in range(1, steps):
            t = m / steps
            ang = a0 + side * 6.283 * t   # turn the way the cable is already heading
            loop.append((cx + rad * math.cos(ang) + tx * 0.25 * t, cy + rad * math.sin(ang) + ty * 0.25 * t))
            # the coil rides over itself where it crosses the incoming cable
            lz.append(zs[k] + 2.1 * CABLE_R * math.sin(math.pi * t) ** 2 * (1 if t > 0.5 else 0.25))
        # the coil ends ~0.25 m further along: rejoin the route past that point, no backtrack
        pts = pts[:k + 1] + loop + pts[k + 4:]
        zs = zs[:k + 1] + lz + zs[k + 4:]
    return pts, zs


def support_z(x, y):
    h = None
    for o in near(x, y):
        if is_support(o) and rect_distance(x, y, o) <= 0.0:
            top = dims(o)[2]
            h = top if h is None or top > h else h
    return h


def drape_profile(pts, base):
    """Cable height along a draped route: resting on supports, falling at DRAPE_SLOPE off their
    edges, on the floor everywhere else."""
    n = len(pts)
    s = [0.0]
    for a, b in zip(pts, pts[1:]):
        s.append(s[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    sup = []
    for x, y in pts:
        h = support_z(x, y)
        sup.append(base if h is None else h + CABLE_R)
    z = list(sup)
    for k in range(1, n):
        z[k] = max(z[k], z[k - 1] - DRAPE_SLOPE * (s[k] - s[k - 1]))
    for k in range(n - 2, -1, -1):
        z[k] = max(z[k], z[k + 1] - DRAPE_SLOPE * (s[k + 1] - s[k]))
    for _ in range(2):   # soften the kinks a little, never sinking into a support
        z = [z[0]] + [max(sup[k], (z[k - 1] + 2 * z[k] + z[k + 1]) / 4) for k in range(1, n - 1)] + [z[-1]]
    return z, sup


def simplify(pts3, tol):
    """Douglas-Peucker in 3D."""
    if len(pts3) < 3:
        return pts3
    a, b = Vector(pts3[0]), Vector(pts3[-1])
    ab = b - a
    L2 = ab.length_squared or 1e-12
    best, idx = 0.0, 0
    for k in range(1, len(pts3) - 1):
        p = Vector(pts3[k])
        t = max(0.0, min(1.0, (p - a).dot(ab) / L2))
        d = (p - (a + ab * t)).length
        if d > best:
            best, idx = d, k
    if best <= tol:
        return [pts3[0], pts3[-1]]
    return simplify(pts3[:idx + 1], tol)[:-1] + simplify(pts3[idx:], tol)


def tube(bm, pts3, radius, mat_index):
    vs = [Vector(p) for p in pts3]
    clean = [vs[0]]
    for v in vs[1:]:
        if (v - clean[-1]).length > 0.005:
            clean.append(v)
    vs = clean
    n = len(vs)
    T = [(vs[min(k + 1, n - 1)] - vs[max(k - 1, 0)]).normalized() for k in range(n)]
    nrm = T[0].cross(Vector((0, 0, 1)))
    if nrm.length < 1e-6:
        nrm = Vector((1, 0, 0))
    nrm.normalize()
    rings = []
    for k in range(n):
        nrm = nrm - T[k] * nrm.dot(T[k])
        if nrm.length < 1e-6:
            nrm = T[k].orthogonal()
        nrm.normalize()
        bn = T[k].cross(nrm)
        rings.append([bm.verts.new(vs[k] + radius * (math.cos(a) * nrm + math.sin(a) * bn))
                      for a in (6.2832 * q / CABLE_SIDES for q in range(CABLE_SIDES))])
    for r0, r1 in zip(rings, rings[1:]):
        for q in range(CABLE_SIDES):
            f = bm.faces.new((r0[q], r0[(q + 1) % CABLE_SIDES], r1[(q + 1) % CABLE_SIDES], r1[q]))
            f.material_index = mat_index
            f.smooth = True
    for ring, rev in ((rings[0], True), (rings[-1], False)):
        f = bm.faces.new(list(reversed(ring)) if rev else ring)
        f.material_index = mat_index


# --- cable splines ---
# One editable Bezier curve per cable ("Cable_Spline_NN", NN = panel number) along the cable's centre
# line, from the panel plug to the collar. Origin at the plug. Guides only: not exported; the GLB
# uses the Arena_Cables tubes. Rebuilt on every run, so hand edits to the splines are lost on rerun.
SPLINE_TOL = 0.02         # max distance between a spline and its cable centre line
SPLINE_CORNER = 60.0      # centre-line turns sharper than this become corner (free-handle) points


def _bez(c, t):
    u = 1 - t
    return c[0] * (u * u * u) + c[1] * (3 * u * u * t) + c[2] * (3 * u * t * t) + c[3] * (t * t * t)


def fit_bezier(p, t0, t1, tol):
    """Least-squares cubic Bezier fit (Schneider) with end tangents t0 / t1, split until within tol."""
    a, b = p[0], p[-1]
    if len(p) == 2:
        d = (b - a).length / 3
        return [(a, a + t0 * d, b + t1 * d, b)]
    u = [0.0]
    for q, r in zip(p, p[1:]):
        u.append(u[-1] + (r - q).length)
    arc = u[-1]
    u = [v / u[-1] for v in u]
    chord = (b - a).length
    worst = None
    for _ in range(6):
        c00 = c01 = c11 = x0 = x1 = 0.0
        for q, t in zip(p, u):
            s = 1 - t
            a0, a1 = t0 * (3 * s * s * t), t1 * (3 * s * t * t)
            rest = q - a * (s * s * s + 3 * s * s * t) - b * (t * t * t + 3 * s * t * t)
            c00 += a0.dot(a0)
            c01 += a0.dot(a1)
            c11 += a1.dot(a1)
            x0 += a0.dot(rest)
            x1 += a1.dot(rest)
        det = c00 * c11 - c01 * c01
        l0 = (x0 * c11 - x1 * c01) / det if abs(det) > 1e-12 else 0.0
        l1 = (c00 * x1 - c01 * x0) / det if abs(det) > 1e-12 else 0.0
        if not (1e-3 * chord < l0 < 0.75 * arc and 1e-3 * chord < l1 < 0.75 * arc):   # no overshoot
            l0 = l1 = chord / 3
        c = (a, a + t0 * l0, b + t1 * l1, b)
        errs = [(_bez(c, t) - q).length for q, t in zip(p, u)]
        k = max(range(len(p)), key=lambda i: errs[i])
        if worst is None or errs[k] < worst[0]:
            worst = (errs[k], k, c)
        if worst[0] <= tol:
            return [worst[2]]
        for i in range(1, len(p) - 1):   # Newton reparametrisation
            t = u[i]
            s = 1 - t
            d1 = ((c[1] - c[0]) * (s * s) + (c[2] - c[1]) * (2 * s * t) + (c[3] - c[2]) * (t * t)) * 3
            d2 = ((c[2] - c[1] * 2 + c[0]) * s + (c[3] - c[2] * 2 + c[1]) * t) * 6
            e = _bez(c, t) - p[i]
            den = d1.dot(d1) + e.dot(d2)
            if abs(den) > 1e-12:
                u[i] = max(0.0, min(1.0, t - e.dot(d1) / den))
        if any(x >= y for x, y in zip(u, u[1:])):
            break
    k = max(1, min(len(p) - 2, worst[1]))
    tm = (p[k - 1] - p[k + 1]).normalized()
    return fit_bezier(p[:k + 1], t0, tm, tol) + fit_bezier(p[k:], -tm, t1, tol)


def cable_spline(name, pts3, coll, material):
    vs = [Vector(pts3[0])]
    for q in pts3[1:]:
        if (Vector(q) - vs[-1]).length > 0.005:
            vs.append(Vector(q))
    corners = [0]
    for k in range(1, len(vs) - 1):
        if (vs[k] - vs[k - 1]).angle(vs[k + 1] - vs[k]) > math.radians(SPLINE_CORNER):
            corners.append(k)
    corners.append(len(vs) - 1)
    segs, joints = [], []
    for i, j in zip(corners, corners[1:]):
        d = [vs[i]]
        for q, r in zip(vs[i:j], vs[i + 1:j + 1]):
            n = max(1, int((r - q).length / 0.08))
            d += [q.lerp(r, m / n) for m in range(1, n + 1)]
        joints.append(len(segs))
        segs += fit_bezier(d, (d[1] - d[0]).normalized(), (d[-2] - d[-1]).normalized(), SPLINE_TOL)
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    cu.resolution_u = 12
    cu.materials.append(material)
    sp = cu.splines.new('BEZIER')
    sp.bezier_points.add(len(segs))
    org = segs[0][0]
    for k, pt in enumerate(sp.bezier_points):
        smooth = 0 < k < len(segs) and k not in joints
        pt.handle_left_type = pt.handle_right_type = 'ALIGNED' if smooth else 'FREE'
        co = segs[k][0] if k < len(segs) else segs[-1][3]
        hl = segs[k - 1][2] if k else co * 2 - segs[0][1]
        hr = segs[k][1] if k < len(segs) else co * 2 - segs[-1][2]
        pt.co, pt.handle_left, pt.handle_right = co - org, hl - org, hr - org
    o = bpy.data.objects.new(name, cu)
    o.location = org
    o.show_in_front = True     # readable through the cable tubes and furniture
    coll.objects.link(o)
    return o
# --- end cable splines ---


panels = sorted((g for g in C_MARK.objects if g["tag"] == "Panel"), key=lambda g: g.name)
draped_names = {g.name for g in sorted(panels, key=lambda g: -g.location.length)[:DRAPED_PANELS]}
cable_bm = bmesh.new()
cable_info = {}
CABLE_POINTS = []       # centre line of every cable, for the debris
C_SPLINES = new_coll("Cable_Splines")
BASE_Z = FLOOR_Z + CABLE_R
for idx, panel in enumerate(panels):
    draped = panel.name in draped_names
    route = astar(panel, draped)
    if route is None:
        problems.append((panel.name, "no cable route to the printer"))
        continue
    pts = resample(chaikin(route, 3), 0.05 if draped else 0.1)
    if draped:
        pts = wobble(pts, 0.18, d_drape, idx, 0.12 + CABLE_R)
    else:
        pts = wobble(pts, 0.6, d_all, idx, FLOOR_CLEAR * 0.5 + CABLE_R)
    # Start at the panel's rim (the cable plugs into its side), end on the collar.
    inside = [k for k, p in enumerate(pts) if rect_distance(p[0], p[1], panel) < -0.04]
    pts = pts[(inside[-1] + 1) if inside else 0:]
    while len(pts) > 2 and math.hypot(*pts[-1]) < COLLAR_R1 + 0.02:
        pts.pop()
    ex, ey = pts[-1]
    er = math.hypot(ex, ey)
    lay = BASE_Z + 0.004 * idx
    if draped:
        zs, sup = drape_profile(pts, lay)
    else:
        zs = [lay] * len(pts)
        pts, zs = add_loops(pts, zs, 1 + idx % 2, 100 + idx)
    rim = pts[0]
    dx, dy = rim[0] - panel.location.x, rim[1] - panel.location.y
    dl = math.hypot(dx, dy) or 1.0
    plug = (rim[0] - dx / dl * 0.08, rim[1] - dy / dl * 0.08)
    pts3 = [(plug[0], plug[1], FLOOR_Z + 0.06)] + [(p[0], p[1], z) for p, z in zip(pts, zs)]
    pts3.append((ex / er * (COLLAR_R1 - 0.12), ey / er * (COLLAR_R1 - 0.12), FLOOR_Z + COLLAR_H + 0.01))
    pts3 = simplify(pts3, 0.006)
    CABLE_POINTS.append(pts3)
    mi = 2 if idx % 3 == 0 else (0 if draped else 1)
    tube(cable_bm, pts3, CABLE_R, mi)
    spline = cable_spline("Cable_Spline_" + panel.name[-2:], pts3, C_SPLINES, M_CABLES[mi])
    spline["panel"] = panel.name
    length = sum((Vector(b) - Vector(a)).length for a, b in zip(pts3, pts3[1:]))
    info = {"draped": draped, "points": len(pts3), "length_m": round(length, 1)}
    # Checks: floor cables clear of every footprint; draped cables never cross tall pieces or props,
    # and wherever they are off the floor they stay within AIR_REACH of a support.
    if any(math.hypot(*p) > FLOOR_R - 0.2 for p in pts):
        problems.append((panel.name, "cable past the floor edge"))
    if draped:
        worst = 0.0
        for p, z in zip(pts, zs):
            if rect_distance(p[0], p[1], panel) <= 0:
                continue
            if any(not is_support(o) and o is not panel and rect_distance(p[0], p[1], o) < CABLE_R for o in near(*p)):
                problems.append((panel.name, "draped cable crosses a tall piece or prop", [round(v, 2) for v in p]))
                break
            if z > lay + 0.05 and support_z(*p) is None:
                d = min((rect_distance(p[0], p[1], o) for o in near(*p) if is_support(o)), default=9.0)
                worst = max(worst, d)
        info["max_air_reach_m"] = round(worst, 2)
        info["max_height_m"] = round(max(zs) - FLOOR_Z, 2)
        if worst > AIR_REACH:
            problems.append((panel.name, "draped cable hangs in the open", round(worst, 2)))
    else:
        for p in pts:
            if any(o is not panel and rect_distance(p[0], p[1], o) < CABLE_R for o in near(*p)):
                problems.append((panel.name, "floor cable runs under a piece", [round(v, 2) for v in p]))
                break
    cable_info[panel.name] = info

# Collar: low ring on the floor around the printer, where the cables plug in.
segs = 72
rings = []
for rr, zz in ((COLLAR_R0, 0.0), (COLLAR_R0 + 0.03, COLLAR_H), (COLLAR_R1 - 0.03, COLLAR_H), (COLLAR_R1, 0.0)):
    rings.append([cable_bm.verts.new((rr * math.cos(6.2832 * q / segs), rr * math.sin(6.2832 * q / segs), FLOOR_Z + zz))
                  for q in range(segs)])
for r0, r1 in zip(rings, rings[1:]):
    for q in range(segs):
        f = cable_bm.faces.new((r0[q], r1[q], r1[(q + 1) % segs], r0[(q + 1) % segs]))   # faces up/out
        f.material_index = 3
me = bpy.data.meshes.new("Arena_Cables")
cable_bm.to_mesh(me)
cable_bm.free()
for m in M_CABLES + [M_COLLAR]:
    me.materials.append(m)
E_CABLES = bpy.data.objects.new("Arena_Cables", me)
C_EXPORT.objects.link(E_CABLES)

# ------------------------------------------------------------------ debris round the printer
with open(ROOT + "blender/arena_debris.py", encoding="utf-8") as fh:
    exec(compile(fh.read(), "arena_debris.py", "exec"), globals())

problems = sorted(set(problems), key=str)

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
# Ceiling: collider only. A visible glass sheet muted the scene colours (owner, 2026-11-28).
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


# Single-piece exports (origin = bottom centre). Hidden in renders; they sit at the arena centre.
E_AMMO = bpy.data.objects.new("Arena_AmmoDump", P["ammo_dump"]["mesh"])
E_PANEL = bpy.data.objects.new("Arena_ActivationPanel", P["activation_panel"]["mesh"])
for o in (E_AMMO, E_PANEL):
    C_EXPORT.objects.link(o)
    o.hide_render = True


def spots_ts():
    """Spot positions for the scene code, local to the floor pivot. The maze entity is yawed 180
    degrees under the pivot, which cancels the glTF axis turn, so a Blender point (x, y) sits at
    pivot-local (x, FLOOR_Y, y). Yaw: Blender counter-clockwise -> DCL clockwise, plus the same
    180-degree turn the piece GLB gets from the axis conversion."""
    def rows(tag):
        out = []
        for g in sorted((g for g in C_MARK.objects if g["tag"] == tag), key=lambda g: g.name):
            yaw = (180 - math.degrees(g.rotation_euler.z)) % 360
            out.append("  { x: %.2f, z: %.2f, yawDeg: %.1f }," % (g.location.x, g.location.y, yaw))
        return "\n".join(out)
    return (
        "// Generated by blender/arena_environment.py - do not edit by hand; edit AMMO_SPOTS /\n"
        "// PANEL_SPOTS there and rerun. Positions are local to the rotating floor pivot\n"
        "// (arena centre), metres; pieces stand on ARENA_FLOOR_Y.\n"
        "export const ARENA_FLOOR_Y = %.2f\n\n"
        "export const AMMO_DUMP_MODEL = 'assets/models/arena/ammo_dump.glb'\n"
        "export const ACTIVATION_PANEL_MODEL = 'assets/models/arena/activation_panel.glb'\n\n"
        "/** Ammo dumps (paper bundles), owner layout 2026-11-28. */\n"
        "export const ARENA_AMMO_DUMPS = [\n%s\n]\n\n"
        "/** Activation panels (walk-on pads, no collider), owner layout 2026-11-28. */\n"
        "export const ARENA_PANELS = [\n%s\n]\n" % (FLOOR_Z, rows("Ammo"), rows("Panel"))
    )


# ------------------------------------------------------------------ save + export
# Save first and export from the window scene with no context override (a temp_override
# export crashed Blender 5.2 on 2026-11-27).
EXPORT = globals().get("EXPORT", True)
exported = []
if EXPORT and not problems:
    import os
    os.makedirs(OUT, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=ROOT + "blender/arena_environment.blend")
    with open(ROOT + "src/config/arenaLayout.ts", "w", encoding="utf-8", newline="\n") as fh:
        fh.write(spots_ts())
    for fname, objs in (("arena_maze.glb", (E_MAZE, E_MAZE_COL, E_CABLES, E_DEBRIS)),
                        ("arena_enclosure.glb", (E_WALL, E_WALL_COL, E_GLASS_COL)),
                        ("ammo_dump.glb", (E_AMMO,)),
                        ("activation_panel.glb", (E_PANEL,))):
        for o in scn.objects:
            o.select_set(False)
        for o in objs:
            o.hide_render = False
            o.select_set(True)
        bpy.ops.export_scene.gltf(filepath=OUT + fname, export_format='GLB', use_selection=True,
                                  use_active_scene=True, export_apply=True, export_yup=True,
                                  export_lights=False, export_cameras=False)
        exported.append((fname, os.path.getsize(OUT + fname)))
    # Spark paths along the panel cables (src/config/cablePaths.ts).
    with open(ROOT + "blender/export_cable_paths.py", encoding="utf-8") as fh:
        exec(compile(fh.read(), "export_cable_paths.py", "exec"), {"ROOT": ROOT})
    for o in (E_MAZE_COL, E_WALL_COL, E_GLASS_COL, E_AMMO, E_PANEL):
        o.hide_render = True
        o.select_set(False)


result = {
    "problems": problems[:40],
    "n_problems": len(problems),
    "exported": exported,
    "spots_moved_m": {g.name: g["moved_m"] for g in C_MARK.objects if g["moved_m"]},
    "piece_tris": {k: P[k]["tris"] for k in ("ammo_dump", "activation_panel")},
    "maze_objects": len(maze_objs),
    "cables": cable_info,
    "prop_pieces": sum(1 for o in C_MAZE.objects if o["tag"] == "Props"),
    "route_growth_m": route_growth,
    "furniture_walkway_diag": furniture_walkway_diag,
    "desk_audit": desk_audit,
    "filing_marked": {k + 1: len(r_) for k, r_ in enumerate(MARK_RUNS)},
    "filing_earlier": sum(len(r_) for r_ in FILL_RUNS) + 3,
    "marked_skipped_overlap": MARK_SKIPPED,
    "filing_trimmed_from_mark": FILL_PRUNED,
    "cable_tris": tris(E_CABLES),
    "debris": debris_info,
    "tris": {o.name: tris(o) for o in (E_MAZE, E_MAZE_COL, E_WALL, E_WALL_COL, E_GLASS_COL)},
    "maze_materials": [m.name for m in E_MAZE.data.materials],
    "wall_materials": [m.name for m in E_WALL.data.materials],
    "proto_sizes": {k: [round(x, 2) for x in v["size"]] + [v["tris"]] for k, v in P.items()},
}
