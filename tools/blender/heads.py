"""Human heads for the SECOND HAND soldiers: one sculpted face mesh with eye sockets, brow ridge,
nose with nostrils, lips and jaw, separate eyelids, eyeballs, ears and hair.

The face is a smooth union of simple volumes (a signed distance field) sampled into a grid whose
rows and columns bunch around the eyes, nose and mouth. Skin, lip, brow, stubble and iris colour are
painted per vertex ('painted' surface, alpha carries roughness) and baked into the soldier atlas.

Sculpt space: x toward the soldier's left, f forward (out of the face), z up, origin on the eye line
under the crown. `head()` converts to the bind pose (front -Y).
"""

import math

import numpy as np
from mathutils import Vector, noise

import geo

EYE_Z = 1.686
AXIS_Y = -0.047
CENTRE = np.array((0.0, 0.004, -0.016))  # rays for the face grid start here
EYE = (0.031, 0.0715, -0.001)
EYE_R = 0.0122

LOOKS = {
    # skin, lips, brow and hair are sRGB hex. `age` deepens folds, `gaunt` hollows the cheeks,
    # `jaw` widens the mandible, `stubble` shades the beard area, `open` is the eyelid aperture.
    'voss': dict(skin='#b58a74', lips='#a87468', brow='#57524d', hair='#77736d', iris='#76909c',
                 age=1.0, gaunt=0.65, jaw=0.96, stubble=0.18, open=0.82, brow_tilt=-0.0025),
    'watch': dict(skin='#a87a5c', lips='#9e6656', brow='#2e1c12', hair='#3f2717', iris='#5a3c20',
                  age=0.25, gaunt=0.3, jaw=0.95, stubble=0.0, open=1.0, brow_tilt=0.001),
    'salvage': dict(skin='#b98a6a', lips='#a97262', brow='#33231a', hair='#2c2019', iris='#4f6a4a',
                    age=0.55, gaunt=0.45, jaw=1.06, stubble=0.75, open=0.92, brow_tilt=-0.001),
    'holt': dict(skin='#b3876a', lips='#a97a6b', brow='#2a1d15', hair='#2b1f18', iris='#4b5f70',
                 age=0.35, gaunt=0.4, jaw=1.08, stubble=0.4, open=0.0, brow_tilt=0.0),
}


def lin(h):
    h = h.lstrip('#')
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return np.array(out)


def world(p):
    """Sculpt space -> bind pose."""
    return Vector((float(p[0]), AXIS_Y - float(p[1]), EYE_Z + float(p[2])))


# ---------------------------------------------------------------------------------------------
# Distance field (vectorised: p is (n, 3))
# ---------------------------------------------------------------------------------------------

def _ellipsoid(p, c, r):
    q = (p - c) / r
    k0 = np.linalg.norm(q, axis=1)
    k1 = np.linalg.norm(q / r, axis=1)
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-9)


def _capsule(p, a, b, ra, rb):
    a, b = np.array(a), np.array(b)
    ab = b - a
    t = np.clip((p - a) @ ab / (ab @ ab), 0, 1)
    return np.linalg.norm(p - a - t[:, None] * ab, axis=1) - (ra + (rb - ra) * t)


def _union(d, e, k):
    h = np.clip(0.5 + 0.5 * (e - d) / k, 0, 1)
    return e + (d - e) * h - k * h * (1 - h)


def _cut(d, e, k):
    return -_union(-d, e, k)


def _mirror(p):
    q = p.copy()
    q[:, 0] = np.abs(q[:, 0])
    return q


def upper_lip_line(look):
    return [(x, 0.0940 - (x / 0.026) ** 2 * 0.0095,
             -0.0652 - (x / 0.026) ** 2 * 0.0045 - 0.0016 * math.exp(-(x / 0.004) ** 2), r)
            for x, r in ((0.0, 0.0038), (0.0065, 0.0043), (0.013, 0.0035), (0.019, 0.0025), (0.0245, 0.0014))]


def lower_lip_line(look):
    return [(x, 0.0915 - (x / 0.026) ** 2 * 0.0080, -0.0752 + (x / 0.026) ** 2 * 0.0050, r)
            for x, r in ((0.0, 0.0054), (0.007, 0.0052), (0.014, 0.0040), (0.020, 0.0024), (0.0245, 0.0012))]


def field(p, look):
    s = _mirror(p)
    jaw, gaunt, age = look['jaw'], look['gaunt'], look['age']
    d = _ellipsoid(p, (0.0, -0.006, 0.022), np.array((0.0745, 0.095, 0.090)))  # cranium
    d = _union(d, _ellipsoid(p, (0.0, 0.028, -0.030), np.array((0.058, 0.060, 0.068))), 0.022)
    # Jaw from the ear to the chin, its underside plane, chin.
    d = _union(d, _capsule(s, (0.052 * jaw, 0.000, -0.052), (0.035 * jaw, 0.040, -0.085), 0.0150, 0.0145), 0.022)
    d = _union(d, _capsule(s, (0.035 * jaw, 0.040, -0.085), (0.011, 0.074, -0.099), 0.0145, 0.0135), 0.017)
    d = _union(d, _ellipsoid(p, (0.0, 0.074, -0.0975), np.array((0.022 * jaw, 0.018, 0.017))), 0.012)
    d = _union(d, _ellipsoid(p, (0.0, 0.040, -0.072), np.array((0.032 * jaw, 0.045, 0.028))), 0.018)
    # Cheekbones, brow ridge, muzzle.
    d = _union(d, _ellipsoid(s, (0.045, 0.054, -0.022), np.array((0.021, 0.026, 0.018))), 0.016)
    d = _union(d, _capsule(s, (0.010, 0.0840, 0.0170), (0.047, 0.0690, 0.0170), 0.0100, 0.0078), 0.012)
    d = _union(d, _ellipsoid(p, (0.0, 0.0660, -0.0660), np.array((0.031, 0.027, 0.023))), 0.012)
    # Cheek mass between the cheekbone and the jaw.
    d = _union(d, _ellipsoid(s, (0.034 * jaw, 0.045, -0.055), np.array((0.022, 0.034, 0.030))), 0.020)
    if gaunt > 0:
        d = _cut(d, _ellipsoid(s, (0.066, 0.066, -0.055), np.array((0.020, 0.020, 0.026))) + 0.0045 + 0.005 * (1 - gaunt),
                 0.018)
    # Eye sockets.
    d = _cut(d, _ellipsoid(s, (EYE[0] + 0.001, 0.0945, 0.000), np.array((0.0185, 0.0185, 0.0128))), 0.009)
    # Nose: bridge, tip, wings, then the nostrils and the creases around the wings.
    n = _capsule(p, (0.0, 0.0855, 0.0060), (0.0, 0.1050, -0.0340), 0.0050, 0.0072)
    n = _union(n, _capsule(p, (0.0, 0.1055, -0.0385), (0.0, 0.1052, -0.0392), 0.0093, 0.0093), 0.006)
    n = _union(n, _ellipsoid(s, (0.0112, 0.0925, -0.0425), np.array((0.0083, 0.0095, 0.0068))), 0.0045)
    n = _union(n, _capsule(p, (0.0, 0.0950, -0.0455), (0.0, 0.1030, -0.0445), 0.0038, 0.0040), 0.003)
    d = _union(d, n, 0.0075)
    d = _cut(d, _ellipsoid(s, (0.0068, 0.1005, -0.0488), np.array((0.0034, 0.0060, 0.0030))), 0.0015)
    d = _cut(d, _capsule(s, (0.0135, 0.0990, -0.0350), (0.0215, 0.0920, -0.0480), 0.0014, 0.0014), 0.004)
    # Philtrum, lips and the line between them.
    d = _cut(d, _capsule(p, (0.0, 0.1020, -0.0510), (0.0, 0.1010, -0.0610), 0.0022, 0.0022), 0.004)
    for line in (upper_lip_line(look), lower_lip_line(look)):
        lips = None
        for a, b in zip(line, line[1:]):
            seg = _capsule(s, a[:3], b[:3], a[3], b[3])
            lips = seg if lips is None else np.minimum(lips, seg)
        d = _union(d, lips, 0.0032)
    d = _cut(d, _capsule(s, (0.0, 0.0985, -0.0702), (0.012, 0.0955, -0.0706), 0.0013, 0.0012), 0.0016)
    d = _cut(d, _capsule(s, (0.012, 0.0955, -0.0706), (0.0245, 0.0830, -0.0712), 0.0012, 0.0012), 0.0016)
    d = _cut(d, _capsule(p, (-0.012, 0.0995, -0.0855), (0.012, 0.0995, -0.0855), 0.0025, 0.0025), 0.006)
    # Age: folds from the nose to the mouth corners.
    if age > 0.3:
        fold = _capsule(s, (0.019, 0.0955, -0.047), (0.033, 0.0800, -0.078), 0.0012, 0.0010)
        d = _cut(d, fold + 0.0012 * (1 - age), 0.0045)
    return d


def surface_radius(dirs, look, centre=CENTRE, far=0.19, step=0.002):
    """Distance from `centre` to the outermost surface along each direction."""
    n = len(dirs)
    radius = np.full(n, far)
    hit = np.zeros(n, bool)
    r = far
    while r > 0.01 and not hit.all():
        todo = ~hit
        inside = field(centre + dirs[todo] * r, look) < 0
        idx = np.nonzero(todo)[0][inside]
        hit[idx] = True
        radius[idx] = r
        r -= step
    lo, hi = radius.copy(), radius + step
    for _ in range(9):
        mid = (lo + hi) * 0.5
        inside = field(centre + dirs * mid[:, None], look) < 0
        lo = np.where(inside, mid, lo)
        hi = np.where(inside, hi, mid)
    return lo


def front_point(x, z, look, lift=0.0):
    """Point on the face straight ahead of (x, z), found marching back from the front."""
    f = np.linspace(0.135, 0.0, 271)
    pts = np.stack((np.full_like(f, x), f, np.full_like(f, z)), 1)
    inside = np.nonzero(field(pts, look) < 0)[0]
    i = int(inside[0]) if len(inside) else len(f) - 1
    return np.array((x, f[i] + lift, z))


# ---------------------------------------------------------------------------------------------
# Painting
# ---------------------------------------------------------------------------------------------

def _g(v):
    return np.exp(-v)


def _line_distance(p, line):
    """Distance to a polyline minus its radius."""
    best = np.full(len(p), 9.0)
    for a, b in zip(line, line[1:]):
        best = np.minimum(best, _capsule(p, a[:3], b[:3], a[3], b[3]))
    return best


def _mix(c, other, w):
    w = np.clip(w, 0, 1)[:, None]
    return c * (1 - w) + other * w


def brow_height(t, look):
    """Height of the brow line at t = 0 (inner) .. 1 (outer)."""
    return 0.0158 + 0.0062 * math.sin(math.pi * min(1.0, t * 0.82)) + look['brow_tilt'] * (1 - 2 * t)


def paint_skin(p, look):
    """(n, 4): linear colour and roughness for sculpt space points."""
    s = _mirror(p)
    x, f, z = s[:, 0], p[:, 1], p[:, 2]
    skin = lin(look['skin'])
    col = np.tile(skin, (len(p), 1))
    front = np.clip((f - 0.03) / 0.03, 0, 1)
    red = skin * np.array((1.08, 0.66, 0.62))
    col = _mix(col, red, 0.62 * _g(((x - 0.040) / 0.017) ** 2 + ((z + 0.038) / 0.015) ** 2) * front)
    col = _mix(col, red, 0.75 * _g((x / 0.012) ** 2 + ((z + 0.040) / 0.010) ** 2) * front)
    # Shadowed lids, under-eye and temples.
    ex = x - EYE[0]
    col = _mix(col, skin * np.array((0.66, 0.52, 0.55)),
               (0.45 + 0.35 * look['age']) * _g((ex / 0.015) ** 2 + ((z + 0.0135) / 0.006) ** 2) * front)
    col = _mix(col, skin * 0.55, 0.55 * _g((ex / 0.019) ** 2 + ((z - 0.008) / 0.0045) ** 2) * front)
    col = _mix(col, skin * 0.8, 0.5 * _g(((x - 0.064) / 0.012) ** 2 + ((z - 0.01) / 0.02) ** 2))
    col = _mix(col, skin * 0.62, look['gaunt'] * 0.3 * _g(((x - 0.048) / 0.012) ** 2 + ((z + 0.060) / 0.017) ** 2) * front)
    # Stubble over the jaw, chin and upper lip.
    beard = np.clip((-0.040 - z) / 0.016, 0, 1) * np.clip((f - 0.0) / 0.03, 0, 1)
    speckle = np.array([noise.noise(Vector(q) * 900.0) for q in p])
    col = _mix(col, lin('#3a332f') * 0.9 + skin * 0.15, look['stubble'] * beard * np.clip(0.55 + 0.9 * speckle, 0, 1))
    # Lips, mouth line, nostrils.
    upper = _line_distance(s, upper_lip_line(look))
    lower = _line_distance(s, lower_lip_line(look))
    lip = np.clip((0.0016 - np.minimum(upper, lower)) / 0.0014, 0, 1) * front
    col = _mix(col, lin(look['lips']), lip)
    mouth_z = -0.0704 - 0.0006 * (x / 0.024)
    seam = _g(((z - mouth_z) / 0.0014) ** 2) * np.clip((0.027 - x) / 0.004, 0, 1) * front
    col = _mix(col, skin * np.array((0.36, 0.23, 0.21)), seam)
    nostril = _g(((x - 0.0068) / 0.0034) ** 2 + ((z + 0.0492) / 0.0030) ** 2 + ((f - 0.100) / 0.008) ** 2)
    col = _mix(col, skin * 0.12, nostril * 1.4)
    if look['age'] > 0.3:
        fold = _capsule(s, (0.019, 0.0955, -0.047), (0.033, 0.0800, -0.078), 0, 0)
        col = _mix(col, skin * 0.6, look['age'] * 0.65 * _g((fold / 0.0035) ** 2))
        for h in (0.040, 0.052):
            line = _g(((z - h - 0.0015 * np.sin(x * 160)) / 0.0012) ** 2) * _g((x / 0.036) ** 4) * front
            col = _mix(col, skin * 0.62, line * (look['age'] - 0.3))
    # Brows: painted under-layer, strands broken up with noise.
    t = np.clip((x - 0.0095) / 0.043, 0, 1)
    h = np.array([brow_height(v, look) for v in t])
    width = 0.0044 * (1.0 - 0.55 * t)
    strand = np.array([noise.noise(Vector((q[0] * 1100, 0.0, (q[2] - abs(q[0]) * 0.6) * 380))) for q in p])
    brow = (_g(((z - h) / width) ** 4) * np.clip((x - 0.0085) / 0.004, 0, 1) * np.clip((0.0535 - x) / 0.006, 0, 1)
            * front * np.clip(0.95 + 0.6 * strand, 0, 1))
    col = _mix(col, lin(look['brow']), brow * 0.8)
    rough = 0.56 - 0.1 * _g((x / 0.02) ** 2 + ((z + 0.02) / 0.05) ** 2) * front - 0.18 * lip + 0.12 * brow
    mottling = np.array([noise.noise(Vector(q) * 210.0) for q in p])
    col *= (1.0 + 0.09 * mottling)[:, None]
    return np.concatenate((np.clip(col, 0, 1), rough[:, None]), 1)


class Painted(geo.Part):
    """A part whose colour and roughness come from per vertex paint."""

    def __init__(self, verts, faces, weights, paint, **kw):
        super().__init__(verts, faces, 'painted', weights, **kw)
        self.paint = [tuple(float(v) for v in c) for c in paint]


class Sculpt(Painted):
    """A part built in sculpt space. world() mirrors one axis, so the winding flips with it."""

    def __init__(self, verts, faces, weights, paint, **kw):
        super().__init__(verts, [f[::-1] for f in faces], weights, paint, **kw)


def grid_faces(rows, cols, closed=True, flip=False):
    faces = []
    for i in range(rows - 1):
        for j in range(cols if closed else cols - 1):
            n = (j + 1) % cols
            f = (i * cols + j, i * cols + n, (i + 1) * cols + n, (i + 1) * cols + j)
            faces.append(f[::-1] if flip else f)
    return faces


def _spread(marks):
    """Values along a line with a step size per segment: [(start, end, step), ...]."""
    out = []
    for a, b, step in marks:
        n = max(1, round((b - a) / step))
        out += [a + (b - a) * i / n for i in range(n)]
    out.append(marks[-1][1])
    return out


# ---------------------------------------------------------------------------------------------
# Pieces
# ---------------------------------------------------------------------------------------------

def face_mesh(look, weights):
    az = _spread(((-180, -100, 16), (-100, -52, 8), (-52, -28, 3.6), (-28, 28, 2.1), (28, 52, 3.6),
                  (52, 100, 8), (100, 180, 16)))[:-1]
    el = _spread(((-89, -62, 7), (-62, -46, 3.2), (-46, -8, 1.55), (-8, 20, 2.3), (20, 44, 4), (44, 89, 9)))
    dirs = np.array([(math.sin(math.radians(a)) * math.cos(math.radians(e)),
                      math.cos(math.radians(a)) * math.cos(math.radians(e)),
                      math.sin(math.radians(e))) for e in el for a in az])
    pts = CENTRE + dirs * surface_radius(dirs, look)[:, None]
    faces = grid_faces(len(el), len(az), flip=True)
    faces.append(list(range(len(az))))  # crown and underside caps
    faces.append(list(range(len(pts) - len(az), len(pts)))[::-1])
    return Sculpt([world(q) for q in pts], faces, weights, paint_skin(pts, look), boost=4.2)


def _aperture(a, look):
    """Upper and lower lid margin elevation (degrees) at azimuth a (-1 inner .. 1 outer)."""
    k = max(0.0, 1 - a * a) ** 0.75
    closed = -5.0 - 2.0 * (1 - a * a)
    tilt = 2.6 * a
    upper = closed + (23.0 - closed) * look['open'] * k + tilt
    lower = closed + (-22.0 - closed) * look['open'] * k + tilt
    return upper, lower


def eyes(look, weights):
    """Eyeballs with painted sclera, iris and pupil, and lids wrapping them."""
    parts = []
    skin, iris = lin(look['skin']), lin(look['iris'])
    for sx in (1, -1):
        c = np.array((sx * EYE[0], EYE[1], EYE[2]))
        # Eyeball: polar axis forward, rings bunched around the iris.
        rings = _spread(((0.5, 11, 5.2), (11, 27, 5.2), (27, 33, 3), (33, 90, 14.2), (90, 140, 25)))
        seg = 24
        pts, paint = [], []
        for th in rings:
            t = math.radians(th)
            for j in range(seg):
                ph = 2 * math.pi * j / seg
                r = EYE_R * (1.0 + 0.045 * max(0.0, math.cos(t * 90 / 32)) if th < 32 else 1.0)
                pts.append(c + r * np.array((math.sin(t) * math.cos(ph), math.cos(t), math.sin(t) * math.sin(ph))))
                if th < 11:
                    col, rough = np.array((0.004, 0.003, 0.003)), 0.03
                elif th < 27.5:
                    streak = 0.75 + 0.5 * noise.noise(Vector((ph * 9, th * 0.08, sx)))
                    col, rough = iris * streak * (1.7 if th < 19 else 1.2), 0.04
                elif th < 31:
                    col, rough = iris * 0.28, 0.05
                else:
                    pink = min(1.0, (th - 40) / 55) if th > 40 else 0.0
                    col = np.array((0.74, 0.70, 0.66)) * (1 - pink) + np.array((0.5, 0.25, 0.2)) * pink
                    rough = 0.1
                paint.append((*col, rough))
        faces = grid_faces(len(rings), seg, flip=False)
        faces.append(list(range(seg))[::-1])
        parts.append(Sculpt([world(q) for q in pts], faces, weights, paint, boost=4.0))
        # Lids: from the margin on the eyeball out into the socket.
        cols = 16
        for upper in (True, False):
            steps = ((0.0, EYE_R + 0.0006), (0.0, EYE_R + 0.0019), (7.0, EYE_R + 0.0024),
                     (17.0, EYE_R + 0.0026), (30.0, EYE_R + 0.0022), (46.0, EYE_R + 0.0008))
            pts, paint = [], []
            for i, (spread, r) in enumerate(steps):
                for j in range(cols + 1):
                    a = -1 + 2 * j / cols
                    az = math.radians(a * 62)
                    hi, lo = _aperture(a, look)
                    el = math.radians(hi + spread if upper else lo - spread * 0.85)
                    d = np.array((math.sin(az) * math.cos(el) * sx, math.cos(az) * math.cos(el), math.sin(el)))
                    pts.append(c + d * r)
                    if i == 0:
                        col = skin * np.array((0.32, 0.2, 0.19)) if upper else skin * np.array((0.8, 0.55, 0.52))
                    elif i == 1:
                        col = lin(look['brow']) * 0.55 if upper else skin * 0.72  # lash line
                    elif i == 2:
                        col = skin * (0.85 if upper else 0.9)
                    elif i == 3 and upper:
                        col = skin * 0.66  # crease
                    else:
                        col = skin * 0.9
                    paint.append((*col, 0.42 if i < 2 else 0.54))
            faces = grid_faces(len(steps), cols + 1, closed=False, flip=(sx > 0) == upper)
            parts.append(Sculpt([world(q) for q in pts], faces, weights, paint, boost=4.0))
    return parts


def brows(look, weights):
    """A thin raised ridge of hair following the painted brow."""
    parts = []
    col = lin(look['brow'])
    for sx in (1, -1):
        pts, paint = [], []
        cols, rows = 14, 5
        for i in range(rows):
            v = i / (rows - 1) * 2 - 1
            for j in range(cols):
                t = j / (cols - 1)
                x = 0.0115 + t * 0.0395
                width = 0.0031 * (1.0 - 0.6 * t)
                z = brow_height((x - 0.0095) / 0.043, look) + v * width
                thick = (1 - v * v) * 0.0009 * (1 - 0.5 * t)
                pts.append(front_point(sx * x, z, look, thick - 0.0001))
                k = 0.8 + 0.7 * noise.noise(Vector((t * 40, v * 3, sx)))
                # The rim and the tail fade into the skin so the brow has no hard outline.
                fade = max(0.0, 1 - v * v) * (1 - 0.45 * t) * min(1.0, 0.45 + j * 0.3)
                paint.append((*(col * k * fade + lin(look['skin']) * 0.82 * (1 - fade)), 0.7))
        faces = grid_faces(rows, cols, closed=False, flip=sx > 0)
        parts.append(Sculpt([world(q) for q in pts], faces, weights, paint, boost=2.0, detail=True))
    return parts


def ears(look, weights):
    parts = []
    skin = lin(look['skin'])
    ear_skin = skin * np.array((1.06, 0.93, 0.9))
    for sx in (1, -1):
        seg = 26
        rhos = (0.06, 0.2, 0.34, 0.46, 0.56, 0.66, 0.77, 0.86, 0.94, 1.0)
        front, back, paint = [], [], []
        for rho in rhos:
            fr, bk = [], []
            for j in range(seg):
                th = 2 * math.pi * j / seg  # 0 = toward the face, 90 = up
                ct, st = math.cos(th), math.sin(th)
                half_h = 0.031 if st > 0 else 0.029
                half_w = 0.0185 * (1.0 if st > -0.3 else 1.0 - 0.34 * min(1.0, (-st - 0.3) / 0.7))
                u, w = ct * half_w * rho, st * half_h * rho
                rim = math.exp(-((rho - 0.86) / 0.10) ** 2) * (1.0 if st > -0.45 else max(0.0, (st + 0.85) / 0.4))
                anti = math.exp(-((rho - 0.52) / 0.10) ** 2) * (1.0 if ct < 0.35 else 0.0)
                concha = math.exp(-((rho - 0.0) / 0.36) ** 2)
                tragus = math.exp(-((rho - 0.62) / 0.2) ** 2 - ((ct - 1) / 0.12) ** 2 - ((st + 0.05) / 0.3) ** 2)
                out = 0.0035 + 0.0052 * rim + 0.0030 * anti - 0.0030 * concha + 0.0050 * tragus
                # Sculpt space: the pinna leans back and flares away from the skull behind.
                flare = max(0.0, (-u + half_w) / (2 * half_w)) * 0.0105
                base = np.array((sx * (0.0725 + flare), -0.004 + u - w * 0.14, -0.014 + w))
                fr.append(base + np.array((sx * out, 0, 0)))
                bk.append(base + np.array((sx * (-0.0045 if rho < 0.99 else out - 0.0022), 0, 0)))
                shade = 1.04 - 0.45 * concha - 0.28 * math.exp(-((rho - 0.70) / 0.07) ** 2) + 0.06 * rim
                paint.append((*(ear_skin * shade), 0.5))
            front += fr
            back += bk
        n = len(front)
        faces = grid_faces(len(rhos), seg, flip=sx > 0)
        faces.append(list(range(seg))[::-1] if sx > 0 else list(range(seg)))
        faces += [tuple(i + n for i in f) for f in grid_faces(len(rhos), seg, flip=sx < 0)]
        last = (len(rhos) - 1) * seg
        for j in range(seg):
            a, b = last + j, last + (j + 1) % seg
            faces.append((a, b, b + n, a + n) if sx > 0 else (b, a, a + n, b + n))
        parts.append(Sculpt([world(q) for q in front + back], faces, weights,
                             paint + [(*(ear_skin * 0.85), 0.55)] * n, boost=2.4))
    return parts


def hair(look, weights):
    """Short cropped hair: a shell just off the skull with a shaped hairline and sideburns."""
    az = [-180 + i * 7.5 for i in range(48)]
    rows = 13

    def line(a):
        """Lowest z of the hair at azimuth a (0 = face)."""
        k = [(0, 0.070), (25, 0.073), (45, 0.060), (60, 0.038), (72, 0.004), (80, -0.012), (88, 0.020),
             (100, 0.022), (115, -0.022), (140, -0.048), (180, -0.052)]
        a = abs(a)
        for (a0, z0), (a1, z1) in zip(k, k[1:]):
            if a <= a1:
                return z0 + (z1 - z0) * (a - a0) / (a1 - a0)
        return k[-1][1]

    def dirs_for(a, els):
        a = math.radians(a)
        return np.array([(math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e)) for e in els])

    pts = []
    scan = np.linspace(-1.2, 1.5, 70)
    lows = []
    for a in az:
        d = dirs_for(a, scan)
        z = (CENTRE + d * surface_radius(d, look)[:, None])[:, 2]
        above = np.nonzero(z >= line(a))[0]
        lows.append(float(scan[above[0]]) if len(above) else 0.6)
    all_dirs = np.concatenate([dirs_for(a, [lows[j] + (1.53 - lows[j]) * (i / (rows - 1)) for i in range(rows)])
                               for j, a in enumerate(az)]).reshape(len(az), rows, 3)
    dirs = all_dirs.transpose(1, 0, 2).reshape(-1, 3)
    radius = surface_radius(dirs, look)
    col, skin = lin(look['hair']), lin(look['skin'])
    paint = []
    for k, (d, r) in enumerate(zip(dirs, radius)):
        i = k // len(az)
        q = CENTRE + d * r
        ragged = noise.noise(Vector(q) * 260.0)
        thick = 0.0006 if i == 0 else 0.0024 + 0.0028 * min(1.0, i / 5)
        thick += 0.0024 * geo.fbm(Vector(q), 75) * min(1.0, i / 2)
        pts.append(q + d * max(0.0005, thick))
        strand = 1.0 + 1.3 * noise.noise(Vector((q[0] * 300, q[1] * 130, q[2] * 300)))
        thin = (0.62 if i == 0 else 0.3 if i == 1 else 0.0) + 0.2 * ragged * (i < 3)
        thin = min(1.0, max(0.0, thin))
        paint.append((*(col * strand * (1 - thin) + skin * 0.8 * thin), 0.55))
    faces = grid_faces(rows, len(az), flip=True)
    faces.append(list(range(len(pts) - len(az), len(pts)))[::-1])
    return [Sculpt([world(q) for q in pts], faces, weights, paint, boost=2.2)]


def neck_skin(look, weights):
    """Bare neck, from inside the collar up into the jaw."""
    seg, rows = 28, 9
    pts, paint = [], []
    skin = lin(look['skin'])
    for i in range(rows):
        v = i / (rows - 1)
        z = -0.180 + v * 0.125
        rx = 0.056 - 0.008 * math.sin(math.pi * v) + 0.004 * (1 - v)
        ry = 0.055 - 0.006 * math.sin(math.pi * v)
        for j in range(seg):
            a = 2 * math.pi * j / seg
            sa, ca = math.sin(a), math.cos(a)
            apple = 0.006 * math.exp(-(sa / 0.22) ** 2 - ((z + 0.128) / 0.016) ** 2) * (ca > 0)
            tendon = 0.0025 * math.exp(-((abs(sa) - 0.55) / 0.16) ** 2) * (ca > 0)
            f = -0.004 + ca * (ry + apple + tendon) + (v - 0.5) * 0.012
            nape = 0.032 * max(0.0, -ca) * max(0.0, (v - 0.55) / 0.45) ** 1.5  # up under the skull
            p = np.array((sa * rx, f - nape * 0.25, z + nape))
            pts.append(p)
            shade = 1.0 - 0.18 * max(0.0, ca) * max(0.0, (v - 0.55) / 0.45)  # under the jaw
            beard = 0.5 * look['stubble'] * max(0.0, ca) * max(0.0, (v - 0.6) / 0.4)
            paint.append((*(skin * shade * (1 - 0.45 * beard)), 0.55))
    faces = grid_faces(rows, seg, flip=True)
    return [Sculpt([world(q) for q in pts], faces, weights, paint, boost=1.5)]


def head(name, weights='Head', with_brows=True, with_hair=True):
    """All parts of one character's head."""
    look = LOOKS[name]
    parts = [face_mesh(look, weights)] + eyes(look, weights) + ears(look, weights)
    if with_brows:
        parts += brows(look, weights)
    if with_hair:
        parts += hair(look, weights)
    return parts
