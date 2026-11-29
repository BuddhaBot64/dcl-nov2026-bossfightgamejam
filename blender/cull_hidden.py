# Removes triangles no camera can ever see from the static arena GLBs, in place. Run after arena_environment.py:
#   blender --background --factory-startup --python blender/cull_hidden.py
# Every camera is above the arena: the battle camera (y 14.6 or more) and the lounge (y 12 or more) see
# every part of it from at least 15 degrees above the horizontal. A triangle goes when rays from points all
# over it, towards every compass direction at MIN_ELEVATION and up, are all blocked by an opaque face turned
# to the camera, or start under the carpet. Exact duplicates and zero-area triangles go too.
# Only index buffers (and now-unused vertices) change; nodes, materials, textures and collider meshes don't.
# Safe to run twice.
import json
import math
import os
import struct

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))).replace("\\", "/") + "/assets/models/arena/"
MIN_ELEVATION = 10
DIRS = [Vector((math.cos(math.radians(e)) * math.cos(a), math.sin(math.radians(e)), math.cos(math.radians(e)) * math.sin(a)))
        for e in (70, 45, 28, 18, MIN_ELEVATION) for a in (2 * math.pi * (k + 0.37) / 24 for k in range(24))]
DIRS.append(Vector((0, 1, 0)))
FMT = {5121: "u1", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
N = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
# file, height of the carpet's top in the model (None: not standing on the carpet)
FILES = (("arena_maze.glb", 0.188), ("ammo_dump.glb", 0.008), ("activation_panel.glb", 0.008), ("arena_enclosure.glb", None))


def points(a, b, c):
    """Spread over the triangle, close to its corners and edges, about 12 cm apart."""
    n = min(12, max(3, int(max((b - a).length, (c - b).length, (a - c).length) / 0.12)))
    mid = (a + b + c) / 3
    yield mid
    for i in range(n + 1):
        for j in range(n + 1 - i):
            p = a + (b - a) * (i / n) + (c - a) * (j / n)
            yield p + (mid - p) * 0.04


def cull(name, ground):
    raw = open(ROOT + name, "rb").read()
    jl = struct.unpack("<I", raw[12:16])[0]
    g = json.loads(raw[20:20 + jl])
    blob = raw[28 + jl:]
    assert not any(k in n for n in g["nodes"] for k in ("translation", "rotation", "scale", "matrix")), name

    def read(i):
        ac = g["accessors"][i]
        bv = g["bufferViews"][ac["bufferView"]]
        assert "byteStride" not in bv and "sparse" not in ac
        n = N[ac["type"]]
        off = bv.get("byteOffset", 0) + ac.get("byteOffset", 0)
        return np.frombuffer(blob, FMT[ac["componentType"]], ac["count"] * n, off).reshape(-1, n)

    prims, verts, tris, owner = [], [], [], []
    for node in g["nodes"]:
        if "mesh" not in node or "collider" in node["name"]:
            continue
        for pr in g["meshes"][node["mesh"]]["primitives"]:
            m = g["materials"][pr["material"]]
            idx = read(pr["indices"]).reshape(-1, 3).astype(int)
            prims.append((pr, idx, m.get("doubleSided", False), m.get("alphaMode", "OPAQUE") == "OPAQUE"))
            tris += [tuple(int(x) for x in t) for t in idx + len(verts)]
            owner += [len(prims) - 1] * len(idx)
            verts += [Vector([float(x) for x in p]) for p in read(pr["attributes"]["POSITION"])]
    opaque = [i for i, o in enumerate(owner) if prims[o][3]]
    tree = BVHTree.FromPolygons(verts, [tris[i] for i in opaque])

    def blocked(p, d):
        o = p + d * 0.0006
        for _ in range(40):
            hit, _, k, _ = tree.ray_cast(o, d)
            if hit is None:
                return False
            i = opaque[k]
            a, b, c = (verts[v] for v in tris[i])
            if prims[owner[i]][2] or (b - a).cross(c - a).dot(d) > 0:
                return True               # turned to the camera, or drawn from both sides
            o = hit + d * 0.0003          # seen from behind: not drawn, look on
        return False

    def visible(i, a, b, c, nor):
        both = prims[owner[i]][2]
        dirs = [d for d in DIRS if (abs(nor.dot(d)) if both else nor.dot(d)) > 0.01]
        if not dirs:
            return False
        for p in points(a, b, c):
            if ground is not None and p.y < ground:
                continue
            if any(not blocked(p, d) for d in dirs):
                return True
        return False

    keep, seen, why = [], set(), {"flat": 0, "copy": 0, "hidden": 0}
    for i, t in enumerate(tris):
        a, b, c = (verts[v] for v in t)
        nor = (b - a).cross(c - a)
        key = [tuple(round(x, 4) for x in v) for v in (a, b, c)]
        s = key.index(min(key))
        key = (owner[i], *key[s:], *key[:s])
        if nor.length < 1e-9:
            reason = "flat"
        elif key in seen:
            reason = "copy"
        else:
            reason = None if visible(i, a, b, c, nor.normalized()) else "hidden"
        keep.append(reason is None)
        if reason is None:
            seen.add(key)
        else:
            why[reason] += 1

    # Rebuild the buffer: per primitive, only the triangles kept and the vertices they use.
    new = {}
    at = 0
    for pr, idx, *_ in prims:
        k = np.array(keep[at:at + len(idx)], bool)
        at += len(idx)
        used, inv = np.unique(idx[k].reshape(-1), return_inverse=True)
        small = len(used) < 65535
        new[pr["indices"]] = (inv.reshape(-1, 1).astype("<u2" if small else "<u4"), 5123 if small else 5125)
        for acc in pr["attributes"].values():
            assert acc not in new         # accessors aren't shared between primitives
            new[acc] = (read(acc)[used], None)
    for node in g["nodes"]:               # drop primitives left with nothing
        if "mesh" in node and "collider" not in node["name"]:
            me = g["meshes"][node["mesh"]]
            me["primitives"] = [p for p in me["primitives"] if len(new[p["indices"]][0])]
            assert me["primitives"]
    out, views = bytearray(), []

    def add(data, target=None):
        while len(out) % 4:
            out.append(0)
        view = {"buffer": 0, "byteOffset": len(out), "byteLength": len(data)}
        if target:
            view["target"] = target
        views.append(view)
        out.extend(data)
        return len(views) - 1

    live = {x for me in g["meshes"] for p in me["primitives"] for x in [p["indices"], *p["attributes"].values()]}
    remap, accs = {}, []
    for i, ac in enumerate(g["accessors"]):
        if i not in live:
            continue
        arr, ct = new[i] if i in new else (read(i), None)
        target = g["bufferViews"][ac["bufferView"]].get("target")
        ac = dict(ac)
        ac.pop("byteOffset", None)
        ac["bufferView"] = add(arr.tobytes(), target)
        ac["count"] = len(arr) * arr.shape[1] // N[ac["type"]]
        ac["componentType"] = ct or ac["componentType"]
        if "min" in ac:
            ac["min"], ac["max"] = arr.min(0).tolist(), arr.max(0).tolist()
        remap[i] = len(accs)
        accs.append(ac)
    for me in g["meshes"]:
        for p in me["primitives"]:
            p["indices"] = remap[p["indices"]]
            p["attributes"] = {k: remap[v] for k, v in p["attributes"].items()}
    for im in g.get("images", []):
        bv = g["bufferViews"][im["bufferView"]]
        start = bv.get("byteOffset", 0)
        im["bufferView"] = add(blob[start:start + bv["byteLength"]])
    g["accessors"], g["bufferViews"] = accs, views
    while len(out) % 4:
        out.append(0)
    g["buffers"] = [{"byteLength": len(out)}]
    js = json.dumps(g, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    with open(ROOT + name, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(js) + len(out)) + struct.pack("<I4s", len(js), b"JSON") + js)
        f.write(struct.pack("<I4s", len(out), b"BIN\0") + bytes(out))
    print("CULL", name, len(tris), "->", sum(keep), why, "%d -> %d KB" % (len(raw) // 1024, os.path.getsize(ROOT + name) // 1024), flush=True)


for file, carpet in FILES:
    cull(file, carpet)
