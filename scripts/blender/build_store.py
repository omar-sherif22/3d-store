# Step 3 of the models: cuts the 15 pieces on every body from dump_bodies.py, lowers the arms, brings the feet together, ties everything to one small skeleton and writes raw meshes for scripts/build-models.mjs.
#   blender.exe -b --python scripts/blender/build_store.py [-- male-normal ...]     ONLY=round-tee,person builds only those
import os, sys, json, base64, time, numpy as np
from mathutils.bvhtree import BVHTree
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mh, shoes, hair

V3 = os.path.join(os.path.expanduser("~"), "Downloads", "glb-models", "v3")
RAW = os.path.join(os.path.dirname(V3), "v4", "raw") # v3/raw holds the old shop's clothes
PIECES = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "pieces.json"))) # from pictures.py
BODIES = [a for a in sys.argv[sys.argv.index("--") + 1:]] if "--" in sys.argv else [f"{s}-{k}" for s in ("male", "female") for k in ("normal", "slim", "muscle")]
SHAPES = ("base", "heavy", "thin")
BUST, CLOSER = 0.006, 0.006 # metres: how much rounder the bust is, and how much nearer to the middle
# how far the upper arm hangs off the body, in degrees: a wider body needs more
ARM = {"male-normal": (15, 23, 14), "male-slim": (14, 22, 13), "male-muscle": (18, 25, 16), "female-normal": (14, 22, 13), "female-slim": (13, 21, 12), "female-muscle": (15, 23, 13)}
FEET = {"male": (0.098, 0.118, 0.095), "female": (0.084, 0.104, 0.080)} # how far each ankle stands from the middle, in metres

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

# ----- one small skeleton for everything: name, parent -----
BONES = [("hips", -1), ("spine", 0), ("chest", 1), ("neck", 2), ("head", 3), ("lids", 4), ("clav.L", 2), ("arm.L", 6), ("fore.L", 7), ("hand.L", 8), ("clav.R", 2), ("arm.R", 10), ("fore.R", 11), ("hand.R", 12),
         ("thigh.L", 0), ("shin.L", 14), ("foot.L", 15), ("toe.L", 16), ("thigh.R", 0), ("shin.R", 18), ("foot.R", 19), ("toe.R", 20)]
NUM = {n: i for i, (n, _) in enumerate(BONES)}
def shares(names):
    """MakeHuman's 179 bones -> ours: a helper bone is split between the two it sits between."""
    spine = {"spine": "hips", "spine.001": "spine", "spine.002": "spine+chest", "spine.003": "chest", "spine.004": "chest", "spine.005": "neck", "spine.006": "head"}
    limb = {"pelvis": "hips", "pelvis-helper": "hips+thigh", "breast": "chest", "shoulder": "clav", "shoulder-helper": "clav+arm", "upper_arm": "arm", "elbow-helper": "arm+fore", "forearm": "fore", "hand": "hand", "palm": "hand", "thumb": "hand", "thigh": "thigh", "knee-helper": "thigh+shin", "shin": "shin", "foot": "foot", "toe": "toe"}
    M = np.zeros((len(names), len(BONES)))
    for i, n in enumerate(names):
        n = n[4:]; U = ".L" if ".L" in n else ".R"; k = n.split(".")[0]
        to = spine.get(n) or ("hand" if k.startswith("f_") else limb.get(k)) or ("lids" if n.startswith("lid.T") else "head")
        for t in to.split("+"): M[i, NUM[t if t in NUM else t + U]] += 1 / len(to.split("+"))
    return M
def softer(w, faces, times):
    """Even out how cloth is shared between bones, so a loose garment bends in curves."""
    e = np.array(sorted({(min(a, b), max(a, b)) for f in faces for a, b in zip(f, f[1:] + f[:1])})); n = np.maximum(np.bincount(e.ravel(), minlength=len(w)), 1)[:, None]
    for _ in range(times): s = np.zeros_like(w); np.add.at(s, e[:, 0], w[e[:, 1]]); np.add.at(s, e[:, 1], w[e[:, 0]]); w = (w + s / n) / 2
    return w

def domed(p, on, tips):
    """The middle of each breast, or of the cloth over it, is drawn again as one smooth dome, fitted to the ring around it."""
    q = p.copy()
    for tip in tips:
        u, v = p[:, 0] - tip[0], p[:, 2] - tip[2]; d = np.hypot(u, v); ahead = on * smooth01(tip[1] + 0.085 - p[:, 1], 0, 0.05); ring = (ahead > 0.5) & (d > 0.026) & (d < 0.062); terms = np.column_stack([np.ones(len(p)), u, v, u * u, u * v, v * v])
        q[:, 1] += (terms @ np.linalg.lstsq(terms[ring], p[ring, 1], rcond=None)[0] - p[:, 1]) * (1 - smooth01(d, 0.024, 0.05)) * ahead
    return q

class Body:
    def __init__(self, name):
        self.name, self.sex = name, name.split("-")[0]
        b = self.b = dict(np.load(os.path.join(V3, "bodies", name + ".npz")))
        for s in SHAPES: b[s] = b[s].astype(float)
        on = b["skin"]; self.faces = [f.tolist() for f, k in zip(b["faces"], on[b["faces"]].all(1)) if k]
        self.uv = [u.tolist() for u, k in zip(b["uv"], on[b["faces"]].all(1)) if k]
        if self.sex == "female": # a plain, round bust, as under a moulded bra: no mark shows through cloth
            level = b["base"][b["joint_verts"][list(b["joint_names"]).index("joint-spine-2")]].mean(0)[2] + 0.1
            self.tips = {}
            for s in SHAPES:
                p = b[s]; at = lambda side: np.flatnonzero(on & (np.abs(p[:, 2] - level) < 0.07) & (np.abs(p[:, 0] * side - 0.085) < 0.045)); self.tips[s] = [p[i[p[i, 1].argmin()]] for i in (at(1), at(-1))]
                q = domed(p, on, self.tips[s])
                for tip in self.tips[s]: g = np.exp(-(np.hypot(p[:, 0] - tip[0], p[:, 2] - tip[2]) / 0.055) ** 2) * on * smooth01(tip[1] + 0.085 - p[:, 1], 0, 0.05); q[:, 1] -= BUST * g; q[:, 0] -= np.sign(tip[0]) * CLOSER * g
                b[s] = q
        self.tree = {s: tree(b[s], self.faces) for s in SHAPES}; self.share = shares(b["bones"])
        self.pose = {s: mh.pose_of(b, s, deg, x) for s, deg, x in zip(SHAPES, ARM[name], FEET[self.sex])}
        self.joint = lambda n, s="base": b[s][b["joint_verts"][list(b["joint_names"]).index(n)]].mean(0)
        self.P = {s: self.posed(b[s], b["weights"], s) for s in SHAPES}; self.posed_tree = {s: tree(self.P[s], self.faces) for s in SHAPES}
        self.floor = {s: self.P[s][on][:, 2].min() for s in SHAPES}
        a = mh.read_asset("eyes", "high-poly"); self.eye = {}
        for s in SHAPES: p = mh.fit(a, b[s]); self.eye[s] = p[p[:, 0] > 0].mean(0) * [0, 1, 1]
        self.waist = self.joint("joint-pelvis")[2] + 0.075 # where trousers start
        self.crotch = self.waist - 0.21
    def posed(self, p, weights, s): return mh.bend(p, weights, self.b["bones"], self.pose[s if s in SHAPES else "base"])
    def joints(self, s):
        """Where each of our bones turns, in the standing pose."""
        at = lambda T, x: T[0] @ x + T[1]; J, B = lambda n: self.joint("joint-" + n, s), self.pose[s]; out = {"hips": J("pelvis"), "spine": J("spine-4"), "chest": J("spine-2"), "neck": J("neck"), "head": J("head"), "lids": self.eye[s]}
        for l, U in (("l", "L"), ("r", "R")):
            out.update({f"clav.{U}": J(f"{l}-clavicle"), f"arm.{U}": J(f"{l}-shoulder"), f"fore.{U}": at(B[f"DEF-upper_arm.{U}"], J(f"{l}-elbow")), f"hand.{U}": at(B[f"DEF-forearm.{U}"], J(f"{l}-hand")),
                        f"thigh.{U}": J(f"{l}-upper-leg"), f"shin.{U}": at(B[f"DEF-thigh.{U}"], J(f"{l}-knee")), f"foot.{U}": at(B[f"DEF-shin.{U}"], J(f"{l}-ankle")), f"toe.{U}": at(B[f"DEF-foot.{U}"], J(f"{l}-foot-1"))})
        return np.array([out[n] for n, _ in BONES])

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
        w = m["bones"]; four = np.argsort(-w, axis=1)[:, :4]; part = np.take_along_axis(w, four, 1); arrays["JOINTS_0"] = four[v]; arrays["WEIGHTS_0"] = (part / np.maximum(part.sum(1, keepdims=True), 1e-9))[v]
        if "under" in m: arrays["under"] = turn(m["under"] - m["base"])[v]
        for k, a in m.get("extra", {}).items(): arrays[k] = (a if a.ndim > 1 else a[:, None])[v]
        h = {"name": m["name"], "extras": m.get("extras", {}), "arrays": {}, "indices": [len(blob), len(index)]}; blob += index.astype("<u4").tobytes()
        for k, a in arrays.items(): h["arrays"][k] = [len(blob), len(a), a.shape[1]]; blob += a.astype("<f4").tobytes()
        head.append(h)
    open(os.path.join(folder, name + ".bin"), "wb").write(blob); json.dump(head, open(os.path.join(folder, name + ".json"), "w"))

def covered(body, shapes, faces, P=None):
    """Body vertices that never show under this garment, whatever the weight: cloth in front of them, and well away from its edges."""
    seen = {}
    for f in faces:
        for a, b in zip(f, f[1:] + f[:1]): e = (min(a, b), max(a, b)); seen[e] = seen.get(e, 0) + 1
    rim = np.array([e for e, n in seen.items() if n == 1])
    ids = np.unique(np.concatenate(body.faces)); hidden = np.zeros(len(body.b["base"]), bool); hidden[ids] = True
    for s in SHAPES:
        p = shapes[s]; bvh = tree(p, faces); skin = (P or body.b)[s]; nor = mh.normals(skin, body.faces)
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

# ----- the hoodie: a long-sleeve shell made fuller, with ribbed cuffs and hem, a pocket and a hood that grows out of the neckline -----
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

def hood_and_pocket(body, shapes, faces, arm):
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
    for s in shapes:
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
    # --- two cords hanging from the front of the hood ---
    K, R = 15, 6; grid = {}
    for s in shapes:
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
    for s in shapes:
        n = mh.normals(shapes[s], faces)
        grid[s] = np.array([(shapes[s][f] * w[:, None]).sum(0) + (n[f] * w[:, None]).sum(0) * o for f, w, o in hold])
    pf = [[j * (A + 1) + i, j * (A + 1) + i + 1, (j + 1) * (A + 1) + i + 1, (j + 1) * (A + 1) + i] for j in range(B) for i in range(A)]
    out.append(("pocket", grid, pf, [[[(k % (A + 1)) / A, (k // (A + 1)) / B] for k in f] for f in pf]))
    return out

# ----- cutting the pieces -----
def drape(p, z, arm, cy, hang):
    """Cloth in front goes from one side of the chest to the other in a line, and falls from there: it does not follow the bust."""
    x, front = np.abs(p[:, 0]), (p[:, 1] < cy) & (arm < 0.2); lev = np.linspace(z.min(), z.max(), 70); fwd = np.array([p[front & (x < 0.13) & (np.abs(z - l) < 0.02), 1].min(initial=cy) for l in lev]); fwd = np.where(fwd == cy, np.inf, fwd); peak = np.argmin(np.where(lev < lev[-1] - 0.12, fwd, np.inf))
    fwd[:peak] = fwd[:peak] * (1 - hang) + fwd[peak] * hang; ok = np.isfinite(fwd); fwd = np.interp(lev, lev[ok], fwd[ok]); fwd = np.convolve(np.pad(fwd, 4, mode="edge"), np.ones(9) / 9, "valid")
    share = (1 - smooth01(x, 0.075, 0.15)) * front * (1 - smooth01(z, lev[-1] - 0.16, lev[-1] - 0.08)); q = p.copy(); q[:, 1] = p[:, 1] + (np.minimum(p[:, 1], np.interp(z, lev, fwd) + 0.25 * x ** 2 / 0.12) - p[:, 1]) * share; return q
SEWN = SHAPES + ("under",) # "under": the same top held close to the body, for when a jacket goes over it
RIB_SHARE = 0.088 # of the length of a jacket's body: the ribbed hem (pictures.py draws it there)
def gather(body, asset, keep):
    a = mh.read_asset("clothes", asset); full = {s: mh.fit(a, body.b[s]) for s in SHAPES}; ids, faces, uv = cut(a, choose(a, full["base"], keep))
    faces, uv, smooth = mh.subdivide(faces, uv, len(ids))
    return faces, uv, smooth(mh.carry(a, body.b["weights"])[ids]), {s: smooth(full[s][ids]) for s in SHAPES}
def around(p, cy): # the angle and distance from the middle of the body: 0 in front, + to the wearer's left
    d = p[:, :2] - [0, cy]; return np.arctan2(d[:, 0], -d[:, 1]), np.linalg.norm(d, axis=1)
def girth(p, cy, band, n=48):
    """How far out the body of a garment reaches at each angle, within a band of points."""
    a, r = around(p[band], cy); at = np.linspace(-np.pi, np.pi, n, endpoint=False); k = np.round((a + np.pi) / (2 * np.pi) * n).astype(int) % n; out = np.full(n, np.nan)
    for i in range(n):
        if (k == i).any(): out[i] = r[k == i].max()
    ok = ~np.isnan(out); out = np.interp(at, at[ok], out[ok], period=2 * np.pi)
    for _ in range(3): out = (np.roll(out, 1) + 2 * out + np.roll(out, -1)) / 4
    return lambda ang: np.interp(ang, at, out, period=2 * np.pi)
def reach(p, cy, want, share): # move points in or out to that distance, by their share
    a, r = around(p, cy); k = 1 + (want / np.maximum(r, 1e-6) - 1) * share; q = p.copy(); q[:, 0] *= k; q[:, 1] = cy + (p[:, 1] - cy) * k; return q
def waves(p, seed, across, along, count=7):
    """Soft irregular folds: ridges `across` metres apart that run `along` metres."""
    g = np.random.default_rng(seed); out = 0
    for _ in range(count):
        a = g.uniform(0, 2 * np.pi); k = 2 * np.pi / (across * g.uniform(0.75, 1.5)); out = out + np.sin((p[:, 0] * np.cos(a) + p[:, 1] * np.sin(a)) * k + p[:, 2] * 2 * np.pi / along * g.uniform(-1.3, 1.3) + g.uniform(0, 6.28))
    return out / np.sqrt(count)

def turned(faces, uv, shapes, w, deep=0.012, fat=0.0022):
    """Every open edge is folded in, so cloth has a thickness where you see it end."""
    faces, uv = list(faces), list(uv); at = {}
    for f, t in zip(faces, uv):
        for v, c in zip(f, t): at.setdefault(v, c)
    for ring in mh.loops(faces[:]):
        if len(ring) < 8: continue
        r = np.array(ring); m = len(r); start = len(w)
        for s in shapes:
            p = shapes[s]; q = p[r]; nor = cache_n[s][r]
            tan = np.roll(q, -1, 0) - np.roll(q, 1, 0); inn = np.cross(nor, tan); inn /= np.maximum(np.linalg.norm(inn, axis=1, keepdims=True), 1e-9)
            # inwards = towards the cloth: the side its neighbours are on
            inn *= np.sign((inn * (middle[s][r] - q)).sum(1))[:, None]; shapes[s] = np.concatenate([p, q - nor * fat - inn * 0.0006, q - nor * fat * 1.4 + inn * deep])
        w = np.concatenate([w, w[r], w[r]])
        for i in range(m):
            j = (i + 1) % m; a, b = r[i], r[j]
            for f in ([b, a, start + i, start + j], [start + j, start + i, start + m + i, start + m + j]): faces.append(f); uv.append([at[b], at[a], at[a], at[b]])
    return faces, uv, shapes, w
cache_n, middle = {}, {}
def ready_edges(faces, shapes): # the normals, and the middle of each point's neighbours
    cache_n.clear(); middle.clear(); e = np.array(sorted({(min(a, b), max(a, b)) for f in faces for a, b in zip(f, f[1:] + f[:1])}))
    for s, p in shapes.items():
        cache_n[s] = mh.normals(p, faces); m = np.zeros_like(p); np.add.at(m, e[:, 0], p[e[:, 1]]); np.add.at(m, e[:, 1], p[e[:, 0]]); middle[s] = m / np.maximum(np.bincount(e.ravel(), minlength=len(p)), 1)[:, None]

def band(chain, shapes, w, rows, closed):
    """A strip sewn to a row of points: `rows(s, P, out, a)` gives its lines, from the seam onwards. Its picture is the ribbed corner of the sheet."""
    out, n = {}, len(chain); base = shapes["base"][chain]; step = np.linalg.norm(np.diff(base, axis=0, append=base[:1] if closed else base[-1:]), axis=1); a = np.r_[0, np.cumsum(step)[:-1]] / max(step.sum(), 1e-9)
    for s in shapes:
        P = shapes[s][chain]; c = P.mean(0); d = (P - c) * [1, 1, 0]; d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9); lines = rows(s, P, d, a); out[s] = np.concatenate(lines)
    m = len(lines); faces, uv = [], []; long = np.linspace(0, 1, m)
    for j in range(m - 1):
        for i in range(n if closed else n - 1):
            k = (i + 1) % n; f = [j * n + i, j * n + k, (j + 1) * n + k, (j + 1) * n + i]; x = (a[i], a[k] if k else 1.0); faces.append(f); uv.append([[x[0], long[j]], [x[1], long[j]], [x[1], long[j + 1]], [x[0], long[j + 1]]])
    p = out["base"]; f = faces[n // 2]; flip = np.cross(p[f[1]] - p[f[0]], p[f[3]] - p[f[0]]) @ ((p[f[0]] - p[:n].mean(0)) * [1, 1, 0]) < 0
    if flip: faces, uv = [f[::-1] for f in faces], [t[::-1] for t in uv]
    return out, faces, uv, np.concatenate([w[chain]] * m)
RIBBED = lambda uv: [[[0.524 + 0.212 * u, 1 - (0.622 + 0.374 * v)] for u, v in t] for t in uv] # sheet positions count from the top, UVs from the bottom
PLAIN = lambda uv: [[[0.78 + 0.2 * (u % 1), 1 - (0.83 + 0.16 * (v % 1))] for u, v in t] for t in uv]
POCKET = lambda uv: [[[0.76 + 0.24 * u, 1 - (0.62 + 0.19 * (1 - v))] for u, v in t] for t in uv]

YOKE = 0.075 # pictures.py paints this much of the top of a jacket's sleeve in the colour of the body, so the seam between the two is a clean line and not the edge of the mesh
def sheet(body, p, faces, arm, hem, top, end, two=False):
    """Where each corner of a top looks on its pattern sheet: front, back or sleeve."""
    m = marks(body, p, arm); S = body.joint("joint-l-shoulder"); pit = S[2] - 0.105; z = p[:, 2]; tor = arm < 0.35
    lev = np.linspace(hem, pit, 24); wide = np.array([np.percentile(np.abs(p[tor & (np.abs(z - l) < 0.03), 0]), 98) for l in lev]); wide = np.convolve(np.pad(wide, 2, mode="edge"), np.ones(5) / 5, "valid")
    u = np.arcsin(np.clip(np.abs(p[:, 0]) / np.interp(z, lev, wide), 0, 1)) / (np.pi / 2) * np.sign(p[:, 0]); v = np.clip(1 - (z - hem) / (top - hem), 0, 1)
    t0 = np.percentile(m[arm > 0.5, 2], 1) if (arm > 0.5).any() else 0; least = 0.5
    if two: least = 0.25; seam = np.percentile(m[np.abs(arm - least) < 0.08, 2], 88); t0 = seam - YOKE / (1 - YOKE) * (end - seam)
    sv = np.clip((m[:, 2] - t0) / (end - t0), 0.02 if two else 0, 1); su = np.arctan2(m[:, 5], m[:, 4]) / (2 * np.pi) + 0.5
    n = mh.normals(p, faces); out = []
    for f in faces:
        if arm[f].mean() > least:
            x = su[f]
            if np.ptp(x) > 0.5: x = np.where(x < 0.5, 1.0, x)
            if two and sv[f].max() < YOKE * 0.9: out.append([[0.78 + 0.2 * a, 1 - (0.83 + 0.16 * b)] for a, b in zip(x, np.clip((m[f, 2] - t0) / 0.2 + 0.7, 0, 1))]); continue # the shoulder itself: plain cloth
            out.append([[0.5 * (0.004 + 0.992 * a), 1 - (0.62 + 0.38 * (0.004 + 0.99 * b))] for a, b in zip(x, sv[f])])
        else:
            front = n[f].mean(0)[1] < 0; out.append([[(0.25 + 0.245 * a) if front else (0.75 - 0.245 * a), 1 - 0.6 * (0.004 + 0.99 * b)] for a, b in zip(u[f], v[f])])
    return out

def neck_of(faces, p): return max((r for r in mh.loops(faces) if len(r) > 8), key=lambda r: p[r][:, 2].mean())
def crew(body, faces, shapes, w, tall):
    """The ribbed neckband of a tee."""
    ring = np.array(neck_of(faces, shapes["base"]))
    def rows(s, P, d, a):
        P = (np.roll(P, 1, 0) + 2 * P + np.roll(P, -1, 0)) / 4; up = np.array([0, 0, 1.0]); L = [P + d * 0.0012 - up * 0.003, P + d * 0.0018 + up * tall * 0.3 - d * tall * 0.25, P + up * tall * 0.72 - d * tall * 0.62, P + up * tall - d * tall * 0.9, P + up * tall * 0.96 - d * (tall * 0.9 + 0.003), P - up * 0.002 - d * (tall * 0.45 + 0.004)]
        t = body.tree[s if s in SHAPES else "base"]; return [clearance(q, t, 0.0028 if i < 4 else 0.0008) for i, q in enumerate(L)]
    return band(ring, shapes, w, rows, True)

def top(body, name):
    spec = TOPS[name]; faces, _, w, shapes = gather(body, spec["asset"], "high"); base = shapes["base"].copy(); arm = mh.arm_share(w, body.b["bones"]); z = base[:, 2]; kind = spec["kind"]
    S = [body.joint(f"joint-l-{n}") for n in ("shoulder", "elbow", "hand")]; parts = []; chest = S[0][2] - 0.13; tor = 1 - smooth01(arm, 0.08, 0.4); cy = base[(np.abs(z - chest) < 0.05) & (arm < 0.2), 1]; cy = (cy.min() + cy.max()) / 2; near = lambda s: body.tree[s if s in SHAPES else "base"]
    bandz = (np.abs(z - chest) < 0.035) & (arm < 0.25)
    low = z[arm < 0.5].min()
    if kind == "crop": # shorten from below the bust, and let it fall straight from there
        frm, to = chest - 0.03, body.waist + spec["hem"]; k = (arm < 0.5) & (z < frm); f = np.where(k, to + (z - low) / (frm - low) * (frm - to), z)
        for s in SHAPES: shapes[s][:, 2] += f - z
    elif spec.get("drop"):
        f = spec["drop"] * (1 - smooth01(z, low + 0.01, low + 0.3)) * (arm < 0.5)
        for s in SHAPES: shapes[s][:, 2] -= f
    if kind in ("tee", "crop"): # a round neck: lower in front than behind
        up, fr = z.max(), smooth01(-(base[:, 1] - cy), -0.06, 0.05); f = spec.get("neck", 0.026) * smooth01(z, up - 0.13, up - 0.02) * (1 - arm) * (0.25 + 0.75 * fr)
        for s in SHAPES: shapes[s][:, 2] -= f
    base = shapes["base"].copy(); z = base[:, 2]; low = np.percentile(z[arm < 0.5], 1)
    for s in SHAPES:
        p = shapes[s]; ang, _ = around(p, cy); prof = girth(p, cy, bandz)(ang); below = tor * (1 - smooth01(z, chest - 0.1, chest))
        if kind == "tight": p = clearance(p, near(s), 0.0014, 0.0022)
        elif kind == "crop": p = reach(p, cy, prof * (0.99 + 0.02 * smooth01(-z, -chest, -low)), below)
        elif kind == "tee": r = around(p, cy)[1]; p = reach(p, cy, np.maximum(r, r * (1 - spec["hang"]) + prof * 0.98 * spec["hang"]), below)
        elif kind == "hoodie": p, end, hem = shape_hoodie(body, p, faces, arm, base)
        elif kind == "jacket": p = coat(body, p, faces, arm, base, prof, cy, low, below, S)
        if kind in ("tee", "crop"): p = clearance(p, near(s), 0.003, np.where(arm > 0.5, 0.013, 9)) # short sleeves stay near the arm
        if kind not in ("tight", "jacket"):
            p = clearance(p, near(s), np.where(arm > 0.5, 0.005, 0.006 + (0.013 if kind != "crop" else 0.004) * (1 - smooth01(z, body.waist, body.waist + 0.05))))
            soft = (1 - smooth01(z, body.waist + 0.12, body.waist + 0.24)) * (arm < 0.3) if kind == "tee" else (1 - smooth01(z, low + 0.14, low + 0.22)) * smooth01(z, low + 0.005, low + 0.03) * (arm < 0.3) if kind == "hoodie" else 0 * z
            if body.sex == "female": c = body.joint("joint-spine-2")[2] + 0.1; soft = np.maximum(soft, smooth01(z, c - 0.13, c - 0.05) * (1 - smooth01(z, c + 0.06, c + 0.13)) * smooth01(-base[:, 1], 0.0, 0.05) * (1 - smooth01(arm, 0.05, 0.3))) # cloth hangs over the bust instead of copying it
            if body.sex == "female": p = drape(p, z, arm, cy, 0.85 if kind == "crop" else 0.5)
            p = clearance(mh.relax(p, faces, soft, 24), near(s), np.where(arm > 0.5, 0.004, 0.005 + (0.013 if kind != "crop" else 0) * (1 - smooth01(z, body.waist, body.waist + 0.06))))
        shapes[s] = p
    low_part = (1 - smooth01(z, body.waist + 0.01, body.waist + 0.06)) * (kind != "tight") # over the trousers, not in them
    if kind != "jacket": shapes["under"] = clearance(shapes["base"], body.tree["base"], 0.0015 + 0.0145 * low_part, np.where(arm > 0.5, 0.0035, 0.007 + 0.011 * low_part))
    t = marks(body, base, arm)[:, 2]; end = np.percentile(t[arm > 0.5], 99.3); topz = z.max(); extras = {}
    neck = neck_of(faces, base); cut_at = None
    if kind == "jacket": faces, shapes, w, arm, base, neck = opened(faces, shapes, w, arm, base, neck, cy, low)
    hide = covered(body, shapes, faces)
    if kind != "tight": # you can look some way up a sleeve
        skin = np.abs(body.b["base"]) * [1, 0, 0] + body.b["base"] * [0, 1, 1]; hide &= ~((np.linalg.norm(skin - S[2], axis=1) < 0.4) & (along(skin, S) > end - (0.05 if kind in ("hoodie", "jacket") else 0.09)))
    if kind == "jacket": parts.append(("collar", *collar_stand(body, neck, shapes, w), RIBBED))
    elif name == "polo": parts.append(("collar", *collar_fold(body, neck, faces, shapes, w), RIBBED))
    elif kind != "hoodie": parts.append(("neck", *crew(body, faces, shapes, w, spec.get("rib", 0.017)), RIBBED))
    bones = softer(w @ body.share, faces, 2 if kind != "tight" else 0)
    # down with the arms, then the fine mesh with its folds
    posed = {s: body.posed(shapes[s], w, s) for s in shapes}; extra = []
    if kind == "hoodie":
        for n, g, f, t2 in hood_and_pocket(body, posed, faces, arm):
            up = np.zeros((len(g["base"]), len(BONES))); k = smooth01(g["base"][:, 2], S[0][2] + 0.03, S[0][2] + 0.1); up[:, NUM["chest"]] = 1 - 0.45 * k; up[:, NUM["neck"]] = 0.45 * k
            if n == "pocket": c = smooth01(g["base"][:, 2], 1.0 * body.waist, body.waist + 0.2); up[:] = 0; up[:, NUM["spine"]] = 1 - c * 0.5; up[:, NUM["hips"]] = 0.0; up[:, NUM["chest"]] = c * 0.5
            extra.append((n, g, f, POCKET(t2) if n == "pocket" else PLAIN(t2), up))
    faces, _, finer = mh.subdivide(faces, [[[0, 0]] * len(f) for f in faces], len(w)); posed = {s: finer(p) for s, p in posed.items()}; bones = finer(bones); flat = finer(base); armf = finer(arm)[:, 0]
    if kind != "tight":
        zf = flat[:, 2]; tf = marks(body, flat, armf)[:, 2]; long = end > np.linalg.norm(S[1] - S[0]) + 0.05; body_f = (1 - armf) * (0.0045 * (1 - smooth01(zf, low, chest)) + 0.0012); 
        if kind in ("hoodie", "jacket"): body_f = body_f * smooth01(zf, low + 0.05, low + 0.1)
        fold = waves(flat, 3, 0.10, 0.55) * body_f; elbow = np.linalg.norm(S[1] - S[0])
        arms = waves(flat, 5, 0.09, 0.07, 9) * 0.55 + np.sin(tf * 2 * np.pi / 0.066 + 2.6 * np.sin(np.arctan2(flat[:, 1] - S[1][1], 0.03)) + 0.8 * waves(flat, 8, 0.2, 0.2)) * 0.8
        fold = fold + armf * arms * ((0.0052 if kind != "jacket" else 0.003) * np.exp(-((tf - elbow) / 0.085) ** 2) + (0.0045 if kind != "jacket" else 0.0028) * np.exp(-((tf - end + 0.10) / 0.05) ** 2) + 0.0012 if long else 0.0016) * (1 - smooth01(tf, end - 0.06, end - 0.035) if kind in ("hoodie", "jacket") else 1)
        for s in posed:
            if s != "under": posed[s] = posed[s] + mh.normals(posed[s], faces) * fold[:, None] * (0.7 if spec.get("calm") else 1)
    for s in posed: # the fine mesh once more: it may never touch the skin, folds included
        off = 0.0014 if kind == "tight" else 0.002 if s == "under" else 0.0042; t = body.posed_tree[s if s in SHAPES else "base"]
        for _ in range(2): posed[s] = clearance(posed[s], t, off); posed[s] = posed[s] if kind == "tight" else clearance(mh.relax(posed[s], faces, 0.5 * (1 - armf), 2), t, off)
    if body.sex == "female" and kind == "hoodie": # thick cloth shows no mark at all
        for s in posed: t = s if s in SHAPES else "base"; posed[s] = clearance(domed(posed[s], armf < 0.2, body.tips[t]), body.posed_tree[t], 0.002 if s == "under" else 0.0042)
    far = lambda g: g["base"] + (g["heavy"] - g["base"]) * 1.7 # the site goes this far past "heavy" (morphWeights in src/three/mesh.js): the cloth has to clear the skin there too
    if kind in ("tee", "hoodie"): posed["heavy"] = clearance(posed["base"] + (clearance(far(posed), tree(far(body.P), body.faces), 0.0042) - posed["base"]) / 1.7, body.posed_tree["heavy"], 0.0042)
    corner = sheet(body, flat, faces, armf, low, topz, end, kind == "jacket"); ready_edges(faces, posed)
    faces, corner, posed, bones = turned(faces, corner, posed, bones, fat=spec.get("fat", 0.002), deep=0.016)
    meshes = [dict(name=name, faces=faces, uv=corner, bones=bones, **posed)]
    for n, g, f, t2, w2, where in parts:
        g = {s: body.posed(q, w2, s) for s, q in g.items()}; f, t2, finer = mh.subdivide(f, t2, len(w2)); meshes.append(dict(name=n, faces=f, uv=where(t2), bones=softer(finer(w2 @ body.share), f, 2), **{s: finer(q) for s, q in g.items()}))
    for n, g, f, t2, up in extra:
        if n != "cords": f, t2, finer = mh.subdivide(f, t2, len(up)); g = {s: finer(q) for s, q in g.items()}; up = finer(up)
        meshes.append(dict(name=n, faces=f, uv=t2, bones=up, **g))
    finish(body, name, meshes, hide, extras)

def coat(body, p, faces, arm, base, prof, cy, low, below, S):
    """A varsity jacket out of a long-sleeve shell: it lies on the shoulders, falls straight from the chest, puffs over a ribbed hem."""
    n = mh.normals(p, faces); z = base[:, 2]; m = marks(body, base, arm); t = m[:, 2]; end = np.percentile(t[arm > 0.5], 99.3); k = smooth01(arm, 0.3, 0.7); rib = RIB_SHARE * (z.max() - low)
    on = 0.021 - 0.010 * smooth01(z, S[0][2] - 0.03, S[0][2] + 0.03); c = end - 0.062
    sleeve = (0.017 + 0.006 * smooth01(t, c - 0.2, c - 0.03)) * (1 - smooth01(t, c - 0.022, c + 0.004)) + 0.005
    q = p + n * (on * (1 - k) + sleeve * k)[:, None]; r = around(q, cy)[1]; r0 = around(p, cy)[1]; full = np.maximum(r, prof * 0.985 + 0.021) + 0.007 * np.exp(-((z - low - rib - 0.035) / 0.03) ** 2)
    held = np.minimum(r0 + 0.017, prof + 0.012); want = held + (full - held) * smooth01(z, low + rib - 0.012, low + rib + 0.03); q = reach(q, cy, want, below)
    # behind, the cloth goes straight across the seat instead of into the middle of it
    x, back = np.abs(q[:, 0]), (arm < 0.3) & (z < low + rib + 0.12) & (q[:, 1] > cy); lev = np.linspace(z[back].min(), z[back].max(), 9); far = np.array([q[back & (np.abs(z - l) < 0.02) & (x < 0.13), 1].max() for l in lev])
    q[:, 1] += back * np.maximum(np.interp(z, lev, far) - 1.1 * x ** 2 - q[:, 1], 0) * (1 - smooth01(x, 0.07, 0.13))
    for side in (1, -1): # the ribbed cuff holds the wrist
        s = "l" if side > 0 else "r"; E, W = body.joint(f"joint-{s}-elbow"), body.joint(f"joint-{s}-hand"); ax = (W - E) / np.linalg.norm(W - E); ring = (arm > 0.5) & (t > c - 0.022) & (base[:, 0] * side > 0)
        mid = E + np.outer((q[ring] - E) @ ax, ax); q[ring] = mid + (q[ring] - mid) * (1 - 0.1 * smooth01(t[ring], c - 0.022, c + 0.004))[:, None]
    return q

def opened(faces, shapes, w, arm, base, neck, cy, low):
    """Cut the front down the middle and let the two sides hang apart."""
    n = len(w); mid = np.flatnonzero((np.abs(base[:, 0]) < 1e-4) & (base[:, 1] < cy) & (arm < 0.5)); twin = {v: n + i for i, v in enumerate(mid)}; fx = [np.mean([base[v][0] for v in f]) for f in faces] # the twins belong to the wearer's right side
    faces = [[twin.get(v, v) for v in f] if x < 0 else f for f, x in zip(faces, fx)]; ext = lambda a: np.concatenate([a, a[mid]]); z = ext(base)[:, 2]; sgn = np.sign(ext(base)[:, 0]); sgn[mid] = 1; sgn[n:] = -1; top = base[:, 2].max()
    armx = ext(arm); out = {}
    for s in shapes:
        p = ext(shapes[s]); h = np.interp(z, np.linspace(low, top, 30), np.array([np.abs(p[(armx < 0.3) & (np.abs(z - l) < 0.03), 0]).max() for l in np.linspace(low, top, 30)])); a = np.clip(np.abs(p[:, 0]) / h, 0, 1); k = (z - low) / (top - low)
        gap = np.interp(k, [0, 0.1, 0.45, 0.85, 1], [0.098, 0.1, 0.09, 0.066, 0.052]) * (h / 0.17 * 0.5 + 0.5); front = smooth01(-(p[:, 1] - cy), 0.0, 0.05) * (1 - smooth01(armx, 0.1, 0.4))
        x = gap + (h - gap) * a; q = p.copy(); q[:, 0] = sgn * (np.abs(p[:, 0]) * (1 - front) + np.maximum(np.abs(p[:, 0]), x) * front); q[:, 1] += (0.018 * (1 - a) ** 2 * smooth01(k, 0.5, 1.0) - 0.004 * (1 - a) ** 3 * (1 - smooth01(k, 0.2, 0.8))) * front; out[s] = q
    ring = list(neck); c = min((i for i, v in enumerate(ring) if v in twin), key=lambda i: base[ring[i]][1]); ring = ring[c:] + ring[:c]; first = ring[0]; left_first = base[ring[1]][0] > 0; ring = [first if left_first else twin[first]] + ring[1:] + [twin[first] if left_first else first]
    return faces, out, ext(w), armx, ext(base), np.array(ring)

def collar_stand(body, ring, shapes, w):
    """The ribbed collar of a varsity jacket: stands up behind the neck, runs out low at the front edges."""
    def rows(s, P, d, a):
        end = np.minimum(a, 1 - a); tall = 0.050 * (0.42 + 0.58 * smooth01(end, 0.0, 0.22)); up = np.array([0, 0, 1.0]); L = []; lean = 0.10 + 0.25 * smooth01(end, 0.1, 0.4)
        for h, o in ((-0.06, 0.0015), (0.2, 0.004), (0.45, 0.0055), (0.72, 0.0055), (0.95, 0.004), (1.0, 0.0), (0.95, -0.004), (0.6, -0.0035), (0.0, -0.004)): L.append(P + np.outer(tall * h, up) + d * (o - lean * tall * max(h, 0))[:, None])
        return L
    return band(ring, shapes, w, rows, False)
def collar_fold(body, neck, faces, shapes, w):
    """The polo's collar: a stand, folded over, with two points in front."""
    p = shapes["base"]; ring = list(neck); c = min(range(len(ring)), key=lambda i: p[ring[i]][1] + abs(p[ring[i]][0]) * 2); ring = ring[c:] + ring[:c] + [ring[c]]
    def rows(s, P, d, a):
        P = P.copy(); gap = 0.011; e = np.minimum(a, 1 - a); first = P[1][0] > 0; P[0, 0], P[-1, 0] = (gap, -gap) if first else (-gap, gap); up = np.array([0, 0, 1.0]); d = d.copy(); d[[0, -1]] = [0, -1, 0]; side = np.sign(P[:, :1]) * [1, 0, 0]
        point = np.exp(-(e / 0.055) ** 2); fall = 0.047 + 0.026 * point; t = tree(shapes[s], faces); L = [P + d * 0.001 - up * 0.002, P + up * 0.014 - d * 0.004, P + up * 0.027 - d * 0.007, P + up * 0.031 - d * 0.004, P + up * 0.028 + d * 0.003]
        for k in (0.3, 0.55, 0.8, 1.0): q = P + np.outer(0.026 - fall * k, up) + d * (0.006 + 0.024 * k + 0.012 * point * k)[:, None] + side * (0.020 * point * k)[:, None]; L.append(clearance(q, t, 0.004 + 0.002 * (1 - k)))
        L.append(clearance(L[-1] - 0.0, t, 0.0015)); return L
    return band(np.array(ring), shapes, w, rows, False)

def trousers(body, name):
    """Wide legs: the photo gives the width of each leg row by row, the body gives the waist."""
    info, spec = PIECES[name], PANTS[name]; faces, _, w, shapes = gather(body, "male_casualsuit04", "low"); faces, _, finer = mh.subdivide(faces, [[[0, 0]] * len(f) for f in faces], len(w)); w = finer(w); start = finer(shapes["base"])[:, 2]
    hi, lo = np.percentile(start, 99.5), start.min(); crotch = body.crotch + 0.005; v = np.where(start > crotch, (hi - start) / (hi - crotch) * info["crotch"], info["crotch"] + (crotch - start) / (crotch - lo) * (1 - info["crotch"])); v = np.clip(v, 0, 1); rows = np.linspace(0.01, 0.985, 40)
    side = None; out, floor = {}, body.floor
    for s in SHAPES:
        p = body.posed(finer(shapes[s]), w, s); J = body.joints(s); hip, knee, ankle = J[NUM["thigh.L"]], J[NUM["shin.L"]], J[NUM["foot.L"]]
        if side is None: side = np.where(p[:, 0] >= 0, 1.0, -1.0)
        hem = floor[s] + spec["hem"]; z = np.where(start < crotch, hem + (start - lo) / (crotch - lo) * (crotch - hem), start + 0.012 * smooth01(start, hi - 0.1, hi)); m = np.abs(p[:, 0]) * np.where(p[:, 0] * side >= 0, 1, -1)
        line = lambda i: np.interp(z, [ankle[2], knee[2], hip[2]], [ankle[i], knee[i], hip[i]]); grow = {"base": 1, "heavy": 1.1, "thin": 0.97}[s] * (1 if body.sex == "male" else 0.94) * spec["wide"]
        rx = np.interp(v, rows, info["leg"]) / 2 * grow; rx = np.where(v > 0.95, np.interp(0.95, rows, info["leg"]) / 2 * grow * spec.get("end", 1), rx); ry = rx * 0.93; ax, ay = line(0), line(1) + 0.012; ax = np.maximum(ax, rx * 0.93); k = 1 - smooth01(z, crotch - 0.19, crotch + 0.045)
        dx, dy = m - line(0), p[:, 1] - line(1); a = np.arctan2(dy, dx); angle = a if s == "base" else angle; e = 2.3; r = (np.abs(np.cos(a) / rx) ** e + np.abs(np.sin(a) / ry) ** e) ** (-1 / e); own = np.hypot(dx, dy); r = np.maximum(r, own + 0.004)
        q = np.column_stack([ax + r * np.cos(a), ay + r * np.sin(a), z]); up = np.column_stack([m, p[:, 1], z]); q = up + (q - up) * k[:, None]; hang = 1 - smooth01(z, crotch - 0.02, hi - 0.1)
        # folds: long soft ones down the leg, a few creases at the crotch and the knee, and the stack over the shoe
        drop = 1 - smooth01(z, hem, crotch); mm = np.column_stack([q[:, 0] + side * 7, q[:, 1], z]); fold = waves(mm, 11, 0.085, 0.9) * (0.0015 + 0.0065 * drop) * k; fold += waves(mm, 12, 0.05, 0.16) * 0.0022 * np.exp(-((z - crotch + 0.02) / 0.06) ** 2); fold += waves(mm, 13, 0.07, 0.12) * 0.0028 * np.exp(-((z - knee[2]) / 0.07) ** 2)
        st = spec["stack"]; h = (z - hem) / 0.17; fold += st * (np.sin(z * 2 * np.pi / 0.052 + 1.6 * np.sin(a + 0.6 * side) + 0.9 * np.sin(2 * a + side)) * (1 - smooth01(h, 0.35, 1)) * smooth01(h, 0.0, 0.12))
        q[:, 0] += np.cos(a) * fold * k; q[:, 1] += np.sin(a) * fold * k; q[:, 0] = np.where((z < crotch - 0.02) & (q[:, 0] < 0.004), 0.004 - (0.004 - q[:, 0]) * 0.35, q[:, 0])
        # in front the hem rides up on the shoe
        f = -(q[:, 1] - ankle[1]); shoe = floor[s] + np.clip(0.088 - 0.40 * np.maximum(f - 0.02, 0), 0, 0.09) * smooth01(0.058 - np.abs(q[:, 0] - ankle[0]), 0, 0.012) * (f > 0.0); rise = np.maximum(shoe + 0.006 - hem, 0)
        ring = z < hem + 0.012; 
        if ring.any():
            at = np.linspace(-np.pi, np.pi, 72, endpoint=False); lift = np.array([rise[ring & (side > 0)][np.abs(np.angle(np.exp(1j * (a[ring & (side > 0)] - x)))).argsort()[:3]].mean() for x in at])
            for _ in range(6): lift = (np.roll(lift, 1) + 2 * lift + np.roll(lift, -1)) / 4
            q[:, 2] += np.interp(a, at, lift, period=2 * np.pi) * np.exp(-((z - hem) / 0.085) ** 1.6) * k
        q[:, 0] *= side; near = body.posed_tree[s]; z = q[:, 2]
        hug = np.where(z > body.waist - 0.085, 0.0115, 0.0115 + (body.waist - 0.085 - z) * 0.55); q = clearance(q, near, 0.0035, np.where(k > 0.02, 1.0, hug)); out[s] = q
    base = out["base"]; hide = covered(body, out, faces, body.P); hide |= (body.P["base"][:, 2] < body.waist - 0.03) & (body.P["base"][:, 2] > body.floor["base"] + 0.13) & (mh.arm_share(body.b["weights"], body.b["bones"]) < 0.2)
    # the pattern: front or back, and how far from the middle (or the inside of the leg) to the side seam
    x, z = base[:, 0] * side, np.clip(v, 0, 1); lev = np.linspace(0, 1, 60); far = np.array([np.percentile(x[np.abs(v - l) < 0.02], 99.5) for l in lev]); close = np.array([np.percentile(x[np.abs(v - l) < 0.02], 0.5) for l in lev]); close = close * smooth01(lev, info["crotch"] - 0.02, info["crotch"] + 0.06); far, close = (np.convolve(np.pad(q, 2, mode="edge"), np.ones(5) / 5, "valid") for q in (far, close))
    F, C = np.interp(v, lev, far), np.interp(v, lev, close); t = np.clip((x - C) / (F - C), 0, 1); g = smooth01(v, info["crotch"], info["crotch"] + 0.1); t = (t * 0.45 + np.arcsin(t) / (np.pi / 2) * 0.55) * (1 - g) + (1 - np.abs(angle) / np.pi) * g # round the leg by angle, so the sides are not stretched
    n = mh.normals(base, faces); mid = np.array([base[f].mean(0) for f in faces]); vm = np.array([v[f].mean() for f in faces]); ankle, knee, hip = (body.joints("base")[NUM[k]] for k in ("foot.L", "shin.L", "thigh.L")); ly = np.interp(mid[:, 2], [ankle[2], knee[2], hip[2]], [ankle[1], knee[1], hip[1]]) + 0.012; corner = []
    for i, f in enumerate(faces):
        front = n[f].mean(0)[1] < 0 if vm[i] < info["crotch"] else mid[i][1] < ly[i]; s = side[f]
        corner.append([[(0.25 + 0.248 * tt * sg) if front else (0.75 - 0.248 * tt * sg), 1 - vv] for tt, sg, vv in zip(t[f], s, 0.004 + 0.992 * v[f])])
    bones = w @ body.share
    for U in "LR": bones[:, NUM["shin." + U]] += bones[:, NUM["foot." + U]] + bones[:, NUM["toe." + U]]; bones[:, NUM["foot." + U]] = bones[:, NUM["toe." + U]] = 0
    bones = softer(bones, faces, 8); ready_edges(faces, out); faces, corner, out, bones = turned(faces, corner, out, bones, fat=0.0026, deep=0.02)
    finish(body, name, [dict(name=name, faces=faces, uv=corner, bones=bones, **out)], hide, {})

def footwear(body, name):
    out = {}
    for s in SHAPES:
        P, J = body.P[s], body.joints(s); on = np.unique(np.concatenate(body.faces)); f = P[on]; f = f[(f[:, 0] > 0) & (f[:, 2] < body.floor[s] + 0.055)]
        p, faces, uv, toe, insole, n = shoes.pair(name, PIECES[name], f, J[NUM["foot.L"]], J[NUM["toe.L"]]); out[s] = p + [0, 0, body.floor[s]]
    w = np.zeros((len(toe), len(BONES)))
    for U, k in (("L", slice(0, n)), ("R", slice(n, None))): w[k, NUM["foot." + U]] = 1 - toe[k]; w[k, NUM["toe." + U]] = toe[k]
    hide = body.P["base"][:, 2] < body.floor["base"] + (0.075 if name != "shoe-high-top" else 0.11)
    finish(body, name, [dict(name=name, faces=faces, uv=uv, bones=w, **out)], hide, {"lift": insole})

def finish(body, name, meshes, hide, extras):
    meshes[0]["extras"] = {**{k: float(v) for k, v in extras.items()}, "hide": base64.b64encode(np.packbits(hide, bitorder="little").tobytes()).decode()}
    write(os.path.join(RAW, body.name), "g-" + name, meshes); print("  ", name, sum(len(m["faces"]) for m in meshes), "faces, hides", int(hide.sum()), flush=True)

TEE, LONG = "male_casualsuit04", "male_casualsuit02"
TOPS = {
    "round-tee": dict(asset=TEE, kind="tee", hang=0.45, drop=0.012), "polo": dict(asset=TEE, kind="tee", hang=0.55, drop=0.02, calm=True, neck=0.01), "crop-top": dict(asset=TEE, kind="crop", hem=0.075, rib=0.014), "basic-top": dict(asset=LONG, kind="tight", rib=0.012, fat=0.0012),
    "hoodie": dict(asset=LONG, kind="hoodie", fat=0.003), "varsity": dict(asset=LONG, kind="jacket", fat=0.004, drop=0.015), # one cut, three colours
}
# hem: how high above the ground of the bare foot; stack: how deep the folds over the shoe are
PANTS = {"jeans-wide-leg": dict(hem=0.004, wide=1.04, stack=0.0016), "jeans-baggy-wide-leg": dict(hem=0.0, wide=1.06, stack=0.0022), "jeans-baggy": dict(hem=0.012, wide=1.0, stack=0.0075, end=0.96), "melton-wide-leg": dict(hem=0.004, wide=1.05, stack=0.002)}
WOMEN = ("crop-top", "basic-top")

HEAD = {"male": ("short01", "eyelashes01"), "female": ("long01", "eyelashes01")}
def underwear(body, p):
    """How far inside plain underwear each bit of skin is, in metres: the site paints it on, so the body is never bare."""
    z, x = p[:, 2], np.abs(p[:, 0]); arm = mh.arm_share(body.b["weights"], body.b["bones"]); d = np.minimum(body.waist - 0.015 - z, z - (body.crotch - (0.085 if body.sex == "male" else 0.035)))
    if body.sex == "female":
        c = body.joint("joint-spine-2")[2] + 0.1; band = np.minimum(c + 0.045 + 0.03 * smooth01(x, 0.02, 0.11) - z, z - (c - 0.085)); strap = np.minimum(0.016 - np.abs(x - 0.088), z - c); d = np.maximum(d, np.maximum(band, strap))
    return np.where(arm > 0.35, -0.05, np.clip(d, -0.05, 0.05))
def person(body):
    b = body.b; out = os.path.join(RAW, body.name); scalp_hair, lashes = HEAD[body.sex]; only = lambda n, m: np.eye(len(BONES))[NUM[n]][None].repeat(m, 0)
    # how much hair lies over each bit of skin (1 = under it): the site shades the scalp with it, so hair never starts at a hard line
    h = mh.read_asset("hair", scalp_hair); near = tree(mh.fit(h, b["base"]), h["faces"]); scalp = np.zeros(len(b["base"])); nor = mh.normals(b["base"], body.faces); chin = b["base"][np.unique(np.concatenate(body.faces))][:, 2].max() - 0.2
    for i in np.unique(np.concatenate(body.faces)):
        p = b["base"][i]
        if p[2] > chin: scalp[i] = 1 if near.ray_cast(p, nor[i], 0.05)[0] else np.clip(1 - (near.find_nearest(p)[3] - 0.002) / 0.0085, 0, 1)
    write(out, "body", [dict(name="body", faces=body.faces, uv=body.uv, bones=b["weights"] @ body.share, extra={"_VID": np.arange(len(b["base"]), dtype=float), "_SCALP": scalp, "_BASE": underwear(body, b["base"])}, **body.P,
        extras={"bones": [n for n, _ in BONES], "parents": [p for _, p in BONES], "joints": {s: np.column_stack([j[:, 0], j[:, 2], -j[:, 1]]).round(5).tolist() for s, j in ((s, body.joints(s)) for s in SHAPES)}, "floor": {s: float(body.floor[s]) for s in SHAPES}})])
    # the eye is two shells: the white with the iris, and a clear cornea over it (its UVs sit in one corner of the picture)
    a = mh.read_asset("eyes", "high-poly"); fitted = {s: mh.fit(a, b[s]) for s in SHAPES}; clear = [min(t[0] for t in uv) > 0.87 and max(t[1] for t in uv) < 0.13 for uv in a["uv"]]
    write(out, "eyes", [dict(name=n, faces=[f for f, c in zip(a["faces"], clear) if c == on], uv=[t for t, c in zip(a["uv"], clear) if c == on], bones=only("head", len(a["bind"])), **fitted) for n, on in (("eyes", False), ("cornea", True))])
    a = mh.read_asset("eyelashes", lashes); write(out, "lashes", [dict(name="lashes", faces=a["faces"], uv=a["uv"], bones=mh.carry(a, b["weights"] @ body.share), **{s: mh.fit(a, b[s]) for s in SHAPES})])
    if body.sex == "male": p, faces, uv = hair.curls({s: b[s] for s in SHAPES}, nor, body.faces, scalp, body.eye["base"])
    else: p, faces, uv = {s: mh.fit(h, b[s]) for s in SHAPES}, h["faces"], h["uv"]
    write(out, "hair", [dict(name="hair", faces=faces, uv=uv, bones=only("head", len(p["base"])), **p)]); print("   person,", len(faces), "faces of hair", flush=True)

only = os.environ.get("ONLY", "").split(",") if os.environ.get("ONLY") else None; want = lambda n: not only or n in only
for name in BODIES:
    t = time.time(); body = Body(name); print("==", name, "waist", round(body.waist, 3), flush=True)
    if want("person"): person(body)
    for g in TOPS:
        if want(g) and (g not in WOMEN or body.sex == "female"): top(body, g)
    for g in PANTS:
        if want(g): trousers(body, g)
    for g in shoes.SPEC:
        if want(g): footwear(body, g)
    print("  ", round(time.time() - t), "s")
print("DONE")
