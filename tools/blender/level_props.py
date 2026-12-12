"""Original level dressing props (unit C).
Run: blender -b --factory-startup --python tools/blender/level_props.py"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from level_kit import Model, export  # noqa: E402

PI = math.pi
STEEL, DARK, RUST, YELLOW = '#6f7a80', '#2c3238', '#7a4a30', '#c99a1e'
WOOD, BURLAP, CANVAS, CONCRETE = '#8a6640', '#8d7b5a', '#5d6b52', '#8b8a84'
MODELS = []


def model(fn):
    m = Model(fn.__name__, seed=len(MODELS) + 3)
    fn(m)
    MODELS.append(m)
    return fn


def rivets(m, n, fn, color=DARK, r=0.012):
    for i in range(n):
        m.blob(r, (1, 1, 1), fn(i), color, 'metal', sub=1, jag=0)


def drum(m, x, z, color, dent=0.006, y=0.0):
    r, h = 0.29, 0.88
    m.lathe([(r - 0.02, 0.0), (r + 0.01, 0.02), (r - 0.006, 0.045), (r - 0.006, 0.27), (r + 0.012, 0.29),
             (r - 0.006, 0.31), (r - 0.006, 0.57), (r + 0.012, 0.59), (r - 0.006, 0.61), (r - 0.006, h - 0.045),
             (r + 0.01, h - 0.02), (r - 0.02, h), (r - 0.04, h - 0.03)], (x, y, z), color, 'metal', 28, dent=dent,
            grime=0.5)
    m.cyl(0.045, 0.025, (x + 0.14, y + h - 0.025, z + 0.05), DARK, 'metal', 14)
    m.cyl(0.025, 0.02, (x - 0.12, y + h - 0.025, z - 0.1), DARK, 'metal', 10)


@model
def barrel_cluster(m):
    drum(m, -0.34, -0.12, RUST)
    drum(m, 0.3, -0.2, '#3d5a63')
    drum(m, 0.05, 0.32, YELLOW, 0.012)


@model
def barrel(m):
    drum(m, 0, 0, '#3d5a63', 0.01)


def pallet(m, y, yaw=0.0):
    for z in (-0.42, -0.21, 0.0, 0.21, 0.42):
        m.box((1.2, 0.024, 0.15), (0, y + 0.132, z), WOOD, rot=(0, yaw, 0), grime=0.5)
    for x in (-0.55, 0.0, 0.55):
        for z in (-0.44, 0.0, 0.44):
            m.box((0.1, 0.09, 0.11), (x, y + 0.072, z), WOOD, grime=0.6)
        m.box((0.1, 0.024, 1.0), (x, y + 0.012, 0), WOOD, grime=0.6)


@model
def pallet_stack(m):
    for i in range(4):
        pallet(m, i * 0.146, (i % 2) * 0.05)


def crate(m, x, y, z, s, color, yaw=0.0):
    m.box((s, s, s), (x, y + s / 2, z), color, bevel=0.02, rot=(0, yaw, 0))
    for dy in (0.05, s - 0.05):
        m.box((s + 0.03, 0.07, s + 0.03), (x, y + dy, z), DARK, 'metal', rot=(0, yaw, 0))
    c, sn = math.cos(yaw), math.sin(yaw)
    for lx in (-s / 2, s / 2):
        for lz in (-s / 2, s / 2):
            m.box((0.07, s, 0.07), (x + lx * c + lz * sn, y + s / 2, z - lx * sn + lz * c), DARK, 'metal',
                  rot=(0, yaw, 0))
    rivets(m, 8, lambda i: (x - s / 2 + 0.07 + (i % 4) * (s - 0.14) / 3, y + (0.05 if i < 4 else s - 0.05),
                            z + s / 2 + 0.02))


@model
def crate_stack(m):
    crate(m, -0.35, 0, 0, 0.72, CANVAS)
    crate(m, 0.45, 0, 0.05, 0.6, WOOD, 0.2)
    crate(m, -0.25, 0.72, -0.02, 0.52, '#6a5138', -0.25)


def sack(m, x, y, z, yaw):
    m.blob(0.3, (1.15, 0.55, 0.8), (x, y + 0.15, z), BURLAP, sub=4, jag=0.16, rot=(0, yaw, 0), grime=0.45)
    m.torus(0.05, 0.016, (x + 0.33 * math.cos(yaw), y + 0.19, z - 0.33 * math.sin(yaw)), '#4a3c28', 'matte',
            rot=(0, 0, PI / 2), seg=10, sides=6)


@model
def sack_pile(m):
    for x, y, z, a in ((-0.45, 0, 0, 0.2), (0.18, 0, 0.05, -0.3), (0.7, 0, -0.05, 0.6), (-0.15, 0.26, 0, 0.1),
                       (0.45, 0.26, 0.02, -0.15), (0.12, 0.5, 0, 0.35)):
        sack(m, x, y, z, a)


@model
def handcart(m):
    m.box((1.3, 0.08, 0.7), (0, 0.55, 0), WOOD, grime=0.5)
    for z in (-0.35, 0.35):
        m.box((1.3, 0.18, 0.05), (0, 0.67, z), WOOD)
        m.torus(0.3, 0.035, (-0.25, 0.33, z * 1.25), DARK, rot=(PI / 2, 0, 0), seg=28)
        for i in range(8):
            a = i * PI / 8
            m.tube([(-0.25 - 0.3 * math.cos(a), 0.33 - 0.3 * math.sin(a), z * 1.25),
                    (-0.25 + 0.3 * math.cos(a), 0.33 + 0.3 * math.sin(a), z * 1.25)], 0.012, STEEL, sides=6)
        m.tube([(0.6, 0.55, z * 0.8), (1.0, 0.72, z * 0.8), (1.15, 0.74, z * 0.8)], 0.022, STEEL)
    m.tube([(0.45, 0.5, 0), (0.55, 0.03, 0)], 0.03, DARK)
    crate(m, -0.3, 0.59, 0, 0.4, CANVAS, 0.3)
    sack(m, 0.3, 0.6, 0, 0.4)


@model
def pipe_cluster(m):
    for i, (y, r, col) in enumerate(((2.45, 0.075, STEEL), (2.68, 0.05, RUST), (2.83, 0.035, YELLOW))):
        z = r + 0.04
        m.tube([(-1.5, y, z), (1.5, y, z)], r, col, sides=16, smooth=1)
        for x in (-1.45, -0.5, 0.55, 1.45):
            m.torus(r + 0.008, 0.016, (x, y, z), DARK, rot=(0, 0, PI / 2), seg=18)
            m.box((0.05, 0.03, z), (x, y - r - 0.01, z / 2), DARK, 'metal')
    m.torus(0.1, 0.016, (0.2, 2.45, 0.21), '#8c2f24', rot=(PI / 2, 0, 0))
    for a in (0, PI / 2):
        m.box((0.19, 0.016, 0.016), (0.2, 2.45, 0.21), '#8c2f24', 'metal', rot=(0, 0, a))


@model
def cable_tray(m):
    for y, z in ((2.62, 0.04), (2.62, 0.24)):
        m.box((3.0, 0.05, 0.015), (0, y, z), STEEL, 'metal', bevel=0.004)
    for i in range(16):
        m.box((0.03, 0.012, 0.2), (-1.45 + i * 0.193, 2.6, 0.14), STEEL, 'metal', bevel=0.003)
    for k, col in enumerate(('#14171a', '#30140f', '#1d2b33', '#14171a')):
        z = 0.08 + k * 0.042
        m.tube([(-1.5, 2.63, z), (-0.8, 2.62, z), (-0.2, 2.64, z), (0.5, 2.62, z), (1.5, 2.63, z)], 0.017, col,
               'matte', sides=8)
    m.tube([(0.6, 2.6, 0.2), (0.75, 2.34, 0.23), (1.05, 2.42, 0.2), (1.1, 2.62, 0.12)], 0.014, '#14171a', 'matte')


@model
def fuse_box(m):
    m.box((0.55, 0.75, 0.14), (0, 1.55, 0.07), '#56635c', 'metal', bevel=0.02)
    m.box((0.47, 0.66, 0.02), (0, 1.55, 0.15), '#46534d', 'metal')
    for i in range(3):
        for j in range(4):
            m.box((0.06, 0.09, 0.035), (-0.15 + i * 0.15, 1.34 + j * 0.135, 0.17), DARK, bevel=0.008)
    m.box((0.05, 0.14, 0.04), (0.21, 1.55, 0.18), YELLOW, 'metal')
    m.blob(0.018, (1, 1, 1), (-0.19, 1.86, 0.17), (0.1, 1.4, 0.5), 'glow', sub=2, jag=0)
    for x in (-0.16, 0.0, 0.16):
        m.tube([(x, 1.93, 0.07), (x, 2.3, 0.05), (x * 1.6, 2.7, 0.05), (x * 1.6, 3.0, 0.05)], 0.022, STEEL, sides=10)
        for y in (2.05, 2.55):
            m.box((0.07, 0.03, 0.07), (x * (1.0 if y < 2.3 else 1.45), y, 0.035), DARK, 'metal')
    rivets(m, 8, lambda i: (-0.24 + (i % 2) * 0.48, 1.24 + (i // 2) * 0.205, 0.165), STEEL)


@model
def wall_conduit(m):
    for x, col in ((-0.1, STEEL), (0.02, RUST), (0.12, DARK)):
        m.tube([(x, 0.02, 0.05), (x, 1.9, 0.05), (x + 0.06, 2.3, 0.07), (x + 0.06, 3.0, 0.05)], 0.032, col, sides=12)
    for y in (0.4, 1.3, 2.6):
        m.box((0.34, 0.06, 0.05), (0.02, y, 0.04), DARK, 'metal')
    m.box((0.2, 0.26, 0.1), (0.02, 0.95, 0.09), '#4c565c', 'metal', bevel=0.015)


@model
def vent_grille(m):
    m.box((0.95, 0.62, 0.05), (0, 2.15, 0.025), STEEL, 'metal', bevel=0.012)
    m.box((0.8, 0.48, 0.02), (0, 2.15, 0.045), '#0b0d0f', bevel=0.004)
    for i in range(10):
        m.box((0.8, 0.014, 0.05), (0, 1.94 + i * 0.047, 0.07), STEEL, 'metal', bevel=0.003, rot=(0.55, 0, 0))
    rivets(m, 8, lambda i: (-0.44 + (i % 4) * 0.293, 1.87 + (i // 4) * 0.56, 0.055))


@model
def vent_duct(m):
    m.box((2.6, 0.42, 0.46), (0, 3.2, 0.25), '#7b848a', 'metal', bevel=0.03)
    for i in range(6):
        m.box((0.05, 0.47, 0.5), (-1.28 + i * 0.512, 3.2, 0.25), STEEL, 'metal', bevel=0.008)
        m.box((0.04, 0.6, 0.04), (-1.28 + i * 0.512, 3.5, 0.5), DARK, 'metal', bevel=0.005)
    m.box((0.6, 0.02, 0.3), (0.3, 2.985, 0.26), '#0b0d0f', bevel=0.003)
    for i in range(7):
        m.box((0.02, 0.02, 0.3), (0.04 + i * 0.09, 2.975, 0.26), STEEL, 'metal', bevel=0.003)


@model
def wall_lamp(m):
    m.box((0.34, 0.2, 0.06), (0, 2.55, 0.03), DARK, 'metal', bevel=0.02)
    m.box((0.26, 0.1, 0.07), (0, 2.54, 0.09), (2.6, 1.5, 0.55), 'glow', bevel=0.03)
    for i in range(5):
        m.torus(0.075, 0.007, (-0.11 + i * 0.055, 2.54, 0.085), STEEL, rot=(0, 0, PI / 2), seg=16, sides=6)
    m.tube([(0, 2.66, 0.04), (0.02, 2.85, 0.03), (0.3, 3.0, 0.03)], 0.014, DARK, sides=8)


@model
def hanging_lamp(m):
    m.tube([(0, 3.9, 0), (0.02, 3.5, 0), (0, 3.1, 0)], 0.01, DARK, sides=6)
    m.lathe([(0.04, 3.12), (0.07, 3.1), (0.24, 2.95), (0.25, 2.93), (0.22, 2.94)], (0, 0, 0), '#3b4a44', 'metal', 24)
    m.blob(0.085, (1, 0.8, 1), (0, 2.93, 0), (2.8, 1.8, 0.8), 'glow', sub=2, jag=0)


@model
def sign_board(m):
    m.box((1.1, 0.55, 0.04), (0, 2.25, 0.02), '#23333b', 'metal', bevel=0.01)
    m.box((1.0, 0.45, 0.012), (0, 2.25, 0.045), '#c7b98a', bevel=0.003, grime=0.55)
    rng = m.rng
    for row, y in enumerate((2.38, 2.27, 2.17, 2.09)):
        x = -0.42
        h = 0.07 if row == 0 else 0.035
        while x < 0.4:
            w = rng.uniform(0.03, 0.09)
            m.box((min(w, 0.42 - x), h, 0.006), (x + w / 2, y, 0.054), '#1d2226' if row else '#8c2f24', bevel=0.001)
            x += w + 0.018
    rivets(m, 4, lambda i: (-0.52 + (i % 2) * 1.04, 2.0 + (i // 2) * 0.5, 0.045), STEEL, 0.016)


@model
def rubble(m):
    rng = m.rng
    for i in range(46):
        a, d = rng.random() * 2 * PI, rng.random() ** 0.7
        s = 0.11 * (1.05 - d) + 0.025
        m.blob(s, (1.3, 0.55, 1.0), (math.cos(a) * d * 0.75, s * 0.3, math.sin(a) * d * 0.35), CONCRETE, sub=2,
               jag=0.6, rot=(rng.random() * 0.5, rng.random() * 3, rng.random() * 0.5), flat=True, grime=0.5)
    for i in range(5):
        x, z = rng.uniform(-0.5, 0.5), rng.uniform(-0.2, 0.2)
        m.tube([(x, 0.02, z), (x + rng.uniform(-0.2, 0.2), 0.1, z + 0.05), (x + rng.uniform(-0.4, 0.4), 0.14, z)],
               0.008, RUST, sides=6)


@model
def litter(m):
    rng = m.rng
    for i in range(70):
        x, z = rng.gauss(0, 0.5), rng.gauss(0, 0.22)
        m.box((rng.uniform(0.04, 0.14), 0.004, rng.uniform(0.03, 0.1)), (x, 0.004 + rng.random() * 0.008, z),
              rng.choice(['#b9b2a0', '#8f8a7c', '#6b5a3c', '#7b3a2c']), bevel=0.001, rot=(0, rng.random() * 3, 0))
    for i in range(8):
        x, z = rng.uniform(-0.8, 0.8), rng.uniform(-0.3, 0.3)
        m.cyl(0.033, 0.12, (x, 0.033, z), rng.choice([STEEL, RUST, '#3d5a63']), 'metal', 14,
              rot=(PI / 2, rng.random() * 3, 0))


@model
def jerrycans(m):
    for x, col, yaw in ((-0.2, '#4d5a3a', 0.1), (0.2, '#8c2f24', -0.2)):
        m.box((0.32, 0.42, 0.14), (x, 0.21, 0), col, 'metal', bevel=0.045, rot=(0, yaw, 0))
        for a in (-0.7, 0.7):
            m.box((0.3, 0.025, 0.008), (x, 0.21, 0.076), col, 'metal', rot=(0, 0, a))
        m.tube([(x - 0.1, 0.42, 0), (x - 0.08, 0.48, 0), (x + 0.04, 0.48, 0), (x + 0.06, 0.42, 0)], 0.016, col,
               smooth=2)
        m.cyl(0.028, 0.06, (x + 0.11, 0.44, 0), DARK, 'metal', 12)


@model
def extinguisher(m):
    m.lathe([(0.07, 0.75), (0.09, 0.77), (0.09, 1.2), (0.075, 1.25), (0.03, 1.29), (0.025, 1.34)], (0, 0, 0.11),
            '#8c2f24', 'metal', 24)
    m.box((0.1, 0.03, 0.05), (0.02, 1.36, 0.11), DARK, 'metal')
    m.tube([(-0.02, 1.33, 0.11), (-0.14, 1.28, 0.13), (-0.13, 0.98, 0.14), (-0.09, 0.9, 0.16)], 0.014, '#14171a',
           'matte')
    for y in (0.85, 1.14):
        m.torus(0.095, 0.01, (0, y, 0.11), DARK)
        m.box((0.05, 0.04, 0.04), (0, y, 0.02), DARK, 'metal')


@model
def locker_bank(m):
    for i in range(3):
        x = -0.46 + i * 0.46
        m.box((0.45, 1.85, 0.26), (x, 0.96, 0.13), ('#51626a', '#4a5a60', '#57656a')[i], 'metal', bevel=0.014)
        m.box((0.39, 1.74, 0.012), (x, 0.96, 0.265), '#3f4d54', 'metal', bevel=0.004)
        for k in range(6):
            m.box((0.24, 0.012, 0.014), (x, 1.62 + k * 0.032, 0.272), '#14171a', bevel=0.003)
        m.box((0.025, 0.12, 0.03), (x + 0.14, 1.0, 0.282), STEEL, 'metal')
        m.box((0.1, 0.05, 0.006), (x - 0.04, 1.45, 0.273), '#c7b98a', bevel=0.001)


@model
def ac_unit(m):
    m.box((0.95, 0.6, 0.3), (0, 2.75, 0.17), '#8d9296', 'metal', bevel=0.04)
    for r in (0.07, 0.13, 0.19, 0.24):
        m.torus(r, 0.008, (-0.18, 2.75, 0.33), DARK, rot=(PI / 2, 0, 0), seg=28, sides=6)
    for i in range(5):
        m.box((0.2, 0.02, 0.02), (0.28, 2.6 + i * 0.075, 0.325), DARK, 'metal', bevel=0.004)
    for x in (-0.4, 0.4):
        m.tube([(x, 2.45, 0.02), (x, 2.45, 0.3), (x, 2.45, 0.3)], 0.018, DARK, smooth=1)
        m.tube([(x, 2.2, 0.02), (x, 2.45, 0.27)], 0.014, DARK)
    m.tube([(0.47, 2.6, 0.1), (0.62, 2.4, 0.08), (0.6, 1.4, 0.05), (0.62, 0.05, 0.05)], 0.025, '#14171a', 'matte')


@model
def drain_pipe(m):
    m.tube([(0, 0.25, 0.22), (0, 0.4, 0.1), (0, 1.0, 0.09), (0, 6.6, 0.09)], 0.07, RUST, sides=14, smooth=3)
    for y in (0.7, 1.9, 3.1, 4.3, 5.5):
        m.torus(0.078, 0.018, (0, y, 0.09), DARK, seg=18)
        m.box((0.22, 0.05, 0.03), (0, y, 0.015), DARK, 'metal')


@model
def lantern_string(m):
    pts = [(-3.0, 4.6, 0), (-1.5, 4.2, 0), (0, 4.08, 0), (1.5, 4.2, 0), (3.0, 4.6, 0)]
    m.tube(pts, 0.008, DARK, sides=5)
    for i, (x, col) in enumerate(((-2.2, (2.4, 0.7, 0.25)), (-1.1, (2.4, 1.7, 0.5)), (0, (0.3, 1.6, 1.5)),
                                  (1.1, (2.4, 1.7, 0.5)), (2.2, (2.4, 0.7, 0.25)))):
        y = 4.08 + 0.52 * (x / 3.0) ** 2 - 0.2
        m.blob(0.12, (1, 1.15, 1), (x, y, 0), col, 'glow', sub=3, jag=0)
        for dy in (-0.14, 0.14):
            m.cyl(0.055, 0.035, (x, y + dy, 0), DARK, 'metal', 14)


@model
def market_pots(m):
    for x, s, col in ((-0.35, 1.0, '#a45a3c'), (0.05, 0.75, '#8b6a4a'), (0.38, 0.9, '#3f6b70')):
        m.lathe([(0.08 * s, 0.0), (0.15 * s, 0.08 * s), (0.16 * s, 0.2 * s), (0.1 * s, 0.32 * s),
                 (0.13 * s, 0.36 * s), (0.11 * s, 0.34 * s)], (x, 0, 0), col, sides=24)
        for i in range(9):
            a = i * 0.7
            m.blob(0.075 * s, (1, 0.55, 1), (x + math.cos(a) * 0.08 * s, 0.4 * s + (i % 3) * 0.04,
                                             math.sin(a) * 0.08 * s), '#3f6e2e', sub=2, jag=0.7, grime=0.5)


@model
def breach_rim(m):
    """Torn lid opening, about 1 m radius in XZ, hanging below y = 0."""
    rng = m.rng
    for i in range(44):
        a = i / 44 * 2 * PI
        d = 1.05 + rng.uniform(-0.12, 0.18)
        m.blob(rng.uniform(0.12, 0.24), (1.2, 0.22, 0.8), (math.cos(a) * d, -0.02, math.sin(a) * d), '#4b4c4a',
               sub=2, jag=0.75, rot=(0, -a, 0), flat=True, grime=0.55)
    for i in range(14):
        a = rng.random() * 2 * PI
        c, s = math.cos(a), math.sin(a)
        drop = rng.uniform(0.04, 0.2)
        m.tube([(c * 1.12, -0.02, s * 1.12), (c * 0.86, -drop * 0.4, s * 0.86), (c * 0.72, -drop, s * 0.7)], 0.012,
               RUST, sides=6)
    for i in range(3):
        a = rng.random() * 2 * PI
        c, s = math.cos(a), math.sin(a)
        m.box((0.7, 0.045, 0.1), (c * 1.0, -0.09, s * 1.0), DARK, 'metal', rot=(0, -a, -0.16), dent=0.015)


@model
def barred_opening(m):
    """1.6 x 0.8 frame and bars; the sky is a separate shader quad behind it."""
    for y in (-0.42, 0.42):
        m.box((1.75, 0.09, 0.14), (0, y, 0.07), '#596066', 'metal', bevel=0.02)
    for x in (-0.84, 0.84):
        m.box((0.09, 0.93, 0.14), (x, 0, 0.07), '#596066', 'metal', bevel=0.02)
    for i in range(7):
        x = -0.66 + i * 0.22
        bend = 0.05 if i == 4 else 0.0
        m.tube([(x, -0.4, 0.09), (x + bend, 0, 0.09 + bend), (x, 0.4, 0.09)], 0.018, RUST, sides=10)
    rivets(m, 10, lambda i: (-0.72 + (i % 5) * 0.36, -0.42 + (i // 5) * 0.84, 0.15), STEEL, 0.02)


export('level_props.glb', MODELS)
