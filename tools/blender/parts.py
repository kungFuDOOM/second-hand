"""Outfit pieces for the four soldier variants (see soldiers.py).

Coordinates are metres in the bind (T) pose: Z up, front -Y, the soldier's left is +X.
"""

import math

from mathutils import Vector

import geo
from geo import box, disc, lerp, shell, smoothstep, surface_grid, torus, tube

FRONT = (0, -1, 0)
UP = Vector((0, 0, 1))
HEAD_C = Vector((0.0, -0.048, 1.69))


def S(sx):
    return 'L' if sx > 0 else 'R'


def on(src, z, ang_x, out=0.0, center_y=-0.045):
    """Point and outward normal on a torso region at height z; ang_x in degrees, 0 = front."""
    a = math.radians(ang_x)
    d = Vector((math.sin(a), -math.cos(a), 0.0))
    c = Vector((0.0, center_y, z))
    r = src.radius(c, d) or 0.12
    return c + d * (r + out), d


# ---------------------------------------------------------------------------------------------
# Under suit, gloves, boots
# ---------------------------------------------------------------------------------------------

def gloves(ctx, surface='leather', plates='plate'):
    parts = []
    for sx in (1, -1):
        s = S(sx)
        # Cuff with a strap.
        parts.append(shell(ctx.arm[s], (sx * 0.50, -0.072, 1.432), (sx * 0.575, -0.086, 1.432), UP,
                           0, 360, offset=0.009, thick=0.008, surface=surface, nu=18, nv=3))
        parts.append(shell(ctx.arm[s], (sx * 0.53, -0.078, 1.432), (sx * 0.548, -0.081, 1.432), UP,
                           0, 360, offset=0.013, thick=0.005, surface='strap', nu=18, nv=1, detail=True))
        # Back of hand plate and knuckle guards (the hand faces down in the T pose, back is up).
        parts.append(box((sx * 0.63, -0.088, 1.464), (0.07, 0.062, 0.014), plates, f'Wrist{s}',
                         bevel=0.006, detail=True))
        for bone, y in (('Index', -0.116), ('Middle', -0.089), ('Ring', -0.060), ('Pinky', -0.037)):
            parts.append(box((sx * 0.695, y, 1.458), (0.024, 0.022, 0.012), plates, f'{bone}1{s}',
                             bevel=0.004, seg=1, detail=True))
    return parts


def boots(ctx, surface='boot', cap='plate'):
    parts = []
    for sx in (1, -1):
        s = S(sx)
        x = sx * 0.121
        foot, leg = f'Foot{s}', ctx.leg[s]
        # Sole: stadium outline extruded with a heel step.
        def outline(u, z, grow=0.0):
            a = u * 2 * math.pi
            cx, sy = math.cos(a), math.sin(a)
            px = x + math.copysign(abs(cx) ** 0.7, cx) * (0.075 + grow)
            py = -0.115 + math.copysign(abs(sy) ** 0.8, sy) * (0.165 + grow)
            return Vector((px, py, z))

        for z0, z1, grow, surf in ((0.0, 0.022, 0.006, 'rubber'), (0.022, 0.04, -0.002, 'strap')):
            parts.append(surface_grid(lambda u, v, z0=z0, z1=z1, g=grow: outline(u, lerp(z0, z1, v), g),
                                      18, 1, surf, foot, thick=0.03, center=(x, -0.115, (z0 + z1) / 2),
                                      bevel=0.004, closed=True))
        for i in range(4):
            parts.append(box((x, -0.23 + i * 0.075, 0.004), (0.14, 0.026, 0.009), 'rubber', foot,
                             detail=True))
        # Upper: a lofted last from heel to toe.
        def upper(u, v, x=x):
            ys = -0.268 + v * 0.3
            h = 0.075 + 0.085 * smoothstep(0.35, 0.75, v)
            w = 0.07 * (0.75 + 0.25 * math.sin(math.pi * min(1, v * 0.9 + 0.08)))
            if v < 0.1:
                h *= 0.45 + 5.5 * v
                w *= 0.6 + 4 * v
            if v > 0.92:
                w *= 1 - (v - 0.92) * 4
            a = math.pi * u
            return Vector((x + math.cos(a) * w, ys, 0.035 + math.sin(a) ** 0.6 * h))

        parts.append(surface_grid(upper, 12, 10, surface, foot, thick=0.02, center=(x, -0.11, 0.02)))
        parts.append(surface_grid(lambda u, v: upper(u, v * 0.2) + Vector((0, -0.003, 0.004)), 14, 4,
                                  cap, foot, thick=0.012, center=(x, -0.2, 0.0), bevel=0.003))
        # Shaft up the shin with padded collar, laces and two buckled straps.
        parts.append(shell(leg, (x, -0.066, 0.11), (x, -0.082, 0.33), FRONT, 0, 360, offset=0.014,
                           thick=0.012, surface=surface, nu=20, nv=6, groove_v=(0.33, 0.66), radius=0.052,
                           weights=_blend_foot(s)))
        parts.append(torus((x, -0.08, 0.33), (0, 0, 1), 0.072, 0.01, 'strap', f'LowerLeg{s}', seg=14, side=6))
        for i in range(4):
            z = 0.14 + i * 0.038
            y = -0.068 - 0.09 + i * 0.004
            for d in (1, -1):
                parts.append(tube([(x - 0.022, y, z - 0.011 * d), (x + 0.022, y, z + 0.011 * d)],
                                  0.0035, 'strap', f'LowerLeg{s}', segments=5, detail=True))
        for z in (0.17, 0.27):
            parts.append(shell(leg, (x, -0.074, z), (x, -0.076, z + 0.022), FRONT, 0, 360, offset=0.02, radius=0.055,
                               thick=0.006, surface='strap', nu=18, nv=1, detail=True,
                               weights=f'LowerLeg{s}'))
            parts.append(box((x + sx * 0.079, -0.08, z + 0.011), (0.014, 0.03, 0.028), 'metal',
                             f'LowerLeg{s}', bevel=0.003, detail=True))
    return parts


def _blend_foot(s):
    def w(p):
        k = smoothstep(0.1, 0.22, p.z)
        return {f'LowerLeg{s}': k, f'Foot{s}': 1 - k}
    return w


# ---------------------------------------------------------------------------------------------
# Torso: layered vest, pouches, belt
# ---------------------------------------------------------------------------------------------

def pouch(ctx, z, ang, size, surface='webbing', out=0.0, open_top=False, weights=None):
    """Pouch with flap, strap and snap, sitting on the vest at (z, ang)."""
    p, n = on(ctx.torso, z, ang, out + size[1] * 0.5)
    w = weights or ctx.torso.transfer(p)
    rot = geo._orient(n)
    out_ = [box(p, size, surface, w, normal=n, bevel=0.012, seg=2, puff=0.008)]
    up = Vector((0, 0, 1))
    front = p + n * (size[1] * 0.5 + 0.006)
    if not open_top:
        out_.append(box(front + up * size[2] * 0.3 - n * 0.002, (size[0] * 1.04, 0.012, size[2] * 0.36),
                        surface, w, normal=n, bevel=0.005, detail=True))
        out_.append(box(front + up * size[2] * 0.12 + n * 0.005, (0.016, 0.008, 0.035), 'strap', w,
                        normal=n, bevel=0.002, seg=1, detail=True))
        out_.append(disc(front + up * size[2] * 0.14 + n * 0.012, n, 0.006, 0.006, 'metal', w,
                         detail=True, segments=10))
    else:
        # Magazines standing proud of an open pouch.
        side = rot @ Vector((1, 0, 0))
        out_.append(box(p + up * (size[2] * 0.62), (size[0] * 0.7, size[1] * 0.55, size[2] * 0.3),
                        'gunmetal', w, normal=n, bevel=0.004, detail=True))
        out_.append(tube([front - side * size[0] * 0.5 + up * 0.015, front + side * size[0] * 0.5 + up * 0.015],
                         0.005, 'strap', w, segments=6, detail=True))
    return out_


def vest(ctx, carrier='webbing', plate='plate', accent='accent', heavy=True):
    t = ctx.torso
    a, b = (0, -0.045, 1.04), (0, -0.045, 1.465)
    parts = []

    def armhole(u):
        side = abs(math.sin(u * 2 * math.pi))
        front = max(0.0, math.cos(u * 2 * math.pi))
        return (0.0, 1.0 - 0.3 * smoothstep(0.55, 0.95, side) - 0.14 * smoothstep(0.93, 1.0, front))

    parts.append(shell(t, a, b, FRONT, 0, 360, offset=0.012, thick=0.016, surface=carrier, nu=40,
                       nv=12, edge=armhole, groove_v=(0.22, 0.5), smooth=5))
    # Shoulder straps over the collarbones.
    for sx in (1, -1):
        def strap(u, v, sx=sx, lift=0.0, hw=0.033):
            x = sx * (0.085 + (u - 0.5) * 2 * hw)
            pts = [(-0.175, 1.38), (-0.155, 1.445), (-0.09, 1.505), (-0.03, 1.515), (0.035, 1.49),
                   (0.085, 1.42), (0.095, 1.36)]
            f = v * (len(pts) - 1)
            i = min(int(f), len(pts) - 2)
            y = lerp(pts[i][0], pts[i + 1][0], f - i)
            z = lerp(pts[i][1], pts[i + 1][1], f - i)
            return Vector((x, y, z + lift))

        parts.append(surface_grid(strap, 4, 14, carrier, t.transfer, thick=0.018,
                                  center=(sx * 0.085, -0.04, 1.36), bevel=0.004))
        parts.append(surface_grid(lambda u, v: strap(u, 0.2 + v * 0.55, lift=0.012, hw=0.02), 2, 8, plate,
                                  t.transfer, thick=0.012, center=(sx * 0.085, -0.04, 1.36), bevel=0.004,
                                  detail=True))
        parts.append(box((sx * 0.085, -0.19, 1.385), (0.05, 0.022, 0.042), 'metal', 'Chest', bevel=0.005,
                         detail=True))
    if heavy:
        # Front plate: sculpted outline, panel lines.
        def chest_edge(u):
            k = abs(u - 0.5) * 2
            return (0.12 * k * k - 0.02, 1.0 - 0.24 * smoothstep(0.45, 1.0, k))

        parts.append(shell(t, (0, -0.045, 1.235), (0, -0.045, 1.43), FRONT, -58, 58, offset=0.038,
                           thick=0.026, surface=plate, nu=18, nv=8, edge=chest_edge,
                           groove_u=(0.2, 0.8), groove_v=(0.3,), bevel=0.007, bulge=0.012, smooth=8,
                           weights='Chest', boost=1.6))
        # Segmented abdomen plates.
        for i, z in enumerate((1.19, 1.135, 1.082)):
            half = 44 - i * 5
            parts.append(shell(t, (0, -0.045, z - 0.022), (0, -0.045, z + 0.022), FRONT, -half, half,
                               offset=0.034 - i * 0.004, thick=0.018, surface=plate, nu=12, nv=2,
                               groove_u=(0.5,), bevel=0.006, smooth=6))
        # Back plate and power pack.
        parts.append(shell(t, (0, -0.045, 1.14), (0, -0.045, 1.43), FRONT, 118, 242, offset=0.036,
                           thick=0.024, surface=plate, nu=18, nv=9, groove_u=(0.25, 0.75),
                           groove_v=(0.6,), bevel=0.007, smooth=8, weights='Chest'))
        p, n = on(t, 1.29, 180, 0.07)
        parts.append(box(p, (0.19, 0.075, 0.2), plate, 'Chest', normal=n, bevel=0.02, seg=3))
        for dx in (-0.055, 0.0, 0.055):
            parts.append(box(p + n * 0.041 + Vector((dx, 0, 0.0)), (0.028, 0.012, 0.13), 'gunmetal', 'Chest',
                             bevel=0.004, detail=True))
        parts.append(box(p + n * 0.04 + Vector((0, 0, 0.08)), (0.1, 0.008, 0.012), accent, 'Chest',
                         bevel=0.002, detail=True))
        for sx in (1, -1):
            parts.append(tube([p + Vector((sx * 0.08, 0, 0.09)), (sx * 0.12, 0.1, 1.44), (sx * 0.085, 0.045, 1.53),
                               (sx * 0.075, -0.015, 1.57)], 0.009, 'rubber', 'Chest', segments=8,
                              detail=True))
        # Accent bar, fasteners.
        for ang in (-30, 30):
            q, qn = on(t, 1.405, ang, 0.046)
            parts.append(disc(q, qn, 0.008, 0.008, 'metal', 'Chest', detail=True))
    # Magazine row, admin pouch, side utility pouches.
    for ang in (-27, 0, 27):
        parts += pouch(ctx, 1.115, ang, (0.07, 0.045, 0.11), out=0.04 if heavy else 0.012, open_top=True)
    for ang, size in ((-78, (0.075, 0.05, 0.095)), (78, (0.075, 0.05, 0.095)), (-118, (0.08, 0.045, 0.11)),
                      (118, (0.08, 0.045, 0.11))):
        parts += pouch(ctx, 1.12, ang, size, out=0.014)
    # Cummerbund straps.
    for z in (1.065, 1.2):
        parts.append(shell(t, (0, -0.045, z), (0, -0.045, z + 0.02), FRONT, 0, 360, offset=0.03,
                           thick=0.006, surface='strap', nu=36, nv=1, detail=True, smooth=4))
    return parts


def belt(ctx, buckle='metal', surface='strap', pouches=True):
    t = ctx.hips
    parts = [shell(t, (0, -0.05, 0.95), (0, -0.05, 1.02), FRONT, 0, 360, offset=0.018, thick=0.016,
                   surface=surface, nu=36, nv=2, smooth=4, weights='Hips')]
    p, n = on(t, 0.985, 0, 0.028, -0.05)
    parts.append(box(p, (0.07, 0.016, 0.052), buckle, 'Hips', normal=n, bevel=0.006))
    parts.append(box(p + n * 0.01, (0.035, 0.008, 0.028), 'strap', 'Hips', normal=n, bevel=0.002, detail=True))
    if pouches:
        for ang, size in ((-48, (0.07, 0.04, 0.085)), (52, (0.085, 0.045, 0.08)), (140, (0.1, 0.055, 0.09)),
                          (-140, (0.07, 0.05, 0.11))):
            q, qn = on(t, 0.95, ang, 0.018 + size[1] / 2, -0.05)
            parts.append(box(q, size, 'webbing', 'Hips', normal=qn, bevel=0.012, puff=0.006))
            parts.append(box(q + qn * (size[1] / 2 + 0.006) + Vector((0, 0, size[2] * 0.28)),
                             (size[0] * 1.05, 0.01, size[2] * 0.34), 'webbing', 'Hips', normal=qn,
                             bevel=0.004, detail=True))
    return parts


# ---------------------------------------------------------------------------------------------
# Limb armor
# ---------------------------------------------------------------------------------------------

def shoulders(ctx, plate='plate', accent='accent', layers=2):
    parts = []
    for sx in (1, -1):
        s = S(sx)
        arm = ctx.arm[s]
        for i in range(layers):
            x0, x1 = 0.13 + i * 0.07, 0.235 + i * 0.065

            def edge(u):
                k = abs(u - 0.5) * 2
                return (0.0, 1.0 - 0.28 * k * k)

            parts.append(shell(arm, (sx * x0, -0.06, 1.428), (sx * x1, -0.058, 1.43), UP, -105, 105,
                               offset=0.03 - i * 0.008, thick=0.018, surface=plate, nu=14, nv=5,
                               edge=edge, groove_v=(0.6,), bevel=0.007, smooth=8,
                               weights=f'UpperArm{s}'))
        parts.append(shell(arm, (sx * 0.165, -0.06, 1.428), (sx * 0.19, -0.059, 1.43), UP, -70, 70,
                           offset=0.036, thick=0.008, surface=accent, nu=10, nv=1, detail=True, smooth=8,
                           weights=f'UpperArm{s}'))
        for ang in (-78, 78):
            a = math.radians(ang)
            parts.append(disc((sx * 0.15, -0.06 + sx * math.sin(a) * 0.098, 1.43 + math.cos(a) * 0.098),
                              (0, sx * math.sin(a), math.cos(a)), 0.009, 0.01, 'metal', f'UpperArm{s}',
                              detail=True))
    return parts


def arms(ctx, plate='plate'):
    parts = []
    for sx in (1, -1):
        s = S(sx)
        arm = ctx.arm[s]
        lower = f'LowerArm{s}'
        parts.append(shell(arm, (sx * 0.37, -0.06, 1.432), (sx * 0.49, -0.074, 1.432), UP, -125, 125,
                           offset=0.02, thick=0.016, surface=plate, nu=16, nv=6, groove_u=(0.5,),
                           groove_v=(0.25,), bevel=0.006, smooth=6, weights=lower))
        for x in (0.385, 0.47):
            parts.append(shell(arm, (sx * x, -0.066, 1.432), (sx * (x + 0.018), -0.069, 1.432), UP, 0, 360,
                               offset=0.012, thick=0.006, surface='strap', nu=18, nv=1, detail=True,
                               weights=lower))
        # Elbow cap.
        parts.append(shell(arm, (sx * 0.30, -0.054, 1.432), (sx * 0.365, -0.058, 1.432), (0, 1, 0), -75, 75,
                           offset=0.022, thick=0.014, surface=plate, nu=10, nv=4, bevel=0.006, smooth=6,
                           bulge=0.012, weights=_elbow(s)))
        # Upper arm pocket.
        parts.append(shell(arm, (sx * 0.22, -0.06, 1.432), (sx * 0.30, -0.058, 1.432), (0, -1, 0), -45, 45,
                           offset=0.012, thick=0.012, surface='webbing', nu=8, nv=4, bevel=0.005,
                           detail=True))
    return parts


def _elbow(s):
    return lambda p: {f'UpperArm{s}': 0.5, f'LowerArm{s}': 0.5}


def legs(ctx, plate='plate', thigh=True, shin=True, holster=True):
    parts = []
    for sx in (1, -1):
        s = S(sx)
        leg = ctx.leg[s]
        up, low = f'UpperLeg{s}', f'LowerLeg{s}'
        hx = sx * 0.121
        if thigh:
            def edge(u):
                k = abs(u - 0.5) * 2
                return (0.1 * k * k, 1.0 - 0.16 * k * k)

            parts.append(shell(leg, (hx, -0.05, 0.88), (hx, -0.078, 0.62), FRONT, -52 + sx * 14, 52 + sx * 14,
                               offset=0.02, thick=0.018, surface=plate, nu=14, nv=8, edge=edge,
                               groove_u=(0.5,), groove_v=(0.28,), bevel=0.007, smooth=8, weights=up))
            for z in (0.84, 0.66):
                parts.append(shell(leg, (hx, -0.055, z), (hx, -0.057, z - 0.024), FRONT, 0, 360, offset=0.012,
                                   thick=0.006, surface='strap', nu=22, nv=1, detail=True, weights=up))
        # Knee cap: domed plate with a ridge and straps.
        parts.append(shell(leg, (hx, -0.086, 0.595), (hx, -0.088, 0.465), FRONT, -62, 62, offset=0.026,
                           thick=0.02, surface=plate, nu=12, nv=8, bevel=0.007, smooth=8, bulge=0.02,
                           groove_v=(0.3, 0.7), weights=low,
                           edge=lambda u: (0.14 * (abs(u - 0.5) * 2) ** 2, 1 - 0.14 * (abs(u - 0.5) * 2) ** 2)))
        parts.append(shell(leg, (hx, -0.087, 0.54), (hx, -0.087, 0.515), FRONT, 0, 360, offset=0.014,
                           thick=0.007, surface='strap', nu=22, nv=1, detail=True, weights=low))
        if shin:
            parts.append(shell(leg, (hx, -0.087, 0.455), (hx, -0.082, 0.3), FRONT, -56, 56, offset=0.028,
                               thick=0.018, surface=plate, nu=12, nv=8, groove_u=(0.3, 0.7), bevel=0.006,
                               smooth=8, weights=low,
                               edge=lambda u: (0.0, 1 - 0.2 * (abs(u - 0.5) * 2) ** 2)))
        # Cargo pocket on the outer thigh, or a drop holster on the right.
        if holster and sx < 0:
            c = Vector((hx - 0.098, -0.055, 0.76))
            parts.append(box(c, (0.04, 0.085, 0.16), 'strap', up, bevel=0.014, taper=0.75))
            parts.append(box(c + Vector((-0.006, 0.01, 0.1)), (0.03, 0.04, 0.075), 'gunmetal', up, bevel=0.008))
            parts.append(box(c + Vector((-0.022, 0, 0.03)), (0.008, 0.095, 0.02), 'webbing', up, bevel=0.003,
                             detail=True))
        else:
            c = Vector((hx + sx * 0.09, -0.05, 0.74))
            parts.append(box(c, (0.045, 0.1, 0.13), 'cloth', up, bevel=0.018, taper=0.92))
            parts.append(box(c + Vector((sx * 0.026, 0, 0.042)), (0.01, 0.108, 0.04), 'cloth', up,
                             bevel=0.004, detail=True))
    return parts


# ---------------------------------------------------------------------------------------------
# Heads
# ---------------------------------------------------------------------------------------------

def _ell(center, rx, ry, rz, az, el):
    """Point on an ellipsoid; az 0 = front (-Y), positive toward +X."""
    return center + Vector((math.sin(az) * math.cos(el) * rx, -math.cos(az) * math.cos(el) * ry,
                            math.sin(el) * rz))


def _blob(center, r, surface, weights, nu=24, nv=16, **kw):
    return surface_grid(
        lambda u, v: _ell(center, r[0], r[1], r[2], u * 2 * math.pi, lerp(-1.55, 1.55, v)),
        nu, nv, surface, weights, closed=True, **kw)


def neck(surface='cloth'):
    return [tube([(0, -0.04, 1.47), (0, -0.045, 1.55), (0, -0.05, 1.62)], [0.075, 0.062, 0.058], surface,
                 lambda p: {'Neck': 1.0}, segments=20),
            torus((0, -0.045, 1.515), (0, 0, 1), 0.079, 0.02, surface,
                  lambda p: {'Neck': 0.4, 'Chest': 0.6}, seg=24, side=8)]


def helmet(open_face=False, shell_surface='helmet', accent='accent', antenna=True, crest=True):
    """Ballistic helmet with brim lip, centre ridge, ear housings, comms unit and lamp."""
    c = HEAD_C + Vector((0, 0.004, 0.008))
    rx, ry, rz = 0.125, 0.145, 0.142

    def brim(az):
        f = math.cos(az)
        # High over the face, dipping over the ears, lowest at the nape.
        return 0.2 if f > 0.62 else lerp(-0.42, 0.2, smoothstep(0.2, 0.62, f)) if f > -0.3 else -0.5

    def dome(u, v, grow=0.0):
        az = u * 2 * math.pi
        el = lerp(brim(az), 1.56, v)
        p = _ell(c, rx + grow, ry + grow, rz + grow, az, el)
        ridge = 0.007 * math.exp(-((math.sin(az) * math.cos(el)) / 0.12) ** 2)
        groove = -0.004 if abs(abs(math.sin(az) * math.cos(el)) - 0.55) < 0.035 else 0.0
        return p + (p - c).normalized() * (ridge + groove)

    parts = [surface_grid(dome, 36, 12, shell_surface, 'Head', thick=0.012, center=c, closed=True,
                          boost=1.8)]
    parts.append(tube([dome(i / 36, 0.0, 0.002) for i in range(37)], 0.0075, 'rubber', 'Head',
                      segments=8, caps=False))
    if crest:
        parts.append(surface_grid(lambda u, v: _ell(c, rx + 0.014, ry + 0.014, rz + 0.014,
                                                    lerp(-0.13, 0.13, u), lerp(0.55, 1.35, v)),
                                  3, 8, accent, 'Head', thick=0.008, center=c, bevel=0.002, detail=True))
    for sx in (1, -1):
        e = c + Vector((sx * 0.118, 0.012, -0.055))
        parts.append(disc(e, (sx, 0, 0), 0.052, 0.04, shell_surface, 'Head', segments=20, bevel=0.008))
        parts.append(disc(e + Vector((sx * 0.024, 0, 0)), (sx, 0, 0), 0.032, 0.012, 'gunmetal', 'Head',
                          segments=18, detail=True))
        parts.append(disc(e + Vector((sx * 0.032, 0, 0)), (sx, 0, 0), 0.012, 0.008, 'metal', 'Head',
                          detail=True))
        # Side rail.
        parts.append(box(c + Vector((sx * 0.127, -0.03, 0.028)), (0.014, 0.1, 0.022), 'gunmetal', 'Head',
                         bevel=0.004))
        for k in range(3):
            parts.append(box(c + Vector((sx * 0.136, -0.062 + k * 0.03, 0.028)), (0.006, 0.014, 0.012),
                             'metal', 'Head', bevel=0.0015, seg=1, detail=True))
    # Comms unit on the left with antenna and boom microphone.
    e = c + Vector((0.135, 0.055, -0.01))
    parts.append(box(e, (0.028, 0.055, 0.062), 'gunmetal', 'Head', bevel=0.007))
    parts.append(disc(e + Vector((0.016, -0.012, 0.012)), (1, 0, 0), 0.007, 0.006, 'glow', 'Head', detail=True))
    if antenna:
        parts.append(tube([e + Vector((0, 0.012, 0.02)), e + Vector((0.012, 0.035, 0.13)),
                           e + Vector((0.018, 0.05, 0.215))], [0.007, 0.0035, 0.002], 'rubber', 'Head',
                          segments=7))
    parts.append(tube([c + Vector((0.132, 0.005, -0.065)), c + Vector((0.11, -0.09, -0.11)),
                       c + Vector((0.045, -0.148, -0.115))], 0.0045, 'rubber', 'Head', segments=7, detail=True))
    parts.append(box(c + Vector((0.036, -0.15, -0.115)), (0.026, 0.016, 0.018), 'rubber', 'Head',
                     bevel=0.005, detail=True))
    # Front shroud.
    q = dome(0.0, 0.2, 0.006)
    parts.append(box(q, (0.045, 0.016, 0.034), 'gunmetal', 'Head', bevel=0.005,
                     rot=_rx(-0.35), detail=True))
    # Chin strap.
    for sx in (1, -1):
        parts.append(tube([c + Vector((sx * 0.104, 0.0, -0.08)), c + Vector((sx * 0.07, -0.07, -0.135)),
                           c + Vector((0, -0.098, -0.152))], 0.006, 'strap', 'Head', segments=6, detail=True))
    return parts


def _rx(a):
    from mathutils import Matrix
    return Matrix.Rotation(a, 4, 'X')


def visor_mask(surface='visor', guard='helmet', glow=True):
    """Full face: curved glossy visor in a frame plus an angular respirator."""
    c = HEAD_C + Vector((0, 0.004, 0.0))
    parts = [_blob(c + Vector((0, 0.012, -0.012)), (0.096, 0.108, 0.118), 'cloth', 'Head', 20, 14)]

    def vis(u, v, grow=0.0):
        az = lerp(-1.2, 1.2, u)
        lo = -0.36 + 0.1 * math.exp(-(az / 0.2) ** 2)
        el = lerp(lo, 0.28, v)
        return _ell(c, 0.116 + grow, 0.138 + grow, 0.13 + grow, az, el)

    parts.append(surface_grid(vis, 18, 6, surface, 'Head', thick=0.008, center=c, bevel=0.002, boost=1.5))
    rim = [vis(i / 24, 0.0, 0.003) for i in range(25)] + [vis(1, j / 6, 0.003) for j in range(1, 7)] \
        + [vis(1 - i / 24, 1.0, 0.003) for i in range(1, 25)] + [vis(0, 1 - j / 6, 0.003) for j in range(1, 7)]
    parts.append(tube(rim, 0.0065, 'gunmetal', 'Head', segments=8, caps=False))
    if glow:
        parts.append(tube([vis(i / 16, 0.8, 0.0045) for i in range(17)], 0.0026, 'glow', 'Head', segments=6,
                          detail=True))
    # Respirator / mandible guard.
    def jaw(u, v):
        az = lerp(-1.25, 1.25, u)
        el = lerp(-0.92, -0.38, v)
        nose = math.exp(-(az / 0.3) ** 2)
        return _ell(c, 0.113, 0.132 + 0.022 * nose, 0.132, az, el)

    parts.append(surface_grid(jaw, 14, 5, guard, 'Head', thick=0.018, center=c, bevel=0.005))
    for sx in (1, -1):
        p = c + Vector((sx * 0.062, -0.118, -0.082))
        n = Vector((sx * 0.55, -1, -0.1)).normalized()
        parts.append(disc(p, n, 0.027, 0.034, 'gunmetal', 'Head', segments=18, bevel=0.005))
        parts.append(disc(p + n * 0.019, n, 0.016, 0.006, 'metal', 'Head', segments=14, detail=True))
    for k in range(3):
        parts.append(box(c + Vector((0, -0.152 + k * 0.004, -0.064 - k * 0.018)), (0.04, 0.012, 0.007),
                         'rubber', 'Head', bevel=0.002, seg=1, detail=True))
    return parts


def face(hair='hair', brows=True, stubble=False):
    """Sculpted bare head: brow, nose, eye sockets, lips, chin, jaw, ears, eyes and short hair."""
    c = Vector((0.0, -0.047, 1.678))

    def g(x, z, cx, cz, sx, sz):
        return math.exp(-((x - cx) / sx) ** 2 - ((z - cz) / sz) ** 2)

    def point(u, v):
        az = u * 2 * math.pi
        el = lerp(-1.5, 1.55, v)
        p = _ell(c, 0.082, 0.1, 0.122, az, el)
        d = p - c
        if el < -0.2:  # taper the jaw
            k = smoothstep(-0.2, -1.2, el)
            d.x *= 1 - 0.3 * k
        front = max(0.0, math.cos(az)) * max(0.0, math.cos(el))
        x, z = d.x, d.z
        out = 0.0
        if front > 0.3:
            out += 0.012 * g(x, z, 0, 0.028, 0.055, 0.012)  # brow
            out -= 0.014 * (g(x, z, 0.031, 0.01, 0.017, 0.012) + g(x, z, -0.031, 0.01, 0.017, 0.012))
            out += 0.02 * g(x, z, 0, -0.02, 0.012, 0.018) + 0.012 * g(x, z, 0, 0.004, 0.008, 0.022)  # nose
            out += 0.004 * (g(x, z, 0.013, -0.028, 0.007, 0.007) + g(x, z, -0.013, -0.028, 0.007, 0.007))
            out += 0.006 * g(x, z, 0, -0.052, 0.022, 0.006) + 0.005 * g(x, z, 0, -0.065, 0.019, 0.006)  # lips
            out -= 0.004 * g(x, z, 0, -0.058, 0.026, 0.0028)
            out += 0.009 * g(x, z, 0, -0.094, 0.028, 0.016)  # chin
            out += 0.004 * (g(x, z, 0.047, -0.012, 0.02, 0.016) + g(x, z, -0.047, -0.012, 0.02, 0.016))
        return c + d + Vector((0, -out, 0))

    parts = [surface_grid(point, 48, 34, 'skin', 'Head', closed=True, boost=3.0)]
    for sx in (1, -1):
        eye = c + Vector((sx * 0.031, -0.079, 0.01))
        parts.append(_blob(eye, (0.013, 0.012, 0.009), 'eye', 'Head', 12, 8, boost=2.0))
        parts.append(disc(eye + Vector((0, -0.0122, 0)), (0, -1, 0), 0.0045, 0.002, 'pupil', 'Head',
                          segments=10, detail=True))
        parts.append(tube([eye + Vector((-0.015, -0.011, 0.006)), eye + Vector((0, -0.015, 0.0095)),
                           eye + Vector((0.015, -0.011, 0.006))], 0.0033, 'skin', 'Head', segments=6))
        if brows:
            parts.append(tube([c + Vector((sx * 0.012, -0.108, 0.027)), c + Vector((sx * 0.033, -0.108, 0.034)),
                               c + Vector((sx * 0.055, -0.093, 0.028))], [0.0042, 0.0056, 0.0028], hair, 'Head',
                              segments=6, detail=True))
        ear = c + Vector((sx * 0.084, 0.012, -0.004))
        parts.append(torus(ear, (sx, 0, 0), 0.022, 0.0075, 'skin', 'Head', seg=14, side=7))
        parts.append(_blob(ear, (0.006, 0.014, 0.022), 'skin', 'Head', 10, 8))
    # Lips and nostrils sit just proud of the sculpt so they read at a distance.
    def on_face(x, z, lift):
        v = (math.asin(max(-1, min(1, (z - c.z) / 0.122))) + 1.5) / 3.05
        u = (math.asin(x / (0.082 * math.cos(lerp(-1.5, 1.55, v)) * 0.93))) / (2 * math.pi)
        return point(u % 1, v) + Vector((0, -lift, 0))

    for z, r in ((c.z - 0.052, 0.0034), (c.z - 0.065, 0.004)):
        parts.append(tube([on_face(x, z, 0.0004) for x in (-0.02, -0.01, 0.0, 0.01, 0.02)],
                          [0.0012, r * 0.9, r, r * 0.9, 0.0012], 'lips', 'Head', segments=6))
    for sx in (1, -1):
        parts.append(disc(on_face(sx * 0.009, c.z - 0.031, 0.001), (0, -1, -0.4), 0.0032, 0.003, 'pupil',
                          'Head', segments=8, detail=True))
    # Short hair: a cap that leaves the face clear.
    def hairline(u, v):
        az = u * 2 * math.pi
        f = math.cos(az)
        lo = lerp(-0.45, 0.55, smoothstep(-0.2, 0.85, f))
        el = lerp(lo, 1.55, v)
        p = _ell(c, 0.088, 0.106, 0.128, az, el)
        return p + (p - c).normalized() * (0.0025 * geo.fbm(p, 90))

    parts.append(surface_grid(hairline, 30, 10, hair, 'Head', closed=True))
    if stubble:
        parts.append(surface_grid(
            lambda u, v: point(0.5 * (u - 0.5) % 1, lerp(0.12, 0.27, v)) + Vector((0, -0.0012, 0)),
            24, 8, 'stubble', 'Head'))
    return parts


def peaked_cap(body='coat', band='accent'):
    c = Vector((0.0, -0.046, 1.752))

    def ring(u, r_x, r_y, z, yoff=0.0):
        a = u * 2 * math.pi
        front = math.cos(a)
        return c + Vector((math.sin(a) * r_x, -front * r_y + yoff, z + 0.012 * front * max(0, z / 0.06)))

    profile = [(0.093, 0.11, 0.0), (0.097, 0.114, 0.028), (0.122, 0.14, 0.052), (0.128, 0.146, 0.062),
               (0.118, 0.134, 0.07), (0.06, 0.07, 0.078), (0.002, 0.002, 0.08)]

    def crown(u, v):
        f = v * (len(profile) - 1)
        i = min(int(f), len(profile) - 2)
        k = f - i
        a, b = profile[i], profile[i + 1]
        return ring(u, lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k))

    parts = [surface_grid(crown, 32, 10, body, 'Head', closed=True, boost=1.8)]
    parts.append(surface_grid(lambda u, v: ring(u, 0.0995, 0.1165, lerp(-0.002, 0.03, v)), 40, 2, band,
                              'Head', thick=0.008, center=c, closed=True, bevel=0.002))
    for z in (0.0, 0.031):
        parts.append(tube([ring(i / 40, 0.101, 0.118, z) for i in range(41)], 0.0025, 'brass', 'Head',
                          segments=6, caps=False, detail=True))
    parts.append(tube([ring(i / 40, 0.129, 0.147, 0.061) for i in range(41)], 0.0028, 'brass', 'Head',
                      segments=6, caps=False, detail=True))

    def peak(u, v):
        a = lerp(-1.15, 1.15, u)
        reach = v * 0.062 * math.cos(a * 1.18) ** 0.6
        return c + Vector((math.sin(a) * (0.099 + reach * 0.7), -math.cos(a) * (0.116 + reach),
                           0.004 - v * 0.028))

    parts.append(surface_grid(peak, 24, 4, 'gloss', 'Head', thick=0.009, center=c + Vector((0, 0, -0.5)),
                              bevel=0.003))
    parts.append(tube([peak(i / 20, 0.12) + Vector((0, 0, 0.012)) for i in range(21)], 0.0038, 'brass', 'Head',
                      segments=6, detail=True))
    # Badge: ring cut by a clock hand, the Sealing Force mark.
    b = c + Vector((0, -0.133, 0.042))
    parts += insignia(b, (0, -1, 0.25), 0.017, 'brass', 'Head')
    return parts


def insignia(center, normal, r, surface, bone):
    """The Sealing Force mark in relief: a ring cut by a clock hand pair."""
    n = Vector(normal).normalized()
    c = Vector(center)
    m = geo._orient(n)
    right, up = m @ Vector((1, 0, 0)), m @ Vector((0, 0, 1))
    return [
        torus(c + n * 0.004, n, r, r * 0.15, surface, bone, seg=20, side=6, detail=True),
        tube([c + n * 0.006, c + n * 0.006 + up * r * 0.85], r * 0.12, surface, bone, segments=6, detail=True),
        tube([c + n * 0.006, c + n * 0.006 + right * r * 0.6 - up * r * 0.42], r * 0.12, surface, bone,
             segments=6, detail=True),
        disc(c + n * 0.008, n, r * 0.2, 0.004, surface, bone, segments=10, detail=True),
    ]


def watch_badge(center, normal, r, surface, bone):
    """Merrow Watch badge: a shield with a harbour lamp (never the ASF ring and hands)."""
    n = Vector(normal).normalized()
    c = Vector(center)
    m = geo._orient(n)
    right, up = m @ Vector((1, 0, 0)), m @ Vector((0, 0, 1))

    def p(x, y, d=0.004):
        return c + right * x * r + up * y * r + n * d

    outline = [p(-0.8, 0.85), p(0.8, 0.85), p(0.8, -0.1), p(0.0, -1.1), p(-0.8, -0.1), p(-0.8, 0.85)]
    return [
        tube(outline, r * 0.13, surface, bone, segments=6, detail=True),
        disc(p(0, 0.15, 0.004), n, r * 0.3, 0.006, surface, bone, segments=12, detail=True),
        tube([p(0, -0.15, 0.006), p(0, -0.7, 0.006)], r * 0.11, surface, bone, segments=6, detail=True),
        tube([p(-0.5, 0.5, 0.006), p(0.5, 0.5, 0.006)], r * 0.1, surface, bone, segments=6, detail=True),
    ]


# ---------------------------------------------------------------------------------------------
# Commander Voss: long coat
# ---------------------------------------------------------------------------------------------

def long_coat(ctx):
    t = ctx.torso
    parts = []

    def folds(u, v):
        return 0.008 * math.sin(u * 2 * math.pi * 11) * smoothstep(0.1, 0.9, v)

    # Fitted upper coat, open V at the neck.
    def neckline(u):
        front = max(0.0, math.cos(u * 2 * math.pi))
        side = abs(math.sin(u * 2 * math.pi))
        return (0.0, 1.0 - 0.16 * smoothstep(0.9, 1.0, front) - 0.14 * smoothstep(0.7, 1.0, side))

    parts.append(shell(t, (0, -0.045, 1.0), (0, -0.045, 1.49), FRONT, 0, 360, offset=0.018, thick=0.014,
                       surface='coat', nu=48, nv=18, edge=neckline, smooth=6, boost=1.3))

    # Skirt: flares from the hips to below the knee, open down the front.
    top, bottom = 1.02, 0.42
    gap = 0.2

    def coat_w(p):
        k = smoothstep(0.98, 0.7, p.z) * 0.92
        side = smoothstep(-0.07, 0.07, p.x)
        knee = smoothstep(0.6, 0.45, p.z) * 0.35
        return {'Hips': 1 - k, 'UpperLegL': k * side * (1 - knee), 'UpperLegR': k * (1 - side) * (1 - knee),
                'LowerLegL': k * side * knee, 'LowerLegR': k * (1 - side) * knee}

    def skirt(u, v, grow=0.0):
        a = lerp(gap, 2 * math.pi - gap, u)
        z = lerp(top, bottom, v)
        fold = folds(u, v)
        flare = smoothstep(0.0, 0.3, v)
        rx = 0.168 + 0.055 * flare + 0.065 * v + fold + grow
        ry = 0.13 + 0.055 * flare + 0.055 * v + fold + grow
        return Vector((math.sin(a) * rx, -0.05 - math.cos(a) * ry, z))

    parts.append(surface_grid(skirt, 48, 12, 'coat', coat_w, thick=0.008, center=(0, -0.05, 0.7)))
    parts.append(surface_grid(lambda u, v: skirt(u, v, -0.012), 24, 8, 'lining', coat_w))
    for u in (0.0, 1.0):
        parts.append(tube([skirt(u, i / 10, 0.004) for i in range(11)], 0.011, 'lining', coat_w, segments=8))
    parts.append(tube([skirt(i / 64, 0.985, 0.003) for i in range(65)], 0.006, 'coat', coat_w, segments=6))

    # Cape from the shoulders to the knees, coat black outside, crimson inside.
    def cape(u, v, grow=0.0):
        x = lerp(-1.0, 1.0, u)
        z = lerp(1.5, 0.56, v)
        wr = 0.022 * math.sin(u * 19) * v
        y = 0.105 + 0.15 * v - 0.075 * (1 - smoothstep(0.0, 0.18, v)) - 0.035 * x * x + wr + grow
        return Vector((x * (0.19 + 0.12 * v), y, z))

    def cape_w(p):
        k = smoothstep(1.3, 0.8, p.z) * 0.8
        return {'Chest': 1 - k, 'Hips': k}

    parts.append(surface_grid(cape, 24, 14, 'coat', cape_w, thick=0.007, center=(0, -0.6, 1.0)))
    parts.append(surface_grid(lambda u, v: cape(u, v, -0.011), 16, 10, 'lining', cape_w))
    parts.append(tube([cape(i / 20, 1.0) for i in range(21)], 0.007, 'lining', cape_w, segments=6))

    # Lapels and standing collar.
    for sx in (1, -1):
        def lapel(u, v, sx=sx):
            z = lerp(1.19, 1.475, v)
            inner = lerp(0.004, 0.05, v)
            width = lerp(0.012, 0.075, math.sin(min(1.0, v * 1.15) * math.pi * 0.62))
            x = sx * (inner + u * width)
            r = t.radius(Vector((0, -0.045, z)), Vector((x, -0.13, 0)).normalized()) or 0.14
            d = Vector((x, -0.13, 0)).normalized()
            return Vector((0, -0.045, z)) + d * (r + 0.036 + 0.008 * u)

        parts.append(surface_grid(lapel, 5, 10, 'lining', t.transfer, thick=0.012, center=(0, -0.04, 1.33),
                                  bevel=0.003))
        parts.append(tube([lapel(1.0, i / 8) for i in range(9)], 0.0032, 'brass', t.transfer, segments=6,
                          detail=True))

    def collar(u, v):
        a = lerp(0.55, 2 * math.pi - 0.55, u)
        r = 0.078 + 0.014 * v
        return Vector((math.sin(a) * r, -0.043 - math.cos(a) * (r + 0.006), 1.49 + 0.075 * v - 0.02 * math.cos(a)))

    parts.append(surface_grid(collar, 30, 3, 'coat', lambda p: {'Neck': 0.3, 'Chest': 0.7}, thick=0.01,
                              center=(0, -0.043, 1.5), bevel=0.003))
    parts.append(tube([collar(i / 30, 1.0) for i in range(31)], 0.003, 'brass',
                      lambda p: {'Neck': 0.3, 'Chest': 0.7}, segments=6, detail=True))

    # Double row of brass buttons, medal ribbons, crest.
    for z in (1.31, 1.23, 1.15, 1.07):
        for sx in (1, -1):
            p, n = on(t, z, sx * 24, 0.022)
            parts.append(disc(p, n, 0.012, 0.01, 'brass', t.transfer(p), segments=12))
    for i, surf in enumerate(('accent', 'brass', 'metal', 'accent', 'cloth')):
        p, n = on(t, 1.36, 26 + i * 5.5, 0.026)
        parts.append(box(p, (0.012, 0.007, 0.024), surf, 'Chest', normal=n, bevel=0.0015, seg=1, detail=True))
    p, n = on(t, 1.365, -32, 0.024)
    parts += insignia(p, n, 0.026, 'brass', 'Chest')
    # Sash and belt.
    parts += belt(ctx, buckle='brass', surface='gloss', pouches=False)
    sash = [on(t, lerp(1.45, 1.01, i / 12), lerp(48, -34, i / 12), 0.034)[0] for i in range(13)]
    parts.append(tube(sash, 0.011, 'accent', t.transfer, segments=8, detail=True))

    # Sleeves with braided cuffs, epaulettes with rank bars.
    for sx in (1, -1):
        s = geo and S(sx)
        arm = ctx.arm[s]
        parts.append(shell(arm, (sx * 0.14, -0.06, 1.43), (sx * 0.545, -0.082, 1.432), UP, 0, 360,
                           offset=0.012, thick=0.01, surface='coat', nu=22, nv=18, smooth=3,
                           groove_u=(0.25, 0.75), groove_depth=0.004))
        for k, x in enumerate((0.49, 0.508, 0.526)):
            parts.append(torus((sx * x, -0.078, 1.432), (1, 0, 0), 0.056 - k * 0.0015, 0.0034, 'brass',
                               f'LowerArm{s}', seg=22, side=6, detail=True))
        base = Vector((sx * 0.155, -0.055, 1.515))

        def edge_w(p, s=s):
            return {f'UpperArm{s}': 0.45, f'Shoulder{s}': 0.55}

        parts.append(box(base, (0.12, 0.085, 0.022), 'gloss', edge_w, bevel=0.008))
        for k in range(3):
            parts.append(box(base + Vector((sx * (-0.03 + k * 0.024), 0, 0.014)), (0.011, 0.066, 0.01), 'brass',
                             edge_w, bevel=0.0025))
        parts.append(torus(base + Vector((sx * 0.058, 0, 0.004)), (0, 0, 1), 0.04, 0.007, 'brass', edge_w,
                           seg=16, side=6, arc=(-90, 90) if sx > 0 else (90, 270)))
        for k in range(9):
            y = -0.038 + k * 0.0095
            x = 0.215 + math.cos((k - 4) * 0.33) * 0.016
            parts.append(tube([(sx * x, -0.055 + y, 1.515), (sx * (x + 0.008), -0.055 + y, 1.47)], 0.0028,
                              'brass', edge_w, segments=5, detail=True))
    # Holstered sidearm at the right hip over the coat.
    c = Vector((-0.235, -0.07, 0.93))
    parts.append(box(c, (0.045, 0.085, 0.14), 'gloss', 'Hips', bevel=0.016, taper=0.72))
    parts.append(box(c + Vector((-0.004, 0.014, 0.085)), (0.028, 0.045, 0.06), 'gunmetal', 'Hips', bevel=0.008))
    return parts


# ---------------------------------------------------------------------------------------------
# Salvage crew pieces
# ---------------------------------------------------------------------------------------------

def hood_and_goggles(ctx):
    parts = face(brows=True, stubble=True)
    c = HEAD_C + Vector((0, 0.008, -0.004))

    def hood(u, v):
        a = lerp(0.82, 2 * math.pi - 0.82, u)
        el = lerp(-0.85, 1.5, v)
        wr = 0.006 * geo.fbm((u * 3, v * 3, 0), 3.0)
        open_k = smoothstep(1.5, 0.6, el)
        a = lerp(a, a, open_k)
        return _ell(c, 0.116 + wr, 0.135 + wr, 0.14 + wr, a, el)

    parts.append(surface_grid(hood, 28, 12, 'hood', 'Head', thick=0.012, center=c, bevel=0.002, boost=1.5))
    parts.append(surface_grid(lambda u, v: _ell(c, 0.118, 0.138, 0.142, u * 2 * math.pi, lerp(0.72, 1.55, v)),
                              36, 8, 'hood', 'Head', closed=True))
    parts.append(tube([hood(0.0, i / 12) for i in range(13)] + [hood(1.0, 1 - i / 12) for i in range(13)],
                      0.011, 'hood', 'Head', segments=8))
    # Goggles pushed up onto the brow.
    for sx in (1, -1):
        p = Vector((sx * 0.037, -0.158, 1.735))
        n = Vector((sx * 0.22, -1, 0.3)).normalized()
        parts.append(disc(p, n, 0.031, 0.032, 'gunmetal', 'Head', segments=18, bevel=0.006))
        parts.append(disc(p + n * 0.017, n, 0.022, 0.006, 'glow', 'Head', segments=16))
        parts.append(torus(p + n * 0.018, n, 0.025, 0.004, 'brass', 'Head', seg=16, side=6, detail=True))
    parts.append(tube([(-0.012, -0.165, 1.737), (0.012, -0.165, 1.737)], 0.006, 'gunmetal', 'Head', segments=6))
    parts.append(tube([_ell(c, 0.125, 0.145, 0.15, lerp(0.55, 2 * math.pi - 0.55, i / 24), 0.3)
                       for i in range(25)], 0.008, 'strap', 'Head', segments=7))
    # Scarf wound over the chin and neck.
    for i, (z, r) in enumerate(((1.585, 0.092), (1.548, 0.102), (1.51, 0.112))):
        def scarf(u, z=z, r=r, i=i):
            a = u * 2 * math.pi
            wr = 0.008 * math.sin(a * 5 + i * 2)
            return Vector((math.sin(a) * (r + wr * 0.5), -0.052 - math.cos(a) * (r * 1.1 + wr),
                           z + 0.012 * math.sin(a * 2 + i) - 0.018 * max(0, math.cos(a)) * (i == 2)))

        parts.append(tube([scarf(k / 28) for k in range(29)], 0.025, 'scarf',
                          lambda p: {'Neck': 0.5, 'Chest': 0.5}, segments=12, caps=False))
    return parts


def salvage_gear(ctx):
    t = ctx.torso
    parts = []
    # Patched work vest, bandolier, pack and bedroll, one scavenged pauldron.
    def vest_edge(u):
        side = abs(math.sin(u * 2 * math.pi))
        front = max(0.0, math.cos(u * 2 * math.pi))
        return (0.0, 1.0 - 0.3 * smoothstep(0.55, 0.95, side) - 0.14 * smoothstep(0.93, 1.0, front))

    parts.append(shell(t, (0, -0.045, 1.0), (0, -0.045, 1.465), FRONT, 4, 356, offset=0.014, thick=0.014,
                       surface='webbing', nu=40, nv=14, edge=vest_edge, groove_u=(0.3, 0.7), groove_v=(0.4,),
                       smooth=5))
    for ang0, ang1, z0, z1, surf in ((-60, -14, 1.29, 1.4, 'patch'), (18, 52, 1.08, 1.17, 'patch'),
                                     (140, 205, 1.2, 1.34, 'scarf'), (25, 56, 1.3, 1.37, 'plate')):
        parts.append(shell(t, (0, -0.045, z0), (0, -0.045, z1), FRONT, ang0, ang1, offset=0.03, thick=0.008,
                           surface=surf, nu=8, nv=5, smooth=6, weights=t.transfer))
    band = [on(t, lerp(1.47, 1.02, i / 16), lerp(52, -55, i / 16), 0.042)[0] for i in range(17)]
    parts.append(tube(band, 0.017, 'leather', t.transfer, segments=10))
    for i in range(3, 15):
        d = (band[i] - Vector((0, -0.045, band[i].z))).normalized()
        parts.append(tube([band[i] + d * 0.012 - Vector((0, 0, 0.022)), band[i] + d * 0.02 + Vector((0, 0, 0.024))],
                          0.009, 'brass', t.transfer(band[i]), segments=8, detail=True))
    for ang, z, size in ((-40, 1.12, (0.085, 0.05, 0.1)), (38, 1.11, (0.1, 0.05, 0.085)),
                         (-90, 1.11, (0.08, 0.05, 0.11)), (88, 1.13, (0.07, 0.045, 0.09))):
        parts += pouch(ctx, z, ang, size, surface='leather', out=0.016)
    parts.append(box((0, 0.155, 1.25), (0.25, 0.13, 0.3), 'scarf', 'Chest', bevel=0.045, seg=4))
    parts.append(box((0, 0.225, 1.19), (0.19, 0.05, 0.14), 'webbing', 'Chest', bevel=0.02, seg=3))
    parts.append(tube([(-0.17, 0.155, 1.43), (0.17, 0.155, 1.43)], 0.058, 'patch', 'Chest', segments=18,
                      bevel=0.014))
    for x in (-0.09, 0.09):
        parts.append(torus((x, 0.155, 1.43), (1, 0, 0), 0.061, 0.007, 'strap', 'Chest', seg=18, side=6, detail=True))
        parts.append(tube([(x, 0.1, 1.45), (x * 1.05, -0.02, 1.515), (x, -0.14, 1.46), (x, -0.19, 1.37)], 0.012,
                          'strap', t.transfer, segments=8))
    parts.append(tube([(0.13, 0.19, 1.1), (0.13, 0.19, 1.34)], 0.038, 'metal', 'Chest', segments=16, bevel=0.01))
    arm = ctx.arm['L']
    for i in range(3):
        parts.append(shell(arm, (0.135 + i * 0.045, -0.06, 1.43), (0.21 + i * 0.045, -0.059, 1.43), UP, -95, 95,
                           offset=0.028 - i * 0.006, thick=0.012, surface='plate', nu=12, nv=3, smooth=8,
                           bevel=0.005, weights='UpperArmL'))
    for sx in (1, -1):
        s = S(sx)
        # Rolled sleeves and forearm wraps.
        for k in range(5):
            parts.append(torus((sx * (0.375 + k * 0.026), -0.064 - k * 0.003, 1.432), (1, 0, 0),
                               0.05 - k * 0.0022, 0.008, 'leather' if sx < 0 else 'strap', f'LowerArm{s}',
                               seg=20, side=7))
    return parts


def watch_extras(ctx):
    """Merrow Watch: short teal cape on the left, brass trim, badge, lantern on the belt."""
    t = ctx.torso
    parts = []

    def cape(u, v):
        x = lerp(0.03, 0.2 + 0.06 * v, u)
        z = lerp(1.49, 0.93, v)
        wr = 0.018 * math.sin(u * 14) * v
        y = 0.115 + 0.075 * v + wr - 0.07 * (1 - smoothstep(0.0, 0.2, v))
        return Vector((x, y, z))

    def cape_w(p):
        k = smoothstep(1.3, 0.95, p.z) * 0.7
        return {'Chest': 1 - k, 'Hips': k}

    parts.append(surface_grid(cape, 20, 14, 'coat', cape_w, thick=0.008, center=(0.1, -0.3, 1.2)))
    parts.append(tube([cape(i / 16, 1.0) for i in range(17)], 0.006, 'brass', cape_w, segments=6, detail=True))
    p, n = on(t, 1.345, 22, 0.066)
    parts += watch_badge(p, n, 0.036, 'brass', 'Chest')
    parts += watch_badge(Vector((0.29, -0.06, 1.515)), (0.3, -0.2, 1), 0.028, 'brass', 'UpperArmL')
    lamp = Vector((0.215, -0.07, 0.9))
    parts.append(disc(lamp, (0, 0, 1), 0.026, 0.055, 'glow', 'Hips', segments=14))
    for dz in (-0.033, 0.033):
        parts.append(disc(lamp + Vector((0, 0, dz)), (0, 0, 1), 0.034, 0.014, 'brass', 'Hips', segments=14))
    for a in range(4):
        d = Vector((math.cos(a * math.pi / 2), math.sin(a * math.pi / 2), 0)) * 0.029
        parts.append(tube([lamp + d + Vector((0, 0, -0.03)), lamp + d + Vector((0, 0, 0.03))], 0.003, 'brass',
                          'Hips', segments=5, detail=True))
    parts.append(torus(lamp + Vector((0, 0, 0.055)), (0, 1, 0), 0.018, 0.004, 'brass', 'Hips', seg=12, side=5,
                       detail=True))
    return parts
