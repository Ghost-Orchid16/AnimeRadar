"""
Turns the path-traced layers into the pictures the site loads.

  python art/export.py RENDERS            write src/assets/scene/*.webp
  python art/export.py RENDERS --4k       only the landscape in 4K, for large screens
  python art/export.py RENDERS --look DIR just save previews, to judge the colours
  python art/export.py RENDERS --sea      only the sunset sea, from sea.f32 (made by sea.c)

RENDERS holds what land.py and clouds.c made: {far,mid,near}-{noon,golden,dusk}.exr,
{near,mid}-sway.exr, {bank,clouds}-{noon,golden,dusk}.f32 and streaks.f32.
For 4K the land comes from land.py --scale 175, cropped to the rows of its layer in painting.json.
The last rows of the meadow are below every screen, so its crop can end on row 1424.
"""
import json, os, sys
import numpy as np
from PIL import Image
from grade import curve, load, grade

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'src/assets/scene')
P = json.load(open(os.path.join(ROOT, 'src/scene/painting.json')))      # shared with the site
LIGHT, ROWS = P['light'], P['rows']
TODS = ('noon', 'golden', 'dusk')
W, H, TOP = P['width'], P['bottom'], P['top']    # the frame, and how far the sky reaches above it

BOX = {l: P['layers'][l][1::2] for l in ('far', 'mid', 'near')}
NARROW = P['narrow']                             # phones held upright only get what is right of here
CLOUD_SCALE = {'wide': .5, 'tall': .375}          # small screens get smaller clouds

# linear gain, contrast round a middle grey, tint
LOOK = {
    ('far', 'noon'): (.94, 1.32, (1, 1, 1)), ('far', 'golden'): (.84, 1.30, (1.02, .97, .95)), ('far', 'dusk'): (.50, 1.30, (1.0, .97, 1.04)),
    ('clouds', 'golden'): (1.0, 1.06, (1.02, 1, .97)), ('clouds', 'dusk'): (.60, 1.10, (1.0, .985, 1.0)),
    ('mid', 'golden'): (1.12, 1, (1, 1, 1)), ('near', 'golden'): (1.18, 1, (1, 1, 1)),
}

def f32(path):
    with open(path, 'rb') as b:
        w, h = np.fromfile(b, np.int32, 2)
        return np.fromfile(b, np.float32).reshape(h, w, 4)

def resize(a, w, h):
    how = Image.LANCZOS if w < a.shape[1] else Image.BICUBIC
    return np.stack([np.asarray(Image.fromarray(a[..., i].astype(np.float32)).resize((w, h), how)) for i in range(a.shape[-1])], -1)

def blur(a, r):
    """Three box blurs in a row, which is as good as a Gaussian of radius r."""
    n = max(1, int(round(r)))
    a = a.astype(np.float64)
    for axis in (0, 1):
        pad = [(0, 0)] * a.ndim; pad[axis] = (n + 1, n)
        for _ in range(3):
            c = np.cumsum(np.pad(a, pad, mode='edge'), axis)
            hi = np.take(c, np.arange(2 * n + 1, c.shape[axis]), axis); lo = np.take(c, np.arange(0, c.shape[axis] - 2 * n - 1), axis)
            a = (hi - lo) / (2 * n + 1)
    return a.astype(np.float32)

def look(rgba, layer, tod):
    gain, contrast, tint = LOOK.get((layer, tod), (1, 1, (1, 1, 1)))
    rgba = rgba.copy(); rgba[..., :3] *= gain
    g = grade(rgba, tod)
    c = np.clip((g[..., :3] - .5) * contrast + .5, 0, 1) if layer != 'far' else about(g[..., :3], g[..., 3:], contrast)
    return np.concatenate([np.clip(c * tint, 0, 1), g[..., 3:]], -1)

def about(c, a, k):
    """Contrast round each row's own average, so the haze at the foot of the mountains stays."""
    m = (c * a).sum(1, keepdims=True) / np.maximum(a.sum(1, keepdims=True), 1e-3)
    n = 30 * c.shape[1] // W
    m = np.stack([np.convolve(np.pad(m[:, 0, i], n, mode='edge'), np.ones(2 * n + 1) / (2 * n + 1), 'valid') for i in range(3)], -1)[:, None]
    return m + (c - m) * k

def glow(g, k=.30, r=11):
    """Light spilling from the brightest petals and clouds."""
    c, a = g[..., :3], g[..., 3:]
    hot = np.maximum(c - .72, 0) * a; r *= g.shape[1] / W
    return np.concatenate([1 - (1 - c) * (1 - np.clip(blur(hot, r) * k * 3, 0, 1) * a), a], -1)

def bleed(g):
    """Fills the see-through parts with nearby colour, so edges never pick up a dark rim."""
    c, a = g[..., :3], g[..., 3:]
    out, have = c * a, a.copy()
    for r in (2, 6, 18, 50):
        b, w = blur(c * a, r), blur(a, r)
        out, have = out + b * (1 - have), have + w * (1 - have)
    return np.concatenate([np.where(a > .995, c, out / np.maximum(have, 1e-4)), a], -1)

def layers(src, tod):
    out = {}
    for l in ('far', 'mid', 'near'):
        out[l] = glow(look(load(f'{src}/{l}-{tod}.exr'), l, tod))
    for l in ('bank', 'clouds'):
        out[l] = look(f32(f'{src}/{l}-{tod}.f32'), 'clouds', tod)
    ice = f32(f'{src}/streaks.f32')[..., :1]         # how much of it; the colour is all that changes through the day
    out['streaks'] = np.concatenate([np.broadcast_to(LIGHT[tod]['ice'], ice.shape[:2] + (3,)), ice], -1)
    return out

def sky(tod, w, y0, y1, scale):
    L = LIGHT[tod]
    h = int(round((y1 - y0) * scale))
    yy = y0 + (np.arange(h) + .5) / scale; xx = (np.arange(w) + .5) / scale
    g = np.stack([np.interp(yy, ROWS, [s[i] for s in L['sky']]) for i in range(3)], -1)[:, None]
    g = np.broadcast_to(g, (h, w, 3)).copy()
    return 1 - (1 - g) * (1 - np.array(L['sun']['colour']) * shine(tod, xx, yy)[..., None])

def shine(tod, xx, yy):
    s = LIGHT[tod]['sun']
    r = np.hypot(xx[None] - s['x'], yy[:, None] - s['y'])
    return np.exp(-(r / s['r'])**1.1) * s['power']

def multiplied(g):
    return np.concatenate([g[..., :3] * g[..., 3:], g[..., 3:]], -1)

def shrink(g, w, h):
    """Resizes with the colour weighted by alpha, and undoes the sharpening filter's overshoot at the edges."""
    p = np.clip(resize(multiplied(g), w, h), 0, 1)
    p[..., :3] = np.minimum(p[..., :3], p[..., 3:])
    return p

def strip(g, l, scale):
    """The ends of a cloud picture meet, so whatever looks sideways here has to look round the corner."""
    x0, y0, x1, y1 = P['layers'][l]; w, h = int((x1 - x0) * scale), int((y1 - y0) * scale)
    n = 96; m = n * g.shape[1] // w
    p = shrink(np.concatenate([g[:, -m:], g, g[:, :m]], 1), w + 2 * n, h)
    p[..., :3] /= np.maximum(p[..., 3:], 1e-3)
    return bleed(p)[:, n:-n]

def over(acc, p, y0):
    y1 = min(acc.shape[0], y0 + p.shape[0]); p = p[:y1 - y0]
    acc[y0:y1] = p[..., :3] + acc[y0:y1] * (1 - p[..., 3:])

def picture(L, tod, scale):
    """The whole scene in one image, as the site would draw it at rest."""
    w = int(W * scale); acc = sky(tod, w, TOP, H, scale)
    for l in ('streaks', 'bank', 'clouds'):
        x0, y0, x1, y1 = P['layers'][l]; o = int(-x0 * scale)
        over(acc, shrink(L[l], int((x1 - x0) * scale), int((y1 - y0) * scale))[:, o:o + w], int((y0 - TOP) * scale))
    for l in ('far', 'mid', 'near'):
        over(acc, shrink(L[l], w, int(H * scale)), int(-TOP * scale))
    yy = TOP + (np.arange(acc.shape[0]) + .5) / scale; xx = (np.arange(w) + .5) / scale
    veil = shine(tod, xx, yy)[..., None] * np.array(LIGHT[tod]['sun']['colour'])
    return 1 - (1 - np.clip(acc, 0, 1)) * (1 - veil * .35)

def save(a, name, quality, alpha_quality=80):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))
    path = os.path.join(OUT, name + '.webp')
    im.save(path, quality=quality, alpha_quality=alpha_quality, method=6, exact=True)
    return os.path.getsize(path)

def sea(src):
    """The sunset behind the moments. Light spills out of the sun, and the sky above it is held back
    like behind a graduated filter, so white words and buttons stay readable."""
    a = f32(f'{src}/sea.f32')[..., :3]
    s = a.shape[1] / 2400
    hot = np.minimum(a, 14)
    a = a * .90 + blur(hot, 9 * s) * .055 + blur(hot, 60 * s) * .045
    y = np.clip((np.linspace(0, 1, a.shape[0]) - .36) / .17, 0, 1)
    c = curve(a * .86 * (.40 + .62 * y * y * (3 - 2 * y))[:, None, None])
    c = np.where(c <= .0031308, c * 12.92, 1.055 * np.power(np.maximum(c, 1e-8), 1 / 2.4) - .055)
    c = np.clip(c + (c - .5) * .10 * (1 - np.abs(2 * c - 1)) * 2, 0, 1)
    h, w = c.shape[:2]
    x = int((w - h * .69) / 2)
    wide = np.clip(resize(c, 2000, 1100), 0, 1)
    print('sea', save(wide, 'sea-wide', 74) // 1024, 'KB', save(c[:, x:w - x], 'sea-tall', 68) // 1024, 'KB')

def in_4k(src):
    for tod in TODS:
        for l, (y0, y1) in BOX.items():
            g = load(f'{src}/{l}-{tod}.exr'); s = g.shape[1] / W
            g = np.pad(g, ((0, int(y1 * s) - int(y0 * s) - len(g)), (0, 0), (0, 0)), mode='edge')
            q = {'far': 86, 'mid': 64, 'near': 60}[l]    # with this many pixels, only the haze still shows how strongly it is packed
            print(l, tod, save(bleed(glow(look(g, l, tod))), f'{l}-{tod}-4k', q) // 1024, 'KB')
        for l in ('bank', 'clouds'):
            print(l, tod, save(strip(look(f32(f'{src}/{l}-{tod}.f32'), 'clouds', tod), l, 1), f'{l}-{tod}-4k', 80) // 1024, 'KB')

def main():
    src = sys.argv[1]
    if '--4k' in sys.argv:
        return in_4k(src)
    if '--sea' in sys.argv:
        return sea(src)
    if '--look' in sys.argv:
        d = sys.argv[sys.argv.index('--look') + 1]
        for tod in TODS:
            Image.fromarray((np.clip(picture(layers(src, tod), tod, .5), 0, 1) * 255 + .5).astype(np.uint8)).save(f'{d}/look-{tod}.png')
        return
    os.makedirs(OUT, exist_ok=True)
    total = {'wide': {}, 'tall': {}}
    for tod in TODS:
        L = layers(src, tod)
        for l, (y0, y1) in BOX.items():
            g = bleed(L[l])[y0:y1]
            q = {'far': 82, 'mid': 74, 'near': 70}[l]
            for name, x0 in (('wide', 0), ('tall', NARROW)):
                total[name].setdefault(tod, {})[l] = save(g[:, x0:], f'{l}-{tod}-{name}', q)
        for name, scale in CLOUD_SCALE.items():
            for l in ('bank', 'clouds'):
                total[name][tod][l] = save(strip(L[l], l, scale), f'{l}-{tod}-{name}', 80)
        total.setdefault('still', {})[tod] = save(picture(L, tod, .5), f'still-{tod}', 62)
        total.setdefault('still-wide', {})[tod] = save(picture(L, tod, 1), f'still-{tod}-wide', 62)
    # One picture of the streaks does for the whole day, twice as strong as they are for finer steps.
    total['streaks'] = save(np.repeat(strip(L['streaks'], 'streaks', .5)[..., 3:] * 2, 3, -1), 'streaks', 80)
    # How far the wind may move things: meadow in red, tree and hillside in green.
    maps = []
    for l in ('near', 'mid'):
        a = load(f'{src}/{l}-sway.exr'); s = a.shape[1] / W
        w, al = blur(a[..., :1], 9 * s), blur(a[..., 3:], 9 * s)
        maps.append(resize(w / np.maximum(al, .04) * np.clip(al * 3, 0, 1), 550, 390))
    wind = np.concatenate([maps[0], maps[1], maps[1] * 0], -1)
    total['wind'] = save(wind, 'wind', 88)
    for k, v in total.items():
        print(k, json.dumps(v) if not isinstance(v, dict) or not isinstance(next(iter(v.values())), dict) else {t: f'{sum(x.values()) / 1024:.0f} KB' for t, x in v.items()})
    print('per layer', total['wide'])

main()
