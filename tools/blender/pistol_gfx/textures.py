"""Authored PBR textures for build_pistol.py.

Each atlas is unwrapped once, then every texel is painted from its 3D position in rig space, so
grain, edge wear and grip stippling are seamless across UV islands. Only numpy is used.
"""

import math
import os

import bpy
import numpy as np

# Base colour (sRGB), metallic, roughness.
LOOK = {
    'pistol_slide_metal': ((62, 66, 73), 0.80, 0.50),
    'pistol_polymer': ((33, 34, 37), 0.0, 0.60),
    'pistol_sight_dot': ((222, 240, 220), 0.0, 0.45),
    'pistol_brass_round': ((186, 142, 78), 0.95, 0.30),
}
# name -> (base colour, metal/rough, normal) sizes
SIZES = {'steel': (2048, 1024, 1024), 'polymer': (1024, 1024, 2048)}


def linear(c):
    c = c / 255
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def plain_materials(names):
    mats = {}
    for name in names:
        colour, metallic, roughness = LOOK[name]
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes['Principled BSDF']
        bsdf.inputs['Base Color'].default_value = [linear(c) for c in colour] + [1]
        bsdf.inputs['Metallic'].default_value = metallic
        bsdf.inputs['Roughness'].default_value = roughness
        if name == 'pistol_sight_dot':
            bsdf.inputs['Emission Color'].default_value = (0.45, 0.85, 0.45, 1)
            bsdf.inputs['Emission Strength'].default_value = 0.35
        mats[name] = mat
    return mats


# ------------------------------------------------------------------------------- unwrap

def unwrap(objects, material):
    """One shared atlas for every face that uses `material`."""
    bpy.ops.object.select_all(action='DESELECT')
    users = [o for o in objects.values() if material in [m.name for m in o.data.materials]]
    for o in users:
        if not o.data.uv_layers:
            o.data.uv_layers.new(name='UVMap')
        o.select_set(True)
        index = [m.name for m in o.data.materials].index(material)
        for p in o.data.polygons:
            p.select = p.material_index == index
        for e in o.data.edges:
            e.select = False
        for v in o.data.vertices:
            v.select = False
    bpy.context.view_layer.objects.active = users[0]
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.context.tool_settings.mesh_select_mode = (False, False, True)
    bpy.ops.uv.smart_project(angle_limit=math.radians(55), island_margin=0.004, area_weight=0.0,
                             rotate_method='AXIS_ALIGNED', margin_method='FRACTION')
    bpy.ops.object.mode_set(mode='OBJECT')


def triangles(objects, material):
    """(P[n,3,3] in rig space, N[n,3,3], UV[n,3,2]) of every triangle using `material`."""
    P, N, U = [], [], []
    for obj in objects.values():
        mesh = obj.data
        names = [m.name for m in mesh.materials]
        if material not in names:
            continue
        index = names.index(material)
        mesh.calc_loop_triangles()
        uv = mesh.uv_layers.active.data
        normals = mesh.corner_normals
        for tri in mesh.loop_triangles:
            if tri.material_index != index:
                continue
            p = [obj.location + mesh.vertices[v].co for v in tri.vertices]
            P.append([(c.x, c.z, -c.y) for c in p])
            N.append([(n.x, n.z, -n.y) for n in (normals[li].vector for li in tri.loops)])
            U.append([tuple(uv[li].uv) for li in tri.loops])
    return np.array(P), np.array(N), np.array(U)


class Raster:
    """Texel attributes of an atlas: rig position, normal and the triangle's UV tangent frame."""

    def __init__(self, P, N, U, size):
        self.size = size
        mask = np.zeros((size, size), bool)
        pos = np.zeros((size, size, 3), np.float32)
        nrm = np.zeros((size, size, 3), np.float32)
        tan = np.zeros((size, size, 3), np.float32)
        bit = np.zeros((size, size, 3), np.float32)
        for p, n, u in zip(P, N, U):
            q = u * size - 0.5
            d1, d2 = q[1] - q[0], q[2] - q[0]
            det = d1[0] * d2[1] - d1[1] * d2[0]
            if abs(det) < 1e-9:
                continue
            lo = np.maximum(np.floor(q.min(0) - 1).astype(int), 0)
            hi = np.minimum(np.ceil(q.max(0) + 1).astype(int), size - 1)
            xs, ys = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
            rx, ry = xs - q[0, 0], ys - q[0, 1]
            b1 = (rx * d2[1] - ry * d2[0]) / det
            b2 = (ry * d1[0] - rx * d1[1]) / det
            b0 = 1 - b1 - b2
            eps = -0.02
            inside = (b0 >= eps) & (b1 >= eps) & (b2 >= eps)
            if not inside.any():
                continue
            x, y = xs[inside], ys[inside]
            w = np.stack([b0[inside], b1[inside], b2[inside]], 1)
            mask[y, x] = True
            pos[y, x] = w @ p
            nrm[y, x] = w @ n
            # dP/du and dP/dv
            e1, e2 = p[1] - p[0], p[2] - p[0]
            t = e1 * d2[1] - e2 * d1[1]
            b = e2 * d1[0] - e1 * d2[0]
            sign = 1 if det > 0 else -1
            tan[y, x] = sign * t / (np.linalg.norm(t) + 1e-12)
            bit[y, x] = sign * b / (np.linalg.norm(b) + 1e-12)
        self.mask = mask
        self.pos, self.nrm, self.tan, self.bit = pos[mask], nrm[mask], tan[mask], bit[mask]
        self.nrm /= np.linalg.norm(self.nrm, axis=1, keepdims=True) + 1e-9

    def image(self, values, fill):
        """Spread texel values into an image and pad the islands."""
        img = np.empty((self.size, self.size, values.shape[1]), np.float32)
        img[:] = fill
        img[self.mask] = values
        done = self.mask.copy()
        for _ in range(8):
            for axis, step in ((0, 1), (0, -1), (1, 1), (1, -1)):
                grow = ~done & np.roll(done, step, axis)
                img[grow] = np.roll(img, step, axis)[grow]
                done |= grow
        return img


# ------------------------------------------------------------------------------- noise and masks

def _hash(ix, iy, iz, seed):
    h = (ix * 374761393 + iy * 668265263 + iz * 1274126177 + seed * 1442695041) & 0xffffffff
    h = ((h ^ (h >> 13)) * 1103515245) & 0xffffffff
    return ((h ^ (h >> 16)) & 0xffff).astype(np.float32) / 65535


def noise(p, scale, seed=0):
    """Value noise in [0, 1] at rig positions; `scale` is cells per cm (scalar or per axis)."""
    q = p * np.asarray(scale, np.float32) + 137.0
    i = np.floor(q).astype(np.int64)
    f = q - i
    f = f * f * (3 - 2 * f)
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = ((f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1])
                     * (f[:, 2] if dz else 1 - f[:, 2]))
                out = out + w * _hash(i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz, seed)
    return out


def edge_distance(pos, edges, radius):
    """Distance from every texel to the nearest worn edge, capped at `radius`."""
    best = np.full(len(pos), radius, np.float32)
    cell = 0.6
    keys = np.floor(pos / cell).astype(np.int64) + 512
    code = (keys[:, 0] << 20) | (keys[:, 1] << 10) | keys[:, 2]
    order = np.argsort(code)
    unique, start = np.unique(code[order], return_index=True)
    table = {int(k): order[a:b] for k, a, b in zip(unique, start, np.append(start[1:], len(order)))}
    for a, b in edges:
        a, b = np.array(a, np.float32), np.array(b, np.float32)
        lo = np.floor((np.minimum(a, b) - radius) / cell).astype(int) + 512
        hi = np.floor((np.maximum(a, b) + radius) / cell).astype(int) + 512
        found = [table[k] for x in range(lo[0], hi[0] + 1) for y in range(lo[1], hi[1] + 1)
                 for z in range(lo[2], hi[2] + 1) if (k := (x << 20) | (y << 10) | z) in table]
        if not found:
            continue
        idx = np.concatenate(found)
        ab = b - a
        t = np.clip((pos[idx] - a) @ ab / max(float(ab @ ab), 1e-9), 0, 1)
        d = np.linalg.norm(pos[idx] - a - t[:, None] * ab, axis=1)
        best[idx] = np.minimum(best[idx], d)
    return best


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def stipple_mask(pos):
    """Where the grip is stippled: side panels, front strap and back strap, with plain borders."""
    y, z, x = pos[:, 1], pos[:, 2], np.abs(pos[:, 0])
    ys = [-3.0, 1.2, 4.6, 5.6, 7.0, 8.2]
    back = np.interp(y, ys, [2.90, 3.62, 4.30, 4.05, 3.45, 2.70])
    front = np.interp(y, [-3.0, 1.2, 4.6, 8.2], [8.20, 9.30, 10.42, 11.20])
    height = smooth(-2.35, -2.25, y) * (1 - smooth(6.15, 6.25, y))
    # Side panels end short of the straps and below the mag release.
    panel = smooth(0.75, 0.85, z - back) * (1 - smooth(-0.85, -0.75, z - front)) * smooth(1.1, 1.18, x)
    panel *= 1 - (1 - smooth(5.55, 5.65, 12.0 - y)) * smooth(8.9, 9.0, z)
    front_strap = smooth(-0.42, -0.34, z - front) * (1 - smooth(0.3, 0.4, z - front)) \
        * (1 - smooth(0.85, 0.95, x)) * (1 - smooth(3.95, 4.05, y))
    back_strap = (1 - smooth(0.34, 0.42, z - back)) * smooth(-0.4, -0.3, z - back) * (1 - smooth(0.85, 0.95, x))
    return np.clip(height * np.maximum.reduce([panel, front_strap, back_strap]), 0, 1)


def stipple_height(pos, pitch=0.17, bump=0.035):
    """Small rounded pimples on a jittered 3D lattice (cm), evaluated at any surface."""
    q = pos / pitch
    base = np.floor(q).astype(np.int64)
    best = np.full(len(pos), 9.0, np.float32)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                c = base + np.array((dx, dy, dz))
                jitter = np.stack([_hash(c[:, 0], c[:, 1], c[:, 2], s) for s in (3, 5, 9)], 1)
                d = np.linalg.norm(q - (c + 0.15 + 0.7 * jitter), axis=1)
                best = np.minimum(best, d)
    return bump * np.clip(1 - (best / 0.68) ** 2, 0, 1)


def grain_height(pos, scale, amount):
    return amount * (noise(pos, scale, 21) - 0.5)


def normal_values(r, height):
    """Tangent space normals from a height function of rig position."""
    eps = 0.008
    grad = np.zeros_like(r.pos)
    for axis in range(3):
        step = np.zeros(3, np.float32)
        step[axis] = eps
        grad[:, axis] = (height(r.pos + step) - height(r.pos - step)) / (2 * eps)
    n = np.stack([-(grad * r.tan).sum(1), -(grad * r.bit).sum(1), np.ones(len(grad))], 1)
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    return n * 0.5 + 0.5


# ------------------------------------------------------------------------------- paint

def paint_steel(r, edges):
    base = np.array(LOOK['pistol_slide_metal'][0], np.float32) / 255
    p = r.pos
    d = edge_distance(p, edges, 0.2)
    chips = noise(p, 4.5, 1) * 0.65 + noise(p, 13, 2) * 0.35
    patches = noise(p, 0.8, 3)
    edge, mix = d - (chips - 0.5) * 0.11, patches * 0.6 + chips * 0.4
    wear = (1 - smooth(0.01, 0.05, edge)) * smooth(0.45, 0.75, mix)
    # The muzzle corners and the ejection port lip keep the heavier wear.
    hard = (((p[:, 2] > 22.9) & (np.hypot(p[:, 0], p[:, 1] - 11.0) > 1.0))
            | ((p[:, 2] > 9.45) & (p[:, 2] < 14.71) & (p[:, 1] > 10.55) & (p[:, 0] < 0.87)))
    wear = np.where(hard, (1 - smooth(0.02, 0.10, edge)) * smooth(0.25, 0.65, mix), wear)
    # The rear plate is plain: no edge wear.
    plate = (p[:, 2] < 2.605) & (np.abs(p[:, 0]) < 0.66) & (p[:, 1] > 10.14) & (p[:, 1] < 11.66)
    wear[plate] = 0
    # Fine scratches, stretched along the barrel, mostly on the flats.
    scratch = smooth(0.84, 0.91, noise(p, (26, 26, 1.3), 4)) * smooth(0.62, 0.80, noise(p, 1.7, 5))
    mottle = (noise(p, 1.3, 6) - 0.5) * 0.06 + (noise(p, 14, 7) - 0.5) * 0.04
    colour = base[None, :] * (1 + mottle)[:, None]
    bare = np.where(hard[:, None], np.float32((158, 158, 156)), np.float32((125, 125, 124))) / 255
    colour += (bare - colour) * (wear * np.where(hard, 0.85, 0.55))[:, None]
    colour += (bare - colour) * (scratch * 0.18)[:, None]
    rough = 0.50 + (noise(p, 2.2, 8) - 0.5) * 0.08 - wear * 0.13 - scratch * 0.08
    rough[plate] = 0.60
    metal = 0.80 + wear * 0.12
    # Barrel and chamber hood: bare steel, a little brighter than the coated slide.
    hood = ((p[:, 0] < 0.69) & (p[:, 0] > -1.34) & (p[:, 1] > 10.5) & (p[:, 1] < 12.63)
            & (p[:, 2] > 9.65) & (p[:, 2] < 14.51))
    radial = np.hypot(p[:, 0], p[:, 1] - 11.0)
    barrel = hood | ((radial < 0.755) & (p[:, 2] > 14.2) & ((p[:, 2] < 23.36)))
    brushed = 1 + (noise(p, (3, 3, 30), 9) - 0.5) * 0.14
    colour[barrel] = (np.array((80, 80, 84), np.float32) / 255) * brushed[barrel, None]
    colour[barrel & (radial < 0.54) & (p[:, 2] > 22.3)] *= 0.25
    rough[barrel] = 0.45 + (brushed[barrel] - 1) * 0.6
    metal[barrel] = 1.0
    # The back of the slide faces the eye in the aim view and caught the sky, reading pale grey.
    # Darken the rear faces and raise their roughness so they match the coated sides.
    rear = (p[:, 2] < 3.3) & (p[:, 1] > 9.5)
    colour[rear] *= 0.62
    rough[rear] = np.maximum(rough[rear], 0.64)
    metal[rear] = 0.70
    height = lambda q: grain_height(q, 16, 0.004) - 0.002 * smooth(0.84, 0.91, noise(q, (26, 26, 1.3), 4))
    return colour, rough, metal, height


def paint_polymer(r, edges):
    base = np.array(LOOK['pistol_polymer'][0], np.float32) / 255
    p = r.pos
    d = edge_distance(p, edges, 0.2)
    grip = stipple_mask(p)
    polish = (1 - smooth(0.03, 0.13, d)) * smooth(0.35, 0.7, noise(p, 1.6, 11))
    dimple = stipple_height(p) / 0.035
    mottle = (noise(p, 0.9, 12) - 0.5) * 0.10 + (noise(p, 17, 13) - 0.5) * 0.09
    colour = base[None, :] * (1 + mottle)[:, None]
    colour *= (1 + grip * (dimple * 0.34 - 0.14))[:, None]
    colour += (np.array((88, 90, 94), np.float32) / 255 - colour) * (polish * 0.35)[:, None]
    rough = 0.60 + (noise(p, 3.0, 14) - 0.5) * 0.10 - polish * 0.16 + grip * (0.20 - dimple * 0.22)
    metal = np.zeros(len(p), np.float32)

    def height(q):
        mask = stipple_mask(q)
        return mask * stipple_height(q) + (1 - mask) * grain_height(q, 13, 0.010)

    return colour, rough, metal, height


# ------------------------------------------------------------------------------- bake

def save(name, pixels, out_dir, srgb, quality):
    size = pixels.shape[0]
    img = bpy.data.images.new(name, size, size, alpha=False)
    img.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
    rgba = np.ones((size, size, 4), np.float32)
    rgba[:, :, :3] = np.clip(pixels, 0, 1)
    img.pixels.foreach_set(rgba.ravel())
    path = os.path.join(out_dir, name + '.jpg')
    img.filepath_raw, img.file_format = path, 'JPEG'
    img.save(quality=quality)
    bpy.data.images.remove(img)
    loaded = bpy.data.images.load(path)
    loaded.name = name
    loaded.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
    loaded.pack()
    return loaded, os.path.getsize(path)


def wire(mat, colour, orm, normal):
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes['Principled BSDF']

    def tex(img):
        node = nodes.new('ShaderNodeTexImage')
        node.image = img
        return node

    links.new(tex(colour).outputs['Color'], bsdf.inputs['Base Color'])
    split = nodes.new('ShaderNodeSeparateColor')
    links.new(tex(orm).outputs['Color'], split.inputs['Color'])
    links.new(split.outputs['Green'], bsdf.inputs['Roughness'])
    links.new(split.outputs['Blue'], bsdf.inputs['Metallic'])
    nmap = nodes.new('ShaderNodeNormalMap')
    links.new(tex(normal).outputs['Color'], nmap.inputs['Color'])
    links.new(nmap.outputs['Normal'], bsdf.inputs['Normal'])


def bake(model, objects, mats, atlases, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    info = {}
    for short, material in atlases.items():
        unwrap(objects, material)
    # Faces outside both atlases (dots, cartridge) still need a UV set for the packer.
    for o in objects.values():
        if not o.data.uv_layers:
            o.data.uv_layers.new(name='UVMap')
    for short, material in atlases.items():
        P, N, U = triangles(objects, material)
        paint = paint_steel if short == 'steel' else paint_polymer
        colour_size, orm_size, normal_size = SIZES[short]
        images = []
        rasters = {}
        for kind, size in (('basecolor', colour_size), ('orm', orm_size), ('normal', normal_size)):
            if size not in rasters:
                r = Raster(P, N, U, size)
                rasters[size] = (r, paint(r, model.wear))
            r, (colour, rough, metal, height) = rasters[size]
            if kind == 'basecolor':
                pixels = r.image(colour, np.array(LOOK[material][0]) / 255)
            elif kind == 'orm':
                orm = np.stack([np.ones_like(rough), np.clip(rough, 0.05, 1), np.clip(metal, 0, 1)], 1)
                pixels = r.image(orm, (1, LOOK[material][2], LOOK[material][1]))
            else:
                pixels = r.image(normal_values(r, height), (0.5, 0.5, 1.0))
            img, nbytes = save(f'{short}_{kind}', pixels, out_dir, kind == 'basecolor', 92)
            images.append(img)
            info[f'{short}_{kind}'] = {'size': size, 'format': 'JPEG q92', 'bytes': nbytes}
        wire(mats[material], *images)
    return info
