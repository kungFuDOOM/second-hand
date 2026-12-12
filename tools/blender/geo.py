"""Mesh building helpers for the SECOND HAND soldier generator.

Everything is authored in the bind (T) pose of enemy_soldier.glb, Blender axes: Z up, front is -Y,
the soldier's left arm points along +X. Each helper returns a `Part`: plain vertex/face lists plus a
surface name, a skin weight rule and two flags (`detail` pieces are dropped from the Low LOD,
`boost` pieces get more texture space).
"""

import math

import bmesh
import bpy
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree


class Part:
    def __init__(self, verts, faces, surface, weights, detail=False, boost=1.0):
        self.verts = [Vector(v) for v in verts]
        self.faces = [list(f) for f in faces]
        self.surface = surface
        self.weights = weights  # str (rigid bone), callable(Vector) -> {bone: w}, or list per vertex
        self.detail = detail
        self.boost = boost

    def vertex_weights(self):
        w = self.weights
        if isinstance(w, str):
            return [{w: 1.0}] * len(self.verts)
        if isinstance(w, dict):
            return [w] * len(self.verts)
        if callable(w):
            return [w(v) for v in self.verts]
        return w


class Source:
    """A region of the original soldier mesh: surface raycasts and skin weight transfer."""

    def __init__(self, verts, faces, weights):
        tris = []
        for f in faces:
            for i in range(1, len(f) - 1):
                tris.append((f[0], f[i], f[i + 1]))
        self.verts = verts
        self.tris = tris
        self.weights = weights
        self.bvh = BVHTree.FromPolygons(verts, tris)

    def radius(self, center, direction, far=0.5):
        """Distance from `center` to the outermost surface along `direction`, or None."""
        hit, _n, _i, _d = self.bvh.ray_cast(center + direction * far, -direction, far)
        if hit is None:
            return None
        return (hit - center).dot(direction)

    def transfer(self, point):
        loc, _n, index, _d = self.bvh.find_nearest(point)
        a, b, c = (self.verts[i] for i in self.tris[index])
        v0, v1, v2 = b - a, c - a, loc - a
        d00, d01, d11 = v0.dot(v0), v0.dot(v1), v1.dot(v1)
        d20, d21 = v2.dot(v0), v2.dot(v1)
        den = d00 * d11 - d01 * d01
        if abs(den) < 1e-14:
            bary = (1.0, 0.0, 0.0)
        else:
            v = (d11 * d20 - d01 * d21) / den
            w = (d00 * d21 - d01 * d20) / den
            bary = (1.0 - v - w, v, w)
        out = {}
        for k, i in enumerate(self.tris[index]):
            for bone, weight in self.weights[i].items():
                out[bone] = out.get(bone, 0.0) + weight * max(0.0, bary[k])
        return out


def lerp(a, b, t):
    return a + (b - a) * t


def smoothstep(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a))) if a != b else float(x >= a)
    return t * t * (3 - 2 * t)


def from_bmesh(bm, surface, weights, **kw):
    bm.verts.ensure_lookup_table()
    bm.verts.index_update()
    verts = [v.co.copy() for v in bm.verts]
    faces = [[v.index for v in f.verts] for f in bm.faces]
    bm.free()
    return Part(verts, faces, surface, weights, **kw)


def bevel_mesh(bm, width, segments, angle=38.0):
    if width <= 0:
        return
    limit = math.radians(angle)
    segments = 1  # one chamfer: the baked bevel normals do the rounding
    edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > limit]
    if edges:
        bmesh.ops.bevel(
            bm, geom=edges, offset=width, offset_type='OFFSET', segments=segments,
            profile=0.6, affect='EDGES', clamp_overlap=True,
        )


def solid_grid(outer, inner, closed=False):
    """Closed slab between two equally sized vertex grids [rows][cols]."""
    rows, cols = len(outer), len(outer[0])
    bm = bmesh.new()
    vo = [[bm.verts.new(p) for p in row] for row in outer]
    vi = [[bm.verts.new(p) for p in row] for row in inner]
    span = cols if closed else cols - 1

    def quad(a, b, c, d):
        try:
            bm.faces.new((a, b, c, d))
        except ValueError:
            pass

    for r in range(rows - 1):
        for c in range(span):
            n = (c + 1) % cols
            quad(vo[r][c], vo[r][n], vo[r + 1][n], vo[r + 1][c])
            quad(vi[r][c], vi[r + 1][c], vi[r + 1][n], vi[r][n])
    for c in range(span):
        n = (c + 1) % cols
        quad(vo[0][c], vi[0][c], vi[0][n], vo[0][n])
        quad(vo[-1][c], vo[-1][n], vi[-1][n], vi[-1][c])
    if not closed:
        for r in range(rows - 1):
            quad(vo[r][0], vo[r + 1][0], vi[r + 1][0], vi[r][0])
            quad(vo[r][-1], vi[r][-1], vi[r + 1][-1], vo[r + 1][-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def _coords(n, grooves, width):
    """n+1 evenly spaced coordinates in 0..1 plus a tight triplet around every groove."""
    base = [i / n for i in range(n + 1)]
    for g in grooves:
        base = [x for x in base if abs(x - g) > width * 2.2]
        base += [g - width, g, g + width]
    return sorted(set(base))


DENSITY = 0.6  # grid resolution multiplier for fitted shells


def shell(src, a, b, front, ang0, ang1, *, offset, thick, surface, weights=None, nu=16, nv=8,
          radius=0.12, smooth=3, edge=None, groove_u=(), groove_v=(), groove_depth=0.006,
          bevel=0.005, bevel_seg=2, fit=True, bulge=0.0, squash=1.0, **kw):
    """A curved armor plate or cloth band wrapped around the axis a -> b.

    Angles are in degrees, 0 faces `front`, positive turns right handed about the axis. The radius of
    every grid point is raycast from the source mesh so the plate hugs the body, then pushed out by
    `offset`. `edge(u) -> (v_lo, v_hi)` sculpts the outline, grooves cut panel lines.
    """
    a, b = Vector(a), Vector(b)
    axis = (b - a).normalized()
    f = Vector(front)
    f = (f - axis * f.dot(axis)).normalized()
    side = axis.cross(f)
    closed = abs(ang1 - ang0) >= 359.0
    nu = max(4, round(nu * DENSITY)) if nu > 4 else nu
    nv = max(2, round(nv * DENSITY)) if nv > 2 else nv
    us = _coords(nu, groove_u, 0.008)
    vs = _coords(nv, groove_v, 0.015)
    if closed:
        us = us[:-1]

    grid = []
    for v in vs:
        row = []
        for u in us:
            lo, hi = edge(u) if edge else (0.0, 1.0)
            t = lerp(lo, hi, v)
            center = a.lerp(b, t)
            ang = math.radians(lerp(ang0, ang1, u))
            direction = f * math.cos(ang) + side * math.sin(ang)
            r = src.radius(center, direction) if (src and fit) else None
            if r is None:
                r = radius(t, ang) if callable(radius) else radius
            row.append([center, direction, r, u, v])
        grid.append(row)

    # Plates are stiffer than the body under them: fill hollows, never sink inward.
    rows, cols = len(grid), len(grid[0])
    for _ in range(smooth):
        nr = [[0.0] * cols for _ in range(rows)]
        for i in range(rows):
            for j in range(cols):
                acc = [grid[i][j][2]]
                for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ii, jj = i + di, j + dj
                    if closed:
                        jj %= cols
                    if 0 <= ii < rows and 0 <= jj < cols:
                        acc.append(grid[ii][jj][2])
                nr[i][j] = max(grid[i][j][2], sum(acc) / len(acc))
        for i in range(rows):
            for j in range(cols):
                grid[i][j][2] = nr[i][j]

    outer, inner = [], []
    for row in grid:
        o_row, i_row = [], []
        for center, direction, r, u, v in row:
            r = r + offset + bulge * math.sin(math.pi * u) * math.sin(math.pi * v)
            if any(abs(u - g) < 1e-6 for g in groove_u) or any(abs(v - g) < 1e-6 for g in groove_v):
                r -= groove_depth
            if squash != 1.0:
                direction = direction.copy()
            o_row.append(center + direction * r)
            i_row.append(center + direction * max(0.004, r - thick))
        outer.append(o_row)
        inner.append(i_row)

    bm = solid_grid(outer, inner, closed)
    bevel_mesh(bm, bevel, bevel_seg)
    part = from_bmesh(bm, surface, None, **kw)
    part.weights = weights if weights is not None else src.transfer
    return part


def _orient(normal, up=(0, 0, 1)):
    """Rotation whose local -Y is `normal` (local Z stays close to `up`)."""
    n = Vector(normal).normalized()
    y = -n
    z = Vector(up)
    z = z - y * z.dot(y)
    if z.length < 1e-6:
        z = Vector((0, 1, 0)) - y * y.y
    z.normalize()
    x = y.cross(z)
    return Matrix((x, y, z)).transposed().to_4x4()


def box(center, size, surface, weights, *, bevel=0.006, seg=2, rot=None, normal=None, taper=1.0,
        puff=0.0, **kw):
    """Beveled box. Local X width, Y depth (front is -Y), Z height."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        s = taper if v.co.z < 0 else 1.0
        v.co = Vector((v.co.x * size[0] * s, v.co.y * size[1] * s, v.co.z * size[2]))
    if puff:
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1, use_grid_fill=True)
        for v in bm.verts:
            if v.co.y < -size[1] * 0.45:
                k = (1 - (2 * v.co.x / size[0]) ** 2) * (1 - (2 * v.co.z / size[2]) ** 2)
                v.co.y -= puff * max(0.0, k)
    if min(size) > 0.009:
        bevel_mesh(bm, min(bevel, min(size) * 0.45), seg)
    m = Matrix.Translation(Vector(center))
    if normal is not None:
        m = m @ _orient(normal)
    if rot is not None:
        m = m @ rot
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return from_bmesh(bm, surface, weights, **kw)


def tube(points, radii, surface, weights, *, segments=12, caps=True, bevel=0.0, **kw):
    """Swept circular tube through `points` with a radius per point."""
    pts = [Vector(p) for p in points]
    widest = max(radii) if isinstance(radii, (list, tuple)) else radii
    segments = min(segments, 5 if widest < 0.007 else 7 if widest < 0.014 else 10 if widest < 0.03 else 14)
    if not isinstance(radii, (list, tuple)):
        radii = [radii] * len(pts)
    bm = bmesh.new()
    rings = []
    prev_side = None
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        if prev_side is None:
            prev_side = d.orthogonal().normalized()
        side = (prev_side - d * prev_side.dot(d)).normalized()
        prev_side = side
        other = d.cross(side)
        rings.append([
            bm.verts.new(p + (side * math.cos(a) + other * math.sin(a)) * radii[i])
            for a in (2 * math.pi * k / segments for k in range(segments))
        ])
    for i in range(len(rings) - 1):
        for k in range(segments):
            n = (k + 1) % segments
            bm.faces.new((rings[i][k], rings[i][n], rings[i + 1][n], rings[i + 1][k]))
    if caps:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bevel_mesh(bm, bevel, 2, angle=60)
    return from_bmesh(bm, surface, weights, **kw)


def disc(center, normal, r, depth, surface, weights, *, segments=12, bevel=0.002, **kw):
    """Short beveled cylinder: rivets, buttons, lenses, ear cups."""
    n = Vector(normal).normalized()
    c = Vector(center)
    return tube([c - n * depth * 0.5, c + n * depth * 0.5], r, surface, weights,
                segments=segments, bevel=min(bevel, depth * 0.3), **kw)


def torus(center, normal, major, minor, surface, weights, *, seg=24, side=8, arc=(0, 360), **kw):
    m = Matrix.Translation(Vector(center)) @ _orient(normal)
    pts = []
    for i in range(seg + 1):
        a = math.radians(lerp(arc[0], arc[1], i / seg))
        pts.append(m @ Vector((math.cos(a) * major, 0, math.sin(a) * major)))
    return tube(pts, minor, surface, weights, segments=side, caps=True, **kw)


def surface_grid(fn, nu, nv, surface, weights, *, thick=0.0, center=None, bevel=0.0, closed=False,
                 **kw):
    """Parametric surface fn(u, v) -> Vector. With `thick` it becomes a slab toward `center`."""
    cols = nu if closed else nu + 1
    outer = [[fn(j / nu, i / nv) for j in range(cols)] for i in range(nv + 1)]
    if thick:
        c = Vector(center)
        inner = [[p + (c - p).normalized() * thick for p in row] for row in outer]
        bm = solid_grid(outer, inner, closed)
    else:
        bm = bmesh.new()
        vv = [[bm.verts.new(p) for p in row] for row in outer]
        for i in range(nv):
            for j in range(cols if closed else cols - 1):
                n = (j + 1) % cols
                try:
                    bm.faces.new((vv[i][j], vv[i][n], vv[i + 1][n], vv[i + 1][j]))
                except ValueError:
                    pass
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bevel_mesh(bm, bevel, 2)
    return from_bmesh(bm, surface, weights, **kw)


def fbm(p, scale):
    return noise.fractal(Vector(p) * scale, 0.9, 2.0, 3)
