"""Generates the SECOND HAND soldier meshes (original art) as skinned GLBs.

Usage:
    blender -b --python tools/blender/soldiers.py -- [asf voss watch salvage holt] [--preview DIR]

Reads public/assets/models/enemy_soldier.glb for the skeleton, the body to fit armor around and the
skin weights. Writes public/assets/models/soldier_<variant>.glb and soldier_<variant>_low.glb. Each is
one mesh, one material, textures baked in Cycles (base colour, normal, occlusion/roughness/metalness,
emission). The files carry no animation: the game binds these meshes to the original skeleton by bone
name and keeps playing the original clips.
"""

import math
import os
import sys
import time

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)

import geo  # noqa: E402
import holt  # noqa: E402
import mhhead  # noqa: E402
import parts as P  # noqa: E402
import weapons  # noqa: E402
from pack_glb import pack  # noqa: E402

BASE_GLB = os.path.join(ROOT, 'public/assets/models/enemy_soldier.glb')
OUT_DIR = os.path.join(ROOT, 'public/assets/models')
CLIP_IDLE = 'CharacterArmature|Idle_Gun_CharacterArmature'
CLIP_POINT = 'CharacterArmature|Idle_Gun_Pointing_CharacterArmature'
GAME_HEIGHT = 1.8
WEAPON_GRIP_OFFSET = (0.0, -0.01, 0.06)  # game metres, mirrors soldierModel.js
LOW_TRIS = 4800
# Variants with a bare head get a second square of atlas for it, to the right of the body's.
HEAD_VARIANTS = ('voss', 'watch', 'salvage', 'holt')
LOW_BODY_TRIS, LOW_SKIN_TRIS, LOW_EYE_TRIS = 4200, 2200, 260


def hexrgb(h):
    """sRGB hex -> linear RGB."""
    h = h.lstrip('#')
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return tuple(out)


# surface name -> (colour, roughness, metalness, bump kind, wear amount, emission colour or None)
COMMON = {
    'strap': ('#1b1c1d', 0.82, 0.0, 'weave', 0.1, None),
    'rubber': ('#131416', 0.7, 0.0, 'grain', 0.12, None),
    'gunmetal': ('#2b3037', 0.4, 0.85, 'metal', 0.45, None),
    'metal': ('#8d949c', 0.33, 1.0, 'metal', 0.3, None),
    'gunfurn': ('#20242a', 0.55, 0.25, 'grain', 0.3, None),
    'brass': ('#c49a46', 0.3, 1.0, 'metal', 0.25, None),
    # Colour and roughness come from the 'paint' vertex attribute (faces, eyes, bare skin).
    'painted': ('#ffffff', 0.55, 0.0, 'pores', 0.0, None),
    'wood': ('#5b3a22', 0.55, 0.0, 'wood', 0.3, None),
}

PALETTES = {
    # Cold gunmetal blue, rust red accent, pale blue optics.
    'asf': {
        'cloth': ('#343b41', 0.93, 0.0, 'weave', 0.12, None),
        'webbing': ('#272c30', 0.9, 0.0, 'weave', 0.2, None),
        'plate': ('#49535c', 0.66, 0.12, 'plate', 0.45, None),
        'helmet': ('#414b54', 0.62, 0.1, 'plate', 0.4, None),
        'leather': ('#1d2025', 0.62, 0.0, 'leather', 0.2, None),
        'boot': ('#1a1c1f', 0.6, 0.0, 'leather', 0.3, None),
        'accent': ('#8a4232', 0.65, 0.05, 'plate', 0.4, None),
        'visor': ('#0a1824', 0.06, 0.9, None, 0.0, None),
        'glow': ('#7fc6ea', 0.3, 0.0, None, 0.0, '#5fb6e6'),
    },
    'voss': {
        'cloth': ('#141519', 0.85, 0.0, 'weave', 0.05, None),
        'coat': ('#1b1c23', 0.78, 0.0, 'wool', 0.1, None),
        'lining': ('#641420', 0.55, 0.05, 'weave', 0.1, None),
        'leather': ('#0e0e10', 0.42, 0.0, 'leather', 0.15, None),
        'boot': ('#0c0c0e', 0.3, 0.05, 'leather', 0.2, None),
        'gloss': ('#101014', 0.2, 0.2, 'leather', 0.15, None),
        'plate': ('#1f2025', 0.55, 0.2, 'plate', 0.3, None),
        'accent': ('#8c1522', 0.55, 0.05, 'wool', 0.1, None),
        'visor': ('#111418', 0.08, 0.9, None, 0.0, None),
        'glow': ('#c0303c', 0.4, 0.0, None, 0.0, '#40060a'),
    },
    # Harbour teal and cream canvas with brass: the city the ASF sealed over.
    'watch': {
        'cloth': ('#35464a', 0.93, 0.0, 'weave', 0.12, None),
        'webbing': ('#75684b', 0.92, 0.0, 'weave', 0.22, None),
        'plate': ('#8f886f', 0.68, 0.05, 'plate', 0.45, None),
        'helmet': ('#2c4c4c', 0.62, 0.08, 'plate', 0.4, None),
        'coat': ('#17484f', 0.82, 0.0, 'wool', 0.1, None),
        'leather': ('#5a3820', 0.55, 0.0, 'leather', 0.3, None),
        'boot': ('#3a2417', 0.5, 0.0, 'leather', 0.35, None),
        'accent': ('#9c7d42', 0.45, 0.7, 'metal', 0.25, None),
        'visor': ('#123038', 0.08, 0.9, None, 0.0, None),
        'gunfurn': ('#5b3a22', 0.5, 0.0, 'wood', 0.3, None),
        'glow': ('#ffd58a', 0.3, 0.0, None, 0.0, '#ffae45'),
    },
    'salvage': {
        'cloth': ('#5c583c', 0.94, 0.0, 'weave', 0.2, None),
        'webbing': ('#54402a', 0.9, 0.0, 'weave', 0.3, None),
        'patch': ('#8a7a55', 0.9, 0.0, 'weave', 0.35, None),
        'hood': ('#4a3a2c', 0.93, 0.0, 'weave', 0.2, None),
        'scarf': ('#8a4a2c', 0.9, 0.0, 'weave', 0.2, None),
        'plate': ('#5e4c3c', 0.72, 0.18, 'plate', 0.7, None),
        'leather': ('#4a2f1d', 0.65, 0.0, 'leather', 0.45, None),
        'boot': ('#35261a', 0.68, 0.0, 'leather', 0.45, None),
        'accent': ('#97622f', 0.7, 0.1, 'plate', 0.5, None),
        'visor': ('#3a2414', 0.1, 0.8, None, 0.0, None),
        'glow': ('#ffb25c', 0.2, 0.3, None, 0.0, '#c96a18'),
    },
    # Holt out of stasis: a form fitting undersuit, teal wrist band, no armour.
    'holt': holt.PALETTE,
}


# ---------------------------------------------------------------------------------------------
# Base asset
# ---------------------------------------------------------------------------------------------

class Ctx:
    pass


def load_base():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=BASE_GLB)
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    meshes = {o.name: o for o in bpy.data.objects if o.type == 'MESH' and o.name.startswith('Swat_')}
    for o in [o for o in bpy.data.objects if o.type == 'MESH' and o.name not in meshes]:
        bpy.data.objects.remove(o)
    if arm.animation_data:
        for track in arm.animation_data.nla_tracks:
            track.mute = True
        arm.animation_data.action = None
    arm.data.pose_position = 'REST'
    bpy.context.view_layer.update()
    return arm, meshes


def pose(arm, action_name):
    arm.data.pose_position = 'POSE'
    arm.animation_data_create()
    action = bpy.data.actions[action_name]
    arm.animation_data.action = action
    if getattr(action, 'slots', None):
        arm.animation_data.action_slot = action.slots[0]
    bpy.context.scene.frame_set(0)
    bpy.context.view_layer.update()


def unpose(arm):
    arm.animation_data.action = None
    for b in arm.pose.bones:
        b.matrix_basis = Matrix.Identity(4)
    arm.data.pose_position = 'REST'
    bpy.context.view_layer.update()


def game_scale(arm, meshes):
    """Template scale used by the runtime: 1.8 m over the Idle_Gun height."""
    pose(arm, CLIP_IDLE)
    dg = bpy.context.evaluated_depsgraph_get()
    lo, hi = 1e9, -1e9
    for o in meshes.values():
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        for v in me.vertices:
            z = (ev.matrix_world @ v.co).z
            lo, hi = min(lo, z), max(hi, z)
        ev.to_mesh_clear()
    unpose(arm)
    return GAME_HEIGHT / (hi - lo)


def extract(obj):
    """World space verts, faces, per face material name, per vertex weights."""
    names = {g.index: g.name for g in obj.vertex_groups}
    verts = [obj.matrix_world @ v.co for v in obj.data.vertices]
    weights = []
    for v in obj.data.vertices:
        w = {names[g.group]: g.weight for g in v.groups if g.weight > 1e-4}
        total = sum(w.values()) or 1.0
        weights.append({k: x / total for k, x in w.items()})
    faces = [list(p.vertices) for p in obj.data.polygons]
    mats = [obj.data.materials[p.material_index].name for p in obj.data.polygons]
    return verts, faces, mats, weights


ARM_PREFIX = ('Shoulder', 'UpperArm', 'LowerArm', 'Wrist', 'Index', 'Middle', 'Ring', 'Pinky', 'Thumb')
HAND_PREFIX = ('Wrist', 'Index', 'Middle', 'Ring', 'Pinky', 'Thumb')


def dominant(w):
    return max(w, key=w.get) if w else 'Body'


def build_sources(meshes):
    ctx = Ctx()
    data = {n: extract(o) for n, o in meshes.items()}
    body_v, body_f, _, body_w = data['Swat_Body']
    legs_v, legs_f, _, legs_w = data['Swat_Legs']

    def region(verts, faces, weights, keep):
        sel = [f for f in faces if all(keep(dominant(weights[i]), verts[i]) for i in f)]
        used = sorted({i for f in sel for i in f})
        remap = {i: k for k, i in enumerate(used)}
        return geo.Source([verts[i] for i in used], [[remap[i] for i in f] for f in sel],
                          [weights[i] for i in used])

    is_arm = lambda b: b.startswith(('UpperArm', 'LowerArm') + HAND_PREFIX)
    ctx.torso = region(body_v, body_f, body_w, lambda b, v: not is_arm(b))
    off = len(legs_v)
    both_v = legs_v + body_v
    both_f = legs_f + [[i + off for i in f] for f in body_f]
    both_w = legs_w + body_w
    ctx.hips = region(both_v, both_f, both_w, lambda b, v: not is_arm(b) and 0.8 < v.z < 1.2)
    ctx.arm = {s: region(body_v, body_f, body_w,
                         lambda b, v, sx=sx: v.x * sx > 0.09) for s, sx in (('L', 1), ('R', -1))}
    ctx.leg = {s: region(legs_v, legs_f, legs_w,
                         lambda b, v, sx=sx: v.x * sx > 0.0) for s, sx in (('L', 1), ('R', -1))}
    return ctx


def subdivided(obj, levels=1):
    """Smoothed copy of an original part: (verts, faces, material names, weights)."""
    dup = obj.copy()
    dup.data = obj.data.copy()
    bpy.context.scene.collection.objects.link(dup)
    bm = bmesh.new()
    bm.from_mesh(dup.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bm.to_mesh(dup.data)
    bm.free()
    for m in list(dup.modifiers):
        dup.modifiers.remove(m)
    mod = dup.modifiers.new('sub', 'SUBSURF')
    mod.levels = levels
    mod.render_levels = levels
    dec = dup.modifiers.new('dec', 'DECIMATE')  # most of it sits under armor
    dec.ratio = 0.42
    dg = bpy.context.evaluated_depsgraph_get()
    ev = dup.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev, depsgraph=dg)
    dup.data = me
    dup.modifiers.clear()
    out = extract(dup)
    normals = [(dup.matrix_world.to_3x3() @ n.vector).normalized() for n in me.vertex_normals]
    bpy.data.objects.remove(dup)
    return out + (normals,)


def under_suit(meshes, cloth='cloth', glove='leather'):
    """The original body and legs, smoothed, with cloth folds; hands become gloves."""
    out = []
    for name in ('Swat_Body', 'Swat_Legs'):
        verts, faces, mats, weights, normals = subdivided(meshes[name])
        for i, v in enumerate(verts):
            bone = dominant(weights[i])
            if bone.startswith(HAND_PREFIX):
                continue
            # Folds bunch at elbows, knees, waist and groin.
            joint = max(math.exp(-((abs(v.x) - 0.33) / 0.06) ** 2) if v.z > 1.3 else 0.0,
                        math.exp(-((v.z - 0.53) / 0.08) ** 2),
                        math.exp(-((v.z - 0.96) / 0.07) ** 2),
                        math.exp(-((v.z - 0.3) / 0.05) ** 2))
            fold = math.sin(v.z * 150 + geo.fbm(v, 14) * 5) if v.z < 1.3 else math.sin(v.x * 170 + geo.fbm(v, 14) * 5)
            verts[i] = v + normals[i] * (0.0045 * joint * fold + 0.004 * geo.fbm(v, 11))
        groups = {}
        for f in faces:
            hand = all(dominant(weights[i]).startswith(HAND_PREFIX) for i in f)
            groups.setdefault(glove if hand else cloth, []).append(f)
        for surface, sel in groups.items():
            used = sorted({i for f in sel for i in f})
            remap = {i: k for k, i in enumerate(used)}
            out.append(geo.Part([verts[i] for i in used], [[remap[i] for i in f] for f in sel], surface,
                                [weights[i] for i in used]))
    return out


# ---------------------------------------------------------------------------------------------
# Variants
# ---------------------------------------------------------------------------------------------

def outfit(variant, ctx, meshes, arm):
    if variant == 'holt':
        return holt.outfit(ctx, meshes, arm), []
    out = under_suit(meshes, glove='leather')
    if variant == 'asf':
        out += P.neck()
        out += P.helmet() + P.visor_mask()
        out += P.vest(ctx) + P.belt(ctx)
        out += P.shoulders(ctx) + P.arms(ctx) + P.legs(ctx)
        out += P.gloves(ctx) + P.boots(ctx)
        out += P.armor_extras(ctx)
        # Sealing Force mark on the chest plate and left shoulder; collar guard.
        pt, n = P.on(ctx.torso, 1.345, 22, 0.066)
        out += P.insignia(pt, n, 0.033, 'accent', 'Chest')
        out += P.insignia(Vector((0.205, -0.06, 1.512)), (0.25, 0, 1), 0.026, 'accent', 'UpperArmL')
        gun = weapons.carbine()
    elif variant == 'voss':
        out += mhhead.head('voss') + P.peaked_cap()
        out += P.long_coat(ctx)
        out += P.gloves(ctx, plates='gloss') + P.boots(ctx, cap='gloss')
        gun = weapons.pistol()
    elif variant == 'watch':
        out += P.neck()[1:]  # collar ring only, the head brings its own neck
        out += mhhead.head('watch') + P.helmet(antenna=False, crest=True)
        out += P.vest(ctx, heavy=False) + P.belt(ctx, buckle='brass')
        pt = (0, -0.045)
        out += [geo.shell(ctx.torso, (0, -0.045, 1.22), (0, -0.045, 1.43), P.FRONT, -52, 52, offset=0.036,
                          thick=0.022, surface='plate', nu=18, nv=8, groove_u=(0.5,), bevel=0.008, smooth=8,
                          bulge=0.014, weights='Chest', boost=1.6,
                          edge=lambda u: (0.2 * (abs(u - 0.5) * 2) ** 2, 1 - 0.22 * (abs(u - 0.5) * 2) ** 2))]
        out += P.shoulders(ctx, layers=1) + P.arms(ctx) + P.legs(ctx, thigh=False)
        out += P.gloves(ctx, plates='leather') + P.boots(ctx, cap='leather')
        out += P.watch_extras(ctx) + P.armor_extras(ctx, back=False)
        gun = weapons.carbine(furniture='gunfurn', accent='brass', glow=False)
    else:
        out += P.neck('hood')[1:]
        out += P.hood_and_goggles(ctx)
        out += P.salvage_gear(ctx) + P.belt(ctx)
        out += P.armor_extras(ctx, back=False, sides=False)
        out += P.legs(ctx, thigh=False, shin=False, holster=False)
        out += P.gloves(ctx, plates='strap') + P.boots(ctx, cap='plate')
        gun = weapons.salvage_gun()
    return out, gun


def mount_weapon(arm, gun, scale):
    """Moves weapon parts from mount space into the bind pose via the pointing pose of WristR."""
    pose(arm, CLIP_POINT)
    pb = arm.pose.bones['Wrist.R']
    posed = arm.matrix_world @ pb.matrix
    rest = arm.matrix_world @ pb.bone.matrix_local
    wrist = posed.translation.copy()
    unpose(arm)
    gx, gy, gz = WEAPON_GRIP_OFFSET
    origin = wrist + Vector((gx, -gz, gy)) / scale
    to_bind = rest @ posed.inverted() @ Matrix.Translation(origin) @ Matrix.Scale(1 / scale, 4)
    for part in gun:
        part.verts = [to_bind @ v for v in part.verts]
        part.weights = 'WristR'
    return gun


# ---------------------------------------------------------------------------------------------
# Materials, UVs, baking
# ---------------------------------------------------------------------------------------------

def surface_material(name, spec):
    color, rough, metal, bump, wear, emit = spec
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    new = nt.nodes.new
    link = nt.links.new

    def val(socket, v):
        socket.default_value = v

    def math_(op, a, b=None, clamp=False):
        n = new('ShaderNodeMath')
        n.operation = op
        n.use_clamp = clamp
        for sock, x in zip(n.inputs, (a, b)):
            if x is None:
                continue
            if isinstance(x, (int, float)):
                sock.default_value = x
            else:
                link(x, sock)
        return n.outputs[0]

    def mix(fac, a, b, mode='MIX'):
        n = new('ShaderNodeMix')
        n.data_type = 'RGBA'
        n.blend_type = mode
        for sock, x in ((n.inputs[0], fac), (n.inputs[6], a), (n.inputs[7], b)):
            if isinstance(x, (int, float)):
                sock.default_value = x
            elif isinstance(x, tuple):
                sock.default_value = (*x, 1.0)
            else:
                link(x, sock)
        return n.outputs[2]

    pos = new('ShaderNodeNewGeometry').outputs['Position']

    def noise(scale, detail=3.0, stretch=None):
        n = new('ShaderNodeTexNoise')
        val(n.inputs['Scale'], scale)
        val(n.inputs['Detail'], detail)
        if stretch:
            m = new('ShaderNodeMapping')
            val(m.inputs['Scale'], stretch)
            link(pos, m.inputs['Vector'])
            link(m.outputs[0], n.inputs['Vector'])
        else:
            link(pos, n.inputs['Vector'])
        return n.outputs['Fac']

    def ramp(x, lo, hi):
        n = new('ShaderNodeMapRange')
        n.clamp = True
        link(x, n.inputs['Value'])
        val(n.inputs['From Min'], lo)
        val(n.inputs['From Max'], hi)
        return n.outputs[0]

    def wave(scale, direction):
        n = new('ShaderNodeTexWave')
        n.bands_direction = direction
        val(n.inputs['Scale'], scale)
        val(n.inputs['Distortion'], 0.6)
        link(pos, n.inputs['Vector'])
        return n.outputs['Fac']

    # Edge mask from the bevel node: where the rounded normal disagrees with the face normal.
    bevel = new('ShaderNodeBevel')
    bevel.samples = 8
    val(bevel.inputs['Radius'], 0.006)
    true_n = new('ShaderNodeNewGeometry').outputs['True Normal']
    dot = new('ShaderNodeVectorMath')
    dot.operation = 'DOT_PRODUCT'
    link(bevel.outputs[0], dot.inputs[0])
    link(true_n, dot.inputs[1])
    edge = ramp(math_('SUBTRACT', 1.0, dot.outputs['Value']), 0.004, 0.09)
    edge = math_('MULTIPLY', edge, ramp(noise(55, 4), 0.38, 0.66))

    base = hexrgb(color)
    bare = hexrgb('#aeb4bb') if metal > 0.15 else tuple(min(1.0, c * 2.2 + 0.03) for c in base)
    col = mix(ramp(noise(7, 4), 0.3, 0.72), tuple(c * 0.74 for c in base),
              tuple(min(1.0, c * 1.18) for c in base))
    if wear:
        # Grime low down, chips and scuffs, bright worn edges.
        col = mix(math_('MULTIPLY', ramp(noise(16, 6), 0.55, 0.68), 0.6 * wear), col,
                  tuple(c * 0.4 for c in base))
        col = mix(math_('MULTIPLY', edge, min(1.0, wear * 1.2)), col, bare)
        chips = math_('MULTIPLY', ramp(noise(75, 5), 0.66, 0.69), ramp(noise(9), 0.5, 0.65))
        col = mix(math_('MULTIPLY', chips, wear * 0.8), col, bare)
        z = new('ShaderNodeSeparateXYZ')
        link(pos, z.inputs[0])
        low = math_('SUBTRACT', 1.0, ramp(z.outputs['Z'], 0.02, 0.55))
        col = mix(math_('MULTIPLY', math_('MULTIPLY', low, ramp(noise(22, 5), 0.35, 0.7)), 0.55), col,
                  hexrgb('#4a4034'))
    if bump == 'wood':
        col = mix(ramp(noise(30, 3, (6, 0.5, 6)), 0.4, 0.65), col, tuple(c * 0.45 for c in base))

    if name.endswith('cloth'):
        # Three tone camouflage blotches and broad fold shading.
        col = mix(ramp(noise(9, 2), 0.5, 0.53), col, tuple(c * 0.55 for c in base))
        col = mix(ramp(noise(13, 3, (1.3, 1.3, 0.8)), 0.57, 0.6), col,
                  (min(1.0, base[0] * 1.9), min(1.0, base[1] * 1.7), base[2] * 1.3))
        col = mix(math_('MULTIPLY', ramp(noise(6, 2, (1, 1, 4)), 0.5, 0.7), 0.35), col,
                  tuple(c * 0.4 for c in base))

    paint = None
    if name.endswith('-painted'):
        paint = new('ShaderNodeAttribute')
        paint.attribute_name = 'paint'
        col = mix(ramp(noise(420, 3), 0.35, 0.68), paint.outputs['Color'],
                  mix(1.0, paint.outputs['Color'], (0.86, 0.82, 0.8), 'MULTIPLY'))

    rough_out = math_('ADD', rough, math_('MULTIPLY', math_('SUBTRACT', noise(30, 4), 0.5), 0.22 if wear else 0.0),
                      clamp=True)
    if paint:
        rough_out = math_('ADD', paint.outputs['Alpha'], math_('MULTIPLY', math_('SUBTRACT', noise(150, 2), 0.5), 0.08),
                          clamp=True)
    if wear and metal > 0.1:
        rough_out = math_('SUBTRACT', rough_out, math_('MULTIPLY', edge, 0.15), clamp=True)

    height, strength, dist = None, 1.0, 0.001
    if bump == 'weave':
        height = math_('ADD', math_('MULTIPLY', wave(95, 'X'), wave(95, 'Z')), math_('MULTIPLY', noise(20), 1.6))
        if name.endswith('cloth'):  # creases under the weave
            height = math_('ADD', height, math_('MULTIPLY', noise(13, 3, (1, 1, 3.5)), 7.0))
        dist = 0.0016
    elif bump == 'wool':
        height = math_('ADD', noise(220, 2), math_('MULTIPLY', noise(14), 2.5))
        dist = 0.0014
    elif bump == 'plate':
        height = math_('ADD', math_('MULTIPLY', noise(160, 3), 0.25),
                       math_('MULTIPLY', ramp(noise(45, 2, (1, 1, 7)), 0.62, 0.66), -0.7))
        dist = 0.0012
    elif bump == 'leather':
        v = new('ShaderNodeTexVoronoi')
        v.feature = 'DISTANCE_TO_EDGE'
        val(v.inputs['Scale'], 190)
        link(pos, v.inputs['Vector'])
        height = math_('ADD', ramp(v.outputs['Distance'], 0.0, 0.2), math_('MULTIPLY', noise(18), 2.0))
        dist = 0.0009
    elif bump == 'metal':
        height = noise(120, 3, (1, 5, 1))
        dist = 0.0004
    elif bump == 'grain':
        height = noise(240, 2)
        dist = 0.0007
    elif bump == 'pores':
        # Faint: eyes and lids share this surface.
        height = noise(330, 2)
        dist = 0.00012
    elif bump == 'wood':
        height = noise(60, 3, (6, 0.5, 6))
        dist = 0.0008

    normal = bevel.outputs[0]
    if height is not None:
        b = new('ShaderNodeBump')
        val(b.inputs['Strength'], strength)
        val(b.inputs['Distance'], dist)
        link(height, b.inputs['Height'])
        link(bevel.outputs[0], b.inputs['Normal'])
        normal = b.outputs[0]

    bsdf = new('ShaderNodeBsdfDiffuse')
    link(normal, bsdf.inputs['Normal'])
    emis = new('ShaderNodeEmission')
    out = new('ShaderNodeOutputMaterial')
    metal_node = new('ShaderNodeValue')
    metal_node.outputs[0].default_value = metal
    emit_node = new('ShaderNodeRGB')
    emit_node.outputs[0].default_value = (*(hexrgb(emit) if emit else (0, 0, 0)), 1)
    mat['_bake'] = True
    # Sockets for the bake passes, looked up by node name.
    for key, sock in (('albedo', col), ('rough', rough_out), ('metal', metal_node.outputs[0]),
                      ('emit', emit_node.outputs[0]), ('alpha', None)):
        r = new('NodeReroute')
        r.name = key
        if sock is None:  # opaque: alpha 1
            one = new('ShaderNodeValue')
            one.outputs[0].default_value = 1.0
            sock = one.outputs[0]
        link(sock, r.inputs[0])
    bsdf.name = 'bsdf'
    emis.name = 'emis'
    out.name = 'out'
    return mat


def texture_material(name, tex):
    """A head surface: colour, roughness, bump and alpha from images in the 'mh' UV layer."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    new, link = nt.nodes.new, nt.links.new
    uv = new('ShaderNodeUVMap')
    uv.uv_map = 'mh'

    def image(img):
        n = new('ShaderNodeTexImage')
        n.image = img
        n.extension = 'EXTEND'
        link(uv.outputs[0], n.inputs['Vector'])
        return n

    def value(v):
        n = new('ShaderNodeValue')
        n.outputs[0].default_value = v
        return n.outputs[0]

    def rgb(v):
        n = new('ShaderNodeRGB')
        n.outputs[0].default_value = (v, v, v, 1)
        return n.outputs[0]

    color = image(tex['color']) if tex['color'] else None
    rough = tex['rough']
    normal = new('ShaderNodeNewGeometry').outputs['Normal']
    if 'height' in tex:
        bump = new('ShaderNodeBump')
        bump.inputs['Distance'].default_value = tex['bump']
        link(image(tex['height']).outputs['Color'], bump.inputs['Height'])
        normal = bump.outputs[0]
    bsdf = new('ShaderNodeBsdfDiffuse')
    link(normal, bsdf.inputs['Normal'])
    emis = new('ShaderNodeEmission')
    out = new('ShaderNodeOutputMaterial')
    sockets = (('albedo', color.outputs['Color'] if color else rgb(0)),
               ('rough', image(rough).outputs['Color'] if hasattr(rough, 'pixels') else value(rough)),
               ('metal', value(0.0)), ('emit', rgb(0)),
               ('alpha', color.outputs['Alpha'] if tex.get('alpha') else value(1.0)))
    for key, sock in sockets:
        r = new('NodeReroute')
        r.name = key
        link(sock, r.inputs[0])
    bsdf.name, emis.name, out.name = 'bsdf', 'emis', 'out'
    return mat


def cornea_material():
    """Clear film over the iris. The game draws it additively, so only its reflections show."""
    mat = bpy.data.materials.new('soldier-cornea')
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (0, 0, 0, 1)
    bsdf.inputs['Roughness'].default_value = 0.04
    mat.use_backface_culling = True
    return mat


def assemble(variant, part_list, arm, name):
    """Joins parts into one skinned object with material slots per surface and face tags."""
    palette = {**COMMON, **PALETTES[variant]}
    surfaces = sorted({x for p in part_list for x in getattr(p, 'face_surfaces', [p.surface])})
    verts, faces, fmat, fdetail, fboost, weights, paint = [], [], [], [], [], [], []
    fkind, atlas_uv, image_uv = [], [], []
    for p in part_list:
        off = len(verts)
        verts += p.verts
        weights += p.vertex_weights()
        paint += getattr(p, 'paint', None) or [(1.0, 1.0, 1.0, 0.55)] * len(p.verts)
        for k, f in enumerate(p.faces):
            faces.append([i + off for i in f])
            own = getattr(p, 'face_surfaces', None)
            fmat.append(surfaces.index(own[k] if own else p.surface))
            fdetail.append(int(p.detail))
            fboost.append(p.boost)
            fkind.append(getattr(p, 'kind', mhhead.BODY))
            zero = [(0.0, 0.0)] * len(f)
            atlas_uv += p.auv[k] if hasattr(p, 'auv') else zero
            image_uv += p.muv[k] if hasattr(p, 'muv') else zero
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    for s in surfaces:
        me.materials.append(texture_material(f'{variant}-{s}', mhhead.IMAGES[s]) if s.startswith('mh')
                            else surface_material(f'{variant}-{s}', palette[s]))
    me.polygons.foreach_set('material_index', fmat)
    textured = any(hasattr(p, 'auv') for p in part_list)
    for layer, data in (('UVMap', atlas_uv), ('mh', image_uv)) if textured else ():
        me.uv_layers.new(name=layer, do_init=False).data.foreach_set('uv', np.array(data, np.float32).ravel())
    for key, kind, data in (('detail', 'INT', fdetail), ('boost', 'FLOAT', fboost), ('kind', 'INT', fkind)):
        attr = me.attributes.new(key, kind, 'FACE')
        attr.data.foreach_set('value', data)
    attr = me.attributes.new('paint', 'FLOAT_COLOR', 'POINT')
    attr.data.foreach_set('color', np.array(paint, np.float32).ravel())
    me.polygons.foreach_set('use_smooth', [True] * len(faces))
    me.validate(clean_customdata=False)
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)

    bone_names = {b.name.replace('.', ''): b.name for b in arm.data.bones}
    groups = {}
    for i, w in enumerate(weights):
        top = sorted(((k, v) for k, v in w.items() if v > 0.005), key=lambda kv: -kv[1])[:4]
        total = sum(v for _, v in top)
        if not total:
            raise RuntimeError(f'{variant}: unweighted vertex {i} at {verts[i]}')
        for k, v in top:
            real = k if k in arm.data.bones else bone_names[k]
            g = groups.get(real) or groups.setdefault(real, obj.vertex_groups.new(name=real))
            g.add([i], v / total, 'REPLACE')
    return obj


def select_only(obj):
    for o in bpy.context.selected_objects:
        o.select_set(False)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def triangulate(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()


def face_values(me, key, dtype):
    out = np.zeros(len(me.polygons), dtype)
    me.attributes[key].data.foreach_get('value', out)
    return out


def unwrap(obj, head=False):
    me = obj.data
    if 'UVMap' not in me.uv_layers:
        me.uv_layers.new(name='UVMap')
    me.uv_layers.active = me.uv_layers['UVMap']
    kind = face_values(me, 'kind', np.int32)
    head_uv = [[tuple(me.uv_layers['UVMap'].data[li].uv) for li in p.loop_indices] if kind[p.index] else None
               for p in me.polygons]
    select_only(obj)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_mode(type='FACE')
    bpy.ops.mesh.select_all(action='DESELECT')
    bpy.ops.object.mode_set(mode='OBJECT')
    me.polygons.foreach_set('select', kind == mhhead.BODY)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.0, area_weight=0.0)
    bpy.ops.object.mode_set(mode='OBJECT')
    me = obj.data
    boost = face_values(me, 'boost', np.float32)
    uv = me.uv_layers['UVMap'].data
    for poly, b in zip(me.polygons, boost):
        if b != 1.0 and kind[poly.index] == mhhead.BODY:
            for li in poly.loop_indices:
                uv[li].uv *= float(b)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, margin_method='FRACTION', margin=0.0016,
                            shape_method='CONCAVE')
    bpy.ops.object.mode_set(mode='OBJECT')
    if head:
        uv = obj.data.uv_layers['UVMap'].data
        for poly in obj.data.polygons:
            for k, li in enumerate(poly.loop_indices):
                if kind[poly.index]:
                    u, v = head_uv[poly.index][k]
                    uv[li].uv = (0.5 + 0.5 * u, v)
                else:
                    uv[li].uv.x *= 0.5


def hide_from_ao(obj, hidden):
    """Moves hair cards and corneas far away (or back): they must not shade the skin and eyes."""
    me = obj.data
    kind = face_values(me, 'kind', np.int32)
    moved = {}
    for poly in me.polygons:
        if kind[poly.index] in (mhhead.CARD, mhhead.CORNEA):
            for i in poly.vertices:
                moved[i] = kind[poly.index]
    for i, k in moved.items():
        me.vertices[i].co.z += (10.0 + float(k)) * (1 if hidden else -1) / obj.scale.z
    me.update()


def bake(obj, width, height=None):
    """Returns {name: float array (height, width, 4)} for albedo, normal, ao, rough, metal, emit and,
    with a head in the atlas, alpha."""
    height = height or width
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.render.bake.margin = 6
    scene.render.bake.margin_type = 'EXTEND'
    scene.world = scene.world or bpy.data.worlds.new('w')
    scene.world.light_settings.distance = 0.09
    select_only(obj)
    out = {}
    passes = (('albedo', 'EMIT', 3, True), ('rough', 'EMIT', 2, False), ('metal', 'EMIT', 2, False),
              ('emit', 'EMIT', 2, True), ('normal', 'NORMAL', 12, False), ('ao', 'AO', 48, False))
    if width != height:
        passes += (('alpha', 'EMIT', 4, False),)
    for key, kind, samples, srgb in passes:
        img = bpy.data.images.new(f'bake-{key}', width, height, alpha=False, float_buffer=False)
        img.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
        for mat in obj.data.materials:
            nt = mat.node_tree
            tex = nt.nodes.get('target') or nt.nodes.new('ShaderNodeTexImage')
            tex.name = 'target'
            tex.image = img
            nt.nodes.active = tex
            out_node, emis, bsdf = nt.nodes['out'], nt.nodes['emis'], nt.nodes['bsdf']
            if kind == 'EMIT':
                nt.links.new(nt.nodes[key].outputs[0], emis.inputs['Color'])
                nt.links.new(emis.outputs[0], out_node.inputs['Surface'])
            else:
                nt.links.new(bsdf.outputs[0], out_node.inputs['Surface'])
        scene.cycles.samples = samples
        t = time.time()
        if key == 'ao':
            hide_from_ao(obj, True)
        bpy.ops.object.bake(type=kind)
        if key == 'ao':
            hide_from_ao(obj, False)
        buf = np.empty(width * height * 4, np.float32)
        img.pixels.foreach_get(buf)
        out[key] = buf.reshape(height, width, 4).copy()
        bpy.data.images.remove(img)
        print(f'  baked {key} in {time.time() - t:.1f}s', flush=True)
    return out


def make_image(name, data, srgb, width, height, alpha=False):
    src_h, src_w = data.shape[:2]
    if (src_w, src_h) != (width, height):
        data = data.reshape(height, src_h // height, width, src_w // width, 4).mean(axis=(1, 3))
    img = bpy.data.images.new(name, width, height, alpha=alpha)
    img.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
    data = np.ascontiguousarray(data, np.float32)
    if not alpha:
        data[..., 3] = 1.0
    img.pixels.foreach_set(data.ravel())
    img.pack()
    return img


def export_material(name, maps, size, low=False):
    """`size` is the atlas height; an atlas holding a head is twice as wide."""
    head = 'alpha' in maps
    width = size * 2 if head else size
    orm = maps['ao'].copy()
    orm[..., 0] = np.clip(maps['ao'][..., 0] * 0.9 + 0.1, 0, 1)
    orm[..., 1] = maps['rough'][..., 0]
    orm[..., 2] = maps['metal'][..., 0]
    albedo = maps['albedo'].copy()
    ao = maps['ao'][..., :1]
    shade = np.repeat(0.62 + 0.38 * ao, 3, axis=2)  # cavity shading survives direct light
    if head:
        # Skin cavities darken toward a warm red, as light scattered under the surface would.
        half = albedo.shape[1] // 2
        shade[:, half:] = np.array((0.80, 0.68, 0.65)) + ao[:, half:] * np.array((0.20, 0.32, 0.35))
    albedo[..., :3] *= shade
    if head:
        # Half size mips thin the hairs out, so the Low atlas gets a little more coverage.
        albedo[..., 3] = np.clip(maps['alpha'][..., 0] * (1.35 if low else 1.0), 0, 1)
    images = {
        'base': make_image(f'{name}-base', albedo, True, width, size, alpha=head),
        'orm': make_image(f'{name}-orm', orm, False, width, size),
        'normal': make_image(f'{name}-normal', maps['normal'].copy(), False, width, size),
        'emit': make_image(f'{name}-emit', maps['emit'].copy(), True, width // 4, size // 4),
    }
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']

    def tex(img):
        n = nt.nodes.new('ShaderNodeTexImage')
        n.image = img
        return n

    base = tex(images['base'])
    nt.links.new(base.outputs['Color'], bsdf.inputs['Base Color'])
    if head:
        nt.links.new(base.outputs['Alpha'], bsdf.inputs['Alpha'])
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(tex(images['orm']).outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])
    nt.links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])
    group = bpy.data.node_groups.get('glTF Material Output')
    if not group:
        group = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        group.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    gn = nt.nodes.new('ShaderNodeGroup')
    gn.node_tree = group
    nt.links.new(sep.outputs['Red'], gn.inputs['Occlusion'])
    nmap = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(tex(images['normal']).outputs['Color'], nmap.inputs['Color'])
    nt.links.new(nmap.outputs[0], bsdf.inputs['Normal'])
    nt.links.new(tex(images['emit']).outputs['Color'], bsdf.inputs['Emission Color'])
    bsdf.inputs['Emission Strength'].default_value = 1.0
    mat.use_backface_culling = True
    return mat


def bind(obj, arm):
    obj.parent = arm
    obj.matrix_parent_inverse = arm.matrix_world.inverted()
    mod = obj.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm


def export(obj, arm, path):
    for o in bpy.context.selected_objects:
        o.select_set(False)
    arm.select_set(True)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_animations=False,
        export_skins=True, export_def_bones=False, export_yup=True, export_image_format='WEBP',
        export_image_quality=86, export_tangents=False, export_attributes=False,
        export_rest_position_armature=True, export_apply=False,
    )


def decimated(high, kinds, tris, weld):
    """A copy of `high` with only the faces of `kinds` (detail faces dropped), at about `tris`."""
    part = high.copy()
    part.data = high.data.copy()
    part.modifiers.clear()
    bpy.context.scene.collection.objects.link(part)
    bm = bmesh.new()
    bm.from_mesh(part.data)
    detail, kind = bm.faces.layers.int['detail'], bm.faces.layers.int['kind']
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[detail] or f[kind] not in kinds], context='FACES')
    if weld:
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=weld)
    bm.to_mesh(part.data)
    bm.free()
    count = sum(len(p.vertices) - 2 for p in part.data.polygons)
    if count and tris and count > tris:
        select_only(part)
        mod = part.modifiers.new('decimate', 'DECIMATE')
        mod.ratio = tris / count
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return part


def make_low(high, arm, material, low_tris=LOW_TRIS, head=False):
    if head:
        parts = [decimated(high, (mhhead.BODY,), LOW_BODY_TRIS, 0.0015),
                 decimated(high, (mhhead.SKIN,), LOW_SKIN_TRIS, 0),
                 decimated(high, (mhhead.EYE,), LOW_EYE_TRIS, 0),
                 decimated(high, (mhhead.CARD,), 0, 0)]
        select_only(parts[0])
        for p in parts[1:]:
            p.select_set(True)
        bpy.ops.object.join()
        low = parts[0]
    else:
        low = decimated(high, (mhhead.BODY,), low_tris, 0.0015)
    low.name = high.name + '-low'
    low.data.materials.clear()
    low.data.materials.append(material)
    for p in low.data.polygons:
        p.material_index = 0
    if arm:
        bind(low, arm)
    return low


def strip_attributes(obj):
    for key in ('detail', 'boost', 'paint', 'kind'):
        a = obj.data.attributes.get(key)
        if a:
            obj.data.attributes.remove(a)
    mh = obj.data.uv_layers.get('mh')
    if mh:
        obj.data.uv_layers.remove(mh)


def preview(obj, out_dir, variant):
    """Cycles turntable stills of the finished mesh, for eyeballing."""
    scene = bpy.context.scene
    film = bpy.data.materials.get('soldier-cornea')
    if film:  # additive in the game; here it would just paint the iris black
        film.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = 0.0
    scene.cycles.samples = 24
    scene.render.resolution_x, scene.render.resolution_y = 700, 1000
    scene.render.film_transparent = False
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes['Background']
    bg.inputs[0].default_value = (0.32, 0.34, 0.37, 1)
    bg.inputs[1].default_value = 0.8
    for o in [o for o in scene.collection.objects if o.type == 'MESH' and o != obj]:
        o.hide_render = True
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.0
    sun.rotation_euler = (math.radians(50), 0, math.radians(35))
    scene.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.lens = 85
    scene.collection.objects.link(cam)
    scene.camera = cam
    for name, ang, target, dist in (('front', 25, (0, 0, 0.98), 4.7), ('back', 205, (0, 0, 0.98), 4.7),
                                    ('head', 20, (0, -0.05, 1.56), 1.7), ('face', 0, (0, -0.09, 1.675), 0.95),
                                    ('face34', 38, (0, -0.09, 1.675), 0.95), ('face90', 88, (0, -0.07, 1.675), 0.95)):
        a = math.radians(ang)
        t = Vector(target)
        cam.location = t + Vector((math.sin(a), -math.cos(a), 0.08)) * dist
        cam.rotation_euler = (t - cam.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(out_dir, f'{variant}-{name}.png')
        bpy.ops.render.render(write_still=True)


def build(variant, preview_dir=None, size=1024):
    print(f'== {variant}', flush=True)
    arm, meshes = load_base()
    scale = game_scale(arm, meshes)
    ctx = build_sources(meshes)
    part_list, gun = outfit(variant, ctx, meshes, arm)
    if gun:
        part_list += mount_weapon(arm, gun, scale)
    for o in meshes.values():
        bpy.data.objects.remove(o)
    obj = assemble(variant, part_list, arm, f'soldier_{variant}')
    triangulate(obj)
    tris = len(obj.data.polygons)
    head = variant in HEAD_VARIANTS
    unwrap(obj, head)
    kind = face_values(obj.data, 'kind', np.int32)
    head_tris = int((kind != mhhead.BODY).sum())
    print(f'  {len(part_list)} parts, {tris} tris, head {head_tris}', flush=True)
    maps = bake(obj, size * 2 if head else size, size)
    high_mat = export_material(f'soldier-{variant}', maps, size)
    low_mat = export_material(f'soldier-{variant}-low', maps, size // 2, low=True)
    low = make_low(obj, arm, low_mat, head=head)
    obj.data.materials.clear()
    obj.data.materials.append(high_mat)
    index = np.zeros(len(obj.data.polygons), np.int32)
    if head:
        obj.data.materials.append(cornea_material())
        index[kind == mhhead.CORNEA] = 1
    obj.data.polygons.foreach_set('material_index', index)
    bind(obj, arm)
    low_tris = sum(len(p.vertices) - 2 for p in low.data.polygons)
    if head:
        low_kind = face_values(low.data, 'kind', np.int32)
        print(f'  low head {sum(len(p.vertices) - 2 for p in low.data.polygons if low_kind[p.index])} tris')
    for o in (obj, low):
        strip_attributes(o)
        path = os.path.join(OUT_DIR, f'{o.name.replace("-", "_")}.glb')
        export(o, arm, path)
        pack(path, mask=f'soldier-{variant}' if head else None)
        print(f'  wrote {os.path.basename(path)} {os.path.getsize(path) / 1024:.0f} KB', flush=True)
    print(f'RESULT {variant} high={tris} low={low_tris}', flush=True)
    if preview_dir:
        low.hide_render = True
        preview(obj, preview_dir, variant)


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    preview_dir = None
    if '--preview' in argv:
        i = argv.index('--preview')
        preview_dir = argv[i + 1]
        del argv[i:i + 2]
        os.makedirs(preview_dir, exist_ok=True)
    variants = [a for a in argv if not a.startswith('--')] or list(PALETTES)
    for v in variants:
        build(v, preview_dir)


if __name__ == '__main__':
    main()
