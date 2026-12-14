"""Cycles CPU renders for build_pistol.py (works headless without a GPU)."""

import math
import os

import bpy
import numpy as np
from mathutils import Vector

LENGTH_CENTRE = Vector((0.0, -12.3, 4.65))  # middle of the pistol in Blender space


def setup(samples=24):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.film_transparent = False
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    world = bpy.data.worlds.new('w')
    scene.world = world
    world.use_nodes = True
    nodes, links = world.node_tree.nodes, world.node_tree.links
    background = nodes['Background']
    # A soft studio gradient so metal has something to reflect; the camera sees flat grey.
    coord = nodes.new('ShaderNodeTexCoord')
    noise = nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 1.4
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[0].color = 0.35, (0.10, 0.11, 0.13, 1)
    ramp.color_ramp.elements[1].position, ramp.color_ramp.elements[1].color = 0.70, (0.95, 0.95, 0.97, 1)
    links.new(coord.outputs['Generated'], noise.inputs['Vector'])
    links.new(noise.outputs['Fac'], ramp.inputs['Fac'])
    path = nodes.new('ShaderNodeLightPath')
    mix = nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    links.new(path.outputs['Is Camera Ray'], mix.inputs[0])
    links.new(ramp.outputs['Color'], mix.inputs[6])
    mix.inputs[7].default_value = (0.22, 0.23, 0.25, 1)
    links.new(mix.outputs[2], background.inputs['Color'])
    background.inputs['Strength'].default_value = 1.0
    for name, direction, energy in (('key', (0.7, 0.3, 0.8), 3.0), ('rim', (-0.6, -0.6, 0.5), 2.0),
                                    ('fill', (-0.3, 0.8, 0.2), 0.8)):
        light = bpy.data.lights.new(name, 'SUN')
        light.energy, light.angle = energy, math.radians(20)
        obj = bpy.data.objects.new(name, light)
        obj.rotation_euler = Vector(direction).to_track_quat('Z', 'Y').to_euler()
        scene.collection.objects.link(obj)


def shoot(path, direction, scale, size, centre=LENGTH_CENTRE, up='Y'):
    """Orthographic camera looking back along `direction` (Blender space)."""
    scene = bpy.context.scene
    cam = bpy.data.cameras.new('cam')
    cam.type, cam.ortho_scale = 'ORTHO', scale
    obj = bpy.data.objects.new('cam', cam)
    scene.collection.objects.link(obj)
    d = Vector(direction).normalized()
    obj.location = centre + d * 80
    obj.rotation_euler = d.to_track_quat('Z', up).to_euler()
    scene.camera = obj
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(obj)


def ortho_side(objects, path, right=False):
    shoot(path, (-1 if right else 1, 0, 0), 24.0, (1200, 940))


def three_quarter(objects, path, right=False, front=False):
    """Rear left and above (what the player sees); `right` / `front` mirror it."""
    d = (-0.80 if right else 0.80, -0.62 if front else 0.62, 0.45)
    shoot(path, d, 27.0, (1200, 940))


def top(path):
    """Looking down with the muzzle to the right."""
    scene = bpy.context.scene
    cam = bpy.data.cameras.new('cam')
    cam.type, cam.ortho_scale = 'ORTHO', 24.0
    obj = bpy.data.objects.new('cam', cam)
    scene.collection.objects.link(obj)
    obj.location = LENGTH_CENTRE + Vector((0, 0, 80))
    obj.rotation_euler = (0, 0, -math.pi / 2)
    scene.camera = obj
    scene.render.resolution_x, scene.render.resolution_y = 1600, 500
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(obj)


def load(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    setup(64)
    return [o for o in bpy.context.scene.objects if o.type == 'MESH']


def final(new, old, out_dir):
    """Renders from the exported GLB, then the old and new models through one camera."""
    load(new)
    ortho_side(None, os.path.join(out_dir, 'final_side.png'))
    ortho_side(None, os.path.join(out_dir, 'final_side_right.png'), right=True)
    top(os.path.join(out_dir, 'final_top.png'))
    three_quarter(None, os.path.join(out_dir, 'final_34.png'))
    three_quarter(None, os.path.join(out_dir, 'final_34_right.png'), right=True, front=True)
    shoot(os.path.join(out_dir, 'final_sights.png'), (0, 1, 0), 9.0, (900, 700), Vector((0, -12, 11.6)))
    three_quarter(None, os.path.join(out_dir, '_new34.png'))

    meshes = load(old)
    # The game brightens the old model's materials at load (dressMaterials); do the same here.
    gain = {'pistol_steel': 1.9, 'pistol_frame': 1.6, 'pistol_brass': 1.35}
    for mat in bpy.data.materials:
        g = gain.get(mat.name, 1) * 1.15
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
        base = bsdf.inputs['Base Color']
        if base.is_linked:
            source = base.links[0].from_socket
            scale = nodes.new('ShaderNodeVectorMath')
            scale.operation = 'SCALE'
            links.new(source, scale.inputs[0])
            scale.inputs['Scale'].default_value = g
            links.new(scale.outputs[0], base)
        else:
            base.default_value = [min(1, c * g) for c in base.default_value[:3]] + [1]
    assert meshes
    three_quarter(None, os.path.join(out_dir, '_old34.png'))
    side_by_side([os.path.join(out_dir, n) for n in ('_old34.png', '_new34.png')],
                 os.path.join(out_dir, 'compare.png'))


def side_by_side(paths, out):
    """Joins equally sized renders left to right (old, new) and removes the inputs."""
    parts = []
    for path in paths:
        img = bpy.data.images.load(path)
        px = np.empty(img.size[0] * img.size[1] * 4, np.float32)
        img.pixels.foreach_get(px)
        parts.append(px.reshape(img.size[1], img.size[0], 4))
        bpy.data.images.remove(img)
        os.remove(path)
    joined = np.concatenate(parts, axis=1)
    img = bpy.data.images.new('compare', joined.shape[1], joined.shape[0], alpha=True)
    img.pixels.foreach_set(joined.ravel())
    img.filepath_raw, img.file_format = out, 'PNG'
    img.save()
