# Pictures of the pieces -> flat pattern sheets for the 3D clothes: uv run --with numpy --with opencv-python-headless python scripts/blender/pictures.py [id ...]
# Trousers and shoes are cut out of the photos. Plain tops take their colours from the photos; seams, ribs, stripes, snaps and pockets are redrawn where the photos have them, so they stay sharp.
# Writes public/looks/<id>.webp and scripts/blender/pieces.json (how wide each trouser leg is, row by row, in metres).
import cv2, json, os, sys, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); SRC = os.path.expanduser("~/Downloads/clothes/"); OUT = os.path.join(HERE, "../../public/looks/")
rng = np.random.default_rng(7)
def load(f): return cv2.imread(SRC + "ready/" + f, cv2.IMREAD_UNCHANGED)
def save(name, img, q=88): cv2.imwrite(OUT + name + ".webp", np.clip(img, 0, 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, q]); print(name, os.path.getsize(OUT + name + ".webp") // 1024, "KB")
def noise(h, w, sx, sy, seed=0):
    n = np.random.default_rng(seed).normal(size=(h, w)).astype(np.float32); n = cv2.GaussianBlur(n, (0, 0), sigmaX=sx, sigmaY=sy); return n / n.std()

# ---------- trousers ----------
PANTS = {"jeans-wide-leg": ("01", 1.04, 1.02), "jeans-baggy-wide-leg": ("02", 1.04, 1.1), "jeans-baggy": ("03", 1.06, 1.06), "melton-wide-leg": ("04", 1.04, 1.02)} # file, length in metres, how much of the width is kept
W, H = 1024, 1408 # front on the left half, back on the right half; in each half the wearer's right leg comes first
def legs(im):
    """Row by row: left edge, inner edges and right edge. Above the gap both legs meet on the middle line."""
    a = im[..., 3] > 128; h, w = a.shape; L, R = np.zeros(h), np.zeros(h); I0, I1 = np.zeros(h), np.zeros(h); gap = np.zeros(h, bool)
    for y in range(h):
        on = np.flatnonzero(a[y]);
        if len(on) < 8: L[y], R[y] = np.nan, np.nan; continue
        L[y], R[y] = on[0], on[-1]; mid = (L[y] + R[y]) / 2; hole = [x for x in np.flatnonzero(~a[y]) if L[y] < x < R[y] and abs(x - mid) < w * .16]
        if len(hole) > 1: gap[y] = True; I0[y], I1[y] = hole[0], hole[-1]
    ok = ~np.isnan(L); ys = np.arange(h); L, R = np.interp(ys, ys[ok], L[ok]), np.interp(ys, ys[ok], R[ok])
    start = next(y for y in range(h) if gap[y] and gap[y:y + 12].mean() > .8); mid = (I0[start] + I1[start]) / 2; top = (L[4] + R[4]) / 2
    line = np.interp(ys, [0, start], [top, mid]); g = gap & (ys >= start); I0 = np.where(ys < start, line, np.interp(ys, ys[g], I0[g])); I1 = np.where(ys < start, line, np.interp(ys, ys[g], I1[g]))
    s = lambda v: cv2.GaussianBlur(np.float32(v)[:, None], (0, 0), sigmaX=1, sigmaY=5)[:, 0]
    return s(L), s(I0), s(I1), s(R), start / h
def trousers(name):
    file, length, keep = PANTS[name]; sheet = np.zeros((H, W, 3), np.float32); info = {}
    for k, side in enumerate(("front", "back")):
        im = load(f"{file}-{name}-{side}.png"); h = im.shape[0]; L, I0, I1, R, start = legs(im)
        # colours flow outwards past the edge, so no backdrop gets in
        rgb = im[..., :3].astype(np.float32); solid = cv2.erode((im[..., 3] > 250).astype(np.uint8), np.ones((5, 5))); far = cv2.distanceTransform(1 - solid, cv2.DIST_L2, 5)
        rgb = cv2.inpaint(rgb.astype(np.uint8), ((1 - solid) * (far < 14)).astype(np.uint8), 3, cv2.INPAINT_TELEA)
        big = cv2.resize(rgb, None, fx=4, fy=4, interpolation=cv2.INTER_LANCZOS4); big = cv2.addWeighted(big, 1.5, cv2.GaussianBlur(big, (0, 0), 3), -.5, 0)
        y = (np.arange(H) + .5) / H * (h - 5) + 1.5; half = W // 4; t = (np.arange(half) + .5) / half
        on = im[..., 3] > 200; cols = np.arange(im.shape[1]); some = on.any(0); edge = lambda e: cv2.GaussianBlur(np.interp(cols, cols[some], e[some]).astype(np.float32)[None], (0, 0), 1.5)[0]; first, last = edge(on.argmax(0)), edge(h - 1 - on[::-1].argmax(0)) # the waistband and the hems are curved in the photo
        ease = lambda t: t * t * (3 - 2 * t); up, down = 1 - ease(np.clip((y / h) / .1, 0, 1)), ease(np.clip((y / h - .84) / .15, 0, 1))
        for leg in (0, 1): # in the front photo the wearer's right leg is on the left; seen from behind it is on the right
            a, b = (I0, L) if leg == 0 else (I1, R); ai, bi = np.interp(y, np.arange(h), a), np.interp(y, np.arange(h), b)
            soft = .085 * ease(np.clip((y / h - start + .13) / .1, 0, 1)); x = ai[:, None] + (bi - ai)[:, None] * (soft[:, None] + t[None] * (.925 - soft[:, None]))
            yy = y[:, None] + up[:, None] * (np.interp(x, cols, first) + 1 + (side == "front") * .02 * h * (1 - t[None] ** 2)) - down[:, None] * (h - 1 - np.interp(x, cols, last) + 4)
            part = cv2.remap(big, np.float32(x * 4 + 1.5), np.float32(yy * 4 + 1.5), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
            right = (leg == 0) == (side == "front"); col = k * W // 2 + (0 if right else half)
            sheet[:, col:col + half] = part[:, ::-1] if right else part
        if side == "front": info = {"length": length, "crotch": float(start), "outer": [], "leg": []}; rows = np.linspace(.01, .985, 40) * h; px = length / h
        for v, key in ((((R - L) / 2), "outer"), (((I0 - L) + (R - I1)) / 2, "leg")): info[key].append(np.interp(rows, np.arange(h), v) * px * keep)
    info["outer"], info["leg"] = ([round(float(x), 4) for x in np.mean(info[k], 0)] for k in ("outer", "leg"))
    # the studio shadow at the edges of each leg is taken out; the washes stay
    for c in range(4):
        q = sheet[:, c * W // 4:(c + 1) * W // 4]; m = cv2.GaussianBlur(np.median(q[H // 3:], (0, 2)).astype(np.float32)[None], (0, 0), 9)[0]; q *= 1 + (np.clip(np.percentile(m, 60) / m, .9, 1.45) - 1)[None, :, None] * np.clip((np.arange(H) / H - .22) / .16, 0, 1)[:, None, None]
    # front and back have the same colour where they are sewn together: at the side seams, and at the inside of the leg
    low = cv2.GaussianBlur(sheet, (0, 0), sigmaX=8, sigmaY=22); wide = W // 11; fall = (1 - np.arange(wide) / wide) ** 2; fall = (fall * (3 - 2 * fall))[None, :, None]; below = np.clip((np.arange(H) / H - info["crotch"]) / .08, 0, 1)[:, None, None]
    for (a, da), (b, db), share in (((0, 1), (W - 1, -1), 1), ((W // 2 - 1, -1), (W // 2, 1), 1), ((W // 4 - 1, -1), (W * 3 // 4, 1), below), ((W // 4, 1), (W * 3 // 4 - 1, -1), below)):
        both = (low[:, a] + low[:, b]) / 2
        for e, d in ((a, da), (b, db)): sheet[:, e + d * np.arange(wide)] *= 1 + ((both / np.maximum(low[:, e], 1))[:, None] - 1) * fall * share
    # the weave, which a photo this size cannot hold
    if "melton" in name: sheet = sheet * .45 + sheet.mean(2, keepdims=True) * .55; sheet *= 1 + .035 * noise(H, W, 1.2, .7, 1)[..., None] + .02 * noise(H, W, .5, .5, 2)[..., None]
    else: X, Y = np.meshgrid(np.arange(W), np.arange(H)); sheet *= 1 + (.03 * noise(H, W, .5, 1.6, 3) + .015 * np.sin((X + Y * .9) * 2.1) + .02 * noise(H, W, .5, .5, 4))[..., None]
    save(name, sheet, 84); return info

# ---------- tops ----------
# One sheet for every top, S x S: front (x 0-.5, y 0-.6), back (.5-1, 0-.6), a sleeve all the way round (0-.5, .62-1, shoulder at the top), ribs (.52-.74, .62-1: along the band, across it) and plain cloth (.76-1).
S = 1536
def colour(f, box):
    im = load(f); h, w = im.shape[:2]; x0, y0, x1, y1 = box; p = im[int(y0 * h):int(y1 * h), int(x0 * w):int(x1 * w)]; p = p[p[..., 3] > 250][:, :3].astype(np.float32); return np.median(p, 0)
def lift(c, floor): # black cloth in a photo is almost 0: it needs a little left for the light to work on
    c = np.float32(c); return c if c.max() >= floor else c * floor / max(c.max(), 1)
def knit(h, w, seed=0): return 1 + .014 * noise(h, w, .6, 1.0, seed) + .003 * noise(h, w, 30, 60, seed + 1)
def wool(h, w, seed=0): return 1 + .075 * noise(h, w, .9, .9, seed) + .05 * noise(h, w, 2.4, 1.6, seed + 1) + .03 * noise(h, w, 20, 20, seed + 2)
def leather(h, w, seed=0): return 1 + .02 * noise(h, w, 1.1, 1.1, seed) + .03 * noise(h, w, 26, 40, seed + 1)
def ribs(a, across, count, deep=.2): # darker furrows: `across` runs from 0 to 1 along the band
    a *= (1 - deep * (.5 - .5 * np.cos(across * count * 2 * np.pi)))[..., None]
class Sheet:
    def __init__(self, base, cloth=knit): self.a = np.ones((S, S, 3), np.float32) * np.float32(base) * cloth(S, S, 5)[..., None]
    def part(self, x0, y0, x1, y1): return self.a[int(y0 * S):int(y1 * S), int(x0 * S):int(x1 * S)]
    def front(self): return self.part(0, 0, .5, .6)
    def back(self): return self.part(.5, 0, 1, .6)
    def sleeve(self): return self.part(0, .62, .5, 1)
    def rib(self): return self.part(.52, .62, .74, 1)
def seam(p, y, k=.72, stitches=True, off=5): # a line across, with stitches beside it
    cv2.line(p, (0, y), (p.shape[1], y), tuple(float(v) for v in p[y % p.shape[0]].mean(0) * k), 2, cv2.LINE_AA)
    if stitches:
        for x in range(0, p.shape[1], 9): p[y - off - 1:y - off + 1, x:x + 6] *= .8
def tee(name, base, hem=True):
    s = Sheet(base)
    for p in (s.front(), s.back()): h = p.shape[0]; seam(p, h - 30, .86, off=-3)
    p = s.sleeve(); seam(p, p.shape[0] - 38, .86, off=-3)
    r = s.rib(); ribs(r, np.repeat(np.linspace(0, 1, r.shape[1])[None], r.shape[0], 0), 46, .16)
    return s
def snap(p, x, y, r, c):
    c = np.float32(c); cv2.circle(p, (x + 1, y + 2), r + 1, tuple(map(float, c * .25)), -1, cv2.LINE_AA); cv2.circle(p, (x, y), r, tuple(map(float, c)), -1, cv2.LINE_AA)
    cv2.circle(p, (x, y), max(r - 3, 2), tuple(map(float, c * .72)), 1, cv2.LINE_AA); cv2.circle(p, (x - r // 3, y - r // 3), max(r // 4, 1), tuple(map(float, np.minimum(c * 2.2 + 25, 255))), -1, cv2.LINE_AA)
RIB, CUFF, YOKE = .088, .105, .075 # share of the body's and the sleeve's length that is ribbed (build_store.py shapes it there)
def varsity(name, file, stripes, pocket):
    f = f"{file}-{name}-back.png"; body = lift(colour(f, (.35, .3, .65, .7)), 44); arm = lift(colour(f, (.04, .55, .13, .72)), 46); cream = np.float32(stripes[1])
    s = Sheet(body, wool); r0 = lambda p, share: int(p.shape[0] * (1 - share)); knitc = body * .92
    q = s.sleeve(); q[:] = arm * leather(*q.shape[:2], 11)[..., None]
    for x in (.25,): c = int(q.shape[1] * x); q[:, c - 1:c + 1] *= .7; q[:, c + 5:c + 6] *= .85 # the seam down the back of the sleeve
    y = int(q.shape[0] * YOKE); q[:y] = body * wool(y, q.shape[1], 23)[..., None]; q[y - 2:y + 1] *= .5 # above the seam it is still the body
    def band(p, y0, lines, count):
        b = p[y0:]; h, w = b.shape[:2]; b[:] = knitc
        for a, z in lines: b[int(h * a):int(h * z)] = cream
        ribs(b, np.repeat(np.linspace(0, 1, w)[None], h, 0), count, .3); p[max(y0 - 3, 0):y0 + 2] *= .5
    band(q, r0(q, CUFF), stripes[0], 34)
    for p in (s.front(), s.back()): band(p, r0(p, RIB), stripes[0], 74)
    p = s.front(); h, w = p.shape[:2]; y0 = r0(p, RIB); m = w // 2
    patch = int(w * .085); p[y0 - 2:, m - patch:m + patch] = (body * wool(h, w, 21)[..., None])[y0 - 2:, m - patch:m + patch] # the hem's front ends are wool, not rib
    for x in (m - patch, m + patch): p[y0:, x - 1:x + 1] *= .55
    for sgn in (-1, 1): # the pockets lean: low end near the side seam
        a, b = (m + sgn * int(w * .245), int(h * .575)), (m + sgn * int(w * .305), int(h * .775)); a, b = np.array(a), np.array(b)
        n = np.array([-(b - a)[1], (b - a)[0]]) / np.linalg.norm(b - a); quad = np.array([a - n * 5, b - n * 5, b + n * 5, a + n * 5]).astype(np.int32)
        cv2.fillPoly(p, [quad + [2, 3]], tuple(map(float, body * .35)), cv2.LINE_AA); cv2.fillPoly(p, [quad], tuple(map(float, np.float32(pocket))), cv2.LINE_AA); cv2.line(p, a.tolist(), b.tolist(), tuple(map(float, np.float32(pocket) * .55)), 1, cv2.LINE_AA)
        e = m + sgn * int(w * .042); p[:, e:e + 1] *= .6 # stitching down the front edge
        for i in range(7): snap(p, m + sgn * int(w * .02), int(h * (.1 + .135 * i)) if i < 6 else int(h * .955), 7, body * (1.25 if sgn < 0 else .8) + 12)
    r = s.rib(); h, w = r.shape[:2]; r[:] = knitc # the collar: the far edge is the bottom of the picture
    for a, z in stripes[2]: r[int(h * a):int(h * z)] = cream
    ribs(r, np.repeat(np.linspace(0, 1, w)[None], h, 0), 60, .3)
    save(name, s.a)
def polo():
    base = lift(colour("07-polo-back.png", (.35, .3, .65, .7)), 46); s = tee("polo", base); X, Y = np.meshgrid(np.arange(S), np.arange(S)); s.a *= (1 + .07 * np.sin(X * 1.05) * np.sin(Y * 1.05))[..., None] # pique
    p = s.sleeve(); y = int(p.shape[0] * .9); p[y - 2:y + 2] *= .6; ribs(p[y:], np.repeat(np.linspace(0, 1, p.shape[1])[None], p.shape[0] - y, 0), 50, .16)
    p = s.front(); h, w = p.shape[:2]; m = w // 2; half, low = int(w * .034), int(h * .285)
    p[:low, m - half:m + half] *= 1.1; cv2.rectangle(p, (m - half, -5), (m + half, low), tuple(map(float, base * .5)), 2, cv2.LINE_AA); cv2.line(p, (m - half, low - 14), (m + half, low - 14), tuple(map(float, base * .6)), 1, cv2.LINE_AA)
    for i in range(2): snap(p, m, int(h * (.135 + .085 * i)), 8, base * 1.5 + 14)
    r = s.rib(); r *= .94; save("polo", s.a)
def hoodie():
    base = lift(colour("05-hoodie-back.png", (.35, .5, .65, .8)), 30); s = Sheet(base); s.a *= (1 + .05 * noise(S, S, .8, .8, 31))[..., None]
    for p, share, n in ((s.front(), .095, 74), (s.back(), .095, 74), (s.sleeve(), .1, 34)):
        y = int(p.shape[0] * (1 - share)); ribs(p[y:], np.repeat(np.linspace(0, 1, p.shape[1])[None], p.shape[0] - y, 0), n, .38); p[y - 2:y + 1] *= .5
    p = s.part(.76, .62, 1, .81); h, w = p.shape[:2]; cv2.rectangle(p, (7, 7), (w - 8, h - 8), tuple(map(float, base * .55)), 2, cv2.LINE_AA) # the pocket's stitching
    save("hoodie", s.a)

# ---------- shoes ----------
# Side view stretched over the side of the shoe (top half of the sheet), front view over the laces and toe (bottom left), back view over the heel (bottom right).
SHOES = {"shoe-white-low": ("13", .11), "shoe-high-top": ("14", .15), "shoe-chunky": ("15", .13)}
def shoe(name):
    file, tall = SHOES[name]; N = 1024; sheet = np.zeros((N, N, 3), np.float32); info = {"height": tall}
    def spread(im, times): # colours flow out over the empty backdrop
        rgb, a = im[..., :3].astype(np.float32), (im[..., 3] > 235).astype(np.float32); a = cv2.erode(a, np.ones((3, 3))); out, w = rgb * a[..., None], a.copy()
        for s in times: b, k = cv2.GaussianBlur(rgb * a[..., None], (0, 0), s), cv2.GaussianBlur(a, (0, 0), s); m = (w < .5) & (k > .004); out[m] = (b[m] / k[m][:, None]); w[m] = 1
        return out
    for side, (x0, y0, w, h) in {"side": (0, 0, N, N // 2), "front": (0, N // 2, N // 2, N // 2), "back": (N // 2, N // 2, N // 2, N // 2)}.items():
        im = load(f"{file}-{name}-{side}.png"); ih, iw = im.shape[:2]; a = im[..., 3] > 128
        if side == "side":
            xs = np.linspace(0, iw - 1, 64).astype(int); info["length"] = round(tall * iw / ih, 4)
            info["top"] = [round(float((ih - np.flatnonzero(a[:, x])[0]) / ih * tall), 4) if a[:, x].any() else 0. for x in xs]; info["bottom"] = [round(float((ih - 1 - np.flatnonzero(a[:, x])[-1]) / ih * tall), 4) if a[:, x].any() else 0. for x in xs]
        else:
            ys = np.linspace(0, ih - 1, 32).astype(int); info[side] = [round(float(np.ptp(np.flatnonzero(a[y])) / ih * tall), 4) if a[y].any() else 0. for y in ys]
        big = cv2.resize(spread(im, (2, 5, 12, 30, 90)), (w, h), interpolation=cv2.INTER_CUBIC); sheet[y0:y0 + h, x0:x0 + w] = cv2.addWeighted(big, 1.4, cv2.GaussianBlur(big, (0, 0), 2.5), -.4, 0)
    save(name, sheet, 88); return info

path = os.path.join(HERE, "pieces.json"); data = json.load(open(path)) if os.path.exists(path) else {}; want = sys.argv[1:]
w = lambda n: not want or n in want
for n in PANTS:
    if w(n): data[n] = trousers(n)
for n in SHOES:
    if w(n): data[n] = shoe(n)
if w("round-tee"): save("round-tee", tee("round-tee", colour("06-round-tee-front.png", (.35, .3, .65, .7))).a)
if w("crop-top"): save("crop-top", tee("crop-top", colour("08-crop-top-front.png", (.35, .3, .65, .7))).a)
if w("basic-top"): save("basic-top", tee("basic-top", lift(colour("09-basic-top-front.png", (.35, .3, .65, .7)), 30)).a)
if w("polo"): polo()
if w("hoodie"): hoodie()
two = [(.12, .27), (.6, .75)]; cream = (205, 222, 232)
if w("varsity-navy"): varsity("varsity-navy", "10", ([(.2, .38), (.56, .74)], cream, [(.22, .42), (.58, .78)]), (190, 212, 224))
if w("varsity-green"): varsity("varsity-green", "11", ([(.3, .66)], (214, 226, 232), [(.35, .72)]), (62, 78, 58))
if w("varsity-burgundy"): varsity("varsity-burgundy", "12", ([(.14, .32), (.46, .62), (.76, .9)], cream, [(.2, .4), (.58, .78)]), (40, 40, 40))
json.dump(data, open(path, "w"), indent=1)
