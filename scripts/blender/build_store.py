# Step 2 of the models: dresses every body from dump_bodies.py, lowers the arms and writes raw meshes for scripts/build-models.mjs.
#   blender.exe -b --python scripts/blender/build_store.py [-- male-normal ...]
import os, sys, json, base64, numpy as np
from mathutils.bvhtree import BVHTree
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import importlib, mh, hood; importlib.reload(mh)

V3 = os.path.join(os.path.expanduser("~"), "Downloads", "glb-models", "v3")
BODIES = [a for a in sys.argv[sys.argv.index("--") + 1:]] if "--" in sys.argv else [f"{s}-{k}" for s in ("male", "female") for k in ("normal", "slim", "muscle")]
SHAPES = ("base", "heavy", "thin")
# how far the upper arm hangs off the body, in degrees: a wider body needs more
ARM = {"male-normal": (13, 21, 12), "male-slim": (12, 20, 11), "male-muscle": (16, 23, 14), "female-normal": (13, 21, 12), "female-slim": (12, 20, 11), "female-muscle": (14, 22, 12)}

# file name -> where it comes from. `keep` picks the loose pieces (or, for casualsuit01, the UV islands) that belong to it.
high = lambda z, uv: z[1] > 1.0
jeans = lambda z, uv: z[1] < 1.03 and z[0] < 0.75
suit = lambda s, layer, keep, **k: dict(kind="clothes", asset=s, layer=layer, keep=keep, **k)
COMMON = {"pants": suit("male_casualsuit04", "bottom", "low"), "hoodie": suit("male_casualsuit02", "top", "high", hoodie=True), **{s: suit(s, "shoes", "all") for s in ("shoes01", "shoes03", "shoes05")}}
GARMENTS = {
    "male": {**COMMON, "tee": suit("male_casualsuit04", "top", "high"), "longsleeve": suit("male_casualsuit02", "top", "high"), "striped-shirt": suit("male_casualsuit03", "top", "high"),
             "jacket": suit("male_casualsuit05", "top", "high"), "shirt": suit("male_casualsuit01", "top", "shirt-uv"), "blazer": suit("male_elegantsuit01", "top", "high")},
    "female": {**COMMON, "tee": suit("female_casualsuit01", "top", "high"), "shorts": suit("female_casualsuit02", "bottom", "low"), "leggings": suit("female_sportsuit01", "bottom", "low"),
               "jeans": suit("female_casualsuit01", "bottom", "low"), "striped-shirt": suit("female_elegantsuit01", "top", "high"), "skirt": suit("female_elegantsuit01", "bottom", "low")},
}
HEAD = {"male": {"hair": [f"short0{i}" for i in range(1, 5)]}, "female": {"hair": ["ponytail01", "long01", "bob01", "braid01", "bob02"]}}

smooth01 = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
tree = lambda p, faces: BVHTree.FromPolygons([Vector(v) for v in p], faces)

def nearest(bvh, p):
    """Nearest surface point, its outward normal, and how far outside it each point is."""
    loc, nor = np.empty_like(p), np.empty_like(p)
    for i, v in enumerate(p):
        l, n, _, _ = bvh.find_nearest(Vector(v)); loc[i], nor[i] = l, n
    d = p - loc; dist = np.linalg.norm(d, axis=1); side = np.where((d * nor).sum(1) < 0, -1, 1)
    return loc, nor, dist * side

def clearance(p, bvh, least, most=None):
    """Push points out (or pull them in) until they stand between `least` and `most` metres off the skin."""
    loc, nor, d = nearest(bvh, p)
    want = np.maximum(d, least)
    if most is not None: want = np.minimum(want, most)
    away = np.where((d > 1e-4)[:, None], (p - loc) / np.maximum(np.abs(d), 1e-4)[:, None], nor)
    moved = np.abs(want - d) > 1e-6
    q = p.copy(); q[moved] = (loc + away * want[:, None])[moved]
    return q

def choose(a, p, keep):
    if keep == "all": return list(range(len(a["faces"])))
    if keep == "shirt-uv": # one welded mesh: the jeans are the two islands in the middle of the picture, the shoes are top left
        out = []
        for i, uv in enumerate(a["uv"]):
            u, v = np.mean(uv, 0)
            if not (0.36 < u < 0.715) and not (u < 0.36 and v > 0.7) and not (u > 0.7 and v > 0.79): out.append(i)
        return out
    out = []
    for c in mh.pieces(a["faces"], len(p)):
        z = p[np.unique(np.concatenate([a["faces"][i] for i in c]))][:, 2]
        if (z.max() > 1.05) == (keep == "high"): out += c
    return sorted(out)

def cut(a, use):
    """Only those faces, with the vertices renumbered."""
    ids = np.unique(np.concatenate([a["faces"][i] for i in use])); back = {v: i for i, v in enumerate(ids)}
    return ids, [[back[v] for v in a["faces"][i]] for i in use], [a["uv"][i] for i in use]

def along(p, line):
    """Distance along a line of joints (shoulder, elbow, wrist), measured at the nearest point of it."""
    best, t, start = np.full(len(p), np.inf), np.zeros(len(p)), 0.0
    for k, (a, b) in enumerate(zip(line, line[1:])):
        L = np.linalg.norm(b - a); u = (p - a) @ (b - a) / L; c = u if k == len(line) - 2 else np.minimum(u, L)
        c = np.maximum(c, 0) if k else c
        d = np.linalg.norm(p - (a + np.outer(c / L, b - a)), axis=1); hit = d < best
        best[hit], t[hit] = d[hit], start + c[hit]; start += L
    return t

class Body:
    def __init__(self, name):
        self.name, self.sex = name, name.split("-")[0]
        b = self.b = dict(np.load(os.path.join(V3, "bodies", name + ".npz")))
        for s in SHAPES: b[s] = b[s].astype(float)
        on = b["skin"]; self.faces = [f.tolist() for f, k in zip(b["faces"], on[b["faces"]].all(1)) if k]
        self.uv = [u.tolist() for u, k in zip(b["uv"], on[b["faces"]].all(1)) if k]
        self.tree = {s: tree(b[s], self.faces) for s in SHAPES}
        self.pose = {s: mh.pose_of(b, s, deg) for s, deg in zip(SHAPES, ARM[name])}
        self.joint = lambda n, s="base": b[s][b["joint_verts"][list(b["joint_names"]).index(n)]].mean(0)
        self.floor = {s: b[s][on][:, 2].min() for s in SHAPES}
        self.waist = self.joint("joint-pelvis")[2] + 0.075 # where trousers start
        self.crotch = self.waist - 0.21
    def posed(self, p, weights, s): return mh.bend(p, weights, self.b["bones"], self.pose[s])

def marks(body, p, arm):
    """What the fabric's patterns are drawn from: across the armhole, height, along the sleeve, off the side seam, and the way round."""
    S, E, W = (body.joint(f"joint-l-{n}") for n in ("shoulder", "elbow", "hand"))
    m = p.copy(); m[:, 0] = np.abs(m[:, 0])
    # the armhole: straight down from the shoulder to the armpit, then away from the body
    pit = np.array([S[0] - 0.004, S[2] - 0.105]); d = m[:, 0] - pit[0]
    low = m[:, 2] < pit[1]; n = np.array([0.8, 0.6]); d[low] = np.minimum(d[low], ((m[low][:, [0, 2]] - pit) @ n))
    t = along(m, [S, E, W])
    on_arm = arm > 0.5
    # off the side seam, for a stripe down a leg: only the outside half of the leg counts
    hip, ankle = body.joint("joint-l-upper-leg"), body.joint("joint-l-ankle")
    k = np.clip((m[:, 2] - ankle[2]) / (hip[2] - ankle[2]), 0, 1.2); cx, cy = ankle[0] + (hip[0] - ankle[0]) * k, ankle[1] + (hip[1] - ankle[1]) * k
    off = np.where(m[:, 0] > cx, m[:, 1] - cy, np.where(m[:, 1] > cy, 1.0, -1.0))
    # round the body, or round the arm: cos and sin, so ribs have no seam
    ax = (W - E) / np.linalg.norm(W - E); u = np.cross(ax, [0, 1, 0]); u /= np.linalg.norm(u); v = np.cross(ax, u)
    torso = np.stack([p[:, 0] / 0.17, p[:, 1] / 0.12], 1); sleeve = np.stack([(m - E) @ u, (m - E) @ v], 1)
    r = np.where(on_arm[:, None], sleeve, torso); r /= np.maximum(np.linalg.norm(r, axis=1, keepdims=True), 1e-6)
    return np.column_stack([d, p[:, 2], t, off, r])

def write(folder, name, meshes):
    """One vertex per (vertex, uv) pair. Everything float32, little endian; y up and front to +z, as glTF wants."""
    os.makedirs(folder, exist_ok=True); head, blob = [], b""
    turn = lambda p: np.stack([p[:, 0], p[:, 2], -p[:, 1]], 1)
    for m in meshes:
        tri_v, tri_u = [], []
        for f, t in zip(m["faces"], m["uv"]):
            for k in range(1, len(f) - 1): tri_v += [f[0], f[k], f[k + 1]]; tri_u += [t[0], t[k], t[k + 1]]
        key = np.column_stack([np.array(tri_v, float), np.round(np.array(tri_u), 5)])
        one, index = np.unique(key, axis=0, return_inverse=True); v = one[:, 0].astype(int)
        arrays = {"POSITION": turn(m["base"])[v], "heavy": turn(m["heavy"] - m["base"])[v], "thin": turn(m["thin"] - m["base"])[v], "TEXCOORD_0": np.column_stack([one[:, 1], 1 - one[:, 2]])}
        for k, a in m.get("extra", {}).items(): arrays[k] = (a if a.ndim > 1 else a[:, None])[v]
        h = {"name": m["name"], "extras": m.get("extras", {}), "arrays": {}, "indices": [len(blob), len(index)]}; blob += index.astype("<u4").tobytes()
        for k, a in arrays.items(): h["arrays"][k] = [len(blob), len(a), a.shape[1]]; blob += a.astype("<f4").tobytes()
        head.append(h)
    open(os.path.join(folder, name + ".bin"), "wb").write(blob); json.dump(head, open(os.path.join(folder, name + ".json"), "w"))

def covered(body, shapes, faces):
    """Body vertices that never show under this garment, whatever the weight: cloth in front of them, and well away from its edges."""
    seen = {}
    for f in faces:
        for a, b in zip(f, f[1:] + f[:1]): e = (min(a, b), max(a, b)); seen[e] = seen.get(e, 0) + 1
    rim = np.array([e for e, n in seen.items() if n == 1])
    ids = np.unique(np.concatenate(body.faces)); hidden = np.zeros(len(body.b["base"]), bool); hidden[ids] = True
    for s in SHAPES:
        p = shapes[s]; bvh = tree(p, faces); skin = body.b[s]; nor = mh.normals(skin, body.faces)
        lo, hi = p.min(0) - 0.1, p.max(0) + 0.1
        edge = np.concatenate([p[rim[:, 0]] * (1 - k) + p[rim[:, 1]] * k for k in (0, 0.33, 0.67)])
        for i in ids[hidden[ids]]:
            v = skin[i]; ok = False
            if (v > lo).all() and (v < hi).all():
                hit, _, _, _ = bvh.ray_cast(Vector(v - nor[i] * 0.004), Vector(nor[i]), 0.09)
                if hit is None:
                    hit, _, _, d = bvh.find_nearest(Vector(v))
                    if d is None or d > 0.02: hit = None
                ok = hit is not None and np.min(np.linalg.norm(edge - np.array(hit), axis=1)) > 0.022
            hidden[i] = ok
    return hidden

# ----- the hoodie: the long-sleeve shell made fuller, with ribbed cuffs and hem, a pocket and a hood that grows out of the neckline -----
RIB = {"cuff": 0.06, "hem": 0.06}
def shape_hoodie(body, p, faces, arm, base):
    m = marks(body, base, arm); n = mh.normals(p, faces); t, z = m[:, 2], m[:, 1]; on = arm > 0.5
    end, hem = np.percentile(t[on], 99.5), np.percentile(z[~on], 0.5)
    torso = 0.014 + 0.010 * (1 - smooth01(z, hem + RIB["hem"] + 0.02, hem + 0.24)); torso = np.where(z < hem + RIB["hem"] + 0.006, 0.004, torso)
    up = smooth01(z, base[:, 2].max() - 0.05, base[:, 2].max() - 0.01); torso = torso * (1 - up) + 0.006 * up
    c = end - RIB["cuff"]; sleeve = (0.012 + 0.005 * smooth01(t, c - 0.16, c - 0.05)) * (1 - smooth01(t, c - 0.035, c + 0.004))
    k = smooth01(arm, 0.3, 0.7)
    q = p + n * (torso * (1 - k) + sleeve * k)[:, None]
    # a cuff holds the wrist: pull its rings in to a tight tube round the arm
    for side in (1, -1):
        s = "l" if side > 0 else "r"; E, W = body.joint(f"joint-{s}-elbow"), body.joint(f"joint-{s}-hand"); ax = (W - E) / np.linalg.norm(W - E)
        ring = on & (t > c - 0.035) & (base[:, 0] * side > 0)
        mid = E + np.outer((q[ring] - E) @ ax, ax); r = q[ring] - mid; q[ring] = mid + r * (1 - 0.14 * smooth01(t[ring], c - 0.035, c + 0.004))[:, None]
    return q, end, hem

def hood_and_pocket(body, shapes, faces, arm, heads):
    """Extra meshes, worked out on each finished shape (arms already down) the same way, so that they follow the weight."""
    base = shapes["base"]
    rings = mh.loops(faces); neck = max(rings, key=lambda r: base[r][:, 2].mean())
    out = []
    # --- hood, lying open on the back ---
    c0 = base[neck].mean(0); ang = np.arctan2(base[neck][:, 0] - c0[0], -(base[neck][:, 1] - c0[1])) # 0 = front, +-pi = back
    order = np.argsort(ang); neck = np.array(neck)[order]; ang = ang[order]; N, M = 96, 40
    want = np.linspace(-np.pi, np.pi, N, endpoint=False)
    hi = np.searchsorted(ang, want) % len(ang); lo = hi - 1; gap = (ang[hi] - ang[lo]) % (2 * np.pi); mix = ((want - ang[lo]) % (2 * np.pi)) / np.maximum(gap, 1e-6)
    turn = np.abs(want); back = smooth01(turn, 1.2, 2.7); beside = np.sin(np.clip(turn, 0, np.pi)) ** 2; v = np.linspace(0, 1, M)
    grid = {}
    for s in SHAPES:
        # each strip of the hood is one smooth curve from the neckline (N) up, over and down to where it is sewn on (E), so nothing hangs loose
        p = shapes[s]; bvh = tree(p, faces); N0 = p[neck[lo]] * (1 - mix)[:, None] + p[neck[hi]] * mix[:, None]
        for _ in range(3): N0 = (np.roll(N0, 1, 0) + 2 * N0 + np.roll(N0, -1, 0)) / 4
        c = N0.mean(0) - [0, 0, 0.09]; E, nE = np.empty_like(N0), np.empty_like(N0)
        flat = np.linalg.norm((N0 - c)[:, :2], axis=1); lean = np.arctan2(N0[:, 2] - c[2], flat) - (0.20 + 0.16 * beside + 0.92 * back + 0.42 * smooth01(turn, 2.2, 3.14))
        for k in range(N):
            d = np.array([(N0[k] - c)[0] / flat[k] * np.cos(lean[k]), (N0[k] - c)[1] / flat[k] * np.cos(lean[k]), np.sin(lean[k])])
            hit, nor, _, _ = bvh.ray_cast(Vector(c), Vector(d)); E[k] = np.array(hit); nE[k] = np.array(nor) * (1 if np.array(nor) @ d > 0 else -1)
        for _ in range(4): E = (np.roll(E, 1, 0) + 2 * E + np.roll(E, -1, 0)) / 4; nE = (np.roll(nE, 1, 0) + 2 * nE + np.roll(nE, -1, 0)) / 4
        E = clearance(E, bvh, -0.003, -0.003); up = np.array([0, 0, 1.0])
        B1 = N0 + np.outer(0.030 + 0.040 * back, up) + (N0 - c) * [1, 1, 0] * (0.08 + 0.22 * back)[:, None]; B2 = E + nE * (0.018 + 0.016 * back)[:, None] + np.outer(0.006 + 0.052 * back, up)
        w = v[None, :, None]; g = N0[:, None] * (1 - w) ** 3 + B1[:, None] * 3 * w * (1 - w) ** 2 + B2[:, None] * 3 * w ** 2 * (1 - w) + E[:, None] * w ** 3
        # it is cloth, not a cushion: a stitched band along the opening, and the sag of its own weight in curved folds
        flow = np.gradient(g, axis=1); out_n = np.cross(np.roll(g, -1, 0) - np.roll(g, 1, 0), flow); out_n /= np.maximum(np.linalg.norm(out_n, axis=2, keepdims=True), 1e-9); out_n *= np.sign((out_n * (g - c)).sum(2).mean()) 
        seam = -0.0032 * np.exp(-((v - 0.30) / 0.022) ** 2); swing = np.sin((v[None, :] * 3.1 - 0.55 * np.cos(want)[:, None]) * 2 * np.pi) * smooth01(v, 0.38, 0.6)[None] * smooth01(1 - v, 0, 0.12)[None]
        pull = np.cos(want * 7)[:, None] * np.exp(-((v - 0.62) / 0.2) ** 2)[None]
        g = g + out_n * (seam[None] + back[:, None] * (0.0042 * swing + 0.0022 * pull))[..., None]
        inner = np.tile(np.minimum(1, np.sin(np.pi * v) * 2.2), N); keep = np.tile((np.arange(M) < 2) | (np.arange(M) == M - 1), N); g = g.reshape(-1, 3)
        pushed = clearance(g, bvh, 0.011 * inner - 0.003); pushed[keep] = g[keep]; grid[s] = pushed
    hood_f = [[i * M + j, i * M + j + 1, ((i + 1) % N) * M + j + 1, ((i + 1) % N) * M + j] for i in range(N) for j in range(M - 1)]
    out.append(("hood", grid, hood_f, [[[f[k] // M / N, (f[k] % M) / M] for k in range(4)] for f in hood_f]))
    # --- the same hood, up over the head; the site shows one or the other ---
    grid = {}
    for s in SHAPES: grid[s] = hood.lip(hood.up(shapes[s], neck, ang, *heads[s])[0])
    f = hood.grid_faces(hood.S + hood.LIP); out.append(("hood-up", grid, f, [[[(k % hood.T) / hood.T, (k // hood.T) / (hood.S + hood.LIP)] for k in q] for q in f]))
    # --- two cords hanging from the front of the hood ---
    K, R = 15, 6; grid = {}
    for s in SHAPES:
        p = shapes[s]; bvh = tree(p, faces); top = p[neck][np.abs(ang[:, None] * 0 + p[neck][:, :1]).ravel() < 0.05]; top = top[top[:, 1].argmin()][2] - 0.012; pts = []
        for side in (1, -1):
            for k in range(K):
                x = side * (0.030 + 0.012 * k / K); hit, nor, _, _ = bvh.ray_cast(Vector((x, -1, top - 0.0115 * k)), Vector((0, 1, 0))); fat = (0.0036 if k >= K - 3 else 0.0024) * (0.05 if k in (0, K - 1) else 1)
                c = np.array(hit) + np.array(nor) * (0.0065 if np.array(nor)[1] < 0 else -0.0065); pts += [c + fat * np.array([np.cos(a), np.sin(a), 0]) for a in np.arange(R) * 2 * np.pi / R]
        grid[s] = np.array(pts)
    cf = [[b + k * R + i, b + (k + 1) * R + i, b + (k + 1) * R + (i + 1) % R, b + k * R + (i + 1) % R] for b in (0, K * R) for k in range(K - 1) for i in range(R)]
    out.append(("cords", grid, cf, [[[0, 0]] * 4 for _ in cf]))
    # --- the pocket: a flat-topped patch with slanted openings, laid on the front ---
    A, B = 26, 16; hem = np.percentile(base[arm < 0.5][:, 2], 0.5); width, tall, low = (0.135, 0.165, hem + RIB["hem"] + 0.012) if body.sex == "male" else (0.115, 0.145, hem + RIB["hem"] + 0.012)
    bvh = tree(base, faces); hold = []
    for j in range(B + 1):
        y = j / B; half = width * (1 if y < 0.28 else 1 - 0.42 * (y - 0.28) / 0.72)
        for i in range(A + 1):
            hit, _, f, _ = bvh.ray_cast(Vector(((i / A * 2 - 1) * half, -1, low + y * tall)), Vector((0, 1, 0)))
            f = faces[f]; q = base[f]; w = 1 / np.maximum(np.linalg.norm(q - np.array(hit), axis=1), 1e-5) ** 2; w = w / w.sum()
            # exact weights on the face: least squares on its corners
            sol = np.linalg.lstsq(np.vstack([q.T, np.ones(len(f)) * 10]), np.append(np.array(hit), 10), rcond=None)[0]
            edge = min(i, A - i, j, B - j); hold.append((f, sol, (0.001, 0.008, 0.010)[min(edge, 2)]))
    grid = {}
    for s in SHAPES:
        n = mh.normals(shapes[s], faces)
        grid[s] = np.array([(shapes[s][f] * w[:, None]).sum(0) + (n[f] * w[:, None]).sum(0) * o for f, w, o in hold])
    pf = [[j * (A + 1) + i, j * (A + 1) + i + 1, (j + 1) * (A + 1) + i + 1, (j + 1) * (A + 1) + i] for j in range(B) for i in range(A)]
    out.append(("pocket", grid, pf, [[[(k % (A + 1)) / A, (k // (A + 1)) / B] for k in f] for f in pf]))
    return out

def head_of(body):
    """Skin and hair of the head, per shape: what a hood has to go round. The back of long hair goes under the hood: it is left out, and the site hides it."""
    b = body.b; a = mh.read_asset("hair", SCALP[body.sex]); top = max(b["base"][v][2] for f in body.faces for v in f); skin = [f for f in body.faces if min(b["base"][v][2] for v in f) > top - 0.26]
    fitted = {s: mh.fit(a, b[s]) for s in SHAPES}; on = b["base"][np.unique(np.concatenate(skin))]; on = on[on[:, 2] > top - 0.17][:, 1]; tuck = (on.min() + on.max()) / 2 + 0.01; nape = tuck if body.sex == "female" else 9
    faces = skin + [[v + len(b["base"]) for v in f] for f in a["faces"] if max(fitted["base"][v][1] for v in f) < nape]; used = np.unique(np.concatenate(faces)); new = {v: i for i, v in enumerate(used)}
    faces = [[new[v] for v in f] for f in faces]; return {s: (np.concatenate([b[s], fitted[s]])[used], faces) for s in SHAPES}, tuck

def garment(body, name, spec):
    a = mh.read_asset(spec["kind"], spec["asset"]); full = {s: mh.fit(a, body.b[s]) for s in SHAPES}
    ids, faces, uv = cut(a, choose(a, full["base"], spec["keep"]))
    weights = mh.carry(a, body.b["weights"])[ids]; shapes = {s: full[s][ids] for s in SHAPES}
    if spec["layer"] != "shoes" and len(faces) < 3500:
        faces, uv, smooth = mh.subdivide(faces, uv, len(ids)); shapes = {s: smooth(p) for s, p in shapes.items()}; weights = smooth(weights)
    if spec["layer"] == "shoes": # socks end just over the ankle and sit close to it, so no trouser leg can cut into them
        top = body.joint("joint-l-ankle")[2] + 0.045; p0 = shapes["base"]; keep = [i for i, f in enumerate(faces) if min(p0[v][2] for v in f) < top - 0.004]
        for s in SHAPES:
            p = shapes[s]; p[:, 2] = np.minimum(p[:, 2], top); sock = p[:, 2] > top - 0.03; q = clearance(p, body.tree[s], 0.0015, 0.0025); shapes[s] = np.where(sock[:, None], q, p)
        faces, uv = [faces[i] for i in keep], [uv[i] for i in keep]; used = np.unique(np.concatenate(faces)); back = {v: i for i, v in enumerate(used)}
        faces = [[back[v] for v in f] for f in faces]; weights = weights[used]; shapes = {s: shapes[s][used] for s in SHAPES}
    if name == "striped-shirt": # the sleeve is lined; the lining would show through the cloth, so only a turned-in cuff of it stays
        p = shapes["base"]; share = mh.arm_share(weights, body.b["bones"]); mid = np.array([p[f].mean(0) for f in faces]); S = [body.joint(f"joint-l-{n}") for n in ("shoulder", "elbow", "hand")]
        nor = np.array([np.cross(p[f[2]] - p[f[0]], p[f[3 % len(f)]] - p[f[1]]) for f in faces]); t = along(np.abs(mid) * [1, 0, 0] + mid * [0, 1, 1], S); skin = np.array([body.tree["base"].find_nearest(Vector(v))[1] for v in mid])
        sleeve = np.array([min(share[v] for v in f) for f in faces]) > 0.5; lining = sleeve & ((nor * skin).sum(1) < 0) & (t < t[sleeve].max() - 0.03)
        keep = np.flatnonzero(~lining); faces, uv = [faces[i] for i in keep], [uv[i] for i in keep]; used = np.unique(np.concatenate(faces)); back = {v: i for i, v in enumerate(used)}
        faces = [[back[v] for v in f] for f in faces]; weights = weights[used]; shapes = {s: shapes[s][used] for s in SHAPES}; print("    lining dropped:", int(lining.sum()))
    base = shapes["base"].copy(); arm = mh.arm_share(weights, body.b["bones"]); extras, z = {}, base[:, 2]
    drop = 0.085 if name == "shirt" else 0.045 if body.sex == "female" and name in ("tee", "striped-shirt") else 0
    if drop: # made to be tucked in, or cropped: let the hem down so that it always covers the waistband
        fall = drop * (1 - smooth01(z, z[arm < 0.5].min() + 0.01, z[arm < 0.5].min() + 0.33)) * (arm < 0.5)
        for s in SHAPES: shapes[s] = shapes[s] - np.outer(fall, [0, 0, 1])
        base = shapes["base"].copy(); z = base[:, 2]
    if spec.get("hoodie"):
        for s in SHAPES: shapes[s], end, hem = shape_hoodie(body, shapes[s], faces, arm, base)
        extras.update(cuff=end - RIB["cuff"], rib=hem + RIB["hem"])
    near_neck = None
    if spec["layer"] == "top": # where the patterns sit: the hem, the neckline, the end of the sleeve
        rim = np.array(max(mh.loops(faces), key=lambda r: base[r][:, 2].mean() if len(r) > 8 else -1))
        near_neck = np.min(np.linalg.norm(base[:, None] - base[rim][None], axis=2), axis=1); S = [body.joint(f"joint-l-{n}") for n in ("shoulder", "elbow", "hand")]
        extras.update(hem=np.percentile(z[arm < 0.5], 1), top=base[rim][:, 2].max(), end=np.percentile(along(np.abs(base) * [1, 0, 0] + base * [0, 1, 1], S)[arm > 0.5], 99))
    # tops go over trousers: tops keep off the hips, trousers stay close to them
    for s in SHAPES:
        if spec["layer"] == "top": shapes[s] = clearance(shapes[s], body.tree[s], np.where(arm > 0.5, 0.004, 0.006 + 0.013 * (1 - smooth01(z, body.waist, body.waist + 0.05))))
        if spec["layer"] == "bottom": shapes[s] = clearance(shapes[s], body.tree[s], 0.003, np.where(z > body.crotch + 0.03, 0.011, 1.0) if name != "skirt" else np.where(z > body.waist - 0.09, 0.011, 1.0))
    if spec.get("hoodie"): # the gather above the hem: even it out
        low = extras["rib"]; soft = (1 - smooth01(z, low + 0.08, low + 0.16)) * smooth01(z, low - 0.055, low - 0.03) * (arm < 0.3)
        for s in SHAPES: shapes[s] = mh.relax(shapes[s], faces, soft, 14)
    if name in ("tee", "longsleeve", "striped-shirt"): # fall straight from the waist over the hips instead of stepping out at the waistband
        soft = (1 - smooth01(z, body.waist + 0.10, body.waist + 0.2)) * (arm < 0.3) * (1 if name != "striped-shirt" else 1 - (base[:, 1] < 0) * (1 - smooth01(np.abs(base[:, 0]), 0.03, 0.09)))
        for s in SHAPES: shapes[s] = clearance(mh.relax(shapes[s], faces, soft, 40), body.tree[s], np.where(arm > 0.5, 0.0, 0.016 * (1 - smooth01(z, body.waist, body.waist + 0.06))))
    if spec["layer"] == "top" and body.sex == "female": # cloth hangs over the bust instead of copying it; the skin below is not drawn
        chest = body.joint("joint-spine-2")[2] + 0.1; soft = smooth01(z, chest - 0.13, chest - 0.05) * (1 - smooth01(z, chest + 0.06, chest + 0.13)) * smooth01(-base[:, 1], 0.0, 0.05) * (1 - smooth01(arm, 0.05, 0.3))
        for s in SHAPES: shapes[s] = mh.relax(shapes[s], faces, soft, 14)
    if name == "blazer": # the vent at the back reaches above the trousers: sew its top shut
        rim = np.array(sorted({v for r in mh.loops(faces) for v in r})); vent = rim[(base[rim, 1] > 0) & (np.abs(base[rim, 0]) < 0.035) & (z[rim] < body.waist + 0.12) & (z[rim] > body.crotch)]; top = z[vent].max()
        print("    vent", len(vent), "top", round(float(top - body.waist), 3), "above the waist")
        for s in SHAPES: shapes[s][vent, 0] = np.where(np.abs(base[vent, 0]) < 1e-4, 0, shapes[s][vent, 0] * smooth01(top - z[vent], 0.085, 0.15) - np.sign(base[vent, 0]) * 0.002 * (1 - smooth01(top - z[vent], 0.085, 0.15)))
    hide = covered(body, shapes, faces)
    if "end" in extras: # a cuff is open: you can look some way up it, so the wrist stays
        skin = np.abs(body.b["base"]) * [1, 0, 0] + body.b["base"] * [0, 1, 1]; hide &= ~((np.linalg.norm(skin - S[2], axis=1) < 0.16) & (along(skin, S) > extras["end"] - 0.07))
    if spec["layer"] == "shoes": hide |= body.b["base"][:, 2] < top - 0.012 # the whole foot is inside
    parts = [(name, shapes, faces, uv, weights, 0)]
    if spec.get("hoodie"):
        heads, extras["tuck"] = head_of(body)
        for k, (n, g, f, t) in enumerate(hood_and_pocket(body, {s: body.posed(shapes[s], weights, s) for s in SHAPES}, faces, arm, heads)): parts.append((n, g, f, t, None, k + 1))
    meshes = []
    for n, sh, f, t, w, part in parts:
        ar = arm if w is not None else np.zeros(len(sh["base"])); mk = marks(body, base if w is not None else sh["base"], ar)
        if part <= 2 and part: mk[:, 0] = 0.05; mk[:, 2] = -1 # the hood is dyed like the sleeves
        if part >= 3: mk[:, 0] = np.minimum(mk[:, 0], -0.01)
        if w is not None and near_neck is not None: mk[:, 3] = near_neck
        if w is not None: mk[ar <= 0.5, 2] = np.minimum(mk[ar <= 0.5, 2], 0.05)
        posed = {s: (body.posed(sh[s], w, s) if w is not None else sh[s]) for s in SHAPES}
        if spec["layer"] != "shoes" and part != 3: # the fine mesh: four faces for every one, rounded
            f, t, finer = mh.subdivide(f, t, len(mk)); posed = {s: finer(p) for s, p in posed.items()}; mk = finer(mk, plain=True)
        meshes.append(dict(name=n, faces=f, uv=t, extra={"_FAB": mk[:, :4], "_WAY": mk[:, 4:]}, **posed))
    meshes[0]["extras"] = {**{k: float(v) for k, v in extras.items()}, "hide": base64.b64encode(np.packbits(hide, bitorder="little").tobytes()).decode()}
    write(os.path.join(V3, "raw", body.name), "g-" + name, meshes)
    print("  ", name, sum(len(m["faces"]) for m in meshes), "faces, hides", int(hide.sum()), {k: round(float(v), 3) for k, v in extras.items()})

SCALP = {"male": "short01", "female": "long01"} # the hair picked in build-models.mjs
def person(body):
    b = body.b; out = os.path.join(V3, "raw", body.name)
    # how much hair lies over each bit of skin (1 = under it): the site shades the scalp with it, so hair never starts at a hard line
    hair = mh.read_asset("hair", SCALP[body.sex]); near = tree(mh.fit(hair, b["base"]), hair["faces"]); scalp = np.zeros(len(b["base"])); nor = mh.normals(b["base"], body.faces); chin = b["base"][np.unique(np.concatenate(body.faces))][:, 2].max() - 0.2
    for i in np.unique(np.concatenate(body.faces)):
        p = b["base"][i]
        if p[2] > chin: scalp[i] = 1 if near.ray_cast(p, nor[i], 0.05)[0] else np.clip(1 - (near.find_nearest(p)[3] - 0.002) / 0.0085, 0, 1)
    write(out, "body", [dict(name="body", faces=body.faces, uv=body.uv, extra={"_VID": np.arange(len(b["base"]), dtype=float), "_SCALP": scalp}, **{s: body.posed(b[s], b["weights"], s) for s in SHAPES})])
    # the eye is two shells: the white with the iris, and a clear cornea over it (its UVs sit in one corner of the picture)
    a = mh.read_asset("eyes", "high-poly"); fitted = {s: mh.fit(a, b[s]) for s in SHAPES}; clear = [min(t[0] for t in uv) > 0.87 and max(t[1] for t in uv) < 0.13 for uv in a["uv"]]
    write(out, "eyes", [dict(name=n, faces=[f for f, c in zip(a["faces"], clear) if c == on], uv=[t for t, c in zip(a["uv"], clear) if c == on], **fitted) for n, on in (("eyes", False), ("cornea", True))])
    parts = [("eyebrows", f"eyebrow{i:03}") for i in range(1, 13)] + [("eyelashes", f"eyelashes0{i}") for i in range(1, 5)] + [("hair", h) for h in HEAD[body.sex]["hair"]]
    for kind, n in parts:
        a = mh.read_asset(kind, n); write(out, n, [dict(name=n, faces=a["faces"], uv=a["uv"], **{s: mh.fit(a, b[s]) for s in SHAPES})])

only = os.environ.get("ONLY", "").split(",") if os.environ.get("ONLY") else None
for name in BODIES:
    body = Body(name); print("==", name, "waist", round(body.waist, 3), flush=True)
    if not only or "person" in only: person(body)
    for g, spec in GARMENTS[body.sex].items():
        if not only or g in only: garment(body, g, spec)
print("DONE")
