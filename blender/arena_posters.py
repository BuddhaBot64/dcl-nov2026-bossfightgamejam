# Office posters on the inside of the arena's perimeter wall, one in each bare stretch between the windows
# (arena_windows.py). Run headless from the project folder:
#   blender --background --factory-startup --python blender/arena_posters.py
# Writes blender/arena_posters.blend and assets/models/arena/arena_posters.glb. Origin at the arena's centre.
# The pictures are blender/textures/posters.png, a 4 x 4 sheet (tools/gen-posters.mjs). No colliders: the wall has them.
import math
import os

import bmesh
import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))).replace("\\", "/") + "/"
OUT = ROOT + "assets/models/arena/arena_posters.glb"
APOTHEM = 23.248 * math.cos(math.radians(2.5))   # the wall: 72 flat facets of 5 degrees, middles on the multiples of 5
GRID = 4
WIDE, LOW, HIGH = 0.9, 1.1, 3.5                  # half width of a picture (3:4); its bottom and top (the wall is 3.8 m)
FRAME, OUT_BACK, OUT_FRONT = 0.07, 0.0, 0.06

# Bare stretches are facets 4j+2 and 4j+3, so their middles are at 20j + 12.5 degrees. Dividers at 30, 150 and 270
# meet the wall in three of them: two stay bare, the poster in the third moves to one side of the divider.
ANGLES = [20 * j + 12.5 for j in range(18)]
ANGLES = [274.0 if a == 272.5 else a for a in ANGLES if a not in (32.5, 152.5)]
# Cell of the sheet for each, so the styles alternate around the wall (cells 0-5 framed, 6-10 decrees, 11-15 HR).
ORDER = [0, 6, 11, 1, 7, 12, 2, 8, 13, 3, 9, 14, 4, 10, 15, 5]

scn = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
scn.unit_settings.system = 'METRIC'
m = bpy.data.materials.new("M_Posters")
m.use_nodes = True
m.use_backface_culling = True
b = m.node_tree.nodes["Principled BSDF"]
tex = m.node_tree.nodes.new("ShaderNodeTexImage")
tex.image = bpy.data.images.load(ROOT + "blender/textures/posters.png")
m.node_tree.links.new(tex.outputs["Color"], b.inputs["Base Color"])
m.node_tree.links.new(tex.outputs["Color"], b.inputs["Emission Color"])
b.inputs["Emission Strength"].default_value = 0.18
b.inputs["Roughness"].default_value = 1.0
b.inputs["Specular IOR Level"].default_value = 0.0

bm = bmesh.new()
uv = bm.loops.layers.uv.new("UVMap")
DARK = (0.004, 0.996)   # the black frame in the corner of the first picture


def face(a, pts, uvs=None):
    """pts: (across, up, off the wall); across grows to the right of someone looking out."""
    d, r = Vector((math.cos(a), math.sin(a), 0)), Vector((math.sin(a), -math.cos(a), 0))
    # On a seam a flat poster touches the wall only with its edges.
    bend = math.radians(abs((math.degrees(a) + 2.5) % 5 - 2.5))
    wall = (APOTHEM - (WIDE + FRAME) * math.sin(bend)) / math.cos(bend)
    f = bm.faces.new([bm.verts.new(d * (wall - off) + r * u + Vector((0, 0, z))) for u, z, off in pts])
    for k, l in enumerate(f.loops):
        l[uv].uv = uvs[k] if uvs else DARK


for deg, cell in zip(ANGLES, ORDER):
    a = math.radians(deg)
    x, z0, z1 = WIDE + FRAME, LOW - FRAME, HIGH + FRAME
    i = 0.5 / 512   # half a pixel, so neighbours don't bleed in
    u0, v1 = cell % GRID / GRID, 1 - cell // GRID / GRID
    u1, v0 = u0 + 1 / GRID - i, v1 - 1 / GRID + i
    u0, v1 = u0 + i, v1 - i
    face(a, [(-x, z0, OUT_FRONT), (x, z0, OUT_FRONT), (x, z1, OUT_FRONT), (-x, z1, OUT_FRONT)])
    face(a, [(-WIDE, LOW, OUT_FRONT + 0.015), (WIDE, LOW, OUT_FRONT + 0.015), (WIDE, HIGH, OUT_FRONT + 0.015), (-WIDE, HIGH, OUT_FRONT + 0.015)],
         [(u0, v0), (u1, v0), (u1, v1), (u0, v1)])
    for p, q in (((x, z0), (x, z1)), ((x, z1), (-x, z1)), ((-x, z1), (-x, z0))):   # not the underside
        face(a, [(*p, OUT_BACK), (*q, OUT_BACK), (*q, OUT_FRONT), (*p, OUT_FRONT)])
bm.normal_update()
me = bpy.data.meshes.new("Arena_Posters")
bm.to_mesh(me)
me.materials.append(m)
ob = bpy.data.objects.new("Arena_Posters", me)
scn.collection.objects.link(ob)
print("POSTERS", len(ANGLES), "TRIS", sum(len(p.vertices) - 2 for p in me.polygons))
bpy.ops.wm.save_as_mainfile(filepath=ROOT + "blender/arena_posters.blend")
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_animations=False, export_lights=False,
                          export_cameras=False, export_image_format='JPEG', export_image_quality=90)
