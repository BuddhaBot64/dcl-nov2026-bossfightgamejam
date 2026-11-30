# The freestanding sign the safety notices hang on: a black rubber foot, a grey post and a grey-rimmed board.
# Run headless from the project folder:
#   blender --background --factory-startup --python blender/safety_sign.py
# Writes blender/safety_sign.blend and assets/models/lounge/safety_sign.glb. Nine stand in the lounge (at 75%: SIZE there), so keep it light.
# Origin at bottom centre. The picture (1.6 x 2.0 m, centre 2.0 m up) is a plane added by src/systems/loungeSigns.ts.
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))).replace("\\", "/") + "/"
OUT = ROOT + "assets/models/lounge/safety_sign.glb"
scn = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
scn.unit_settings.system = 'METRIC'
MATS = []


def mat(name, rgb, rough, fill=0.06):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Emission Color"].default_value = (*(c * fill for c in rgb), 1)
    b.inputs["Emission Strength"].default_value = 1.0
    m.use_backface_culling = True
    MATS.append(m)
    return len(MATS) - 1


POST = mat("M_Sign_Post", (0.42, 0.44, 0.46), 0.45)
RUBBER = mat("M_Sign_Rubber", (0.035, 0.035, 0.04), 0.5)
bm = bmesh.new()


def face(m, pts):
    f = bm.faces.new([bm.verts.new(p) for p in pts])
    f.material_index = m


def lathe(m, rings, seg):
    """Rings of (radius, height), joined up the sides; the top is closed if its radius is 0."""
    ring = [[Vector((r * math.cos(a), r * math.sin(a), z)) for a in (2 * math.pi * k / seg for k in range(seg))] for r, z in rings]
    for (lo, hi), (r, _) in zip(zip(ring, ring[1:]), rings[1:]):
        for k in range(seg):
            j = (k + 1) % seg
            face(m, (lo[k], lo[j], hi[j], hi[k]) if r else (lo[k], lo[j], hi[0]))


# post: two tubes with a dark joint between them
lathe(POST, [(0.05, 0.2), (0.05, 0.62)], 8)
lathe(RUBBER, [(0.053, 0.6), (0.053, 0.63)], 8)
lathe(POST, [(0.045, 0.62), (0.045, 1.0)], 8)
# foot: a hub sweeping out into four rounded lobes joined by a low ring
lathe(RUBBER, [(0.17, 0.10), (0.085, 0.17), (0.07, 0.27), (0.05, 0.27)], 8)
for k in range(4):
    rot = Matrix.Rotation(math.radians(45 + 90 * k), 4, 'Z')
    prof = [(0.06, 0.10, 0.16), (0.26, 0.11, 0.10), (0.40, 0.13, 0.065), (0.47, 0.08, 0.05)]   # out, half width, height
    top = [(x, w * 0.75, h) for x, w, h in prof]
    for (x, w, h), (x2, w2, h2), t, t2 in zip(prof, prof[1:], top, top[1:]):
        P = lambda *p: rot @ Vector(p)
        face(RUBBER, (P(x, -t[1], h), P(x2, -t2[1], h2), P(x2, t2[1], h2), P(x, t[1], h)))
        for s in (-1, 1):
            q = [P(x, s * w, 0), P(x2, s * w2, 0), P(x2, s * t2[1], h2), P(x, s * t[1], h)]
            face(RUBBER, q if s < 0 else q[::-1])
    x, w, h = prof[-1]
    t = top[-1][1]
    face(RUBBER, (P(x, -w, 0), P(x, w, 0), P(x, t, h), P(x, -t, h)))
# board with rounded corners
HW, HH, R, T, CZ = 0.84, 1.04, 0.13, 0.03, 2.0
edge = []
for cx, cz, a0 in ((HW - R, HH - R, 0), (R - HW, HH - R, 90), (R - HW, R - HH, 180), (HW - R, R - HH, 270)):
    for k in range(4):
        a = math.radians(a0 + 30 * k)
        edge.append((cx + R * math.cos(a), CZ + cz + R * math.sin(a)))
face(POST, [(x, T, z) for x, z in edge[::-1]])
face(POST, [(x, -T, z) for x, z in edge])
for k in range(len(edge)):
    (x, z), (x2, z2) = edge[k], edge[(k + 1) % len(edge)]
    face(POST, ((x, -T, z), (x, T, z), (x2, T, z2), (x2, -T, z2)))
# Each separate shell is closed enough to trust its outward side only where it was built; check the board.
bm.normal_update()
for f in bm.faces:
    c = f.calc_center_median()
    if c.z > 0.97:
        d = Vector((c.x, 0, c.z - CZ)) if abs(f.normal.y) < 0.5 else Vector((0, c.y, 0))
        if f.normal.dot(d) < 0:
            f.normal_flip()
    elif c.z > 0.12 and f.material_index == POST and f.normal.dot(Vector((c.x, c.y, 0))) < 0:
        f.normal_flip()
    elif c.z <= 0.12 and f.normal.z < -0.01:
        f.normal_flip()
me = bpy.data.meshes.new("Safety_Sign")
bm.to_mesh(me)
ob = bpy.data.objects.new("Safety_Sign", me)
for m in MATS:
    me.materials.append(m)
scn.collection.objects.link(ob)
print("TRIS", sum(len(p.vertices) - 2 for p in me.polygons))
bpy.ops.wm.save_as_mainfile(filepath=ROOT + "blender/safety_sign.blend")
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_animations=False, export_lights=False, export_cameras=False, export_texcoords=False)
