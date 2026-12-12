"""Shared modelling kit for the level dressing (unit C): bmesh primitives and a compact GLB writer.

Everything is authored straight in three.js axes (Y up). Floor props sit on y = 0 around the origin.
Wall props have their back on z = 0 and stick out toward +Z. Vertex colour carries paint, grime and
contact shading, and each primitive is one of three material classes: matte, metal, glow.
"""

import json
import math
import os
import random
import struct

import bmesh
import numpy as np
from mathutils import Euler, Matrix, Vector, noise

CLASSES = ('matte', 'metal', 'glow')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'assets', 'models')


def srgb(hexcode):
    c = [int(hexcode[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in c)


class Model:
    def __init__(self, name, seed=1):
        self.name = name
        self.rng = random.Random(seed)
        self.data = {k: {'v': [], 'n': [], 'c': [], 'i': [], 'map': {}} for k in CLASSES}

    # -- accumulation ------------------------------------------------------
    def add(self, bm, color, cls='matte', grime=0.35, sharp=38.0):
        col = srgb(color) if isinstance(color, str) else color
        if cls == 'glow':
            col = tuple(v / 4 for v in col)  # the loader multiplies glow back up
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.normal_update()
        d = self.data[cls]
        cos_limit = math.cos(math.radians(sharp))

        def index(vert, face):
            acc = Vector()
            for f in vert.link_faces:
                if f.normal.dot(face.normal) >= cos_limit:
                    acc += f.normal * f.calc_area()
            n = acc.normalized() if acc.length > 1e-12 else face.normal
            p = vert.co
            k = 1.0
            if cls != 'glow':
                blot = noise.noise(p * 3.1 + Vector((7.3, 1.1, 4.2))) * 0.5 + 0.5
                fine = noise.noise(p * 14.0) * 0.5 + 0.5
                k = 1.0 - grime * (0.65 * blot + 0.35 * fine)
                k *= 0.62 + 0.38 * min(1.0, max(0.0, p.y / 0.35))
                if n.y < -0.5:
                    k *= 0.7
            key = (round(p.x, 4), round(p.y, 4), round(p.z, 4),
                   round(n.x, 2), round(n.y, 2), round(n.z, 2), round(k, 2), col)
            hit = d['map'].get(key)
            if hit is None:
                hit = d['map'][key] = len(d['v'])
                d['v'].append((p.x, p.y, p.z))
                d['n'].append((n.x, n.y, n.z))
                d['c'].append((col[0] * k, col[1] * k, col[2] * k))
            return hit

        for face in bm.faces:
            ids = [index(v, face) for v in face.verts]
            for i in range(1, len(ids) - 1):
                d['i'] += [ids[0], ids[i], ids[i + 1]]
        bm.free()

    def triangles(self):
        return sum(len(d['i']) // 3 for d in self.data.values())

    # -- primitives --------------------------------------------------------
    @staticmethod
    def _xform(bm, pos, rot):
        m = Matrix.Translation(Vector(pos)) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=m, verts=bm.verts)

    def box(self, size, pos, color, cls='matte', bevel=0.012, rot=(0, 0, 0), seg=2, dent=0.0, **kw):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        for v in bm.verts:
            v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
        if dent:
            bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=5, use_grid_fill=True)
            for v in bm.verts:
                v.co += noise.noise_vector(v.co * 2.3 + Vector(pos)) * dent
        b = min(bevel, min(size) * 0.3)
        if b > 0.002:
            edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > 0.9]
            bmesh.ops.bevel(bm, geom=edges, offset=b, offset_type='OFFSET', segments=seg,
                            profile=0.5, affect='EDGES', clamp_overlap=True)
        self._xform(bm, pos, rot)
        self.add(bm, color, cls, **kw)

    def lathe(self, profile, pos, color, cls='matte', sides=24, rot=(0, 0, 0), dent=0.0, **kw):
        """Surface of revolution about local Y from a [(radius, height)] profile, capped."""
        bm = bmesh.new()
        rings = []
        for r, y in profile:
            ring = []
            for k in range(sides):
                a = 2 * math.pi * k / sides
                p = Vector((math.cos(a) * r, y, math.sin(a) * r))
                if dent:
                    p += noise.noise_vector(p * 3.0 + Vector(pos)) * dent
                ring.append(bm.verts.new(p))
            rings.append(ring)
        for a, b in zip(rings, rings[1:]):
            for k in range(sides):
                n = (k + 1) % sides
                bm.faces.new((a[k], a[n], b[n], b[k]))
        bm.faces.new(rings[0])
        bm.faces.new(list(reversed(rings[-1])))
        self._xform(bm, pos, rot)
        self.add(bm, color, cls, **kw)

    def cyl(self, r, h, pos, color, cls='matte', sides=20, rot=(0, 0, 0), bevel=0.008, **kw):
        b = min(bevel, r * 0.3, h * 0.3)
        self.lathe([(r - b, -h / 2), (r, -h / 2 + b), (r, h / 2 - b), (r - b, h / 2)],
                   pos, color, cls, sides, rot, **kw)

    def tube(self, points, r, color, cls='metal', sides=10, smooth=6, **kw):
        pts = [Vector(p) for p in points]
        if smooth > 1 and len(pts) > 2:
            fine = []
            ext = [pts[0] * 2 - pts[1]] + pts + [pts[-1] * 2 - pts[-2]]
            for i in range(1, len(ext) - 2):
                p0, p1, p2, p3 = ext[i - 1:i + 3]
                for s in range(smooth):
                    t = s / smooth
                    fine.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                                       + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t))
            pts = fine + [pts[-1]]
        bm = bmesh.new()
        rings, side = [], None
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            side = d.orthogonal().normalized() if side is None else (side - d * side.dot(d)).normalized()
            other = d.cross(side)
            rings.append([bm.verts.new(p + (side * math.cos(a) + other * math.sin(a)) * r)
                          for a in (2 * math.pi * k / sides for k in range(sides))])
        for a, b in zip(rings, rings[1:]):
            for k in range(sides):
                n = (k + 1) % sides
                bm.faces.new((a[k], a[n], b[n], b[k]))
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
        self.add(bm, color, cls, **kw)

    def torus(self, major, minor, pos, color, cls='metal', rot=(0, 0, 0), seg=24, sides=8, **kw):
        bm = bmesh.new()
        rings = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            c = Vector((math.cos(a), 0, math.sin(a)))
            rings.append([bm.verts.new(c * (major + math.cos(b) * minor) + Vector((0, math.sin(b) * minor, 0)))
                          for b in (2 * math.pi * k / sides for k in range(sides))])
        for i in range(seg):
            a, b = rings[i], rings[(i + 1) % seg]
            for k in range(sides):
                n = (k + 1) % sides
                bm.faces.new((a[k], a[n], b[n], b[k]))
        self._xform(bm, pos, rot)
        self.add(bm, color, cls, **kw)

    def blob(self, radius, scale, pos, color, cls='matte', sub=3, jag=0.3, rot=(0, 0, 0), flat=False, **kw):
        """Noisy icosphere: rubble, sacks, tarps, slag."""
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)
        seed = Vector((self.rng.random() * 9, self.rng.random() * 9, self.rng.random() * 9))
        for v in bm.verts:
            k = 1.0 + noise.noise(v.co * 1.6 + seed) * jag + noise.noise(v.co * 4.0 + seed) * jag * 0.4
            v.co = Vector((v.co.x * scale[0], v.co.y * scale[1], v.co.z * scale[2])) * radius * k
        self._xform(bm, pos, rot)
        if flat:
            kw['sharp'] = 20.0
        else:
            kw['sharp'] = 70.0
        self.add(bm, color, cls, **kw)


def export(filename, models):
    """One node and mesh per model, one primitive per material class. int8 normals, uint8 colour."""
    doc = {'asset': {'version': '2.0', 'generator': 'second-hand level_kit'},
           'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'],
           'scene': 0, 'scenes': [{'nodes': []}], 'nodes': [], 'meshes': [],
           'materials': [{'name': k} for k in CLASSES], 'accessors': [], 'bufferViews': []}
    blob = bytearray()

    def view(arr, target, stride=None):
        blob.extend(b'\0' * (-len(blob) % 4))
        raw = arr.tobytes()
        v = {'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(raw), 'target': target}
        if stride:
            v['byteStride'] = stride
        blob.extend(raw)
        doc['bufferViews'].append(v)
        return len(doc['bufferViews']) - 1

    def accessor(**kw):
        doc['accessors'].append(kw)
        return len(doc['accessors']) - 1

    total = 0
    for model in models:
        prims = []
        for mi, cls in enumerate(CLASSES):
            d = model.data[cls]
            if not d['i']:
                continue
            count = len(d['v'])
            pos = np.array(d['v'], np.float32)
            nrm = np.zeros((count, 4), np.int8)
            nrm[:, :3] = np.round(np.clip(np.array(d['n']), -1, 1) * 127)
            col = np.full((count, 4), 255, np.uint8)
            # sqrt encoding keeps dark paint from banding; the loader squares it back.
            col[:, :3] = np.round(np.sqrt(np.clip(np.array(d['c']), 0, 1)) * 255)
            wide = count > 65535
            idx = np.array(d['i'], np.uint32 if wide else np.uint16)
            prims.append({'material': mi, 'indices': accessor(
                bufferView=view(idx, 34963), componentType=5125 if wide else 5123, count=len(idx), type='SCALAR'),
                'attributes': {
                    'POSITION': accessor(bufferView=view(pos, 34962), componentType=5126, count=count, type='VEC3',
                                         min=pos.min(0).tolist(), max=pos.max(0).tolist()),
                    'NORMAL': accessor(bufferView=view(nrm, 34962, 4), componentType=5120, normalized=True,
                                       count=count, type='VEC3'),
                    'COLOR_0': accessor(bufferView=view(col, 34962, 4), componentType=5121, normalized=True,
                                        count=count, type='VEC4')}})
        doc['meshes'].append({'name': model.name, 'primitives': prims})
        doc['nodes'].append({'name': model.name, 'mesh': len(doc['meshes']) - 1})
        doc['scenes'][0]['nodes'].append(len(doc['nodes']) - 1)
        total += model.triangles()
        print(f'  {model.name}: {model.triangles()} tris')

    blob.extend(b'\0' * (-len(blob) % 4))
    doc['buffers'] = [{'byteLength': len(blob)}]
    text = json.dumps(doc, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, filename)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(text) + 8 + len(blob)))
        f.write(struct.pack('<I4s', len(text), b'JSON') + text)
        f.write(struct.pack('<I4s', len(blob), b'BIN\0') + blob)
    print(f'wrote {filename}: {total} tris, {os.path.getsize(path)} bytes')
