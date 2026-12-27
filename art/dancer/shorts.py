"""The shorts of sheet-athletic.jpg with their belt, pouches and suspenders. Same units as body.py."""
import numpy as np
import body as B
import sports as S
from clothes import row_of, tee
from shapes import FLOOR, INK, MIDDLE, SIDE, even, facing, frame, join, pchip, settle, slices, slope, smooth, spline, strip, within

HIPS = [(r, MIDDLE - w, MIDDLE + w, f, b) for r, w, f, b in [  # row, half width, front, back
    (694, 86, 1210, 1341.5), (700, 89.5, 1209, 1343), (712, 94.4, 1208.2, 1345.5), (727, 98.5, 1208.5, 1349), (740, 102, 1209, 1352), (752, 104.5, 1210, 1354.5), (765, 107.8, 1210.5, 1357.5), (780, 110.8, 1211.5, 1361.5), (795, 113.3, 1213.5, 1363.5),
    (812, 110.5, 1219, 1358), (820, 105, 1225, 1351), (827, 97, 1240, 1340), (833, 84, 1260, 1318)]]
LEG = [(752, 262, 344, 1233, 1336), (775, 246, 347.5, 1219, 1352), (795, 237.2, 348.6, 1214.5, 1362.5), (815, 234.4, 347.6, 1219.5, 1358.5), (830, 233.6, 346, 1226, 1352), (845, 233.4, 344.6, 1228.5, 1347.5), (875, 233.4, 344, 1229, 1346)]
round_her = lambda a, rows: pchip(np.degrees(np.abs(a)), [0, 30, 60, 90, 120, 150, 180], rows)
edge = lambda a: round_her(a, [727.5, 725.5, 720.5, 713.5, 707.5, 703.3, 701.8])        # the upper edge of the waistband
TUCK = -18          # how far above it a loose top begins to go in


def angle(P):
    """Direction seen from the middle of her hips: 0 is the front."""
    return np.arctan2(P[:, 0] / 98, (P[:, 2] - SIDE + 1280) / 71)


def below(P):
    """Rows below the edge of the waistband."""
    return row_of(P) - edge(angle(P))


belt_top = lambda a: round_her(a, [738, 736, 731, 724.5, 718.5, 713, 711])
belt_end = lambda a: round_her(a, [765.5, 763.5, 757.5, 750, 743.5, 737, 734.5])
BELT = 3.6          # how far the belt stands off the cloth
FOLD, CUFF_END = 851, 869.5
sag = lambda x: ((np.abs(x) - 60) / 57) ** 2 * 6.5          # edges round a leg are lowest under its middle


def cloth(P):
    """Hips and legs without openings."""
    hips = within(P, (-125, FLOOR - 850, -90), (125, FLOOR - 684, 90), lambda q: slices(q, HIPS, 2.15))
    side = within(P, (-125, FLOOR - 885, -90), (8, FLOOR - 745, 90), lambda q: slices(q, LEG, 2.1))
    return join(hips, side, 8) + INK


half = lambda f: lambda P: f(np.c_[-np.abs(P[:, 0]), P[:, 1:]])
on_cloth = half(cloth)
on_belt = lambda P: on_cloth(P) - BELT


def under_belt(P):
    """Cut for the cloth: it begins a little under the belt."""
    return belt_end(angle(P)) - 7 - row_of(P)


def under_cuff(P):
    return row_of(P) - (FOLD + 4 - sag(P[:, 0]))


def round_hips(row, inset, a):
    p = B.ring(HIPS, row, a, -INK, 2.15)
    return p - slope(on_cloth, p) * inset


def tiles(rows, columns, gaps=(), closed=True):
    """Faces between rows of points. gaps: rows that don't join the one before."""
    n = columns if closed else columns - 1
    i, j = np.meshgrid([r for r in range(rows - 1) if r + 1 not in gaps], np.arange(n), indexing='ij')
    k = (j + 1) % columns
    return np.stack([i * columns + j, (i + 1) * columns + j, (i + 1) * columns + k, i * columns + k], -1).reshape(-1, 4)


def grid(rows, gaps=(), closed=True):
    """A surface from rows of (points, normals, tone, ink)."""
    v, n = np.concatenate([r[0] for r in rows]), np.concatenate([r[1] for r in rows])
    k = len(rows[0][0])
    return v, facing(v, tiles(len(rows), k, gaps, closed), n), n, np.repeat([r[2] for r in rows], k), np.repeat([r[3] for r in rows], k).astype(float)


def waistband(columns=48):
    """From its inner side over the edge down to the belt."""
    a = np.linspace(-np.pi, np.pi, columns, endpoint=False)
    out = []
    for down, inset, lean, tone, ink in ((13, 2.7, -1, 2, 0), (.6, 2.3, -1, 2, 0), (.6, 2.3, .8, 3, 0), (-.2, 1, 1, 3, 1), (1.2, 0, .4, 3, 1), (1.2, 0, .2, 0, 1), (None, 0, 0, 0, 1)):
        row = edge(a) + down if down is not None else belt_top(a) + 5
        p = round_hips(row, inset, a)
        n = slope(on_cloth, p)
        n[:, 1] = np.maximum(n[:, 1], 0)
        n = -n if lean == -1 else n + [0, lean, 0]
        out.append((p, n / np.linalg.norm(n, axis=1)[:, None], tone, ink))
    return grid(out, (2, 5))


def belt(columns=52):
    a = np.linspace(-np.pi, np.pi, columns, endpoint=False)
    return strip(on_cloth, round_hips(belt_top(a), 0, a), round_hips(belt_end(a), 0, a), BELT, .2, 0, True, (1.3, 1.3))


def belt_shade(columns=48):
    """The belt's shadow on the cloth, deepest in front."""
    a = np.linspace(-np.pi, np.pi, columns, endpoint=False)
    r = belt_end(a)
    rows = [round_hips(r - 1, -1.2, a), round_hips(r + 5 + 4 * np.cos(a / 2) ** 2, -1.2, a)]
    return grid([(p, slope(on_cloth, p), 2, 0) for p in rows])


def cuff(columns=26):
    """The turned-up end of the left leg: from its inner side over the end up to the fold."""
    a = np.linspace(-np.pi, np.pi, columns, endpoint=False)
    out = []
    for out_by, base, down, lean, tone, ink in ((-1.6, FOLD, 1, -1, 2, 0), (-1, CUFF_END, -.6, -1, 2, 0), (-1, CUFF_END, -.6, -.9, 3, 0), (2.3, CUFF_END, -1.2, -.4, 3, 1), (2.3, CUFF_END, -1.2, 0, 0, 1), (2.5, FOLD, 1.2, 0, 0, 1), (2.5, FOLD, 1.2, .5, 3, 1), (-.4, FOLD, -.9, .9, 3, 0)):
        row = np.full(columns, float(base))
        for _ in range(4):
            p = B.ring(LEG, row, a, -INK, 2.1)
            row = base - sag(p[:, 0]) + down
        n = slope(lambda q: slices(q, LEG, 2.1), p) * [1, 0, 1]
        n /= np.linalg.norm(n, axis=1)[:, None]
        p = p + n * (out_by * np.where(out_by > 0, .15 + .85 * smooth(-8, -30, p[:, 0]), 1))[:, None]      # hardly any room between the legs
        n = -n if lean == -1 and tone == 2 else n + [0, lean, 0]
        out.append((p, n / np.linalg.norm(n, axis=1)[:, None], tone, ink))
    return grid(out, (2, 4, 6))


def leg_shade(skin, columns=24):
    """The shadow of the cuff on her left leg."""
    a = np.linspace(-np.pi, np.pi, columns, endpoint=False)
    out = []
    for down in (-3, 7):
        row = np.full(columns, CUFF_END)
        for _ in range(3):
            p = settle(lambda q: skin(q) - .5, B.ring(LEG, row, a, -4, 2.1), 6)
            row = CUFF_END + down - sag(p[:, 0]) * .8
        out.append((p, slope(skin, p), 0, 0))
    return grid(out)


def loop(at, wide, top, end, over, thick, tone):
    """A loop over the belt: the rows go down over its edges. at: its middle's column in units off the middle. over: what it lies on."""
    wide, out = wide - 2.5, []
    for side in (-1, 1):
        r = np.array([top - 1.2, top, (top + end) / 2, end, end + 1.2])
        x = np.full(5, at + side * wide / 2)
        z = np.full(5, 60.0 if tone[1] > 0 else -60.0)
        p = np.stack([x, FLOOR - r, z], 1)
        for _ in range(12):
            q = settle(over, p, 2)
            p = np.c_[p[:, :2], q[:, 2]]
        out.append(p)
    down = -BELT - 1
    v, f, n, t, ink = strip(over, *out, np.array([down, thick, thick, thick, down])[:, None], np.array([down, .1, .1, .1, down])[:, None], 0, False, (1.9, 1.9))
    return v, f, n, np.where(t == 0, tone[0], t), ink


def lying(x, row, over, height=0.0, back=False, up=None):
    """A place on a surface with the ways across and up it, for flat things: x and row in the front view (or the back view, mirrored)."""
    p = np.array([[x, FLOOR - row, -120.0 if back else 120.0]])
    for _ in range(60):
        p[:, 2] -= np.clip(over(p), -8, 8) * (-1 if back else 1) * .8
    n = slope(over, p)[0]
    y = np.array([0, 1.0, 0]) if up is None else np.asarray(up, float)
    y = y - n * (y @ n)
    y /= np.linalg.norm(y)
    return p[0] + n * height, np.cross(y, n), y, n


def disc(at, x, y, r, sides=8):
    a = np.arange(sides) / sides * 2 * np.pi
    v = at + r * (np.cos(a)[:, None] * x + np.sin(a)[:, None] * y)
    f = np.array([(0, i, i + 1, i + 1) for i in range(1, sides - 1)])
    return v, f, np.tile(np.cross(x, y), (sides, 1))


# ---------------------------------------------------------------- the pouch at her left of the front view
DOWN, OUT = np.array([-.24, -.97, 0]) / np.hypot(.24, .97), np.array([-.97, .24, 0]) / np.hypot(.24, .97)
ALONG = np.array([0, 0, 1.0])
POUCH = np.array([-92, FLOOR - 719.5, SIDE - 1286])        # the middle of its inner upper edge
DEEP, TALL, WIDE = 16.5, 67.5, 28     # WIDE is half of it
pouch_at = lambda u, d, o: POUCH + np.multiply.outer(u, ALONG) + np.multiply.outer(d, DOWN) + np.multiply.outer(o, OUT)


def pouch():
    """The bag: a box with round corners, and dark lines along its edges."""
    a = np.radians([0, 45, 90])
    rows = []
    for o, less, lean, tone, ink in ((0, 0, 0, 3, 0), (3.2, 0, 0, 3, 0), (3.2, 0, 0, 0, 1), (DEEP - 1.2, 0, 0, 0, 1), (DEEP - 1.2, 0, .4, 3, 1), (DEEP, 1.4, .8, 3, 0), (DEEP, 1.4, 9, 0, 0)):
        w, h, r = WIDE - less, TALL / 2 - less, 7 - less
        q = np.stack([w - r + r * np.cos(a), h - r + r * np.sin(a)], 1)
        q = np.concatenate([q, (q * [-1, 1])[::-1], -q, (q * [1, -1])[::-1]])
        s = q - np.sign(q) * [w - r, h - r]
        n = np.multiply.outer(s[:, 0], ALONG) + np.multiply.outer(s[:, 1], DOWN)
        n = n / np.linalg.norm(n, axis=1)[:, None] + OUT * lean
        rows.append((pouch_at(q[:, 0], q[:, 1] + TALL / 2, np.full(len(q), o)), n / np.linalg.norm(n, axis=1)[:, None], tone, ink))
    v, f, n, tone, ink = grid(rows, (2, 4, 6))
    k = len(rows[0][0])
    cap = np.array([(j, j + 1, k - 2 - j, k - 1 - j) for j in range(k // 2 - 1)])
    f = np.r_[f, facing(v, cap + 6 * k, n), facing(v[:k], cap, np.tile(-OUT, (k, 1))) + len(v)]     # and its back, for when a leg lifts it
    return np.r_[v, v[:k]], f, np.r_[n, np.tile(-OUT, (k, 1))], np.r_[tone, np.full(k, 2)], np.r_[ink, np.zeros(k)]


FLAP = [(-2, 1), (-2.4, DEEP - 5), (-1, DEEP + .4), (3, DEEP + 2), (20, DEEP + 2), (28, DEEP + 2), (32, DEEP + 1.6)]     # down and out


def flap():
    """The lid: over the top and down the front, with round corners."""
    p = np.array(FLAP, float)
    d = np.gradient(p, axis=0)
    n = np.multiply.outer(d[:, 0], OUT) - np.multiply.outer(d[:, 1], DOWN)
    n /= np.linalg.norm(n, axis=1)[:, None]
    w = np.array([WIDE + 1.5] * 5 + [WIDE - 1, WIDE - 9])
    m, rows = len(p), []
    edge_ = ((1, -4.4, 5, 3, 0), (1, -3.4, 5, 3, 0), (1, -3.4, 5, 0, 0), (.8, -1, 5, 0, 0), (.8, -1, 2, 3, 0), (-.3, 0, .3, 3, 1), (-.3, 0, .1, 0, 1))
    for side, off, high, lean, tone, ink in [(-1, *x) for x in edge_] + [(1, *x) for x in edge_[::-1]]:
        q = n + ALONG * side * lean
        rows.append((pouch_at(side * (w + off), p[:, 0], p[:, 1]) + n * high, q / np.linalg.norm(q, axis=1)[:, None], tone, ink))
    v, f, n2, tone, ink = grid(rows, (2, 4, 6, 8, 10, 12), False)
    # Its lower end: down to the bag.
    low = np.array([rows[5][0][-1], rows[8][0][-1]])
    foot = low + DOWN * 1.2 - n[-1] * 3.4
    k = len(v)
    v, n2 = np.r_[v, low, foot], np.r_[n2, np.tile(n[-1] + DOWN * .5, (2, 1)), np.tile(n[-1] * .3 + DOWN, (2, 1))]
    n2 /= np.linalg.norm(n2, axis=1)[:, None]
    return v, np.r_[f, facing(v, np.array([(k, k + 1, k + 3, k + 2)]), n2)], n2, np.r_[tone, 3, 3, 3, 3], np.r_[ink, 1, 1, 0, 0]


def stud():
    return frame(pouch_at(0, 25, DEEP + 2), ALONG, -DOWN, (3, 3), 0, 3, 1.4, -.5, 1.2)


# ---------------------------------------------------------------- suspenders
# Column in the front view, row, column in the side view: the narrow strap in front, and the wide one from its rounded end over the shoulder to the back, where the two cross.
NARROW = [(291.4, 711, 1235), (291, 700, 1236), (289.5, 685, 1238), (287, 670, 1239), (284, 650, 1240.5), (281, 635, 1241), (279.6, 620, 1242), (277.2, 605, 1241.5), (274.3, 590, 1242.5), (272.2, 575, 1245), (272.2, 560, 1248), (273.4, 545, 1254), (274.6, 527, 1261)]
BROAD = [(274, 537, 1257.5), (276.5, 520, 1265), (283, 500, 1275), (286.5, 490, 1281), (290, 480, 1288), (292.8, 470, 1297), (293.5, 464, 1308), (293, 463, 1318), (292, 468, 1330), (293, 478, 1339), (296, 492, 1345), (303, 512, 1349), (313, 533, 1350), (324, 555, 1349), (337, 581, 1345),
         (350, 612, 1339), (357, 640, 1336), (364.5, 668, 1335), (373, 691, 1338)]
HOLD = 2.5          # how thick they are
CLIPS = 718, 700    # rows of her waist that the clips in front and at the back go with


def course(points, base, step):
    """The middle of a strap in even steps, and at each the way out, across it and along it. Leather doesn't twist quickly, so the way out is evened out."""
    p = np.array([(x - MIDDLE, FLOOR - r, SIDE - c) for x, r, c in points], float)
    p = settle(base, even(settle(base, spline(p, 200), 6), step), 4)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    n, d = np.exp(-((s[:, None] - s) / 11) ** 2) @ slope(base, p), np.gradient(p, axis=0)
    d /= np.linalg.norm(d, axis=1)[:, None]
    side = np.cross(d, n)
    side /= np.linalg.norm(side, axis=1)[:, None]
    return p, np.cross(side, d), side, d


def strap(points, wide, base, under, step, lift=None, tip=False):
    """One strap on a surface. wide: its width at each point. lift: how much higher it lies there."""
    p, n, side, d = course(points, base, step)
    w = wide(p)[:, None] / 2 - .9
    up = HOLD + (np.zeros(len(p)) if lift is None else lift(p))[:, None]
    rows = {}

    def lie(at, least):
        """A point beside the middle of the strap: on the surface, but leather doesn't bend down over an edge further than `least`."""
        q = settle(base, at, 5)
        drop = ((q - at) * n).sum(1)
        return np.where((drop < least)[:, None], at + n * least, q)

    for way in (-1, 1):
        edge_, foot = lie(p + side * w * way, -1.5), lie(p + side * (w + 1.8) * way, -3.5)
        rows[way] = [(foot - n * .2, n + side * way * .6, 3, 0), (edge_ + n * up, n + side * way * .25, 3, 1), (edge_ + n * up, n + side * way * .2, 0, 1)]
    one = lambda r: (r[0], r[1] / np.linalg.norm(r[1], axis=1)[:, None], *r[2:])
    whole = grid([one(r) for r in rows[-1] + rows[1][::-1]], (2, 4), False)
    parts, k = [whole], len(p)
    if tip:
        ends = np.array([whole[0][2 * k - 1], whole[0][5 * k - 1]])
        out = d[-1]
        foot = ends + out * 1.6 - n[-1] * (up[-1] + .2)
        m = np.r_[np.tile(n[-1] + out * .25, (2, 1)), np.tile(n[-1] + out * .6, (2, 1))]
        m /= np.linalg.norm(m, axis=1)[:, None]
        q = np.r_[ends, foot]
        parts.append((q, facing(q, np.array([(0, 1, 3, 2)]), m), m, np.full(4, 3), np.array([1.0, 1, 0, 0])))
    if under is not None:   # sides down to what is further in
        for a, out in (rows[-1][0][:2], rows[1][0][:2]):
            out = out / np.linalg.norm(out, axis=1)[:, None]
            gap = under(a)
            b = a - slope(base, a) * np.clip(gap + .8, 0, 9)[:, None]
            q, f, m, tone, ink = grid([(a, out, 2, 0), (b, out, 2, 0)], (), False)
            f = f[(gap[:-1] > .8) | (gap[1:] > .8)]
            if len(f):
                parts.append((q, f, m, tone, ink))
    start = np.cumsum([0] + [len(part[0]) for part in parts])
    return [np.concatenate([part[i] + (start[j] if i == 1 else 0) for j, part in enumerate(parts)]) for i in range(5)]


over = lambda *fields: lambda P: np.minimum.reduce([f(P) for f in fields])
deeper = over(B.fabric, S.waist, half(B.upper))         # what the straps lie on without the sports top


def bare(P):
    """What the suspenders lie on with a sports top or the camisole: the furthest out of all of these, with soft steps."""
    top = np.maximum(half(S.cloth)(P), row_of(P) - 661)
    return join(top, join(B.fabric(P), S.waist(P), 10), 14)


def shirt(P):
    """And with the T-shirt, which is a little fuller above the waistband."""
    u = below(P)
    return half(tee)(P) - PUFF * smooth(TUCK, -9, u) * (1 - smooth(-7, 1, u))


PUFF = 2.0


def tuck(p):
    """Where the points of the shirt's end go when the shorts take it in."""
    u = below(p)
    d = on_cloth(p)
    into = smooth(-7, 1, u)
    goal = (1 - into) * (d + PUFF * smooth(TUCK, -9, u)) + into * np.minimum(d, -3.4)
    return p + slope(on_cloth, p) * (goal - d)[:, None]


def place(top, bottom, share, n):
    """Middle and directions of something flat between two points. n: about where it faces."""
    y = top - bottom
    y = y / np.linalg.norm(y)
    x = np.cross(y, n)
    x /= np.linalg.norm(x)
    return top + (bottom - top) * share, x, y, np.cross(x, y)


def beside_sleeves(points):
    """On the T-shirt the straps lie further in, or its sleeves fold over them when the arms come forward. They also reach further into the clips,
    because the shirt hangs a little over the waistband."""
    row_, column = np.array(points, float).T[1:]
    x = np.array(points, float)[:, 0] + INWARDS * (1 - smooth(545, 620, row_)) * smooth(464, 490, row_) * (column < 1300)
    end = [(x[0] + .1, row_[0] + 1.5, column[0] - .5)] if row_[0] > 700 else []
    return end + list(zip(x, row_, column))


INWARDS = 9


def suspenders(base, under, on_shirt=False):
    """The left pair of straps: (part, what it is, anchor, side). What it is: 'strap', 'keeper', 'hole', 'metal' or 'slot'.
    Parts without an anchor bend with what they lie on, others are stiff. side: 0 both, else only on that side."""
    narrow, broad = [beside_sleeves(points) if on_shirt else points for points in (NARROW, BROAD)]
    upper = ((9.9, 10.5), 2.9, 3.2) if on_shirt else ((11.2, 10.5), 3.1, 1.8)    # smaller and higher where a sleeve can fold over it
    row = lambda p: row_of(p)
    front = lambda p: p[:, 2] > 0
    wide = lambda p: np.where(front(p), pchip(row(p), [462, 480, 500, 525, 531, 537], [20, 20, 18, 16, 15.5, 12]), pchip(row(p), [462, 490, 560], [20, 19, 14.5]))
    tab = lambda p: 2.4 * smooth(516, 526, row(p)) * front(p)
    # Where the two cross at the back, one goes over the other.
    cross = lambda p: 3.0 * (1 - smooth(11, 28, np.hypot(p[:, 0], row(p) - 612))) * ~front(p)
    yield strap(narrow, lambda p: np.full(len(p), 14.6), base, under, 13), 'strap', None, 0
    yield strap(broad[::-1], wide, base, under, 13, tab, True), 'strap', None, -1
    yield strap(broad[::-1], wide, base, under, 13, lambda p: tab(p) + cross(p), True), 'strap', None, 1

    def at(r, height, x, back=False):
        p, _, _, n = lying(x, r, base, height, back)
        return p, n

    def on_strap(points, r, height):
        """The middle of a strap at a row in front, and the ways across and up it."""
        p, n, _, up = course(points, base, 2)
        i = (np.abs(row(p) - r) + 1000 * (p[:, 2] < 0)).argmin()
        n, up = n[i], up[i] * np.sign(up[i, 1])
        return p[i] + n * height, np.cross(up, n), up, n

    for points, r, size, stroke, high in ((broad, 484 if on_shirt else 508.5, *upper), (narrow, 617.5, (8.8, 8.8), 2.7, .6)):
        p, a, b, n = on_strap(points, r, HOLD + high)
        yield frame(p, a, b, size, stroke, 2.5, 1.6, -3, 1.3), 'metal', p - a * np.sign(a[0]) * 2.5, 0    # raised shoulders push it inwards
    p, a, b, n = on_strap(narrow, 677, 1)
    yield frame(p, a, b, (9, 2.9), 0, 1.6, HOLD, -1.5, 1.2), 'keeper', p, 0
    p, a, b, n = on_strap(narrow, 697, HOLD + .5)
    yield (*disc(p, a, b, 2), 3, 0), 'hole', p, 0
    # The clip in front: a frame at the end of the strap, and a plate that holds the waistband.
    top, n = at(706.5, 1.2, -58.8)
    low = lying(-56.8, 731, on_cloth, .5)[0]
    hold = lying(-60, CLIPS[0], on_cloth)[0]
    c, a, b, n = place(top, low, .43, n)
    yield frame(c, a, b, (10, 10.4), 3, 2.6, 2.6, -.6, 1.3), 'metal', hold, 0
    c, a, b, n = place(top, low, .96, n)
    yield frame(c + a * 1.5, a, b, (6.4, 5.2), 0, 1.6, 2.4, -2.5, 1.2), 'metal', hold, 0
    yield (*disc(c + a * 1.5 + n * 2.9, a, b, 2), 3, 0), 'slot', hold, 0
    # The clip at the back.
    top, n = at(688, 1.2, 22.6, True)
    low = lying(28.6, 712, on_cloth, .8, True)[0]
    hold = lying(28, CLIPS[1], on_cloth, 0, True)[0]
    c, a, b, n = place(top, low, .5, n)
    yield frame(c, a, b, (6.6, 11.8), 0, 4, 2.6, -1, 1.2), 'metal', hold, 0
    for h, w in ((6, 5), (2.8, 5), (-3, 5.2)):
        q = c + b * h + n * 3
        v = np.array([q - a * w - b * .5, q + a * w - b * .5, q + a * w + b * .5, q - a * w + b * .5])
        yield (v, np.array([(0, 1, 2, 3)]), np.tile(n, (4, 1)), 3, 0), 'slot', hold, 0
