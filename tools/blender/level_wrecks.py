"""Original burnt vehicle wrecks (unit C).
Run: blender -b --factory-startup --python tools/blender/level_wrecks.py"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from level_kit import Model, export  # noqa: E402

PI = math.pi
CHAR, SOOT, BURNT, SCORCH = '#2b2826', '#141312', '#6b3a22', '#4a4038'
STEEL, TYRE = '#565a5c', '#17161a'
EMBER, HOT = (3.2, 0.75, 0.08), (4.0, 1.6, 0.2)


def wheel(m, x, y, z, r, burnt=False):
    rot = (PI / 2, 0, 0)
    if not burnt:
        m.torus(r - 0.11, 0.12, (x, y, z), TYRE, 'matte', rot=rot, seg=40, sides=14)
        for i in range(32):
            a = i / 32 * 2 * PI
            m.box((0.07, 0.035, 0.22), (x + math.cos(a) * r, y + math.sin(a) * r, z), TYRE, bevel=0.01,
                  rot=(0, 0, a + PI / 2))
    else:
        m.torus(r - 0.14, 0.035, (x, y, z), BURNT, rot=rot, seg=32)
    m.cyl(r * 0.55, 0.2, (x, y, z), SCORCH, 'metal', 28, rot=rot)
    m.cyl(r * 0.2, 0.28, (x, y, z), STEEL, 'metal', 18, rot=rot)
    for i in range(8):
        a = i / 8 * 2 * PI
        m.cyl(0.025, 0.25, (x + math.cos(a) * r * 0.36, y + math.sin(a) * r * 0.36, z), SOOT, 'metal', 8, rot=rot)


def debris(m, n, sx, sz):
    rng = m.rng
    for i in range(n):
        x, z = rng.uniform(-sx, sx), rng.uniform(-sz, sz)
        m.blob(rng.uniform(0.03, 0.1), (1.4, 0.35, 1.0), (x, 0.03, z), rng.choice([CHAR, SOOT, BURNT]), sub=2,
               jag=0.8, rot=(0, rng.random() * 3, 0), flat=True)
    for i in range(n // 4):
        x, z = rng.uniform(-sx * 0.8, sx * 0.8), rng.uniform(-sz * 0.6, sz * 0.6)
        m.blob(0.025, (1.6, 0.5, 1.0), (x, 0.02, z), EMBER, 'glow', sub=1, jag=0.6, flat=True)


def embers(m, n, x, y, z, sx, sz):
    rng = m.rng
    for i in range(n):
        m.blob(rng.uniform(0.02, 0.06), (1.5, 0.5, 1.0),
               (x + rng.uniform(-sx, sx), y + rng.uniform(-0.03, 0.03), z + rng.uniform(-sz, sz)),
               EMBER if i % 3 else HOT, 'glow', sub=2, jag=0.7, flat=True)


def truck():
    """Burnt supply truck, 4.4 x 2.0, nose toward +X."""
    m = Model('wreck_truck', 11)
    for z in (-0.55, 0.55):
        m.box((4.1, 0.2, 0.14), (0, 0.55, z), SOOT, 'metal', bevel=0.025)
    for x in (-1.7, -0.6, 0.5, 1.6):
        m.box((0.14, 0.12, 1.2), (x, 0.55, 0), SOOT, 'metal')
    wheel(m, 1.45, 0.48, 0.86, 0.48)
    wheel(m, 1.45, 0.36, -0.86, 0.48, True)
    for x in (-0.75, -1.65):
        wheel(m, x, 0.48, 0.86, 0.48, x < -1)
        wheel(m, x, 0.48, -0.86, 0.48)
    # cab
    m.box((1.2, 0.75, 1.9), (1.45, 1.05, 0), BURNT, 'metal', bevel=0.12, dent=0.04, grime=0.7)
    for z in (-0.9, 0.9):
        for x in (0.9, 1.55, 1.95):
            m.tube([(x, 1.4, z), (x - (0.18 if x > 1.8 else 0), 2.08, z * 0.94)], 0.05, CHAR, sides=10)
        m.box((0.62, 0.55, 0.04), (1.2, 1.05, z * 1.07), SCORCH, 'metal', bevel=0.012, rot=(0, z * 0.1, 0),
              dent=0.02)
        m.box((0.13, 0.04, 0.05), (1.02, 1.2, z * 1.11), STEEL, 'metal')
    m.box((1.15, 0.1, 1.82), (1.33, 2.1, 0), CHAR, 'metal', bevel=0.05, dent=0.05)
    m.box((0.5, 0.45, 1.6), (2.2, 0.85, 0), CHAR, 'metal', bevel=0.1, dent=0.05, rot=(0, 0, -0.08))
    for i in range(9):
        m.box((0.05, 0.3, 0.06), (2.47, 0.85, -0.52 + i * 0.13), STEEL, 'metal')
    m.box((0.16, 0.22, 2.05), (2.45, 0.55, 0), SOOT, 'metal', bevel=0.05, rot=(0.03, 0, 0))
    for z in (-0.72, 0.72):
        m.cyl(0.11, 0.07, (2.48, 0.92, z), STEEL, 'metal', 18, rot=(0, 0, PI / 2))
        m.cyl(0.075, 0.09, (2.48, 0.92, z), SOOT, 'metal', 14, rot=(0, 0, PI / 2))
    # bed, ribs and cargo
    m.box((2.55, 0.09, 1.98), (-0.85, 0.82, 0), CHAR, 'metal', dent=0.025)
    for z in (-0.97, 0.97):
        m.box((2.55, 0.42, 0.06), (-0.85, 1.05, z), BURNT, 'metal', dent=0.04, grime=0.7)
        for i in range(7):
            m.box((0.06, 0.5, 0.1), (-2.05 + i * 0.4, 1.05, z), SOOT, 'metal')
    for x in (-2.0, -1.2, -0.4, 0.3):
        lean = m.rng.uniform(-0.12, 0.12)
        m.tube([(x, 1.2, -0.95), (x + lean, 2.0, -0.85), (x + lean * 2, 2.25, 0), (x + lean, 2.0, 0.85),
                (x, 1.2, 0.95)], 0.032, SOOT, sides=8)
    m.blob(0.45, (1.6, 0.6, 1.2), (-1.3, 1.02, 0.1), SOOT, sub=4, jag=0.45)
    for x, z in ((-0.3, -0.45), (-0.55, 0.45), (-1.9, -0.4)):
        m.box((0.55, 0.45, 0.55), (x, 1.1, z), CHAR, bevel=0.04, rot=(0.1, x, 0.06), dent=0.03)
    embers(m, 46, -1.2, 1.3, 0.05, 0.75, 0.65)
    embers(m, 14, 2.15, 1.12, 0, 0.18, 0.6)
    debris(m, 60, 2.6, 1.15)
    return m


def car():
    """Burnt civic runabout on its rims, 2.9 x 1.6."""
    m = Model('wreck_car', 23)
    m.box((2.8, 0.48, 1.5), (0, 0.58, 0), BURNT, 'metal', bevel=0.16, seg=3, dent=0.035, grime=0.7)
    m.box((0.85, 0.12, 1.4), (1.0, 0.86, 0), SCORCH, 'metal', bevel=0.05, rot=(0, 0, 0.14), dent=0.03)
    for z in (-0.68, 0.68):
        m.tube([(0.55, 0.82, z), (0.15, 1.42, z * 0.88), (-0.75, 1.45, z * 0.88), (-1.15, 0.82, z)], 0.045, CHAR,
               sides=10)
        m.tube([(-0.25, 0.82, z), (-0.28, 1.43, z * 0.88)], 0.04, CHAR, sides=10)
        for x in (-0.9, 0.9):
            m.torus(0.37, 0.05, (x, 0.36, z * 1.1), CHAR, rot=(PI / 2, 0, 0), seg=30)
        m.box((0.09, 0.03, 0.04), (-0.05, 0.72, z * 1.12), STEEL, 'metal')
    m.box((1.0, 0.07, 1.25), (-0.3, 1.47, 0), CHAR, 'metal', bevel=0.03, dent=0.06)
    for x in (-0.9, 0.9):
        wheel(m, x, 0.34, 0.7, 0.36, x > 0)
        wheel(m, x, 0.34, -0.7, 0.36, x < 0)
    for x in (0.2, -0.6):
        for z in (-0.33, 0.33):
            m.box((0.14, 0.55, 0.45), (x, 1.02, z), SOOT, bevel=0.06, rot=(0, 0, 0.2))
    m.torus(0.17, 0.022, (0.5, 0.98, 0.32), SOOT, rot=(0, 0, PI / 2 - 0.5))
    for z in (-0.5, 0.5):
        m.cyl(0.1, 0.06, (1.43, 0.64, z), STEEL, 'metal', 18, rot=(0, 0, PI / 2))
    m.box((0.1, 0.16, 1.55), (1.45, 0.45, 0), SOOT, 'metal', bevel=0.035, rot=(0.05, 0, 0))
    embers(m, 34, 0.95, 0.95, 0, 0.35, 0.55)
    embers(m, 12, -0.3, 0.84, 0, 0.4, 0.4)
    debris(m, 45, 1.8, 0.95)
    return m


def flyer():
    """Downed Authority cargo drone, 3.6 x 2.4, keeled over."""
    m = Model('wreck_flyer', 31)
    tilt = 0.12
    m.lathe([(0.12, -1.5), (0.42, -1.3), (0.62, -0.7), (0.66, 0.3), (0.52, 1.1), (0.22, 1.55), (0.06, 1.68)],
            (0, 0.72, 0), '#3a3d40', 'metal', 28, rot=(tilt, 0, -PI / 2), dent=0.04, grime=0.7)
    for x in (-0.95, -0.35, 0.25, 0.85):
        m.torus(0.66 if abs(x) < 0.6 else 0.57, 0.028, (x, 0.72, 0), SOOT, rot=(0, 0, PI / 2), seg=36)
    for x, z, y, roll in ((0.9, 0.98, 1.02, 0.3), (-0.9, 0.98, 0.9, 0.18), (0.9, -0.98, 0.42, -0.35),
                          (-0.9, -0.98, 0.5, -0.2)):
        m.tube([(x * 0.55, 0.75, z * 0.35), (x, y, z * 0.85)], 0.08, SCORCH, sides=12)
        m.torus(0.37, 0.07, (x, y, z), BURNT, rot=(roll, 0, 0), seg=36, sides=12)
        m.cyl(0.09, 0.2, (x, y, z), STEEL, 'metal', 16, rot=(roll, 0, 0))
        for i in range(5):
            a = i / 5 * 2 * PI + x
            m.box((0.29, 0.015, 0.09), (x + math.cos(a) * 0.19, y - math.sin(a) * 0.19 * math.sin(roll),
                                        z + math.sin(a) * 0.19 * math.cos(roll)), SOOT, 'metal',
                  rot=(roll, -a, 0.25))
    m.box((0.9, 0.5, 0.75), (-0.2, 0.3, 0), CHAR, 'metal', bevel=0.07, rot=(0.1, 0.15, 0), dent=0.035)
    for i in range(6):
        x = -0.55 + i * 0.14
        m.box((0.04, 0.54, 0.79), (x, 0.3, 0), SOOT, 'metal', rot=(0.1, 0.15, 0))
    m.box((0.75, 0.06, 0.5), (-1.75, 1.15, -0.1), BURNT, 'metal', rot=(0.8, 0.2, 0.5), dent=0.04)
    m.tube([(0.5, 1.25, 0.2), (0.8, 1.55, 0.5), (1.3, 1.1, 0.75), (1.6, 0.08, 0.9)], 0.022, SOOT, 'matte')
    m.tube([(-0.4, 1.3, -0.1), (-0.8, 1.6, -0.5), (-1.2, 0.9, -0.8), (-1.5, 0.05, -1.0)], 0.018, SOOT, 'matte')
    embers(m, 40, 0.15, 1.33, 0.02, 0.55, 0.2)
    embers(m, 16, -0.2, 0.58, 0.3, 0.35, 0.12)
    debris(m, 55, 2.0, 1.25)
    return m


export('level_wrecks.glb', [truck(), car(), flyer()])
