# Windows on the inside of the arena's perimeter wall (arena_environment.py), which itself is left as it is.
# Run headless from the project folder:
#   blender --background --factory-startup --python blender/arena_windows.py
# Writes blender/arena_windows.blend and assets/models/arena/arena_windows.glb. Origin at the arena's centre.
# The view is blender/textures/window-view.png (tools/gen-window-view.mjs). No colliders: the wall has them.
import math
import os

import bmesh
import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))).replace("\\", "/") + "/"
OUT = ROOT + "assets/models/arena/arena_windows.glb"
# The wall is 72 flat facets of 5 degrees, their middles on the multiples of 5.
WALL = 23.248 * math.cos(math.radians(2.5))
WIDE, SILL, HEAD = 0.82, 1.25, 3.35     # half width of a pane; its bottom and top (the wall is 3.8 m)
FRAME, OUTER = 0.10, 0.09               # frame width; how far it stands off the wall (furniture turns inside r 22.95)
PAIRS = [k for k in range(72) if k % 4 in (0, 1)]   # two windows, two bare facets

scn = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
scn.unit_settings.system = 'METRIC'


def mat(name, rough):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = rough
    return m, b


frame, b = mat("M_Window_Frame", 0.7)
b.inputs["Base Color"].default_value = (0.90, 0.60, 0.39, 1)          # the wood of the wall's cap
b.inputs["Emission Color"].default_value = (0.90 * 0.06, 0.60 * 0.06, 0.39 * 0.06, 1)
b.inputs["Emission Strength"].default_value = 1.0
view, b = mat("M_Window_View", 1.0)
tex = view.node_tree.nodes.new("ShaderNodeTexImage")
tex.image = bpy.data.images.load(ROOT + "blender/textures/window-view.png")
view.node_tree.links.new(tex.outputs["Color"], b.inputs["Emission Color"])
b.inputs["Base Color"].default_value = (0.0, 0.0, 0.0, 1)
b.inputs["Emission Strength"].default_value = 0.4
b.inputs["Specular IOR Level"].default_value = 0.0

bm = bmesh.new()
uv = bm.loops.layers.uv.new("UVMap")


def face(a, m, pts, uvs=None):
    """pts: (across, up, off the wall); across grows to the right of someone looking out."""
    d, r = Vector((math.cos(a), math.sin(a), 0)), Vector((math.sin(a), -math.cos(a), 0))
    f = bm.faces.new([bm.verts.new(d * (WALL - off) + r * u + Vector((0, 0, z))) for u, z, off in pts])
    f.material_index = m
    for k, l in enumerate(f.loops):
        l[uv].uv = uvs[k] if uvs else (0, 0)


for n, k in enumerate(PAIRS):
    a = math.radians(5 * k)
    u0 = (n * 3 % 4) / 4
    face(a, 1, [(-WIDE, SILL, 0.02), (WIDE, SILL, 0.02), (WIDE, HEAD, 0.02), (-WIDE, HEAD, 0.02)],
         [(u0, 0), (u0 + 0.25, 0), (u0 + 0.25, 1), (u0, 1)])
    inner = [(-WIDE, SILL), (WIDE, SILL), (WIDE, HEAD), (-WIDE, HEAD)]
    outer = [(x + math.copysign(FRAME, x), z + (FRAME if z == HEAD else -FRAME)) for x, z in inner]
    for i in range(4):
        j = (i + 1) % 4
        (p, q), (s, t) = (inner[i], inner[j]), (outer[i], outer[j])
        face(a, 0, [(*s, OUTER), (*t, OUTER), (*q, OUTER), (*p, OUTER)])              # front
        face(a, 0, [(*p, OUTER), (*q, OUTER), (*q, 0.02), (*p, 0.02)])                # towards the glass
        if i:                                                                         # not the underside
            face(a, 0, [(*s, 0), (*t, 0), (*t, OUTER), (*s, OUTER)])
    for half_w, z0, z1 in ((0.03, SILL, HEAD),):
        face(a, 0, [(-half_w, z0, 0.06), (half_w, z0, 0.06), (half_w, z1, 0.06), (-half_w, z1, 0.06)])
    bar = SILL + (HEAD - SILL) * 0.62
    face(a, 0, [(-WIDE, bar - 0.03, 0.055), (WIDE, bar - 0.03, 0.055), (WIDE, bar + 0.03, 0.055), (-WIDE, bar + 0.03, 0.055)])
bm.normal_update()
me = bpy.data.meshes.new("Arena_Windows")
bm.to_mesh(me)
me.materials.append(frame)
me.materials.append(view)
ob = bpy.data.objects.new("Arena_Windows", me)
scn.collection.objects.link(ob)
print("WINDOWS", len(PAIRS), "TRIS", sum(len(p.vertices) - 2 for p in me.polygons))
bpy.ops.wm.save_as_mainfile(filepath=ROOT + "blender/arena_windows.blend")
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_animations=False, export_lights=False, export_cameras=False)
