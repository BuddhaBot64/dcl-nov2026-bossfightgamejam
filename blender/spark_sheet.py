# Generates assets/images/cable-spark-sheet.png: 4x2 frames of small electric arcs (white on
# transparent) for src/systems/cableSparks.ts. Run with Blender's bundled Python (needs numpy).
import os
import random
import struct
import zlib
import numpy as np

S, NX, NY = 128, 4, 2
random.seed(11)
yy, xx = np.mgrid[0:S, 0:S].astype(float)
yy, xx = yy / S * 2 - 1, xx / S * 2 - 1


def seg(d, a, b):
    ab = np.subtract(b, a)
    t = np.clip(((xx - a[0]) * ab[0] + (yy - a[1]) * ab[1]) / (ab @ ab), 0, 1)
    return np.minimum(d, np.hypot(xx - a[0] - t * ab[0], yy - a[1] - t * ab[1]))


def bolt(d, a, b, n, jag):
    nrm = np.array([a[1] - b[1], b[0] - a[0]])
    pts = [np.add(a, np.subtract(b, a) * k / n) + (nrm * random.uniform(-jag, jag) if 0 < k < n else 0)
           for k in range(n + 1)]
    for p, q in zip(pts, pts[1:]):
        d = seg(d, p, q)
    return pts, d


img = np.zeros((S * NY, S * NX, 4), np.uint8)
img[..., :3] = 255
for f in range(NX * NY):
    ang = f * np.pi / (NX * NY) * 3 + random.uniform(-0.3, 0.3)
    v = np.array([np.cos(ang), np.sin(ang)]) * 0.75
    pts, d = bolt(np.full((S, S), 9.0), -v, v, 6, 0.16)
    for k in (2, 4):      # side branches
        a2 = ang + random.choice((-1, 1)) * random.uniform(0.7, 1.2)
        _, d = bolt(d, pts[k], pts[k] + np.array([np.cos(a2), np.sin(a2)]) * 0.38, 3, 0.18)
    r = np.hypot(xx, yy)
    glow = np.clip(1 - d / 0.045, 0, 1) ** 0.6 + 0.4 * np.exp(-(d / 0.1) ** 2) + 0.5 * np.exp(-(r / 0.16) ** 2)
    a = np.clip(glow, 0, 1) * np.clip((1 - r) / 0.2, 0, 1)
    y, x = f // NX * S, f % NX * S
    img[y:y + S, x:x + S, 3] = (a * 255).astype(np.uint8)


def chunk(t, b):
    return struct.pack(">I", len(b)) + t + b + struct.pack(">I", zlib.crc32(t + b))


h, w = img.shape[:2]
raw = b"".join(b"\0" + img[k].tobytes() for k in range(h))
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../assets/images/cable-spark-sheet.png")
with open(out, "wb") as fh:
    fh.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
             + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))
