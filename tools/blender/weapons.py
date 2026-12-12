"""ASF carbine, Watch carbine, salvage gun and Voss's pistol.

Authored in the runtime weapon mount frame (the game's template metres): +Z down the barrel, +Y up,
+X to the soldier's left, origin at the grip. `build` returns Blender vectors in that frame using
(x, y, z) -> (x, -z, y), so the usual part helpers apply (front is -Y).
"""

from mathutils import Matrix, Vector

from geo import box, disc, torus, tube


def B(x, y, z):
    return Vector((x, -z, y))


def bx(center, w, h, length, surface, **kw):
    kw.setdefault('bevel', 0.004)
    return box(B(*center), (w, length, h), surface, 'WristR', **kw)


def cyl(z0, z1, y, r, surface, x=0.0, **kw):
    kw.setdefault('segments', 16)
    kw.setdefault('bevel', 0.0015)
    return tube([B(x, y, z0), B(x, y, z1)], r, surface, 'WristR', **kw)


def tilt(a):
    return Matrix.Rotation(a, 4, 'X')


def carbine(furniture='gunfurn', accent='accent', glow=True, stock=True):
    p = [
        bx((0, 0.056, 0.055), 0.046, 0.066, 0.25, 'gunmetal', bevel=0.008),        # receiver
        bx((0, 0.094, 0.07), 0.026, 0.012, 0.28, 'gunmetal', bevel=0.002),         # top rail
        bx((0, 0.054, 0.245), 0.052, 0.058, 0.15, furniture, bevel=0.012),        # handguard
        cyl(0.3, 0.41, 0.06, 0.012, 'gunmetal'),                                  # barrel
        cyl(0.375, 0.425, 0.06, 0.02, 'gunmetal', segments=18, bevel=0.003),      # muzzle brake
        cyl(0.423, 0.428, 0.06, 0.008, 'rubber'),
        cyl(0.17, 0.33, 0.092, 0.006, 'metal'),                                   # gas tube
        bx((0, 0.001, 0.0), 0.03, 0.092, 0.042, furniture, rot=tilt(-0.28), bevel=0.01),  # grip
        bx((0, -0.012, 0.092), 0.03, 0.125, 0.052, 'gunmetal', rot=tilt(0.16), bevel=0.006),  # magazine
        bx((0, -0.078, 0.104), 0.034, 0.012, 0.056, 'rubber', rot=tilt(0.16)),
        torus(B(0, 0.012, 0.042), (1, 0, 0), 0.026, 0.0035, 'gunmetal', 'WristR', seg=14, side=6),
        bx((0, 0.012, 0.042), 0.006, 0.026, 0.006, 'metal', bevel=0.001, detail=True),     # trigger
        # Optic: tube sight on two rings with a tinted lens.
        cyl(0.02, 0.135, 0.128, 0.022, 'gunmetal', segments=20),
        cyl(0.012, 0.03, 0.128, 0.026, 'rubber', segments=20),
        cyl(0.13, 0.15, 0.128, 0.027, 'rubber', segments=20),
        disc(B(0, 0.128, 0.151), B(0, 0, 1), 0.019, 0.003, 'visor', 'WristR', segments=16),
        bx((0, 0.108, 0.045), 0.018, 0.022, 0.02, 'gunmetal', detail=True),
        bx((0, 0.108, 0.11), 0.018, 0.022, 0.02, 'gunmetal', detail=True),
        cyl(0.065, 0.085, 0.155, 0.009, 'gunmetal', detail=True),
        # Details.
        bx((0.025, 0.06, 0.075), 0.006, 0.026, 0.07, 'metal', bevel=0.0015, detail=True),   # port cover
        bx((-0.026, 0.05, 0.02), 0.008, 0.012, 0.03, 'metal', bevel=0.0015, detail=True),   # selector
        bx((0, 0.103, 0.29), 0.008, 0.022, 0.012, 'gunmetal', detail=True),                 # front sight
        bx((0, 0.088, -0.072), 0.014, 0.012, 0.035, 'metal', detail=True),                  # charging handle
        cyl(0.19, 0.28, 0.018, 0.012, 'rubber', detail=True),                               # fore grip rail
    ]
    for i in range(9):
        p.append(bx((0, 0.102, -0.045 + i * 0.03), 0.028, 0.006, 0.012, 'gunmetal', bevel=0.001,
                    seg=1, detail=True))
    for i in range(4):
        for sx in (-0.027, 0.027):
            p.append(bx((sx, 0.058, 0.195 + i * 0.033), 0.004, 0.028, 0.016, 'rubber', bevel=0.001,
                        seg=1, detail=True))
    if glow:
        p.append(bx((0.027, 0.075, 0.02), 0.003, 0.008, 0.045, 'glow', bevel=0.001, seg=1, detail=True))
    p.append(bx((-0.027, 0.075, 0.13), 0.003, 0.012, 0.06, accent, bevel=0.001, seg=1, detail=True))
    if stock:
        p += [
            cyl(-0.14, -0.06, 0.066, 0.014, 'gunmetal'),
            bx((0, 0.045, -0.155), 0.036, 0.085, 0.045, furniture, bevel=0.01),
            bx((0, 0.045, -0.183), 0.04, 0.095, 0.014, 'rubber', bevel=0.005),
            cyl(-0.14, -0.07, 0.022, 0.008, 'gunmetal', detail=True),
        ]
    return p


def salvage_gun():
    """A welded scrap carbine: pipe barrel, wooden grip, drum magazine, tape."""
    p = [
        bx((0, 0.056, 0.05), 0.05, 0.062, 0.22, 'gunmetal', bevel=0.006),
        cyl(0.15, 0.4, 0.064, 0.018, 'metal'),
        cyl(0.38, 0.41, 0.064, 0.024, 'gunmetal'),
        cyl(0.15, 0.31, 0.033, 0.012, 'gunmetal'),
        bx((0, 0.0, 0.0), 0.032, 0.095, 0.045, 'wood', rot=tilt(-0.35), bevel=0.01),
        bx((0, 0.04, 0.215), 0.05, 0.034, 0.1, 'wood', bevel=0.012),
        tube([B(-0.04, 0.0, 0.1), B(0.04, 0.0, 0.1)], 0.052, 'metal', 'WristR', segments=22, bevel=0.008),
        torus(B(0, 0.012, 0.04), (1, 0, 0), 0.025, 0.004, 'gunmetal', 'WristR', seg=12, side=6),
        cyl(-0.17, -0.05, 0.075, 0.011, 'metal'),
        bx((0, 0.05, -0.17), 0.028, 0.09, 0.03, 'wood', bevel=0.01),
        bx((0, 0.102, 0.13), 0.008, 0.03, 0.01, 'gunmetal', detail=True),
        bx((0, 0.098, -0.02), 0.022, 0.018, 0.014, 'gunmetal', detail=True),
    ]
    for z in (0.17, 0.19, 0.29, 0.3):
        p.append(torus(B(0, 0.054, z), (0, 1, 0), 0.024, 0.005, 'patch', 'WristR', seg=14, side=5, detail=True))
    for z in (-0.02, 0.03, 0.08, 0.13):
        p.append(disc(B(0.027, 0.066, z), (1, 0, 0), 0.006, 0.006, 'brass', 'WristR', detail=True))
    return p


def pistol():
    """Commander Voss's service pistol with brass inlay."""
    p = [
        bx((0, 0.064, 0.045), 0.032, 0.042, 0.19, 'gunmetal', bevel=0.006),        # slide
        bx((0, 0.038, 0.05), 0.03, 0.022, 0.16, 'metal', bevel=0.004),             # frame
        cyl(0.14, 0.17, 0.066, 0.009, 'gunmetal'),
        bx((0, -0.004, -0.01), 0.032, 0.098, 0.044, 'wood', rot=tilt(-0.25), bevel=0.01),
        bx((0, -0.055, -0.024), 0.034, 0.012, 0.05, 'brass', rot=tilt(-0.25)),
        torus(B(0, 0.014, 0.034), (1, 0, 0), 0.022, 0.0032, 'gunmetal', 'WristR', seg=14, side=6),
        bx((0, 0.014, 0.032), 0.005, 0.022, 0.005, 'brass', bevel=0.001, detail=True),
        bx((0, 0.09, 0.128), 0.006, 0.01, 0.01, 'brass', detail=True),
        bx((0, 0.09, -0.04), 0.018, 0.012, 0.01, 'gunmetal', detail=True),
    ]
    for sx in (-0.017, 0.017):
        p.append(bx((sx, 0.064, 0.085), 0.002, 0.01, 0.085, 'brass', bevel=0.0008, seg=1, detail=True))
        for i in range(5):
            p.append(bx((sx, 0.066, -0.035 + i * 0.008), 0.002, 0.03, 0.003, 'rubber', bevel=0.0005,
                        seg=1, detail=True))
    return p
