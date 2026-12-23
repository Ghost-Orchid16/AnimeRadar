"""
Turns the linear EXR layers from land.py into display-ready pictures:
filmic curve, a little colour, straight alpha.
"""
import sys
import numpy as np
import bpy
from PIL import Image

def load(path):
    im = bpy.data.images.load(path, check_existing=False)
    im.colorspace_settings.name = 'Non-Color'
    w, h = im.size
    px = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(px)
    bpy.data.images.remove(im)
    return px.reshape(h, w, 4)[::-1]

EXPOSURE = {'noon': 1.18, 'golden': 1.12, 'dusk': 2.2}
SAT = {'noon': 1.10, 'golden': 1.06, 'dusk': .88}

def curve(x):
    # Hable-style shoulder: keeps blossom highlights soft instead of clipping.
    a, b, c, d, e = 2.51, .03, 2.43, .59, .14
    return np.clip((x * (a * x + b)) / (x * (c * x + d) + e), 0, 1)

def grade(rgba, tod):
    a = rgba[..., 3:4]
    c = rgba[..., :3] / np.maximum(a, 1e-4)
    c = np.maximum(c, 0) * EXPOSURE[tod] * .74
    l = (c * [.2126, .7152, .0722]).sum(-1, keepdims=True)
    c = np.maximum(l + (c - l) * SAT[tod], 0)
    c = curve(c)
    s = np.where(c <= .0031308, c * 12.92, 1.055 * np.power(np.maximum(c, 1e-8), 1 / 2.4) - .055)
    return np.concatenate([s, a], -1)

def save(rgba, path, **kw):
    Image.fromarray((np.clip(rgba, 0, 1) * 255 + .5).astype(np.uint8), 'RGBA').save(path, **kw)

if __name__ == '__main__':
    src, tod, dst = sys.argv[1:4]
    g = grade(load(src), tod)
    if len(sys.argv) > 4:                      # preview over a flat colour
        bg = np.array([int(sys.argv[4][i:i + 2], 16) / 255 for i in (0, 2, 4)])
        g = np.concatenate([g[..., :3] * g[..., 3:] + bg * (1 - g[..., 3:]), np.ones_like(g[..., 3:])], -1)
    save(g, dst)
