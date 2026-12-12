"""Small helpers shared by the hands and arms: vertex painted parts and ring grids."""

import numpy as np

import geo


def lin(h):
    """sRGB hex -> linear RGB."""
    h = h.lstrip('#')
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


class Painted(geo.Part):
    """A part whose colour and roughness come from per vertex paint."""

    def __init__(self, verts, faces, weights, paint, **kw):
        super().__init__(verts, faces, 'painted', weights, **kw)
        self.paint = [tuple(float(v) for v in c) for c in paint]


def grid_faces(rows, cols, closed=True, flip=False):
    faces = []
    for i in range(rows - 1):
        for j in range(cols if closed else cols - 1):
            n = (j + 1) % cols
            f = (i * cols + j, i * cols + n, (i + 1) * cols + n, (i + 1) * cols + j)
            faces.append(f[::-1] if flip else f)
    return faces
