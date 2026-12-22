"""
Path-traces the land for the hero: forest hills and mountains (far), the
hillside with the cherry tree (mid) and the flower meadow (near), each with
alpha, for three times of day. The site only moves the
finished pictures, so none of this runs in a visitor's browser.

  python art/land.py --layer mid --tod noon --scale 100 --spp 96 --out DIR
  python art/land.py --layer mid --sway --scale 30 --spp 12 --out DIR

Needs the `bpy` package (Blender as a Python module).
"""
import argparse, math, os, sys, time
import numpy as np
import bpy

ap = argparse.ArgumentParser()
ap.add_argument('--layer', choices=['far', 'mid', 'near', 'all'], required=True)
ap.add_argument('--tod', choices=['noon', 'golden', 'dusk'], default='noon')
ap.add_argument('--scale', type=int, default=25)
ap.add_argument('--spp', type=int, default=32)
ap.add_argument('--threads', type=int, default=0)
ap.add_argument('--out', default='.')
ap.add_argument('--crop', default='', help='x0,y0,x1,y1 in full-frame pixels, for a closer look')
ap.add_argument('--tag', default='')
ap.add_argument('--sway', action='store_true', help='instead of colour, render how far the wind may move each pixel')
A = ap.parse_args()

W, H, HORIZON = 2200, 1560, 880   # the full frame; the horizon sits on row 880
FOCAL = 1433.0                    # in pixels: about 75 degrees across
rng = np.random.default_rng(7)

# ------------------------------------------------------------------ light

TOD = {
    # sun: direction it comes FROM (camera looks along +Y), colour, strength
    'noon': dict(az=-64, el=47, sun=(1.0, 0.95, 0.86), power=5.0, angle=1.0,
                 zenith=(0.10, 0.27, 0.72), mid=(0.28, 0.55, 0.95), low=(0.72, 0.88, 1.0), ground=(0.16, 0.22, 0.09), amb=1.05,
                 haze=(0.37, 0.61, 0.95), haze_k=.92),
    'golden': dict(az=26, el=9, sun=(1.0, 0.56, 0.23), power=5.6, angle=1.6,
                   zenith=(0.17, 0.22, 0.52), mid=(0.62, 0.36, 0.45), low=(1.0, 0.60, 0.33), ground=(0.16, 0.11, 0.06), amb=0.95,
                   haze=(0.70, 0.36, 0.34), haze_k=.92),
    'dusk': dict(az=24, el=5, sun=(1.0, 0.46, 0.36), power=0.75, angle=14,
                 zenith=(0.085, 0.115, 0.26), mid=(0.27, 0.21, 0.32), low=(0.95, 0.46, 0.38), ground=(0.04, 0.04, 0.05), amb=1.0,
                 haze=(0.36, 0.205, 0.275), haze_k=.92),
}[A.tod]

# ------------------------------------------------------------------ scene

bpy.ops.wm.read_factory_settings(use_empty=True)
try:
    bpy.ops.preferences.addon_enable(module='cycles')
except Exception as e:
    print('cycles addon:', e)
S = bpy.context.scene
S.render.engine = 'CYCLES'
S.cycles.device = 'CPU'
S.cycles.samples = A.spp
S.cycles.use_adaptive_sampling = True
S.cycles.adaptive_threshold = 0.03
S.cycles.use_denoising = True
S.cycles.denoiser = 'OPENIMAGEDENOISE'
S.cycles.max_bounces = 6
S.cycles.diffuse_bounces = 3
S.cycles.glossy_bounces = 1
S.cycles.transmission_bounces = 5
S.cycles.sample_clamp_indirect = 4
S.cycles.pixel_filter_type = 'BLACKMAN_HARRIS'
if A.threads:
    S.render.threads_mode = 'FIXED'
    S.render.threads = A.threads
S.render.film_transparent = True
S.render.resolution_x, S.render.resolution_y = W, H
S.render.resolution_percentage = A.scale
S.view_settings.view_transform = 'Standard'
S.render.image_settings.file_format = 'OPEN_EXR'
S.render.image_settings.color_mode = 'RGBA'
S.render.image_settings.color_depth = '16'

def link(o, coll=None):
    (coll or S.collection).objects.link(o)
    return o

# ------------------------------------------------------------------ noise

def _hash(ix, iy, seed):
    h = (ix.astype(np.int64) * 374761393 + iy.astype(np.int64) * 668265263 + seed * 982451653) & 0xffffffff
    h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff
    return ((h ^ (h >> 16)) & 0xffffffff) / 4294967295.0

def vnoise(x, y, seed=0):
    ix, iy = np.floor(x), np.floor(y)
    fx, fy = x - ix, y - iy
    ux, uy = fx**3 * (fx * (fx * 6 - 15) + 10), fy**3 * (fy * (fy * 6 - 15) + 10)
    a, b = _hash(ix, iy, seed), _hash(ix + 1, iy, seed)
    c, d = _hash(ix, iy + 1, seed), _hash(ix + 1, iy + 1, seed)
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy

def fbm(x, y, seed=0, oct=5):
    s = np.zeros(np.broadcast(x, y).shape); a = .5; n = 0.
    for i in range(oct):
        s += a * vnoise(x, y, seed + i * 17); n += a; a *= .5; x = x * 2.03 + 5.1; y = y * 2.03 - 3.7
    return s / n

def ridged(x, y, seed=0, oct=6):
    s = np.zeros(np.broadcast(x, y).shape); a = .5; n = 0.; p = 1.
    for i in range(oct):
        v = 1 - np.abs(vnoise(x, y, seed + i * 31) * 2 - 1); v = v * v
        s += a * v * p; p = v; n += a; a *= .5; x = x * 2.07 + 1.3; y = y * 2.07 + 4.9
    return s / n

def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)

# The hillside climbs to the right, so the meadow runs on a diagonal and the
# cherry tree stands on the rise.
def ground(x, y):
    x, y = np.asarray(x, float), np.asarray(y, float)
    near = 0.55 * (fbm(x * .06, y * .06, 3) - .5) * 2
    rise = 0.085 * x * smooth(4, 40, y) + 2.2 * np.exp(-((x - 13)**2 / 160 + (y - 27)**2 / 190))
    dip = -5.0 * smooth(32, 95, y)
    hills = (fbm(x * .0052 + 2.3, y * .0052, 11) - .36) * 62 * smooth(80, 330, y)
    return near + rise * (1 - smooth(110, 260, y)) + dip * (1 - smooth(180, 420, y)) + np.maximum(hills, -7)

def path_x(y):
    """A footpath winds up from the camera to the cherry tree."""
    return 1.1 + 7.6 * smooth(4, 25, y) + .95 * np.sin(y * .36 + .4) - .2 * y * (1 - smooth(0, 6, y))

def off_path(x, y):
    """0 on the path, 1 in the open meadow."""
    w = .34 + .10 * (fbm(np.asarray(x) * 1.3, np.asarray(y) * 1.3, 61, 3) - .5) * 2
    d = np.abs(x - path_x(y)) / 1.15
    return np.where(y < 27, smooth(w, w + .55, d), 1.0)

CAM_Z = float(ground(0., 0.)) + 1.62

cam = bpy.data.cameras.new('cam')
cam.sensor_width = 36
cam.lens = 36 * FOCAL / W
cam.shift_y = (HORIZON - H / 2) / W
cam.clip_end = 20000
co = link(bpy.data.objects.new('cam', cam))
co.location = (0, 0, CAM_Z)
co.rotation_euler = (math.radians(90), 0, 0)
S.camera = co

# ------------------------------------------------------------------ light rig

def rgb(c, a=1.0):
    return (*c, a)

world = bpy.data.worlds.new('w')
S.world = world
world.use_nodes = True
nt = world.node_tree
nt.nodes.clear()
tc = nt.nodes.new('ShaderNodeTexCoord')
sep = nt.nodes.new('ShaderNodeSeparateXYZ')
ramp = nt.nodes.new('ShaderNodeValToRGB')
mr = nt.nodes.new('ShaderNodeMapRange')
mr.inputs['From Min'].default_value = -1
mr.inputs['From Max'].default_value = 1
bg = nt.nodes.new('ShaderNodeBackground')
outw = nt.nodes.new('ShaderNodeOutputWorld')
els = ramp.color_ramp.elements
els[0].position, els[0].color = 0.0, rgb(TOD['ground'])
els[1].position, els[1].color = 1.0, rgb(TOD['zenith'])
for p, k in ((.49, 'ground'), (.505, 'low'), (.62, 'mid')):
    e = els.new(p); e.color = rgb(TOD[k])
nt.links.new(tc.outputs['Generated'], sep.inputs[0])
nt.links.new(sep.outputs['Z'], mr.inputs['Value'])
nt.links.new(mr.outputs[0], ramp.inputs[0])
nt.links.new(ramp.outputs[0], bg.inputs['Color'])
bg.inputs['Strength'].default_value = TOD['amb']
nt.links.new(bg.outputs[0], outw.inputs[0])

sl = bpy.data.lights.new('sun', 'SUN')
sl.energy = TOD['power']
sl.color = TOD['sun']
sl.angle = math.radians(TOD['angle'])
so = link(bpy.data.objects.new('sun', sl))
az, el = math.radians(TOD['az']), math.radians(TOD['el'])
d = (math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el))  # points toward the sun
from mathutils import Vector
so.rotation_euler = Vector(d).to_track_quat('Z', 'Y').to_euler()

# ------------------------------------------------------------------ materials

class Mat:
    """A small helper around shader nodes."""
    def __init__(self, name):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.t = self.m.node_tree
        self.t.nodes.clear()
        self.out = self.t.nodes.new('ShaderNodeOutputMaterial')
    def n(self, kind, **kw):
        x = self.t.nodes.new('ShaderNode' + kind)
        for k, v in kw.items():
            setattr(x, k, v)
        return x
    def l(self, a, b):
        self.t.links.new(a, b)
        return b
    def ramp(self, fac, stops):
        r = self.n('ValToRGB')
        e = r.color_ramp.elements
        e[0].position, e[0].color = stops[0][0], rgb(stops[0][1])
        e[1].position, e[1].color = stops[-1][0], rgb(stops[-1][1])
        for p, c in stops[1:-1]:
            q = e.new(p); q.color = rgb(c)
        self.l(fac, r.inputs[0])
        return r.outputs[0]
    def mixc(self, fac, a, b, mode='MIX'):
        x = self.n('Mix', data_type='RGBA', blend_type=mode)
        c = [s for s in x.inputs if s.type == 'RGBA']
        f = [s for s in x.inputs if s.type == 'VALUE'][0]
        if hasattr(fac, 'links'): self.l(fac, f)
        else: f.default_value = fac
        for s, v in zip(c, (a, b)):
            if hasattr(v, 'links'): self.l(v, s)
            else: s.default_value = rgb(v)
        return [o for o in x.outputs if o.type == 'RGBA'][0]
    def noise(self, scale, detail=3, vec=None):
        x = self.n('TexNoise')
        x.inputs['Scale'].default_value = scale
        x.inputs['Detail'].default_value = detail
        if vec is not None: self.l(vec, x.inputs['Vector'])
        return x.outputs[0]
    def leafy(self, colour, translucent=.45, gloss=.03):
        """Thin plant matter: light bounces off it and glows through it."""
        dif, tra, glo = self.n('BsdfDiffuse'), self.n('BsdfTranslucent'), self.n('BsdfAnisotropic')
        self.l(colour, dif.inputs['Color']); self.l(colour, tra.inputs['Color'])
        glo.inputs['Roughness'].default_value = .38
        a, b = self.n('MixShader'), self.n('MixShader')
        a.inputs[0].default_value = translucent
        b.inputs[0].default_value = gloss
        self.l(dif.outputs[0], a.inputs[1]); self.l(tra.outputs[0], a.inputs[2])
        self.l(a.outputs[0], b.inputs[1]); self.l(glo.outputs[0], b.inputs[2])
        return b.outputs[0]
    def finish(self, shader, haze=True):
        """Aerial perspective, mixed in by distance from the camera."""
        if haze:
            cd = self.n('CameraData')
            m1 = self.n('Math', operation='MULTIPLY'); m1.inputs[1].default_value = -TOD['haze_k'] / 5200.0
            ex = self.n('Math', operation='EXPONENT')
            inv = self.n('Math', operation='SUBTRACT'); inv.inputs[0].default_value = 1.0
            sz = self.n('SeparateXYZ'); self.l(self.n('NewGeometry').outputs['Position'], sz.inputs[0])
            alt = self.n('MapRange'); self.l(sz.outputs['Z'], alt.inputs[0])
            alt.inputs['From Min'].default_value = -10; alt.inputs['From Max'].default_value = 900
            alt.inputs['To Min'].default_value = 1.75; alt.inputs['To Max'].default_value = .52
            thick = self.n('Math', operation='MULTIPLY')
            self.l(cd.outputs['View Distance'], thick.inputs[0]); self.l(alt.outputs[0], thick.inputs[1])
            self.l(thick.outputs[0], m1.inputs[0]); self.l(m1.outputs[0], ex.inputs[0]); self.l(ex.outputs[0], inv.inputs[1])
            em = self.n('Emission'); em.inputs['Color'].default_value = rgb(TOD['haze'])
            lp = self.n('LightPath')
            fac = self.n('Math', operation='MULTIPLY')
            self.l(inv.outputs[0], fac.inputs[0]); self.l(lp.outputs['Is Camera Ray'], fac.inputs[1])
            mx = self.n('MixShader')
            self.l(fac.outputs[0], mx.inputs[0]); self.l(shader, mx.inputs[1]); self.l(em.outputs[0], mx.inputs[2])
            shader = mx.outputs[0]
        self.l(shader, self.out.inputs['Surface'])
        return self.m

def attr(m, name, kind='GEOMETRY'):
    a = m.n('Attribute', attribute_type=kind, attribute_name=name)
    return a

def world_pos(m):
    return m.n('NewGeometry').outputs['Position']

def grass_mat():
    m = Mat('grass')
    t = attr(m, 't').outputs['Fac']
    base = m.ramp(t, [(0, (.012, .040, .010)), (.35, (.045, .150, .022)), (.75, (.135, .330, .040)), (1, (.32, .47, .085))])
    dry = m.ramp(t, [(0, (.020, .045, .010)), (.4, (.10, .19, .028)), (1, (.46, .50, .13))])
    rnd = m.n('ObjectInfo').outputs['Random']
    patch = m.noise(.09, 3, world_pos(m))
    mixf = m.n('Math', operation='MULTIPLY_ADD'); m.l(patch, mixf.inputs[0]); mixf.inputs[1].default_value = 1.7; mixf.inputs[2].default_value = -.62
    cl = m.n('Clamp'); m.l(mixf.outputs[0], cl.inputs[0])
    c = m.mixc(cl.outputs[0], base, dry)
    v = m.n('MapRange'); m.l(rnd, v.inputs[0]); v.inputs['To Min'].default_value = .72; v.inputs['To Max'].default_value = 1.22
    hs = m.n('HueSaturation'); m.l(c, hs.inputs['Color']); m.l(v.outputs[0], hs.inputs['Value'])
    return m.finish(m.leafy(hs.outputs[0], .46, .035))

def soil_mat():
    m = Mat('soil')
    p = world_pos(m)
    c = m.ramp(m.noise(.22, 5, p), [(.25, (.030, .075, .016)), (.55, (.075, .165, .026)), (.8, (.16, .25, .045))])
    earth = m.ramp(m.noise(5.5, 7, p), [(.3, (.13, .085, .050)), (.55, (.27, .19, .115)), (.75, (.42, .32, .21))])
    c = m.mixc(attr(m, 'path').outputs['Fac'], c, earth)
    d = m.n('BsdfDiffuse'); m.l(c, d.inputs['Color'])
    return m.finish(d.outputs[0])

def petal_mat(name, inner, outer, translucent=.42):
    m = Mat(name)
    t = attr(m, 't').outputs['Fac']
    c = m.ramp(t, [(0, inner), (.4, tuple((a + 2 * b) / 3 for a, b in zip(inner, outer))), (1, outer)])
    rnd = m.n('ObjectInfo').outputs['Random']
    v = m.n('MapRange'); m.l(rnd, v.inputs[0]); v.inputs['To Min'].default_value = .84; v.inputs['To Max'].default_value = 1.1
    hs = m.n('HueSaturation'); m.l(c, hs.inputs['Color']); m.l(v.outputs[0], hs.inputs['Value'])
    return m.finish(m.leafy(hs.outputs[0], translucent, .02))

def plain_mat(name, colour, rough=.9):
    m = Mat(name)
    d = m.n('BsdfDiffuse'); d.inputs['Color'].default_value = rgb(colour)
    return m.finish(d.outputs[0])

def bark_mat():
    m = Mat('bark')
    p = m.n('TexCoord').outputs['Object']
    c = m.ramp(m.noise(7, 6, p), [(.3, (.018, .011, .010)), (.6, (.075, .046, .040)), (.8, (.15, .10, .088))])
    d = m.n('BsdfDiffuse'); m.l(c, d.inputs['Color'])
    b = m.n('Bump'); b.inputs['Strength'].default_value = .8; b.inputs['Distance'].default_value = .05
    m.l(m.noise(11, 6, p), b.inputs['Height']); m.l(b.outputs[0], d.inputs['Normal'])
    return m.finish(d.outputs[0])

def leaf_mat(name, dark, light):
    m = Mat(name)
    rnd = m.n('ObjectInfo').outputs['Random']
    c = m.ramp(rnd, [(0, dark), (1, light)])
    return m.finish(m.leafy(c, .4, .04))

def forest_mat():
    m = Mat('forest')
    rnd = m.n('ObjectInfo').outputs['Random']
    n = m.noise(1.7, 6, world_pos(m))
    a = m.ramp(rnd, [(0, (.018, .060, .020)), (.5, (.034, .098, .026)), (.85, (.070, .150, .032)), (1, (.40, .19, .24))])
    dark = m.mixc(1.0, a, (.35, .42, .38), 'MULTIPLY')
    f = m.n('MapRange'); m.l(n, f.inputs[0]); f.inputs['From Min'].default_value = .36; f.inputs['From Max'].default_value = .62
    c = m.mixc(f.outputs[0], dark, a)
    d = m.n('BsdfDiffuse'); m.l(c, d.inputs['Color'])
    b = m.n('Bump'); b.inputs['Strength'].default_value = 1; b.inputs['Distance'].default_value = .9
    m.l(n, b.inputs['Height']); m.l(b.outputs[0], d.inputs['Normal'])
    return m.finish(d.outputs[0])

def mountain_mat(snow=None):
    m = Mat('mountain')
    p = world_pos(m)
    geo = m.n('NewGeometry')
    c = m.ramp(m.noise(.012, 10, p), [(.3, (.018, .050, .034)), (.55, (.036, .084, .048)), (.75, (.080, .120, .080))])
    sn = m.n('SeparateXYZ'); m.l(geo.outputs['Normal'], sn.inputs[0])
    sp = m.n('SeparateXYZ'); m.l(p, sp.inputs[0])
    n = m.noise(.0065, 10, p)
    # bare rock on the steep faces
    steep = m.n('MapRange'); m.l(sn.outputs['Z'], steep.inputs[0])
    steep.inputs['From Min'].default_value = .80; steep.inputs['From Max'].default_value = .62
    rock = m.ramp(m.noise(.03, 10, p), [(.3, (.060, .062, .075)), (.7, (.17, .165, .175))])
    c = m.mixc(steep.outputs[0], c, rock)
    if snow:
        h = m.n('Math', operation='MULTIPLY_ADD'); m.l(n, h.inputs[0]); h.inputs[1].default_value = 900; m.l(sp.outputs['Z'], h.inputs[2])
        f = m.n('MapRange'); m.l(h.outputs[0], f.inputs[0]); f.inputs['From Min'].default_value = snow; f.inputs['From Max'].default_value = snow + 150
        flat = m.n('MapRange'); m.l(sn.outputs['Z'], flat.inputs[0]); flat.inputs['From Min'].default_value = .46; flat.inputs['From Max'].default_value = .70
        k = m.n('Math', operation='MULTIPLY'); m.l(f.outputs[0], k.inputs[0]); m.l(flat.outputs[0], k.inputs[1])
        c = m.mixc(k.outputs[0], c, (.86, .90, .96))
    d = m.n('BsdfDiffuse'); m.l(c, d.inputs['Color'])
    b = m.n('Bump'); b.inputs['Strength'].default_value = .8; b.inputs['Distance'].default_value = 22
    m.l(m.noise(.02, 10, p), b.inputs['Height']); m.l(b.outputs[0], d.inputs['Normal'])
    return m.finish(d.outputs[0])

# ------------------------------------------------------------------ meshes

def mesh(name, verts, faces, mat, t=None, smooth_shade=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(int(i) for i in f) for f in faces])
    if t is not None:
        a = me.attributes.new('t', 'FLOAT', 'POINT')
        a.data.foreach_set('value', np.asarray(t, np.float32))
    me.materials.append(mat)
    if smooth_shade:
        me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
    me.update()
    return bpy.data.objects.new(name, me)

def grid(name, x0, x1, y0, y1, nx, ny, fn, mat, pow_y=1.0, path=False):
    xs = np.linspace(x0, x1, nx)
    ys = y0 + (y1 - y0) * np.linspace(0, 1, ny)**pow_y
    X, Y = np.meshgrid(xs, ys)
    Z = fn(X, Y)
    v = np.stack([X, Y, Z], -1).reshape(-1, 3)
    i = np.arange((ny - 1) * (nx - 1)) + np.repeat(np.arange(ny - 1), nx - 1)
    f = np.stack([i, i + 1, i + nx + 1, i + nx], -1)
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(v)); me.vertices.foreach_set('co', v.astype(np.float32).ravel())
    me.loops.add(f.size); me.loops.foreach_set('vertex_index', f.astype(np.int32).ravel())
    me.polygons.add(len(f)); me.polygons.foreach_set('loop_start', np.arange(0, f.size, 4, dtype=np.int32))
    me.polygons.foreach_set('use_smooth', np.ones(len(f), bool))
    me.materials.append(mat)
    if path:
        me.attributes.new('path', 'FLOAT', 'POINT').data.foreach_set('value', (1 - off_path(X, Y)).astype(np.float32).ravel())
    me.update(calc_edges=True); me.validate()
    return link(bpy.data.objects.new(name, me))

ASSETS = {}
def assets(name, objs):
    c = bpy.data.collections.new(name)
    for o in objs:
        c.objects.link(o)
    ASSETS[name] = c
    return c

def scatter(name, pts, rot, scl, idx, coll):
    """Instances the objects in a collection on points placed by hand."""
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(pts)); me.vertices.foreach_set('co', np.asarray(pts, np.float32).ravel())
    for n, k, v in (('rot', 'FLOAT_VECTOR', rot), ('scl', 'FLOAT_VECTOR', scl)):
        me.attributes.new(n, k, 'POINT').data.foreach_set('vector', np.asarray(v, np.float32).ravel())
    me.attributes.new('idx', 'INT', 'POINT').data.foreach_set('value', np.asarray(idx, np.int32))
    me.update()
    o = link(bpy.data.objects.new(name, me))
    g = bpy.data.node_groups.new(name, 'GeometryNodeTree')
    g.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
    g.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    N, L = g.nodes, g.links
    gi, go = N.new('NodeGroupInput'), N.new('NodeGroupOutput')
    ci = N.new('GeometryNodeCollectionInfo')
    ci.inputs[0].default_value = coll
    ci.inputs['Separate Children'].default_value = True
    ci.inputs['Reset Children'].default_value = True
    ip = N.new('GeometryNodeInstanceOnPoints')
    ip.inputs['Pick Instance'].default_value = True
    def named(n, k):
        a = N.new('GeometryNodeInputNamedAttribute'); a.data_type = k; a.inputs['Name'].default_value = n
        return [s for s in a.outputs if s.enabled and s.name == 'Attribute'][0]
    L.new(gi.outputs[0], ip.inputs['Points'])
    L.new(ci.outputs[0], ip.inputs['Instance'])
    L.new(named('idx', 'INT'), ip.inputs['Instance Index'])
    L.new(named('rot', 'FLOAT_VECTOR'), ip.inputs['Rotation'])
    L.new(named('scl', 'FLOAT_VECTOR'), ip.inputs['Scale'])
    L.new(ip.outputs[0], go.inputs[0])
    o.modifiers.new('scatter', 'NODES').node_group = g
    return o

def tuft(seed, blades, radius, hmin, hmax, width, mat):
    r = np.random.default_rng(seed)
    V, F, T = [], [], []
    seg = 5
    for _ in range(blades):
        a, q = r.uniform(0, 2 * math.pi), radius * math.sqrt(r.random())
        bx, by = q * math.cos(a), q * math.sin(a)
        h = r.uniform(hmin, hmax); w = width * r.uniform(.7, 1.25)
        yaw = r.uniform(0, 2 * math.pi)
        lean = r.uniform(.12, .75) * h; dirx, diry = math.cos(yaw), math.sin(yaw)
        sx, sy = -diry, dirx
        k = len(V)
        for i in range(seg + 1):
            t = i / seg
            c = t**1.9
            px, py = bx + dirx * lean * c, by + diry * lean * c
            pz = h * (t - .22 * c * lean / h)
            ww = w * (1 - t**2.2) * .5 + .0004
            V += [(px - sx * ww, py - sy * ww, pz), (px + sx * ww, py + sy * ww, pz)]
            T += [t, t]
        for i in range(seg):
            F.append((k + 2 * i, k + 2 * i + 1, k + 2 * i + 3, k + 2 * i + 2))
    return mesh(f'tuft{seed}', V, F, mat, T)

def cosmos(seed, pm, cm, sm, stems=(.42, .72), radius=(.036, .046), petals=8):
    """One cosmos flower: eight broad notched petals round a yellow eye, on a thin stem."""
    r = np.random.default_rng(seed)
    stem = r.uniform(*stems)
    tilt, yaw = r.uniform(.15, 1.0), r.uniform(0, 2 * math.pi)
    lean = np.array([math.cos(yaw), math.sin(yaw), 0]) * math.sin(tilt)
    up = np.array([lean[0], lean[1], math.cos(tilt)]); up /= np.linalg.norm(up)
    u = np.cross(up, [0, 0, 1.]); u = u / (np.linalg.norm(u) + 1e-6); v = np.cross(up, u)
    head = np.array([math.cos(yaw) * .05, math.sin(yaw) * .05, stem])
    R = r.uniform(*radius)
    V, F, T = [], [], []
    nu, nv = 5, 5
    for p in range(petals):
        a = 2 * math.pi * p / petals + r.normal(0, .05); cup = r.uniform(.05, .4)
        k = len(V)
        for j in range(nv):
            s = j / (nv - 1)
            half = (.30 + .62 * s**.8) * (1 - .35 * max(0, s - .82) / .18) * 3.2 / petals
            for i in range(nu):
                q = (i / (nu - 1) - .5) * 2
                notch = -.05 * (1 if s > .99 else 0) * (abs(math.sin(q * math.pi * 1.5)))
                rad = R * (.14 + s * .90 + notch); ang = a + q * half
                z = R * (cup * s * s + .06 * abs(q) * s)
                V.append(head + (u * math.cos(ang) + v * math.sin(ang)) * rad + up * z); T.append(s)
        for j in range(nv - 1):
            for i in range(nu - 1):
                F.append((k + j * nu + i, k + j * nu + i + 1, k + (j + 1) * nu + i + 1, k + (j + 1) * nu + i))
    o = mesh(f'cosmos{seed}', V, F, pm, T)
    me = o.data
    # eye and stem share the object, with their own materials
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me)
    me.materials.append(cm); me.materials.append(sm)
    ring = [bm.verts.new(head + (u * math.cos(t) + v * math.sin(t)) * R * .2 + up * R * .07) for t in np.linspace(0, 2 * math.pi, 9)[:-1]]
    top = bm.verts.new(head + up * R * .15)
    for i in range(8):
        f = bm.faces.new((ring[i], ring[(i + 1) % 8], top)); f.material_index = 1; f.smooth = True
    pts = [np.array([0, 0, 0.]), np.array([head[0] * .25, head[1] * .25, stem * .5]), head]
    prev = None
    for p, w in zip(pts, (.0028, .0022, .0016)):
        cur = [bm.verts.new(p + np.array([math.cos(t) * w, math.sin(t) * w, 0])) for t in (0, 2.09, 4.19)]
        if prev:
            for i in range(3):
                f = bm.faces.new((prev[i], prev[(i + 1) % 3], cur[(i + 1) % 3], cur[i])); f.material_index = 2
        prev = cur
    # feathery leaves
    for _ in range(7):
        z = r.uniform(.12, .75) * stem; a = r.uniform(0, 6.28); L = r.uniform(.05, .12)
        b = np.array([head[0] * z / stem * .5, head[1] * z / stem * .5, z]); e = b + np.array([math.cos(a) * L, math.sin(a) * L, L * .5])
        s = np.array([-math.sin(a), math.cos(a), 0]) * .0022
        f = bm.faces.new([bm.verts.new(q) for q in (b - s, b + s, e + s * .3, e - s * .3)]); f.material_index = 2
    bm.to_mesh(me); bm.free()
    return o

# ------------------------------------------------------------------ trees

def skeleton(seed, trunk, limbs, levels, spread, up, r0):
    """Grows a branching skeleton. Returns segments (a, b, ra, rb) and twig points."""
    r = np.random.default_rng(seed)
    segs, twigs = [], []
    def grow(p, d, length, rad, level):
        n = max(3, int(length / .28)); step = length / n
        for i in range(n):
            wob = r.normal(0, .17 if level else .06, 3)
            droop = np.array([0, 0, up * (.10 if level < 2 else -.03)])
            d = d + wob + droop; d /= np.linalg.norm(d)
            q = p + d * step; rr = rad * (1 - .55 * (i + 1) / n)
            segs.append((p, q, rad * (1 - .55 * i / n), rr, level))
            if level >= levels - 2:
                twigs.append((q, d, level))
            if level < levels and i > n * .22 and r.random() < (.62 if level < 2 else .5):
                side = np.cross(d, r.normal(0, 1, 3)); side /= np.linalg.norm(side) + 1e-6
                nd = d * math.cos(spread) + side * math.sin(spread) + np.array([0, 0, .10])
                grow(q, nd / np.linalg.norm(nd), length * r.uniform(.42, .66), rr * .62, level + 1)
            p = q
        if level < levels:
            for _ in range(2):
                side = np.cross(d, r.normal(0, 1, 3)); side /= np.linalg.norm(side) + 1e-6
                nd = d * .85 + side * .55; grow(p, nd / np.linalg.norm(nd), length * r.uniform(.5, .7), rad * .42, level + 1)
    p = np.zeros(3)
    d = np.array([.10, 0, 1.]); d /= np.linalg.norm(d)
    n = 6
    for i in range(n):
        d = d + r.normal(0, .05, 3); d /= np.linalg.norm(d); q = p + d * trunk / n
        segs.append((p, q, r0 * (1.35 - .45 * i / n), r0 * (1.35 - .45 * (i + 1) / n), 0)); p = q
    for k in range(limbs):
        a = 2 * math.pi * (k + r.uniform(-.25, .25)) / limbs
        nd = np.array([math.cos(a), math.sin(a), r.uniform(.42, .95)]); nd /= np.linalg.norm(nd)
        grow(p - d * r.uniform(0, .55), nd, r.uniform(3.1, 4.4), r0 * r.uniform(.42, .6), 1)
    return segs, twigs

def tubes(name, segs, mat, sides=7, min_r=.004):
    V, F = [], []
    for a, b, ra, rb, _ in segs:
        d = b - a; L = np.linalg.norm(d)
        if L < 1e-5: continue
        d /= L; u = np.cross(d, [.13, .97, .2]); u /= np.linalg.norm(u); v = np.cross(d, u); k = len(V)
        for p, rr in ((a, max(ra, min_r)), (b + d * L * .06, max(rb, min_r))):
            for i in range(sides):
                t = 2 * math.pi * i / sides; V.append(p + (u * math.cos(t) + v * math.sin(t)) * rr)
        for i in range(sides):
            j = (i + 1) % sides; F.append((k + i, k + j, k + sides + j, k + sides + i))
    return mesh(name, V, F, mat)

def blossom_cluster(seed, count, radius, size, mat, eye):
    """A pompom of five-petalled cherry blossoms."""
    r = np.random.default_rng(seed); V, F, T = [], [], []; E = []
    for _ in range(count):
        n = r.normal(0, 1, 3); n /= np.linalg.norm(n); c = n * radius * r.uniform(.45, 1)
        n = n + r.normal(0, .3, 3); n /= np.linalg.norm(n)
        u = np.cross(n, [.3, .5, .81]); u /= np.linalg.norm(u); v = np.cross(n, u); s = size * r.uniform(.8, 1.15); spin = r.uniform(0, 6.28)
        for p in range(5):
            a = spin + p * 2 * math.pi / 5; k = len(V)
            ring = [(.10, 0, 0), (.52, -.44, .10), (.94, -.30, .24), (.88, 0, .24), (.94, .30, .24), (.52, .44, .10)]
            for rad, off, z in ring:
                V.append(c + (u * math.cos(a + off) + v * math.sin(a + off)) * rad * s + n * z * s); T.append(rad)
            F += [(k, k + 1, k + 2, k + 3), (k, k + 3, k + 4, k + 5)]
    return mesh(f'blossom{seed}', V, F, mat, T)

def leaf_cluster(seed, count, radius, size, mat):
    r = np.random.default_rng(seed); V, F = [], []
    for _ in range(count):
        n = r.normal(0, 1, 3); n /= np.linalg.norm(n); c = n * radius * r.uniform(.3, 1)
        d = n + r.normal(0, .6, 3); d /= np.linalg.norm(d); s = np.cross(d, r.normal(0, 1, 3)); s /= np.linalg.norm(s); L = size * r.uniform(.7, 1.3)
        k = len(V); V += [c, c + d * L * .5 + s * L * .3, c + d * L, c + d * L * .5 - s * L * .3]; F.append((k, k + 1, k + 2, k + 3))
    return mesh(f'leaf{seed}', V, F, mat, smooth_shade=False)

def rand_rot(n, r, tilt=.12):
    return np.stack([r.normal(0, tilt, n), r.normal(0, tilt, n), r.uniform(0, 2 * math.pi, n)], -1)

def blossoms_on(twigs, per, jitter, r, scale):
    P = np.array([t[0] for t in twigs]); P = np.repeat(P, per, 0) + r.normal(0, jitter, (len(P) * per, 3))
    n = len(P)
    return P, r.uniform(0, 6.28, (n, 3)), np.repeat(r.uniform(.75, 1.25, (n, 1)) * scale, 3, 1), r.integers(0, 6, n)

t0 = time.time()
GM, SM = grass_mat(), soil_mat()
STEM = leaf_mat('stem', (.060, .150, .030), (.110, .235, .050))

def sakura_assets():
    pale = petal_mat('sakura-a', (.84, .30, .43), (.95, .75, .81), .5)
    deep = petal_mat('sakura-b', (.76, .18, .33), (.92, .56, .68), .5)
    return assets('sakura', [blossom_cluster(50 + i, 15, .085, .034, pale if i % 3 else deep, None) for i in range(6)])

# ------------------------------------------------------------------ layers

def frustum(r, n, y0, y1, power, pad=3.0):
    """Points on the ground the camera can see, denser near the front."""
    y = y0 + (y1 - y0) * r.random(n)**power
    x = r.uniform(-1, 1, n) * (y * (W / 2) / FOCAL * 1.06 + pad)
    return x, y

def near_layer():
    r = np.random.default_rng(21)
    grid('soil-near', -26, 26, -1, 24, 620, 420, ground, SM, 1.3, path=True)
    tufts = assets('tufts', [tuft(100 + i, 46, .13, .20 + .03 * i, .42 + .05 * i, .0072, GM) for i in range(6)])
    n = 60000
    x, y = frustum(r, n, .7, 23, 1.6)
    open_ = off_path(x, y)
    keep = r.random(n) < .10 + .90 * open_
    x, y, open_ = x[keep], y[keep], open_[keep]; n = len(x)
    tall = .62 + .85 * fbm(x * .33, y * .33, 47, 4)
    s = r.uniform(.8, 1.25, n) * (1 + .012 * y)
    scatter('grass-near', np.stack([x, y, ground(x, y) - .02], -1), rand_rot(n, r),
            np.stack([s, s, s * tall * r.uniform(.8, 1.2, n) * (.22 + .78 * open_)], -1), r.integers(0, 6, n), tufts)
    # Cosmos in drifts, thick at the front, over a lower tier of small wildflowers.
    eye = plain_mat('eye', (.80, .42, .03)); stem = STEM
    pal = [petal_mat('c-pink', (.62, .06, .22), (.88, .30, .50)), petal_mat('c-white', (.86, .62, .70), (.93, .90, .92)),
           petal_mat('c-coral', (.55, .02, .05), (.90, .13, .16)), petal_mat('c-rose', (.45, .01, .12), (.78, .07, .27))]
    fl = assets('cosmos', [cosmos(200 + i, pal[i % 4], eye, stem) for i in range(12)])
    m = 34000
    x, y = frustum(r, m, 1.5, 23, 1.35)
    dens = fbm(x * .23, y * .23, 71, 4)
    keep = (r.random(m) < smooth(.40, .66, dens) * .60 + .05) & (off_path(x, y) > .75)
    x, y = x[keep], y[keep]; m = len(x)
    kind = np.clip((fbm(x * .28 + 9, y * .28, 83, 3) - .28) * 9, 0, 3.99).astype(int)
    kind = np.where(r.random(m) < .25, r.integers(0, 4, m), kind)
    s = r.uniform(.85, 1.35, m) * (1.10 + .012 * y)
    scatter('cosmos-near', np.stack([x, y, ground(x, y)], -1), rand_rot(m, r, .10), np.repeat(s[:, None], 3, 1), kind + 4 * r.integers(0, 3, m), fl)
    small = [petal_mat('d-white', (.90, .84, .70), (.94, .94, .92)), petal_mat('d-blue', (.55, .66, .95), (.16, .30, .86)), petal_mat('d-yellow', (.86, .50, .02), (.95, .74, .06))]
    lo = assets('small', [cosmos(260 + i, small[i % 3], eye, stem, (.20, .42), (.017, .023), 11 if i % 3 == 0 else 5) for i in range(9)])
    k = 40000
    x, y = frustum(r, k, 1.0, 20, 1.3)
    dens = fbm(x * .42 + 31, y * .42, 77, 4)
    keep = (r.random(k) < smooth(.46, .70, dens) * .55) & (off_path(x, y) > .4)
    x, y = x[keep], y[keep]; k = len(x)
    kind = np.clip((fbm(x * .5 + 3, y * .5, 89, 3) - .3) * 7.5, 0, 2.99).astype(int)
    s = r.uniform(.85, 1.4, k) * 1.15
    scatter('small-near', np.stack([x, y, ground(x, y)], -1), rand_rot(k, r, .12), np.repeat(s[:, None], 3, 1), kind + 3 * r.integers(0, 3, k), lo)
    cam.dof.use_dof = True; cam.dof.focus_distance = 9; cam.dof.aperture_fstop = 2.8
    print('near: flowers', m, 'small', k)

def mid_layer():
    r = np.random.default_rng(33)
    grid('soil-mid', -420, 420, 18, 470, 620, 380, ground, SM, 2.0, path=True)
    tufts = assets('tufts-mid', [tuft(300 + i, 60, .30, .26, .55 + .05 * i, .016, GM) for i in range(5)])
    n = 150000
    x, y = frustum(r, n, 19, 440, 2.7, 6)
    s = r.uniform(.8, 1.3, n) * (1 + .011 * y)
    low = .3 + .7 * off_path(x, y)
    scatter('grass-mid', np.stack([x, y, ground(x, y) - .04], -1), rand_rot(n, r), np.stack([s, s, r.uniform(.8, 1.25, n) * (1 + .0045 * y) * low * (.7 + .7 * fbm(x * .2, y * .2, 47, 4))], -1), r.integers(0, 5, n), tufts)
    # Flowers seen from far away: simple discs of petals.
    pal = [petal_mat('m-pink', (.66, .10, .28), (.90, .36, .54)), petal_mat('m-white', (.88, .72, .78), (.94, .92, .94)), petal_mat('m-coral', (.60, .03, .07), (.92, .16, .19))]
    eye = plain_mat('eye2', (.80, .42, .03))
    fl = assets('cosmos-mid', [cosmos(400 + i, pal[i % 3], eye, STEM) for i in range(6)])
    m = 60000
    x, y = frustum(r, m, 19, 230, 2.0, 4)
    dens = fbm(x * .055 + 3, y * .055, 91, 4)
    keep = (r.random(m) < smooth(.42, .66, dens) * .85) & (off_path(x, y) > .75)
    x, y = x[keep], y[keep]; m = len(x)
    s = r.uniform(.9, 1.35, m) * (1.15 + .014 * np.maximum(y - 26, 0))
    scatter('cosmos-far', np.stack([x, y, ground(x, y)], -1), rand_rot(m, r), np.repeat(s[:, None], 3, 1), r.integers(0, 6, m), fl)
    # The cherry tree.
    tx, ty = 11.0, 26.5
    segs, twigs = skeleton(12, 2.1, 6, 4, .72, .55, .30)
    bark = bark_mat()
    tr = link(tubes('sakura-wood', segs, bark, 9)); base = np.array([tx, ty, float(ground(tx, ty)) - .15])
    tr.location = base
    P, R_, Sx, I = blossoms_on(twigs, 5, .13, r, 1.35)
    scatter('sakura-bloom', P + base, R_, Sx, I, sakura_assets())
    print('mid: twigs', len(twigs), 'clusters', len(P), 'top', max(q[0][2] for q in twigs))
    # Petals lying on the grass under it.
    pm = petal_mat('fallen', (.86, .40, .54), (.94, .70, .78))
    V = [(-.012, 0, 0), (0, -.010, .003), (.012, 0, 0), (0, .010, .003)]
    fallen = assets('fallen', [mesh('petal', V, [(0, 1, 2, 3)], pm, [0, .6, 1, .6])])
    k = 26000; a = r.uniform(0, 6.28, k); q = 7.5 * np.sqrt(r.random(k)) * r.uniform(.4, 1.25, k)
    x, y = tx + np.cos(a) * q * 1.25, ty + np.sin(a) * q
    scatter('fallen-petals', np.stack([x, y, ground(x, y) + r.uniform(.12, .5, k)], -1), r.uniform(-.9, .9, (k, 3)), np.repeat(r.uniform(1.3, 2.4, (k, 1)), 3, 1), np.zeros(k, int), fallen)
    # Broadleaf trees further down the slope.
    lm = [leaf_mat('leaf-a', (.040, .125, .022), (.135, .290, .045)), leaf_mat('leaf-b', (.030, .100, .030), (.095, .225, .050))]
    leaves = [assets(f'leaves{q}', [leaf_cluster(600 + 10 * q + i, 34, .34, .20, lm[q]) for i in range(6)]) for q in (0, 1)]
    spots = [(-34, 92, 1.0, 0), (-43, 101, 1.15, 1), (-27, 112, .9, 1), (52, 118, 1.1, 0), (63, 126, 1.25, 1), (-78, 168, 1.2, 0), (-92, 176, 1.3, 1), (-66, 186, 1.1, 1), (18, 196, 1.15, 0), (6, 205, 1.0, 1), (120, 232, 1.4, 0), (104, 224, 1.2, 1), (-150, 262, 1.4, 0), (-128, 274, 1.5, 1), (-19, 148, 1.0, 0), (34, 158, 1.1, 1), (84, 176, 1.2, 0), (-52, 224, 1.2, 0), (-36, 236, 1.3, 1), (58, 262, 1.4, 0), (-8, 288, 1.4, 1), (152, 300, 1.6, 1), (-196, 318, 1.6, 0)]
    pinks = [(-58, 128, 1.1), (-23, 171, 1.0), (40, 206, 1.15), (-104, 214, 1.3), (-70, 262, 1.3), (22, 252, 1.2), (96, 288, 1.4)]
    sak = ASSETS['sakura']
    for j, (x, y, sc, q) in enumerate(spots):
        sg, tw = skeleton(700 + j, 2.6, 5, 3, .6, 1.0, .26)
        b = np.array([x, y, float(ground(x, y)) - .2])
        w = link(tubes(f'wood{j}', sg, bark, 5)); w.location = b; w.scale = (sc,) * 3
        P, R_, Sx, I = blossoms_on(tw, 4, .28, r, 1.35)
        scatter(f'leaves-{j}', P * sc + b, R_, Sx * sc, I, leaves[q])
    for j, (x, y, sc) in enumerate(pinks):
        sg, tw = skeleton(760 + j, 2.0, 5, 3, .7, .6, .24)
        b = np.array([x, y, float(ground(x, y)) - .2])
        w = link(tubes(f'pinkwood{j}', sg, bark, 5)); w.location = b; w.scale = (sc,) * 3
        P, R_, Sx, I = blossoms_on(tw, 4, .26, r, 3.6)
        scatter(f'pink-{j}', P * sc + b, R_, Sx * sc, I, sak)

def far_layer():
    r = np.random.default_rng(45)
    def hills(x, y):
        base = (fbm(x * .0021 + 7.7, y * .0021, 131, 5) - .30) * 300 * smooth(420, 1300, y)
        return np.maximum(base, -6) + ground(x, np.minimum(y, 470.)) * (1 - smooth(470, 900, y))
    grid('soil-far', -1900, 1900, 400, 2300, 380, 260, hills, SM, 1.4)
    fm = forest_mat()
    blobs = []
    for i in range(5):
        q = np.random.default_rng(900 + i); parts = []
        import bmesh
        bm = bmesh.new()
        for _ in range(6):
            g = bmesh.ops.create_icosphere(bm, subdivisions=3, radius=q.uniform(2.1, 3.3))
            off = Vector((q.uniform(-2.2, 2.2), q.uniform(-2.2, 2.2), q.uniform(3.6, 8.4)))
            for v in g['verts']:
                k = v.co.normalized(); v.co *= 1 + .30 * (fbm(np.array(k.x * 2.6 + i), np.array(k.y * 2.6 + k.z * 1.9), 7) - .5) * 2; v.co += off
        me = bpy.data.meshes.new(f'crown{i}'); bm.to_mesh(me); bm.free(); me.materials.append(fm)
        me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool)); blobs.append(bpy.data.objects.new(f'crown{i}', me))
    crowns = assets('crowns', blobs)
    n = 120000
    x, y = frustum(r, n, 430, 2250, 1.5, 20)
    z = hills(x, y)
    keep = (fbm(x * .0045, y * .0045, 151, 4) + .22 * smooth(5, 60, z)) > .50
    x, y, z = x[keep], y[keep], z[keep]; n = len(x)
    s = r.uniform(.8, 1.45, n) * (1 + .00018 * y)
    scatter('forest', np.stack([x, y, z - 1.0], -1), rand_rot(n, r, .05), np.stack([s, s, s * r.uniform(.85, 1.25, n)], -1), r.integers(0, 5, n), crowns)
    def range_(seed, y0, depth, height, f, floor):
        def fn(x, y):
            # Bend the noise a little so the ridges wander instead of running straight.
            wx = x + (fbm(x * f * .9 + 3, y * f * .9, seed + 40, 4) - .5) * .9 / f
            wy = y + (fbm(x * f * .9, y * f * .9 + 8, seed + 60, 4) - .5) * .9 / f
            crest = 1 - np.sqrt((vnoise(wx * f + seed, wy * f + 2, seed) * 2 - 1)**2 + .006)
            spur = 1 - np.abs(vnoise(wx * f * 2.3 + seed, wy * f * 2.3, seed + 3) * 2 - 1)
            fine = ridged(wx * f * 4.6, wy * f * 4.6, seed + 7, 6)
            broad = floor + (1 - floor) * fbm(x * f * .55 + seed, y * 0 + seed, seed + 5, 3) * 1.5
            t = (y - y0) / depth
            env = smooth(0, .55, t) * (1 - .55 * smooth(.62, 1, t))
            base = .60 * crest**1.1 + .22 * spur * crest
            for _ in range(3):                      # round off the needles where ridges cross
                for ax in (0, 1):
                    q = np.pad(base, [(3, 3) if ax == k else (0, 0) for k in (0, 1)], mode='edge')
                    base = sum(np.take(q, np.arange(base.shape[ax]) + o, axis=ax) for o in range(7)) / 7
            rough = fbm(wx * f * 7, wy * f * 7, seed + 8, 5) - .5
            return (base + (.07 * fine + .20 * rough) * (.30 + crest)) * height * broad * env - 20
        return fn
    grid('range-1', -4400, 4400, 2300, 4600, 900, 300, range_(31, 2300, 2300, 820, .00080, .35), mountain_mat())
    grid('range-2', -9800, 9800, 5200, 9800, 1100, 320, range_(53, 5200, 4600, 2700, .00036, .46), mountain_mat(1750))
    print('far: crowns', n)

if A.layer in ('near', 'all'): near_layer()
if A.layer in ('mid', 'all'): mid_layer()
if A.layer in ('far', 'all'): far_layer()
print(f'built in {time.time() - t0:.1f}s')

if A.sway:
    # Nothing at the root, most at the tip, and more for plants close to the camera.
    # The cherry tree moves with height above its base; soil, hills and mountains stay still.
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0
    so.hide_render = True
    cam.dof.use_dof = False
    S.cycles.use_denoising = False
    base_z = float(ground(11.0, 26.5))
    for m in bpy.data.materials:
        t = m.node_tree; t.nodes.clear()
        new = lambda kind, **kw: [n := t.nodes.new('ShaderNode' + kind), [setattr(n, k, v) for k, v in kw.items()]][0]
        def calc(op, a, b):
            n = new('Math', operation=op, use_clamp=op not in ('DIVIDE', 'SUBTRACT'))
            for slot, v in zip(n.inputs, (a, b)):
                if hasattr(v, 'links'): t.links.new(v, slot)
                else: slot.default_value = v
            return n.outputs[0]
        def height(vec):
            n = new('SeparateXYZ'); t.links.new(vec, n.inputs[0]); return n.outputs['Z'], n.outputs['Y']
        out, em = new('OutputMaterial'), new('Emission')
        t.links.new(em.outputs[0], out.inputs['Surface'])
        em.inputs['Color'].default_value = (0, 0, 0, 1)
        kind = m.name.split('-')[0].split('.')[0]
        if kind in ('grass', 'c', 'd', 'm', 'eye', 'eye2', 'stem'):
            z, _ = height(new('TexCoord').outputs['Object'])
            tip = calc('POWER', calc('MULTIPLY', z, 1 / .55), 1.4)
            near = calc('MULTIPLY', calc('DIVIDE', 5.5, new('CameraData').outputs['View Distance']), 1)
            t.links.new(calc('MULTIPLY', tip, near), em.inputs['Color'])
        elif kind in ('sakura', 'bark'):
            z, y = height(new('NewGeometry').outputs['Position'])
            up = calc('MULTIPLY', calc('SUBTRACT', z, base_z + 1.5) if base_z + 1.5 > 0 else z, 1 / 6.5)
            here = calc('LESS_THAN', y, 45.0)
            t.links.new(calc('MULTIPLY', calc('POWER', up, 1.2), here), em.inputs['Color'])
    A.tag, A.tod = '', 'sway'

if A.crop:
    x0, y0, x1, y1 = (float(q) for q in A.crop.split(','))
    S.render.use_border = S.render.use_crop_to_border = True
    S.render.border_min_x, S.render.border_max_x = x0 / W, x1 / W
    S.render.border_min_y, S.render.border_max_y = 1 - y1 / H, 1 - y0 / H

os.makedirs(A.out, exist_ok=True)
S.render.filepath = os.path.join(A.out, f'{A.layer}-{A.tod}{A.tag}.exr')
t1 = time.time()
bpy.ops.render.render(write_still=True)
print(f'rendered {A.layer} {A.tod} at {A.scale}% / {A.spp} spp in {time.time() - t1:.1f}s')
