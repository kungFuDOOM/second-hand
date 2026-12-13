"""The Verger-9, the first person sidearm (original design).

Usage:
    blender -b --factory-startup --python tools/blender/pistol_vm.py

Writes public/assets/models/vm_pistol.glb.

Authored in the viewmodel rig's centimetre space (the space of fps_animated_smg.glb's `_rootJoint`):
+Z down the barrel, +Y up, +X to the player's left. The grip sits where the SMG grip is, so the
right hand of the idle clip already holds it. Nodes `pistol_frame`, `pistol_slide`, `pistol_mag`
and `pistol_trigger` share the origin and are moved by src/viewmodel/pistol.js. Materials are only
names plus a base colour; the runtime adds the wear texture. Vertex colour darkens the flats, and
src/viewmodel/pistol.js scales each material back up so the chamfers read as worn edges.
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)

from pack_glb import pack  # noqa: E402

OUT = os.path.join(ROOT, 'public', 'assets', 'models', 'vm_pistol.glb')

MATERIALS = {
    'pistol_steel': ('#5a626c', 0.85, 0.36, 1.9),   # colour, metallic, roughness, chamfer : flat ratio
    'pistol_frame': ('#2d3034', 0.25, 0.58, 1.6),
    'pistol_brass': ('#b08a48', 0.95, 0.32, 1.35),
}
NODES = ('pistol_frame', 'pistol_slide', 'pistol_mag', 'pistol_trigger')
TEXTURE_CM = 16.0  # one repeat of the wear texture


def B(x, y, z):
    """Rig space to Blender (the glTF exporter maps Blender (x, y, z) to (x, z, -y))."""
    return Vector((x, -z, y))


class Node:
    def __init__(self):
        self.verts, self.faces, self.mats, self.shade = [], [], [], []

    def add(self, bm, material, bevel):
        chamfer = set()
        if bevel > 0:
            edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(25)]
            out = bmesh.ops.bevel(bm, geom=edges, offset=bevel, offset_type='OFFSET', segments=1,
                                  profile=0.5, affect='EDGES', clamp_overlap=True)
            chamfer = set(out['faces'])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        base = len(self.verts)
        bm.verts.index_update()
        self.verts += [v.co.copy() for v in bm.verts]
        for f in bm.faces:
            self.faces.append([base + v.index for v in f.verts])
            self.mats.append(material)
            self.shade.append(1.0 if f in chamfer else 1.0 / MATERIALS[material][3])
        bm.free()


def prism(node, profile, half_width, material, bevel=0.14, x=0.0, taper=None):
    """Side profile [(z, y), ...] extruded across x. `taper(y)` scales the half width."""
    bm = bmesh.new()
    sides = []
    for sign in (-1, 1):
        sides.append([bm.verts.new(B(x + sign * half_width * (taper(y) if taper else 1), y, z))
                      for z, y in profile])
    a, b = sides
    n = len(profile)
    bm.faces.new(a)
    bm.faces.new(list(reversed(b)))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((a[i], b[i], b[j], a[j]))
    node.add(bm, material, bevel)


def block(node, z0, z1, y0, y1, half_width, material, bevel=0.08, x=0.0):
    prism(node, [(z0, y0), (z1, y0), (z1, y1), (z0, y1)], half_width, material, bevel, x)


def rod(node, z0, z1, y, radius, material, segments=14, bevel=0.06):
    bm = bmesh.new()
    rings = [[bm.verts.new(B(radius * math.cos(a), y + radius * math.sin(a), z))
              for a in (2 * math.pi * i / segments for i in range(segments))] for z in (z0, z1)]
    bm.faces.new(rings[0])
    bm.faces.new(list(reversed(rings[1])))
    for i in range(segments):
        j = (i + 1) % segments
        bm.faces.new((rings[0][i], rings[1][i], rings[1][j], rings[0][j]))
    node.add(bm, material, bevel)


def build():
    frame, slide, mag, trigger = Node(), Node(), Node(), Node()

    # Grip and frame. The grip rakes back; the right hand's fingers lie on the front strap.
    prism(frame, [(4.7, 8.0), (11.2, 8.0), (10.3, 4.2), (9.3, 1.2), (8.2, -3.0), (2.9, -3.0),
                  (3.5, 0.6), (4.3, 4.6), (3.5, 7.0), (2.2, 8.3), (3.0, 8.9)], 1.3, 'pistol_frame', 0.3)
    prism(frame, [(3.0, 8.2), (22.2, 8.2), (22.2, 9.0), (20.8, 9.5), (3.0, 9.5)], 1.28, 'pistol_frame', 0.16)
    prism(frame, [(10.4, 7.4), (18.4, 7.4), (19.0, 8.3), (10.4, 8.3)], 1.0, 'pistol_frame', 0.14)
    # Squared trigger guard with a forward hook.
    block(frame, 9.8, 17.6, 4.8, 5.4, 0.42, 'pistol_frame', 0.14)
    prism(frame, [(17.0, 4.8), (17.8, 4.8), (18.3, 5.6), (17.9, 7.6), (17.1, 7.6), (17.4, 5.8)],
          0.42, 'pistol_frame', 0.12)
    # Grip panels, brass medallion, frame pins and rail notches.
    for sx in (-1.34, 1.34):
        prism(frame, [(5.3, 6.7), (9.7, 6.7), (8.6, 2.0), (7.6, -2.0), (4.2, -2.0), (4.9, 2.6)],
              0.14, 'pistol_frame', 0.1, x=sx)
        for i in range(6):
            y = -1.2 + i * 1.25
            block(frame, 4.9 + i * 0.16, 7.5 + i * 0.26, y, y + 0.34, 0.09, 'pistol_frame', 0.05,
                  x=sx * 1.09)
        block(frame, 6.6, 8.0, 7.0, 7.7, 0.08, 'pistol_brass', 0.04, x=sx)
        block(frame, 12.2, 12.8, 8.5, 9.1, 0.05, 'pistol_steel', 0.03, x=sx * 0.97)
    for i in range(3):
        block(frame, 19.0 + i * 0.95, 19.5 + i * 0.95, 7.75, 8.3, 0.95, 'pistol_frame', 0.06)
    # Hammer and beavertail pin.
    prism(frame, [(2.0, 9.3), (3.0, 9.3), (3.0, 11.3), (2.2, 11.9), (1.2, 11.7), (1.3, 11.2), (2.0, 11.0)],
          0.32, 'pistol_steel', 0.1)
    # Barrel and guide rod: they stay put while the slide cycles.
    rod(frame, 9.0, 23.4, 11.0, 0.62, 'pistol_steel')
    rod(frame, 23.3, 23.6, 11.0, 0.36, 'pistol_frame', bevel=0.0)
    rod(frame, 20.0, 22.5, 9.75, 0.34, 'pistol_steel', 10)

    # Slide: a flat sided bar with a slanted nose, split around the ejection port.
    body = 1.45
    prism(slide, [(3.0, 9.5), (10.2, 9.5), (10.2, 12.55), (3.4, 12.55), (3.0, 12.0)], body, 'pistol_steel', 0.2)
    prism(slide, [(14.4, 9.5), (22.6, 9.5), (23.2, 10.2), (23.2, 11.5), (21.8, 12.55), (14.4, 12.55)],
          body, 'pistol_steel', 0.2)
    block(slide, 10.0, 14.6, 9.5, 12.55, 0.55, 'pistol_steel', 0.08, x=0.9)   # wall opposite the port
    block(slide, 10.0, 14.6, 9.5, 10.6, 0.95, 'pistol_steel', 0.08, x=-0.5)
    block(slide, 5.0, 20.6, 12.5, 12.85, 0.5, 'pistol_steel', 0.1)            # raised top rib
    for sx in (-1.47, 1.47):
        for i in range(5):
            z = 3.8 + i * 0.85
            prism(slide, [(z, 9.9), (z + 0.36, 9.9), (z + 0.96, 12.0), (z + 0.6, 12.0)], 0.08,
                  'pistol_frame', 0.03, x=sx)
        block(slide, 15.6, 21.4, 10.55, 10.85, 0.05, 'pistol_brass', 0.02, x=sx)
    # Sights: a notched rear and a blade front with a brass face.
    block(slide, 3.4, 4.7, 12.5, 12.95, 1.05, 'pistol_frame', 0.08)
    for sx in (-0.68, 0.68):
        block(slide, 3.4, 4.5, 12.9, 13.55, 0.34, 'pistol_frame', 0.07, x=sx)
    prism(slide, [(20.6, 12.5), (22.0, 12.5), (21.8, 13.5), (21.2, 13.5)], 0.22, 'pistol_frame', 0.05)
    block(slide, 21.1, 21.22, 13.05, 13.45, 0.16, 'pistol_brass', 0.0)

    # Magazine: hidden inside the grip until it drops.
    prism(mag, [(5.4, 7.4), (9.4, 7.4), (7.6, -3.2), (3.6, -3.2)], 0.86, 'pistol_steel', 0.14)
    prism(mag, [(2.7, -3.0), (8.5, -3.0), (8.3, -4.1), (2.9, -4.1)], 1.42, 'pistol_frame', 0.2)
    block(mag, 3.2, 8.0, -3.45, -3.15, 1.47, 'pistol_brass', 0.04)
    rod(mag, 6.0, 8.6, 7.55, 0.45, 'pistol_brass', 10)

    prism(trigger, [(13.2, 8.2), (14.0, 8.2), (13.85, 6.9), (14.35, 5.7), (13.75, 5.6), (13.05, 6.9)],
          0.32, 'pistol_steel', 0.08)
    return dict(zip(NODES, (frame, slide, mag, trigger)))


def material(name):
    colour, metallic, roughness, _gain = MATERIALS[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    rgb = [int(colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    bsdf.inputs['Base Color'].default_value = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
                                              for c in rgb] + [1]
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = roughness
    return mat


def make_object(name, node, mats):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(node.verts, [], node.faces)
    slots = list(MATERIALS)
    for m in slots:
        mesh.materials.append(mats[m])
    uv = mesh.uv_layers.new(name='UVMap')
    colour = mesh.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='CORNER')
    for poly, mat_name, shade in zip(mesh.polygons, node.mats, node.shade):
        poly.material_index = slots.index(mat_name)
        poly.use_smooth = False
        n = poly.normal
        axis = max(range(3), key=lambda i: abs(n[i]))
        for li in poly.loop_indices:
            co = mesh.vertices[mesh.loops[li].vertex_index].co
            u, v = (co[i] for i in range(3) if i != axis)
            uv.data[li].uv = ((u / TEXTURE_CM) % 1.0 * 0.5 + 0.25, (v / TEXTURE_CM) % 1.0 * 0.5 + 0.25)
            colour.data[li].color = (shade, shade, shade, 1)
    mesh.color_attributes.active_color = colour
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = {name: material(name) for name in MATERIALS}
    tris = 0
    for name, node in build().items():
        obj = make_object(name, node, mats)
        tris += sum(len(p.vertices) - 2 for p in obj.data.polygons)
    bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_normals=True,
                              export_texcoords=True, export_vertex_color='ACTIVE', export_yup=True)
    pack(OUT)
    print(f'vm_pistol.glb: {tris} tris, {os.path.getsize(OUT) / 1024:.0f} KB')


main()
