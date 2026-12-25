"""The sandals of sheet-dress.jpg and the foot in them, all for her right side (the left half of the front view); the other foot is its reflection.
The sheet draws feet from a little above, so each view shows what is nearer to it lower down. The tables hold the level heights between them."""
import numpy as np
from shapes import FLOOR, INK, MIDDLE, SIDE, join, pchip, pt, settle, slices, slope, smooth, spline, tube, within

# ---------------------------------------------------------------- the foot
ANKLE = [  # row, left and right column in the front view, front and back column in the side view
    (1236, 270.6, 306.4, 1294.6, 1335), (1243, 270, 307.4, 1293.6, 1335.4), (1250, 267.8, 309.4, 1291, 1337), (1258, 266.8, 309.8, 1288.4, 1337.6), (1268, 265.6, 310.2, 1284, 1339.4),
    (1280, 264.4, 310.8, 1278, 1342), (1292, 263.8, 311.4, 1276, 1344.2), (1304, 263.8, 311.6, 1276, 1345.2), (1312, 265, 310.6, 1277, 1344), (1320, 269, 307, 1280, 1340)]
FOOT = [  # column in the side view, top and bottom row, left and right column in the front view
    (1222, 1311, 1330.6, 260, 308), (1230, 1306.4, 1331, 257.4, 309.4), (1240, 1301.4, 1331, 256.2, 311.4), (1250, 1296.2, 1330.6, 256.6, 313), (1262, 1288, 1329, 258.6, 313),
    (1274, 1279.6, 1327, 261, 312), (1283, 1271, 1325, 262.6, 311.4), (1291, 1258, 1323, 264.4, 310.6), (1300, 1252, 1321, 267, 309)]
TOES = [  # base, middle, tip, each with half its height; half its width
    (((299, 1317, 1240), 13), ((302, 1319.4, 1224), 10.4), ((304, 1321, 1213.4), 8.6), 8.4), (((290.6, 1318, 1241), 11.8), ((291.2, 1320.2, 1225), 9.6), ((291.6, 1322.4, 1213), 7.4), 5.6),
    (((282.6, 1318.4, 1243), 11.4), ((281.8, 1321, 1228.6), 8.8), ((281.2, 1323.2, 1216.4), 6.8), 5.3), (((274.4, 1319, 1246), 10.8), ((272.8, 1321.6, 1233.6), 8.2), ((271.4, 1323.8, 1222.6), 6.3), 5.1),
    (((266.4, 1319.4, 1250), 10), ((264, 1321.8, 1240), 8), ((262, 1324.2, 1230.4), 5.8), 5.3)]
CUT = 1243   # the leg's own skin goes on from here; the ankle strap hides the seam


def flesh(P):
    """The foot with a piece of the leg."""
    t = np.asarray(FOOT, float)

    def front(q):
        col = SIDE - q[:, 2]
        top, bot, xl, xr = pchip(col, t[:, 0], t[:, 1:]).T
        h, w = (bot - top) / 2, (xr - xl) / 2
        dy, dx = q[:, 1] - (FLOOR - (top + bot) / 2), q[:, 0] - ((xl + xr) / 2 - MIDDLE)
        k = ((np.abs(dx) / w) ** 2.4 + (np.abs(dy) / h) ** 2.4) ** (1 / 2.4)
        d = (k - 1) * np.minimum(h, w)
        e = np.maximum(t[0, 0] + 5 - col, col - t[-1, 0])
        d = np.hypot(np.maximum(d, 0), np.maximum(e, 0)) + np.minimum(np.maximum(d, e), 0)
        for *points, wide in TOES:
            d = join(d, tube(q, [pt(*p) for p, _ in points], [tall for _, tall in points], [wide] * 3, (0, 1, 0)), 4)
        return d

    heel = within(P, (-115, -6, -75), (-15, FLOOR - 1225, 40), lambda q: slices(q, ANKLE, 2.15))
    return join(heel, within(P, (-115, -6, -40), (-15, 110, 110), front), 8) + INK


def drawn(P):
    """How much contour the skin gets: little on the toes, where lines are drawn instead."""
    x, col, row = P[:, 0] + MIDDLE, SIDE - P[:, 2], FLOOR - P[:, 1]
    turn = np.degrees(np.arctan2(P[:, 2] - SIDE + 1238, P[:, 1] - FLOOR + 1324))
    near = np.min([np.abs(x - a - (b - a) * (turn - c) / (d - c)) for (a, b), (c, d), _ in TOE_LINES], 0)
    out = slope(flesh, P)
    # None in the folds, only bits of it would show there: where the way outwards soon meets skin again.
    ink = smooth(.45, .85, np.min([flesh(P + out * d) / d for d in (2.5, 5)], 0))
    # The small toes: thin lines from the side, which end before the strap. The line where they stand on the sole is drawn anyway.
    small = .5 * smooth(1, 3, near) * (1 - smooth(1211, 1231, col)) * (1 - smooth(1323, 1326, row))
    ink = np.where(x < 295, np.minimum(ink, small + smooth(1256, 1268, col)), ink * np.where(col < 1238, np.maximum(smooth(2.5, 8, near), smooth(88, 104, turn)), 1))
    # The big toe: none on its inner side in front of the strap and under it.
    ink = ink * (1 - smooth(301, 304, x) * smooth(1227, 1232, col) * (1 - smooth(1262, 1274, col)))
    return ink * smooth(1246, 1251, row)   # and none under the ankle strap


def foot(P):
    return np.maximum(flesh(P), P[:, 1] - (FLOOR - CUT))


# ---------------------------------------------------------------- the sole
PLAN = [  # column in the side view, left and right column in the front view
    (1199.8, 286, 292), (1200.6, 281, 297), (1202.4, 275, 302.4), (1205.6, 268.2, 307.6), (1210, 262, 311.8), (1218, 255.8, 316), (1230, 253.2, 318), (1248, 253, 318), (1268, 254.8, 317.4), (1288, 257.4, 316), (1303, 259.4, 315),
    (1309, 260, 314.8), (1325, 260.8, 314.4), (1336, 262, 313), (1343, 265, 310.4), (1347, 270, 305.6), (1348.6, 277, 298.6)]
TOP = [(1200, 1326.4), (1206, 1327.6), (1220, 1328.6), (1246, 1328.6), (1264, 1326.2), (1284, 1321.6), (1303, 1318), (1322, 1315.4), (1349, 1312.4)]
RIM = [(1200, 1330.2), (1206, 1331.4), (1220, 1332.4), (1246, 1332.4), (1264, 1330.2), (1284, 1325.8), (1303, 1322.4), (1322, 1319.6), (1349, 1316.6)]
LOW = [(1200, 1333), (1204, 1335.4), (1212, 1337.2), (1220, 1337.6), (1250, 1337.6), (1262, 1336.8), (1280, 1333), (1303, 1329.4), (1303.1, 1329.4), (1308.6, 1337.6), (1345, 1337.6), (1349, 1337)]
curve = lambda x, table: pchip(x, *np.asarray(table, float).T)
_c = np.r_[1199.8 + 48 * (1 - np.cos(np.linspace(0, np.pi / 2, 12))), 1266, 1286, 1303, 1308.6, 1348.6 - 24 * (1 - np.cos(np.linspace(np.pi / 2, 0, 6)))]
PLACES = np.r_[_c, _c[::-1]]   # columns round the sole: outer side from toe to heel, and back on the inner one


def edge(inset=0.0):
    """Points round the sole, seen from above, and which way is out."""
    t, m = np.asarray(PLAN, float), len(_c)
    l, r = pchip(_c, t[:, 0], t[:, 1:]).T
    p = np.r_[np.c_[l, _c], np.c_[r, _c][::-1]] * [1, -1] + [-MIDDLE, SIDE]
    d = np.roll(p, -1, 0) - np.roll(p, 1, 0)
    # Toe and heel end flat: their two corners face forwards and backwards.
    n = np.stack([-d[:, 1], d[:, 0]], 1)
    n *= np.sign((n * (p - p.mean(0))).sum(1))[:, None]
    n /= np.linalg.norm(n, axis=1)[:, None]
    return p - n * inset, n


def facing(v, f, n):
    """Faces turned to where their normals point."""
    turned = (np.cross(v[f[:, 2]] - v[f[:, 0]], v[f[:, 3]] - v[f[:, 1]]) * n[f].sum(1)).sum(1) < 0
    f[turned] = f[turned][:, ::-1]
    return f


def sole():
    """Points, faces, normals, what each point is (0 its colour, 1 a line), ink."""
    y = lambda table: FLOOR - curve(PLACES, table)
    m = len(PLACES)
    rows = [  # inset, height, up or down, line, ink
        (2.2, y(LOW), -1.4, 0, 1), (.2, y(LOW) + 1.8, 0, 0, 1), (0, y(RIM) - .75, .1, 0, 1), (0, y(RIM) - .75, .1, 1, 1), (0, y(RIM) + .75, .1, 1, 1), (0, y(RIM) + .75, .1, 0, 1), (.3, y(TOP) - 1.1, .3, 0, 1), (1.6, y(TOP), 3, 0, .6)]
    v, n, tone, ink = [], [], [], []
    for inset, h, up, line, k in rows:
        p, out = edge(inset)
        v.append(np.c_[p[:, 0], h, p[:, 1]])
        q = np.c_[out[:, 0], np.full(m, up), out[:, 1]]
        n.append(q / np.linalg.norm(q, axis=1)[:, None])
        tone.append(np.full(m, line))
        ink.append(np.full(m, k))
    f = [(i * m + j, i * m + (j + 1) % m, (i + 1) * m + (j + 1) % m, (i + 1) * m + j) for i in range(len(rows) - 1) if i not in (2, 4) for j in range(m)]
    # Underside and top: strips from side to side.
    f += [(base + j, base + j + 1, base + m - 2 - j, base + m - 1 - j) for base in (0, (len(rows) - 1) * m) for j in range(m // 2 - 1)]
    v, n = np.concatenate(v), np.concatenate(n)
    return v, facing(v, np.array(f), n), n, np.concatenate(tone), np.concatenate(ink)


def rests():
    """Where the foot stands on the sole: a closed line."""
    p, _ = edge(5)
    p = np.c_[p[:, 0], FLOOR - curve(PLACES, TOP), p[:, 1]]
    loop = np.r_[p, p[:1]]
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(loop, axis=0), axis=1))]
    p = np.stack([np.interp(np.linspace(0, s[-1], 61)[:-1], s, c) for c in loop.T], 1)
    for _ in range(12):
        n = slope(flesh, p) * [1, 0, 1]
        p = p - n * np.clip(flesh(p), -3, 3)[:, None]
        p[:, 1] = FLOOR - curve(SIDE - p[:, 2], TOP) + .3
    return p + n * .5


def shade():
    """The dark edge of the skin above the sole, from behind the toe strap round the heel: points, faces, normals."""
    p = rests()
    tall = 6.5 * smooth(1252, 1275, SIDE - p[:, 2])
    v = np.r_[p, settle(flesh, p + np.c_[p[:, 0] * 0, tall, p[:, 0] * 0], 4)]
    m, i = len(p), np.flatnonzero(tall > 0)
    j = (i + 1) % m
    n = slope(flesh, v)
    return v + n * .35, facing(v, np.stack([i, j, m + j, m + i], 1), n), n


# ---------------------------------------------------------------- straps: bands on the skin, each with a dark bevel on both sides
def strip(a, b, thick=2.5, low=.3, middle=1, closed=False, bevel=(1.4, 1.4)):
    """A band between two edges on the foot. thick, low: how far its upper side (at each edge) and the foot of its bevel are above the skin.
    Gives points, faces, normals, what each point is (0 its colour, 3 contour), ink."""
    n = len(a)
    a, b = settle(flesh, a, 4), settle(flesh, b, 4)
    side = b - a
    side /= np.linalg.norm(side, axis=1)[:, None]
    column = lambda x: np.reshape(x, (-1, 1)) if np.ndim(x) < 2 else np.asarray(x)
    thick, low = np.broadcast_to(column(thick), (n, 2)), np.broadcast_to(column(low), (n, 1))
    v, nr, tone, ink, faces = [], [], [], [], []

    def row(p, up, tilt, kind, line=1):
        q = slope(flesh, p)
        v.append(p + q * up)
        q = q + tilt
        nr.append(q / np.linalg.norm(q, axis=1)[:, None])
        tone.append(np.full(n, kind))
        ink.append(np.full(n, line))
        return len(v) - 1

    def join_rows(i, j):
        for k in range(n if closed else n - 1):
            faces.append((i * n + k, i * n + (k + 1) % n, j * n + (k + 1) % n, j * n + k))

    for p, s, up, wide in ((a, -side, thick[:, :1], bevel[0]), (b, side, thick[:, 1:], bevel[1])):
        join_rows(row(settle(flesh, p + s * wide, 2), low, s * .6, 3, 0), row(p, up, s * .25, 3))
    last = row(a, thick[:, :1], -side * .25, 0)
    for u in np.linspace(0, 1, middle + 2)[1:]:
        now = row(settle(flesh, a + (b - a) * u, 3) if u < 1 else b, thick[:, :1] * (1 - u) + thick[:, 1:] * u + (.4 if u < 1 else 0), side * .25 * (u == 1), 0)
        join_rows(last, now)
        last = now
    v, nr = np.concatenate(v), np.concatenate(nr)
    return v, facing(v, np.array(faces), nr), nr, np.concatenate(tone), np.concatenate(ink)


def around(where, turn, centre):
    """Points on the foot in the given directions (0 is up, 90 degrees the inner side) from a point inside it, with the side view's column depending on the row."""
    a = np.radians(turn)
    d = np.stack([np.sin(a), np.cos(a)], 1)
    r = np.full(len(a), 52.0)
    at = lambda: np.c_[centre[0] - MIDDLE + d[:, 0] * r, FLOOR - centre[1] + d[:, 1] * r, np.zeros(len(a))]
    for _ in range(60):
        p = at()
        p[:, 2] = SIDE - curve(FLOOR - p[:, 1], where)
        r -= np.clip(flesh(p), -4, 4) * .7
    return p


def ankle(row, turn, out=0.0):
    """Points round the ankle, 0 is the front and 90 degrees the inner side."""
    a = np.radians(turn)
    t = np.asarray(ANKLE, float)
    l, r, f, b = pchip(row, t[:, 0], t[:, 1:]).T
    p = np.stack([(l + r) / 2 - MIDDLE + ((r - l) / 2 - INK) * np.sin(a), FLOOR - row, SIDE - (f + b) / 2 + ((b - f) / 2 - INK) * np.cos(a)], 1)
    p = settle(flesh, p, 3)
    return p + slope(flesh, p) * out


def band_rows(turn):
    """Upper and lower edge of the ankle strap: lower at the back."""
    c = np.cos(np.radians(turn))
    mid = 1253.8 - 1.4 * c
    return mid - 6, mid + 6


def trail(points, width, n):
    """The two edges of a strap along points on the foot (front column, row, side column)."""
    p = settle(flesh, spline([pt(*q) for q in points], n), 4)
    d = np.gradient(p, axis=0)
    s = np.cross(slope(flesh, p), d)
    s /= np.linalg.norm(s, axis=1)[:, None]
    return p - s * width / 2, p + s * width / 2


TOE_FRONT = [(1296, 1226), (1302.5, 1230), (1308, 1236.4), (1317, 1243), (1329, 1249), (1340, 1252)]   # row, column
TOE_BACK = [(1285, 1236), (1295, 1246.4), (1303, 1255), (1315, 1263), (1326, 1268.6), (1340, 1273)]
CROSS = [(265.4, 1250, 1325), (265, 1256.6, 1316), (265, 1262, 1305), (269, 1266.4, 1293), (278, 1270.4, 1282), (288.6, 1275.4, 1275.6), (299, 1281, 1275.6), (307.4, 1289, 1280), (311.6, 1300, 1287.4), (313, 1311, 1291.6), (313, 1325, 1294)]
MID = 288.4   # the middle of ankle and heel in the front view
HEEL_UP = [(MID, 1267, 1340), (280.6, 1268, 1339), (274, 1274.6, 1334.6), (268.4, 1282.6, 1328), (265, 1292, 1321.4), (264, 1304, 1315), (263.6, 1321, 1307)]
HEEL_LOW = [(MID, 1282, 1342), (277, 1284.6, 1341), (269, 1291, 1336.6), (265, 1300.6, 1330.6), (263.8, 1311, 1324), (263.6, 1323, 1317.6)]


def across(half):
    """A strap round the heel from its points on one side."""
    other = [(2 * MID - x, r, c) for x, r, c in half[1:]]
    return np.array([pt(*q) for q in other[::-1] + half])


def straps():
    turn = np.linspace(-104, 104, 25)
    yield strip(around(TOE_FRONT, turn, (285, 1322)), around(TOE_BACK, turn, (285, 1322)), 2.1, middle=2)
    under = [(2 * MID - x, r, c) for x, r, c in CROSS]
    n = 26
    flat = 2.2 - 1.3 * (1 - smooth(.05, .22, np.linspace(0, 1, n)))   # its upper end lies under the ankle strap
    yield strip(*trail(under, 6.4, n), flat)
    a, b = trail(CROSS, 6.4, n)
    over = np.linalg.norm((a + b) / 2 - pt(MID, 1275.4, 1275.6), axis=1)
    over = 1 - smooth(5, 15, over)
    yield strip(a, b, flat + 2 * over, .3 + 2.4 * over)
    yield strip(spline(across(HEEL_UP), 29), spline(across(HEEL_LOW), 29), 2.2, bevel=(2.6, 1.4))
    turn = np.arange(0, 360, 10)
    top, low = band_rows(turn)
    yield strip(ankle(top, turn), ankle(low, turn), [[3.4, 2.6]], middle=0, closed=True)
    # The piece up the heel goes over it.
    r, half = np.array([(band_rows(180)[0] + .2, 7), (1255, 7), (1260, 7), (1261.5, 7.1), (1264, 7.6), (1268.8, 8.8)]).T
    back = lambda s: np.stack([MID - MIDDLE + half * s, FLOOR - r, np.full(6, SIDE - 1339.0)], 1)
    yield strip(back(-1), back(1), (3.9, 3.9, 3.8, 3.6, 3, 2.7), (3.2, 3, 2.7, 1.5, .3, .3), bevel=(2, 2))


# ---------------------------------------------------------------- the buckle on the outer side
def buckle():
    """Points, faces, normals and what each point is (0 metal, 1 line) of the frame, then short creases of the strap inside it (points, faces, normals)."""
    turn = -103.0
    c = ankle(np.array([1254]), np.array([turn]), 5.6)[0]
    out = np.array([np.sin(np.radians(turn)), 0, np.cos(np.radians(turn))])
    x, y = np.cross([0, 1, 0], out), np.array([0, 1, 0])

    def loop(w, h, r):
        a = np.radians([0, 30, 60, 90])
        q = np.stack([w - r + r * np.cos(a), h - r + r * np.sin(a)], 1)
        return np.concatenate([q, (q * [-1, 1])[::-1], -q, (q * [1, -1])[::-1]])

    rows = [  # half width, half height, corner, height, which way it faces (1 out, -1 in, 0 up), line, ink
        (12, 10, 4.2, -3, 1, 1, 0), (10.8, 8.8, 3.6, -2.4, 1, 1, 0), (10.8, 8.8, 3.6, -2.4, 1, 0, 0), (10.6, 8.6, 3.4, -.4, 1, 0, 1), (9.6, 7.6, 2.6, .5, 0, 0, 1), (8, 6, 1.8, .2, 0, 0, 0), (8, 6, 1.8, .2, 0, 1, 0), (6.9, 4.9, 1.2, -2.6, 0, 1, 0)]
    v, n, tone, ink = [], [], [], []
    for w, h, r, up, way, line, k in rows:
        q = loop(w, h, r)
        s = q / np.linalg.norm(q, axis=1)[:, None]
        v.append(c + q[:, :1] * x + q[:, 1:] * y + out * up)
        m = out + (s[:, :1] * x + s[:, 1:] * y) * way
        n.append(m / np.linalg.norm(m, axis=1)[:, None])
        tone.append(np.full(len(q), line))
        ink.append(np.full(len(q), k))
    m = len(v[0])
    f = np.array([(i * m + j, i * m + (j + 1) % m, (i + 1) * m + (j + 1) % m, (i + 1) * m + j) for i in range(len(rows) - 1) if i not in (1, 5) for j in range(m)])
    v, n = np.concatenate(v), np.concatenate(n)
    creases = []
    for off, w, wide in ((3.2, 1.0, 13), (-1, 1.2, 14), (-3.4, 1.0, 13)):
        t = turn + np.linspace(-wide, wide, 4)
        r = band_rows(t)[0] + 6.1 - off
        half = w / 2 * np.array([.4, 1, 1, .4])
        a, b = ankle(r - half, t, 3.35), ankle(r + half, t, 3.35)
        creases.append((np.r_[a, b], np.array([(i, i + 4, i + 5, i + 1) for i in range(3)]), slope(flesh, np.r_[a, b])))
    return (v, facing(v, f, n), n, np.concatenate(tone), np.concatenate(ink)), creases


# ---------------------------------------------------------------- lines on the skin
METAL, DARK, NAIL = '#f0d6b8', '#51250f', '#a5684c'


def crease(points, width, add):
    """A line in a fold of the foot."""
    (x0, x1), (c0, c1) = points
    a = np.radians(np.linspace(c0, c1, 11))
    n = np.stack([a * 0, np.cos(a), np.sin(a)], 1)
    start, r = np.stack([np.linspace(x0, x1, 11) - MIDDLE, np.full(11, FLOOR - 1324), np.full(11, SIDE - 1238)], 1), np.full(11, 45.0)
    for _ in range(60):
        r -= np.clip(flesh(start + n * r[:, None]), -3, 3) * .6
    p = start + n * r[:, None]
    d = np.gradient(p, axis=0)
    side = np.cross(d, n)
    side /= np.linalg.norm(side, axis=1)[:, None]
    half = (width / 2 * np.sin(np.linspace(.15, np.pi - .5, 11)) ** .5)[:, None]
    m, i = len(p), np.arange(len(p) - 1)
    v, n = np.r_[p - side * half, p + side * half] + np.tile(n * (1.7 + 1.3 * np.linspace(0, 1, 11)[:, None] ** 3), (2, 1)), np.tile(n, (2, 1))
    add(v, facing(v, np.stack([i, i + 1, m + i + 1, m + i], 1), n), n)


# Between the toes: columns of the front view where they begin and end, how far down they go (0 is up, 90 degrees forwards), width
TOE_LINES = [((296, 297.6), (30, 98), 1.5), ((286.8, 286.4), (30, 98), 1.4), ((278.4, 276.4), (30, 97), 1.4), ((270.6, 267), (28, 95), 1.4)]
NAILS = [  # as drawn in the front view: points, width
    ([(298.6, 1322.6), (299.6, 1320.2), (303, 1319), (306.6, 1319.8), (308.6, 1322), (308.8, 1324.6)], 1), ([(299, 1323.8), (303, 1324), (307.6, 1323.8)], 1.1),
    ([(288, 1323.4), (289.6, 1322), (291.6, 1321.6), (293.8, 1322.4)], 1.1), ([(278.6, 1324), (280.4, 1322.8), (282.4, 1322.8), (284, 1324)], 1.1), ([(269, 1323.6), (271, 1322.6), (273.6, 1323.8)], 1.1), ([(259.6, 1321.4), (261.4, 1320.4), (264.4, 1322)], 1.1)]
