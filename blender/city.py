# The city round the fifth-floor arena: our tower, 16 buildings on the outer parcels, the streets and a far skyline.
# Run headless from the project folder:
#   blender --background --factory-startup --python blender/city.py
# Writes blender/city.blend and assets/models/city/city.glb. Origin: street level under the arena's centre (the "City"
# entity stands at 24, 0, 24). Everything is laid out in Decentraland directions, x east and z north of that centre;
# the scene reaches 40 m each way. No colliders.
# Everything is painted on blender/textures/city-sheet.png (tools/gen-city-sheet.mjs), dusk light and shade included: the
# model takes no light from the scene and glows with that picture instead (owner 2026-11-30).
import math
import os
import random

import bmesh
import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))).replace("\\", "/") + "/"
OUT = ROOT + "assets/models/city/city.glb"
os.makedirs(os.path.dirname(OUT), exist_ok=True)
random.seed(5)

ARENA_Y = 20.0
TOWER_R = 23.2
EDGE = 39.8             # the scene ends at 40
BAY, FLOOR = 2.5, 4.0   # one window of the facade: width, height
HALF = 5.0              # a building is 10 x 10
# Heights, west to east. The lounge (y 32-36) looks south, so that row towers over it; the rest stay mostly below the arena.
SOUTH = [48, 60, 52, 64, 44]
NORTH = [16, 12, 20, 12, 16]
WEST = [36, 24, 16]     # south to north
EAST = [28, 40, 12]

scn = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
scn.unit_settings.system = 'METRIC'
SHEET = bpy.data.images.load(ROOT + "blender/textures/city-sheet.png")
# How strongly the picture glows: sides turned to the last light (north and west) and tops, the other sides, the skyline.
GLOW = {"Light": 0.34, "Shade": 0.23, "Far": 0.22}
mats, index = [], {}
for name, strength in GLOW.items():
    m = bpy.data.materials.new("M_City_" + name)
    m.use_nodes = True
    m.use_backface_culling = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (0, 0, 0, 1)
    b.inputs["Roughness"].default_value = 1.0
    b.inputs["Specular IOR Level"].default_value = 0.0
    tex = m.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = SHEET
    m.node_tree.links.new(tex.outputs["Color"], b.inputs["Emission Color"])
    b.inputs["Emission Strength"].default_value = strength
    index[name] = len(mats)
    mats.append(m)

# Places on the sheet: pixels from its top left corner.
TINTS = ["Slate", "Brick", "Blue", "Teal", "Sand", "Ours"]          # facades, left to right
COLORS = ["Roof", "Trim", "Road", "Walk", "Paint", "Lamp", "Red", "Car", "Leaf", "Brick", "Dark"]
SHOP, POOL_ROAD, POOL_WALK = (768, 256, 128), (768, 384, 128), (896, 384, 128)


def at(px, py):
    return (px / 1024, 1 - py / 1024)


def tile(where, u0=0.0, v0=0.0, u1=1.0, v1=1.0):
    """Corners of (part of) a square on the sheet, anticlockwise from bottom left; kept off its edges."""
    x, y, size = where
    inset = 1.0
    f = lambda u, v: at(x + inset + u * (size - 2 * inset), y + size - inset - v * (size - 2 * inset))
    return [f(u0, v0), f(u1, v0), f(u1, v1), f(u0, v1)]


bm = bmesh.new()
uv = bm.loops.layers.uv.new("UVMap")


def face(m, pts, uvs=None, glow=None):
    """pts in x east, y up, z north, anticlockwise for someone looking at the front. m: a plain colour, if no uvs."""
    (ax, ay, az), (bx, by, bz), (cx, cy, cz) = pts[0], pts[1], pts[2]
    e, g = (bx - ax, by - ay, bz - az), (cx - ax, cy - ay, cz - az)
    # Left-handed axes: the front is at g x e.
    nx, ny, nz = g[1] * e[2] - g[2] * e[1], g[2] * e[0] - g[0] * e[2], g[0] * e[1] - g[1] * e[0]
    f = bm.faces.new([bm.verts.new((-x, -z, y)) for x, y, z in pts])
    f.material_index = index[glow or ("Light" if ny > 0.5 * math.hypot(nx, nz) or nz - nx > 0.01 * math.hypot(nx, nz) else "Shade")]
    if not uvs:
        i = COLORS.index(m)
        uvs = [at(768 + (i % 8) * 32 + 16, 512 + (i // 8) * 32 + 16)] * len(pts)
    for k, l in enumerate(f.loops):
        l[uv].uv = uvs[k]


def facade(tint, ax, az, bx, bz, y0, y1, ground, roof, first=0, cols=4):
    """Office front from (ax, az) to (bx, bz), left to right for someone facing it. Its floors count from `ground` to
    `roof`, so the lower half of a building shows the sheet's bottom floors and the upper half its top ones."""
    total = round((roof - ground) / FLOOR)
    i, end = round((y0 - ground) / FLOOR), round((y1 - ground) / FLOOR)
    half = (total + 1) // 2
    mirror = random.random() < 0.5
    while i < end:
        j = min(end, half) if i < half else end
        row = i if i < half else 16 - total + i
        x0, x1 = TINTS.index(tint) * 128 + first * 32, TINTS.index(tint) * 128 + (first + cols) * 32
        x0, x1 = (x1 - 0.5, x0 + 0.5) if mirror else (x0 + 0.5, x1 - 0.5)
        low, high = 1024 - row * 64 - 0.5, 1024 - (row + j - i) * 64 + 0.5
        ya, yb = ground + i * FLOOR, ground + j * FLOOR
        face(None, [(ax, ya, az), (bx, ya, bz), (bx, yb, bz), (ax, yb, az)], [at(x0, low), at(x1, low), at(x1, high), at(x0, high)])
        i = j


def corners(x, z, hx, hz):
    c = [(x - hx, z - hz), (x + hx, z - hz), (x + hx, z + hz), (x - hx, z + hz)]
    return [(*c[i], *c[(i + 1) % 4]) for i in range(4)]


def sides(m, x, z, hx, hz, y0, y1):
    for ax, az, bx, bz in corners(x, z, hx, hz):
        face(m, [(ax, y0, az), (bx, y0, bz), (bx, y1, bz), (ax, y1, az)])


def top(m, x, z, hx, hz, y):
    face(m, [(x - hx, y, z - hz), (x + hx, y, z - hz), (x + hx, y, z + hz), (x - hx, y, z + hz)])


def box(m, x, z, hx, hz, y0, y1, roof=None):
    sides(m, x, z, hx, hz, y0, y1)
    top(roof or m, x, z, hx, hz, y1)


def ring(m, r0, r1, y0, y1, n):
    """Band round the centre from radius r0 at y0 to r1 at y1, seen from outside. m: a colour, "Shop" or a facade."""
    for k in range(n):
        a, b = (2 * math.pi * k / n, 2 * math.pi * (k + 1) / n)
        if m == "Ours":
            facade(m, r0 * math.cos(a), r0 * math.sin(a), r0 * math.cos(b), r0 * math.sin(b), y0, y1, y0, y1, first=2 * (k % 2), cols=2)
            continue
        face(m, [(r0 * math.cos(a), y0, r0 * math.sin(a)), (r0 * math.cos(b), y0, r0 * math.sin(b)),
                 (r1 * math.cos(b), y1, r1 * math.sin(b)), (r1 * math.cos(a), y1, r1 * math.sin(a))], tile(SHOP) if m == "Shop" else None)


def rooftop(x, z, y, hx, kind):
    for sx, sz, w, d in ((0, -1, hx, 0.15), (0, 1, hx, 0.15), (-1, 0, 0.15, hx), (1, 0, 0.15, hx)):   # parapet
        box("Trim", x + sx * (hx - 0.15), z + sz * (hx - 0.15), w, d, y, y + 0.6)
    if kind == 0:                                                # air conditioning
        for dx, dz in ((-1.4, -1.0), (1.3, -1.2), (0.2, 1.5)):
            box("Trim", x + dx, z + dz, 0.8, 0.6, y, y + 1.0, "Roof")
    elif kind == 1:                                              # water tank
        for dx, dz in ((-0.8, -0.8), (0.8, -0.8), (-0.8, 0.8), (0.8, 0.8)):
            sides("Roof", x + dx, z + dz, 0.12, 0.12, y, y + 1.6)
        n = 8
        p = [(x + 1.4 * math.cos(2 * math.pi * k / n), z + 1.4 * math.sin(2 * math.pi * k / n)) for k in range(n)]
        for k in range(n):
            (ax, az), (bx, bz) = p[k], p[(k + 1) % n]
            face("Brick", [(ax, y + 1.6, az), (bx, y + 1.6, bz), (bx, y + 3.6, bz), (ax, y + 3.6, az)])
            face("Roof", [(ax, y + 3.6, az), (bx, y + 3.6, bz), (x, y + 4.5, z)])
    else:                                                        # mast with a red light
        box("Trim", x, z, 1.2, 1.2, y, y + 1.2, "Roof")
        sides("Trim", x, z, 0.12, 0.12, y + 1.2, y + 6)
        box("Red", x, z, 0.3, 0.3, y + 6, y + 6.6)


def building(x, z, height, n, east_lean=0):
    tint = TINTS[n % 5]
    # Shop floor with a lit front and an awning on the two sides that see a street.
    sides("Trim", x, z, HALF, HALF, 0.15, 4)
    for sx, sz in ((0, -1), (0, 1), (-1, 0), (1, 0)):
        ax, az = x + sx * (HALF + 0.03), z + sz * (HALF + 0.03)
        if max(abs(x + sx * HALF), abs(z + sz * HALF)) > 38 and abs(sx * x + sz * z) > 20 and sx * x + sz * z > 0:
            continue                                             # faces the edge of the scene
        tx, tz = -sz, sx                                         # left to right for someone facing it
        for o in (-2.6, 2.6):
            p = lambda k, y: (ax + tx * (o + k), y, az + tz * (o + k))
            face(None, [p(-1.9, 0.5), p(1.9, 0.5), p(1.9, 3.1), p(-1.9, 3.1)], tile(SHOP))
    setback = height >= 24 and n % 2 == 0
    body = height if not setback else height - (12 if height >= 40 else 8)
    for ax, az, bx, bz in corners(x, z, HALF, HALF):
        facade(tint, ax, az, bx, bz, 4, body, 4, height)
    top("Roof", x, z, HALF, HALF, body)
    if setback:
        for ax, az, bx, bz in corners(x, z, HALF - 1.25, HALF - 1.25):
            facade(tint, ax, az, bx, bz, body, height, 4, height, cols=3)
        top("Roof", x, z, HALF - 1.25, HALF - 1.25, height)
        for sx, sz, w, d in ((0, -1, HALF, 0.15), (0, 1, HALF, 0.15), (-1, 0, 0.15, HALF), (1, 0, 0.15, HALF)):
            box("Trim", x + sx * (HALF - 0.15), z + sz * (HALF - 0.15), w, d, body, body + 0.6)
    rooftop(x, z, height, HALF - 1.25 if setback else HALF, n % 3 if height < 40 else 2)
    box("Walk", x, z, HALF + 1.2 if abs(x) < 33 else HALF + 0.2, HALF + 1.2 if abs(z) < 33 else HALF + 0.2, 0.02, 0.15)


def pool(x, z, r):
    """Lamp light on the ground round (x, z): road and pavement meet at 28 m from the centre."""
    if abs(z) > abs(x):
        s, edge, across = math.copysign(1, z), 28.0, z
    else:
        s, edge, across = math.copysign(1, x), 28.0, x
    t = (edge - (abs(across) - r)) / (2 * r)                     # how much of the light falls on the road
    for where, f0, f1, y in ((POOL_ROAD, 0.0, t, 0.035), (POOL_WALK, t, 1.0, 0.165)):
        a0, a1 = s * (abs(across) - r + 2 * r * f0), s * (abs(across) - r + 2 * r * f1)
        q = [(x - r, a0), (x + r, a0), (x + r, a1), (x - r, a1)] if abs(z) > abs(x) else [(a0, z - r), (a1, z - r), (a1, z + r), (a0, z + r)]
        u = tile(where, 0, f0, 1, f1) if abs(z) > abs(x) else [tile(where, f0, 0, f1, 1)[k] for k in range(4)]
        order = [0, 1, 2, 3] if s > 0 else [3, 2, 1, 0] if abs(z) > abs(x) else [1, 0, 3, 2]
        face(None, [(q[k][0], y, q[k][1]) for k in order], [u[k] for k in order])


# Streets: one slab, lane dashes round the ring road and along the gaps, crossings at the corners.
top("Road", 0, 0, 40, 40, 0.02)
for k in range(-11, 12):
    for s in (-1, 1):
        top("Paint", k * 2.4, s * 26.2, 0.6, 0.1, 0.05)
        top("Paint", s * 26.2, k * 2.4, 0.1, 0.6, 0.05)
for a in (-24, -8, 8, 24):
    for s in (-1, 1):
        for k in range(5):
            top("Paint", a, s * (29.8 + k * 2.2), 0.1, 0.55, 0.05)
            top("Paint", s * (29.8 + k * 2.2), a, 0.55, 0.1, 0.05)
        for k in range(-2, 3):
            top("Paint", a + k * 0.8, s * 28.2, 0.22, 0.8, 0.055)
            top("Paint", s * 28.2, a + k * 0.8, 0.8, 0.22, 0.055)
# Street lamps and trees on the pavements facing the ring road, a pool of light under each lamp.
for a in (-21.5, -11, -5, 5, 11, 21.5):
    for s in (-1, 1):
        for x, z in ((a, s * 28.6), (s * 28.6, a)):
            if abs(x) > 27.5 and abs(z) > 27.5:
                continue
            if round(abs(a)) in (5, 22):
                pool(x, z, 2.6)
                sides("Trim", x, z, 0.07, 0.07, 0.02, 4.4)
                box("Lamp", x, z, 0.3, 0.3, 4.4, 4.75)
            else:
                sides("Brick", x, z, 0.12, 0.12, 0.02, 1.4)
                for k in range(6):
                    p, q = 2 * math.pi * k / 6, 2 * math.pi * (k + 1) / 6
                    face("Leaf", [(x + math.cos(p), 1.2, z + math.sin(p)), (x + math.cos(q), 1.2, z + math.sin(q)), (x, 3.8, z)])
# Cars on the ring road.
for n, (a, side) in enumerate([(-18, 0), (-6, 0), (9, 0), (20, 1), (-14, 1), (3, 1), (-20, 2), (-2, 2), (14, 2), (-9, 3), (6, 3), (19, 3)]):
    lane = 25.2 if n % 2 else 27.2
    x, z = [(a, lane), (a, -lane), (lane, a), (-lane, a)][side]
    long = side < 2
    hx, hz = (1.5, 0.7) if long else (0.7, 1.5)
    m = ["Car", "Red", "Walk", "Trim"][n % 4]
    box(m, x, z, hx, hz, 0.2, 0.85)
    sides("Dark", x, z, hx * 0.62 if long else hx * 0.85, hz * 0.85 if long else hz * 0.62, 0.85, 1.35)
    top(m, x, z, hx * 0.62 if long else hx * 0.85, hz * 0.85 if long else hz * 0.62, 1.35)

# Our tower: a round drum under the arena, with a cornice under its wall.
ring("Trim", TOWER_R, TOWER_R, 0.02, 0.8, 36)
ring("Shop", TOWER_R, TOWER_R, 0.8, 3.2, 36)
ring("Trim", TOWER_R, TOWER_R, 3.2, 4.0, 36)
ring("Ours", TOWER_R, TOWER_R, 4.0, ARENA_Y, 36)
ring("Trim", TOWER_R + 0.02, TOWER_R + 0.55, ARENA_Y - 0.8, ARENA_Y - 0.5, 72)
ring("Trim", TOWER_R + 0.55, TOWER_R + 0.55, ARENA_Y - 0.5, ARENA_Y - 0.1, 72)
ring("Trim", TOWER_R + 0.55, TOWER_R + 0.2, ARENA_Y - 0.1, ARENA_Y - 0.08, 72)
ring("Dark", TOWER_R + 0.2, TOWER_R - 1.5, ARENA_Y - 0.08, ARENA_Y - 0.05, 72)   # shows in the gap at the foot of the wall

# Buildings on the outer parcels, pushed to the edge so the ring road fits.
n = 0
P = [-34.2, -16, 0, 16, 34.2]
for i, x in enumerate(P):
    building(x, -34.2, SOUTH[i], n)
    building(x, 34.2, NORTH[i], n + 2)
    n += 1
for i, z in enumerate(P[1:4]):
    building(-34.2, z, WEST[i], n)
    building(34.2, z, EAST[i], n + 3)
    n += 1

# Far skyline: flat towers in two layers just inside the scene's edge, with small windows so they look distant.
for s in range(4):
    for band, off, lo, hi, widths in ((128, EDGE, 20, 54, (5, 10)), (0, EDGE - 0.15, 8, 32, (5, 9))):
        t = -EDGE
        while t < EDGE - 0.5:
            w = min(random.randrange(*widths), EDGE - t)
            h = random.randrange(lo, hi, 2)
            u0, u1 = t, t + w
            (ax, az), (bx, bz) = [((u0, off), (u1, off)), ((off, u1), (off, u0)), ((u1, -off), (u0, -off)), ((-off, u0), (-off, u1))][s]
            # Windows 1 m apart, floors 2 m; tall towers are stacked in 16 m pieces.
            x0 = 768 + 16 * random.randrange(0, 17 - math.ceil(w))
            for y in range(0, h, 16):
                up = min(16, h - y)
                lo_px, hi_px = band + 127.5, band + 127.5 - up * 8 + 1
                face(None, [(ax, y, az), (bx, y, bz), (bx, y + up, bz), (ax, y + up, az)],
                     [at(x0 + 0.5, lo_px), at(x0 + w * 16 - 0.5, lo_px), at(x0 + w * 16 - 0.5, hi_px), at(x0 + 0.5, hi_px)], "Far")
            t += w

bm.normal_update()
me = bpy.data.meshes.new("City")
bm.to_mesh(me)
for m in mats:
    me.materials.append(m)
ob = bpy.data.objects.new("City", me)
scn.collection.objects.link(ob)
lo = [min(v.co[i] for v in me.vertices) for i in range(3)]
hi = [max(v.co[i] for v in me.vertices) for i in range(3)]
print("CITY TRIS", sum(len(p.vertices) - 2 for p in me.polygons), "MATERIALS", len(mats), "BOUNDS", [round(c, 2) for c in lo], [round(c, 2) for c in hi])
bpy.ops.wm.save_as_mainfile(filepath=ROOT + "blender/city.blend")
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_animations=False, export_lights=False, export_cameras=False)
