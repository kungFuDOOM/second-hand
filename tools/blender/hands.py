"""One hand builder for the first person gloves, the intro hands and Holt's bare hands.

A hand is described by its joints. Tapered capsules along every bone are voxel remeshed into one
continuous surface, then gloves get pads, stitching and a strap, bare hands get nails. Skin weights
follow the bone each vertex was built around.

All sizes are written in centimetres; `unit` converts them into the space the joints are given in.
"""

import math

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

import geo
from geo import Part, box, lerp, tube

FINGERS = ('index', 'middle', 'ring', 'pinky')
RADII = {  # knuckle, middle joint, end joint, tip
    'index': (1.34, 1.16, 1.03, 0.86), 'middle': (1.38, 1.20, 1.06, 0.88),
    'ring': (1.32, 1.14, 1.00, 0.84), 'pinky': (1.17, 1.02, 0.92, 0.78),
    'thumb': (2.15, 1.55, 1.25, 1.00),
}


class Hand:
    def __init__(self, wrist, stub, chains, dorsal, bones, unit=1.0, scale=1.0):
        """`chains[name]` = 4 points (knuckle .. tip), `bones[name]` = 3 bone names."""
        self.wrist, self.stub = Vector(wrist), Vector(stub)
        self.chains = {k: [Vector(p) for p in v] for k, v in chains.items()}
        self.dorsal = Vector(dorsal).normalized()
        self.bones = bones
        self.unit = unit
        self.radii = {k: tuple(r * unit * scale for r in v) for k, v in RADII.items()}
        self.scale = scale
        self.bvh = None

    def u(self, v):
        return v * self.unit * self.scale

    def side(self, a, b, dorsal=None):
        """Dorsal and lateral directions for the bone a -> b."""
        d = (b - a).normalized()
        up = dorsal or self.dorsal
        up = up - d * up.dot(d)
        if up.length < 0.2:
            up = self.dorsal.cross(d).cross(d)
        up.normalize()
        return d, up, d.cross(up).normalized()

    def spread(self):
        """Lateral axis across the knuckles, index -> pinky."""
        return (self.chains['pinky'][0] - self.chains['index'][0]).normalized()

    def capsules(self):
        """(a, b, ra, rb, bone, squash) for every bone of the hand."""
        u = self.u
        out = []
        across = self.spread()
        w = self.wrist
        for i, name in enumerate(FINGERS):
            pts, r = self.chains[name], self.radii[name]
            base = w + across * u((i - 1.5) * 1.35) + (pts[0] - w) * 0.14
            palm = self.bones.get('palm') if name in ('ring', 'pinky') else None
            meta = self.bones.get('meta', {}).get(name)
            out.append((base, pts[0], u(1.75), r[0] * 1.06, meta or palm or self.bones['wrist'], True))
            for k in range(3):
                out.append((pts[k], pts[k + 1], r[k], r[k + 1], self.bones[name][k], False))
        pts, r = self.chains['thumb'], self.radii['thumb']
        out.append((w.lerp(pts[0], 0.3), pts[1], u(2.35), r[1] * 1.08, self.bones['thumb'][0], False))
        for k in range(3):
            out.append((pts[k], pts[k + 1], r[k], r[k + 1], self.bones['thumb'][k], False))
        # Web between the thumb and the index knuckle.
        out.append((pts[1], w.lerp(self.chains['index'][0], 0.72), u(1.0), u(1.15), self.bones['wrist'], True))
        # Wrist stub running back under the cuff.
        out.append((self.stub, w, u(3.05), u(3.0), self.bones['wrist'], False))
        out.append((w, w.lerp(self.chains['middle'][0], 0.45), u(3.0), u(2.25), self.bones['wrist'], True))
        return out

    def remesh(self, tris, voxel=0.17):
        """The continuous skin: capsules -> voxel remesh -> smooth -> decimate."""
        bm = bmesh.new()

        def ball(c, r, squash):
            res = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r)
            verts = res['verts']
            if squash:  # the palm is flatter than it is wide
                for v in verts:
                    v.co -= self.dorsal * v.co.dot(self.dorsal) * 0.3
            bmesh.ops.translate(bm, verts=verts, vec=c)

        for a, b, ra, rb, _bone, squash in self.capsules():
            steps = max(2, int((b - a).length / (min(ra, rb) * 0.22)) + 1)
            for i in range(steps + 1):
                t = i / steps
                ball(a.lerp(b, t), lerp(ra, rb, t), squash)
        me = bpy.data.meshes.new('hand')
        bm.to_mesh(me)
        bm.free()
        obj = bpy.data.objects.new('hand', me)
        bpy.context.scene.collection.objects.link(obj)
        bpy.context.view_layer.objects.active = obj
        mod = obj.modifiers.new('remesh', 'REMESH')
        mod.mode = 'VOXEL'
        mod.voxel_size = self.u(voxel)
        smooth = obj.modifiers.new('smooth', 'SMOOTH')
        smooth.factor = 0.6
        smooth.iterations = 6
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
        for m in (me, dense, final):
            bpy.data.meshes.remove(m)
        self.bvh = BVHTree.FromPolygons(verts, faces)
        return verts, faces

    def weights(self, p):
        """Blend between the bones whose capsules are nearest."""
        near = []
        for a, b, ra, rb, bone, _ in self.capsules():
            ab = b - a
            t = min(1.0, max(0.0, (p - a).dot(ab) / ab.length_squared))
            near.append(((p - a - ab * t).length - lerp(ra, rb, t), bone))
        low = min(d for d, _ in near)
        out = {}
        for d, bone in near:
            w = math.exp(-(d - low) / self.u(0.3))
            if w > 0.04:
                out[bone] = max(out.get(bone, 0.0), w)
        total = sum(out.values())
        return {k: v / total for k, v in out.items()}

    def surface(self, point, direction, lift=0.0):
        """Point on the remeshed skin leaving `point` along `direction`, raised by `lift`. Casting from
        inside the finger means a neighbouring finger is never hit."""
        hit, normal, _i, _d = self.bvh.ray_cast(point, direction, self.u(3.6))
        if hit is None or normal.dot(direction) <= 0:  # started outside (between fingers)
            hit, normal, _i, _d = self.bvh.find_nearest(point + direction * self.u(0.6))
        return hit + normal * lift


# ---------------------------------------------------------------------------------------------
# Gloves
# ---------------------------------------------------------------------------------------------

def _patch(hand, a, b, dorsal, width, lift, surface, bone, cols=4, rows=4, thick=0.3, **kw):
    """A pad moulded onto the back of the hand over the bone a -> b."""
    d, up, lat = hand.side(a, b, dorsal)
    outer, inner = [], []
    for i in range(rows):
        v = i / (rows - 1)
        o_row, i_row = [], []
        for j in range(cols):
            s = j / (cols - 1) * 2 - 1
            direction = (up + lat * s * 0.75).normalized()
            base = a.lerp(b, v) + lat * s * width * (1 - 0.25 * (2 * v - 1) ** 2)
            dome = math.sin(math.pi * (0.12 + 0.76 * v)) * (1 - 0.55 * s * s)
            o_row.append(hand.surface(base, direction, lift + hand.u(thick) * dome))
            i_row.append(hand.surface(base, direction, -hand.u(0.05)))
        outer.append(o_row)
        inner.append(i_row)
    return geo.from_bmesh(geo.solid_grid(outer, inner), surface, {bone: 1.0}, **kw)


def _seam(hand, a, b, direction, radius, surface='thread', steps=7, **kw):
    pts = [hand.surface(a.lerp(b, i / (steps - 1)), direction, -hand.u(0.01)) for i in range(steps)]
    return tube(pts, radius, surface, hand.weights, segments=5, caps=False, **kw)


def glove(hand, tris=6500, boost=2.0):
    verts, faces = hand.remesh(tris)
    normals = [Vector() for _ in verts]
    for f in faces:
        a, b, c = verts[f[0]], verts[f[1]], verts[f[2]]
        n = (b - a).cross(c - a)
        for i in f:
            normals[i] += n
    tips = [hand.chains[k][3] for k in hand.chains]
    surfaces = []
    for f in faces:
        centre = sum((verts[i] for i in f), Vector()) / len(f)
        n = sum((normals[i] for i in f), Vector()).normalized()
        grip = n.dot(hand.dorsal) < -0.35 or min((centre - t).length for t in tips) < hand.u(1.35)
        surfaces.append('suede' if grip else 'glove')
    skin = Part(verts, faces, 'glove', hand.weights, boost=boost)
    skin.face_surfaces = surfaces
    parts = [skin]
    u = hand.u
    across = hand.spread()
    for i, name in enumerate(FINGERS):
        pts, r = hand.chains[name], hand.radii[name]
        # Knuckle guard over the metacarpal head, then pads along the finger backs.
        back = (hand.wrist - pts[0]).normalized()
        parts.append(_patch(hand, pts[0] + back * u(1.5), pts[0] - back * u(0.5), None, u(0.82), u(0.02),
                            'pad', hand.bones['wrist'], thick=0.55, boost=boost))
        for k, frac in ((0, (0.3, 0.82)), (1, (0.22, 0.74))):
            parts.append(_patch(hand, pts[k].lerp(pts[k + 1], frac[0]), pts[k].lerp(pts[k + 1], frac[1]), None,
                                r[k + 1] * 0.62, u(0.02), 'pad', hand.bones[name][k], thick=0.22,
                                boost=boost, detail=k == 1))
        for k in range(3):
            d, up, lat = hand.side(pts[k], pts[k + 1])
            for s in (1, -1):
                parts.append(_seam(hand, pts[k], pts[k + 1], (lat * s + up * 0.22).normalized(), u(0.055),
                                   steps=5, detail=True, boost=boost))
            if k:  # flex rib at each joint
                ring = [hand.surface(pts[k], (up * math.cos(a) + lat * math.sin(a)).normalized(), -u(0.02))
                        for a in (math.radians(x) for x in (-80, -48, -16, 16, 48, 80))]
                parts.append(tube(ring, u(0.07), 'strap', hand.weights, segments=5, detail=True, boost=boost))
    # Stitch lines down the back of the hand between the metacarpals.
    for i in range(3):
        a = hand.chains[FINGERS[i]][0].lerp(hand.chains[FINGERS[i + 1]][0], 0.5)
        parts.append(_seam(hand, hand.wrist.lerp(a, 0.22), hand.wrist.lerp(a, 0.82), hand.dorsal, u(0.065),
                           detail=True, boost=boost))
    pts, r = hand.chains['thumb'], hand.radii['thumb']
    away = (pts[1] - hand.chains['index'][0]).normalized()
    for k in (1, 2):
        parts.append(_patch(hand, pts[k].lerp(pts[k + 1], 0.2), pts[k].lerp(pts[k + 1], 0.75), away + hand.dorsal,
                            r[k + 1] * 0.55, u(0.02), 'pad', hand.bones['thumb'][k], thick=0.2, boost=boost))
    for s in (1, -1):
        d, up, lat = hand.side(pts[1], pts[2])
        parts.append(_seam(hand, pts[1], pts[3], (lat * s + up * 0.2).normalized(), u(0.06), detail=True,
                           boost=boost))
    # Wrist strap with a buckle tab.
    d, up, lat = hand.side(hand.stub, hand.wrist)
    centre = hand.wrist - d * u(0.3)
    ring = [hand.surface(centre, (up * math.cos(a) + lat * math.sin(a)).normalized(), u(0.05))
            for a in (2 * math.pi * i / 22 for i in range(22))]
    parts.append(tube(ring + ring[:1], u(0.34), 'strap', {hand.bones['wrist']: 1.0}, segments=7, caps=False,
                      boost=boost))
    tab = hand.surface(centre, (up + lat * (0.6 if across.dot(lat) > 0 else -0.6)).normalized(), u(0.4))
    parts.append(box(tab, (u(1.3), u(1.1), u(0.45)), 'metal', {hand.bones['wrist']: 1.0}, bevel=u(0.12),
                     rot=Matrix((lat, d, up)).transposed().to_4x4(), detail=True, boost=boost))
    return parts


# ---------------------------------------------------------------------------------------------
# Bare hands
# ---------------------------------------------------------------------------------------------

def bare(hand, skin, tris=2600, boost=2.0):
    """`skin` is a linear RGB triple. Returns painted parts (see painted.Painted)."""
    from painted import Painted

    verts, faces = hand.remesh(tris, voxel=0.2)
    paint = []
    creases = [p for name in hand.chains for p in hand.chains[name][1:3]]
    knuckles = [hand.chains[name][0] for name in FINGERS]
    tips = [hand.chains[name][3] for name in hand.chains]
    for p in verts:
        red = max(math.exp(-((p - k).length / hand.u(1.5)) ** 2) for k in knuckles + tips)
        crease = max(math.exp(-((p - k).length / hand.u(1.15)) ** 2) for k in creases)
        shade = 1.0 + 0.1 * geo.fbm(p / hand.u(1), 1.4)
        c = (skin[0] * shade * (1 + 0.04 * red) * (1 - 0.1 * crease),
             skin[1] * shade * (1 - 0.2 * red) * (1 - 0.18 * crease),
             skin[2] * shade * (1 - 0.2 * red) * (1 - 0.18 * crease))
        paint.append((*c, 0.52))
    parts = [Painted(verts, faces, hand.weights, paint, boost=boost)]
    for name in hand.chains:
        pts, r = hand.chains[name], hand.radii[name]
        up_hint = None
        if name == 'thumb':
            up_hint = (hand.dorsal + (pts[1] - hand.chains['index'][0]).normalized()).normalized()
        a, b = pts[2].lerp(pts[3], 0.32), pts[2].lerp(pts[3], 0.96)
        d, up, lat = hand.side(a, b, up_hint)
        rows = []
        cols, n = 5, 5
        for i in range(n):
            v = i / (n - 1)
            for j in range(cols):
                s = j / (cols - 1) * 2 - 1
                width = r[3] * 0.62 * (1 - 0.35 * (2 * v - 1) ** 4)
                rows.append(hand.surface(a.lerp(b, v) + lat * s * width, (up + lat * s * 0.6).normalized(),
                                         hand.u(0.07) * (1 - s * s * 0.7)))
        nail_faces = [(i * cols + j, i * cols + j + 1, (i + 1) * cols + j + 1, (i + 1) * cols + j)
                      for i in range(n - 1) for j in range(cols - 1)]
        if (rows[1] - rows[0]).cross(rows[cols] - rows[0]).dot(up) < 0:
            nail_faces = [f[::-1] for f in nail_faces]
        col = (min(1, skin[0] * 1.12), skin[1] * 0.8, skin[2] * 0.82, 0.22)
        parts.append(Painted(rows, nail_faces, {hand.bones[name][2]: 1.0}, [col] * len(rows), boost=boost,
                             detail=True))
    return parts
