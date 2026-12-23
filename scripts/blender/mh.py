# Shared helpers for build_store.py: MakeHuman files as plain numbers. No Blender scene needed, only numpy.
# Axes are Blender's: x across (left is +), y depth (front is -), z up.
import os, numpy as np

DATA = os.path.join(os.environ["APPDATA"], "Blender Foundation", "Blender", "4.2", "extensions", ".user", "user_default", "mpfb", "data")

def read_asset(kind, name):
    """An .mhclo with its .obj: polygons, their UVs and how each vertex hangs on the body."""
    folder = os.path.join(DATA, kind, name)
    a = {"scale": {}, "bind": [], "w": [], "off": []}
    reading = False
    for line in open(os.path.join(folder, name + ".mhclo"), encoding="utf8", errors="replace"):
        w = line.split()
        if not w or w[0] == "#": continue
        if reading and w[0].isdigit():
            if len(w) == 1: a["bind"].append([int(w[0])] * 3); a["w"].append([1, 0, 0]); a["off"].append([0, 0, 0])
            else: a["bind"].append([int(v) for v in w[:3]]); a["w"].append([float(v) for v in w[3:6]]); d = [float(v) for v in w[6:9]]; a["off"].append([d[0], -d[2], d[1]])
            continue
        reading = w[0] == "verts" or (reading and w[0] != "delete_verts") # some files put a material line in between
        if w[0] in ("x_scale", "y_scale", "z_scale"): a["scale"][w[0][0]] = (int(w[1]), int(w[2]), float(w[3]))
        if w[0] == "obj_file": obj = w[1]
    vt, a["faces"], a["uv"] = [], [], []
    for line in open(os.path.join(folder, obj), encoding="utf8", errors="replace"):
        w = line.split()
        if not w: continue
        if w[0] == "vt": vt.append([float(w[1]), float(w[2])])
        elif w[0] == "f":
            c = [p.split("/") for p in w[1:]]
            if len(c) == 4 and c[3][0] == c[2][0]: c = c[:3]
            a["faces"].append([int(p[0]) - 1 for p in c]); a["uv"].append([vt[int(p[1]) - 1] if len(p) > 1 and p[1] else [0, 0] for p in c])
    for k in ("bind", "w", "off"): a[k] = np.array(a[k])
    return a

def fit(a, body):
    """Where the asset's vertices are on this body (the same sum MPFB does)."""
    axis = {"x": 0, "y": 2, "z": 1}
    size = np.ones(3)
    for k, (i, j, ref) in a["scale"].items(): size[axis[k]] = abs(body[i][axis[k]] - body[j][axis[k]]) / ref
    return (body[a["bind"]] * a["w"][:, :, None]).sum(1) + a["off"] * size

def carry(a, per_vertex):
    """Any per-vertex numbers of the body (skin weights), taken over by the asset."""
    w = np.abs(a["w"]); w = w / w.sum(1, keepdims=True)
    return (per_vertex[a["bind"]] * w[:, :, None]).sum(1)

def pieces(faces, n):
    up = np.arange(n)
    def root(x):
        while up[x] != x: up[x] = up[up[x]]; x = up[x]
        return x
    for f in faces:
        r = root(f[0])
        for v in f[1:]: up[root(v)] = r
    out = {}
    for i, f in enumerate(faces): out.setdefault(root(f[0]), []).append(i)
    return list(out.values())

def subdivide(faces, uv, n):
    """One Catmull-Clark step. Returns the new faces, their UVs and a function that smooths any per-vertex array the same way."""
    edges, efaces = {}, []
    for i, f in enumerate(faces):
        for a, b in zip(f, f[1:] + f[:1]):
            e = edges.setdefault((min(a, b), max(a, b)), len(edges))
            if e == len(efaces): efaces.append([])
            efaces[e].append(i)
    pairs, nf = np.array(list(edges)), len(faces)
    rim = np.array([len(f) != 2 for f in efaces])
    ef = np.array([[f[0], f[1] if len(f) > 1 else f[0]] for f in efaces])
    corner_f = np.concatenate([[i] * len(f) for i, f in enumerate(faces)]); corner_v = np.concatenate(faces); size = np.bincount(corner_f)
    nfaces, nuv, E = [], [], lambda a, b: n + nf + edges[(min(a, b), max(a, b))]
    for i, (f, t) in enumerate(zip(faces, uv)):
        t = np.asarray(t); mid = t.mean(0); k = len(f)
        for c in range(k):
            nfaces.append([f[c], E(f[c], f[(c + 1) % k]), n + i, E(f[c - 1], f[c])]); nuv.append([t[c], (t[c] + t[(c + 1) % k]) / 2, mid, (t[c - 1] + t[c]) / 2])
    deg_f, deg_e, on_rim = np.bincount(corner_v, minlength=n), np.bincount(pairs.ravel(), minlength=n), np.bincount(pairs[rim].ravel(), minlength=n)
    def smooth(p, plain=False): # plain: only the values in between, nothing rounded (for the numbers patterns are drawn from)
        p = np.asarray(p, float); p = p[:, None] if p.ndim == 1 else p
        fp = np.zeros((nf, p.shape[1])); np.add.at(fp, corner_f, p[corner_v]); fp /= size[:, None]
        mid = (p[pairs[:, 0]] + p[pairs[:, 1]]) / 2
        if plain: return np.concatenate([p, fp, mid])
        ep = np.where(rim[:, None], mid, (mid * 2 + fp[ef[:, 0]] + fp[ef[:, 1]]) / 4)
        F, R, S = np.zeros_like(p), np.zeros_like(p), np.zeros_like(p)
        np.add.at(F, corner_v, fp[corner_f])
        for c in (0, 1): np.add.at(R, pairs[:, c], mid); np.add.at(S, pairs[rim, c], p[pairs[rim, 1 - c]])
        k = np.maximum(deg_e, 1)[:, None]
        inner = (F / np.maximum(deg_f, 1)[:, None] + 2 * R / k + (k - 3) * p) / k
        edge = np.where((on_rim == 2)[:, None], p * 0.75 + S * 0.125, p)
        return np.concatenate([np.where((on_rim > 0)[:, None], edge, np.where((deg_e > 2)[:, None], inner, p)), fp, ep])
    return nfaces, nuv, smooth

def normals(p, faces):
    n = np.zeros_like(p)
    quads = np.array([f if len(f) == 4 else f + [f[2]] for f in faces])
    c = np.cross(p[quads[:, 2]] - p[quads[:, 0]], p[quads[:, 3]] - p[quads[:, 1]]) if len(quads) else 0
    tri = np.array([len(f) == 3 for f in faces])
    if tri.any(): c[tri] = np.cross(p[quads[tri, 1]] - p[quads[tri, 0]], p[quads[tri, 2]] - p[quads[tri, 0]])
    for k in range(4): np.add.at(n, quads[:, k], c)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)

def loops(faces):
    """The open edges of a mesh, as rings of vertices in order."""
    seen = {}
    for f in faces:
        for a, b in zip(f, f[1:] + f[:1]): seen[(a, b)] = 1
    nxt = {b: a for a, b in seen if (b, a) not in seen}
    out = []
    while nxt:
        first, v = next(iter(nxt.items())); ring = [first]; del nxt[first]
        while v != first and v in nxt: ring.append(v); v = nxt.pop(v)
        out.append(ring)
    return out

# ----- the relaxed pose -----
def turn(a, b, amount=1.0):
    """The rotation that takes direction a to direction b, or part of the way."""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    axis = np.cross(a, b); s = np.linalg.norm(axis)
    return spin(axis / s, np.arctan2(s, a @ b) * amount) if s > 1e-9 else np.eye(3)
def spin(axis, angle):
    x, y, z = axis; K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + np.sin(angle) * K + (1 - np.cos(angle)) * K @ K

def pose_of(b, shape, out_deg, feet):
    """Bone -> (rotation, move) that lowers the arms, bends the elbows a little, curls the fingers and brings the feet together. `out_deg`: how far the upper arm stands off, `feet`: how far each ankle is from the middle."""
    p, J = b[shape], {n: b[shape][v].mean(0) for n, v in zip(b["joint_names"], b["joint_verts"])}
    about = lambda R, at: (R, at - R @ at)
    mul = lambda A, B: (A[0] @ B[0], A[0] @ B[1] + A[1])
    at = lambda T, x: T[0] @ x + T[1]
    bones = {}
    for s, side in (("l", 1), ("r", -1)):
        S, E, W = (J[f"joint-{s}-{n}"] for n in ("shoulder", "elbow", "hand"))
        a, lean = np.radians(out_deg), np.radians(3)
        want = np.array([side * np.sin(a), np.sin(lean), -np.cos(a)])
        up, half = about(turn(E - S, want), S), about(turn(E - S, want, 0.5), S)
        b2, fwd = np.radians(max(out_deg - 7, 2)), np.radians(13)
        fore_dir = np.array([side * np.sin(b2), -np.sin(fwd), -np.cos(b2)])
        E2, W2 = at(up, E), at(up, W)
        fore, elbow = mul(about(turn(W2 - E2, fore_dir), E2), up), mul(about(turn(W2 - E2, fore_dir, 0.5), E2), up)
        U = s.upper()
        for n, T in (("shoulder-helper", half), ("upper_arm", up), ("elbow-helper", elbow), ("forearm", fore), ("hand", fore), ("palm", fore)): bones[f"DEF-{n}.{U}"] = T
        bones[f"palm.{U}"] = fore
        across = at(fore, J[f"joint-{s}-finger-5-1"]) - at(fore, J[f"joint-{s}-finger-2-1"])
        point = lambda f: at(fore, J[f"joint-{s}-finger-{f}-2"]) - at(fore, J[f"joint-{s}-finger-{f}-1"])
        for f, name, bend in ((1, "thumb", (4, 8, 10)), (2, "f_index", (10, 16, 10)), (3, "f_middle", (13, 19, 12)), (4, "f_ring", (16, 22, 13)), (5, "f_pinky", (18, 22, 13))):
            T = fore if f == 3 else mul(about(turn(point(f), point(3), 0.3 if f == 1 else 0.7), at(fore, J[f"joint-{s}-finger-{f}-1"])), fore) # a hand at rest does not spread its fingers
            for k in range(3):
                root, tip = at(T, J[f"joint-{s}-finger-{f}-{k + 1}"]), at(T, J[f"joint-{s}-finger-{f}-{k + 2}"])
                axis = across - (across @ (tip - root)) * (tip - root) / ((tip - root) @ (tip - root)); axis /= np.linalg.norm(axis)
                R = spin(axis, np.radians(bend[k]))
                if ((R @ (tip - root)) - (tip - root))[0] * side > 0: R = R.T # curl towards the thigh
                T = mul(about(R, root), T); bones[f"DEF-{name}.0{k + 1}.{U}"] = T
    for s, side in (("l", 1), ("r", -1)): # the whole leg swings in at the hip; the foot stays flat
        H, A = J[f"joint-{s}-upper-leg"], J[f"joint-{s}-ankle"]; d = A - H; x = side * feet - H[0]; want = np.array([x, d[1], -np.sqrt(d @ d - x * x - d[1] ** 2)])
        leg, half = about(turn(d, want), H), about(turn(d, want, 0.5), H); foot = (np.eye(3), at(leg, A) - A); U = s.upper()
        for n in ("thigh", "knee-helper", "shin"): bones[f"DEF-{n}.{U}"] = leg
        for n in (f"pelvis-helper.{U}", f"pelvis-helper.front.{U}"): bones[f"DEF-{n}"] = half
        for n in ("foot", "toe"): bones[f"DEF-{n}.{U}"] = foot
    return bones

def bend(p, weights, names, bones):
    """Skin the points with those bones; everything that is not an arm stays where it is."""
    total = np.maximum(weights.sum(1), 1e-6); out = np.zeros_like(p); used = np.zeros(len(p))
    for i, n in enumerate(names):
        T = bones.get(n)
        if T is None and "." in n: # DEF-upper_arm.L.001, DEF-palm.02.L
            base = n.replace(".001", ""); U = base[-1]
            T = bones.get(base) or (bones[f"palm.{U}"] if "palm" in base else None)
        if T is None or not weights[:, i].any(): continue
        w = weights[:, i] / total; out += (p @ T[0].T + T[1]) * w[:, None]; used += w
    return out + p * (1 - used)[:, None]
def arm_share(weights, names):
    on = np.array([any(k in n for k in ("upper_arm", "forearm", "elbow", "hand", "palm", "f_", "thumb")) for n in names])
    return weights[:, on].sum(1) / np.maximum(weights.sum(1), 1e-6)

def relax(p, faces, share, times):
    """Move each point towards the middle of its neighbours, by its own share, a few times. Open edges stay where they are, so a buttoned front does not pull apart."""
    share = share.copy(); share[[v for ring in loops(faces) for v in ring]] = 0
    e = np.array(sorted({(min(a, b), max(a, b)) for f in faces for a, b in zip(f, f[1:] + f[:1])})); n = np.bincount(e.ravel(), minlength=len(p))[:, None]
    for _ in range(times):
        s = np.zeros_like(p); np.add.at(s, e[:, 0], p[e[:, 1]]); np.add.at(s, e[:, 1], p[e[:, 0]]); p = p + (s / np.maximum(n, 1) - p) * (share * 0.6)[:, None]
    return p
