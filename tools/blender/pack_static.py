"""Shrinks a static (unskinned) GLB: positions to int16 with a node transform, normals to int8 and
vertex colours to uint8 (KHR_mesh_quantization). One primitive per mesh and no parent nodes assumed."""

import json
import struct

import numpy as np

DTYPES = {5126: np.float32, 5123: np.uint16}


def pack_static(path):
    data = open(path, 'rb').read()
    n = struct.unpack('<I', data[12:16])[0]
    doc = json.loads(data[20:20 + n])
    blob = data[20 + n + 8:]
    views = [bytes(blob[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]) for v in doc['bufferViews']]

    def read(acc, width):
        return np.frombuffer(views[acc['bufferView']], DTYPES[acc['componentType']], acc['count'] * width,
                             acc.get('byteOffset', 0)).reshape(acc['count'], width)

    def replace(acc, arr, component, stride, normalized=True):
        views[acc['bufferView']] = arr.tobytes()
        acc.pop('byteOffset', None)
        acc['componentType'] = component
        acc['normalized'] = normalized
        doc['bufferViews'][acc['bufferView']]['byteStride'] = stride

    for node in doc['nodes']:
        if 'mesh' not in node:
            continue
        attrs = doc['meshes'][node['mesh']]['primitives'][0]['attributes']
        acc = doc['accessors'][attrs['POSITION']]
        pos = read(acc, 3)
        lo, hi = pos.min(0), pos.max(0)
        center = (lo + hi) / 2
        half = float(max((hi - lo).max() / 2, 1e-4))
        out = np.zeros((acc['count'], 4), np.int16)
        out[:, :3] = np.round((pos - center) / half * 32767)
        replace(acc, out, 5122, 8)
        acc['min'] = out[:, :3].min(0).tolist()
        acc['max'] = out[:, :3].max(0).tolist()
        node['translation'] = [float(v) for v in center]
        node['scale'] = [half] * 3

        acc = doc['accessors'][attrs['NORMAL']]
        out = np.zeros((acc['count'], 4), np.int8)
        out[:, :3] = np.round(np.clip(read(acc, 3), -1, 1) * 127)
        replace(acc, out, 5120, 4)

        if 'COLOR_0' in attrs:
            acc = doc['accessors'][attrs['COLOR_0']]
            width = 4 if acc['type'] == 'VEC4' else 3
            col = read(acc, width).astype(np.float32)
            if acc['componentType'] == 5123:
                col = col / 65535
            out = np.full((acc['count'], 4), 255, np.uint8)
            out[:, :width] = np.round(np.clip(col, 0, 1) * 255)
            acc['type'] = 'VEC4'
            replace(acc, out, 5121, 4)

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
