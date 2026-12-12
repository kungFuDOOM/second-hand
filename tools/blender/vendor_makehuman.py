"""Packs the parts of the MakeHuman CC0 release that mhhead.py needs into tools/blender/cc0/makehuman/.

Only needed again if a new morph target or asset is wanted; the result is committed.

    git clone https://github.com/makehumancommunity/mpfb2
    curl -O https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip
    unzip makehuman_system_assets_cc0.zip -d assets
    python3 tools/blender/vendor_makehuman.py <mpfb2 dir> <assets dir>
"""

import gzip
import os
import sys

import numpy as np
from PIL import Image

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
import mhlooks  # noqa: E402

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cc0', 'makehuman')


def read_obj(path):
    verts, uvs, faces, fuv, groups = [], [], [], [], []
    group = ''
    for line in open(path):
        s = line.split()
        if not s:
            continue
        if s[0] == 'v':
            verts.append([float(x) for x in s[1:4]])
        elif s[0] == 'vt':
            uvs.append([float(x) for x in s[1:3]])
        elif s[0] == 'g':
            group = s[1]
        elif s[0] == 'f':
            corner = [a.split('/') for a in s[1:]]
            faces.append([int(c[0]) - 1 for c in corner])
            fuv.append([int(c[1]) - 1 for c in corner])
            groups.append(group)
    return np.array(verts, np.float32), np.array(uvs, np.float32), faces, fuv, groups


def quads(faces):
    """Faces as an (n, 4) array; triangles repeat -1 in the last column."""
    return np.array([(list(f) + [-1])[:4] for f in faces], np.int32)


def read_mhclo(path):
    """Proxy fitting: per proxy vertex three base vertices, their weights and a scaled offset."""
    ref, weight, offset, scale = [], [], [], {}
    reading = False
    for line in open(path):
        s = line.split()
        if not s or s[0].startswith('#'):
            continue
        if s[0] in ('x_scale', 'y_scale', 'z_scale'):
            scale[s[0][0]] = (int(s[1]), int(s[2]), float(s[3]))
        elif s[0] == 'verts':
            reading = True
        elif reading:
            if len(s) == 1 and s[0].isdigit():
                ref.append((int(s[0]),) * 3)
                weight.append((1.0, 0.0, 0.0))
                offset.append((0.0, 0.0, 0.0))
            elif len(s) == 9:
                ref.append(tuple(int(x) for x in s[:3]))
                weight.append(tuple(float(x) for x in s[3:6]))
                offset.append(tuple(float(x) for x in s[6:9]))
            else:
                reading = False
    return ref, weight, offset, [scale[a] for a in 'xyz']


def main(mpfb, assets):
    data = os.path.join(mpfb, 'src/mpfb/data')
    os.makedirs(OUT, exist_ok=True)
    pack = {}
    verts, uvs, faces, fuv, groups = read_obj(os.path.join(data, '3dobjs/base.obj'))
    # Head and neck of the body surface. The front of the neck lies on the torso's UV island; mouth
    # and eye socket interiors have islands of their own and are dropped (never seen, mouth closed).
    keep, neck = [], set()
    for k, f in enumerate(faces):
        if groups[k] != 'body' or not all(verts[i][1] > 5.55 and abs(verts[i][0]) < 1.3 for i in f):
            continue
        uv = uvs[fuv[k]]
        if (uv[:, 0] > 0.62).all() and (uv[:, 1] > 0.13).all():
            keep.append(k)
        elif (uv[:, 1] > 0.75).all():
            keep.append(k)
            neck.update(fuv[k])
    used = sorted({i for k in keep for i in fuv[k]})
    remap = {i: n for n, i in enumerate(used)}
    pack['base_verts'] = verts
    pack['skin_faces'] = quads([faces[k] for k in keep])
    pack['skin_fuv'] = quads([[remap[i] for i in fuv[k]] for k in keep])
    # The two islands are stacked into one image per skin: the head above, the neck below.
    head_uv = np.array([uvs[i] for i in used if i not in neck])
    neck_uv = np.array([uvs[i] for i in used if i in neck])
    boxes = [(p.min(0) - 0.004, p.max(0) + 0.004) for p in (head_uv, neck_uv)]
    boxes = [(np.maximum(lo, 0), np.minimum(hi, 1)) for lo, hi in boxes]
    size = np.array([max(hi[0] - lo[0] for lo, hi in boxes), sum(hi[1] - lo[1] for lo, hi in boxes)])
    skin_uv = np.zeros((len(used), 2), np.float32)
    for n, i in enumerate(used):
        lo, hi = boxes[int(i in neck)]
        base_y = 0.0 if i in neck else boxes[1][1][1] - boxes[1][0][1]
        skin_uv[n] = ((uvs[i][0] - lo[0]) / size[0], (uvs[i][1] - lo[1] + base_y) / size[1])
    pack['skin_uv'] = skin_uv
    for side in ('l', 'r'):
        pack[f'eye_verts_{side}'] = np.array(sorted({i for f, g in zip(faces, groups)
                                                     if g == f'helper-{side}-eye' for i in f}), np.int32)

    proxies = {'eyes': 'eyes/high-poly/high-poly', 'teeth': 'teeth/teeth_base/teeth_base',
               'lashes': 'eyelashes/eyelashes01/eyelashes01'}
    proxies.update({look['brows']: f'eyebrows/{look["brows"]}/{look["brows"]}' for look in mhlooks.LOOKS.values()})
    for name, rel in proxies.items():
        pv, puv, pf, pfuv, _ = read_obj(os.path.join(assets, rel + '.obj'))
        ref, weight, offset, scale = read_mhclo(os.path.join(assets, rel + '.mhclo'))
        assert len(ref) == len(pv), (name, len(ref), len(pv))
        pack[f'{name}_ref'] = np.array(ref, np.int32)
        pack[f'{name}_weight'] = np.array(weight, np.float32)
        pack[f'{name}_offset'] = np.array(offset, np.float32)
        pack[f'{name}_scale'] = np.array(scale, np.float64)
        pack[f'{name}_faces'] = quads(pf)
        pack[f'{name}_fuv'] = quads(pfuv)
        pack[f'{name}_uv'] = puv

    for target in sorted({t for look in mhlooks.LOOKS.values() for t in mhlooks.targets(look)}):
        rows = [line.split() for line in gzip.open(os.path.join(data, 'targets', target + '.target.gz'), 'rt')
                if line[0].isdigit()]
        pack[f't:{target}:i'] = np.array([int(r[0]) for r in rows], np.int32)
        pack[f't:{target}:d'] = np.array([[float(x) for x in r[1:4]] for r in rows], np.float32).reshape(-1, 3)
    np.savez_compressed(os.path.join(OUT, 'head.npz'), **pack)

    for look in mhlooks.LOOKS.values():
        name = look['skin']
        folder = os.path.join(assets, 'skins', name)
        png = next(f for f in os.listdir(folder) if f.endswith('.png'))
        img = Image.open(os.path.join(folder, png)).convert('RGB')
        w, h = img.size
        crops = [img.crop((int(lo[0] * w), int((1 - hi[1]) * h), int(hi[0] * w), int((1 - lo[1]) * h)))
                 for lo, hi in boxes]
        out = Image.new('RGB', (round(size[0] * w), round(size[1] * h)), crops[0].getpixel((2, 2)))
        out.paste(crops[0], (0, 0))
        out.paste(crops[1], (0, out.height - crops[1].height))
        out.save(os.path.join(OUT, f'skin_{name}.webp'), quality=92, method=6)
    for look in mhlooks.LOOKS.values():
        eye = look['iris']
        Image.open(os.path.join(assets, f'eyes/materials/{eye}_eye.png')).convert('RGB').resize(
            (512, 512), Image.LANCZOS).save(os.path.join(OUT, f'eye_{eye}.webp'), quality=92, method=6)
        for kind, name in (('eyebrows', look['brows']), ('eyelashes', 'eyelashes01')):
            im = Image.open(os.path.join(assets, kind, name, name + '.png')).convert('RGBA')
            im.thumbnail((512, 512), Image.LANCZOS)
            im.save(os.path.join(OUT, f'{name}.png'), optimize=True)
    Image.open(os.path.join(assets, 'teeth/teeth_base/teeth.png')).convert('RGB').resize(
        (256, 256), Image.LANCZOS).save(os.path.join(OUT, 'teeth.webp'), quality=90)


if __name__ == '__main__':
    main(*sys.argv[1:3])
