# The painted dusk sky round the city (owner 2026-11-30): a box just outside city.py's skyline, closed overhead, with
# stars. It only glows with its picture, so the scene's own sky, sun and the arena's light stay as they are.
# Run headless from the project folder:
#   blender --background --factory-startup --python blender/city_sky.py
# Writes blender/city_sky.blend and assets/models/city/city_sky.glb. Origin as city.glb: street level under the arena's
# centre. Laid out x east, y up, z north. No colliders. Picture: blender/textures/city-sky.png (tools/gen-city-sky.mjs).
import math
import os
import random

import bmesh
import bpy

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))).replace("\\", "/") + "/"
EDGE, TOP = 39.95, 92.0         # the scene ends at 40 (the skyline stands at 39.8); the editor flags anything over 94 m
EYE = (0.0, 30.0, 8.0)          # the colours follow the angle seen from here, between the lounge and the battle camera
GLOW = 0.30
random.seed(9)

scn = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
scn.unit_settings.system = 'METRIC'
mats = []
for name in ("Sky", "Star"):
    m = bpy.data.materials.new("M_City_" + name)
    m.use_nodes = True
    m.use_backface_culling = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (0, 0, 0, 1)
    b.inputs["Roughness"].default_value = 1.0
    b.inputs["Specular IOR Level"].default_value = 0.0
    if name == "Sky":
        tex = m.node_tree.nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(ROOT + "blender/textures/city-sky.png")
        m.node_tree.links.new(tex.outputs["Color"], b.inputs["Emission Color"])
        b.inputs["Emission Strength"].default_value = GLOW
    else:
        b.inputs["Emission Color"].default_value = (0.75, 0.78, 0.9, 1)
        b.inputs["Emission Strength"].default_value = 0.25
    mats.append(m)

bm = bmesh.new()
uv = bm.loops.layers.uv.new("UVMap")


def height(p):
    """0 at the horizon and below, 1 straight up."""
    up = math.degrees(math.atan2(p[1] - EYE[1], math.hypot(p[0] - EYE[0], p[2] - EYE[2])))
    return min(0.997, max(0.003, up / 90))


def quad(pts, around):
    f = bm.faces.new([bm.verts.new((-x, -z, y)) for x, y, z in pts])
    for l, p, a in zip(f.loops, pts, around):
        l[uv].uv = (a, height(p))


COLS, ROWS = 10, 16
for s in range(4):
    def at(i, j):
        t = -EDGE + 2 * EDGE * i / COLS
        y = TOP * j / ROWS
        # Left to right for someone inside, facing the wall.
        return [(t, y, EDGE), (EDGE, y, -t), (-t, y, -EDGE), (-EDGE, y, t)][s]
    for i in range(COLS):
        for j in range(ROWS):
            quad([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], (i / 4, (i + 1) / 4, (i + 1) / 4, i / 4))
N = 10
for i in range(N):
    for j in range(N):
        x0, x1 = -EDGE + 2 * EDGE * i / N, -EDGE + 2 * EDGE * (i + 1) / N
        z0, z1 = -EDGE + 2 * EDGE * j / N, -EDGE + 2 * EDGE * (j + 1) / N
        quad([(x0, TOP, z1), (x1, TOP, z1), (x1, TOP, z0), (x0, TOP, z0)], (i / 4, (i + 1) / 4, (i + 1) / 4, i / 4))

# Stars: small diamonds a little in front of the sky, only well above the rooftops.
for _ in range(90):
    s, r = random.randrange(5), random.uniform(0.10, 0.24)
    a = random.uniform(-36, 36)
    if s == 4:
        c, (u, v) = (a, TOP - 0.3, random.uniform(-36, 36)), ((1, 0, 0), (0, 0, -1))
    else:
        y = random.uniform(60, TOP - 3)
        c = [(a, y, EDGE - 0.1), (EDGE - 0.1, y, -a), (-a, y, -EDGE + 0.1), (-EDGE + 0.1, y, a)][s]
        u, v = [(1, 0, 0), (0, 0, -1), (-1, 0, 0), (0, 0, 1)][s], (0, 1, 0)
    pts = [tuple(c[k] + r * (u[k] * du + v[k] * dv) for k in range(3)) for du, dv in ((-1, 0), (0, -1), (1, 0), (0, 1))]
    f = bm.faces.new([bm.verts.new((-x, -z, y)) for x, y, z in pts])
    f.material_index = 1

bm.normal_update()
me = bpy.data.meshes.new("City_Sky")
bm.to_mesh(me)
for m in mats:
    me.materials.append(m)
# One direction for every normal, so what little light the sky does take is even and the box's edges don't show.
me.normals_split_custom_set([(0, 0, -1)] * len(me.loops))
ob = bpy.data.objects.new("City_Sky", me)
scn.collection.objects.link(ob)
print("SKY TRIS", sum(len(p.vertices) - 2 for p in me.polygons))
bpy.ops.wm.save_as_mainfile(filepath=ROOT + "blender/city_sky.blend")
bpy.ops.export_scene.gltf(filepath=ROOT + "assets/models/city/city_sky.glb", export_format='GLB', export_yup=True, export_animations=False, export_lights=False, export_cameras=False)
