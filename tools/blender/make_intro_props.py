"""Original intro props: stasis pod and blast wall debris. Run: blender -b --python tools/blender/make_intro_props.py
Modelled in Blender Z up; glTF export converts to three.js Y up. Pod lies upright, open face toward Blender -Y."""
import bpy, bmesh, math, os, random
from mathutils import Vector, noise

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'assets', 'models')

def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def mat(name, color, metal=0.0, rough=0.5, alpha=1.0, emit=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    b.inputs['Alpha'].default_value = alpha
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = 1.0
    return m

def finish(o, m, bevel=0.0, smooth=True):
    o.data.materials.clear(); o.data.materials.append(m)
    bpy.context.view_layer.objects.active = o
    if bevel:
        md = o.modifiers.new('bev', 'BEVEL'); md.width = bevel; md.segments = 2; md.limit_method = 'ANGLE'
    for p in o.data.polygons: p.use_smooth = smooth
    return o

def cyl(name, r, d, loc, m, bevel=0.015, verts=40, rot=(0,0,0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=d, location=loc, rotation=rot)
    o = bpy.context.object; o.name = name
    finish(o, m, bevel)
    return o

def box(name, size, loc, m, bevel=0.012, rot=(0,0,0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object; o.name = name; o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(o, m, bevel)

def torus(name, R, r, loc, m, rot=(0,0,0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=40, minor_segments=8, location=loc, rotation=rot)
    o = bpy.context.object; o.name = name
    return finish(o, m)

def tube(name, pts, r, m):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = 3
    cu.resolution_u = 10; cu.use_fill_caps = True
    s = cu.splines.new('BEZIER'); s.bezier_points.add(len(pts) - 1)
    for p, co in zip(s.bezier_points, pts):
        p.co = co; p.handle_left_type = p.handle_right_type = 'AUTO'
    o = bpy.data.objects.new(name, cu); bpy.context.collection.objects.link(o)
    cu.materials.append(m)
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target='MESH')
    o = bpy.context.object; o.name = name
    for p in o.data.polygons: p.use_smooth = True
    return o

def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True); bpy.context.view_layer.objects.active = o
        for md in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=md.name)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1: bpy.ops.object.join()
    o = bpy.context.object; o.name = name; o.data.name = name
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.02)
    bpy.ops.object.mode_set(mode='OBJECT')
    return o

def export(name):
    os.makedirs(OUT, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name), export_format='GLB', export_apply=True, export_yup=True)
    print('wrote', name, os.path.getsize(os.path.join(OUT, name)))

def pod():
    clear()
    steel = mat('pod_steel', (0.16, 0.19, 0.22), 0.85, 0.34)
    dark = mat('pod_dark', (0.025, 0.03, 0.035), 0.6, 0.55)
    glow = mat('pod_glow', (0.02, 0.25, 0.28), 0.0, 0.4, emit=(0.05, 0.75, 0.8))
    glass = mat('pod_glass', (0.45, 0.85, 0.9), 0.1, 0.04, alpha=0.16)
    rubber = mat('pod_rubber', (0.012, 0.012, 0.014), 0.0, 0.6)
    hose = mat('pod_hose', (0.35, 0.28, 0.14), 0.1, 0.35)
    # base and top cap
    base = [cyl('b0', 0.78, 0.16, (0,0,0.08), dark, 0.03), cyl('b1', 0.68, 0.2, (0,0,0.25), steel, 0.04),
            torus('b2', 0.6, 0.035, (0,0,0.37), steel)]
    for i in range(12):
        a = i / 12 * math.tau
        base.append(box('bolt', (0.09,0.09,0.1), (math.cos(a)*0.7, math.sin(a)*0.7, 0.2), steel, 0.01, (0,0,a)))
    base.append(torus('b3', 0.56, 0.018, (0,0,0.39), glow))
    cap = [cyl('t0', 0.64, 0.22, (0,0,2.55), steel, 0.05), cyl('t1', 0.42, 0.18, (0,0,2.73), dark, 0.04),
           torus('t2', 0.58, 0.035, (0,0,2.43), steel), torus('t3', 0.52, 0.018, (0,0,2.41), glow)]
    for i in range(8):
        a = i / 8 * math.tau
        cap.append(cyl('pipe', 0.04, 0.3, (math.cos(a)*0.32, math.sin(a)*0.32, 2.86), steel, 0.008, 12))
    # rear spine struts (open toward -Y)
    spine = []
    for ang in (30, 90, 150):
        a = math.radians(ang)
        spine.append(box('strut', (0.09,0.07,2.1), (math.cos(a)*0.62, math.sin(a)*0.62, 1.42), steel, 0.015, (0,0,a+math.pi/2)))
    for z in (0.9, 1.5, 2.1):
        spine.append(box('rib', (0.34,0.08,0.09), (0,0.63,z), dark, 0.015))
    cables = [tube('c%d' % i, [(sx*0.2,0.3,2.8), (sx*0.75,0.55,2.6), (sx*0.9,0.6,1.3), (sx*0.95,0.3,0.1), (sx*1.5,0.5,0.04)], 0.035, rubber)
              for i, sx in enumerate((-1, 1, -0.7, 0.7))]
    join(base, 'PodBase'); join(cap + spine, 'PodFrame'); join(cables, 'PodCables')
    # glass tank: open cylinder
    bm = bmesh.new()
    n = 48
    rings = [[bm.verts.new((math.cos(i/n*math.tau)*0.56, math.sin(i/n*math.tau)*0.56, z)) for i in range(n)] for z in (0.39, 2.42)]
    for i in range(n):
        bm.faces.new((rings[0][i], rings[0][(i+1)%n], rings[1][(i+1)%n], rings[1][i]))
    me = bpy.data.meshes.new('PodGlass'); bm.to_mesh(me); bm.free()
    g = bpy.data.objects.new('PodGlass', me); bpy.context.collection.objects.link(g); finish(g, glass)
    join([g], 'PodGlass')
    # breathing mask, origin at the mouth (face looks -Y)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=0.085, location=(0,0,0))
    s = bpy.context.object; s.scale = (1.0, 0.7, 1.15); bpy.ops.object.transform_apply(location=False, scale=True); finish(s, rubber)
    mk = [s, cyl('valve', 0.04, 0.07, (0,-0.07,-0.01), steel, 0.008, 20, (math.pi/2,0,0)),
          torus('seal', 0.078, 0.012, (0,0.015,0), dark, (math.pi/2,0,0)),
          box('strapL', (0.14,0.02,0.02), (-0.11,0.04,0.02), dark, 0.005, (0,0,-0.5)),
          box('strapR', (0.14,0.02,0.02), (0.11,0.04,0.02), dark, 0.005, (0,0,0.5))]
    join(mk, 'PodMask')
    # main breathing hose, relative to mouth origin
    join([tube('h', [(0,-0.1,-0.02), (0.02,-0.22,-0.2), (0.25,-0.1,0.1), (0.3,0.15,0.65), (0.12,0.1,0.95)], 0.026, hose)], 'PodHose')
    # small feed tubes, relative to the chest (pulled off on waking)
    for i, (sx, z) in enumerate(((-1,0.05), (1,0.1), (-1,-0.25), (1,-0.3))):
        t = tube('s', [(sx*0.09,-0.04,z), (sx*0.22,-0.2,z-0.08), (sx*0.42,-0.02,z+0.15), (sx*0.45,0.2,z+0.5)], 0.013, hose if i % 2 else rubber)
        pad = cyl('pad', 0.035, 0.025, (sx*0.09,-0.035,z), steel, 0.005, 16, (math.pi/2,0,0))
        join([t, pad], 'PodTube%d' % i)
    export('intro_pod.glb')

def debris():
    clear()
    random.seed(17)
    conc = mat('debris_concrete', (0.12, 0.12, 0.125), 0.0, 0.92)
    rebar = mat('debris_rebar', (0.09, 0.04, 0.02), 0.7, 0.5)
    for k in range(5):
        bpy.ops.mesh.primitive_cube_add(size=1)
        o = bpy.context.object
        o.scale = (random.uniform(0.3,0.9), random.uniform(0.15,0.4), random.uniform(0.25,0.7))
        bpy.ops.object.transform_apply(location=False, scale=True)
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.subdivide(number_cuts=4); bpy.ops.object.mode_set(mode='OBJECT')
        for v in o.data.vertices:
            v.co += noise.noise_vector(v.co * 5.0 + Vector((k*7.1, 0, 0))) * 0.09
        finish(o, conc, 0.008, smooth=False)
        parts = [o]
        for j in range(2):
            x, z = random.uniform(-0.2,0.2), random.uniform(-0.15,0.15)
            parts.append(tube('r', [(x,0,z), (x+0.3,0.05,z+0.1), (x+0.5,random.uniform(-0.2,0.2),z+random.uniform(0.1,0.35))], 0.012, rebar))
        join(parts, 'Chunk%d' % k)
    export('intro_debris.glb')

pod()
debris()
