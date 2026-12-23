# The hoodie's hood, up over the head (the one lying on the back is in build_store.py).
# One grid: S rows from the face opening to the back seam, T points from the left of the neckline over the head to the right.
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

S, T, LIP = 30, 49, 4 # LIP: extra rows that turn the edge of the opening inwards, so it reads as a sewn hem
smooth01 = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
tree = lambda p, f: BVHTree.FromPolygons([Vector(v) for v in p], f)

def grid_faces(rows): return [[i * T + j, (i + 1) * T + j, (i + 1) * T + j + 1, i * T + j + 1] for i in range(rows - 1) for j in range(T - 1)]

def ring(p, neck, ang, turn):
    """The point of the neckline `turn` radians from the front (+ = the wearer's left)."""
    hi = np.searchsorted(ang, turn) % len(ang); lo = hi - 1; gap = (ang[hi] - ang[lo]) % (2 * np.pi)
    k = ((turn - ang[lo]) % (2 * np.pi)) / max(gap, 1e-6); return p[neck[lo]] * (1 - k) + p[neck[hi]] * k

def relaxed(g, rows, times, fixed):
    for _ in range(times):
        q = g.reshape(rows, T, 3); r = q.copy()
        r[1:-1, 1:-1] = q[1:-1, 1:-1] * 0.4 + 0.15 * (q[:-2, 1:-1] + q[2:, 1:-1] + q[1:-1, :-2] + q[1:-1, 2:])
        r[0, 1:-1] = q[0, 1:-1] * 0.5 + 0.25 * (q[0, :-2] + q[0, 2:])
        r = r.reshape(-1, 3); r[fixed] = g[fixed]; g = r
    return g

def off(g, bvh, least):
    out = g.copy()
    for i, v in enumerate(g):
        l, n, _, d = bvh.find_nearest(Vector(v)); side = (Vector(v) - l).dot(n); d = d if side > 0 else -d
        if d < least[i]: out[i] = np.array(l) + np.array(n) * least[i]
    return out

def up(p, neck, ang, head, head_faces, room=0.024):
    """`head`: skin and hair, the hood keeps off it."""
    top, z0 = head[:, 2].max(), p[neck][:, 2].mean(); skull = head[head[:, 2] > top - 0.17]
    front, back, half = skull[:, 1].min(), skull[:, 1].max(), np.abs(skull[:, 0]).max()
    cy, cz = (front + back) / 2, top - 0.105; ry, rz = (back - front) / 2 + room, top - cz + room + 0.012; wide = half + room + 0.012
    g = np.empty((S, T, 3)); base = np.zeros((S, T), bool); base[:, [0, -1]] = True
    for i in range(S):
        s = i / (S - 1); turn = 0.16 + (np.pi - 0.16) * s ** 0.85
        L, R = ring(p, neck, ang, turn), ring(p, neck, ang, -turn); M = (L + R) / 2; b = abs(L[0] - R[0]) / 2
        a = np.radians(52 + 160 * s) # along the middle of the head: from over the forehead to the nape
        crown = np.array([0, cy - ry * np.cos(a) * (1.08 if a < np.pi / 2 else 1.0), cz + rz * np.sin(a)])
        W = wide * np.sqrt(max(0, 1 - max(0, (s - 0.45) / 0.55) ** 2.2))
        for j in range(T):
            f = np.pi * j / (T - 1); h = np.sin(f) ** 0.9; side = np.cos(f); w = (b + (max(W, b * 0.4) - b) * smooth01(h, 0.05, 0.5)) * abs(side) ** 0.62 * np.sign(side)
            g[i, j] = [w, M[1] + (crown[1] - M[1]) * h, M[2] + (crown[2] - M[2]) * h]
        # the front edge falls in a soft curve beside the cheeks, not in a straight line to the chin
        g[i, :, 1] += (1 - smooth01(s, 0, 0.35)) * 0.016 * np.sin(np.linspace(0, 2 * np.pi, T) - np.pi / 2).clip(0) 
    fixed = base.ravel(); g = g.reshape(-1, 3); bvh = tree(head, head_faces); least = np.where(fixed, -1, room * 0.55)
    for _ in range(4): g = relaxed(off(g, bvh, least), S, 6, fixed)
    return relaxed(off(g, bvh, least), S, 5, fixed), fixed

def lip(g, rows=S, depth=0.017, fat=0.0045):
    """Turn the opening's edge in: a small round fold and a band of lining behind it."""
    q = g.reshape(rows, T, 3); e, d = q[0], q[1] - q[0]; d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6)
    along = np.gradient(e, axis=0); n = np.cross(along, d); n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
    c = q[: rows // 2].reshape(-1, 3).mean(0); n *= np.where(((e - c) * n).sum(1) > 0, 1, -1)[:, None] # outwards
    extra = [e - n * fat * 2 + d * depth, e - n * fat * 2 + d * 0.004, e - n * fat * 1.6 - d * 0.003, e - n * fat * 0.5 - d * 0.004]
    return np.concatenate([np.stack(extra).reshape(-1, 3), q.reshape(-1, 3)])
