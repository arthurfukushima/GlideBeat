"""Builds the dancer: src/dancer/dancer.glb, one file for each hairstyle in src/dancer/hair, and one for each of the later clothes in src/dancer/clothes.

    blender -b --factory-startup -P art/dancer/build.py            (add  -- --save  to keep .blend files to look at)
    blender -b --factory-startup -P art/dancer/build.py -- --only bob,sundress       (just these hairstyles and clothes)

Shapes come from the model sheets: sheet.jpg for her (body.py, head.py, hair.py), sheet-hair.jpg for the other hairstyles
(hairstyles.py), sheet-clothes.jpg for what she can wear (clothes.py), sheet-dress.jpg for the sundress (dress.py) and the sandals (sandals.py), and sheet-athletic.jpg for the sports top (sports.py) and the shorts (shorts.py). ink.py has the drawn lines, rig.py the skeleton. Raw surfaces are cached in __pycache__, each until its own
shape changes. How all of this works, step by step: docs/dancer.md."""
import hashlib
import inspect
import os
import re
import sys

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
from mathutils.geometry import delaunay_2d_cdt

import body
import boots
import clothes
import dress as sundress
import gloves
import hair
import hairstyles
import head as skull
import ink
import rig
import sandals
import shorts
import sports
from pack import pack
from shapes import FLOOR, MIDDLE, SCALE, SIDE, crossing, edges_on, even, facing, frame, largest, outline_distance, parted, rim, settle, slope, smooth, spline, surface, trim

OUT = os.path.join(HERE, '..', '..', 'src', 'dancer')
ONLY = sys.argv[sys.argv.index('--only') + 1].split(',') if '--only' in sys.argv else None
COLOURS = {'skin': '#fbe2cc', 'cloth': '#f0e3d0', 'band': '#7d5b49', 'ink': '#4d2b20', 'sole': '#ebe5d9', 'cap': '#e6dfd2', 'lace': '#f6f3ec'}
# Cloth that players can colour stores what a point is instead of a colour (materials.ts turns it into one).
PLAIN, STITCH, SHADE, EDGE = np.eye(4, 3, -1)
# As good as plain, but tells the contour (materials.ts) that this cloth has an inner side of its own.
LINED = SHADE / 255
# So does the hair: its own colour, towards the ends, in the waves, and on the inside. Lines on it: outline, line, faint line, shine.
MAIN, END, LOW, UNDER = np.eye(4, 3, -1)
INK, STRAND, FAINT, GLOSS = np.eye(4, 3, -1)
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
    'tee': (clothes.tee, (-178, FLOOR - 792, -80), (0, FLOOR - 446, 92), True, 5200, 2.0),
    'pants': (clothes.pants, (-120, FLOOR - 1296, -80), (0, FLOOR - 694, 84), True, 4600, 2.0),
    'sneaker': (clothes.upper, (-106, 6, -70), (-26, FLOOR - 1244, 100), False, 1400, 1.5),
    'sole': (clothes.sole, (-108, -3, -70), (-26, FLOOR - 1304, 102), False, 700, 1.5),
    'sports': (sports.cloth, (-122, FLOOR - 684, -84), (0, FLOOR - 446, 100), True, 2900, 2.0),
    'short pants': (shorts.cloth, (-122, FLOOR - 872, -84), (0, FLOOR - 696, 92), True, 2200, 2.0),
    'boot': (boots.leather, (-104, 4, -66), (-22, FLOOR - 1204, 96), False, 1250, 1.5),
    'glove': (gloves.leather, (-276, FLOOR - 842, -40), (-170, FLOOR - 734, 42), False, 760, 1.5),
    'sandal foot': (sandals.foot, (-100, 0, -62), (-30, FLOOR - 1238, 96), False, 1500, 1.5),
}


def recipe(x, seen):
    """Everything a shape is made from: its functions and the tables they use, however deep."""
    if inspect.isfunction(x):
        if x.__qualname__ in seen or not x.__code__.co_filename.startswith(HERE):
            return ''
        seen.add(x.__qualname__)
        names, codes = [], [x.__code__]
        while codes:
            c = codes.pop()
            names += c.co_names
            codes += [k for k in c.co_consts if inspect.iscode(k)]
        spaces = [x.__globals__] + [m for m in map(x.__globals__.get, names) if inspect.ismodule(m) and getattr(m, '__file__', None) and m.__file__.startswith(HERE)]
        spaces = [s if isinstance(s, dict) else vars(s) for s in spaces]
        return inspect.getsource(x) + ''.join(n + recipe(s[n], seen) for n in sorted(set(names)) for s in spaces if n in s)
    if isinstance(x, np.ndarray):
        x = x.tolist()
    # Functions in a table and other objects would show their address, which is new each time.
    return re.sub(' at 0x[0-9A-Fa-f]+', '', repr(x)) if isinstance(x, (bool, int, float, str, tuple, list, dict)) else ''


def made(name):
    """One blended surface as a light mesh: points, triangles, normals. Kept until its shape changes."""
    field, lo, hi, both, count, fine = PARTS[name]
    src = repr(PARTS[name][1:]) + ''.join(recipe(x, set()) for x in (field, surface, thin, untangle, made))
    # Blender empties its own temporary folder when it closes.
    path = os.path.join(HERE, '__pycache__', f'{name}-{hashlib.md5(src.encode()).hexdigest()}.npz')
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

# ---------------------------------------------------------------- Blender scene and export
to_blender = lambda p: np.stack([p[..., 0], -p[..., 2], p[..., 1]], -1)


def export(path, layers, bones, extras=None):
    """bones: the ones the file is there for. Those of others that its meshes hang on come along. extras: data for the game."""
    W = np.concatenate([w for layer in layers.values() if layer.count for w in layer.w])
    bones = [*bones, *(n for j, n in enumerate(rig.NAMES) if n not in bones and W[:, j].any())]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    arm = bpy.data.armatures.new('Dancer')
    rigob = bpy.data.objects.new('Dancer', arm)
    bpy.context.collection.objects.link(rigob)
    bpy.context.view_layer.objects.active = rigob
    bpy.ops.object.mode_set(mode='EDIT')
    for name in bones:
        b = arm.edit_bones.new(name)
        b.head = Vector(to_blender(np.asarray(rig.BONES[name])) * SCALE)
        b.tail = b.head + Vector((0, 0, .03))
    bpy.ops.object.mode_set(mode='OBJECT')
    total = 0
    for name, layer in layers.items():
        if not layer.count:
            continue
        V, F, N, C, W, UV = layer.done()
        total += len(F)
        me = bpy.data.meshes.new(name)
        me.from_pydata((to_blender(V) * SCALE).tolist(), [], F.tolist())
        if me.validate(verbose=True):
            log(name, 'had broken faces')
        me.polygons.foreach_set('use_smooth', np.ones(len(F), bool))
        if name in ('face', 'headskin', 'sundress'):
            uv = me.uv_layers.new(name='UVMap')
            uv.data.foreach_set('uv', UV[F.ravel()].astype(np.float32).ravel())
        if name != 'face':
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
        log('  ', name, len(V), 'points', len(F), 'triangles')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True, export_skins=True, export_normals=True, export_animations=False, export_materials='EXPORT', export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_influence_nb=4, export_morph=False)
    pack(path, extras)
    if '--save' in sys.argv:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, os.path.basename(path)[:-4] + '.blend'))
    log(os.path.basename(path), total, 'triangles', os.path.getsize(path) // 1024, 'KB')


# ---------------------------------------------------------------- build
with ThreadPoolExecutor(4) as pool:
    R = dict(zip(PARTS, pool.map(made, PARTS)))
log('surfaces', {k: len(x[1]) for k, x in R.items()})
# What a piece of clothing hides is a mesh of its own, so the game can switch it off: the skin and marks of the upper body
# (_top; a dress leaves the skin and its _shoulders marks), the legs (_bottom), the feet (_shoes) and just above them (_ankles),
# and the camisole and shorts she wears without other clothes. Further down, apart() does the same for the ends of clothes.
NAMES = ('skin', 'skin_arms', 'skin_bare', 'skin_bare_vest', 'skin_top', 'skin_bottom', 'skin_shoes', 'skin_ankles', 'headskin', 'cami', 'shorts', 'fringe', 'fringe_lines', 'lines', 'lines_top', 'lines_shoulders', 'lines_bottom', 'lines_legs', 'lines_shoes', 'lines_ankles',
         'tee', 'tee_lines', 'pants', 'pants_lines', 'sneakers', 'sneakers_lines', 'soles', 'face')
L = {name: Layer() for name in NAMES}
skin, head, lines, face = (L[k] for k in ('skin', 'headskin', 'lines', 'face'))
# The fringe and the stray lock on top are part of her; the rest of the hair can be changed.
STYLES = {name: {k: Layer() for k in ('mane', 'locks', 'lines', 'ties')} for name in ('long', *hairstyles.STYLES)}


def split(v, f, parts, *rest, **more):
    """Adds each triangle to the first layer whose points all pass its test, and what is left to the skin."""
    left = np.ones(len(f), bool)
    for name, test in parts.items():
        on = test[f].all(1) & left
        L[name].add(v, f[on], *rest, **more)
        left &= ~on
    skin.add(v, f[left], *rest, **more)

v, f, n = R['upper']
# What the camisole hides is left out.
row = FLOOR - v[:, 1]
under = (row > body.cami_top(body.cami_angle(v)) + 15) & (body.fabric(v) < -1) & (row < 700)
f = f[~under[f].all(1)]
c = tint(v, COLOURS['skin'], ink.BLUSH)
tips = smooth(815, 850, row)[:, None] * .45
plain = (np.abs(v[:, 0]) < 24) & (row > 484) & (v[:, 2] > 0)   # nothing on the chest needs an outline
deep = np.maximum(clothes.neckline(v), clothes.sleeve_hem(v))
out = clothes.tee(np.c_[-np.abs(v[:, 0]), v[:, 1:]]) > -1.2   # would show through the shirt
shirt = ((clothes.neckline(v) < -4) & (clothes.sleeve_hem(v) < -22) | out & (deep < -2)) & (row < 640)
tone = c * (1 - tips) + rgb('#f3b9a2') * tips
arms = shirt | (rig.armpit(v) > 0)
split(v, f, {'skin_top': shirt, 'skin_arms': arms}, tone, rig.upper(v), n, ink=~plain)
# With nothing over the camisole her armpits can be seen. The same skin once more, with weights that would pull it out of sleeves and other tops.
bare = arms[f].all(1)
kept = np.zeros(len(v), bool)
kept[f[~bare]] = True
L['skin_bare'].add(v, f[bare], tone, rig.webbed(v, R['upper'][1], kept), n, ink=~plain)

v, f, n = R['leg']
f = f[~(v[:, 1] > FLOOR - 840)[f].all(1)]
toes = (smooth(1300, 1332, FLOOR - v[:, 1]) * smooth(35, 70, v[:, 2]))[:, None] * .4
c = tint(v, COLOURS['skin'], ink.BLUSH) * (1 - toes) + rgb('#f3b9a2') * toes
hidden = smooth(856, 862, FLOOR - v[:, 1])
parts = {'skin_bottom': clothes.cuff(v) < -20, 'skin_shoes': clothes.shoe_opening(v) < -8, 'skin_ankles': v[:, 1] < FLOOR - 1246}
split(v, f, parts, c, rig.lower(v), n, ink=hidden)
v, f = mirrored(v, f)
split(v, f, parts, c, rig.lower(v), n * [-1, 1, 1], ink=hidden)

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
# Behind the ears the hair begins. How far it covers the skin goes with the points, since its colour can change.
scalp = smooth(18, 24, -v[:, 2]) * (1 - smooth(394, 400, FLOOR - v[:, 1])) * (np.abs(v[:, 0]) < 64)
head.add(v, f, c, rig.rigid(v, 'head'), n, np.c_[scalp, scalp * 0])
f, uv = skull.face_patch(v, f)
face.add(v, f, np.ones(3), rig.rigid(v, 'head'), n, uv)
log('skin', skin.count)

v, f = body.camisole()
L['cami'].add(v, f, rgb(COLOURS['cloth']), rig.upper(v, .8), ink=np.arange(len(v)) >= 64 * 3)   # the top edge gets its own line below
for s in (-1, 1):
    v, f = body.strap(s)
    i = np.repeat(np.arange(len(v) // 5), 5)
    L['cami'].add(v, f, rgb(COLOURS['cloth']), rig.upper(v, .35), ink=smooth(.5, 2.5, np.minimum(i, i.max() - i)))
v, f, n = R['shorts']
n[:, 1] = np.where(v[:, 1] > FLOOR - 836, np.maximum(n[:, 1], -.15), n[:, 1])   # no hard shadow between the legs
n /= np.linalg.norm(n, axis=1)[:, None]
L['shorts'].add(v, f, rgb(COLOURS['cloth']), rig.soften(rig.lower(v), f, rig.around_seat(v), 24), n)


def ends(v):
    return smooth(560, 690, FLOOR - v[:, 1])[:, None] * .8 * END


def crown(v):
    """Normals of the smooth top of the hair, for locks that only fill it."""
    n = v - [0, FLOOR - 330, SIDE - 1293]
    n[:, 2] = np.maximum(n[:, 2], 30)
    n /= np.array([240, 104, 103]) ** 2
    return n / np.linalg.norm(n, axis=1)[:, None]


def shell(mane, weights, tone=None, top=None, **shape):
    """The hair on the head, down to its lower edge. tone: for hairstyles, what a point is by angle and row."""
    v, f, inner, wave, line, hem, angle, row = hair.body_shell(**shape)
    # Its lower edge curls in under the fringe; that is not meant to be seen as a crease.
    n, crease = normals(v, tris(f)), (hem * smooth(0, 20, v[:, 2]))[:, None]
    n = n * (1 - crease) + crown(v) * crease
    if tone:
        c = tone(angle, row)
    else:
        low = (.6 * smooth(.1, .9, wave) * (1 - smooth(515, 552, FLOOR - v[:, 1])))[:, None]
        c = ends(v) * (1 - low) + LOW * low
    if top:
        f = f[(row[f] > top).any(1)]   # another layer of hair hides the rest
    mane.add(v, f, np.where(inner[:, None] > 0, UNDER, c), weights(v), n / np.linalg.norm(n, axis=1)[:, None], ink=line)


def add_locks(locks, wanted, soften=1.0, closer=None):
    """The locks of hair.py whose names start with one of those wanted. closer: as in hairstyles.Look."""
    for name, v, f, edge in hair.locks():
        if not name.startswith(wanted):
            continue
        if closer:
            v = v.copy()
            v[:, 0] -= np.sign(v[:, 0]) * np.minimum(np.abs(v[:, 0]) * .5, np.interp(FLOOR - v[:, 1], *np.array(closer, float).T))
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
            locks.add(v, f, UNDER * (1 - g[:, None]) + ends(v) * g[:, None], rig.hair(v, name), n, ink=smooth(.1, .4, i / i.max()), solid=False)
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
            locks.add(v, f, UNDER, rig.long_hair(v), np.tile([0, .6, .8], (len(v), 1)), ink=0, solid=False)
        elif name == 'side0':
            # Its root lies under the fringe and melts into the hair above.
            g = smooth(.16, .34, i / i.max())
            locks.add(v, f, ends(v), rig.hair(v, name), n * g[:, None] + crown(v) * (1 - g[:, None]), ink=g)
        elif name == 'tip':
            # Its root sinks through the hair; from inside that part belongs to the shade there.
            g = (smooth(0, .3, n[:, 2]) * (1 - smooth(.3, .6, i / i.max())))[:, None]
            locks.add(v, f, UNDER * g + ends(v) * (1 - g), rig.hair(v, name), n)
        else:
            locks.add(v, f, ends(v), rig.hair(v, name), n)


add_locks(L['fringe'], ('fringe', 'temple', 'ahoge'))
shell(STYLES['long']['mane'], rig.long_hair)
add_locks(STYLES['long']['locks'], ('side', 'nape', 'shoulder', 'loop', 'backloop', 'tip'))


def dress(name):
    """The shapes of a hairstyle. Its lines follow once all surfaces are there."""
    look, own = hairstyles.look(name), STYLES[name]
    for s in look.shells:
        s = {'front': 11, **s}
        bind = s.pop('bind')
        shell(own['mane'], lambda v: rig.styled(v, bind), **s)
    if look.locks:
        add_locks(own['locks'], tuple(look.locks), closer=look.closer)
    both = lambda v, f, mirror: [(v, f)] + ([mirrored(v, f)] if mirror else [])
    for loft, bind, tone, mirror, root in look.lofts:
        v, f, u, a = loft.mesh()
        c = tone(u, a) if tone else np.tile(MAIN, (len(v), 1))
        for v, f in both(v, f, mirror):
            own['locks'].add(v, f, c, rig.styled(v, bind), ink=1 if not root else smooth(0, root, u))
    for v, f, bind, tone, mirror, fade in look.ribbons:
        i = np.arange(len(v)) // 7
        u = i / i.max()
        for v, f in both(v, f, mirror):
            c = tone(np.arctan2(v[:, 0], v[:, 2] - hair.measures(FLOOR - v[:, 1])[3]), FLOOR - v[:, 1]) if callable(tone) else MAIN if tone is None else tone
            n, g = normals(v, tris(f)), smooth(.16, .36, u)[:, None]
            if bind == 'side':
                n = n * g + crown(v) * (1 - g)   # melts into the hair above, like those of the long hair
            own['locks'].add(v, f, c, rig.styled(v, bind), n, ink=smooth(fade * .4, fade + 1e-3, u) if fade else 1)
    for loft, u, r, mirror, wide, bind in look.ties:
        m, k = 18, 6
        a, b = np.repeat(np.arange(m) / m, k) * 2 * np.pi, np.tile(np.arange(k) / k, m) * 2 * np.pi
        p, n = loft.at(np.full(m * k, u), a)
        t = np.array([np.interp(u * (loft.n - 1), np.arange(loft.n), x) for x in loft.t.T])
        v = p + n * (.4 + 2.6 * np.cos(b))[:, None] + t * (wide * np.sin(b))[:, None]
        g = np.array([(i * k + j, i * k + (j + 1) % k, (i + 1) % m * k + (j + 1) % k, (i + 1) % m * k + j) for i in range(m) for j in range(k)])
        q = v[g]
        if (np.cross(q[:, 2] - q[:, 0], q[:, 3] - q[:, 1]) * (q.mean(1) - np.repeat(v.reshape(m, k, 3).mean(1), k, 0))).sum() < 0:
            g = g[:, ::-1]
        dark = .74 + .26 * (np.cos(b) > -.2) * (np.abs(np.sin(b)) < .8)
        for v, g in both(v, g, mirror):
            own['ties'].add(v, g, rgb(COLOURS['band']) * dark[:, None], rig.styled(v, bind))


for name in hairstyles.STYLES:
    if not ONLY or name in ONLY:
        dress(name)
log('hair', {k: s['mane'].count + s['locks'].count for k, s in STYLES.items()})

# ---------------------------------------------------------------- lines on the surface
solid = {}


def harden(*names, layers=L):
    """From now on drawn lines can lie on these layers."""
    for name in names:
        if not layers[name].count:
            solid.pop(name, None)
            continue
        V, F, N, _, W, _ = layers[name].done()
        F = F[np.concatenate(layers[name].solid)]
        solid[name] = (BVHTree.FromPolygons(V.tolist(), F.tolist()), F, N, W, V)


BARE = ('skin', 'skin_arms', 'skin_top', 'skin_bottom', 'skin_shoes', 'skin_ankles', 'headskin', 'cami', 'shorts')
harden(*BARE, 'fringe')
# The layer for lines on each surface: they come off together.
MARKS = dict.fromkeys(BARE, lines) | {'skin_top': L['lines_shoulders'], 'cami': L['lines_top'], 'skin_bottom': L['lines_legs'], 'shorts': L['lines_bottom'], 'skin_shoes': L['lines_shoes'], 'skin_ankles': L['lines_ankles']}


def hit(p, d, on=BARE):
    """First surface met from p along d: position, normal, weights, the normal of the bare shape, and the layer's name."""
    best = None
    for name in on:
        if name not in solid:
            continue
        tree, F, N, W, V = solid[name]
        q, _, i, dist = tree.ray_cast(Vector(p), Vector(d))
        if q is not None and (best is None or dist < best[0]):
            best = (dist, np.array(q), i, F, N, W, V, name)
    if best is None:
        return None
    _, q, i, F, N, W, V, name = best
    a, b, c = V[F[i]]
    m = np.stack([b - a, c - a], 1)
    s, t = np.linalg.lstsq(m, q - a, rcond=None)[0]
    k = np.clip([1 - s - t, s, t], 0, 1)
    k /= k.sum()
    n = k @ N[F[i]]
    g = np.cross(b - a, c - a)
    g *= -np.sign(g @ np.asarray(d, float)) / max(np.linalg.norm(g), 1e-9)
    return q, n / max(np.linalg.norm(n), 1e-9), k @ W[F[i]], g, name


HEAD = ('headskin',)
ink_of = lambda colour: rgb(colour) if isinstance(colour, str) else colour


def along(points, width, colour, layer, start, direction, taper=.55, n=None, on=BARE, lift=.45, step=5):
    """A tapering line laid on the first surface met from each point. layer can be a choice by the surface's name."""
    pts = np.asarray(points, float)
    n = n or max(5, int(np.linalg.norm(np.diff(pts, axis=0), axis=1).sum() / step))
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
    q = q + nr * lift
    v = np.concatenate([q - side * half, q + side * half])
    f = np.array([(i, i + 1, n + i + 1, n + i) for i in range(n - 1)])
    fn = np.cross(v[f[0][2]] - v[f[0][0]], v[f[0][3]] - v[f[0][1]])
    if isinstance(layer, dict):
        layer = layer[hits[n // 2][4]]
    layer.add(v, f if fn @ nr[0] > 0 else f[:, ::-1], ink_of(colour), np.r_[w, w], np.tile([h[3] for h in hits], (2, 1)))
    return True


def fill(points, colour, layer, start, direction, on=BARE, lift=.25):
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


def cord(points, weights, r=1.5, closed=False, layer=lines, colour=COLOURS['ink'], ink=1.0, k=5, solid=True):
    """An ink line with a body, for edges that have to show from every side."""
    p = np.asarray(points, float)
    n = len(p)
    d = np.roll(p, -1, 0) - np.roll(p, 1, 0) if closed else np.gradient(p, axis=0)
    d /= np.maximum(np.linalg.norm(d, axis=1), 1e-9)[:, None]
    a = np.cross(d, [0.31, 0.2, 0.93])
    a /= np.maximum(np.linalg.norm(a, axis=1), 1e-9)[:, None]
    b = np.cross(d, a)
    t = np.arange(k) / k * 2 * np.pi
    size = r * np.ones(n) if closed else r * np.clip(np.sin(np.linspace(.35, np.pi - .35, n)) * 1.8, 0, 1)
    off = a[:, None] * np.cos(t)[None, :, None] + b[:, None] * np.sin(t)[None, :, None]
    v = (p[:, None] + off * size[:, None, None]).reshape(-1, 3)
    m = n if closed else n - 1
    f = np.array([(i * k + j, i * k + (j + 1) % k, (i + 1) % n * k + (j + 1) % k, (i + 1) % n * k + j) for i in range(m) for j in range(k)])
    q = v[f[0]]
    if np.cross(q[2] - q[0], q[3] - q[1]) @ off[0, 0] < 0:
        f = f[:, ::-1]
    layer.add(v, f, ink_of(colour), np.repeat(weights(p), k, 0), off.reshape(-1, 3), ink=ink, solid=solid)


deg = np.radians
for a0, a1 in ((-45, 45), (69, 126), (-126, -69), (138, 222)):
    a = np.linspace(deg(a0), deg(a1), 30)
    cord(body.cami_ring(body.cami_top(a) + .5, a, .2), lambda p: rig.upper(p, .8), layer=L['lines_top'])
a = np.linspace(0, 2 * np.pi, 64, endpoint=False)
cord(body.cami_ring(body.cami_bottom(a) - .2, a, .2), lambda p: rig.upper(p, .8), closed=True, layer=L['lines_top'])
for s in (-1, 1):
    v, _ = body.strap(s)
    for j in (0, 2):
        cord(v.reshape(-1, 5, 3)[1:-1, j], lambda p: rig.upper(p, .35), 1.4, layer=L['lines_top'])
a = np.linspace(0, 2 * np.pi, 40, endpoint=False)
row = np.full(40, 848.0)
for _ in range(4):
    p = body.ring(body.SHORT_LEG, row, a, -body.INK, 2.1)
    row = 850 - ((p[:, 0] + 60) / 54) ** 2 * 6 - .6
cord(p, rig.lower, closed=True, layer=L['lines_bottom'])
cord(p * [-1, 1, 1], rig.lower, closed=True, layer=L['lines_bottom'])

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
TONES = {ink.HAIR_LINE: STRAND, ink.HAIR_SOFT: FAINT}
lost += [(view, pts[0]) for view, pts, w, c in ink.STROKES if c not in TONES for start, d in VIEWS[view] if not along(pts, w, c, MARKS, start, d)]
log('lines', lines.count, 'left out', lost)
HAIR = ('fringe', 'mane', 'locks')


def comb(name):
    """The lines and the shine on a hairstyle. Those on the fringe are the same for all and come with the long hair."""
    own, look = STYLES[name], hairstyles.look(name) if name != 'long' else None
    harden('mane', 'locks', layers=own)
    marks = own['lines']
    layer = {'mane': marks, 'locks': marks, 'fringe': L['fringe_lines'] if name == 'long' else Layer()}
    lost = []
    for view, pts, w, c in ink.STROKES:
        # The front of the hair is common to all hairstyles, and so is the line in front of the ear.
        if c in TONES and (name == 'long' or view == 'front' or pts[0] == (1266, 244) or name == 'halfup' and min(r for _, r in pts) > 520):
            for start, d in VIEWS[view]:
                if not along(pts, w, TONES[c], layer, start, d, on=HAIR):
                    lost.append((view, pts[0]))
    for view, pts, w in ink.WAVE_SHINE if name == 'long' else ():
        for q in ([pts, ink.flip(pts)] if view == 'front' else [pts]):
            for start, d in VIEWS[view]:
                along(q, w, GLOSS, marks, start, d, 1.3, on=HAIR)
    band(marks, look.shine if look else 180, HAIR, fine=not look)
    if not look:
        return lost
    for view, pts, w, soft, both in look.strokes:
        runs = [(pts, *way) for way in VIEWS[view]]
        if view == 'side' and not both:
            runs = runs[1:]
        if view == 'back' and both:
            runs += [(ink.flip(pts, ink.BACK), *way) for way in VIEWS[view]]
        for q, start, d in runs:
            if not along(q, w * 1.1, FAINT if soft else STRAND, marks, start, d, on=('mane',), step=7):
                lost.append((view, q[0]))
    binds = {id(x[0]): x[1] for x in look.lofts}
    for loft, angle, u0, u1, w, soft, mirror, drift in look.veins:
        u = np.linspace(u0, u1, max(6, int((u1 - u0) * loft.s[-1] / 7)))
        p, n = loft.at(u, angle + drift * (u - u0) / (u1 - u0))
        side = np.cross(np.gradient(p, axis=0), n)
        side /= np.linalg.norm(side, axis=1)[:, None]
        half = (w / 2 * np.sin(np.linspace(.12, np.pi - .12, len(u))) ** .55)[:, None]
        p, m = p + n * .8, len(u)
        v = np.r_[p - side * half, p + side * half]
        f = np.array([(i, i + 1, m + i + 1, m + i) for i in range(m - 1)])
        if np.cross(v[f[0][2]] - v[f[0][0]], v[f[0][3]] - v[f[0][1]]) @ n[0] < 0:
            f = f[:, ::-1]
        n = np.tile(n, (2, 1))
        for v, f, n in [(v, f, n)] + ([(*mirrored(v, f), n * [-1, 1, 1])] if mirror else []):
            marks.add(v, f, FAINT if soft else STRAND, rig.styled(v, binds[id(loft)]), n)
    for points, bind, r in look.hems:
        cord(points, lambda p: rig.styled(p, bind), r, layer=marks, colour=INK, ink=0)
    for loft, u, a0, a1, teeth, deep, mirror in look.gleams:
        m = 2 * teeth + 1
        x, odd = np.linspace(0, 1, m), np.arange(m) % 2
        wild = np.sin(np.arange(m) * 2.4) * .3 + .9
        reach = deep * np.sin(np.pi * np.clip(x, .06, .94)) ** .5 * wild
        rows = [loft.at(u + (k * reach * np.where(odd, 1, .3)), a0 + (a1 - a0) * x) for k in (-1, -.3, .4, 1.3)]
        v, n = np.concatenate([p + q * .9 for p, q in rows]), np.concatenate([q for _, q in rows])
        f = np.array([(j * m + i, j * m + i + 1, (j + 1) * m + i + 1, (j + 1) * m + i) for j in range(3) for i in range(m - 1)])
        if np.cross(v[f[4][2]] - v[f[4][0]], v[f[4][3]] - v[f[4][1]]) @ n[f[4][0]] < 0:
            f = f[:, ::-1]
        for v, f, n in [(v, f, n)] + ([(*mirrored(v, f), n * [-1, 1, 1])] if mirror else []):
            marks.add(v, f, GLOSS, rig.styled(v, binds[id(loft)]), n)
    return lost


def band(layer, reach, on, fine):
    """The jagged band of light round the crown. reach: how far to the back it goes, in degrees."""
    for x, top, bot in ink.shine():
        if np.abs(x).max() <= reach:
            gleam(x, top, bot, layer, on, fine)


def gleam(x, top, bot, layer, on, fine):
    # Rows of points across the band, dropped onto the hair from outside.
    steps = 6 if fine else 3
    if fine:
        x, top, bot = (np.interp(np.linspace(0, len(x) - 1, 2 * len(x) - 1), np.arange(len(x)), y) for y in (x, top, bot))
    a = np.radians(np.tile(x, steps))
    rows = np.concatenate([top + (bot - top) * i / (steps - 1) for i in range(steps)])
    base = hair.shell(a, rows, 40)
    axis = np.c_[np.zeros(len(a)), FLOOR - rows, np.full(len(a), SIDE - 1293.0)]
    hits = [hit(p, tuple((o - p) / np.linalg.norm(o - p)), on) for p, o in zip(base, axis)]
    if any(h is None for h in hits):
        return
    nr = np.array([h[1] for h in hits])
    v = np.array([h[0] for h in hits]) + nr * .7
    k = len(x)
    f = np.array([(j * k + i, (j + 1) * k + i, (j + 1) * k + i + 1, j * k + i + 1) for j in range(steps - 1) for i in range(k - 1)])
    fn = np.cross(v[f[3][2]] - v[f[3][0]], v[f[3][3]] - v[f[3][1]])
    layer.add(v, f if fn @ nr[3] > 0 else f[:, ::-1], GLOSS, np.array([h[2] for h in hits]), np.array([h[3] for h in hits]))


log('combed, lines left out', {name: comb(name) for name in STYLES if name == 'long' or not ONLY or name in ONLY})
for name, own in STYLES.items():
    if not ONLY or name in ONLY:
        export(os.path.join(OUT, 'hair', f'{name}.glb'), own, ['head', *rig.OWN[name]])

# ---------------------------------------------------------------- clothes in the dancer's file

both = lambda field: lambda q: field(np.c_[-np.abs(q[:, 0]), q[:, 1:]])
shift = lambda field, by: lambda q: field(q) + by


def seam(p, width, tone, layer, field, weights, gaps=(), closed=False, step=5):
    """A flat line along points on a surface. gaps: stretches left out, as shares of its length."""
    p = settle(field, even(p, step))
    n, d = slope(field, p), np.gradient(p, axis=0)
    if closed:
        d[0] = d[-1] = p[1] - p[-2]
    out = np.cross(d, n)
    out /= np.maximum(np.linalg.norm(out, axis=1), 1e-9)[:, None]
    u = np.linspace(0, 1, len(p))
    on = np.ones(len(p), bool)
    for a, b in gaps:
        on &= (u < a) | (u > b)
    size = np.full(len(p), width / 2)
    for i in np.flatnonzero(on):
        if (i > 0 and not on[i - 1]) or (i + 1 < len(p) and not on[i + 1]) or (not closed and i in (0, len(p) - 1)):
            size[i] *= .3
    v = np.r_[p - out * size[:, None], p + out * size[:, None]] + np.tile(n, (2, 1)) * .9
    i, m = np.flatnonzero(on[:-1] & on[1:]), len(p)
    if len(i):
        layer.add(v, np.stack([i, i + 1, m + i + 1, m + i], 1)[:, ::-1], tone, np.tile(weights(p), (2, 1)), np.tile(n, (2, 1)))


def like(v, w):
    """Weights for other points: those of the nearest points of a mesh."""
    def f(q):
        out = np.empty((len(q), w.shape[1]), np.float32)
        for i in range(0, len(q), 500):
            d = ((q[i:i + 500, None] - v[None]) ** 2).sum(2)
            near = np.argpartition(d, 3, 1)[:, :3]
            k = 1 / (np.take_along_axis(d, near, 1) + .5)
            out[i:i + 500] = (w[near] * (k / k.sum(1, keepdims=True))[..., None]).sum(1)
        return out
    return f


def beside(p, name, lift):
    """The nearest places on a mesh that lines can lie on, lifted a little, and the weights there."""
    tree, F, _, W, V = solid[name]
    out, w = [], []
    for q, up in zip(p, lift):
        at, n, i, _ = tree.find_nearest(Vector(q))
        a, b, c = V[F[i]]
        s, t = np.linalg.lstsq(np.stack([b - a, c - a], 1), np.array(at) - a, rcond=None)[0]
        k = np.clip([1 - s - t, s, t], 0, 1)
        out.append(np.array(at) + np.array(n) * up)
        w.append(k / k.sum() @ W[F[i]])
    return np.array(out), np.array(w)


def follow(v, f, c):
    """Lines on a mesh where c is zero, and whether each is a ring."""
    v, f, on = trim(v, f, c)
    return [(v[line], line[0] == line[-1]) for line in edges_on(f, on)]


def shade(runs, layer, start, direction, on, step=5, lift=.65):
    """A patch of shadow on the surface, given by its outline in one view."""
    edge = np.concatenate([spline(r, max(3, int(np.linalg.norm(np.diff(np.asarray(r, float), axis=0), axis=1).sum() / 4.5) + 1))[:-1] for r in runs])
    lo, hi = edge.min(0), edge.max(0)
    grid = np.stack(np.meshgrid(np.arange(lo[0], hi[0], step), np.arange(lo[1], hi[1], step)), -1).reshape(-1, 2)
    grid = grid[outline_distance(grid, edge) < -step * .5]
    p, _, f, *_ = delaunay_2d_cdt([Vector(q) for q in np.r_[edge, grid]], [], [list(range(len(edge)))], 1, 1e-3)
    hits = [hit(start(q), direction, on) for q in p]
    f = np.array([t for t in f if all(hits[i] is not None for i in t)])
    if not len(f):
        return False
    v = np.array([(0, 0, 0) if h is None else h[0] for h in hits], float)
    f = f[np.stack([np.linalg.norm(v[f[:, i]] - v[f[:, i - 1]], axis=1) for i in range(3)]).max(0) < 24]
    n, w = np.array([(0, 0, 1) if h is None else h[1] for h in hits], float), np.array([np.zeros(len(rig.NAMES)) if h is None else h[2] for h in hits])
    turned = (np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]) * n[f].sum(1)).sum(1) < 0
    f[turned] = f[turned][:, ::-1]
    layer.add(v + n * lift, f, SHADE, w, n)
    return True


def opened(name, v, f, field, cuts, weights, thick=2.6, deep=22, line=1.5, layers=L, step=6, k=5, exact=False):
    """Cuts a closed shape open and gives every opening an edge line and an inner side. Returns what is left of the mesh.
    step, k: the distance of the points along the edge and the sides of its line, to save triangles. exact: a mesh of large triangles still gets a round edge."""
    for cut in cuts:
        v, f, on = trim(v, f, cut(v))
        if exact:
            f = largest(f)
            v[on] = crossing(field, cut, v[on])
        for ring in edges_on(f, on):
            p = even(v[ring], step)[:-1]
            if exact:
                p = crossing(field, cut, p)
            n, into = slope(field, p), -slope(cut, p)
            a, b = p - n * thick, settle(shift(field, thick + 1.5), p + into * deep - n * thick, 4)
            m = len(p)
            i = np.arange(m)
            j = (i + 1) % m
            q = np.r_[p, a, b]
            g = np.r_[np.stack([i, j, m + j, m + i], 1), np.stack([m + i, m + j, 2 * m + j, 2 * m + i], 1)]
            nq = np.r_[-into, -n, -n]
            if np.cross(q[g[m][2]] - q[g[m][0]], q[g[m][3]] - q[g[m][1]]) @ n[0] > 0:
                g = g[:, ::-1]
            layers[name].add(q, g, SHADE, weights(q), nq, ink=0, solid=False)
            cord(p, weights, line, closed=True, layer=layers[name], colour=EDGE, ink=0, k=k, solid=False)
    return v, f


def drawn(piece, on, layers=L, step=5, lift=.65):
    """The folds and seams of a piece. step: how fine its shadows follow the surface, lift: how far they stand off it."""
    marks, lost = layers[piece + '_lines'], []
    for view, runs in ink.CLOTHES[piece]['shades']:
        lost += [(view, runs[0][0]) for start, d in VIEWS[view] if not shade(runs, marks, start, d, on, step, lift)]
    for view, pts, w in ink.CLOTHES[piece]['lines']:
        lost += [(view, pts[0]) for start, d in VIEWS[view] if not along(pts, w * 1.25, STITCH, marks, start, d, on=on, lift=max(1, lift + .35))]
    log(piece, layers[piece].count, 'marks', marks.count, 'left out', lost)


field = both(clothes.pants)
v, f = opened('pants', *R['pants'][:2], field, (clothes.cuff,), lambda q: rig.lower(q, 0))
weights = rig.soften(rig.lower(v, 0), f, rig.around_seat(v), 24)
n = slope(field, v)
r = FLOOR - v[:, 1]
n[:, 1] = np.where((r > 790) & (r < 850), np.maximum(n[:, 1], -.15), n[:, 1])   # no hard shadow between the legs
n /= np.linalg.norm(n, axis=1)[:, None]
L['pants'].add(v, f, PLAIN, weights, n)
harden('pants')
on_pants = weights = like(v, weights)
marks = L['pants_lines']
for p, ring in follow(v, f, clothes.cuff(v) + 10):
    seam(p, 1.8, STITCH, marks, field, weights, (), ring)
for p, ring in follow(v, f, clothes.side_seam(v)):
    # Only the outer one is drawn.
    p = p[(np.abs(p[:, 0]) > 64) & (FLOOR - p[:, 1] > 748)]
    if len(p) > 3:
        seam(p, 1.5, STITCH, marks, field, weights)
drawn('pants', ('pants',))
for view, r0, r1, bend in (('front', 752, 824, 1), ('back', 752, 824, 0)):
    r = np.linspace(r0, r1, 14)
    x = -4.4 + 2 * smooth(790, 815, r) + 4 * smooth(815, 829, r) if bend else np.zeros(14)
    start, d = VIEWS[view][0]
    if not along(np.c_[(MIDDLE if bend else ink.BACK) + x, r], 1.9, STITCH, marks, start, d, .2, on=('pants',), lift=1):
        log('no middle seam at the', view)



def weights(q):
    """Where the shirt hangs over the pants it moves like them, or they would come through."""
    k = smooth(722, 745, FLOOR - q[:, 1])[:, None]
    return rig.tee(q, clothes.tee_sleeve, clothes.tee_body) * (1 - k) + on_pants(q) * k


field = both(clothes.tee)
v, f = opened('tee', *R['tee'][:2], field, (clothes.neckline, clothes.tee_hem, clothes.sleeve_hem), weights)
L['tee'].add(v, f, PLAIN, weights(v), slope(field, v))
harden('tee')
marks = L['tee_lines']
for c, w, gaps in ((clothes.neckline(v, 10.2), 1.6, ((.2, .23), (.6, .63))), (clothes.tee_hem(v) + 10.5, 1.6, ((.1, .13), (.36, .39), (.62, .65), (.87, .9))), (clothes.sleeve_hem(v) + 9.5, 1.6, ((.2, .24), (.7, .74)))):
    for p, ring in follow(v, f, c):
        seam(p, w, STITCH, marks, field, weights, gaps, ring)
for p, ring in follow(v, f, clothes.armhole(v)):
    seam(p, 1.7, STITCH, marks, field, weights, (), ring)
drawn('tee', ('tee',))

field = clothes.upper
v, f = opened('sneakers', *R['sneaker'][:2], field, (clothes.shoe_opening,), rig.shoe, 2.4, 12, 1.1)
over, lid = trim(v, f, -clothes.toe_cap(v)), trim(v, f, clothes.toe_cap(v))
L['sneakers'].add(over[0], over[1], PLAIN, rig.shoe(over[0]), slope(field, over[0]))
soles, marks = L['soles'], L['sneakers_lines']
soles.add(lid[0], lid[1], rgb(COLOURS['cap']), rig.shoe(lid[0]), slope(field, lid[0]))
for p, ring in follow(v, f, clothes.toe_cap(v)):
    cord(even(p, 5), rig.shoe, 1, layer=L['sneakers'], colour=EDGE, ink=0, k=3, solid=False)
for p, ring in follow(v, f, clothes.shoe_opening(v, 7.5)):
    seam(p, 1.1, STITCH, marks, field, rig.shoe, (), ring)
v, f, n = R['sole']
# Its edge is one flat tone: the light only sees which way it faces round the shoe.
n = np.where(np.abs(n[:, 1:2]) < .85, n * [1, .15, 1], n)
n /= np.linalg.norm(n, axis=1)[:, None]
soles.add(v, f, rgb(COLOURS['sole']), rig.shoe(v), n)
harden('sneakers', 'soles')
# The line where the upper stands on the sole.
p = even(np.r_[clothes.SOLE_EDGE, clothes.SOLE_EDGE[:1]], 5)[:-1]
p = np.c_[p[:, 0], np.zeros(len(p)), p[:, 1]]
p[:, 1] = FLOOR - clothes.sole_top(p) + .4
for _ in range(4):
    p[:, [0, 2]] -= (slope(field, p) * field(p)[:, None])[:, [0, 2]]
cord(p, rig.shoe, 1.05, closed=True, layer=L['sneakers'], colour=EDGE, ink=0, k=3, solid=False)
start, d = VIEWS['side'][0]
stripe = [(1250, 1331.6), (1265, 1330.4), (1290, 1328), (1318, 1325.8), (1338, 1323.6)]
along(stripe, 1.5, EDGE, marks, start, d, .2, on=('soles',))
along(stripe, 1.5, EDGE, marks, lambda q: (0, FLOOR - q[1], SIDE - q[0]), (-1, 0, 0), .2, on=('soles',))


def on_shoe(p, off):
    """Points of the front view on the shoe as if it had no opening, lifted by off."""
    z = np.arange(100, -40, -.5)
    at = np.array([(x - MIDDLE, FLOOR - r, z[np.argmax(field(np.c_[np.full(len(z), x - MIDDLE), np.full(len(z), FLOOR - r), z]) < 0)]) for x, r in p])
    return at + slope(field, at) * np.reshape(off, (-1, 1))


for i, path in enumerate(clothes.LACES):
    cord(on_shoe(spline(path, 7), 1.5 + .5 * (i % 2)), rig.shoe, 1.35, layer=soles, colour=COLOURS['lace'], ink=.65, k=4)
for path in clothes.BOW:
    cord(on_shoe(spline(path, 12), 3 + .5 * np.sin(np.arange(12) * 13 / 11)), rig.shoe, 1.5, layer=soles, colour=COLOURS['lace'], ink=.65, k=4)
knot = on_shoe([clothes.KNOT], 4)[0]
cord(knot + np.array([(-2.6, 0, 0), (-1, .3, .6), (1, .3, .6), (2.6, 0, 0)]), rig.shoe, 2.5, layer=soles, colour=COLOURS['lace'], ink=.65)
log('laces', soles.count)
# Everything so far was the left shoe.
for name in ('sneakers', 'soles', 'sneakers_lines'):
    a, b = L[name].done(), Layer()
    b.add(a[0], a[1], a[3][:, :3], a[4], a[2], ink=a[3][:, 3])
    v, f = mirrored(a[0], a[1])
    b.add(v, f, a[3][:, :3], rig.shoe(v), a[2] * [-1, 1, 1], ink=a[3][:, 3])
    L[name] = b
harden('sneakers')
drawn('sneakers', ('sneakers',))

# Whatever stays on under a piece has to be inside it.
V = skin.done()[0]
q = np.c_[-np.abs(V[:, 0]), V[:, 1:]]
for what, d, c in (('shirt', clothes.tee(q), np.maximum.reduce([clothes.neckline(q), clothes.sleeve_hem(q), FLOOR - 640 - q[:, 1]])), ('pants', clothes.pants(q), clothes.cuff(q)), ('shoes', clothes.upper(q), clothes.shoe_opening(q))):
    near = (c < -1) & (d < 30) & (d > -1)
    if near.any():
        log('skin comes through the', what, 'at', near.sum(), 'points, by up to', round(float(d[near].max()) + 1, 1), 'near row', round(float(FLOOR - V[near][d[near].argmax(), 1])))



def apart(name, end, all_of, any_of=None):
    """Moves triangles to a layer of their own: those whose points all pass the first test, and those of which one passes the second. Nothing else about them changes."""
    whole, at = L[name], 0
    halves = L[name], L[end] = Layer(), Layer()
    for v, f, n, c, w, uv, solid_ in zip(whole.v, whole.f, whole.n, whole.c, whole.w, whole.uv, whole.solid):
        f, at = f - at, at + len(v)
        on = all_of(v)[f].all(1) | (any_of(v)[f].any(1) if any_of else False)
        for half, some in zip(halves, (~on, on)):
            if some.any():
                half.add(v, f[some], c[:, :3], w, n, uv, c[:, 3], solid_[0])


# Ends that other pieces hide: of the shirt and the camisole, which shorts take in, the waistbands made to lie under a top (a short top brings others),
# the skin only the cream shorts need, and the skin that a sports top and gloves cover.
tucked = lambda by: lambda q: shorts.below(q) > by
above = lambda row: lambda q: FLOOR - q[:, 1] < row
for name, end, *tests in (('tee', 'tee_hem', *[tucked(shorts.TUCK)] * 2), ('tee_lines', 'tee_hem_lines', *[tucked(shorts.TUCK)] * 2),   # the points where shirt and end meet stay where they are
                          ('cami', 'cami_hem', tucked(3)), ('lines_top', 'lines_hem', tucked(3)), ('pants', 'pants_top', above(880), above(871)), ('pants_lines', 'pants_top_lines', above(880), above(871)), ('shorts', 'shorts_top', above(748)), ('skin_bottom', 'skin_seat', above(858), above(848)),
                          ('skin_bare', 'skin_bare_vest', lambda q: (np.maximum(sports.neckline(q, True), sports.armhole(q, True)) < -2) & (rig.upper(q)[:, [rig.INDEX['armL'], rig.INDEX['armR']]].sum(1) < .5)),   # not her arms
                          ('skin', 'skin_hands', lambda q: gloves.beneath(q) > 0)):
    apart(name, end, *tests)
    log(name, 'and', end, *(sum(map(len, L[k].f)) for k in (name, end)))

# ---------------------------------------------------------------- clothes with their own file


def under_arms(layer):
    """Behind her armpits skin comes out over the edge of the dress, so neither has a contour there: a flat line on the skin, for eyes behind her."""
    harden('sundress', layers={'sundress': layer})
    seen = lambda x, r, on: hit((x, FLOOR - r, -300), (0, 0, 1), on)
    p, w = [], []
    for r in np.linspace(526, 573, 9):
        for x in np.arange(60, 95, .5):
            on, cloth = seen(x, r, ('skin', 'skin_arms', 'skin_top')), seen(x, r, ('sundress',))
            if on and (not cloth or on[0][2] < cloth[0][2]):
                p.append((x, FLOOR - r, min(on[0][2], cloth[0][2] if cloth else 0) - .7))
                w.append(on[2])
                break
    p, m = np.array(p), len(p)
    x = p[:, 0].copy()
    p[1:-1, 0] = (x[:-2] + 2 * x[1:-1] + x[2:]) / 4
    wide = np.r_[.5, np.ones(m - 2), .5][:, None] * [1, 0, 0]
    v, n = np.r_[p - 2.3 * wide, p + .4 * wide + [0, 0, -.8]], np.tile([0, 0, -1.0], (2 * m, 1))
    f = np.array([(i, i + 1, m + i + 1, m + i) for i in range(m - 1)])
    if np.cross(v[f[0][2]] - v[f[0][0]], v[f[0][3]] - v[f[0][1]])[2] > 0:
        f = f[:, ::-1]
    for v, f in ((v, f), mirrored(v, f)):
        layer.add(v, f, EDGE, rig.trunk(v), n, ink=0, solid=False)


def make_sundress():
    layer = Layer()
    for v, f, n, uv, line, side in sundress.body():
        layer.add(v, f, np.where(side[:, None] == 1, SHADE, LINED * (side[:, None] == .5)), rig.skirt(v), n, uv * [1, -1] + [0, 1], line)
    under_arms(layer)
    paint, more = sundress.draw()
    log('flowers added', more)
    # A shoulder bow keeps its shape and follows the place of its knot.
    knot = sundress.KNOT
    on = {'waist': rig.trunk, 'skirt': rig.skirt, 'strap': lambda p: rig.upper(p, .35), 'bow': lambda p: np.repeat(rig.upper(knot * [np.sign(p[0, 0]), 1, 1], .35), len(p), 0)}
    for kind, v, f, n, uv, ink in sundress.ribbons(paint, body.upper):
        layer.add(v, f, PLAIN, on[kind](v), n, uv * [1, -1] + [0, 1], ink)
        if kind in ('strap', 'bow'):
            v, f = mirrored(v, f)
            layer.add(v, f, PLAIN, on[kind](v), n * [-1, 1, 1], uv * [1, -1] + [0, 1], ink)
    return {'sundress': layer}, {'print': paint.done()}


def make_sandals():
    own = {name: Layer() for name in ('sandals', 'sandals_soles', 'sandals_foot', 'sandals_lines')}
    strap, sole, foot, marks = own.values()
    tones = np.array([PLAIN, STITCH, SHADE, EDGE])
    v, f, n = R['sandal foot']
    f = f[~(v[:, 1] > FLOOR - sandals.CUT - .3)[f].all(1)]
    toes = (smooth(1300, 1332, FLOOR - v[:, 1]) * smooth(35, 70, v[:, 2]))[:, None] * .4   # like her bare feet
    foot.add(v, f, rgb(COLOURS['skin']) * (1 - toes) + rgb('#f3b9a2') * toes, rig.sandal(v), n, ink=sandals.drawn(v))
    harden('sandals_foot', layers=own)
    for v, f, n, tone, line in sandals.straps():
        strap.add(v, f, tones[tone], rig.sandal(v), n, ink=line)
    v, f, n, tone, line = sandals.sole()
    sole.add(v, f, tones[tone], rig.sandal(v), n, ink=line)
    cord(sandals.rests(), rig.sandal, 1.05, closed=True, layer=strap, colour=EDGE, ink=0, k=3)
    (v, f, n, tone, line), creases = sandals.buckle()
    foot.add(v, f, np.where(tone[:, None], rgb(sandals.DARK), rgb(sandals.METAL)), rig.sandal(v), n, ink=line)
    for v, f, n in creases:
        strap.add(v, f, EDGE, rig.sandal(v), n, ink=0)
    v, f, n = sandals.shade()
    marks.add(v, f, rgb(COLOURS['skin']) * rgb('#e5cec9'), rig.sandal(v), n)
    for *line, w in sandals.TOE_LINES:
        sandals.crease(line, w, lambda v, f, n: marks.add(v, f, rgb(sandals.DARK), rig.sandal(v), n))
    start, d = VIEWS['front'][0]
    lost = [i for i, (pts, w) in enumerate(sandals.NAILS) if not along(pts, w, sandals.NAIL, marks, start, d, .3, on=('sandals_foot',), step=2)]
    log('sandals: lines left out', lost)
    # Everything so far was one foot.
    for name, layer in own.items():
        v, f, n, c, w, _ = layer.done()
        v, f = mirrored(v, f)
        layer.add(v, f, c[:, :3], rig.sandal(v), n * [-1, 1, 1], ink=c[:, 3])
    return own, None


TONES = np.array([PLAIN, STITCH, SHADE, EDGE])


def twin(own, weights):
    """The other foot or hand of a pair: the reflection of all there is so far. weights: those of its points, from their places and those of the first one."""
    for layer in own.values():
        if layer.count:
            v, f, n, c, w, _ = layer.done()
            v, f = mirrored(v, f)
            layer.add(v, f, c[:, :3], weights(v, w), n * [-1, 1, 1], ink=c[:, 3])


def carried(move, v, n, e=.3):
    """Normals of a surface whose points have moved."""
    turn = np.stack([(move(v + d) - move(v - d)) / (2 * e) for d in np.eye(3) * e], 1)
    m = np.linalg.solve(turn, n[..., None])[..., 0]
    return m / np.linalg.norm(m, axis=1)[:, None]


def make_boots():
    names = 'boots', 'boots_lines', 'boots_laces', 'boots_soles', 'boots_shine', 'boots_shaft', 'boots_shaft_lines', 'boots_shaft_laces', 'boots_socks', 'boots_slim', 'boots_slim_lines', 'boots_slim_laces'
    own, whole = {name: Layer() for name in names}, {name: Layer() for name in names[:3]}
    leather, marks, laces = whole.values()
    field, bind = boots.leather, rig.boot
    v, f, on = trim(*R['boot'][:2], boots.opening(R['boot'][0]))
    f = largest(f)
    v[on] = crossing(field, boots.opening, v[on])
    n = slope(field, v)
    n[:, 1] = np.where(FLOOR - v[:, 1] > 1300, np.maximum(n[:, 1], 0), n[:, 1])    # where it stands on the sole it is not turned to the floor
    leather.add(v, f, PLAIN, bind(v), n / np.linalg.norm(n, axis=1)[:, None])
    for ring in edges_on(f, on):
        p = crossing(field, boots.opening, even(v[ring], 7)[:-1])
        q, g, n, tone, line = rim(field, p, -slope(boots.opening, p), [(9, -2.6, -1, 2, 0), (.3, -2.2, -1, 2, 0), None, (.2, -2.2, .7, 3, 0), (-.1, .2, .5, 3, 1), (1.7, .35, .1, 3, 1)], True)
        leather.add(q, g, TONES[tone], bind(q), n, ink=line, solid=False)
    q, g, n, tone, line = boots.tongue()
    leather.add(q, g, TONES[tone], bind(q), n, ink=line)
    harden('boots', layers=whole)
    for c, w in ((boots.opening(v) + 4.4, 1), (boots.collar(v), 1.6)):
        for p, ring in follow(v, f, c):
            p = p[:-1] if ring else p
            away = p[:, 2] < SIDE - 1303    # not where the laces are
            seam(np.roll(p, -np.flatnonzero(away & ~np.roll(away, 1))[0], 0)[:away.sum()], w, STITCH, marks, field, bind)
    for p, ring in follow(v, f, boots.cap(v)):
        if len(p) > 9:
            cord(even(p, 5), bind, 1.1, layer=leather, colour=EDGE, ink=0, k=3, solid=False)
    start, d = VIEWS['front'][0]
    for p, w in boots.SHINE:
        along(p, w, PLAIN, own['boots_shine'], start, d, .8, on=('boots',), lift=.9, step=3)
    for p, ring in follow(v, f, boots.counter(v)):
        if len(p) > 9:
            seam(p[FLOOR - p[:, 1] < 1318], 1.6, STITCH, marks, field, bind)
    drawn('boots', ('boots',), whole)
    for x in (-18.6, 18.2):
        at = boots.upon(boots.MID + x, 1230.6, .5)[0]
        out = slope(field, at[None])[0]
        side = np.cross([0, 1, 0], out)
        for r, tone in ((2.5, EDGE), (1.2, PLAIN)):
            q, g, n = shorts.disc(at + out * (.2 if r < 2 else 0), side / np.linalg.norm(side), np.cross(out, side), r)
            marks.add(q, facing(q, g, n), tone, bind(q), n)
    low, bow = boots.laces()
    for p, r in low:
        cord(p, bind, r, layer=laces, colour=PLAIN, ink=.65, k=4)
    for p, r in bow:
        cord(p, bind, r, layer=own['boots_shaft_laces'], colour=PLAIN, ink=.65, k=4)
    q, g, n, tone, line = boots.sole()
    c = np.array([rgb(SOLE), rgb('#1f1713'), rgb('#2b221e')])
    own['boots_soles'].add(q, g, c[tone], rig.shoe(q), n, ink=line)
    cord(boots.stands(), rig.shoe, 1, closed=True, layer=leather, colour=EDGE, ink=0, k=3)
    (q, g, n, tone, line), ribs = boots.sock()
    own['boots_socks'].add(q, g, TONES[tone], rig.lower(q), n, ink=line)
    # What long pants hide is a mesh of its own, and so is its slimmer shape for them.
    for name, layer in whole.items():
        v, f, n, c, w, _ = layer.done()
        row = lambda q: FLOOR - q[:, 1]
        q = np.c_[v, n, c, w]
        for part, cuts in (('boots', [boots.SPLIT - row(q)]), ('boots_shaft', [row(q) - boots.SPLIT]), ('boots_slim', [row(q) - boots.SPLIT, None])):
            r, g = q, f
            for cut in cuts:
                r, g, _ = trim(r, g, boots.HIDDEN - row(r) if cut is None else cut)
            if not len(g):
                continue
            v, n = r[:, :3], r[:, 3:6]
            if part == 'boots_slim':
                v, n = boots.slimmer(v), carried(boots.slimmer, v, n)
            own[name.replace('boots', part)].add(v, g, r[:, 6:9], r[:, 10:], n, ink=r[:, 9])
    for p in ribs:
        seam(p, 1.2, STITCH, own['boots_shaft_lines'], lambda q: body.leg(q) - 2.4, rig.lower, step=12)
    twin(own, lambda v, w: w[:, rig.OTHER])
    return own, None


def vest(p):
    v = R['upper'][0]
    v = v[(np.abs(v[:, 0]) < 88) & (np.abs(FLOOR - 530 - v[:, 1]) < 100)]
    skin_ = like(v, rig.upper(v))
    # Behind her armpits her skin has a sharp divide between arm and chest. Cloth goes over it in a curve.
    return rig.vest(p, lambda q: sum(skin_(q + np.outer(smooth(5, -15, q[:, 2]), [0, up, 0])) * k for up, k in ((-16, .1), (-8, .22), (0, .36), (8, .22), (16, .1))))


def make_sports():
    own = {name: Layer() for name in ('sports', 'sports_edge', 'sports_lines', 'waist_skin', 'waist_lines', 'pants_waist', 'pants_waist_lines', 'cream_waist')}
    tones = np.array([PLAIN, STITCH, SHADE, EDGE])
    raw, field = R['sports'][:2], both(sports.cloth)
    v, f = opened('sports', *raw, field, (sports.neckline, sports.armhole, sports.white_hem), vest, deep=7, layers=own, step=7, k=3, exact=True)
    own['sports'].add(v, f, PLAIN, vest(v), slope(field, v))
    # The black layer: only where it can be seen, and a little under the white one.
    under = shift(field, sports.UNDER)
    inner = [(8, -2.6, -1, 2, 0), (.3, -2, -1, 2, 0), None, (.3, -2, .6, 3, 0), (1.3, 0, .4, 3, 1), None, (1.3, 0, .2, 0, 1)]
    u, f = settle(under, raw[0], 3), raw[1]
    turned = lambda q: clothes.turn(q, MIDDLE, 1302)
    for cut, white, step in ((sports.neckline, sports.neckline, 7), (sports.armhole, sports.armhole, 7), (sports.hem, None, 9)):
        edge = (lambda q, cut=cut: cut(q, True)) if white else cut
        cut_u, cut_f, on = trim(u, f, edge(u))
        for ring in edges_on(largest(cut_f), on):
            p = cut_u[ring]
            p, into = sports.lying(p, under, edge, 2 if white else step)
            parts = [(p, into, True)]
            if white:   # on her shoulders the white is all there is
                parts = []
                for on in (turned(p) < 46, turned(p) > 122) if cut is sports.neckline else (FLOOR - p[:, 1] > 501,):
                    at = np.roll(np.arange(len(p)), -np.flatnonzero(on & ~np.roll(on, 1))[0])[:on.sum()]
                    parts.append((*sports.lying(p[at], under, edge, step), False))
            for p, into, ring in parts:
                wide = sports.black(p, into, white, under) if white else 659.5 - 638
                rows = inner + ([(wide * .5, 0, 0, 0, 1)] if wide is not None and np.max(wide) > 16 and white else []) + [(wide, 0, 0, 0, 1)]
                v, g, n, tone, line = rim(under, p, into, rows, ring)
                own['sports_edge'].add(v, g, tones[tone], vest(v), n, ink=line)
    harden('sports', layers=own)
    v, f = own['sports'].v[-1], own['sports'].f[-1] - own['sports'].count + len(own['sports'].v[-1])
    marks = own['sports_lines']
    for p, ring in follow(v, f, sports.neckline(v) + 8.5):
        seam(p, 1.3, STITCH, marks, field, vest, ((0, .05), (.16, .2), (.8, .84), (.95, 1)), ring)
    drawn('sports', ('sports',), own, 8)

    v, f, n = sports.skin()
    own['waist_skin'].add(v, f, rgb(COLOURS['skin']), rig.trunk(v), n)
    harden('waist_skin', layers=own)
    marks, dim = own['waist_lines'], rgb(COLOURS['skin']) * rgb('#e5cec9')
    start, d = VIEWS['front'][0]
    fill(sports.NAVEL, '#efb9a4', marks, start, d, ('waist_skin',), .4)
    along(sports.NAVEL_LINE, 1.6, ink.LINE, marks, start, d, .3, on=('waist_skin',), lift=.8, step=3)
    # The shadow of the hem.
    v, f = sports.ring([654, lambda a: 667 + 1.2 * np.cos(a)], [-.35, -.35])
    marks.add(v, sports.facing(v, f, slope(sports.waist, v)), dim, rig.trunk(v), slope(sports.waist, v))

    # An upper edge for what she wears below it, whose own hides inside longer tops.
    v, f = R['pants'][:2]
    pants = like(v, rig.soften(rig.lower(v, 0), f, rig.around_seat(v), 24))
    v, f = R['shorts'][:2]
    cream = like(v, rig.soften(rig.lower(v), f, rig.around_seat(v), 24))
    for name, edge, below, weights, plain in (('pants_waist', sports.edge_row(724, 712, 704), both(clothes.pants), pants, None), ('cream_waist', sports.edge_row(729, 719, 712), both(body.shorts), cream, COLOURS['cloth'])):
        v, f, n, tone, line = sports.band(edge, below, 761)
        w, k = weights(v), smooth(738, 750, FLOOR - v[:, 1])[:, None]
        w = rig.trunk(v) * (1 - k) + w * k if plain else rig.waisted(w, v)
        c = np.array([rgb(plain), rgb(plain), rgb(plain) * rgb('#cfbfab'), rgb(COLOURS['ink'])]) if plain else np.array([PLAIN, STITCH, SHADE, EDGE])
        own[name].add(v, f, c[tone], w, n, ink=line)
        m = sports.COLUMNS
        p, q = v[5 * m:6 * m], n[5 * m:6 * m]
        flat = np.r_[p + [0, .8, 0], p - [0, .8, 0]] + np.tile(q, (2, 1)) * .5
        i, j = np.arange(m), (np.arange(m) + 1) % m
        own[name].add(flat, np.stack([i, j, m + j, m + i], 1)[:, ::-1], rgb(ink.FOLD) if plain else STITCH, np.tile(w[5 * m:6 * m], (2, 1)), np.tile(q, (2, 1)), ink=0)
    # Below that waistband the pants are the same, only held by it.
    for name in ('pants_top', 'pants_top_lines'):
        whole, at = L[name], 0
        for v, f, n, c, w, uv, solid in zip(whole.v, whole.f, whole.n, whole.c, whole.w, whole.uv, whole.solid):
            f, at = f - at, at + len(v)
            f = f[~above(748)(v)[f].all(1)]
            if len(f):
                own[name.replace('top', 'waist')].add(v, f, c[:, :3], rig.waisted(w, v), n, uv, c[:, 3], solid[0])
    return own, None


METAL, METAL_DARK, SOLE = '#aaa39b', '#4a4440', '#4f433c'


def make_shorts():
    names = 'short_pants', 'short_pants_lines', 'short_pants_leather', 'short_pants_metal', 'short_pants_shade', 'short_pants_skin', 'suspenders', 'suspenders_metal', 'suspenders_tee', 'suspenders_tee_metal', 'tee_tucked', 'tee_tucked_lines'
    own = {name: Layer() for name in names}
    fabric, marks, leather, metal, shade_ = (own[name] for name in names[:5])
    tones = np.array([PLAIN, STITCH, SHADE, EDGE])
    steel = np.array([rgb(METAL), rgb(METAL), rgb(METAL_DARK), rgb('#1a1110')])
    stiff = lambda at, w=rig.trunk: lambda p: np.repeat(w(np.reshape(at, (1, 3))), len(p), 0)
    flip_ = lambda v, f, n, *more: (*mirrored(v, f), n * [-1, 1, 1], *more)

    def put(layer, part, weights, colours=tones, both=False, solid=False):
        for v, f, n, tone, line in [part] + ([flip_(*part)] if both else []):
            layer.add(v, f, colours[tone], weights(v), n, ink=line, solid=solid)

    # The cloth from the belt to the cuffs.
    field = shorts.on_cloth
    v, f, _ = R['short pants']
    end = shorts.belt_end(shorts.angle(v))
    w = rig.belted(rig.soften(rig.shorts(v, end), f, rig.around_seat(v), 24), v, end)
    both_ = np.c_[v, w]
    for cut in (shorts.under_belt, shorts.under_cuff):
        both_, f, _ = trim(both_, f, cut(both_[:, :3]))
    v, weights = both_[:, :3], both_[:, 3:]
    n, r = slope(field, v), FLOOR - v[:, 1]
    n[:, 1] = np.where((r > 790) & (r < 850), np.maximum(n[:, 1], -.15), n[:, 1])   # no hard shadow between the legs
    fabric.add(v, f, PLAIN, weights, n / np.linalg.norm(n, axis=1)[:, None])
    harden('short_pants', layers=own)
    drawn('short_pants', ('short_pants',), own, 6, .95)
    v, f, n, tone, line = shorts.belt_shade()
    marks.add(v, f, SHADE, like(R['short pants'][0], w)(v), n)
    leg = lambda p: rig.shorts(p, 760)
    put(fabric, shorts.waistband(), rig.trunk)
    put(fabric, shorts.cuff(), leg, both=True)
    skin_ = shift(lambda q: body.leg(q), 0)
    v, f, n, _, _ = shorts.leg_shade(skin_)
    for v, f, n in ((v, f, n), flip_(v, f, n)):
        shade_.add(v, f, rgb(COLOURS['skin']) * rgb('#e5cec9'), rig.lower(v), n)

    # The upper end of the skin on her legs, straight and high enough under the cuffs. Higher up it would come out at the back when she crouches.
    whole, at = L['skin_seat'], 0
    for v, f, n, c, w in zip(whole.v, whole.f, whole.n, whole.c, whole.w):
        f, at = f - at, at + len(v)
        f = f[(FLOOR - v[f][..., 1]).max(1) > 852]
        p, f, _ = trim(np.c_[v, n, c, w], f, 852 - (FLOOR - v[:, 1]))
        own['short_pants_skin'].add(p[:, :3], f, p[:, 6:9], p[:, 10:], p[:, 3:6], ink=p[:, 9])

    # The belt and what is on it.
    dim = tones.copy()
    dim[0] = SHADE * .7    # the loops and suspenders are a little darker than the belt
    put(leather, shorts.belt(), rig.trunk)
    for x, wide, top, end in ((-70.5, 19, 733, 763), (-55.2, 9.5, 737, 762.5)):
        put(leather, shorts.loop(x, wide, top, end, shorts.on_belt, 1.7 if wide > 12 else 1.2, (0, 1)), rig.trunk, dim, True)
    put(fabric, shorts.loop(-59.5, 11, 710.5, 740.5, shorts.on_belt, 1.6, (0, -1)), rig.trunk, both=True)
    at, x, y, out = shorts.lying(-2, 751, shorts.on_belt)
    put(metal, frame(at, x, y, (21, 17), 5.2, 5, 2.6), stiff(at), steel)
    put(metal, frame(at - x * 13 - y * 1 + out * 1.6, x, y, (7, 1.9), 0, 1.8, 1.6, -.5, .9), stiff(at), steel)
    for column in (-32.5, 32):
        at, x, y, out = shorts.lying(column, 751, shorts.on_belt, .5)
        for r, tone in ((3.2, 3), (1.5, 0)):
            v, f, n = shorts.disc(at + out * (.3 if tone == 0 else 0), x, y, r)
            leather.add(v, facing(v, f, n), tones[tone], stiff(at)(v), n, ink=0, solid=False)
    # The rings hang behind the lower edge of the belt, and move with the cloth under their lower ends.
    at, x, y, out = shorts.lying(-70, 765.5, field, 2.4)
    cloth_ = like(fabric.v[0], fabric.w[0])
    ring = frame(at, x, y, (9.6, 11), 2.8, 9.4, 2, -2, 1.4, 4)
    for x, part in ((1, ring), (-1, flip_(*ring))):
        put(metal, part, stiff((at - [0, 8.5, 0]) * [x, 1, 1], cloth_), steel)
    hangs = lambda v: rig.rigid(v, 'pouchL' if v[0, 0] < 0 else 'pouchR')
    for part in (shorts.pouch(), shorts.flap()):
        put(leather, part, hangs, both=True)
    put(metal, shorts.stud(), hangs, steel, True)

    shirt_ = lambda p: rig.tee(p, clothes.tee_sleeve, clothes.tee_body)
    # The end of the shirt, taken in: the same triangles as far as they show, moved.
    for name in ('tee_tucked', 'tee_tucked_lines'):
        whole, at = L[name.replace('tucked', 'hem')], 0
        for v, f, n, c, w, on in zip(whole.v, whole.f, whole.n, whole.c, whole.w, whole.solid):
            f, at = f - at, at + len(v)
            if not on[0] or shorts.below(v).min() > 0:   # the hem itself
                continue
            for u in (shorts.TUCK, -12, -6, -.5, 3):   # finer where it bends. Above the first nothing changes
                v, f, n, c, w = parted(v, f, u - shorts.below(v), n, c, w)
            f = f[shorts.below(v)[f].min(1) < 8.5]
            q, k = shorts.tuck(v), smooth(shorts.TUCK, shorts.TUCK + 5, shorts.below(v))[:, None]
            soft = slope(shorts.on_cloth, q)    # even light where it is taken in, and shade just above the waistband
            soft[:, 1] -= .8 * smooth(-7, -1, shorts.below(v))
            m = n * (1 - k) + soft * k
            w = w * (1 - k) + shirt_(np.c_[v[:, 0], np.maximum(v[:, 1], FLOOR - 744), v[:, 2]]) * k
            if name.endswith('lines'):    # on the cloth where it is now, and bending with it
                q, w = beside(q, 'tee_tucked', np.where(np.abs(c[:, :3] - SHADE).max(1) < .01, .65, 1.05))
            own[name].add(q, f, c[:, :3], w, m / np.linalg.norm(m, axis=1)[:, None], ink=c[:, 3])
        harden(name, layers=own)

    # Suspenders in two shapes: for the sports top and the camisole, and for the shirt.
    for name, base, under, w in (('suspenders', shorts.bare, shorts.deeper, vest), ('suspenders_tee', shorts.shirt, None, shirt_)):
        for part, what, at, side in shorts.suspenders(base, under, on_shirt=w is shirt_):
            layer = own[name + ('_metal' if what in ('metal', 'slot') else '')]
            colours = steel if what in ('metal', 'slot') else tones if what == 'keeper' else dim
            v, f, n, tone, line = part
            f = facing(v, f, n)
            for x in (-1, 1):
                if side not in (0, x):
                    continue
                q = v if x < 0 else v * [-1, 1, 1]
                if at is None:   # the ends keep to their clips
                    r, end = FLOOR - q[:, 1], np.where(q[:, 2] > 0, *shorts.CLIPS)
                    k = smooth(end - 14, end - 4, r)[:, None]
                    share = w(settle(both(base), q, 6)) * (1 - k) + rig.trunk(np.c_[q[:, 0], FLOOR - end, q[:, 2]]) * k
                else:
                    share = stiff(at * [-x, 1, 1], w)(q)
                layer.add(q, f if x < 0 else f[:, ::-1], colours[tone], share, n * [-x, 1, 1], ink=line, solid=False)
    return own, None


def make_gloves():
    own = {name: Layer() for name in ('gloves', 'gloves_lines', 'gloves_bands', 'gloves_metal')}
    leather, marks, cloth, metal = own.values()
    hold = lambda q: rig.rigid(q, 'handL')
    steel = np.array([rgb(METAL), rgb(METAL), rgb(METAL_DARK), rgb('#1a1110')])

    def bind(q):
        """Like her skin, but all of it keeps to the hand and not to forearm or fingers, except for the thumb."""
        w = rig.upper(q)
        for i, name in enumerate(rig.NAMES):
            if name not in ('handL', 'thumbL1', 'thumbL2'):
                w[:, rig.INDEX['handL']] += w[:, i]
                w[:, i] = 0
        return w

    def put(layer, part, weights, colours=TONES, solid=True):
        v, f, n, tone, line = part
        layer.add(v, f, colours[tone], weights(v), n, ink=line, solid=solid)

    field = gloves.leather
    v, f, _ = trim(*R['glove'][:2], gloves.sleeve(R['glove'][0]))
    v, f = opened('gloves', v, f, field, (gloves.thumb_end,), bind, 1.7, 7, 1, layers=own, step=4, k=3, exact=True)
    leather.add(v, f, PLAIN, bind(v), slope(field, v))
    harden('gloves', layers=own)
    drawn('gloves', ('gloves',), own)
    for name in gloves.ENDS:
        part, seams, e = gloves.finger(name)
        on = lambda q: rig.rigid(q, name + 'L1')
        put(leather, part, on)
        for p, n in seams:
            side = np.cross(e, n)
            wide = np.array([.4, 1, 1, .8])[:, None] * .55
            m, n = len(p), np.tile(n, (len(p), 1))
            q = np.r_[p - side * wide, p + side * wide] + np.tile(n, (2, 1)) * .6
            marks.add(q, facing(q, np.array([(i, i + 1, m + i + 1, m + i) for i in range(m - 1)]), np.tile(n, (2, 1))), STITCH, on(q), np.tile(n, (2, 1)))
    put(leather, gloves.cuff(), hold)
    for p in gloves.cuff_seams():
        seam(p, 1.2, STITCH, marks, gloves.on_cuff, hold, step=6.5)
    upper_, lower_ = gloves.bands()
    put(cloth, upper_, rig.upper)
    put(cloth, lower_, hold)
    for p in gloves.wrinkles():
        seam(p, 1.1, STITCH, own['gloves_lines'], shift(body.upper, -1.4), rig.upper, step=6)
    plate, more = gloves.plate()
    put(metal, plate, hold, steel)
    for q, g, n in more:
        metal.add(q, g, rgb(METAL_DARK), hold(q), n, ink=0, solid=False)
    for part in gloves.studs():
        put(metal, part, hold, steel)
    twin(own, lambda v, w: w[:, rig.OTHER])
    return own, None


OWN_FILES = {'sports': make_sports, 'shorts': make_shorts, 'sundress': make_sundress, 'sandals': make_sandals, 'boots': make_boots, 'gloves': make_gloves}
for name, make in OWN_FILES.items():
    if not ONLY or name in ONLY:
        layers, extras = make()
        export(os.path.join(OUT, 'clothes', f'{name}.glb'), layers, rig.OWN.get(name, []), extras)
if not ONLY:
    del L['skin_top']   # every top hides it or shows skin_bare instead. Until here lines were drawn on it
    export(os.path.join(OUT, 'dancer.glb'), L, rig.BODY)
