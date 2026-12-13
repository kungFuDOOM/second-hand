"""Human heads for the SECOND HAND soldiers, built from the MakeHuman hm08 base mesh and its CC0
assets (packed in cc0/makehuman/ by vendor_makehuman.py; see CREDITS.md).

Each character in mhlooks.py is the base mesh with its own morph targets, fitted on the rig's Head
bone, with the MakeHuman eyeballs and corneas, teeth, eyebrow and eyelash cards, and a skin painted
here over the CC0 skin photo: colour variation, buzz cut, stubble, wrinkles, pores and roughness.
The head keeps its own UV islands; soldiers.py places them in the right half of the soldier atlas.
"""

import math
import os

import bpy
import numpy as np
from mathutils import Vector

import geo
import mhlooks

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cc0', 'makehuman')

SCALE = 0.0975  # MakeHuman decimetres -> bind pose units
EYE_Z = 1.686
EYE_Y = -0.121  # eyeball centres; the face looks down -Y

# Face kinds, stored per face for the atlas and the Low tier.
BODY, SKIN, EYE, CARD, CORNEA, TEETH = range(6)

# Rectangles (x0, y0, x1, y1) in the square head half of the atlas. The skin island is laid on its
# side across the lower part; the rest sits above it.
SKIN_RECT_W = 1.0
EYE_RECT = (0.01, 0.62, 0.35, 0.96)
BROW_RECT = (0.37, 0.80, 0.69, 0.96)
LASH_RECT = (0.37, 0.62, 0.69, 0.78)
TEETH_RECT = (0.71, 0.62, 0.87, 0.78)
EMPTY_UV = (0.95, 0.95)  # stays transparent: the cornea samples it when drawn with the atlas

_pack = None


def data():
    global _pack
    if _pack is None:
        _pack = np.load(os.path.join(DATA, 'head.npz'))
    return _pack


def lin(h):
    h = h.lstrip('#')
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


class Textured(geo.Part):
    """A part with its own image material: `muv` samples the source image, `auv` places the face in
    the atlas. Both are lists (per face) of (u, v) per corner."""

    def __init__(self, verts, faces, surface, weights, kind, muv, auv, **kw):
        super().__init__(verts, faces, surface, weights, **kw)
        self.kind, self.muv, self.auv = kind, muv, auv


def head_weights(p):
    """Head bone for the face and skull, blending into the neck under the jaw and nape."""
    k = geo.smoothstep(1.548, 1.60, p.z + 0.55 * max(0.0, -0.06 - p.y))
    return {'Head': k, 'Neck': 1 - k} if 0 < k < 1 else {'Head' if k >= 1 else 'Neck': 1.0}


class Morph:
    """The morphed base mesh of one look."""

    def __init__(self, name):
        d = data()
        self.name, self.look = name, mhlooks.LOOKS[name]
        v = d['base_verts'].astype(np.float64).copy()
        for target, w in mhlooks.targets(self.look).items():
            v[d[f't:{target}:i']] += w * d[f't:{target}:d']
        self.base = v
        self.eye_mid = (v[d['eye_verts_l']].mean(0) + v[d['eye_verts_r']].mean(0)) / 2

    def bind(self, p):
        """MakeHuman space (y up, facing +z) -> bind pose (z up, facing -y)."""
        q = (np.asarray(p) - self.eye_mid) * SCALE
        return np.stack((q[..., 0], EYE_Y - q[..., 2], EYE_Z + q[..., 1]), -1)

    def proxy(self, name):
        """Vertices of a MakeHuman clothes proxy fitted to the morphed base, in the bind pose."""
        d = data()
        ref, weight, offset = d[f'{name}_ref'], d[f'{name}_weight'], d[f'{name}_offset']
        scale = np.array([abs(self.base[int(a)][i] - self.base[int(b)][i]) / den
                          for i, (a, b, den) in enumerate(d[f'{name}_scale'])])
        pos = (self.base[ref] * weight[:, :, None]).sum(1) + offset * scale
        return self.bind(pos)


def _faces(arr):
    return [[int(i) for i in f if i >= 0] for f in arr]


def _place(uv, rect, src):
    """Maps uv inside the box `src` = (u0, v0, u1, v1) onto the atlas rectangle `rect`."""
    u0, v0, u1, v1 = src
    x0, y0, x1, y1 = rect
    return [(x0 + (u - u0) / (u1 - u0) * (x1 - x0), y0 + (v - v0) / (v1 - v0) * (y1 - y0)) for u, v in uv]


# ---------------------------------------------------------------------------------------------
# Skin painting (numpy, in the skin image's own UV space)
# ---------------------------------------------------------------------------------------------

def _lattice(i, j, k, seed):
    n = (i * 73856093) ^ (j * 19349663) ^ (k * 83492791) ^ (seed * 2654435761)
    n = (n ^ (n >> 13)) * 1274126177
    return ((n ^ (n >> 16)) & 0xFFFF).astype(np.float32) / 65535.0


def value_noise(p, freq, seed):
    """Trilinear value noise in -1..1 at points p (..., 3)."""
    q = p * freq
    i = np.floor(q).astype(np.int64)
    f = (q - i).astype(np.float32)
    f = f * f * (3 - 2 * f)
    out = 0.0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = ((f[..., 0] if dx else 1 - f[..., 0]) * (f[..., 1] if dy else 1 - f[..., 1])
                     * (f[..., 2] if dz else 1 - f[..., 2]))
                out = out + w * _lattice(i[..., 0] + dx, i[..., 1] + dy, i[..., 2] + dz, seed)
    return out * 2 - 1


def rasterise(uv, pos, tris, w, h):
    """Position map (h, w, 3) and coverage for triangles given per corner uv and 3D position."""
    out = np.zeros((h, w, 3), np.float32)
    hit = np.zeros((h, w), bool)
    px = uv * (w, h) - 0.5
    for t in range(len(tris)):
        a, b, c = px[t]
        lo = np.maximum(np.floor(np.minimum(np.minimum(a, b), c)).astype(int) - 1, 0)
        hi = np.minimum(np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 2, (w, h))
        if (hi <= lo).any():
            continue
        x, y = np.meshgrid(np.arange(lo[0], hi[0]), np.arange(lo[1], hi[1]))
        det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(det) < 1e-9:
            continue
        l1 = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / det
        l2 = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / det
        inside = (l1 >= -0.02) & (l2 >= -0.02) & (l1 + l2 <= 1.02)
        p = pos[t]
        val = p[0] + l1[..., None] * (p[1] - p[0]) + l2[..., None] * (p[2] - p[0])
        out[y[inside], x[inside]] = val[inside]
        hit[y[inside], x[inside]] = True
    for _ in range(6):  # pad past the island edges
        for shift, axis in ((1, 0), (-1, 0), (1, 1), (-1, 1)):
            grow = ~hit & np.roll(hit, shift, axis)
            out[grow] = np.roll(out, shift, axis)[grow]
            hit |= grow
    return out, hit


def _seg(p, a, b):
    """Distance from points p to segment ab, in the face plane (x, z)."""
    a, b = np.array(a, np.float32), np.array(b, np.float32)
    q = p[..., [0, 2]] - a
    ab = b - a
    t = np.clip(q @ ab / (ab @ ab), 0, 1)
    return np.linalg.norm(q - t[..., None] * ab, axis=-1), t


def _bell(d, width):
    return np.exp(-(d / width) ** 2)


def _mix(c, other, w):
    w = np.clip(w, 0, 1)[..., None]
    return c * (1 - w) + np.asarray(other, np.float32) * w


def landmarks(skin_pos):
    """Nose tip and mouth heights from the morphed surface."""
    z, y = skin_pos[:, 2], skin_pos[:, 1]
    mid = (np.abs(skin_pos[:, 0]) < 0.006) & (z < EYE_Z - 0.02) & (z > EYE_Z - 0.065)
    nose = skin_pos[mid][np.argmin(y[mid])]
    return float(nose[2]), float(nose[2] - 0.028)


def hairline(azimuth):
    """Lowest hair height (relative to the eyes) by angle away from the face, degrees."""
    keys = [(0, 0.064), (25, 0.066), (42, 0.055), (55, 0.028), (68, 0.000), (76, -0.022), (84, 0.014),
            (95, 0.016), (112, -0.016), (140, -0.038), (180, -0.046)]
    return np.interp(azimuth, [k[0] for k in keys], [k[1] for k in keys])


def paint(look, base, pos, hit, mouth_z, nose_z):
    """Returns (colour sRGB (h, w, 3), roughness, height) for the skin texels."""
    x, y, z = pos[..., 0], pos[..., 1], pos[..., 2] - EYE_Z
    ax = np.abs(x)
    front = np.clip((-0.055 - y) / 0.035, 0, 1)
    azimuth = np.degrees(np.abs(np.arctan2(x, -(y + 0.045))))
    col = np.clip(base * np.array(look['tint'], np.float32), 0, 1)
    rough = np.full(x.shape, 0.52, np.float32)
    height = np.zeros(x.shape, np.float32)
    nz, mz = nose_z - EYE_Z, mouth_z - EYE_Z

    # Blood close to the surface: cheeks, nose, ears, lids.
    red = col * np.array((1.02, 0.80, 0.78), np.float32)
    cheek = _bell(ax - 0.042, 0.018) * _bell(z + 0.038, 0.017) * front
    nose = _bell(ax, 0.016) * _bell(z - nz - 0.002, 0.012) * front
    ears = _bell(ax - 0.082, 0.014) * _bell(z + 0.02, 0.035)
    col = _mix(col, red, 0.45 * cheek + 0.55 * nose + 0.6 * ears)
    under = _bell(ax - 0.031, 0.015) * _bell(z + 0.0135, 0.0055) * front
    col = _mix(col, col * np.array((0.78, 0.70, 0.74), np.float32), under * (0.35 + 0.5 * look['wrinkles']))

    # Mottling at three scales, a little warmer or cooler from patch to patch.
    broad, mid, fine = value_noise(pos, 70, 1), value_noise(pos, 260, 2), value_noise(pos, 900, 3)
    col *= (1 + 0.055 * broad + 0.05 * mid + 0.045 * fine)[..., None]
    col *= np.stack((1 + 0.03 * value_noise(pos, 110, 4), np.ones_like(x), 1 - 0.02 * value_noise(pos, 130, 5)), -1)

    # Pores, finer and deeper on the nose and cheeks.
    pores = np.clip(value_noise(pos, 850, 6) * 1.6 - 0.5, 0, 1)
    height -= pores * (0.35 + 0.65 * np.clip(cheek + nose, 0, 1))
    height += 0.25 * value_noise(pos, 420, 7) + 0.2 * mid

    # Wrinkles: forehead lines, frown lines, crow's feet, nose to mouth folds, under eye bags.
    lines = np.zeros(x.shape, np.float32)
    wob = 0.0016 * value_noise(pos, 90, 8)
    for h, span, amp in ((0.034, 0.042, 0.8), (0.047, 0.047, 1.0), (0.060, 0.034, 0.6)):
        lines += amp * _bell(z - h - wob + 0.9 * x * x, 0.0011) * _bell(ax ** 3, span ** 3) * front
    for sx in (-1, 1):
        lines += 0.4 * _bell(_seg(pos - (0, 0, EYE_Z), (sx * 0.008, 0.012), (sx * 0.011, 0.031))[0], 0.0009) * front
        for dz in (-0.007, 0.0, 0.007):
            d, t = _seg(pos - (0, 0, EYE_Z), (sx * 0.049, dz * 0.4), (sx * 0.066, dz * 1.8))
            lines += 0.55 * _bell(d, 0.0008) * (1 - 0.6 * t)
        d, t = _seg(pos - (0, 0, EYE_Z), (sx * 0.020, nz + 0.001), (sx * 0.034, mz - 0.004))
        lines += 1.2 * _bell(d, 0.0016) * front * (1 - 0.4 * t)
        d, t = _seg(pos - (0, 0, EYE_Z), (sx * 0.019, -0.0135), (sx * 0.044, -0.0125))
        lines += 0.6 * _bell(d, 0.0009) * front
    lines *= look['wrinkles']
    height -= 2.6 * np.clip(lines, 0, 1.3)
    col = _mix(col, col * np.array((0.70, 0.62, 0.60), np.float32), 0.55 * lines)

    # Roughness: oily T zone and nose, dry elsewhere; lips smoother.
    tzone = np.clip(nose * 1.3 + _bell(ax, 0.03) * _bell(z - 0.04, 0.035) * front, 0, 1)
    rough -= 0.13 * tzone
    rough += 0.07 * value_noise(pos, 300, 9) + 0.05 * pores

    # Lips: less glossy pink than the source photo, with creases.
    lips = _bell(ax ** 2, 0.024 ** 2) * _bell((z - mz) ** 2, 0.008 ** 2) * front
    grey = col.mean(-1, keepdims=True)
    col = _mix(col, grey + (col - grey) * 0.72, lips * 0.8)
    height += 1.2 * lips * value_noise(pos * np.array((1.0, 0.3, 0.3), np.float32), 700, 10)
    rough -= 0.16 * lips
    seam = _bell(z - mz, 0.0011) * _bell(ax ** 4, 0.022 ** 4) * front
    col = _mix(col, col * np.array((0.62, 0.45, 0.45), np.float32), 0.7 * seam)

    # Stubble: jaw, chin, upper lip and under the chin; speckled hairs over a blue grey shadow.
    beard = np.clip((nz - 0.004 - z) / 0.014, 0, 1) * np.clip((-0.018 - y) / 0.03, 0, 1)
    beard = np.maximum(beard, _bell(ax - 0.066, 0.012) * np.clip((-0.01 - z) / 0.02, 0, 1) * np.clip((z + 0.1) / 0.02, 0, 1))
    beard *= 1 - np.clip(lips * 1.6, 0, 1)
    beard *= np.clip((z + 0.158) / 0.035, 0, 1)
    hair = np.array(look['hair'], np.float32) / 255
    speck = np.clip(value_noise(pos, 1150, 11) * 2.4 - 0.25, 0, 1)
    s = look['stubble']
    col = _mix(col, col * np.array((0.74, 0.76, 0.80), np.float32), 0.75 * s * beard)
    col = _mix(col, hair * 0.55 + 0.02, s * beard * speck * 0.7)
    height += 1.1 * s * beard * speck
    rough += 0.1 * s * beard

    # Buzz cut: short dense hairs above the hairline, thinning into the skin at the edge.
    line = hairline(azimuth) + 0.0025 * value_noise(pos, 180, 12)
    if look.get('shaved_temples'):
        # Keep hair strictly above the peaked-cap lower band (c.z = 1.712 -> +0.026 above EYE_Z,
        # plus generous margin) so no grey hair peeks out at the temples or sides.
        cap_line = 0.044 + 0.010 * np.cos(np.radians(azimuth))
        line = np.maximum(line, cap_line)
    scalp = np.clip((z - line) / 0.010 + 0.5, 0, 1)
    ear = _bell(ax - 0.084, 0.016) * _bell(z + 0.015, 0.032) * _bell(y + 0.035, 0.026)
    scalp *= 1 - np.clip(ear * 2.2 - 0.2, 0, 1)
    strand = value_noise(pos * np.array((1.0, 0.55, 0.8), np.float32), 1000, 13)
    clump = value_noise(pos, 240, 14)
    cover = np.clip(look['hair_cover'] + 0.42 * strand + 0.12 * clump, 0, 1)
    scalp_skin = col.copy()
    scalp_skin[scalp > 0] = _mix(col, col.mean(-1, keepdims=True) * np.array((1.1, 0.95, 0.85), np.float32), 0.6)[scalp > 0]
    shade = hair * (1 + 0.45 * strand + 0.2 * clump)[..., None]
    col = _mix(col, _mix(scalp_skin, shade, cover), scalp)
    height += 1.6 * scalp * (strand + 0.6 * clump)
    rough += 0.14 * scalp

    col[~hit] = base[~hit]
    return np.clip(col, 0, 1), np.clip(rough, 0.2, 0.95), height


# ---------------------------------------------------------------------------------------------
# Images
# ---------------------------------------------------------------------------------------------

IMAGES = {}  # surface name -> dict of bpy images / values, read by soldiers.texture_material


def _load_pixels(path):
    """(h, w, 4) float array, row 0 at the bottom (Blender order), values as stored."""
    img = bpy.data.images.load(path)
    img.colorspace_settings.name = 'sRGB'
    w, h = img.size
    buf = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(buf)
    bpy.data.images.remove(img)
    return buf.reshape(h, w, 4)


def _image(name, rgb, alpha=None, srgb=True, float_buffer=False):
    h, w = rgb.shape[:2]
    img = bpy.data.images.new(name, w, h, alpha=True, float_buffer=float_buffer)
    img.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
    out = np.ones((h, w, 4), np.float32)
    out[..., :3] = rgb if rgb.ndim == 3 else rgb[..., None]
    if alpha is not None:
        out[..., 3] = alpha
    img.pixels.foreach_set(out.ravel())
    img.pack()
    return img


# ---------------------------------------------------------------------------------------------
# Pieces
# ---------------------------------------------------------------------------------------------

def tuck_neck(pos):
    """Draws the base of the neck in so that it ends inside every collar (at most 56 mm around the
    neck axis at the bottom). The jaw and chin, above 1.565, are left alone."""
    off = pos[:, :2] - (0.0, -0.045)
    r = np.maximum(np.linalg.norm(off, axis=1), 1e-6)
    back = off[:, 1] > 0
    top = np.where(back, 1.605, 1.565)  # the nape slopes in from higher up
    t = np.clip((top - pos[:, 2]) / (top - 1.525), 0, 1)
    floor = np.where(back, 0.050, 0.054)
    limit = np.where(t > 0, 0.095 - (0.095 - floor) * np.sqrt(t), 1.0)
    pos = pos.copy()
    pos[:, :2] = (0.0, -0.045) + off * np.minimum(1.0, limit / r)[:, None]
    return pos


def _skin_part(m):
    d = data()
    every, all_fuv = _faces(d['skin_faces']), d['skin_fuv']
    # The neck ends inside the collar: the base of it would show through at the shoulders.
    at = m.bind(m.base)
    inside = (at[:, 2] > 1.492) & ~((at[:, 2] < 1.562) & (np.abs(at[:, 0]) > 0.068))
    keep = [k for k, f in enumerate(every) if inside[f].all()]
    faces, fuv = [every[k] for k in keep], all_fuv[keep]
    used = sorted({i for f in faces for i in f})
    remap = {i: k for k, i in enumerate(used)}
    pos = tuck_neck(m.bind(m.base[used]))
    faces = [[remap[i] for i in f] for f in faces]
    muv, auv = [], []
    base = _load_pixels(os.path.join(DATA, f'skin_{m.look["skin"]}.webp'))
    h, w = base.shape[:2]
    # The island is portrait: turn it on its side to fill the width of the head square.
    top = SKIN_RECT_W * w / h
    for k, f in enumerate(faces):
        uv = d['skin_uv'][fuv[k][:len(f)]]
        local = [(float(u), float(v)) for u, v in uv]
        muv.append(local)
        auv.append([(0.003 + lv * (SKIN_RECT_W - 0.006), 0.003 + (1 - lu) * (top - 0.006)) for lu, lv in local])

    tri_uv, tri_pos = [], []
    for k, f in enumerate(faces):
        for c in range(1, len(f) - 1):
            tri_uv.append((muv[k][0], muv[k][c], muv[k][c + 1]))
            tri_pos.append((pos[f[0]], pos[f[c]], pos[f[c + 1]]))
    pmap, hit = rasterise(np.array(tri_uv), np.array(tri_pos, np.float32), tri_uv, w, h)
    nose_z, mouth_z = landmarks(pos)
    col, rough, height = paint(m.look, base[..., :3], pmap, hit, mouth_z, nose_z)
    tag = f'mhskin-{m.name}'
    IMAGES['mhskin'] = dict(color=_image(tag, col), rough=_image(tag + '-r', rough, srgb=False),
                            height=_image(tag + '-h', height, srgb=False, float_buffer=True), bump=0.00045)
    verts = [Vector(p) for p in pos]
    return Textured(verts, faces, 'mhskin', head_weights, SKIN, muv, auv)


def _subset(verts, faces, fuv, uv, keep):
    faces2 = [faces[k] for k in keep]
    used = sorted({i for f in faces2 for i in f})
    remap = {i: n for n, i in enumerate(used)}
    return ([Vector(verts[i]) for i in used], [[remap[i] for i in f] for f in faces2],
            [[(float(uv[j][0]), float(uv[j][1])) for j in fuv[k][:len(faces[k])]] for k in keep])


def _eye_parts(m):
    d = data()
    verts = m.proxy('eyes')
    faces, fuv, uv = _faces(d['eyes_faces']), d['eyes_fuv'], d['eyes_uv']
    cornea, ball = [], []
    for k, f in enumerate(faces):
        c = uv[fuv[k][:len(f)]].mean(0)
        (cornea if c[0] > 0.85 and c[1] < 0.15 else ball).append(k)
    img = _load_pixels(os.path.join(DATA, f'eye_{m.look["iris"]}.webp'))
    rgb = img[..., :3].copy()
    lum = rgb.mean(-1, keepdims=True)
    white = np.clip((lum - 0.42) / 0.2, 0, 1)
    rgb *= 1 - 0.2 * white  # the sclera is never paper white under a brow
    IMAGES['mheye'] = dict(color=_image(f'mheye-{m.name}', rgb), rough=0.06)
    parts = []
    bv, bf, buv = _subset(verts, faces, fuv, uv, ball)
    # Both eyes share one atlas square: each uses its own disc of the source image.
    auv = []
    for f, corners in zip(bf, buv):
        right = bv[f[0]].x < 0
        mine = [c for c, g in zip(buv, bf) if (bv[g[0]].x < 0) == right]
        lo = np.min([p for c in mine for p in c], 0)
        hi = np.max([p for c in mine for p in c], 0)
        auv.append(_place(corners, EYE_RECT, (lo[0], lo[1], hi[0], hi[1])))
    parts.append(Textured(bv, bf, 'mheye', 'Head', EYE, buv, auv))
    cv, cf, cuv = _subset(verts, faces, fuv, uv, cornea)
    IMAGES['mhcornea'] = dict(color=None, rough=0.03)
    parts.append(Textured(cv, cf, 'mhcornea', 'Head', CORNEA, cuv, [[EMPTY_UV] * len(f) for f in cf]))
    return parts


def _teeth_part(m, tris=420):
    d = data()
    verts = m.proxy('teeth')
    faces, fuv, uv = _faces(d['teeth_faces']), d['teeth_fuv'], d['teeth_uv']
    me = bpy.data.meshes.new('teeth')
    me.from_pydata([tuple(v) for v in verts], [], faces)
    layer = me.uv_layers.new(name='mh')
    flat = [uv[j] for k, f in enumerate(faces) for j in fuv[k][:len(f)]]
    layer.data.foreach_set('uv', np.array(flat, np.float32).ravel())
    obj = bpy.data.objects.new('teeth', me)
    bpy.context.scene.collection.objects.link(obj)
    mod = obj.modifiers.new('dec', 'DECIMATE')
    mod.ratio = min(1.0, tris / sum(len(f) - 2 for f in faces))
    out = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    luv = out.uv_layers['mh'].data
    ov = [v.co.copy() for v in out.vertices]
    of = [list(p.vertices) for p in out.polygons]
    muv = [[tuple(luv[i].uv) for i in p.loop_indices] for p in out.polygons]
    bpy.data.objects.remove(obj)
    img = _load_pixels(os.path.join(DATA, 'teeth.webp'))
    IMAGES['mhteeth'] = dict(color=_image(f'mhteeth-{m.name}', img[..., :3] * np.array((0.8, 0.74, 0.62), np.float32)),
                             rough=0.3)
    auv = [_place(c, TEETH_RECT, (0, 0, 1, 1)) for c in muv]
    return Textured(ov, of, 'mhteeth', head_weights, TEETH, muv, auv)


def _card_part(m, proxy, surface, image, rect, colour, lift=0.0004, strength=1.0, drop=0.0):
    """An alpha cut hair card (brows, lashes), with a reversed copy so it shows from both sides."""
    d = data()
    verts = m.proxy(proxy)
    faces, fuv, uv = _faces(d[f'{proxy}_faces']), d[f'{proxy}_fuv'], d[f'{proxy}_uv']
    verts = verts + np.array((0.0, -lift, -drop))
    img = _load_pixels(os.path.join(DATA, f'{image}.png'))
    h, w = img.shape[:2]
    lum = img[..., :3].mean(-1, keepdims=True)
    mean = float((lum[..., 0] * img[..., 3]).sum() / max(1e-6, img[..., 3].sum()))
    rgb = np.clip(np.array(colour, np.float32) / 255 * (0.6 + 0.4 * lum / max(mean, 0.05)), 0, 1)
    alpha = np.clip(img[..., 3] * strength, 0, 1)
    IMAGES[surface] = dict(color=_image(f'{surface}-{m.name}', np.broadcast_to(rgb, (h, w, 3)), alpha),
                           alpha=True, rough=0.6)
    all_uv = [(float(uv[j][0]), float(uv[j][1])) for k, f in enumerate(faces) for j in fuv[k][:len(f)]]
    lo, hi = np.min(all_uv, 0), np.max(all_uv, 0)
    bv = [Vector(v) for v in verts]
    n = len(bv)
    bv += [v + Vector((0, 0.00012, 0)) for v in bv]
    bf = faces + [[i + n for i in f[::-1]] for f in faces]
    muv = [[(float(uv[j][0]), float(uv[j][1])) for j in fuv[k][:len(f)]] for k, f in enumerate(faces)]
    muv += [c[::-1] for c in muv]
    auv = [_place(c, rect, (lo[0], lo[1], hi[0], hi[1])) for c in muv]
    return Textured(bv, bf, surface, 'Head', CARD, muv, auv)


def head(name):
    """All parts of one character's head and neck."""
    IMAGES.clear()
    m = Morph(name)
    look = m.look
    parts = [_skin_part(m)] + _eye_parts(m) + [_teeth_part(m)]
    parts.append(_card_part(m, look['brows'], 'mhbrow', look['brows'], BROW_RECT, look['brow_color'],
                            lift=0.0007, strength=0.9, drop=0.0012))
    parts.append(_card_part(m, 'lashes', 'mhlash', 'eyelashes01', LASH_RECT, (30, 20, 15), lift=0.0001, strength=0.6))
    return parts


def skin_rgb(name):
    """Linear skin colour of a look, for bare hands painted per vertex."""
    look = mhlooks.LOOKS[name]
    img = _load_pixels(os.path.join(DATA, f'skin_{look["skin"]}.webp'))
    h, w = img.shape[:2]
    patch = img[int(h * 0.58) - 50:int(h * 0.58) + 50, int(w * 0.62):int(w * 0.72), :3].reshape(-1, 3).mean(0)
    c = np.clip(patch * np.array(look['tint']), 0, 1)
    return tuple(float(v) for v in np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4))
