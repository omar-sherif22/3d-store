# The three pairs of shoes: a loft from heel to toe whose outline is read off the photos (pieces.json), standing under the body's own feet.
import numpy as np
smooth01 = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
# insole: how high the foot stands, in metres. sole: the part of the side that is sole, heel and toe. mouth: where the opening ends, as a share of the length. bulge: how far the sole stands out.
SPEC = {"shoe-white-low": dict(insole=0.020, sole=(0.026, 0.024), mouth=0.36, bulge=1.03), "shoe-high-top": dict(insole=0.021, sole=(0.026, 0.024), mouth=0.33, bulge=1.03), "shoe-chunky": dict(insole=0.034, sole=(0.052, 0.040), mouth=0.36, bulge=1.09)}
N, WALL, CAP = 56, 13, 7

def pair(name, info, foot, ankle, toe):
    """foot: skin of the left foot. Returns points, quads, uvs, how much each point belongs to the toes, and how far the sole reaches below the foot."""
    sp = SPEC[name]; d = np.array([toe[0] - ankle[0], toe[1] - ankle[1]]); d /= np.linalg.norm(d); side = np.array([-d[1], d[0]]); side *= np.sign(side[0]) # outwards, for the left foot
    q = foot[:, :2] - ankle[:2]; f, x = q @ d, q @ side; heel, tip = f.min() - 0.013, f.max() + 0.014; length = tip - heel; k = length / info["length"]; tall = info["height"] * k
    half = max(np.percentile(np.abs(x - np.median(x)), 99) + 0.004, info["height"] * k * 0.42 if name == "shoe-chunky" else 0); mid = (x.min() + x.max()) / 2
    u = np.r_[0.004, np.linspace(0.02, 0.98, N - 2) ** 1.0, 0.996]; at = np.linspace(0, 1, 64)
    top, low = np.array(info["top"][1:-1]), np.array(info["bottom"][1:-1]); pull = np.convolve(np.r_[[0] * 0, np.pad(top, 2, mode="edge")], np.ones(5) / 5, "valid"); top = np.interp(u, at[1:-1], pull) * k; low = np.interp(u, at[1:-1], low) * k
    mouth = sp["mouth"]; c = smooth01(u, mouth - 0.025, mouth + 0.035)
    # looked at from above: a round heel, a waist, the ball of the foot, a round toe that leans to the inside
    w = np.interp(u, [0, .1, .25, .42, .6, .7, .8, .9, 1], [.66, .68, .69, .76, .95, 1.0, .97, .84, .62]) * half
    w *= np.sqrt(np.clip(1 - ((0.075 - np.minimum(u, 0.075)) / 0.075) ** 2, 0.02, 1)) * np.sqrt(np.clip(1 - ((np.maximum(u, 0.86) - 0.86) / 0.142) ** 2.4, 0.01, 1))
    bend = mid + np.interp(u, [0, .3, .65, 1], [-.004, -.002, .001, -.009]); sole = np.interp(u, [0, 1], sp["sole"]) * k
    P, S = [], []
    for i in range(N):
        t, b = top[i], low[i]; body = max(t - b, 0.012); hs = min(sole[i] / body, 0.8); rim = np.interp(u[i], [0, .06, .2, mouth, .55, .8, 1], [.7, .72, .66, .62, .5, .42, .4]); ring = []
        for j in range(WALL): # up the wall
            h = j / (WALL - 1); z = b + body * h * (1 - 0.05 * c[i]); g = h if h > hs else 0
            wide = sp["bulge"] * (0.955 if j == 0 else 1.0) if h <= hs else 1 - (1 - rim) * ((h - hs) / (1 - hs)) ** 1.9
            ring.append((w[i] * wide, z, h))
        inner = 0.05 * k if u[i] < mouth else t
        for j in range(1, CAP + 1): # over the edge: across the tongue and laces, or down inside the opening
            a = j / CAP; over = (w[i] * rim * np.cos(a * np.pi / 2), b + body * (0.95 + 0.05 * np.sin(a * np.pi / 2)))
            down = (w[i] * rim * (0.86 if a < 0.75 else 0.86 * (1 - a) * 4), t + 0.003 * np.sin(min(a * 4, 1) * np.pi) - (t - min(0.045 * k, t - 0.01)) * smooth01(a, 0.12, 0.8))
            ring.append((over[0] * c[i] + down[0] * (1 - c[i]), over[1] * c[i] + down[1] * (1 - c[i]), 1 + a))
        full = [(r[0], r[1], r[2]) for r in ring] + [(-r[0], r[1], r[2]) for r in ring[-2::-1]]
        P += [np.r_[ankle[:2] + d * (heel + u[i] * length) + side * (bend[i] + r[0]), r[1]] for r in full]; S += [(u[i], r[0] / half, r[1], r[2]) for r in full]
    P, S = np.array(P), np.array(S); M = 2 * (WALL + CAP) - 1; quads = [[i * M + j, i * M + j + 1, (i + 1) * M + j + 1, (i + 1) * M + j] for i in range(N - 1) for j in range(M - 1)]
    quads += [[i * M + M - 1, i * M, (i + 1) * M, (i + 1) * M + M - 1] for i in range(N - 1)] # the sole
    n = len(P); P = np.r_[P, [P[:M].mean(0)], [P[(N - 1) * M:N * M].mean(0)]]; S = np.r_[S, [S[:M].mean(0)], [S[(N - 1) * M:N * M].mean(0)]]; quads += [[n, (j + 1) % M, j] for j in range(M)] + [[n + 1, (N - 1) * M + j, (N - 1) * M + (j + 1) % M] for j in range(M)]
    # each face looks its colours up in the photo that sees it best
    uv = []; Wf = info["height"] * 1.0
    for q in quads:
        a, b, c0 = P[q[0]], P[q[1]], P[q[2]]; nr = np.cross(b - a, c0 - a); nr /= max(np.linalg.norm(nr), 1e-9); s = S[q]; m = s.mean(0); sx, fy = abs(nr[:2] @ side), nr[:2] @ d
        z = np.clip(s[:, 2] / tall, 0.012, 0.985)
        if q[-1] >= n or (m[0] < 0.05 and m[3] <= 1.05) or m[0] > 0.955: uv.append([[(0.25 if m[0] > 0.5 else 0.75) + 0.225 * v[1], 0.5 * v2] for v, v2 in zip(s, z)])
        elif m[3] > 1.02 and m[0] > sp["mouth"] - 0.01 or (m[3] > 0.93 and m[0] > 0.6): uv.append([[0.25 + 0.225 * v[1], 0.5 * v2] for v, v2 in zip(s, z)])
        else: uv.append([[np.clip(v[0], 0.012, 0.988), 0.5 + 0.5 * min(v2, 0.97 * np.interp(v[0], at[1:-1], pull) * k / tall)] for v, v2 in zip(s, z)])
    share = smooth01(S[:, 0], 0.66, 0.78); P = P - [0, 0, sp["insole"]]
    R = P * [-1, 1, 1]; both = np.r_[P, R]; faces = quads + [[v + len(P) for v in q[::-1]] for q in quads]
    return both, faces, uv + [t[::-1] for t in uv], np.r_[share, share], sp["insole"], len(P)
