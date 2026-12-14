"""First person service pistol (original design), built part by part.

Usage:
    blender -b --factory-startup --python tools/blender/pistol_gfx/build_pistol.py -- [options]

    --stage N     build the first N stages only, plain materials, stage renders (no GLB)
    --integrate   also write public/assets/models/vm_pistol.glb
    --no-render   skip the final renders

Without --stage the full model is built, textured, exported to
/workspace/pistol-gfx/vm_pistol_new.glb and rendered. Rules: RULES.md, sizes: parts.json.

Everything is authored in rig space (cm): +Z muzzle, +Y up, +X player's left. Vertices are turned
into Blender space, B(x, y, z) = (x, -z, y), only when the objects are made.
"""

import json
import math
import os
import shutil
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.dirname(HERE))

from pack_glb import pack  # noqa: E402
import render as R  # noqa: E402
import textures as T  # noqa: E402

WORK = '/workspace/pistol-gfx'
RENDERS = os.path.join(WORK, 'renders')
OUT = os.path.join(WORK, 'vm_pistol_new.glb')
GAME = os.path.join(ROOT, 'public', 'assets', 'models', 'vm_pistol.glb')

STEEL, POLY, DOT, BRASS = 'pistol_slide_metal', 'pistol_polymer', 'pistol_sight_dot', 'pistol_brass_round'

# Main nodes sit on the rig origin; the two controls carry their pivot as object origin.
PIVOTS = {
    'pistol_slide_stop': (1.30, 9.08, 12.55),   # pin axis (rotates about X)
    'pistol_mag_release': (1.40, 7.10, 10.10),  # button centre (presses along -X)
}

STAGES = ['slide_body', 'serrations', 'port_hood', 'sights', 'frame_grip', 'guard_trigger',
          'slide_stop', 'mag_release', 'takedown', 'rail', 'magazine', 'muzzle']

SIGHT_Y = 13.40
BARREL_Y = 11.0
MUZZLE_Z = 23.40
SLIDE_REAR = 2.60


# ------------------------------------------------------------------------------- mesh helpers

def finish(bm):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def loft(rings, cap=True):
    """Closed solid through equally sized rings of (x, y, z)."""
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in ring] for ring in rings]
    n = len(rings[0])
    for a, b in zip(vs, vs[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
    if cap:
        bm.faces.new(vs[0])
        bm.faces.new(list(reversed(vs[-1])))
    return finish(bm)


def prism_x(profile, x0, x1):
    """Side profile [(z, y)] extruded from x0 to x1."""
    return loft([[(x, y, z) for z, y in profile] for x in (x0, x1)])


def prism_z(section, z0, z1):
    """Cross section [(x, y)] extruded from z0 to z1."""
    return loft([[(x, y, z) for x, y in section] for z in (z0, z1)])


def box(x0, x1, y0, y1, z0, z1):
    return prism_x([(z0, y0), (z1, y0), (z1, y1), (z0, y1)], x0, x1)


def cylinder(axis, a0, a1, centre, radius, segments=16):
    """Cylinder along 'x' or 'z'. `centre` is (y, z) for x, (x, y) for z."""
    ring = [(radius * math.cos(t), radius * math.sin(t))
            for t in (2 * math.pi * i / segments for i in range(segments))]
    if axis == 'z':
        return loft([[(centre[0] + c, centre[1] + s, a) for c, s in ring] for a in (a0, a1)])
    return loft([[(a, centre[0] + c, centre[1] + s) for c, s in ring] for a in (a0, a1)])


def rounded_rect(x_half, z0, z1, radius, seg=4):
    """Ring [(x, z)] of a rectangle with rounded corners."""
    out = []
    for cx, cz, start in ((x_half - radius, z1 - radius, 0), (-x_half + radius, z1 - radius, 90),
                          (-x_half + radius, z0 + radius, 180), (x_half - radius, z0 + radius, 270)):
        for i in range(seg + 1):
            a = math.radians(start + 90 * i / seg)
            out.append((cx + radius * math.cos(a), cz + radius * math.sin(a)))
    return out


def new_object(bm, name='tmp'):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def boolean(bm, cutters, operation='DIFFERENCE'):
    """Exact boolean of `bm` with each cutter in turn. Consumes all inputs."""
    obj = new_object(bm)
    tools = [new_object(c) for c in cutters]
    for tool in tools:
        mod = obj.modifiers.new('b', 'BOOLEAN')
        mod.operation, mod.solver, mod.object = operation, 'EXACT', tool
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    out = bmesh.new()
    out.from_mesh(mesh)
    for o in [obj, *tools]:
        bpy.data.objects.remove(o)
    bpy.data.meshes.remove(mesh)
    bmesh.ops.remove_doubles(out, verts=out.verts, dist=0.0008)
    bmesh.ops.dissolve_degenerate(out, edges=out.edges, dist=0.0008)
    return finish(out)


class Model:
    """Sub-parts grouped by node, with their material and the convex edges that wear."""

    def __init__(self):
        self.nodes = {}
        self.parts = {}   # sub-part name -> [verts]
        self.wear = []    # (p0, p1) in rig space

    def add(self, node, part, bm, material, bevel=0.05, wear=True, after=()):
        finish(bm)
        sharp = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(31)]
        if wear:
            self.wear += [(tuple(e.verts[0].co), tuple(e.verts[1].co)) for e in sharp if e.is_convex]
        if bevel > 0 and sharp:
            bmesh.ops.bevel(bm, geom=sharp, offset=bevel, offset_type='OFFSET', segments=1,
                            profile=0.5, affect='EDGES', clamp_overlap=True)
        if after:
            bm = boolean(bm, after, 'UNION')
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.verts.index_update()
        verts = [v.co.copy() for v in bm.verts]
        faces = [[v.index for v in f.verts] for f in bm.faces]
        self.nodes.setdefault(node, []).append((verts, faces, material))
        self.parts.setdefault(part, []).extend(verts)
        bm.free()

    def bbox(self, *names):
        pts = [v for n in names for v in self.parts.get(n, [])]
        if not pts:
            return None
        return {axis: (round(min(p[i] for p in pts), 3), round(max(p[i] for p in pts), 3))
                for i, axis in enumerate('xyz')}


# ------------------------------------------------------------------------------- slide

SLIDE_SECTION = [(-1.40, 9.55), (1.40, 9.55), (1.50, 9.65), (1.50, 12.22), (1.08, 12.70),
                 (-1.08, 12.70), (-1.50, 12.22), (-1.50, 9.65)]
SLIDE_SIDE = [(SLIDE_REAR, 9.55), (22.35, 9.55), (MUZZLE_Z, 10.20), (MUZZLE_Z, 12.05),
              (22.60, 12.72), (2.95, 12.72), (SLIDE_REAR, 12.35)]
REAR_GROOVES = dict(count=8, width=0.21, pitch=0.378, depth=0.14, z0=3.45)
FRONT_GROOVES = dict(count=6, width=0.165, pitch=0.354, depth=0.12, z0=18.35)
SLIDE_BEVEL = 0.095   # about 0.8 mm
PORT = dict(z0=9.60, z1=14.56, y0=10.72, x1=0.72)


def slide(model, stage):
    body = boolean(prism_z(SLIDE_SECTION, 2.0, 24.0), [prism_x(SLIDE_SIDE, -2.5, 2.5)], 'INTERSECT')
    # Bevel the plain body before the serration and port cuts, so the overlap clamp cannot shrink it.
    finish(body)
    outer = [e for e in body.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(31)]
    bmesh.ops.bevel(body, geom=outer, offset=SLIDE_BEVEL, offset_type='OFFSET', segments=2,
                    profile=0.6, affect='EDGES', clamp_overlap=False)
    cuts = []
    if stage >= 2:
        slant = math.tan(math.radians(8))
        y0, y1 = 9.78, 12.18
        for g in (REAR_GROOVES, FRONT_GROOVES):
            for i in range(g['count']):
                z = g['z0'] + i * g['pitch']
                s = (y1 - y0) * slant
                profile = [(z, y0), (z + g['width'], y0), (z + g['width'] + s, y1), (z + s, y1)]
                cuts.append(prism_x(profile, 1.5 - g['depth'], 2.0))
                cuts.append(prism_x(profile, -2.0, -1.5 + g['depth']))
    if stage >= 3:
        p = PORT
        cuts.append(box(-2.5, p['x1'], p['y0'], 13.8, p['z0'], p['z1']))
    if stage >= 12:
        # Barrel opening with a recessed crown step, and the guide rod hole under it.
        cuts.append(cylinder('z', 22.3, 24.2, (0, BARREL_Y), 0.80, 24))
        cuts.append(cylinder('z', MUZZLE_Z - 0.10, 24.3, (0, BARREL_Y), 0.93, 24))
        cuts.append(cylinder('z', 22.2, 24.1, (0, 9.98), 0.27, 12))
    if cuts:
        body = boolean(body, cuts)
    model.add('pistol_slide', 'slide', body, STEEL, 0.02)

    # Rear plate and the extractor behind the port.
    plate = rounded_rect(0.65, 10.15, 11.65, 0.35)   # (x, y): 1.3 wide, 1.5 tall
    model.add('pistol_slide', 'backplate', prism_z(plate, SLIDE_REAR - 0.07, SLIDE_REAR + 0.1),
              STEEL, 0.045, wear=False)
    if stage >= 3:
        model.add('pistol_slide', 'extractor',
                  prism_x([(7.45, 11.15), (9.55, 11.15), (9.55, 11.62), (8.0, 11.62)], -1.56, -1.42),
                  STEEL, 0.035)


def barrel_hood(model):
    """Chamber block seen through the port; it belongs to the frame."""
    r, top = 0.45, 12.60
    section = [(-1.30, 10.55), (0.66, 10.55)]
    for cx, start in ((0.66 - r, 0), (-1.30 + r, 90)):   # rounded top corners, 3 segments each
        section += [(cx + r * math.cos(a), top - r + r * math.sin(a))
                    for a in (math.radians(start + 30 * i) for i in range(4))]
    model.add('pistol_frame', 'barrel_hood', prism_z(section, 9.68, 14.48), STEEL, 0.07)
    model.add('pistol_frame', 'hood_step', box(-1.33, -0.9, 10.75, 11.6, 9.9, 10.15), STEEL, 0.02)


def disc_z(x, y, z, radius, segments=14):
    """Flat dot facing the shooter (-Z)."""
    bm = bmesh.new()
    vs = [bm.verts.new((x + radius * math.cos(a), y + radius * math.sin(a), z))
          for a in (-2 * math.pi * i / segments for i in range(segments))]
    face = bm.faces.new(vs)
    face.normal_update()
    if face.normal.z > 0:
        face.normal_flip()
    return bm


def dot(model, part, x, y, z, radius):
    bm = disc_z(x, y, z, radius)
    bm.verts.index_update()
    verts = [v.co.copy() for v in bm.verts]
    model.nodes.setdefault('pistol_slide', []).append((verts, [[v.index for v in f.verts] for f in bm.faces], DOT))
    model.parts.setdefault(part, []).extend(verts)
    bm.free()


def sights(model):
    # Rear: a notched block; top of the ears is the sight line.
    rear = prism_z([(-1.40, 12.62), (1.40, 12.62), (1.40, 13.00), (1.08, SIGHT_Y), (-1.08, SIGHT_Y),
                    (-1.40, 13.00)], 3.05, 4.12)
    rear = boolean(rear, [box(-0.20, 0.20, 12.88, 14.0, 2.5, 5.0)])
    model.add('pistol_slide', 'rear_sight', rear, STEEL, 0.035)
    for x in (-0.64, 0.64):
        dot(model, 'rear_dots', x, 13.09, 3.035, 0.09)
    # Front: a blade with a vertical face toward the shooter and a ramp down to the nose.
    front = prism_x([(21.15, 12.66), (22.20, 12.66), (21.65, SIGHT_Y), (21.15, SIGHT_Y)], -0.33, 0.33)
    model.add('pistol_slide', 'front_sight', front, STEEL, 0.03)
    dot(model, 'front_dot', 0.0, 13.10, 21.135, 0.21)


# ------------------------------------------------------------------------------- frame and grip

# (y, back strap z, front strap z, half width). Follows the outline of the current grip.
GRIP = [(-3.0, 2.90, 8.20, 1.30), (-2.6, 2.95, 8.30, 1.31), (-1.6, 3.10, 8.57, 1.30), (-0.4, 3.32, 8.88, 1.30),
        (0.6, 3.50, 9.12, 1.31), (1.2, 3.62, 9.30, 1.32), (2.6, 3.90, 9.77, 1.33), (3.6, 4.10, 10.10, 1.32),
        (4.6, 4.30, 10.42, 1.29), (5.6, 4.05, 10.63, 1.27), (6.4, 3.72, 10.82, 1.27), (7.0, 3.45, 10.96, 1.27),
        (7.6, 3.00, 11.10, 1.27), (8.2, 2.70, 11.20, 1.26), (8.9, 2.90, 11.20, 1.24)]


def grip_loft():
    rings = []
    for y, back, front, half in GRIP:
        rings.append([(x, y, z) for x, z in rounded_rect(half, back, front, 0.62)])
    return loft(rings)


def frame(model, stage):
    body = grip_loft()
    adds = [
        # Upper frame and dust cover under the slide.
        prism_x([(3.0, 8.15), (17.6, 8.00), (22.35, 8.00), (22.7, 8.45), (22.25, 9.52), (3.0, 9.52)],
                -1.34, 1.34),
        # Beavertail over the web of the hand.
        prism_x([(1.82, 8.72), (1.95, 8.42), (2.30, 8.13), (2.85, 7.82), (3.6, 7.55), (4.8, 8.3), (4.8, 9.50),
                 (3.0, 9.45), (2.35, 9.30), (1.98, 9.03)], -0.98, 0.98),
        # Flared magwell lip.
        loft([[(x, y, z) for x, z in rounded_rect(h, b, f, 0.6)]
              for y, b, f, h in ((-3.0, 2.82, 8.30, 1.40), (-2.55, 2.88, 8.38, 1.40))]),
    ]
    if stage >= 6:
        adds.append(guard_profile())
    body = boolean(body, adds, 'UNION')
    cuts = []
    if stage >= 6:
        # Finger grooves across the squared front of the guard.
        for i in range(4):
            y = 5.46 + i * 0.50
            cuts.append(prism_x([(18.6, y - 0.14), (18.06, y - 0.07), (18.06, y + 0.07), (18.6, y + 0.14)],
                                -1.0, 1.0))
    if cuts:
        body = boolean(body, cuts)
    # Weld the sliver where the shallower top notch meets the guard front: it makes the clamped bevel
    # shrink across the whole frame.
    bmesh.ops.remove_doubles(body, verts=[v for v in body.verts if v.co.y > 4.0], dist=0.015)
    model.add('pistol_frame', 'frame_grip', body, POLY, 0.075,
              after=window_fillets() if stage >= 6 else ())

    # Cross pins and a moulded ledge for the thumb, both sides.
    for sx in (-1, 1):
        for name, z, y, r in (('pin_a', 7.9, 8.72, 0.19), ('pin_b', 16.9, 8.78, 0.16)):
            model.add('pistol_frame', name,
                      cylinder('x', *sorted((sx * 1.28, sx * 1.375)), (y, z), r, 12), STEEL, 0.025)
        model.add('pistol_frame', 'thumb_ledge',
                  prism_x([(12.9, 8.22), (16.6, 8.18), (16.2, 8.52), (13.3, 8.56)],
                          *sorted((sx * 1.30, sx * 1.40))), POLY, 0.04)


WINDOW_RADIUS = 0.35
# Where the front strap meets the frame: 0.35 here would push the strap forward about 0.1 at y 8.0.
STRAP_TOP_RADIUS = 0.15


def fillet(corner, to_a, to_b, radius, seg=4):
    """Arc [(z, y)] rounding the corner between the edges running toward `to_a` and `to_b`."""
    c = Vector(corner)
    u, v = (Vector(to_a) - c).normalized(), (Vector(to_b) - c).normalized()
    half = u.angle(v) / 2
    centre = c + (u + v).normalized() * (radius / math.sin(half))
    p, q = c + u * (radius / math.tan(half)) - centre, c + v * (radius / math.tan(half)) - centre
    turn = math.atan2(p.x * q.y - p.y * q.x, p.dot(q))
    return [tuple(centre + Matrix.Rotation(turn * i / seg, 2) @ p) for i in range(seg + 1)]


def guard_profile():
    """Trigger guard: squared front with a small hook at its foot, window left open."""
    outer = [(10.0, 4.78), (17.55, 4.78), (18.20, 5.08), (18.12, 7.05), (18.45, 8.20),
             (17.05, 8.20), (17.20, 7.0), (17.297, 5.40), (10.7, 5.40), (10.0, 5.65)]
    return prism_x(outer, -0.55, 0.55)


def window_fillets():
    """Fill pieces that round the window corners. Unioned after the frame bevel, which they would clamp;
    they sit just inside the guard's side faces (0.52 of 0.55) to clear its bevel."""
    out = []
    for corner, strap, roof, radius in (
            ((17.075, 8.006), (17.20, 7.0), (12.0, 8.063), WINDOW_RADIUS),
            ((17.297, 5.40), (17.20, 7.0), (10.7, 5.40), WINDOW_RADIUS),       # front foot
            ((10.59, 5.40), (10.82, 6.4), (17.0, 5.40), WINDOW_RADIUS),        # floor into the front strap
            ((11.178, 8.066), (11.10, 7.6), (16.0, 8.016), STRAP_TOP_RADIUS)):
        arc = fillet(corner, strap, roof, radius)
        # Close the piece a little inside the solid so the union has overlap, not touching faces.
        (z0, y0), (z1, y1), c = Vector(arc[0]), Vector(arc[-1]), Vector(corner)
        away = c - (Vector(arc[len(arc) // 2]))
        away.normalize()
        back = c + away * 0.14
        out.append(prism_x(arc + [tuple(Vector((z1, y1)) + away * 0.10), tuple(back),
                                  tuple(Vector((z0, y0)) + away * 0.10)], -0.52, 0.52))
    return out


def trigger(model):
    face = [(13.55, 8.55), (14.20, 8.55), (13.92, 7.55), (13.82, 6.85), (13.95, 6.20), (14.38, 5.72),
            (14.20, 5.55), (13.75, 5.62), (13.32, 6.15), (13.12, 6.90), (13.20, 7.70)]
    model.add('pistol_trigger', 'trigger', prism_x(face, -0.38, 0.38), STEEL, 0.07)
    blade = [(13.70, 7.85), (14.03, 7.80), (13.92, 6.90), (14.06, 6.22), (14.30, 5.92), (14.05, 5.85),
             (13.60, 6.40), (13.55, 7.2)]
    model.add('pistol_trigger', 'trigger_blade', prism_x(blade, -0.095, 0.095), POLY, 0.025, wear=False)


def slide_stop(model):
    lever = [(9.75, 9.00), (10.05, 8.72), (11.05, 8.74), (11.6, 8.88), (12.45, 8.80), (12.85, 9.08),
             (12.55, 9.38), (11.3, 9.28), (10.9, 9.48), (9.95, 9.48)]
    model.add('pistol_slide_stop', 'slide_stop', prism_x(lever, 1.30, 1.50), STEEL, 0.04)
    for i in range(3):
        z = 9.98 + i * 0.3
        model.add('pistol_slide_stop', 'slide_stop', prism_x(
            [(z, 9.02), (z + 0.16, 9.02), (z + 0.16, 9.46), (z, 9.46)], 1.46, 1.565), STEEL, 0.03)
    model.add('pistol_slide_stop', 'slide_stop_pin', cylinder('x', 1.42, 1.555, (9.08, 12.55), 0.17, 12),
              STEEL, 0.03)


def mag_release(model):
    def plate(x, hz, hy, r):
        return [(x, 7.10 + v, 10.10 + u) for u, v in rounded_rect(hz, -hy, hy, r, 3)]

    model.add('pistol_mag_release', 'mag_release',
              loft([plate(1.15, 0.53, 0.47, 0.22), plate(1.47, 0.53, 0.47, 0.22), plate(1.56, 0.43, 0.37, 0.18)]),
              POLY, 0.03)
    for i in range(4):
        z = 9.79 + i * 0.205
        model.add('pistol_mag_release', 'mag_release_ribs', box(1.53, 1.60, 6.82, 7.38, z, z + 0.095),
                  POLY, 0.02, wear=False)


def takedown(model):
    model.add('pistol_frame', 'takedown_lever',
              prism_x([(14.55, 8.78), (16.20, 8.78), (16.20, 9.14), (15.95, 9.32), (14.8, 9.32), (14.55, 9.1)],
                      1.30, 1.45), STEEL, 0.035)
    model.add('pistol_frame', 'takedown_grip', box(1.40, 1.51, 8.82, 9.28, 15.55, 15.9), STEEL, 0.03)


def rail(model):
    bm = prism_z([(-0.92, 7.40), (0.92, 7.40), (1.18, 7.66), (1.18, 7.82), (0.95, 7.92), (0.95, 8.12),
                  (-0.95, 8.12), (-0.95, 7.92), (-1.18, 7.82), (-1.18, 7.66)], 18.42, 22.35)
    slots = [box(-2.0, 2.0, 6.9, 7.82, z, z + 0.61) for z in (18.9, 20.08, 21.26)]
    model.add('pistol_frame', 'rail', boolean(bm, slots), POLY, 0.04)


# ------------------------------------------------------------------------------- magazine

def magazine(model):
    # Body follows the grip's rake, with rounded corners, hidden until it drops.
    rings = [[(x, y, z) for x, z in rounded_rect(1.0, back, back + 3.95, 0.34, 3)]
             for y, back in ((-3.15, 3.55), (0.6, 4.18), (4.6, 4.95), (6.7, 5.36))]
    model.add('pistol_mag', 'mag_body', loft(rings), STEEL, 0.05)
    # Feed lips, follower and the top round.
    for sx in (-1, 1):
        model.add('pistol_mag', 'feed_lips', prism_x(
            [(5.45, 6.65), (8.75, 6.65), (8.3, 7.42), (5.6, 7.42)], *sorted((sx * 0.62, sx * 0.94))), STEEL, 0.05)
    model.add('pistol_mag', 'follower', box(-0.66, 0.66, 6.6, 6.98, 5.7, 8.9), POLY, 0.06)
    lathe = [(5.75, 0.50), (5.87, 0.50), (5.90, 0.42), (6.0, 0.42), (6.03, 0.49), (7.85, 0.49)]
    tip = [(7.85, 0.45), (8.35, 0.42), (8.75, 0.32), (9.0, 0.14)]
    for name, profile, mat in (('case', lathe, BRASS), ('bullet', tip, BRASS)):
        rings = [[(r * math.cos(t), 7.40 + r * math.sin(t), z)
                  for t in (2 * math.pi * i / 14 for i in range(14))] for z, r in profile]
        model.add('pistol_mag', name, loft(rings), mat, 0.0, wear=False)
    # Ribs and witness holes on the sides.
    for sx in (-1, 1):
        model.add('pistol_mag', 'mag_rib', prism_x(
            [(4.75, -2.4), (5.15, -2.4), (6.7, 6.0), (6.3, 6.0)], *sorted((sx * 0.97, sx * 1.045))), STEEL, 0.025)
        for i in range(6):
            y = -1.8 + i * 1.3
            z = 6.55 + (y + 1.8) * 0.19
            model.add('pistol_mag', 'witness', cylinder('x', *sorted((sx * 0.98, sx * 1.012)), (y, z), 0.21, 10),
                      POLY, 0.0, wear=False)
    # Baseplate with a lip reaching forward under the front strap.
    plate = [(2.72, -3.02), (8.40, -3.02), (8.95, -3.38), (9.0, -3.80), (8.55, -4.10), (3.0, -4.10), (2.62, -3.72)]
    model.add('pistol_mag', 'baseplate', prism_x(plate, -1.52, 1.52), POLY, 0.2)
    for sx in (-1, 1):
        model.add('pistol_mag', 'baseplate_rib', prism_x(
            [(3.4, -3.72), (7.9, -3.72), (7.75, -3.48), (3.55, -3.48)], *sorted((sx * 1.50, sx * 1.575))),
            POLY, 0.035)


def barrel(model):
    """Barrel with a recessed 9 mm bore and the guide rod; both stay put while the slide cycles."""
    n = 24
    profile = [(14.3, 0.74), (23.26, 0.74), (23.33, 0.68), (23.33, 0.60), (23.23, 0.53), (22.35, 0.53)]
    rings = [[(r * math.cos(t), BARREL_Y + r * math.sin(t), z)
              for t in (2 * math.pi * i / n for i in range(n))] for z, r in profile]
    model.add('pistol_frame', 'barrel', loft(rings), STEEL, 0.0)
    model.add('pistol_frame', 'guide_rod', cylinder('z', 17.0, 22.9, (0, 9.98), 0.235, 12), STEEL, 0.04)


def build(stage):
    model = Model()
    slide(model, stage)
    if stage >= 3:
        barrel_hood(model)
    if stage >= 4:
        sights(model)
    if stage >= 5:
        frame(model, stage)
    if stage >= 6:
        trigger(model)
    if stage >= 7:
        slide_stop(model)
    if stage >= 8:
        mag_release(model)
    if stage >= 9:
        takedown(model)
    if stage >= 10:
        rail(model)
    if stage >= 11:
        magazine(model)
    if stage >= 12:
        barrel(model)
    return model


# ------------------------------------------------------------------------------- objects

def B(p):
    return Vector((p[0], -p[2], p[1]))


def make_objects(model, mats):
    """One object per node, smooth shaded with weighted normals."""
    objects = {}
    order = ['pistol_frame', 'pistol_slide', 'pistol_mag', 'pistol_trigger', *PIVOTS]
    for node in order:
        if node not in model.nodes:
            continue
        pivot = B(PIVOTS.get(node, (0, 0, 0)))
        verts, faces, face_mats = [], [], []
        used = []
        for vs, fs, mat in model.nodes[node]:
            base = len(verts)
            verts += [B(v) - pivot for v in vs]
            faces += [[base + i for i in f] for f in fs]
            if mat not in used:
                used.append(mat)
            face_mats += [used.index(mat)] * len(fs)
        mesh = bpy.data.meshes.new(node)
        mesh.from_pydata(verts, [], faces)
        for name in used:
            mesh.materials.append(mats[name])
        mesh.polygons.foreach_set('material_index', face_mats)
        mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
        mesh.set_sharp_from_angle(angle=math.radians(50))
        obj = bpy.data.objects.new(node, mesh)
        obj.location = pivot
        bpy.context.collection.objects.link(obj)
        objects[node] = obj
    bpy.context.view_layer.update()
    for name in PIVOTS:
        if name in objects and 'pistol_frame' in objects:
            objects[name].parent = objects['pistol_frame']
    for obj in objects.values():
        bpy.context.view_layer.objects.active = obj
        mod = obj.modifiers.new('wn', 'WEIGHTED_NORMAL')
        mod.mode, mod.weight, mod.keep_sharp = 'FACE_AREA_WITH_ANGLE', 80, True
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return objects


def tri_count(obj):
    obj.data.calc_loop_triangles()
    return len(obj.data.loop_triangles)


def measurements(model, objects):
    every = list(model.parts)
    out = {'total_tris': sum(tri_count(o) for o in objects.values()),
           'tris': {n: tri_count(o) for n, o in objects.items()},
           'overall': model.bbox(*every),
           'parts': {n: model.bbox(n) for n in every}}
    if model.parts.get('frame_grip'):
        # Grip extents where the straps cross the reference heights.
        out['grip_rings'] = {str(y): {'back_z': b, 'front_z': f, 'half_width': h}
                             for y, b, f, h in GRIP if y in (-3.0, 1.2, 4.6, 8.2)}
    return out


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    stage = int(argv[argv.index('--stage') + 1]) if '--stage' in argv else None
    os.makedirs(RENDERS, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)

    model = build(stage or len(STAGES))
    mats = T.plain_materials((STEEL, POLY, DOT, BRASS))
    objects = make_objects(model, mats)
    data = measurements(model, objects)

    if stage:
        R.setup()
        prefix = os.path.join(RENDERS, f'stage_{stage:02d}_{STAGES[stage - 1]}')
        R.ortho_side(objects, prefix + '_side.png')
        # The port and extractor are on the right side, everything else is read from the left.
        R.three_quarter(objects, prefix + '_34.png', right=stage in (3,), front=stage in (3, 12))
        with open(prefix + '.json', 'w') as f:
            json.dump(data, f, indent=1)
        print('MEASURE ' + json.dumps(data))
        return

    info = T.bake(model, objects, mats, {'steel': STEEL, 'polymer': POLY}, os.path.join(WORK, 'textures'))
    for o in bpy.context.collection.objects:
        o.select_set(o.name in objects)
    bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_normals=True, export_texcoords=True,
                              export_image_format='AUTO', export_yup=True, use_selection=True)
    pack(OUT)
    data['textures'] = info
    data['glb_bytes'] = os.path.getsize(OUT)
    data['pivots'] = PIVOTS
    with open(os.path.join(WORK, 'measurements.json'), 'w') as f:
        json.dump(data, f, indent=1)
    print('MEASURE ' + json.dumps(data))
    if '--integrate' in argv:
        shutil.copyfile(OUT, GAME)
    if '--no-render' not in argv:
        R.final(OUT, GAME, RENDERS)


main()
