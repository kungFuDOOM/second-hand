"""First person gloved hands and forearms, plus the bare hands of the intro (original art).

Usage:
    blender -b --factory-startup --python tools/blender/fp_arms.py -- [--preview DIR]

Writes public/assets/models/fp_arms.glb, fp_arms_low.glb and intro_hands.glb.

The first person arms replace only the arm mesh of fps_animated_smg.glb: its gun, skeleton and clips
stay. decode_meshopt.mjs dumps the rig's joints and arm shape; the gloves are built around those
joints and the sleeves fitted to that shape. Geometry is written in centimetre real space (stored in
metres) and carries the source joint indices as the _joints/_weights attributes, which viewmodel.js
turns back into skin weights. intro_hands.glb is static.
"""

import json
import math
import os
import subprocess
import sys
import tempfile

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)

import geo  # noqa: E402
import hands  # noqa: E402
import painted  # noqa: E402

HOLT_SKIN = '#b3876a'
import soldiers  # noqa: E402
from geo import Part, lerp, smoothstep, tube  # noqa: E402
from pack_glb import pack  # noqa: E402

OUT_DIR = soldiers.OUT_DIR
LOW_TRIS = 8000

soldiers.PALETTES['fp'] = FP = {
    'suit': ('#39434f', 0.68, 0.05, 'wool', 0.1, None),
    'panel': ('#242a33', 0.56, 0.1, 'leather', 0.2, None),
    'piping': ('#788594', 0.4, 0.4, 'grain', 0.0, None),
    'glove': ('#57504a', 0.6, 0.0, 'grain', 0.22, None),
    'suede': ('#322e2b', 0.84, 0.0, 'grain', 0.14, None),
    'pad': ('#30363d', 0.46, 0.45, 'plate', 0.55, None),
    'thread': ('#a39a88', 0.8, 0.0, 'grain', 0.0, None),
}

BONES = {
    'wrist': '{s}_wrist_', 'palm': '{s}_palm_', 'arm': '{s}_arm_0', 'elbow': '{s}_elbow_',
    'thumb': ('{s}_thumb1_', '{s}_thumb2_', '{s}_thumb3_'), 'index': ('{s}_point1_', '{s}_point2_', '{s}_point3_'),
    'middle': ('{s}_middle1_', '{s}_middle2_', '{s}_middle3_'), 'ring': ('{s}_ring1_', '{s}_ring2_', '{s}_ring3_'),
    'pinky': ('{s}_pink1_', '{s}_pink2_', '{s}_pink3_'),
}


# ---------------------------------------------------------------------------------------------
# Source rig
# ---------------------------------------------------------------------------------------------

def load_rig():
    path = os.path.join(tempfile.mkdtemp(), 'rig.json')
    subprocess.run(['node', os.path.join(HERE, 'decode_meshopt.mjs'), path], check=True, cwd=ROOT)
    with open(path) as f:
        rig = json.load(f)
    names = rig['joints']
    rig['pos'] = {n: Vector(p) for n, p in zip(names, rig['bindPositions'])}
    rig['verts'] = [Vector(v) for v in rig['verts']]
    rig['weights'] = [{names[j]: w for j, w in row} for row in rig['weights']]
    return rig


def find(rig, prefix, s):
    start = prefix.format(s=s)
    return next(n for n in rig['joints'] if n.startswith(start))


def side_source(rig, s):
    """The source arm of one side as a raycast and weight transfer surface."""
    sign = 1 if s == 'L' else -1
    idx = rig['indices']
    faces = [idx[i:i + 3] for i in range(0, len(idx), 3) if rig['verts'][idx[i]].x * sign > 0]
    used = sorted({i for f in faces for i in f})
    remap = {i: k for k, i in enumerate(used)}
    return geo.Source([rig['verts'][i] for i in used], [[remap[i] for i in f] for f in faces],
                      [rig['weights'][i] for i in used])


def fingertip(rig, bone, previous):
    start = rig['pos'][bone]
    direction = (start - rig['pos'][previous]).normalized()
    own = [v for v, w in zip(rig['verts'], rig['weights']) if max(w, key=w.get) == bone]
    far = sorted(own, key=lambda v: (v - start).dot(direction))[-6:]
    return sum(far, Vector()) / len(far)


def source_hand(rig, s):
    bones = {'wrist': find(rig, BONES['wrist'], s), 'palm': find(rig, BONES['palm'], s)}
    chains = {}
    for name in ('thumb',) + hands.FINGERS:
        bones[name] = [find(rig, p, s) for p in BONES[name]]
        pts = [rig['pos'][b] for b in bones[name]]
        pts.append(fingertip(rig, bones[name][2], bones[name][1]))
        # Stop the remeshed tip a radius short of the source fingertip.
        r = hands.RADII[name][3]
        pts[3] = pts[3] - (pts[3] - pts[2]).normalized() * r * 0.5
        chains[name] = pts
    wrist = rig['pos'][bones['wrist']]
    elbow = rig['pos'][find(rig, BONES['elbow'], s)]
    # The back of the hand faces away from the side the fingers curl to.
    dorsal = (chains['middle'][0] - wrist).cross(chains['index'][0] - chains['pinky'][0]).normalized()
    if (chains['middle'][3] - chains['middle'][0]).dot(dorsal) > 0:
        dorsal = -dorsal
    stub = wrist + (elbow - wrist).normalized() * 2.5
    return hands.Hand(wrist, stub, chains, dorsal, bones, unit=1.0)


# ---------------------------------------------------------------------------------------------
# Sleeve
# ---------------------------------------------------------------------------------------------

def sleeve(rig, s, src, seg=40):
    """Upper arm and forearm cloth fitted to the envelope of the source arm (so the wrist mount and
    the gun clearances hold). Returns parts in centimetres."""
    pos = rig['pos']
    a, b, c = (pos[find(rig, BONES[k], s)] for k in ('arm', 'elbow', 'wrist'))
    a = a.lerp(b, 0.06)
    before, after = b.lerp(a, 0.2), b.lerp(c, 0.2)

    path = [a.lerp(before, i / 12) for i in range(12)]
    path += [before.lerp(b, i / 9).lerp(b.lerp(after, i / 9), i / 9) for i in range(9)]
    path += [after.lerp(c, i / 30) for i in range(31)]
    dist = [0.0]
    for p, q in zip(path, path[1:]):
        dist.append(dist[-1] + (q - p).length)
    total = dist[-1]

    up = Vector((0, 1, 0))
    rings, radii = [], []
    for i, p in enumerate(path):
        d = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        n = (up - d * up.dot(d)).normalized()
        lat = d.cross(n)
        dirs = [n * math.cos(t) + lat * math.sin(t) for t in (2 * math.pi * k / seg for k in range(seg))]
        row = []
        for direction in dirs:
            hit, _n, _i, _d = src.bvh.ray_cast(p + direction * 9.0, -direction, 9.0)
            row.append((hit - p).dot(direction) if hit is not None else None)
        known = [r for r in row if r is not None and r > 1.5]
        mean = sum(known) / len(known) if known else (radii[-1][0] if radii else 5.0)
        radii.append([min(max(r if r is not None else mean, mean * 0.82), mean * 1.18) for r in row])
        rings.append((p, d, dirs))
    for _ in range(2):  # calm the sampled envelope
        radii = [[(radii[i][k] * 2 + radii[i][k - 1] + radii[i][(k + 1) % seg]
                   + radii[max(0, i - 1)][k] + radii[min(len(radii) - 1, i + 1)][k]) / 6 for k in range(seg)]
                 for i in range(len(radii))]

    elbow_at = dist[16]

    def point(i, k, lift=0.0):
        p, _d, dirs = rings[i]
        x = dist[i]
        left = total - x  # distance to the wrist
        t = 2 * math.pi * k / seg
        bunch = math.exp(-((x - elbow_at) / 7.0) ** 2) * 0.34 + math.exp(-((left - 10.0) / 3.0) ** 2) * 0.13
        fold = bunch * math.sin(x * 1.9 + 1.7 * math.sin(t * 2 + x * 0.23)) - 0.05
        fold += 0.12 * geo.fbm(Vector((t * 1.7, x * 0.19, 0.0)), 1.0) * smoothstep(7.0, 14.0, left)
        return p + dirs[k % seg] * (radii[i][k % seg] + fold + lift)

    bvh_weights = src.transfer
    verts = [point(i, k) for i in range(len(rings)) for k in range(seg)]
    faces = painted.grid_faces(len(rings), seg)
    # Make the winding face outward.
    f = faces[0]
    n = (verts[f[1]] - verts[f[0]]).cross(verts[f[3]] - verts[f[0]])
    if n.dot(verts[f[0]] - path[0]) < 0:
        faces = [q[::-1] for q in faces]
    cloth = Part(verts, faces, 'suit', bvh_weights, boost=1.2)
    surfaces = []
    for q in faces:
        i, k = min(q) // seg, min(j % seg for j in q)
        left = total - dist[i]
        ang = k / seg
        panel = (8.5 < left < 24 and (ang < 0.14 or ang > 0.86)) or abs(dist[i] - elbow_at) < 3.2 and 0.3 < ang < 0.7
        surfaces.append('panel' if panel else 'suit')
    cloth.face_surfaces = surfaces
    parts = [cloth]

    last = len(rings) - 1
    wrist_stop = max(i for i in range(len(rings)) if total - dist[i] > 8.6)
    for k, start, stop, radius, surf in ((0, 0, wrist_stop, 0.16, 'piping'),
                                         (seg // 2, 0, last - 1, 0.16, 'piping'),
                                         (round(seg * 0.14), 16, wrist_stop, 0.09, 'thread'),
                                         (round(seg * 0.86), 16, wrist_stop, 0.09, 'thread')):
        parts.append(tube([point(i, k, 0.02) for i in range(start, stop + 1, 2)], radius, surf, bvh_weights,
                          segments=6, detail=surf == 'thread', boost=1.2))

    def ring(i, lift, radius, surf, **kw):
        pts = [point(i, k, lift) for k in range(0, seg, 2)]
        return tube(pts + pts[:1], radius, surf, bvh_weights, segments=8, caps=False, **kw)

    # Panel edges.
    for target, surf in ((24.0, 'piping'), (8.5, 'piping')):
        i = min(range(len(rings)), key=lambda j: abs((total - dist[j]) - target))
        parts.append(ring(i, 0.03, 0.11, surf, detail=target > 10))
    # Glove gauntlet closing over the sleeve end: two raised turns short of the wrist mount.
    for back, lift, radius, surf in ((0.75, 0.05, 0.36, 'panel'), (0.05, 0.02, 0.42, 'glove')):
        i = min(range(len(rings)), key=lambda j: abs((total - dist[j]) - back))
        parts.append(ring(i, lift, radius, surf, boost=1.6))
    return parts


# ---------------------------------------------------------------------------------------------
# Intro hands (static, metres, camera space layout of introSet.js: fingers toward -Z, palm down)
# ---------------------------------------------------------------------------------------------

def B(x, y, z):
    """three.js coordinates -> Blender."""
    return Vector((x, -z, y))


def intro_hand(sx):
    """sx = -1 left, +1 right."""
    chains, bones = {}, {'wrist': 'w'}
    layout = {  # knuckle x (toward the thumb is negative), length of the three bones, curl degrees
        'index': (-0.028, -0.098, (0.040, 0.026, 0.023), (12, 30, 46)),
        'middle': (-0.008, -0.102, (0.044, 0.029, 0.024), (18, 40, 58)),
        'ring': (0.012, -0.097, (0.041, 0.027, 0.023), (24, 50, 68)),
        'pinky': (0.030, -0.088, (0.033, 0.022, 0.021), (28, 54, 72)),
    }
    for finger, (kx, kz, lengths, curl) in layout.items():
        p = B(-sx * kx, 0.002 - abs(kx) * 0.12, kz)
        pts = [p]
        for length, angle in zip(lengths, curl):
            a = math.radians(angle)
            p = p + B(-sx * kx * 0.1, -math.sin(a) * length, -math.cos(a) * length)
            pts.append(p)
        chains[finger] = pts
        bones[finger] = ['w'] * 3
    # Thumb on the inner side.
    chains['thumb'] = [B(-sx * 0.028, -0.008, -0.030), B(-sx * 0.052, -0.016, -0.062),
                       B(-sx * 0.059, -0.028, -0.090), B(-sx * 0.058, -0.040, -0.112)]
    bones['thumb'] = ['w'] * 3
    hand = hands.Hand(B(0, 0, 0), B(0, 0, 0.03), chains, B(0, 1, 0), bones, unit=0.01, scale=0.76)
    skin = tuple(painted.lin(HOLT_SKIN))
    parts = hands.bare(hand, skin, tris=4600, boost=2.6)

    # Undersuit forearm with cuff and seams.
    profile = ((0.012, 0.031, 0.026), (0.05, 0.034, 0.029), (0.12, 0.043, 0.039), (0.22, 0.054, 0.050),
               (0.34, 0.058, 0.055))
    seg, rows = 30, 26

    def point(v, k, lift=0.0):
        z = lerp(profile[0][0], profile[-1][0], v)
        rx, ry = _profile(profile, z)
        t = 2 * math.pi * k / seg
        fold = 0.0014 * math.sin(z * 190 + 2 * math.sin(t * 2)) * math.exp(-((z - 0.07) / 0.045) ** 2)
        return B(math.cos(t) * (rx + fold + lift), math.sin(t) * (ry + fold + lift), z)

    verts = [point(i / (rows - 1), k) for i in range(rows) for k in range(seg)]
    faces = painted.grid_faces(rows, seg)
    q = faces[0]
    if (verts[q[1]] - verts[q[0]]).cross(verts[q[3]] - verts[q[0]]).dot(verts[q[0]] - B(0, 0, profile[0][0])) < 0:
        faces = [f[::-1] for f in faces]
    parts.append(Part(verts, faces, 'suit', 'w'))
    for k in (seg // 4, seg * 3 // 4, 0 if sx > 0 else seg // 2):
        parts.append(tube([point(i / 16, k, 0.0008) for i in range(17)], 0.0016, 'piping', 'w', segments=7))
    for v, radius, surf in ((0.0, 0.0042, 'panel'), (0.07, 0.0026, 'panel'), (0.11, 0.0014, 'piping')):
        pts = [point(v, k) for k in range(seg)]
        parts.append(tube(pts + pts[:1], radius, surf, 'w', segments=8, caps=False))
    return parts


def _profile(table, z):
    for a, b in zip(table, table[1:]):
        if z <= b[0]:
            t = (z - a[0]) / (b[0] - a[0])
            return lerp(a[1], b[1], t), lerp(a[2], b[2], t)
    return table[-1][1], table[-1][2]


# ---------------------------------------------------------------------------------------------
# Build
# ---------------------------------------------------------------------------------------------

def scratch_armature(names):
    """assemble() needs bones to make vertex groups; the file itself carries none."""
    data = bpy.data.armatures.new('rig')
    obj = bpy.data.objects.new('rig', data)
    bpy.context.scene.collection.objects.link(obj)
    soldiers.select_only(obj)
    bpy.ops.object.mode_set(mode='EDIT')
    for n in names:
        bone = data.edit_bones.new(n)
        bone.head, bone.tail = (0, 0, 0), (0, 0, 0.1)
    bpy.ops.object.mode_set(mode='OBJECT')
    return obj


def pieces(obj, name, size):
    """assemble, unwrap, bake and give `obj` its single material. Returns (high, low material)."""
    soldiers.triangulate(obj)
    soldiers.unwrap(obj)
    maps = soldiers.bake(obj, size)
    high = soldiers.export_material(name, maps, size)
    low = soldiers.export_material(f'{name}-low', maps, size // 2)
    return high, low


def set_material(obj, material):
    obj.data.materials.clear()
    obj.data.materials.append(material)
    obj.data.polygons.foreach_set('material_index', [0] * len(obj.data.polygons))


def weight_attributes(obj, joints):
    """Vertex groups -> _joints / _weights point attributes (top four, source joint order)."""
    index = {n: i for i, n in enumerate(joints)}
    names = [g.name for g in obj.vertex_groups]
    me = obj.data
    j_data = np.zeros((len(me.vertices), 4), np.float32)
    w_data = np.zeros((len(me.vertices), 4), np.float32)
    for v in me.vertices:
        top = sorted(((g.weight, index[names[g.group]]) for g in v.groups), reverse=True)[:4]
        total = sum(w for w, _ in top) or 1.0
        for k, (w, j) in enumerate(top):
            j_data[v.index, k] = j
            w_data[v.index, k] = w / total
    for key, data in (('_joints', j_data), ('_weights', w_data)):
        attr = me.attributes.new(key, 'FLOAT_COLOR', 'POINT')
        attr.data.foreach_set('color', data.ravel())
    obj.vertex_groups.clear()


def export(objects, path, extras=False):
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_animations=False, export_yup=True,
        export_image_format='WEBP', export_image_quality=88, export_tangents=False, export_attributes=True,
        export_extras=extras, export_apply=False, export_vertex_color='NONE',
    )
    pack(path)
    print(f'  wrote {os.path.basename(path)} {os.path.getsize(path) / 1024:.0f} KB', flush=True)


def tris_of(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def preview(obj, out_dir, name, views, lens=70):
    scene = bpy.context.scene
    scene.cycles.samples = 24
    scene.render.resolution_x, scene.render.resolution_y = 900, 700
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes['Background']
    bg.inputs[0].default_value = (0.32, 0.34, 0.37, 1)
    bg.inputs[1].default_value = 0.8
    for o in scene.collection.objects:
        o.hide_render = o.type == 'MESH' and o != obj
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.0
    sun.rotation_euler = (math.radians(35), math.radians(20), 0)
    scene.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.lens = lens
    cam.data.clip_start = 0.01
    scene.collection.objects.link(cam)
    scene.camera = cam
    for view, target, eye in views:
        t, e = Vector(target), Vector(eye)
        cam.location = e
        cam.rotation_euler = (t - e).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(out_dir, f'{name}-{view}.png')
        bpy.ops.render.render(write_still=True)


def build_arms(preview_dir):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    rig = load_rig()
    parts = []
    for s in ('L', 'R'):
        src = side_source(rig, s)
        hand = source_hand(rig, s)
        glove = hands.glove(hand, tris=7200, boost=2.0)
        parts += glove + sleeve(rig, s, src)
    # Centimetres, y up -> metres, Blender axes.
    for p in parts:
        weights = p.weights
        if callable(weights):
            p.weights = [weights(v) for v in p.verts]
        p.verts = [B(v.x, v.y, v.z) * 0.01 for v in p.verts]
    arm = scratch_armature(rig['joints'])
    obj = soldiers.assemble('fp', parts, arm, 'fp_arms')
    high_mat, low_mat = pieces(obj, 'fp-arms', 1024)
    low = soldiers.make_low(obj, None, low_mat, LOW_TRIS)
    set_material(obj, high_mat)
    for o in (obj, low):
        soldiers.strip_attributes(o)
        weight_attributes(o, rig['joints'])
        o['bones'] = json.dumps(rig['joints'])
    export([obj], os.path.join(OUT_DIR, 'fp_arms.glb'), extras=True)
    export([low], os.path.join(OUT_DIR, 'fp_arms_low.glb'), extras=True)
    print(f'RESULT fp_arms high={tris_of(obj)} low={tris_of(low)}', flush=True)
    if preview_dir:
        low.hide_render = True
        preview(obj, preview_dir, 'fp', (
            ('top', (0, -0.2, 0.0), (0.1, -0.5, 1.0)),
            ('lhand', (0.24, -0.34, 0.0), (0.5, -0.55, 0.35)),
            ('rhand', (-0.24, -0.34, 0.0), (-0.0, -0.35, 0.45)),
            ('palm', (0.24, -0.35, 0.0), (0.1, -0.6, -0.4)),
        ))


def build_intro(preview_dir):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    groups = {'HandL': intro_hand(-1), 'HandR': intro_hand(1)}
    parts = []
    for i, (key, group) in enumerate(groups.items()):
        for p in group:
            p.weights = 'w'
            p.verts = [v + Vector((i * 0.5, 0, 0)) for v in p.verts]  # apart while baking AO
            parts.append(p)
    arm = scratch_armature(['w', 'x'])
    for p in groups['HandR']:
        p.weights = 'x'
    obj = soldiers.assemble('fp', parts, arm, 'intro_hands')
    high_mat, _low = pieces(obj, 'intro-hands', 1024)
    set_material(obj, high_mat)
    soldiers.strip_attributes(obj)
    # Split back into two objects, each at its own wrist.
    right = obj.vertex_groups['x'].index
    member = [any(g.group == right for g in v.groups) for v in obj.data.vertices]
    out = []
    for key, want, offset in (('HandL', False, 0.0), ('HandR', True, 0.5)):
        copy = obj.copy()
        copy.data = obj.data.copy()
        copy.name = copy.data.name = key
        bpy.context.scene.collection.objects.link(copy)
        bm = bmesh.new()
        bm.from_mesh(copy.data)
        bm.verts.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if member[v.index] != want], context='VERTS')
        bmesh.ops.translate(bm, verts=bm.verts, vec=(-offset, 0, 0))
        bm.to_mesh(copy.data)
        bm.free()
        copy.vertex_groups.clear()
        out.append(copy)
    bpy.data.objects.remove(obj)
    export(out, os.path.join(OUT_DIR, 'intro_hands.glb'))
    print(f'RESULT intro_hands high={sum(tris_of(o) for o in out)}', flush=True)
    if preview_dir:
        out[1].hide_render = True
        preview(out[0], preview_dir, 'intro', (('top', (0, 0.02, 0), (0.12, -0.02, 0.42)),
                                               ('side', (0, 0.02, 0), (-0.4, 0.05, 0.12))), lens=55)


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    preview_dir = None
    if '--preview' in argv:
        preview_dir = argv[argv.index('--preview') + 1]
        os.makedirs(preview_dir, exist_ok=True)
    if '--intro-only' not in argv:
        build_arms(preview_dir)
    if '--arms-only' not in argv:
        build_intro(preview_dir)


if __name__ == '__main__':
    main()
