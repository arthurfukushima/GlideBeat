"""Builds the dancer and writes src/dancer/dancer.glb.

    blender -b --factory-startup -P art/dancer/build.py            (add  -- --save  to keep a .blend file to look at)

Shapes come from the model sheet (sheet.jpg): body.py has the body and clothes, head.py the head, hair.py the hair,
ink.py the drawn lines, rig.py the skeleton. Raw surfaces are cached in the temp folder, each until its own shape changes."""
import hashlib
import inspect
import os
import sys
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import body
import hair
import head as skull
import ink
import rig
from pack import pack
from shapes import FLOOR, MIDDLE, SCALE, SIDE, settle, slope, smooth, spline, surface

OUT = os.path.join(HERE, '..', '..', 'src', 'dancer', 'dancer.glb')
COLOURS = {'skin': '#fbe2cc', 'cloth': '#f0e3d0', 'hair': '#f4e5c3', 'hair_under': '#cdb190', 'hair_low': '#e3cba6', 'hair_end': '#e2cfae', 'shine': '#fdf6e2', 'ink': '#4d2b20'}
t0 = time.time()
log = lambda *a: print(f'[{time.time() - t0:5.1f}s]', *a, flush=True)


def rgb(h):
    """Linear colour from a hex code."""
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


# ---------------------------------------------------------------- surfaces

ONE = threading.Lock()


def thin(v, f, faces, symmetric=False):
    """Fewer triangles where the surface is flat."""
    me = bpy.data.meshes.new('t')
    me.from_pydata(v.tolist(), [], f.tolist())
    ob = bpy.data.objects.new('t', me)
    bpy.context.collection.objects.link(ob)
    m = ob.modifiers.new('d', 'DECIMATE')
    m.ratio = min(1, faces / (len(f) * 2))
    m.use_symmetry = symmetric
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    ev.calc_loop_triangles()
    nv = np.empty(len(ev.vertices) * 3, np.float32)
    ev.vertices.foreach_get('co', nv)
    nf = np.empty(len(ev.loop_triangles) * 3, np.int32)
    ev.loop_triangles.foreach_get('vertices', nf)
    bpy.data.objects.remove(ob)
    nf = nf.reshape(-1, 3)
    _, first = np.unique(np.sort(nf, 1), axis=0, return_index=True)   # thinning can leave the same triangle twice
    return nv.reshape(-1, 3).astype(float), nf[np.sort(first)]


def untangle(field, v, f):
    """Smooths out the few triangles that thinning folded over: seen from outside they would show as ink."""
    v, n = v.copy(), slope(field, v)
    for _ in range(12):
        c = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
        m = n[f].sum(1)
        bad = (c * m).sum(1) < .35 * np.linalg.norm(c, axis=1) * np.linalg.norm(m, axis=1)
        if not bad.any():
            break
        move = np.unique(f[bad])
        total, count = np.zeros_like(v), np.zeros(len(v))
        for a, b in ((0, 1), (1, 2), (2, 0)):
            np.add.at(total, f[:, a], v[f[:, b]])
            np.add.at(total, f[:, b], v[f[:, a]])
            np.add.at(count, f[:, a], 1)
            np.add.at(count, f[:, b], 1)
        v[move] = settle(field, v[move] * .4 + .6 * total[move] / count[move][:, None])
        n[move] = slope(field, v[move])
    return v


# field, box to look in, mirrored, triangles to keep, fineness
PARTS = {
    'upper': (body.upper, (-286, FLOOR - 862, -72), (0, FLOOR - 405, 92), True, 9000, 2.0),
    'leg': (body.leg, (-118, -3, -66), (-4, FLOOR - 786, 92), False, 3400, 2.0),
    'shorts': (body.shorts, (-122, FLOOR - 862, -80), (0, FLOOR - 686, 84), True, 3200, 2.0),
    'head': (skull.head, (-80, FLOOR - 444, -100), (0, FLOOR - 236, 92), True, 8000, 1.5),
}


def made(name):
    """One blended surface as a light mesh: points, triangles, normals. Kept until its shape changes."""
    field, lo, hi, both, count, fine = PARTS[name]
    src = b''.join(open(os.path.join(HERE, f), 'rb').read() for f in ('shapes.py', 'head.py' if name == 'head' else 'body.py'))
    src += repr(PARTS[name][1:]).encode() + ''.join(map(inspect.getsource, (thin, untangle, made))).encode()
    path = os.path.join(tempfile.gettempdir(), f'glidebeat-dancer-{name}-{hashlib.md5(src).hexdigest()}.npz')
    if not os.path.exists(path):
        raw = surface(field, lo, hi, fine, both)
        with ONE:   # Blender itself works on one mesh at a time
            v, f = thin(*raw, count, both)
        # The shapes only describe the left half; the right one is its reflection.
        half = (lambda q: field(np.c_[-np.abs(q[:, 0]), q[:, 1:]])) if both else field
        v = settle(half, v)
        if name != 'shorts':
            v = untangle(half, v, f)
        np.savez(path, v, f, skull.head_normals(v, half) if name == 'head' else slope(half, v))
    d = np.load(path)
    return tuple(d[k] for k in d.files)


def tris(f):
    f = np.asarray(f)
    if f.shape[1] == 4:
        f = np.r_[f[:, [0, 1, 2]], f[:, [0, 2, 3]]]
    return f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]


def normals(v, f):
    """Smooth normals; points in the same place share one."""
    n = np.zeros_like(v)
    c = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for i in range(3):
        np.add.at(n, f[:, i], c)
    _, same = np.unique(np.round(v, 3), axis=0, return_inverse=True)
    same = same.ravel()
    s = np.zeros((same.max() + 1, 3))
    np.add.at(s, same, n)
    n = s[same]
    return n / np.maximum(np.linalg.norm(n, axis=1), 1e-9)[:, None]


class Layer:
    """Everything that shares one material."""

    def __init__(self):
        self.v, self.f, self.n, self.c, self.w, self.uv, self.solid, self.count = [], [], [], [], [], [], [], 0

    def add(self, v, f, colour, weights, n=None, uv=None, ink=1.0, solid=True):
        """ink: how much of the outline each point gets. It travels in the colour's fourth channel.
        solid: whether drawn lines can lie on it."""
        f = tris(f)
        self.solid.append(np.full(len(f), solid))
        used, f = np.unique(f, return_inverse=True)   # points nobody uses are left out
        f = f.reshape(-1, 3)
        pick = lambda x: x if x is None or np.ndim(x) == 0 else np.asarray(x)[used]
        v, weights, n, uv, ink = v[used], weights[used], pick(n), pick(uv), pick(ink)
        colour = colour if np.ndim(colour) == 1 else colour[used]
        self.v.append(v)
        self.f.append(f + self.count)
        self.n.append(normals(v, f) if n is None else n)
        self.c.append(np.c_[np.broadcast_to(colour, (len(v), 3)), np.broadcast_to(ink, len(v))])
        self.w.append(weights)
        self.uv.append(np.zeros((len(v), 2)) if uv is None else uv)
        self.count += len(v)

    def done(self):
        v, f, n, c, w, uv = (np.concatenate(x) for x in (self.v, self.f, self.n, self.c, self.w, self.uv))
        return v, f, n, c, rig.four(w), uv


def tint(v, base, patches):
    """Adds soft colour patches given in the front view, mirrored."""
    c = np.tile(rgb(base), (len(v), 1))
    row = FLOOR - v[:, 1]
    for _, (x, r), (sx, sy), col, k in patches:
        d = np.hypot((np.abs(v[:, 0]) - abs(x - MIDDLE)) / sx, (row - r) / sy)
        a = (k * (1 - smooth(.25, 1, d)) * smooth(-10, 15, v[:, 2] + 30))[:, None]
        c = c * (1 - a) + rgb(col) * a
    return c


mirrored = lambda v, f: (v * [-1, 1, 1], np.asarray(f)[:, ::-1])

# ---------------------------------------------------------------- build
with ThreadPoolExecutor(4) as pool:
    R = dict(zip(PARTS, pool.map(made, PARTS)))
log('surfaces', {k: len(x[1]) for k, x in R.items()})
skin, head, cloth, mane, locks, lines, face = (Layer() for _ in range(7))

v, f, n = R['upper']
# What the camisole hides is left out.
row = FLOOR - v[:, 1]
under = (row > body.cami_top(body.cami_angle(v)) + 15) & (body.fabric(v) < -1) & (row < 700)
f = f[~under[f].all(1)]
c = tint(v, COLOURS['skin'], ink.BLUSH)
tips = smooth(815, 850, row)[:, None] * .45
plain = (np.abs(v[:, 0]) < 24) & (row > 484) & (v[:, 2] > 0)   # nothing on the chest needs an outline
skin.add(v, f, c * (1 - tips) + rgb('#f3b9a2') * tips, rig.upper(v), n, ink=~plain)

v, f, n = R['leg']
f = f[~(v[:, 1] > FLOOR - 840)[f].all(1)]
toes = (smooth(1300, 1332, FLOOR - v[:, 1]) * smooth(35, 70, v[:, 2]))[:, None] * .4
c = tint(v, COLOURS['skin'], ink.BLUSH) * (1 - toes) + rgb('#f3b9a2') * toes
hidden = smooth(856, 862, FLOOR - v[:, 1])
skin.add(v, f, c, rig.lower(v), n, ink=hidden)
v, f = mirrored(v, f)
skin.add(v, f, c, rig.lower(v), n * [-1, 1, 1], ink=hidden)

v, f, n = R['head']
# So is the scalp under the hair.
f = f[~(((v[:, 2] < -36) & (v[:, 1] > FLOOR - 395)) | (v[:, 1] > FLOOR - 285))[f].all(1)]
c = np.tile(rgb(COLOURS['skin']), (len(v), 1))
real = slope(skull.head, np.c_[-np.abs(v[:, 0]), v[:, 1:]])
# The head takes no shadow from the light, as on the sheet; what is dark is painted: under the jaw, and the ears seen from the front.
dark = smooth(.8, .97, -real[:, 1]) * smooth(424, 430, FLOOR - v[:, 1])
ear = smooth(62, 66, np.abs(v[:, 0])) * smooth(.1, .6, real[:, 2]) * smooth(338, 346, FLOOR - v[:, 1]) * .8
c = c * (1 - dark[:, None]) + rgb(COLOURS['skin']) * rgb('#e5cec9') * dark[:, None]
c = c * (1 - ear[:, None]) + rgb('#e6b7a3') * ear[:, None]
# Behind the ears the hair begins.
scalp = smooth(18, 24, -v[:, 2]) * (1 - smooth(394, 400, FLOOR - v[:, 1])) * (np.abs(v[:, 0]) < 64)
c = c * (1 - scalp[:, None]) + rgb(COLOURS['hair_under']) * scalp[:, None]
head.add(v, f, c, rig.rigid(v, 'head'), n)
f, uv = skull.face_patch(v, f)
face.add(v, f, np.ones(3), rig.rigid(v, 'head'), n, uv)
log('skin', skin.count)

v, f = body.camisole()
cloth.add(v, f, rgb(COLOURS['cloth']), rig.upper(v, .8), ink=np.arange(len(v)) >= 64 * 3)   # the top edge gets its own line below
for s in (-1, 1):
    v, f = body.strap(s)
    i = np.repeat(np.arange(len(v) // 5), 5)
    cloth.add(v, f, rgb(COLOURS['cloth']), rig.upper(v, .35), ink=smooth(.5, 2.5, np.minimum(i, i.max() - i)))
v, f, n = R['shorts']
n[:, 1] = np.where(v[:, 1] > FLOOR - 836, np.maximum(n[:, 1], -.15), n[:, 1])   # no hard shadow between the legs
n /= np.linalg.norm(n, axis=1)[:, None]
cloth.add(v, f, rgb(COLOURS['cloth']), rig.soften(rig.lower(v), f, rig.around_seat(v), 24), n)
log('cloth', cloth.count)


def ends(v):
    k = smooth(560, 690, FLOOR - v[:, 1])[:, None] * .8
    return rgb(COLOURS['hair']) * (1 - k) + rgb(COLOURS['hair_end']) * k


def crown(v):
    """Normals of the smooth top of the hair, for locks that only fill it."""
    n = v - [0, FLOOR - 330, SIDE - 1293]
    n[:, 2] = np.maximum(n[:, 2], 30)
    n /= np.array([240, 104, 103]) ** 2
    return n / np.linalg.norm(n, axis=1)[:, None]


v, f, tone, wave, line, hem = hair.body_shell()
# Its lower edge curls in under the fringe; that is not meant to be seen as a crease.
n, top = normals(v, tris(f)), (hem * smooth(0, 20, v[:, 2]))[:, None]
n = n * (1 - top) + crown(v) * top
low = (.6 * smooth(.1, .9, wave) * (1 - smooth(515, 552, FLOOR - v[:, 1])))[:, None]
mane.add(v, f, np.where(tone[:, None] > 0, rgb(COLOURS['hair_under']), ends(v) * (1 - low) + rgb(COLOURS['hair_low']) * low), rig.long_hair(v), n / np.linalg.norm(n, axis=1)[:, None], ink=line)
for name, v, f, edge in hair.locks():
    n = normals(v, tris(f))
    k = np.linalg.norm(edge, axis=1) > .5
    i = np.arange(len(v)) // 7
    if 'loop' in name:
        # Flat strands: only their drawn edges get an outline, so they vanish into the hair from other sides.
        fade = smooth(0, 3, i) * (smooth(0, 3, i.max() - i) if 'closed' in name else 1)
        if 'back' in name:
            n = n * .5 + [0, 0, -.85]
        locks.add(v, f, ends(v), rig.hair(v, name), np.where(k[:, None], edge, n), ink=k * fade, solid='back' in name)
    elif name == 'tip behind':
        # Grows out of the shade under the hair.
        g = smooth(.1, .55, i / i.max())
        locks.add(v, f, rgb(COLOURS['hair_under']) * (1 - g[:, None]) + ends(v) * g[:, None], rig.hair(v, name), n, ink=smooth(.1, .4, i / i.max()), solid=False)
    elif name == 'shoulder':
        # Its outer edge lies on the hair behind it until the curl at its end.
        outer = np.isin(np.arange(len(v)) % 7, (3, 4, 5))
        locks.add(v, f, ends(v), rig.hair(v, name), n, ink=np.where(outer, smooth(.6, .75, i / i.max()), 1), solid=False)
    elif name.startswith('fringe'):
        # Thinner lines inside the drawing than round it; each edge starts where its line does on the sheet.
        # The middle of a lock only gets a line in profile, all the way up.
        left, right = hair.FRINGE[int(name[6:])][-1]
        start = np.array([left, 274, 274, 274, right, right, left])[np.arange(len(v)) % 7]
        locks.add(v, f, ends(v), rig.hair(v, name), n, ink=np.where(k | (name[6:] in '24'), .75, .2) * smooth(-4, 16, FLOOR - v[:, 1] - start))
    elif name == 'temple':
        locks.add(v, f, ends(v), rig.hair(v, name), crown(v), ink=0)
    elif name == 'nape':
        locks.add(v, f, rgb(COLOURS['hair_under']), rig.long_hair(v), np.tile([0, .6, .8], (len(v), 1)), ink=0, solid=False)
    elif name == 'side0':
        # Its root lies under the fringe and melts into the hair above.
        g = smooth(.16, .34, i / i.max())
        locks.add(v, f, ends(v), rig.hair(v, name), n * g[:, None] + crown(v) * (1 - g[:, None]), ink=g)
    elif name == 'tip':
        # Its root sinks through the hair; from inside that part belongs to the shade there.
        g = (smooth(0, .3, n[:, 2]) * (1 - smooth(.3, .6, i / i.max())))[:, None]
        locks.add(v, f, rgb(COLOURS['hair_under']) * g + ends(v) * (1 - g), rig.hair(v, name), n)
    else:
        locks.add(v, f, ends(v), rig.hair(v, name), n)
log('hair', mane.count + locks.count)

# ---------------------------------------------------------------- lines on the surface
solid = []
for layer in (skin, head, cloth, mane, locks):
    V, F, N, _, W, _ = layer.done()
    F = F[np.concatenate(layer.solid)]
    solid.append((BVHTree.FromPolygons(V.tolist(), F.tolist()), F, N, W, V))


def hit(p, d, on=slice(None)):
    """First surface met from p along d: position, normal, weights, and the normal of the bare shape."""
    best = None
    for tree, F, N, W, V in solid[on]:
        q, _, i, dist = tree.ray_cast(Vector(p), Vector(d))
        if q is not None and (best is None or dist < best[0]):
            best = (dist, np.array(q), i, F, N, W, V)
    if best is None:
        return None
    _, q, i, F, N, W, V = best
    a, b, c = V[F[i]]
    m = np.stack([b - a, c - a], 1)
    s, t = np.linalg.lstsq(m, q - a, rcond=None)[0]
    k = np.clip([1 - s - t, s, t], 0, 1)
    k /= k.sum()
    n = k @ N[F[i]]
    g = np.cross(b - a, c - a)
    g *= -np.sign(g @ np.asarray(d, float)) / max(np.linalg.norm(g), 1e-9)
    return q, n / max(np.linalg.norm(n), 1e-9), k @ W[F[i]], g


HEAD = slice(1, 2)


def along(points, width, colour, layer, start, direction, taper=.55, n=None, on=slice(None)):
    """A tapering line laid on the first surface met from each point."""
    pts = np.asarray(points, float)
    n = n or max(5, int(np.linalg.norm(np.diff(pts, axis=0), axis=1).sum() / 5))
    P = spline(pts, n)
    hits = [hit(start(p), direction, on) for p in P]
    if any(h is None for h in hits):
        return False
    q = np.array([h[0] for h in hits])
    if np.linalg.norm(np.diff(q, axis=0), axis=1).max() > 18:
        return False
    nr, w = np.array([h[1] for h in hits]), np.array([h[2] for h in hits])
    d = np.gradient(q, axis=0)
    side = np.cross(d, nr)
    side /= np.maximum(np.linalg.norm(side, axis=1), 1e-9)[:, None]
    half = (width / 2 * np.sin(np.linspace(.12, np.pi - .12, n)) ** taper)[:, None]
    q = q + nr * .45
    v = np.concatenate([q - side * half, q + side * half])
    f = np.array([(i, i + 1, n + i + 1, n + i) for i in range(n - 1)])
    fn = np.cross(v[f[0][2]] - v[f[0][0]], v[f[0][3]] - v[f[0][1]])
    layer.add(v, f if fn @ nr[0] > 0 else f[:, ::-1], rgb(colour), np.r_[w, w], np.tile([h[3] for h in hits], (2, 1)))
    return True


def fill(points, colour, layer, start, direction, on=slice(None), lift=.25):
    """A flat patch of colour, given by its outline, laid on the surface."""
    P = spline([*points, points[0]], 25)[:-1]
    P = np.r_[P, (P + P.mean(0)) / 2, [P.mean(0)]]
    hits = [hit(start(p), direction, on) for p in P]
    if any(h is None for h in hits):
        return False
    n, w, k = np.array([h[1] for h in hits]), np.array([h[2] for h in hits]), 24
    v = np.array([h[0] for h in hits]) + n * lift
    f = [(i, (i + 1) % k, k + (i + 1) % k, k + i) for i in range(k)] + [(k + i, k + (i + 1) % k, 2 * k, 2 * k) for i in range(k)]
    f = np.array(f)
    fn = np.cross(v[f[:k, 2]] - v[f[:k, 0]], v[f[:k, 3]] - v[f[:k, 1]]).sum(0)
    layer.add(v, f if fn @ n.mean(0) > 0 else f[:, ::-1], rgb(colour), w, n)
    return True


def cord(points, weights, r=1.5, closed=False):
    """An ink line with a body, for edges that have to show from every side."""
    p = np.asarray(points, float)
    n = len(p)
    d = np.roll(p, -1, 0) - np.roll(p, 1, 0) if closed else np.gradient(p, axis=0)
    d /= np.maximum(np.linalg.norm(d, axis=1), 1e-9)[:, None]
    a = np.cross(d, [0.31, 0.2, 0.93])
    a /= np.maximum(np.linalg.norm(a, axis=1), 1e-9)[:, None]
    b = np.cross(d, a)
    k = 5
    t = np.arange(k) / k * 2 * np.pi
    size = r * np.ones(n) if closed else r * np.clip(np.sin(np.linspace(.35, np.pi - .35, n)) * 1.8, 0, 1)
    off = a[:, None] * np.cos(t)[None, :, None] + b[:, None] * np.sin(t)[None, :, None]
    v = (p[:, None] + off * size[:, None, None]).reshape(-1, 3)
    m = n if closed else n - 1
    f = np.array([(i * k + j, i * k + (j + 1) % k, (i + 1) % n * k + (j + 1) % k, (i + 1) % n * k + j) for i in range(m) for j in range(k)])
    q = v[f[0]]
    if np.cross(q[2] - q[0], q[3] - q[1]) @ off[0, 0] < 0:
        f = f[:, ::-1]
    lines.add(v, f, rgb(COLOURS['ink']), np.repeat(weights(p), k, 0), off.reshape(-1, 3))


deg = np.radians
for a0, a1 in ((-45, 45), (69, 126), (-126, -69), (138, 222)):
    a = np.linspace(deg(a0), deg(a1), 30)
    cord(body.cami_ring(body.cami_top(a) + .5, a, .2), lambda p: rig.upper(p, .8))
a = np.linspace(0, 2 * np.pi, 64, endpoint=False)
cord(body.cami_ring(body.cami_bottom(a) - .2, a, .2), lambda p: rig.upper(p, .8), closed=True)
for s in (-1, 1):
    v, _ = body.strap(s)
    for j in (0, 2):
        cord(v.reshape(-1, 5, 3)[1:-1, j], lambda p: rig.upper(p, .35), 1.4)
a = np.linspace(0, 2 * np.pi, 40, endpoint=False)
row = np.full(40, 848.0)
for _ in range(4):
    p = body.ring(body.SHORT_LEG, row, a, -body.INK, 2.1)
    row = 850 - ((p[:, 0] + 60) / 54) ** 2 * 6 - .6
cord(p, rig.lower, closed=True)
cord(p * [-1, 1, 1], rig.lower, closed=True)

# The chin's shadow on the neck: a crisp patch in the skin's own shadow tone.
a, k = np.radians(np.linspace(-100, 100, 21)), np.linspace(0, 1, 6)
low = 460 - 26 * np.abs(a / a[-1]) ** 1.5
row = 424 + (low - 424) * k[:, None]
v = settle(body.upper, body.ring(body.NECK_T, row.ravel(), np.tile(a, 6), -1.2), 3)
n = slope(body.upper, v)
f = np.array([(j * 21 + i, (j + 1) * 21 + i, (j + 1) * 21 + i + 1, j * 21 + i + 1) for j in range(5) for i in range(20)])
lines.add(v + n * .3, f, rgb(COLOURS['skin']) * rgb('#e5cec9'), rig.upper(v), n)

VIEWS = {
    'front': [(lambda p: (p[0] - MIDDLE, FLOOR - p[1], 300), (0, 0, -1))], 'back': [(lambda p: (ink.BACK - p[0], FLOOR - p[1], -300), (0, 0, 1))],
    'side': [(lambda p: (-300, FLOOR - p[1], SIDE - p[0]), (1, 0, 0)), (lambda p: (300, FLOOR - p[1], SIDE - p[0]), (-1, 0, 0))],
}
lost = [('ear', pts[0]) for pts, c in ink.EAR_FILLS for start, d in VIEWS['side'] if not fill(pts, c, lines, start, d, HEAD)]
lost += [('ear', pts[0]) for pts, w, c in ink.EAR_LINES for start, d in VIEWS['side'] if not along(pts, w, c, lines, start, d, on=HEAD)]
lost += [(view, pts[0]) for view, pts, w, c in ink.STROKES for start, d in VIEWS[view] if not along(pts, w, c, lines, start, d)]
log('lines', lines.count, 'left out', lost)
for view, pts, w in ink.WAVE_SHINE:
    for q in ([pts, ink.flip(pts)] if view == 'front' else [pts]):
        for start, d in VIEWS[view]:
            along(q, w, COLOURS['shine'], lines, start, d, 1.3)

for x, top, bot in ink.shine():
    # Rows of points across the band, dropped onto the hair from outside.
    steps, fine = 6, np.linspace(0, len(x) - 1, 2 * len(x) - 1)
    x, top, bot = (np.interp(fine, np.arange(len(x)), y) for y in (x, top, bot))
    a = np.radians(np.tile(x, steps))
    rows = np.concatenate([top + (bot - top) * i / (steps - 1) for i in range(steps)])
    base = hair.shell(a, rows, 40)
    axis = np.c_[np.zeros(len(a)), FLOOR - rows, np.full(len(a), SIDE - 1293.0)]
    hits = [hit(p, tuple((o - p) / np.linalg.norm(o - p))) for p, o in zip(base, axis)]
    if any(h is None for h in hits):
        continue
    nr = np.array([h[1] for h in hits])
    v = np.array([h[0] for h in hits]) + nr * .7
    k = len(x)
    f = np.array([(j * k + i, (j + 1) * k + i, (j + 1) * k + i + 1, j * k + i + 1) for j in range(steps - 1) for i in range(k - 1)])
    fn = np.cross(v[f[3][2]] - v[f[3][0]], v[f[3][3]] - v[f[3][1]])
    lines.add(v, f if fn @ nr[3] > 0 else f[:, ::-1], rgb(COLOURS['shine']), np.array([h[2] for h in hits]), np.array([h[3] for h in hits]))

# ---------------------------------------------------------------- Blender scene and export
to_blender = lambda p: np.stack([p[..., 0], -p[..., 2], p[..., 1]], -1)
bpy.ops.wm.read_factory_settings(use_empty=True)
arm = bpy.data.armatures.new('Dancer')
rigob = bpy.data.objects.new('Dancer', arm)
bpy.context.collection.objects.link(rigob)
bpy.context.view_layer.objects.active = rigob
bpy.ops.object.mode_set(mode='EDIT')
for name, p in rig.BONES.items():
    b = arm.edit_bones.new(name)
    b.head = Vector(to_blender(np.asarray(p)) * SCALE)
    b.tail = b.head + Vector((0, 0, .03))
bpy.ops.object.mode_set(mode='OBJECT')

total = 0
for name, layer in dict(skin=skin, headskin=head, cloth=cloth, mane=mane, locks=locks, lines=lines, face=face).items():
    V, F, N, C, W, UV = layer.done()
    total += len(F)
    me = bpy.data.meshes.new(name)
    me.from_pydata((to_blender(V) * SCALE).tolist(), [], F.tolist())
    if me.validate(verbose=True):
        log(name, 'had broken faces')
    me.polygons.foreach_set('use_smooth', np.ones(len(F), bool))
    if name == 'face':
        uv = me.uv_layers.new(name='UVMap')
        uv.data.foreach_set('uv', UV[F.ravel()].astype(np.float32).ravel())
    else:
        col = me.color_attributes.new('Col', 'BYTE_COLOR', 'POINT')
        col.data.foreach_set('color', C.astype(np.float32).ravel())
    me.normals_split_custom_set_from_vertices(to_blender(N).tolist())
    me.materials.append(bpy.data.materials.new(name))
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    for j, bone in enumerate(rig.NAMES):
        idx = np.where(W[:, j] > 0)[0]
        if len(idx):
            g = ob.vertex_groups.new(name=bone)
            for i in idx:
                g.add([int(i)], float(W[i, j]), 'REPLACE')
    ob.modifiers.new('Armature', 'ARMATURE').object = rigob
    ob.parent = rigob
    log(name, len(V), 'points', len(F), 'triangles')

bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_skins=True, export_normals=True, export_animations=False, export_materials='EXPORT', export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_influence_nb=4, export_morph=False)
pack(OUT)
if '--save' in sys.argv:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'dancer.blend'))
log(total, 'triangles', os.path.getsize(OUT) // 1024, 'KB')
