"""Shrinks a GLB from Blender: normals to int8 (KHR_mesh_quantization), UVs to normalized uint16 and
skin weights to normalized uint8. Also handles static meshes and the _JOINTS/_WEIGHTS attributes of
the first person arms. Indices, positions and images are left as they are."""

import json
import struct

import numpy as np


def pack(path, mask=None):
    """`mask` is a material name prefix whose base alpha is a cutout (hair cards)."""
    data = open(path, 'rb').read()
    n = struct.unpack('<I', data[12:16])[0]
    doc = json.loads(data[20:20 + n])
    blob = data[20 + n + 8:]
    views = [bytes(blob[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']])
             for v in doc['bufferViews']]

    def floats(acc, width):
        return np.frombuffer(views[acc['bufferView']], np.float32, acc['count'] * width,
                             acc.get('byteOffset', 0)).reshape(acc['count'], width)

    def replace(acc, arr, component, stride):
        views[acc['bufferView']] = arr.tobytes()
        acc.pop('byteOffset', None)
        acc['componentType'] = component
        acc['normalized'] = True
        doc['bufferViews'][acc['bufferView']]['byteStride'] = stride

    for mesh in doc['meshes']:
        for prim in mesh['primitives']:
            attrs = prim['attributes']
            acc = doc['accessors'][attrs['NORMAL']]
            out = np.zeros((acc['count'], 4), np.int8)
            out[:, :3] = np.round(np.clip(floats(acc, 3), -1, 1) * 127)
            replace(acc, out, 5120, 4)

            acc = doc['accessors'][attrs['TEXCOORD_0']]
            uv = floats(acc, 2)
            if uv.min() >= -1e-4 and uv.max() <= 1.0001:
                replace(acc, np.round(np.clip(uv, 0, 1) * 65535).astype(np.uint16), 5123, 4)

            for key in ('WEIGHTS_0', '_WEIGHTS'):
                if key not in attrs:
                    continue
                acc = doc['accessors'][attrs[key]]
                if acc['componentType'] == 5126:
                    w = floats(acc, 4)
                    q = np.round(w / np.maximum(w.sum(1, keepdims=True), 1e-8) * 255).astype(np.int32)
                    q[np.arange(len(q)), q.argmax(1)] += 255 - q.sum(1)  # each row sums to exactly 1
                    replace(acc, q.astype(np.uint8), 5121, 4)

            if '_JOINTS' in attrs:
                acc = doc['accessors'][attrs['_JOINTS']]
                if acc['componentType'] == 5126:
                    replace(acc, np.round(floats(acc, 4)).astype(np.uint8), 5121, 4)
                    acc['normalized'] = False

    for mat in doc.get('materials', []):
        if mask and mat['name'].startswith(mask):
            mat['alphaMode'], mat['alphaCutoff'] = 'MASK', 0.4

    for key in ('extensionsUsed', 'extensionsRequired'):
        doc[key] = sorted(set(doc.get(key, [])) | {'KHR_mesh_quantization'})

    out = bytearray()
    for view, raw in zip(doc['bufferViews'], views):
        out += b'\0' * (-len(out) % 4)
        view['byteOffset'] = len(out)
        view['byteLength'] = len(raw)
        out += raw
    out += b'\0' * (-len(out) % 4)
    doc['buffers'] = [{'byteLength': len(out)}]
    text = json.dumps(doc, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(text) + 8 + len(out)))
        f.write(struct.pack('<I4s', len(text), b'JSON') + text)
        f.write(struct.pack('<I4s', len(out), b'BIN\0') + out)
