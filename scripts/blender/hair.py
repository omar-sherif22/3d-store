# His hair: short loose curls on top, cropped at the sides, like the portrait. Every lock is two crossed ribbons that wind once or twice; the strands are a picture (build-models.mjs draws it).
import numpy as np
smooth01 = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)

def scatter(p, faces, keep, gap, rng):
    """Points spread evenly over some faces: (face, place)."""
    f = np.array([q[:3] for q in faces if keep[q].all()] + [[q[0], q[2], q[3]] for q in faces if len(q) == 4 and keep[q].all()]); a, b, c = (p[f[:, i]] for i in range(3)); area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    n = int(area.sum() / gap ** 2 * 6); pick = rng.choice(len(f), n, p=area / area.sum()); r = np.sqrt(rng.random(n)); s = rng.random(n); w = np.column_stack([1 - r, r * (1 - s), r * s]); at = (p[f[pick]] * w[:, :, None]).sum(1); out = []; taken = np.full((n, 3), 9.0)
    for i in range(n):
        if ((taken[:len(out)] - at[i]) ** 2).sum(1).min(initial=9) > gap * gap: taken[len(out)] = at[i]; out.append(i)
    return f[pick[out]], w[out]

def curls(shapes, normals, faces, scalp, eye):
    """shapes: name -> body points. scalp: 1 where hair grows. Returns points per shape, quads and uvs (4 strips side by side in the picture: three locks, one of cropped hair)."""
    rng = np.random.default_rng(11); base = shapes["base"]; grown = scalp > 0.55; roots, quads, uvs, anchors = [], [], [], []; count = 0
    top = base[grown][:, 2].max(); mid = np.array([0, (base[grown][:, 1].min() + base[grown][:, 1].max()) / 2, eye[2] + 0.02])
    def ribbon(line, wide, width, strip, anchor):
        nonlocal count
        m = len(line); taper = np.interp(np.linspace(0, 1, m), [0, 0.15, 0.7, 1], [0.75, 1, 0.95, 0.45])[:, None] * width / 2; bow = unit(np.cross(np.gradient(line, axis=0), wide)) * width * 0.16
        roots.append(np.concatenate([line - wide * taper, line + bow * taper / (width / 2), line + wide * taper])); anchors.append(np.repeat([anchor], 3 * m, 0)); v = np.linspace(0.99, 0.01, m)
        for i in range(m - 1):
            for j in (0, 1): quads.append([count + j * m + i, count + (j + 1) * m + i, count + (j + 1) * m + i + 1, count + j * m + i + 1]); a, b = strip * 0.25 + 0.01 + j * 0.115, strip * 0.25 + 0.01 + (j + 1) * 0.115; uvs.append([[a, v[i]], [b, v[i]], [b, v[i + 1]], [a, v[i + 1]]])
        count += 3 * m
    height = lambda q: smooth01(q[2], eye[2] + 0.055, eye[2] + 0.095) # 0 at the cropped sides, 1 on top
    f, w = scatter(base, faces, grown, 0.0058, rng)
    for tri, k in zip(f, w): # the cropped layer: flat little cards that follow the head downwards and back
        r, n = k @ base[tri], unit(k @ normals[tri]); d = unit(np.array([0, 0.35, -1.0]) - n * (np.array([0, 0.35, -1.0]) @ n) + rng.normal(0, 0.45, 3)); d = unit(d - n * (d @ n)); long = rng.uniform(0.013, 0.021) + 0.006 * height(r); t = np.linspace(0, 1, 4)[:, None]
        ribbon(r - n * 0.0012 + d * (t - 0.25) * long + n * rng.uniform(0.0028, 0.0052) * np.sin(t * 2.5), unit(np.cross(d, n) + n * rng.normal(0, 0.35)), rng.uniform(0.007, 0.012), 3, tri)
    f, w = scatter(base, faces, grown & (base[:, 2] > eye[2] + 0.048), 0.0088, rng)
    for tri, k in zip(f, w): # the curls
        r, n = k @ base[tri], unit(k @ normals[tri]); h = height(r); out = unit(r - mid); long = (0.016 + 0.030 * h) * rng.uniform(0.85, 1.15); t = np.linspace(0, 1, 13)
        front = smooth01(-(r[1] - mid[1]), 0.02, 0.08); flow = np.array([np.sign(r[0] + rng.normal(0, 0.03)) * 0.5, -0.9 * front + 0.5 * (1 - front), 0.1]) + rng.normal(0, 0.55, 3); flow = unit(flow - n * (flow @ n)); side = np.cross(n, flow)
        rise = (0.006 + 0.016 * h) * np.sin(np.clip(t * 1.25, 0, 1) * np.pi / 2 * 1.35) # up, over, and down again at the tip
        core = r - n * 0.002 + np.outer(rise, unit(n + out)) + np.outer(t * long * 0.62, flow); wind = rng.uniform(1.0, 1.6) * rng.choice([-1, 1]); a = rng.uniform(0, 6.28) + wind * 2 * np.pi * t; radius = (0.0028 + 0.0040 * h) * smooth01(t, 0.0, 0.35)
        line = core + np.outer(radius * np.cos(a), n) + np.outer(radius * np.sin(a), side); tan = unit(np.gradient(line, axis=0)); one = unit(np.cross(tan, np.outer(np.cos(a), n) + np.outer(np.sin(a), side))); strip = int(rng.integers(0, 3)); width = 0.0072 + 0.0035 * h
        ribbon(line, one, width, strip, tri); ribbon(line, unit(np.cross(tan, one)), width * 0.8, (strip + 1) % 3, tri)
    p, tri = np.concatenate(roots), np.concatenate(anchors); move = {s: (q[tri] - base[tri]).mean(1) for s, q in shapes.items()}
    return {s: p + move[s] for s in shapes}, quads, uvs
