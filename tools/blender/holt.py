"""Holt as he comes out of stasis: a form fitting undersuit with raised seams, collar, cuffs and the
wrist band, bare head and hands. No armour, no weapon.

The body is lofted from anatomical cross sections around the soldier skeleton, merged with a voxel
remesh and weighted from the original body, so the original clips drive it.
"""

import math

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import geo
import hands
import heads
from geo import Part, lerp, torus, tube

PALETTE = {
    'suit': ('#3a4452', 0.62, 0.05, 'wool', 0.06, None),
    'panel': ('#222830', 0.58, 0.1, 'leather', 0.08, None),
    'piping': ('#7d8a99', 0.38, 0.45, 'grain', 0.0, None),
    'band': ('#0d2023', 0.34, 0.7, 'metal', 0.2, None),
    'glow': ('#46d8d2', 0.3, 0.0, None, 0.0, '#2fb8b2'),
}

# z, half width, depth in front, depth behind, centre y
TORSO = (
    (0.885, 0.085, 0.070, 0.080, -0.050), (0.930, 0.150, 0.088, 0.108, -0.050),
    (0.990, 0.152, 0.092, 0.104, -0.050), (1.070, 0.132, 0.090, 0.084, -0.048),
    (1.140, 0.134, 0.092, 0.084, -0.047), (1.220, 0.150, 0.100, 0.092, -0.045),
    (1.300, 0.172, 0.114, 0.098, -0.044), (1.370, 0.183, 0.112, 0.100, -0.043),
    (1.430, 0.182, 0.088, 0.092, -0.043), (1.480, 0.128, 0.068, 0.078, -0.042),
    (1.520, 0.066, 0.062, 0.064, -0.043), (1.548, 0.060, 0.058, 0.060, -0.044),
)
# x along the arm (left), radius, centre y, centre z
ARM = ((0.130, 0.072, -0.052, 1.424), (0.190, 0.067, -0.057, 1.428), (0.250, 0.056, -0.056, 1.431),
       (0.315, 0.043, -0.055, 1.432), (0.350, 0.041, -0.057, 1.432), (0.395, 0.047, -0.062, 1.432),
       (0.470, 0.037, -0.072, 1.432), (0.545, 0.029, -0.082, 1.432), (0.570, 0.028, -0.085, 1.432))
# z, radius, centre x (left), centre y
LEG = ((0.970, 0.080, 0.084, -0.050), (0.880, 0.090, 0.098, -0.052), (0.760, 0.075, 0.112, -0.062),
       (0.620, 0.058, 0.119, -0.076), (0.540, 0.049, 0.121, -0.084), (0.480, 0.052, 0.121, -0.082),
       (0.390, 0.058, 0.121, -0.072), (0.260, 0.044, 0.121, -0.068), (0.130, 0.035, 0.121, -0.068),
       (0.080, 0.037, 0.121, -0.070))


def _interp(table, z):
    rows = sorted(table, key=lambda r: r[0])
    if z <= rows[0][0]:
        return rows[0][1:]
    for a, b in zip(rows, rows[1:]):
        if z <= b[0]:
            t = (z - a[0]) / (b[0] - a[0])
            return tuple(lerp(x, y, t) for x, y in zip(a[1:], b[1:]))
    return rows[-1][1:]


def _muscle(x, z, front):
    """Pecs, sternum, abdomen and spine furrow relief added to the torso surface."""
    ax = abs(x)

    def g(cx, cz, sx, sz):
        return math.exp(-((ax - cx) / sx) ** 2 - ((z - cz) / sz) ** 2)

    if front:
        out = 0.011 * g(0.072, 1.335, 0.055, 0.045) - 0.005 * g(0.0, 1.31, 0.016, 0.07)
        out += sum(0.0036 * g(0.034, h, 0.022, 0.022) for h in (1.215, 1.165, 1.115))
        out -= 0.0036 * g(0.0, 1.14, 0.010, 0.09)
        return out
    return 0.008 * g(0.085, 1.37, 0.06, 0.07) - 0.008 * g(0.0, 1.25, 0.018, 0.2) + 0.012 * g(0.06, 0.95, 0.05, 0.05)


def _loft(bm, rings):
    vv = [[bm.verts.new(p) for p in ring] for ring in rings]
    n = len(vv[0])
    for a, b in zip(vv, vv[1:]):
        for k in range(n):
            bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
    bm.faces.new(vv[0][::-1])
    bm.faces.new(vv[-1])


def body_mesh(tris):
    """Torso, arms and legs as one smooth surface."""
    bm = bmesh.new()
    seg = 48
    rings = []
    for i in range(70):
        z = lerp(TORSO[0][0], TORSO[-1][0], i / 69)
        w, fd, bd, cy = _interp(TORSO, z)
        ring = []
        for k in range(seg):
            a = 2 * math.pi * k / seg
            sa, ca = math.sin(a), math.cos(a)
            x = w * math.copysign(abs(sa) ** 0.82, sa)
            d = (fd if ca > 0 else bd) * math.copysign(abs(ca) ** 0.82, ca)
            relief = _muscle(x, z, ca > 0) * abs(ca) ** 0.5
            ring.append(Vector((x, cy - d - math.copysign(relief, ca), z)))
        rings.append(ring)
    _loft(bm, rings)
    for sx in (1, -1):
        rings = []
        for i in range(44):
            x = lerp(ARM[0][0], ARM[-1][0], i / 43)
            r, cy, cz = _interp(ARM, x)
            rings.append([Vector((sx * x, cy + math.cos(a) * r, cz + math.sin(a) * r * 0.95))
                          for a in (2 * math.pi * k / 28 * sx for k in range(28))])
        _loft(bm, rings)
        rings = []
        for i in range(60):
            z = lerp(LEG[-1][0], LEG[0][0], i / 59)
            r, cx, cy = _interp(LEG, z)
            calf = 0.008 * math.exp(-((z - 0.40) / 0.08) ** 2)
            rings.append([Vector((sx * cx + math.cos(a) * r, cy + math.sin(a) * r + calf * max(0, math.sin(a)), z))
                          for a in (2 * math.pi * k / 28 for k in range(28))])
        _loft(bm, rings)
        # Deltoid cap.
        res = bmesh.ops.create_icosphere(bm, subdivisions=3, radius=0.066)
        bmesh.ops.translate(bm, verts=res['verts'], vec=(sx * 0.172, -0.052, 1.418))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('holtbody')
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new('holtbody', me)
    bpy.context.scene.collection.objects.link(obj)
    mod = obj.modifiers.new('remesh', 'REMESH')
    mod.mode = 'VOXEL'
    mod.voxel_size = 0.006
    smooth = obj.modifiers.new('smooth', 'SMOOTH')
    smooth.factor = 0.7
    smooth.iterations = 8
    dg = bpy.context.evaluated_depsgraph_get()
    dense = bpy.data.meshes.new_from_object(obj.evaluated_get(dg), depsgraph=dg)
    obj.modifiers.clear()
    obj.data = dense
    dec = obj.modifiers.new('dec', 'DECIMATE')
    dec.ratio = min(1.0, tris / max(1, sum(len(p.vertices) - 2 for p in dense.polygons)))
    dg = bpy.context.evaluated_depsgraph_get()
    final = bpy.data.meshes.new_from_object(obj.evaluated_get(dg), depsgraph=dg)
    verts = [v.co.copy() for v in final.vertices]
    faces = [list(p.vertices) for p in final.polygons]
    bpy.data.objects.remove(obj)
    return verts, faces


def bone_heads(arm):
    """Rest position of every bone, keyed by its glTF name (no dots)."""
    m = arm.matrix_world
    return {b.name.replace('.', ''): (m @ b.head_local, m @ b.tail_local) for b in arm.data.bones}


def skin_hands(arm, tris=2600):
    """Bare hands on the rig's finger joints. Each rig chain starts with a metacarpal at the wrist."""
    at = bone_heads(arm)
    parts = []
    for s in ('L', 'R'):
        chains, bones = {}, {'wrist': f'Wrist{s}', 'meta': {}}
        for name in ('index', 'middle', 'ring', 'pinky'):
            rig = name.title()
            pts = [at[f'{rig}{i}{s}'][0] for i in (2, 3, 4)]
            pts.append(pts[-1] + (pts[-1] - pts[-2]) * 0.85)
            chains[name] = pts
            bones[name] = [f'{rig}{i}{s}' for i in (2, 3, 4)]
            bones['meta'][name] = f'{rig}1{s}'
        thumb = [at[f'Thumb{i}{s}'][0] for i in (1, 2, 3)]
        chains['thumb'] = [thumb[0].lerp(thumb[1], 0.45), thumb[1], thumb[2], thumb[2] + (thumb[2] - thumb[1]) * 1.1]
        bones['thumb'] = [f'Thumb{i}{s}' for i in (1, 2, 3)]
        wrist = at[f'Wrist{s}'][0]
        stub = wrist + (at[f'LowerArm{s}'][0] - wrist).normalized() * 0.04
        hand = hands.Hand(wrist, stub, chains, (0, 0, 1), bones, unit=0.01, scale=0.8)
        parts += hands.bare(hand, tuple(heads.lin(heads.LOOKS['holt']['skin'])), tris=tris, boost=1.5)
    return parts


def outfit(ctx, meshes, arm):
    verts, faces = body_mesh(15000)
    bvh = BVHTree.FromPolygons(verts, faces)
    def weigh(p):
        s = 'L' if p.x > 0 else 'R'
        if abs(p.x) > 0.175 and p.z > 1.3:
            return ctx.arm[s].transfer(p)
        if p.z < 0.9:
            return ctx.leg[s].transfer(p)
        if p.z < 1.02:
            return ctx.hips.transfer(p)
        return ctx.torso.transfer(p)

    surfaces = []
    for f in faces:
        c = sum((verts[i] for i in f), Vector()) / len(f)
        ax = abs(c.x)
        dark = (
            (c.z < 1.30 and c.z > 1.0 and ax > 0.098)  # flanks
            or (ax < 0.17 and c.z > 1.445)  # yoke
            or (c.z < 0.9 and abs(ax - _interp(LEG, c.z)[1]) < 0.035 and c.y > -0.05)  # back of the leg
            or (c.z < 0.14)  # soft boots
            or (0.385 < ax < 0.47 and c.z > 1.3 and c.y < -0.062)  # forearm panel
            or (0.47 < c.z < 0.58 and c.y < -0.11)  # knee
        )
        surfaces.append('panel' if dark else 'suit')
    body = Part(verts, faces, 'suit', weigh, boost=1.0)
    body.face_surfaces = surfaces
    out = [body]

    def hug(p, lift=0.0015):
        hit, n, _i, _d = bvh.find_nearest(p)
        return hit + n * lift

    def seam(points, radius=0.0036, surface='piping', steps=26, **kw):
        pts = [Vector(p) for p in points]
        path = []
        for i in range(steps):
            f = i / (steps - 1) * (len(pts) - 1)
            k = min(int(f), len(pts) - 2)
            path.append(hug(pts[k].lerp(pts[k + 1], f - k)))
        out.append(tube(path, radius, surface, weigh, segments=6, caps=False, **kw))

    for sx in (1, -1):
        # Front princess seam from the shoulder over the chest down to the hip.
        seam([(sx * 0.105, -0.12, 1.47), (sx * 0.075, -0.19, 1.34), (sx * 0.06, -0.17, 1.2),
              (sx * 0.075, -0.16, 1.05), (sx * 0.06, -0.16, 0.95)])
        seam([(sx * 0.19, -0.05, 1.36), (sx * 0.14, -0.05, 1.12), (sx * 0.19, -0.05, 0.95)])  # side
        seam([(sx * 0.06, -0.03, 1.55), (sx * 0.13, -0.045, 1.51), (sx * 0.2, -0.055, 1.50),
              (sx * 0.3, -0.055, 1.48), (sx * 0.4, -0.065, 1.48), (sx * 0.55, -0.083, 1.463)])  # top of arm
        seam([(sx * 0.21, -0.06, 1.36), (sx * 0.33, -0.056, 1.39), (sx * 0.54, -0.082, 1.403)],
             radius=0.0026, detail=True)
        seam([(sx * 0.19, -0.05, 0.93), (sx * 0.19, -0.06, 0.76), (sx * 0.18, -0.08, 0.54),
              (sx * 0.18, -0.07, 0.39), (sx * 0.165, -0.068, 0.12)], steps=34)  # outer leg
        seam([(sx * 0.02, -0.11, 0.9), (sx * 0.05, -0.14, 0.76), (sx * 0.09, -0.16, 0.56),
              (sx * 0.1, -0.15, 0.4), (sx * 0.115, -0.11, 0.14)], radius=0.0028, steps=30, detail=True)
        # Back seam.
        seam([(sx * 0.08, 0.05, 1.47), (sx * 0.055, 0.06, 1.25), (sx * 0.035, 0.04, 1.02)], radius=0.003)
        # Cuffs at wrist and ankle.
        for x, r in ((0.548, 0.031), (0.532, 0.032)):
            _r, cy, cz = _interp(ARM, x)
            out.append(torus((sx * x, cy, cz), (1, 0, 0), r, 0.0045, 'panel', f'LowerArm{"L" if sx > 0 else "R"}',
                             seg=26, side=7))
        r, cx, cy = _interp(LEG, 0.14)
        out.append(torus((sx * cx, cy, 0.14), (0, 0, 1), r + 0.004, 0.006, 'piping',
                         f'LowerLeg{"L" if sx > 0 else "R"}', seg=24, side=6))
        # Soft boot foot.
        rows, cols = 9, 16

        def foot(u, v, sx=sx):
            y = -0.235 + v * 0.215
            w = 0.052 * math.sin(math.pi * min(1.0, 0.14 + v * 0.8)) ** 0.6
            h = lerp(0.055, 0.115, geo.smoothstep(0.35, 0.95, v))
            if v < 0.14:
                h *= 0.55 + 3.2 * v
            a = u * 2 * math.pi
            sa, ca = math.sin(a), math.cos(a)
            return Vector((sx * 0.121 + ca * w, y, max(0.004, h * 0.5 + sa * h * 0.55)))

        def fw(p, s='L' if sx > 0 else 'R'):
            k = geo.smoothstep(0.07, 0.15, p.z)
            return {f'LowerLeg{s}': k, f'Foot{s}': 1 - k}

        out.append(geo.surface_grid(foot, cols, rows, 'panel', fw, closed=True))
        for v in (0.0, 1.0):  # close the toe and heel
            cap = [foot(i / cols, v, sx) for i in range(cols)]
            out.append(Part(cap, [list(range(cols))[::-1] if (v == 0.0) else list(range(cols))], 'panel', fw))
    # Centre closure, waist seam and collar.
    seam([(0.0, -0.11, 1.5), (0.0, -0.18, 1.33), (0.0, -0.16, 1.16), (0.0, -0.17, 0.95)], radius=0.0048,
         surface='panel', steps=34)
    seam([(0.009, -0.11, 1.5), (0.009, -0.18, 1.33), (0.009, -0.16, 1.16), (0.009, -0.17, 0.95)], radius=0.0018,
         steps=34, detail=True)
    for z in (1.035, 1.06):
        ring = [hug(Vector((math.sin(a) * 0.2, -0.048 - math.cos(a) * 0.14, z)))
                for a in (2 * math.pi * i / 48 for i in range(48))]
        out.append(tube(ring + ring[:1], 0.0032, 'piping', weigh, segments=6, caps=False))

    def collar(u, v, grow=0.0):
        a = lerp(0.16, 2 * math.pi - 0.16, u)
        r = 0.062 + 0.004 * v + grow
        return Vector((math.sin(a) * r, -0.047 - math.cos(a) * (r + 0.002), 1.51 + 0.05 * v - 0.012 * math.cos(a)))

    def neck_w(p):
        return {'Neck': 0.4, 'Chest': 0.6}

    out.append(geo.surface_grid(collar, 34, 3, 'panel', neck_w, thick=0.008, center=(0, -0.047, 1.52), bevel=0.002))
    out.append(tube([collar(i / 34, 1.0, -0.002) for i in range(35)], 0.0032, 'piping', neck_w, segments=6))
    # Wrist band on the left forearm: the Escapement mount.
    _r, cy, cz = _interp(ARM, 0.50)
    for x, minor, surf in ((0.482, 0.006, 'band'), (0.496, 0.009, 'band'), (0.510, 0.006, 'band'),
                           (0.4965, 0.0022, 'glow')):
        major = _interp(ARM, x)[0] + (0.0085 if surf == 'glow' else 0.002)
        out.append(torus((x, cy + (0.50 - x) * 0.13, cz), (1, 0, 0), major, minor, surf, 'LowerArmL', seg=28, side=8))
    # Head, neck and hands.
    def head_w(p):
        k = geo.smoothstep(1.56, 1.62, p.z)
        return {'Head': k, 'Neck': 1 - k} if k < 1 else {'Head': 1.0}

    out += heads.head('holt', weights=head_w)
    out += heads.neck_skin(heads.LOOKS['holt'], head_w)
    out += skin_hands(arm)
    return out
