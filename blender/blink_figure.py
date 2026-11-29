# See-through stand-in figure for the hit blink (src/systems/hitBlink.ts). Origin at the feet. Run headless:
#   blender --background --factory-startup --python blender/blink_figure.py
# Writes assets/models/arena/blink_figure.glb.
import math
import os

import bmesh
import bpy
from mathutils import Matrix

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))).replace("\\", "/") + "/"
ALPHA = 0.35                          # PROVISIONAL
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
m = bpy.data.materials.new("M_Blink")
m.use_nodes = True
b = m.node_tree.nodes["Principled BSDF"]
b.inputs["Base Color"].default_value = (1, 1, 1, 1)
b.inputs["Roughness"].default_value = 1.0
b.inputs["Alpha"].default_value = ALPHA
m.surface_render_method = 'BLENDED'
m.use_backface_culling = True

bm = bmesh.new()
bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.5, matrix=Matrix.Translation((0, 0, 1.58)) @ Matrix.Diagonal((0.32, 0.32, 0.38, 1)))
# centre, size (across, deep, high), tilt in degrees
for c, (w, d, h), tilt in (((0, 0, 1.1), (0.4, 0.24, 0.58), 0), ((-0.11, 0, 0.4), (0.16, 0.16, 0.8), 0), ((0.11, 0, 0.4), (0.16, 0.16, 0.8), 0),
                           ((-0.27, 0, 1.08), (0.1, 0.1, 0.6), 10), ((0.27, 0, 1.08), (0.1, 0.1, 0.6), -10)):
    mx = Matrix.Translation(c) @ Matrix.Rotation(math.radians(tilt), 4, 'Y') @ Matrix.Diagonal((w, d, h, 1))
    bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=0.5, radius2=0.5, depth=1, matrix=mx)
me = bpy.data.meshes.new("Blink_Figure")
bm.to_mesh(me)
me.materials.append(m)
me.shade_smooth()
bpy.context.scene.collection.objects.link(bpy.data.objects.new("Blink_Figure", me))
bpy.ops.export_scene.gltf(filepath=ROOT + "assets/models/arena/blink_figure.glb", export_format='GLB', export_yup=True,
                          export_texcoords=False, export_animations=False)
print("TRIS", sum(len(p.vertices) - 2 for p in me.polygons))
