"""Original Merrow Watch base kit: base_hall.glb and base_podbay.glb (intro set and playable pod room).
Run: blender -b --factory-startup --python tools/blender/base_kit.py

Everything is written in three.js coordinates (x right, y up, z toward viewer) and converted on emit.
Meshes are merged per (group, material): `core_<mat>`, `detail_<mat>` (hidden on Low) and `Door`.
The runtime swaps in its own materials by the <mat> suffix; vertex colours carry the grime."""
import bpy, bmesh, math, os, random, sys
from mathutils import Matrix, Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
OUT = os.path.join(HERE, '..', '..', 'public', 'assets', 'models')
from pack_static import pack_static

BUCKETS = {}
TAU = math.tau


def to_bl(p):
    return Vector((p[0], -p[2], p[1]))


def emit(bm, mat, detail=False, group=None, smooth=False):
    """Append a bmesh (three.js coords) to its bucket."""
    name = group or ('detail_' if detail else 'core_') + mat
    b = BUCKETS.setdefault(name, {'v': [], 'f': [], 's': [], 'mat': mat})
    bm.verts.index_update()
    base = len(b['v'])
    b['v'].extend(to_bl(v.co) for v in bm.verts)
    for f in bm.faces:
        b['f'].append([base + v.index for v in f.verts])
        b['s'].append(smooth)
    bm.free()


def box(mat, c, s, bevel=0.02, seg=1, rot=(0, 0, 0), **kw):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * s[0], v.co.y * s[1], v.co.z * s[2]))
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, min(s) * 0.4), segments=1, profile=0.6,
                        affect='EDGES', clamp_overlap=True)
    m = Matrix.Translation(Vector(c)) @ Matrix.Rotation(rot[1], 4, 'Y') @ Matrix.Rotation(rot[0], 4, 'X') @ Matrix.Rotation(rot[2], 4, 'Z')
    bm.transform(m)
    emit(bm, mat, **kw)


def cyl(mat, c, r, h, axis='y', n=16, bevel=0.008, **kw):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=n, radius1=r, radius2=r, depth=h)
    if bevel:
        rim = [e for e in bm.edges if e.calc_face_angle(0) > 1.0]
        bmesh.ops.bevel(bm, geom=rim, offset=min(bevel, r * 0.3), segments=1, affect='EDGES', clamp_overlap=True)
    fix = {'y': Matrix.Rotation(-math.pi / 2, 4, 'X'), 'x': Matrix.Rotation(math.pi / 2, 4, 'Y'), 'z': Matrix.Identity(4)}[axis]
    bm.transform(Matrix.Translation(Vector(c)) @ fix)
    emit(bm, mat, **kw)


def tube(mat, pts, r, n=8, sub=8, **kw):
    """Catmull-Rom swept tube."""
    P = [Vector(p) for p in pts]
    P = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]
    path = []
    for i in range(1, len(P) - 2):
        a, b, c, d = P[i - 1], P[i], P[i + 1], P[i + 2]
        for k in range(sub):
            t = k / sub
            path.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    path.append(P[-2])
    bm = bmesh.new()
    rings, side = [], None
    for i, p in enumerate(path):
        d = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        side = d.orthogonal() if side is None else side - d * side.dot(d)
        side.normalize()
        other = d.cross(side)
        rings.append([bm.verts.new(p + (side * math.cos(k / n * TAU) + other * math.sin(k / n * TAU)) * r) for k in range(n)])
    for i in range(len(rings) - 1):
        for k in range(n):
            bm.faces.new((rings[i][k], rings[i][(k + 1) % n], rings[i + 1][(k + 1) % n], rings[i + 1][k]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    emit(bm, mat, smooth=True, **kw)


def bolts(pts, axis, r=0.022):
    for p in pts:
        cyl('dark', p, r, 0.03, axis=axis, n=6, bevel=0, detail=True)


# ---------------------------------------------------------------- kit pieces
def wall_bay(s, x, z, w, h=5.6, rng=None):
    """One wall bay on the plane x (inward is -s). Panels, seams, ribs, rivets."""
    ix = x - s * 0.08
    box('under', (x + s * 0.12, h / 2, z), (0.16, h, w), 0)
    for y0, y1, m in ((0.05, 1.05, 'dark'), (1.12, 3.05, 'paint'), (3.12, 4.45, 'paint'), (4.52, h, 'steel')):
        split = 2 if rng.random() < 0.4 else 1
        for i in range(split):
            pw = (w - 0.34) / split
            pz = z - (w - 0.34) / 2 + pw * (i + 0.5)
            box(m, (ix, (y0 + y1) / 2, pz), (0.1, y1 - y0, pw - 0.04), 0.03, 2)
            box(m, (ix - s * 0.06, (y0 + y1) / 2, pz), (0.04, (y1 - y0) * 0.7, pw * 0.72), 0.015, 2)
            bolts([(ix - s * 0.065, y, pz + dz) for y in (y0 + 0.09, y1 - 0.09) for dz in (-pw / 2 + 0.11, pw / 2 - 0.11)], 'x')
    # rib between bays
    rz = z - w / 2
    box('steel', (x - s * 0.22, h / 2, rz), (0.34, h, 0.22), 0.04, 2)
    box('dark', (x - s * 0.40, h / 2, rz), (0.06, h, 0.09), 0.012)
    box('dark', (x - s * 0.30, 0.12, rz), (0.5, 0.24, 0.42), 0.04)
    bolts([(x - s * 0.44, y, rz) for y in (0.5, 1.6, 2.7, 3.8, 4.9)], 'x', 0.028)


def vent(p, w, h, axis='x', face=-1):
    ax = axis == 'x'
    size = lambda d, y, t: (d, y, t) if ax else (t, y, d)
    off = lambda d, y, t: (p[0] + (d if ax else t), p[1] + y, p[2] + (t if ax else d))
    box('dark', p, size(0.05, h, w), 0.012)
    for sy in (-1, 1):
        box('steel', off(face * 0.035, sy * h / 2, 0), size(0.05, 0.06, w + 0.06), 0.012)
        box('steel', off(face * 0.035, 0, sy * w / 2), size(0.05, h, 0.06), 0.012)
    n = int(h / 0.07)
    for i in range(n):
        y = -h / 2 + (i + 0.5) * h / n
        box('steel', off(face * 0.04, y, 0), size(0.045, 0.012, w - 0.08), 0.004, 1, detail=True)


def crate(c, s, yaw=0.0, mat='olive'):
    x, y, z = c
    rot = (0, yaw, 0)
    R = Matrix.Rotation(yaw, 3, 'Y')
    at = lambda dx, dy, dz: Vector(c) + R @ Vector((dx, dy, dz))
    box(mat, c, (s[0] - 0.05, s[1] - 0.05, s[2] - 0.05), 0.04, 2, rot)
    for sx in (-1, 1):
        for sz in (-1, 1):
            box('dark', at(sx * (s[0] / 2 - 0.05), 0, sz * (s[2] / 2 - 0.05)), (0.11, s[1], 0.11), 0.02, 2, rot)
        box('dark', at(sx * (s[0] / 2 - 0.05), s[1] / 2 - 0.05, 0), (0.1, 0.1, s[2] - 0.1), 0.018, 2, rot)
        box('dark', at(sx * (s[0] / 2 - 0.05), -s[1] / 2 + 0.05, 0), (0.1, 0.1, s[2] - 0.1), 0.018, 2, rot)
        box('steel', at(sx * s[0] / 2, 0.02, 0), (0.035, 0.09, 0.28), 0.012, 2, rot, detail=True)
    for sz in (-1, 1):
        for dy in (-1, 1):
            box('dark', at(0, dy * (s[1] / 2 - 0.05), sz * (s[2] / 2 - 0.05)), (s[0] - 0.1, 0.1, 0.1), 0.018, 2, rot)
        box('hazard', at(0, s[1] * 0.14, sz * (s[2] / 2 - 0.018)), (s[0] * 0.42, s[1] * 0.16, 0.02), 0.006, 1, rot, detail=True)


def barrel(x, z, mat='rust'):
    cyl(mat, (x, 0.45, z), 0.3, 0.9, n=24, bevel=0.03)
    for y in (0.04, 0.3, 0.6, 0.87):
        cyl('dark', (x, y, z), 0.315, 0.045, n=24, detail=True)
    cyl('steel', (x + 0.12, 0.915, z), 0.05, 0.04, n=12, detail=True)


def console(p, yaw, width=1.2):
    """Operator desk whose screen faces local +Z."""
    R = Matrix.Rotation(yaw, 3, 'Y')
    at = lambda dx, dy, dz: Vector(p) + R @ Vector((dx, dy, dz))
    rot = (0, yaw, 0)
    box('dark', at(0, 0.42, -0.05), (width, 0.84, 0.42), 0.04, 2, rot)
    box('steel', at(0, 0.9, 0.04), (width + 0.08, 0.1, 0.6), 0.03, 2, (0.14, yaw, 0))
    box('steel', at(0, 1.33, -0.2), (width * 0.86, 0.66, 0.14), 0.035, 2, (-0.1, yaw, 0))
    for i in (-1, 1):
        box('screen', at(i * width * 0.21, 1.35, -0.115), (width * 0.37, 0.46, 0.015), 0.006, 1, (-0.1, yaw, 0))
        box('dark', at(i * width * 0.21, 1.35, -0.105), (width * 0.3, 0.012, 0.008), 0, 1, (-0.1, yaw, 0), detail=True)
    for i in range(16):
        for j in range(3):
            box('dark' if (i * 7 + j) % 5 else 'lamp', at(-width * 0.4 + i * width * 0.072, 0.965 - j * 0.014, 0.06 + j * 0.075),
                (0.038, 0.03, 0.045), 0.006, 1, (0.14, yaw, 0), detail=True)
    for i in (-1, 1):
        box('steel', at(i * width * 0.3, 0.45, 0.17), (width * 0.3, 0.55, 0.03), 0.01, 2, rot, detail=True)
    tube('rubber', [at(-0.3, 0.3, -0.26), at(-0.4, 0.05, -0.3), at(-0.85, 0.03, -0.2)], 0.022, detail=True)


def pipe_run(x, y, z0, z1, r, mat='steel'):
    cyl(mat, (x, y, (z0 + z1) / 2), r, z1 - z0, axis='z', n=14, smooth=True)
    z = z0 + 0.4
    while z < z1:
        cyl('dark', (x, y, z), r * 1.35, 0.09, axis='z', n=14)
        bolts([(x + r * 1.15 * math.cos(a), y + r * 1.15 * math.sin(a), z + 0.05) for a in (0.7, 2.3, 3.9, 5.5)], 'z', 0.012)
        box('dark', (x, y + r + 0.05, z + 0.4), (r * 2.6, 0.05, 0.08), 0.01, 1, detail=True)
        z += 1.9


def lamp_housing(p, s):
    """Red alarm lamp on a side wall."""
    x, y, z = p
    box('dark', (x, y, z), (0.14, 0.34, 0.62), 0.03)
    box('lamp', (x - s * 0.07, y, z), (0.08, 0.2, 0.46), 0.035, 2)
    for dz in (-0.14, 0, 0.14):
        box('dark', (x - s * 0.12, y, z + dz), (0.02, 0.28, 0.022), 0.005, 1, detail=True)


def floor(x0, x1, z0, z1, tile, lane):
    """Plates with grooves, plus a grated centre lane |x| < lane."""
    box('under', ((x0 + x1) / 2, -0.12, (z0 + z1) / 2), (x1 - x0, 0.2, z1 - z0), 0)
    for a, b in ((x0, -lane), (lane, x1)):
        nx, nz = max(1, round((b - a) / tile)), max(1, round((z1 - z0) / tile))
        for i in range(nx):
            for j in range(nz):
                w, d = (b - a) / nx, (z1 - z0) / nz
                cx, cz = a + w * (i + 0.5), z0 + d * (j + 0.5)
                box('floor', (cx, -0.02, cz), (w - 0.02, 0.05, d - 0.02), 0.012, 1)
                bolts([(cx + sx * (w / 2 - 0.1), 0.004, cz + sz * (d / 2 - 0.1)) for sx in (-1, 1) for sz in (-1, 1)], 'y', 0.018)
    if lane > 0:
        for s in (-1, 1):
            box('steel', (s * (lane - 0.04), -0.008, (z0 + z1) / 2), (0.08, 0.035, z1 - z0), 0.008, 1)
        z = z0 + 0.1
        while z < z1:
            box('dark', (0, -0.012, z), (lane * 2 - 0.14, 0.03, 0.05), 0.008, 1)
            z += 0.16
        for x in (-lane * 0.5, 0, lane * 0.5):
            box('dark', (x, -0.028, (z0 + z1) / 2), (0.035, 0.02, z1 - z0), 0, detail=True)


# ---------------------------------------------------------------- hall
def build_hall():
    rng = random.Random(7)
    floor(-7, 7, -18, 13, 1.75, 1.3)
    for s in (-1, 1):
        z = -18
        i = 0
        while z < 12.9:
            zc = z + 1.3
            wall_bay(s, s * 6.85, zc, 2.6, rng=rng)
            if i % 4 == 1:
                vent((s * 6.68, 2.1, zc), 1.0, 0.7, face=-s)
            if i % 4 == 3:
                box('dark', (s * 6.66, 2.0, zc), (0.12, 1.1, 0.8), 0.03)
                box('screen', (s * 6.59, 2.25, zc), (0.02, 0.32, 0.55), 0.008, 1)
                for k in range(12):
                    cyl('steel', (s * 6.58, 1.55 + (k // 4) * 0.13, zc - 0.25 + (k % 4) * 0.16), 0.035, 0.05, axis='x', n=10, detail=True)
            if i % 2 == 0:
                lamp_housing((s * 6.45, 3.4, zc - 1.3), s)
            z += 2.6
            i += 1
        pipe_run(s * 6.42, 4.6, -18, 13, 0.14, 'rust' if s < 0 else 'steel')
        pipe_run(s * 6.5, 4.22, -18, 13, 0.07)
        pipe_run(s * 6.55, 0.28, -12, 13, 0.09, 'olive')
        for k in range(5):
            y = 3.05 - k * 0.05
            pts = [(s * (6.38 - rng.random() * 0.1), y - (0.28 * rng.random() if j % 2 else 0), -18 + j * 2.6) for j in range(13)]
            tube('rubber', pts, 0.016 + 0.01 * rng.random(), 5, 4, detail=True)
        # loose cables spilling down
        for z in (-9.5, -1.0, 6.5):
            tube('rubber', [(s * 6.4, 3.0, z), (s * 6.05, 1.6, z + 0.25), (s * 6.0, 0.05, z + 0.5), (s * 5.4, 0.03, z + 1.3)], 0.025, 6, 6, detail=True)
    # ceiling trusses and light strips
    for z in (-14, -10.5, -7, -3.5, 0, 3.5, 7, 10.5):
        for y in (5.72, 6.05):
            box('steel', (0, y, z + 0.3), (13.6, 0.07, 0.12), 0.015)
        for k in range(20):
            box('dark', (-6.3 + k * 0.66, 5.89, z + 0.3), (0.05, 0.42, 0.06), 0.008, 1, (0, 0, 0.7 if k % 2 else -0.7), detail=True)
    for z in (-7, 0, 7):
        box('dark', (0, 5.64, z), (3.2, 0.1, 0.4), 0.03)
        box('strip', (0, 5.58, z), (2.9, 0.04, 0.2), 0.015, 2)
    cyl('steel', (-3.6, 5.45, -2.5), 0.32, 30, axis='z', n=20, smooth=True)
    for z in range(-16, 13, 3):
        cyl('dark', (-3.6, 5.45, z), 0.36, 0.12, axis='z', n=20)
        vent((-3.6 + 0.32, 5.45, z + 1.4), 0.7, 0.28, face=1)
    # blast wall at z = -12, opening |x| < 1.8, lintel from 3.8
    for s in (-1, 1):
        box('under', (s * 4.4, 3, -12.1), (5.2, 6, 0.6), 0.02)
        for row, (y0, y1) in enumerate(((0.05, 1.3), (1.36, 3.7), (3.76, 5.9))):
            for k in range(3):
                cx = s * (2.35 + k * 1.55)
                box('paint' if row == 1 else 'steel', (cx, (y0 + y1) / 2, -11.75), (1.48, y1 - y0, 0.12), 0.05, 2)
                box('dark', (cx, (y0 + y1) / 2, -11.67), (1.05, (y1 - y0) * 0.66, 0.06), 0.025, 2)
                bolts([(cx + sx * 0.62, y, -11.67) for sx in (-1, 1) for y in (y0 + 0.12, y1 - 0.12)], 'z', 0.035)
        box('steel', (s * 2.02, 1.95, -11.8), (0.42, 3.9, 0.9), 0.07, 3)
        for k in range(9):
            box('hazard', (s * 2.02, 0.3 + k * 0.42, -11.34), (0.4, 0.17, 0.02), 0.004, 1, (0, 0, s * 0.6))
        cyl('steel', (s * 2.45, 1.95, -11.45), 0.09, 3.2, n=14)
        cyl('dark', (s * 2.45, 0.6, -11.45), 0.13, 1.0, n=14)
        lamp_housing_front = (s * 2.02, 4.25, -11.3)
        box('dark', lamp_housing_front, (0.5, 0.3, 0.14), 0.03)
        box('lamp', (s * 2.02, 4.25, -11.22), (0.36, 0.18, 0.07), 0.03)
    box('steel', (0, 4.05, -11.85), (4.5, 0.5, 0.95), 0.08, 3)
    box('under', (0, 5.1, -12.1), (3.8, 1.8, 0.6), 0.02)
    vent((0, 5.1, -11.75), 2.4, 0.9, axis='z', face=1)
    bolts([(-1.8 + k * 0.4, 4.05, -11.36) for k in range(10)], 'z', 0.035)
    # far back wall with a corridor mouth
    box('under', (0, 3, -18.2), (14, 6, 0.3), 0)
    for k in range(8):
        cx = -6.1 + k * 1.75
        box('dark', (cx, 3, -18), (1.66, 5.8, 0.1), 0.04, 2)
        box('steel', (cx, 3, -17.93), (0.1, 5.8, 0.08), 0.02)
    for x in (-3.5, 3.5):
        box('strip', (x, 3.4, -17.9), (0.12, 1.6, 0.05), 0.02)
    # props (kept outside the actors' lanes and camera positions)
    for s in (-1, 1):
        crate((s * 4.2, 0.55, -3 + s), (1.2, 1.1, 1.2), 0.12 * s)
        crate((s * 4.6, 0.45, -0.8 + s), (0.9, 0.9, 0.9), -0.2 * s, 'paint')
        crate((s * 5.7, 0.45, -8.6), (0.9, 0.9, 1.3), 0.05)
        crate((s * 5.7, 1.22, -8.7), (0.7, 0.62, 0.8), 0.35 * s, 'paint')
        barrel(s * 6.0, -5.2 + s)
        barrel(s * 5.55, -5.75 + s, 'olive')
        barrel(s * 5.95, 8.4)
        console((s * 6.15, 0, 2.6), -s * math.pi / 2, 1.4)
        console((s * 6.15, 0, -10.2), -s * math.pi / 2, 1.1)
        crate((s * 5.6, 0.4, 10.6), (0.8, 0.8, 1.2), 0.3)
    # spilled scrap
    for k in range(110):
        x = rng.uniform(1.7, 5.4) * rng.choice((-1, 1))
        z = rng.uniform(-11, 8)
        box(rng.choice(('dark', 'steel', 'under')), (x, 0.02, z), (rng.uniform(0.04, 0.22), rng.uniform(0.015, 0.05), rng.uniform(0.03, 0.12)),
            0.006, 1, (0, rng.random() * 3, 0), detail=True)
    # thrown blast door: its own node, origin at its centre
    def d(mat, c, s, bevel=0.03, seg=2, rot=(0, 0, 0)):
        box(mat, c, s, bevel, seg, rot, group='Door_' + mat)
    d('steel', (0, 0, 0), (3.4, 3.8, 0.22), 0.06, 3)
    for face in (-1, 1):
        for i in (-1, 1):
            for j in (-1, 0, 1):
                d('paint', (i * 0.82, j * 1.2, face * 0.13), (1.45, 1.06, 0.07), 0.035)
                d('dark', (i * 0.82, j * 1.2, face * 0.17), (0.98, 0.64, 0.03), 0.012)
        for k in range(8):
            d('hazard', (-1.4 + k * 0.4, -1.82, face * 0.14), (0.17, 0.14, 0.02), 0.003, 1, (0, 0, 0.6))
    d('dark', (0, 0, 0), (0.09, 3.82, 0.36), 0.02)


# ---------------------------------------------------------------- pod bay
def build_podbay():
    rng = random.Random(21)
    floor(-4.6, 4.6, -4.4, 4.4, 1.15, 0)
    for r, m in ((1.02, 'steel'), (1.55, 'dark')):
        for k in range(36):
            a = k / 36 * TAU
            box(m, (math.cos(a) * r, 0.0, -1.5 + math.sin(a) * r), (0.1, 0.02, TAU * r / 36 - 0.02), 0.006, 1, (0, -a, 0))
    for k in range(48):
        a = k / 48 * TAU
        box('dark', (math.cos(a) * 1.28, -0.004, -1.5 + math.sin(a) * 1.28), (0.42, 0.02, 0.045), 0.006, 1, (0, -a, 0), detail=True)
    # back wall (z = -4.4)
    box('under', (0, 2.5, -4.55), (9.5, 5, 0.2), 0)
    for i in range(5):
        cx = -3.8 + i * 1.9
        for y0, y1, m in ((0.05, 1.0, 'dark'), (1.07, 2.9, 'paint'), (2.97, 5.0, 'steel')):
            box(m, (cx, (y0 + y1) / 2, -4.38), (1.62, y1 - y0, 0.1), 0.035, 2)
            box(m, (cx, (y0 + y1) / 2, -4.32), (1.18, (y1 - y0) * 0.68, 0.05), 0.018, 2)
            bolts([(cx + sx * 0.7, y, -4.31) for sx in (-1, 1) for y in (y0 + 0.1, y1 - 0.1)], 'z')
    for i in range(6):
        x = -4.55 + i * 1.82
        box('steel', (x, 2.5, -4.22), (0.2, 5, 0.28), 0.045, 2)
        box('dark', (x, 2.5, -4.06), (0.07, 5, 0.06), 0.012)
        bolts([(x, y, -4.02) for y in (0.4, 1.4, 2.4, 3.4, 4.4)], 'z', 0.028)
    for x, m in ((-2.75, 'strip'), (-0.95, 'lamp'), (0.95, 'strip'), (2.75, 'lamp')):
        box('dark', (x + 0.62, 2.55, -4.2), (0.16, 0.62, 0.08), 0.025)
        box(m, (x + 0.62, 2.55, -4.15), (0.07, 0.48, 0.04), 0.014)
    vent((-2.85, 1.85, -4.26), 0.9, 0.62, axis='z', face=1)
    vent((2.85, 1.85, -4.26), 0.9, 0.62, axis='z', face=1)
    for y, r, m in ((3.25, 0.11, 'rust'), (3.55, 0.06, 'steel'), (0.22, 0.08, 'olive')):
        cyl(m, (0, y, -4.06), r, 9.2, axis='x', n=14, smooth=True)
        for k in range(6):
            cyl('dark', (-3.9 + k * 1.55, y, -4.06), r * 1.35, 0.09, axis='x', n=14)
    console((-2.0, 0, -2.75), 0.0, 0.95)
    console((2.2, 0, -3.75), 0.0, 1.3)
    # side walls, door in the +X wall around z = 1.8
    for s in (-1, 1):
        for zc, w in ((-3.25, 2.3), (-0.95, 2.3), (1.8, 2.3), (3.67, 1.45)):
            if s > 0 and abs(zc - 1.8) < 0.1:
                box('under', (4.7, 3.9, zc), (0.2, 2.2, w), 0)
                box('paint', (4.55, 3.95, zc), (0.1, 2.05, w - 0.1), 0.035)
                continue
            wall_bay(s, s * 4.68, zc, w, 5.0, rng)
    for dz in (-0.45, 0.45):
        box('dark', (4.62, 1.4, 1.8 + dz), (0.12, 2.76, 0.86), 0.035)
        box('paint', (4.54, 1.4, 1.8 + dz), (0.04, 2.3, 0.6), 0.015)
    box('strip', (4.52, 1.4, 1.8), (0.02, 2.5, 0.07), 0.006)
    box('strip', (4.5, 2.72, 1.8), (0.02, 0.07, 1.6), 0.006)
    for dz in (-1.02, 1.02):
        box('steel', (4.45, 1.45, 1.8 + dz), (0.34, 2.9, 0.22), 0.05, 3)
        for k in range(6):
            box('hazard', (4.27, 0.3 + k * 0.45, 1.8 + dz), (0.02, 0.18, 0.2), 0.003, 1, (0.6, 0, 0))
    box('steel', (4.45, 2.95, 1.8), (0.36, 0.3, 2.26), 0.06, 3)
    box('dark', (4.3, 1.5, 3.15), (0.1, 0.34, 0.22), 0.025)
    box('screen', (4.24, 1.55, 3.15), (0.02, 0.14, 0.13), 0.004, 1)
    # gear lockers on the -X wall
    for k in range(4):
        z = 0.35 + k * 0.62
        box('olive', (-4.26, 1.05, z), (0.46, 2.1, 0.58), 0.035, 2)
        box('paint', (-4.015, 1.05, z), (0.025, 1.96, 0.5), 0.012, 2)
        for j in range(6):
            box('dark', (-4.0, 1.72 + j * 0.045, z), (0.015, 0.018, 0.3), 0.003, 1, detail=True)
        box('steel', (-3.99, 1.1, z + 0.17), (0.04, 0.2, 0.035), 0.01, detail=True)
        box('hazard', (-4.0, 1.45, z), (0.012, 0.09, 0.2), 0.003, 1, detail=True)
    crate((-3.95, 0.4, -3.6), (0.85, 0.8, 0.85), 0.15)
    crate((-4.1, 1.07, -3.65), (0.55, 0.52, 0.6), -0.3, 'paint')
    crate((4.05, 0.4, -3.55), (0.9, 0.8, 0.9), -0.1)
    barrel(4.15, -2.55)
    barrel(-4.15, -2.6, 'olive')
    crate((4.1, 0.3, -0.9), (0.6, 0.6, 0.8), 0.1, 'paint')
    # floor cables from the pod to the walls
    for i, (ex, ez) in enumerate(((-4.3, -3.0), (-3.2, -4.0), (-1.9, -3.2), (1.9, -4.0), (3.4, -4.0), (4.3, -1.8))):
        sx = -0.6 if ex < 0 else 0.6
        tube('rubber', [(sx, 0.2, -1.8 - 0.05 * i), (sx * 1.9, 0.035, -2.1 - 0.1 * i), ((sx * 1.9 + ex) / 2, 0.03, ez + 0.3), (ex, 0.04, ez), (ex * 1.02, 0.6, ez - 0.1)],
             0.02 + 0.008 * (i % 3), 6, 7, detail=True)
    for k in range(6):
        x = -3.6 + k * 0.1
        tube('rubber', [(x, 5.0, -4.0), (x + 0.3, 4.1 - 0.12 * k, -4.0), (x + 1.3, 3.9, -4.0), (x + 2.0, 5.0, -4.0)], 0.018, 6, 8, detail=True)
    # overhead lamp ring above the pod
    for k in range(24):
        a = k / 24 * TAU
        box('dark', (math.cos(a) * 1.0, 3.12, -1.5 + math.sin(a) * 1.0), (0.16, 0.08, 0.27), 0.02, 2, (0, -a, 0))
        if k % 3 == 0:
            box('strip', (math.cos(a) * 1.0, 3.07, -1.5 + math.sin(a) * 1.0), (0.1, 0.03, 0.18), 0.008, 1, (0, -a, 0))


def export(filename):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    m = bpy.data.materials.new('kit')
    for name, b in BUCKETS.items():
        me = bpy.data.meshes.new(name)
        me.from_pydata(b['v'], [], b['f'])
        me.polygons.foreach_set('use_smooth', [True] * len(b['s']))
        acc = [Vector() for _ in me.vertices]
        for poly in me.polygons:
            for vi in poly.vertices:
                acc[vi] += poly.normal * (poly.area * poly.area)  # the big face wins: flat panels, soft edges
        me.normals_split_custom_set_from_vertices([a.normalized() for a in acc])
        col = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
        for i, v in enumerate(me.vertices):
            n = noise.noise(v.co * 1.7) * 0.5 + noise.noise(v.co * 7.0) * 0.25
            low = max(0.0, 1.0 - v.co.z / 1.4)  # grime gathers near the floor
            g = min(1.0, max(0.25, 0.86 + n * 0.45 - low * 0.22))
            col.data[i].color = (g, g * 0.985, g * 0.965, 1)
        mm = bpy.data.materials.get(b['mat']) or bpy.data.materials.new(b['mat'])
        me.materials.append(mm)
        o = bpy.data.objects.new(name, me)
        bpy.context.collection.objects.link(o)
    path = os.path.join(OUT, filename)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True, export_texcoords=False,
                              export_normals=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False,
                              export_active_vertex_color_when_no_material=True)
    pack_static(path)
    core = det = 0
    for name, b in BUCKETS.items():
        t = sum(len(f) - 2 for f in b['f'])
        if name.startswith('detail_'):
            det += t
        else:
            core += t
    print(f'KIT {filename}: tris core {core} detail {det} total {core + det}, {os.path.getsize(path)} bytes')


for fn, out in ((build_hall, 'base_hall.glb'), (build_podbay, 'base_podbay.glb')):
    BUCKETS.clear()
    fn()
    export(out)
