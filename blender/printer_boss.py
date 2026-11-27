# Builds the Printer boss (first pass) in a new "Printer_Boss" scene.
# Run inside Blender (Text Editor > Run Script, or through the Blender MCP bridge).
# Blender is Z-up with the printer's face toward -Y; the glTF export turns that into
# Y-up with the face toward +Z, which is "forward" in Decentraland.
#
# Animatable parts are separate objects with their origin on the hinge or slide point:
#   Printer_Tray_01..03      slide out along local -Y (DCL +Z)
#   Printer_Scanner_Lid      hinge at its back edge, rotate about X
#   Printer_Output_Tray      hinge at the finisher, rotate about Y (carries Printer_Output_Paper)
#   Printer_Roller_01/02     spin about Y
#   Printer_Stapler_Arm      hinge at its inner end, rotate about Y
#   Printer_Toner_Door       hinge at its front edge, rotate about Z
#   Printer_Bypass_Tray      hinge at its bottom edge, rotate about Y
#   Printer_Head             SEPARATE ROOT / own GLB: neck, bezel, screen, lights. Origin = swivel point,
#                            HEAD_HEIGHT above the printer origin. Code yaws it to face the camera.
#   Printer_Screen           (in the head) single quad with 0..1 UVs, material M_Printer_Screen (swap for expressions)
#   Printer_Light_Status / Printer_Light_Error   (in the head) emissive indicator lights
import bpy, bmesh, math
from mathutils import Vector, Matrix

SCENE_NAME = "Printer_Boss"
if SCENE_NAME in bpy.data.scenes:
    raise Exception("Scene %r already exists; delete it first" % SCENE_NAME)
scn = bpy.data.scenes.new(SCENE_NAME)
scn.unit_settings.system = 'METRIC'
col = scn.collection


def mat(name, rgb, rough=0.65, emit=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = 0.0
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = strength
    m.diffuse_color = (*rgb, 1)
    return m


M = {
    "body":   mat("M_Printer_Body",   (0.93, 0.90, 0.82)),
    "base":   mat("M_Printer_Base",   (0.28, 0.30, 0.35)),
    "dark":   mat("M_Printer_Dark",   (0.16, 0.17, 0.20)),
    "black":  mat("M_Printer_Black",  (0.04, 0.04, 0.05), 0.8),
    "blue":   mat("M_Printer_Blue",   (0.18, 0.48, 0.95)),
    "orange": mat("M_Printer_Orange", (1.00, 0.55, 0.12)),
    "red":    mat("M_Printer_Red",    (0.90, 0.18, 0.16)),
    "paper":  mat("M_Printer_Paper",  (1.00, 1.00, 1.00), 0.9),
    "green_light": mat("M_Printer_Light_Green", (0.2, 1.0, 0.35), 0.4, (0.2, 1.0, 0.35), 2.0),
    "red_light":   mat("M_Printer_Light_Red",   (1.0, 0.15, 0.1), 0.4, (1.0, 0.15, 0.1), 0.6),
}

# Placeholder neutral face, 256x128, drawn as pixels (packed into the .blend and the .glb).
W, H = 256, 128
img = bpy.data.images.new("T_Printer_Screen_Neutral", W, H, alpha=False)
px = [0.0] * (W * H * 4)


def rect(x0, y0, x1, y1, c):
    for y in range(max(0, y0), min(H, y1)):
        for x in range(max(0, x0), min(W, x1)):
            i = (y * W + x) * 4
            px[i:i + 4] = c


bg, fg, line = (0.03, 0.14, 0.18, 1.0), (0.35, 0.95, 1.0, 1.0), (0.1, 0.35, 0.42, 1)
rect(0, 0, W, H, bg)
rect(4, 4, W - 4, 6, line); rect(4, H - 6, W - 4, H - 4, line)
rect(62, 62, 92, 100, fg); rect(164, 62, 194, 100, fg)        # eyes
rect(52, 104, 100, 112, fg); rect(156, 104, 204, 112, fg)     # brows
rect(96, 30, 160, 38, fg)                                       # mouth
img.pixels[:] = px
img.pack()

sm = bpy.data.materials.new("M_Printer_Screen")
sm.use_nodes = True
nt = sm.node_tree
b = nt.nodes.get("Principled BSDF")
tex = nt.nodes.new("ShaderNodeTexImage"); tex.image = img; tex.interpolation = 'Closest'
nt.links.new(tex.outputs["Color"], b.inputs["Base Color"])
nt.links.new(tex.outputs["Color"], b.inputs["Emission Color"])
b.inputs["Emission Strength"].default_value = 1.0
b.inputs["Roughness"].default_value = 0.3
M["screen"] = sm


def link(ob, parent):
    col.objects.link(ob)
    if parent is not None:
        ob.parent = parent
    return ob


def empty(name, loc, parent=None, rot=(0, 0, 0)):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = 'PLAIN_AXES'; e.empty_display_size = 0.3
    e.location = loc; e.rotation_euler = rot
    return link(e, parent)


def obj_from_bm(name, bm, m, pivot, parent):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    ob.location = pivot
    return link(ob, parent)


def box(name, size, center, m, parent=None, pivot=None, bevel=0.025):
    """center/pivot are in parent-local coords; the object origin sits on pivot."""
    pivot = Vector(pivot if pivot is not None else center)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    off = Vector(center) - pivot
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2])) + off
    if bevel > 0:
        w = min(bevel, min(size) * 0.3)
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=w, segments=1, affect='EDGES', profile=0.5)
    return obj_from_bm(name, bm, m, pivot, parent)


def cyl(name, r, length, center, axis, m, parent=None, pivot=None, seg=10):
    pivot = Vector(pivot if pivot is not None else center)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r, radius2=r, depth=length)
    rot = {'X': Matrix.Rotation(math.radians(90), 3, 'Y'),
           'Y': Matrix.Rotation(math.radians(90), 3, 'X'),
           'Z': Matrix.Identity(3)}[axis]
    off = Vector(center) - pivot
    for v in bm.verts:
        v.co = rot @ v.co + off
    return obj_from_bm(name, bm, m, pivot, parent)


root = empty("Printer", (0, 0, 0))

box("Printer_Base", (2.5, 2.25, 0.22), (0, 0, 0.21), M["base"], root)
for i, (x, y) in enumerate([(-1.05, -0.9), (1.05, -0.9), (-1.05, 0.9), (1.05, 0.9)]):
    cyl("Printer_Caster_%02d" % (i + 1), 0.09, 0.12, (x, y, 0.09), 'X', M["black"], root, seg=8)

box("Printer_Body", (2.4, 2.1, 2.28), (0, 0, 1.46), M["body"], root, bevel=0.04)
box("Printer_Trim", (2.46, 2.16, 0.06), (0, 0, 1.62), M["blue"], root, bevel=0.01)

for i, zc in enumerate([0.56, 0.95, 1.34]):
    t = box("Printer_Tray_%02d" % (i + 1), (2.1, 0.12, 0.34), (0, -1.1, zc), M["body"], root,
            pivot=(0, -1.05, zc), bevel=0.02)
    box("Printer_Tray_%02d_Handle" % (i + 1), (0.7, 0.07, 0.08), (0, -0.12, 0.07), M["blue"], t, bevel=0.015)
    box("Printer_Tray_%02d_Label" % (i + 1), (0.22, 0.02, 0.12), (0.75, -0.065, 0.0), M["paper"], t, bevel=0)

# Front control panel (static) where the old front screen used to be.
box("Printer_Control_Panel", (1.7, 0.16, 0.5), (0, -1.1, 2.2), M["dark"], root, bevel=0.03)
for i, mk in enumerate(["blue", "orange", "paper", "blue"]):
    box("Printer_Button_%02d" % (i + 1), (0.16, 0.06, 0.1), (-0.45 + i * 0.3, -1.2, 2.2), M[mk], root, bevel=0.015)
box("Printer_Swivel_Base", (0.8, 0.8, 0.08), (0, 0, 2.64), M["base"], root, bevel=0.02)

# Scanner lid on the back half of the top, hinged at its back edge (rotate about X).
lid = box("Printer_Scanner_Lid", (2.3, 0.6, 0.08), (0, 0.7, 2.64), M["dark"], root, pivot=(0, 1.0, 2.6), bevel=0.02)
box("Printer_Scanner_Lid_Handle", (0.5, 0.05, 0.05), (0, -0.6, 0.05), M["blue"], lid, bevel=0.01)

# ---- Head: the screen/face. A separate root so it exports as its own GLB. ----
# Origin is the swivel point (top centre of the body, HEAD_HEIGHT above the printer origin).
# Code rotates it about the vertical axis so the screen always faces the camera.
HEAD_HEIGHT = 2.68
head = empty("Printer_Head", (0, 0, HEAD_HEIGHT))
cyl("Printer_Head_Neck", 0.16, 0.4, (0, 0, 0.2), 'Z', M["base"], head, seg=10)
tilt = empty("Printer_Head_Tilt", (0, 0, 0.38), head, rot=(math.radians(-8), 0, 0))
box("Printer_Screen_Bezel", (1.9, 0.3, 1.05), (0, 0, 0.5), M["dark"], tilt, bevel=0.05)
for i in range(4):
    box("Printer_Head_Vent_%02d" % (i + 1), (1.1, 0.03, 0.06), (0, 0.16, 0.25 + i * 0.13), M["base"], tilt, bevel=0.01)
bm = bmesh.new()
uv = bm.loops.layers.uv.new("UVMap")
sw, sh, sy, sz = 0.82, 0.41, -0.155, 0.5
vs = [bm.verts.new((x, sy, sz + z)) for x, z in [(-sw, -sh), (sw, -sh), (sw, sh), (-sw, sh)]]
f = bm.faces.new(vs)
for loop, (u, v) in zip(f.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
    loop[uv].uv = (u, v)
obj_from_bm("Printer_Screen", bm, M["screen"], (0, 0, 0), tilt)
box("Printer_Light_Status", (0.16, 0.12, 0.08), (0.7, 0, 1.06), M["green_light"], tilt, bevel=0.015)
box("Printer_Light_Error", (0.16, 0.12, 0.08), (-0.7, 0, 1.06), M["red_light"], tilt, bevel=0.015)

box("Printer_Finisher", (0.7, 1.8, 1.6), (-1.55, 0, 1.12), M["body"], root, bevel=0.04)
box("Printer_Output_Slot", (0.04, 1.3, 0.16), (-1.905, 0, 1.56), M["black"], root, bevel=0)
cyl("Printer_Roller_01", 0.055, 1.2, (-1.9, 0, 1.61), 'Y', M["dark"], root, seg=8)
cyl("Printer_Roller_02", 0.055, 1.2, (-1.9, 0, 1.51), 'Y', M["dark"], root, seg=8)
otray = box("Printer_Output_Tray", (0.75, 1.15, 0.05), (-2.27, 0, 1.42), M["base"], root,
            pivot=(-1.9, 0, 1.42), bevel=0.015)
otray.rotation_euler = (0, math.radians(14), 0)
box("Printer_Output_Paper", (0.55, 0.9, 0.04), (-0.4, 0, 0.045), M["paper"], otray, bevel=0)
box("Printer_Stapler_Base", (0.45, 0.32, 0.12), (-1.55, 0, 1.98), M["base"], root, bevel=0.02)
box("Printer_Stapler_Arm", (0.5, 0.24, 0.1), (-1.55, 0, 2.1), M["red"], root, pivot=(-1.32, 0, 2.08), bevel=0.02)

door = box("Printer_Toner_Door", (0.05, 1.4, 1.0), (1.225, 0, 1.0), M["orange"], root,
           pivot=(1.225, -0.7, 1.0), bevel=0.015)
box("Printer_Toner_Door_Handle", (0.05, 0.08, 0.35), (0.04, 0.2, 0), M["dark"], door, bevel=0.01)
box("Printer_Bypass_Tray", (0.05, 1.2, 0.32), (1.235, 0, 1.88), M["base"], root, pivot=(1.235, 0, 1.72), bevel=0.01)

for i in range(5):
    box("Printer_Rear_Vent_%02d" % (i + 1), (1.3, 0.04, 0.07), (0, 1.06, 0.75 + i * 0.16), M["dark"], root, bevel=0.01)
box("Printer_Rear_Sticker", (0.5, 0.03, 0.35), (0, 1.06, 1.95), M["orange"], root, bevel=0)
box("Printer_Rear_Plug", (0.18, 0.08, 0.14), (0.85, 1.08, 0.55), M["black"], root, bevel=0.01)

scn.view_settings.view_transform = 'Standard'
bpy.context.window.scene = scn

objs = list(col.all_objects)
tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs if o.type == "MESH")
result = {"objects": len(objs), "tris": tris, "head_height": HEAD_HEIGHT}
