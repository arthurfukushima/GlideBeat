"""The fingerless gloves of sheet-athletic.jpg with their cuffs and bands, all for the hand on the left of the front view; the other one is its reflection.
Everything but thumb and fingers keeps to the hand: her wrist only turns round the axis of her forearm."""
import numpy as np
import body
from body import ELBOW, FINGERS, WRIST, arm, around
from shapes import INK, facing, join, slope, spline, tube, within

unit = lambda q: q / np.linalg.norm(q, axis=-1, keepdims=True)
F = unit(WRIST - ELBOW)                                                  # down her forearm
H = unit(FINGERS['middle'][0] - WRIST)                                   # along the back of her hand
ACROSS = unit(np.array([.61, 0, -.79]))                                  # from the index to the little finger
N = unit(np.cross(H, ACROSS)) * np.sign(np.cross(H, ACROSS) @ [-1, 0, 0])   # out of the back of her hand
EN = unit(N - (N @ F) * F)                                               # the same two, square to the forearm
EA = unit(ACROSS - (ACROSS @ F) * F - (ACROSS @ EN) * EN)
OUT = 2.0                                                                # how much thicker than her hand the leather makes it
# How far beyond its knuckle each finger comes out, and the thickness of the bare finger there.
ENDS = {'index': (13, 6.3), 'middle': (13, 6.4), 'ring': (11, 6), 'little': (8.5, 5.4)}
THUMB = 13.5       # and how far beyond its middle joint the thumb does
TOP = -9.0         # where the leather begins, inside the cuff

down = lambda P: (P - WRIST) @ F
_t = FINGERS['thumb']
_THUMB_WAY = unit(_t[2] - _t[1])


def leather(P):
    """Palm and thumb: her hand without fingers, a little thicker."""
    def f(q):
        d = arm(q)
        for name, r0, r1 in (('index', 12, 7.4), ('middle', 12.5, 7.4), ('ring', 12, 7), ('little', 11, 6.4)):
            k = FINGERS[name][0]
            d = join(d, tube(q, [WRIST + (k - WRIST) * .08, WRIST + (k - WRIST) * .6, k], [r0, (r0 + r1) / 2 + .8, r1]), 7)
        d = join(d, tube(q, [WRIST + (_t[0] - WRIST) * .3, _t[0], _t[1]], [11, 10.5, 8.6]), 9)
        return join(d, tube(q, spline(_t[1:], 7), np.linspace(7.8, 5.6, 7)), 5)
    return np.maximum(within(P, *around([WRIST, *sum(FINGERS.values(), [])], 32), f) + INK - OUT, TOP - 1.5 - down(P))


def sleeve(P):
    """Negative on the leather below its upper end."""
    return TOP - down(P)


def thumb_end(P):
    """Positive on the part of the thumb that is bare."""
    return np.where(tube(P, _t[1:], [6, 6, 6]) < 9, (P - _t[1]) @ _THUMB_WAY - THUMB, -9)


def beneath(P, more=4.0):
    """Positive on the skin that the gloves hide, on both sides of her: `more` behind each of their edges."""
    q = np.c_[-np.abs(P[:, 0]), P[:, 1:]]
    names = list(FINGERS)
    dist = np.stack([tube(q, FINGERS[n], [6] * len(FINGERS[n])) for n in names], 1)
    start = np.array([FINGERS[n][n == 'thumb'] for n in names])
    way = np.array([_THUMB_WAY if n == 'thumb' else unit(FINGERS[n][1] - FINGERS[n][0]) for n in names])
    end = np.array([THUMB if n == 'thumb' else ENDS[n][0] for n in names])
    past = ((q[:, None] - start) * way).sum(2) - end + more
    near = dist.argmin(1)
    return np.minimum(down(q) - BAND[0] - more, -past[np.arange(len(q)), near])


# ---------------------------------------------------------------- round the forearm
def on_ring(s, a, r):
    """Points round the axis of her forearm: how far beyond the wrist, the angle from the back of her hand to the little finger, the distance."""
    s, a, r = np.broadcast_arrays(*(np.asarray(x, float) for x in (s, a, r)))
    return WRIST + F * s[..., None] + (EN * np.cos(a)[..., None] + EA * np.sin(a)[..., None]) * r[..., None]


def reach(field, s, a, lift):
    """The same on a surface, and as far above it as lift says."""
    s, a = np.broadcast_arrays(np.asarray(s, float), np.asarray(a, float))
    r = np.full(s.shape, 24.0)
    for _ in range(40):
        r -= np.clip(field(on_ring(s, a, r).reshape(-1, 3)).reshape(s.shape) - lift, -4, 4) * .8
    return on_ring(s, a, r)


def loft(rows, skip, closed=True):
    """Rows of points (each with normals, what they are and ink) joined to a surface. skip: rows without faces to the next one."""
    n = len(rows[0][0])
    f = np.array([(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(len(rows) - 1) if i not in skip for j in range(n if closed else n - 1)])
    v, nr = np.concatenate([r[0] for r in rows]), unit(np.concatenate([r[1] for r in rows]))
    return v, facing(v, f, nr), nr, np.concatenate([np.full(n, r[2]) for r in rows]), np.concatenate([np.full(n, float(r[3])) for r in rows])


CUFF = (-31.0, -5.0)       # its upper and lower edge, beyond the wrist
CUFF_R = (21.4, 20.2)      # and its thickness there
wide = lambda s: CUFF_R[0] + (CUFF_R[1] - CUFF_R[0]) * (s - CUFF[0]) / (CUFF[1] - CUFF[0])


def cuff():
    """Points, faces, normals, what each point is (0 its colour, 2 shadow, 3 contour), ink."""
    a = np.arange(20) / 20 * 2 * np.pi
    out = EN * np.cos(a)[:, None] + EA * np.sin(a)[:, None]
    top, low = CUFF
    rows = [  # beyond the wrist, distance from the axis, which way it faces: out and down, what it is, ink
        (top + 5, 18.2, -1, 0, 2, 0), (top + .5, 18.4, -1, -.2, 2, 0), (top + .5, 18.4, -.2, -1, 3, 0), (top, 19, 0, -1, 3, 0), (top, 19, 0, -1, 0, 1), (top + .2, wide(top) - .8, .7, -.7, 0, 1), (top + 1.8, wide(top), 1, -.1, 0, 1),
        (low - 1.8, wide(low), 1, .1, 0, 1), (low - .2, wide(low) - .9, .7, .7, 0, 1), (low - .4, 17.6, 0, 1, 0, 0), (low - .4, 17.6, 0, 1, 3, 0), (low - 1, 15.6, 0, 1, 3, 0)]
    return loft([(on_ring(s, a, r), out * o + F * d, kind, line) for s, r, o, d, kind, line in rows], (1, 3, 9))


def on_cuff(P):
    q = P - WRIST
    s = q @ F
    return np.linalg.norm(q - F * s[:, None], axis=1) - wide(s)


def cuff_seams():
    """Lines of points on the cuff."""
    top, low = CUFF[0] + 4, CUFF[1] - 4
    round_ = lambda s, a, b: on_ring(s, np.radians(np.linspace(a, b, 30)), wide(s))
    up = lambda a, b=0.0: on_ring(np.linspace(top + b, low, 6), np.radians(a), wide(top))
    return [round_(top, -168, 104), round_(low, -168, 104), up(-88), up(14), up(104, 7), up(-150, 8)]


BAND = (-54.0, -28.0)
LOWER = (TOP + 1, 3.2)


def bands():
    """The wide one on her forearm, then the one round the glove below the cuff: like cuff()."""
    a = np.arange(18) / 18 * 2 * np.pi
    skin = lambda q: body.upper(q)
    for field, rows, skip in (
            (skin, [(BAND[0] - .5, .1, -.6, 3, 0), (BAND[0], 1.4, -.5, 3, 1), (BAND[0] + .9, 1.7, 0, 3, 1), (BAND[0] + .9, 1.7, 0, 0, 1), (-45, 1.8, 0, 0, 1), (-36, 1.7, 0, 0, 1), (BAND[1], 1.3, 0, 0, 0)], (2,)),
            (leather, [(LOWER[0], .8, 0, 0, 0), (LOWER[1] - .9, 1.5, 0, 0, 1), (LOWER[1] - .9, 1.5, 0, 3, 1), (LOWER[1], 1.2, .5, 3, 1), (LOWER[1] + .5, .1, .6, 3, 0)], (1,))):
        made = []
        for s, lift, lean, kind, line in rows:
            p = reach(field, s, a, lift)
            n = slope(field, p)
            made.append((p, unit(n - (n @ F)[:, None] * F) + F * lean, kind, line))
        yield loft(made, skip)


def wrinkles():
    """Lines of points round the upper band."""
    return [reach(body.upper, s + bend * np.linspace(-1, 1, 9) ** 2, np.radians(np.linspace(a, b, 9)), 1.8) for s, bend, a, b in ((-46.5, 1.2, -165, -40), (-39.6, 1, -120, 20), (-46, 1.2, 55, 150), (-38, .8, 85, 165))]


# ---------------------------------------------------------------- the fingers
def finger(name):
    """What stays of a glove's finger, from inside the knuckle to its end: like cuff(). Then lines of points for the seams on both its sides."""
    (end, r), (k, mid, _) = ENDS[name], FINGERS[name]
    e = unit(mid - k)
    up = unit(N - (N @ e) * e)
    side = unit(ACROSS - (ACROSS @ e) * e - (ACROSS @ up) * up)
    bare = r - .55
    a = np.arange(10) / 10 * 2 * np.pi
    c, s = np.cos(a), np.sin(a)
    thick = np.where(c > 0, 1.95, 1.4)
    out = up * c[:, None] + side * s[:, None]
    ring = lambda u, less=0.0, k_=1.0: k + e * u + up * (c * (bare + thick - less) * k_)[:, None] + side * (s * (bare + .9 - less) * k_)[:, None]
    rows = [(ring(-4, 0, .82), out - e * .7, 0, 1), (ring(0), out, 0, 1), (ring(end * .5), out, 0, 1), (ring(end - .9), out, 0, 1), (ring(end - .9), out, 3, 1), (ring(end, .2), out + e * .5, 3, 1), (ring(end, 2.6), e + out * .01, 3, 0)]
    seams = []
    for way, turn in ((1, 46), (-1, 46), (1, 134), (-1, 134)):
        t = np.radians(turn * way)
        u = np.linspace(2.5, end - .5, 4)[:, None]
        h, w = np.cos(t) * (bare + (1.95 if turn < 90 else 1.4)), np.sin(t) * (bare + .9)
        seams.append((k + e * u + up * h + side * w, unit(up * np.cos(t) + side * np.sin(t))))
    return loft(rows, (3,)), seams, e


# ---------------------------------------------------------------- the metal
def upon(u, v, tilt=0.0):
    """A place on the back of the glove, u from the wrist to the knuckles and v towards the little finger, and the way out there, which is where the ray came from. tilt: degrees to the front."""
    t = np.radians(tilt)
    way = unit(N * np.cos(t) - ACROSS * np.sin(t))
    p = WRIST + H * u + ACROSS * v + way * 30
    for _ in range(60):
        p = p - way * (leather(p[None])[0] * .8)
    return p, way


PLATE = (15.8, 10.4)       # half its size


def plate():
    """Points, faces, normals, what each point is (0 its colour, 3 contour), ink. Then its line and rivets: points, faces, normals."""
    at, out = upon(27, -7, 12)
    y = unit(H - (H @ out) * out)
    x = unit(ACROSS - (ACROSS @ out) * out - (ACROSS @ y) * y)
    # It bends round the hand, and is straight the other way: seen along the hand, how far the glove is from a middle inside it.
    t = np.radians(np.arange(-84, 85, 4.0))
    middle = at - out * 14
    way = out * np.cos(t)[:, None] + x * np.sin(t)[:, None]
    far = []
    for b in (-9, -4, 0, 4, 9):
        r = np.full(len(t), 34.0)
        for _ in range(60):
            r -= np.clip(leather(middle + y * b + way * r[:, None]), -3, 3) * .7
        far.append(r)
    r = np.max(far, 0)
    for _ in range(6):
        r = np.convolve(np.pad(r, 1, 'edge'), [.25, .5, .25], 'valid')
    curve = np.stack([np.sin(t), np.cos(t)], 1) * (r + .3)[:, None]
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(curve, axis=0), axis=1))]
    s -= np.interp(0, t, s)
    # A skewed outline, as it is drawn: columns from its front to its back edge, and how high it is there.
    c = np.array([-1, -.9, -.62, -.32, 0, .45, .9, 1])
    h = np.array([.84, 1, 1, 1, 1, 1, 1, .84])
    loop = np.r_[np.c_[c, h], np.c_[c, -h][::-1]]

    def put(less, height):
        q = loop * [PLATE[0] - less, PLATE[1] - less]
        return bent(q[:, 0], q[:, 1], height)

    def bent(a, b, height):
        a, b = np.asarray(a, float), np.asarray(b, float)
        p = np.stack([np.interp(a, s, k) for k in curve.T], 1)
        d = unit(np.stack([np.interp(a + 1.5, s, k) - np.interp(a - 1.5, s, k) for k in curve.T], 1))
        n = out * d[:, :1] - x * d[:, 1:]
        return middle + x * p[:, :1] + out * p[:, 1:] + y * b[:, None] + n * height, n
    away = unit(loop[:, :1] * x + loop[:, 1:] * y)
    rows = []
    for less, height, lean, kind, line in ((-.8, -2, 1, 3, 0), (-.4, 1, 1, 3, 1), (.5, 1.7, .3, 3, 1), (.5, 1.7, .3, 0, 1), (1.6, 1.9, 0, 0, 1)):
        p, n = put(less, height)
        rows.append((p, n + away * lean, kind, line))
    v, f, n, tone, line = loft(rows, (2,))
    m, k = len(loop), len(c)
    base = m * (len(rows) - 1)
    lid = np.array([(base + j, base + j + 1, base + m - 2 - j, base + m - 1 - j) for j in range(k - 1)])
    f = np.r_[f, facing(v, lid, n)]
    marks = []
    a = np.linspace(-1, 1, 5) * (PLATE[0] - 6.4)
    for j in (-1, 1):
        (p, n_), (q, _) = (bent(a, j * (PLATE[1] - less) + 0 * a, 2.2) for less in (3.2, 4))
        marks.append((np.r_[p, q], np.array([(i, i + 1, 5 + i + 1, 5 + i) for i in range(4)]), np.r_[n_, n_]))
    for i in (-1, 1):
        for j in (-1, 1):
            t = np.arange(6) / 6 * 2 * np.pi
            q, n_ = bent(i * (PLATE[0] - 3.6) + 1.5 * np.cos(t), j * (PLATE[1] - 3.6) + 1.5 * np.sin(t), 2.5)
            marks.append((q, np.array([(0, 1, 2, 3), (0, 3, 4, 5)]), n_))
    return (v, f, n, tone, line), [(q, facing(q, g, n_), n_) for q, g, n_ in marks]


STUDS = {'index': (30, 3.6), 'middle': (10, 3.2), 'ring': (-4, 3.2), 'little': (-22, 2.8)}   # how far each is turned to the front, how far before its knuckle


def studs():
    """Four domes: like cuff()."""
    a = np.arange(10) / 10 * 2 * np.pi
    for name, (turn, before) in STUDS.items():
        k = FINGERS[name][0]
        q = k - WRIST
        p, out = upon(q @ H - before, q @ ACROSS, turn)
        # Rather where this ray leaves the knuckle than where it leaves the middle of the hand.
        p = k - unit(k - WRIST) * before + out * 20
        for _ in range(60):
            p = p - out * (leather(p[None])[0] * .8)
        x = unit(np.cross(out, H))
        y = np.cross(out, x)
        way = x * np.cos(a)[:, None] + y * np.sin(a)[:, None]
        rows = [(p + way * r + out * h, out * n + way * (1 - n), kind, line) for r, h, n, kind, line in ((4.7, -1.6, .1, 3, 0), (4.4, 1, .2, 3, 1), (3.9, 1.6, .4, 3, 1), (3.9, 1.6, .4, 0, 1), (2.2, 2.9, .8, 0, 1))]
        v, f, n, tone, line = loft(rows, (2,))
        lid = 40 + np.array([(0, 1, 2, 3), (0, 3, 4, 9), (4, 5, 8, 9), (5, 6, 7, 8)])
        yield v, np.r_[f, facing(v, lid, n)], n, tone, line
