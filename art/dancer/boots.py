"""The boots of sheet-athletic.jpg and the socks in them, all for her right side (the left half of the front view); the other foot is its reflection.
The sheet draws feet from a little above, so each view shows what is nearer to it lower down. The tables hold the level heights between them."""
import numpy as np
import body
from shapes import FLOOR, INK, MIDDLE, SIDE, facing, join, pchip, settle, slices, slope, smooth, spline, within

row_of, col_of = lambda P: FLOOR - P[:, 1], lambda P: SIDE - P[:, 2]
curve = lambda x, table: pchip(x, *np.asarray(table, float).T)

# ---------------------------------------------------------------- the leather
PLAN = [  # column in the side view, left and right column in the front view: the edge of the sole
    (1198.4, 282, 293), (1199.4, 275, 299.6), (1202, 267.6, 306), (1207, 260.4, 312.4), (1215, 255.4, 317.6), (1227, 252.8, 321), (1242, 252.6, 322), (1258, 254.4, 321.2), (1278, 258, 319.4), (1300, 260.6, 318),
    (1320, 261.8, 317), (1336, 263, 316), (1343, 265.6, 313.6), (1347, 270, 309), (1349, 277, 302)]
TOP = [(1198, 1322), (1206, 1325), (1216, 1327), (1236, 1327.2), (1256, 1326.4), (1276, 1323.4), (1292, 1320.6), (1310, 1318.8), (1330, 1317.6), (1349, 1315)]
RIDGE = [(1200.4, 1317), (1202.4, 1311.4), (1206, 1306.6), (1211, 1303.4), (1218, 1300.8), (1227, 1298.8), (1236, 1296.8), (1243, 1293.6), (1251, 1287.6), (1261, 1279.4), (1270, 1270), (1278, 1262)]
SHAFT = [  # row, left and right column in the front view, front and back column in the side view
    (1194, 257.6, 318.4, 1278, 1349.4), (1216, 258, 317.6, 1279, 1348.8), (1230, 260, 316.2, 1278.6, 1346.6), (1240, 261.8, 315.2, 1277.6, 1344.8), (1250, 263.6, 313.8, 1275.6, 1343), (1259, 264.6, 313.2, 1272.6, 1342), (1267, 263.8, 314.2, 1269, 1343.6),
    (1273, 264, 314, 1266, 1342.8), (1281, 263.6, 314.6, 1262, 1345), (1290, 263, 315.4, 1258, 1347.8), (1300, 262.6, 316, 1255, 1349), (1312, 262.8, 315.8, 1253, 1348.8), (1330, 263.6, 315, 1253, 1348.4)]


def leather(P):
    """Foot and shaft without the opening."""
    col, row = col_of(P), row_of(P)
    l, r = pchip(np.clip(col, 1199.4, 1348), np.asarray(PLAN)[:, 0], np.asarray(PLAN)[:, 1:]).T
    w = np.maximum((r - l) / 2 - 1.8, 1.5)
    base = curve(col, TOP) + 6
    h = np.maximum(base - curve(col, RIDGE), 2)
    p = 2.9 - .5 * smooth(1244, 1270, col)
    x, y = np.abs(P[:, 0] - ((l + r) / 2 - MIDDLE)) / w, np.maximum(base - row, 0) / h
    k = (x ** p + y ** p) ** (1 / p)
    front = np.maximum.reduce([(k - 1) * np.minimum(h, w), row - base, 1200.6 - col, col - 1290])
    back = within(P, (-110, 2, -78), (-15, FLOOR - 1190, 55), lambda q: slices(q, SHAFT, 2.25))
    return np.maximum(join(front, back, 8) + INK, row - base)


MID = 288.4        # the middle of the laces in the front view
GAP = 11.6         # half the width of the gap between the two sides of the shaft
LOWEST = 1287      # where it ends


def gap(P):
    """Positive where the tongue lies bare."""
    row = row_of(P)
    half = GAP + 5.4 * smooth(1236, 1219, row)
    return np.where(P[:, 2] > 0, np.minimum(half - np.abs(P[:, 0] + MIDDLE - MID), LOWEST - row), -40)


def opening(P):
    """Negative on the leather that is left: below the upper edge and beside the gap, with round corners between them."""
    top = 1216.6 + 2 * smooth(1336, 1300, col_of(P)) - row_of(P)
    return -join(-top, -gap(P), 9)


SPLIT = 1283       # long pants hide what is above this row, or show it in a slimmer shape
HIDDEN = 1238      # and from here on up nobody sees it under them


def slimmer(P):
    """The front of the shaft where it goes into long pants: moved back as far as their cuff needs."""
    row, middle = row_of(P), SIDE - 1311.0
    front = curve(row, [(r, SIDE - f) for r, _, _, f, _ in SHAFT[1:]])
    slim = curve(row, [(1238, 1290.8), (1256, 1290.4), (1264, 1289), (1269, 1283.4), (1274, 1273.6), (1279, 1264.6), (SPLIT, 1260.8)])
    k = np.where(row < SPLIT, np.minimum(1, (SIDE - slim - middle) / (front - middle)), 1)
    return np.c_[P[:, 0], P[:, 1], np.where(P[:, 2] > middle, middle + (P[:, 2] - middle) * k, P[:, 2])]


# ---------------------------------------------------------------- what lies on it
def collar(P):
    """Zero on the seam round the shaft."""
    return row_of(P) - 1236 + .6 * smooth(1330, 1346, col_of(P)) * 4


def cap(P):
    """Zero on the edge of the toe cap, negative on it."""
    return col_of(P) - curve(row_of(P), [(1284, 1250), (1291, 1252), (1298, 1254.4), (1304, 1257.8), (1311, 1260.8), (1318, 1262.6), (1326, 1263)])


def counter(P):
    """Zero on the edge of the piece round her heel."""
    col = col_of(P)
    return np.where(col < 1312.6, -9, row_of(P) - curve(col, [(1312.6, 1326), (1314, 1313.4), (1318, 1300), (1325, 1288), (1334, 1279), (1343, 1274.4), (1350, 1273)]))


def upon(x, row, off=0.0, field=leather):
    """Points of the front view on the leather, lifted by off."""
    x, row = np.broadcast_arrays(np.asarray(x, float), np.asarray(row, float))
    z = np.arange(100, -20, -.5)
    at = np.array([(a - MIDDLE, FLOOR - r, z[np.argmax(field(np.c_[np.full(len(z), a - MIDDLE), np.full(len(z), FLOOR - r), z]) < 0)]) for a, r in zip(x.ravel(), row.ravel())])
    at = settle(field, at, 3)
    return at + slope(field, at) * np.broadcast_to(np.reshape(off, (-1, 1)), (len(at), 1))


def tongue():
    """Points, faces, normals, what each point is (0 its colour, 2 shadow, 3 contour), ink. It lies a little under the leather, and its end stands out of the shaft."""
    s, m = np.linspace(-1, 1, 9), 9
    v, n, tone, ink = [], [], [], []
    end = 1209 + 7 * np.abs(s) ** 4
    under = lambda q: leather(q) + 1.7
    wide = lambda r: 21 - 5.6 * smooth(1220, 1240, r) - .6 * smooth(1240, 1287, r)
    def put(p, normal, kind, line):
        v.append(p); n.append(normal / np.linalg.norm(normal, axis=1)[:, None]); tone.append(np.full(m, kind)); ink.append(np.full(m, line))
    edge = upon(MID + s * wide(1209), end, 0, under)
    out = slope(under, edge)
    for down, off, up, kind in ((13, 5, -9, 2), (1.6, 4.6, -9, 2), (1.6, 4.6, -.6, 3), (0, 2.6, .9, 3), (1.1, 1, .6, 3), (1.1, 1, .6, 0), (1.6, .3, .4, 0)):
        put(edge - [0, down, 0] - out * off, -out if up == -9 else out * np.sign(up or 1) * (1 - abs(up)) + [0, 1 - abs(abs(up) - .9), 0], kind, kind == 0)
    for r in (1219, 1234, 1252, 1270, LOWEST + 2.5):
        p = upon(MID + s * wide(r), np.maximum(r, end + 3), 0, under)
        put(p, slope(under, p), 0, 1)
    f = np.array([(i * m + j, i * m + j + 1, (i + 1) * m + j + 1, (i + 1) * m + j) for i in range(len(v) - 1) if i not in (1, 4) for j in range(m - 1)])
    v, n = np.concatenate(v), np.concatenate(n)
    return v, facing(v, f, n), n, np.concatenate(tone), np.concatenate(ink)


EYELETS = [1285.6, 1274.4, 1263.4, 1252.6, 1242.4]    # rows of the pairs of holes
KNOT = (MID, 1232.6)
BOW = [
    [KNOT, (280.6, 1233.4), (273.6, 1240), (270.6, 1247.6), (273, 1252), (278.6, 1249.6), (283.4, 1242.6), KNOT],
    [KNOT, (296.2, 1233.4), (303.2, 1240), (306.2, 1247.6), (303.8, 1252), (298.2, 1249.6), (293.4, 1242.6), KNOT],
    [KNOT, (283.4, 1241), (280, 1250), (279.4, 1261)], [KNOT, (293.4, 1241), (296.6, 1250), (298, 1260)]]
SHINE = [([(258.4, 1310), (262.6, 1306.8), (270, 1307.6), (279, 1309)], 2.6), ([(279, 1309), (285, 1309.4), (292, 1309)], .9), ([(292, 1309), (302, 1306.6), (309.6, 1303.4)], 2.4)]   # on the toe cap, in the front view


def laces():
    """Lines of points for the laces between the holes, then for the bow, each with the thickness of the lace."""
    side = GAP + 4.4
    s = np.linspace(-1, 1, 5)
    bow_off = lambda n: 3.6 + 1.6 * np.sin(np.linspace(0, np.pi, n))
    low = [(upon(MID + s * side, EYELETS[0] - 2.4 * (1 - s ** 2), 1.5 + .5 * (1 - s ** 2)), 1.5)]
    for k, (a, b) in enumerate(zip(EYELETS, EYELETS[1:])):
        for way in (1, -1):
            r = a + (b - a) * (s * way + 1) / 2 - 1.2 * (1 - s ** 2)
            low.append((upon(MID + s * side, r, 1.3 + (1.1 if way > 0 else .2) * (1 - s ** 2)), 1.4))
    bow = [(upon(*spline(p, n).T, bow_off(n)), 1.6) for p, n in zip(BOW, (12, 12, 5, 5))]
    knot = upon(*KNOT, 5)[0]
    return low, [*bow, (knot + np.array([(-2.8, .2, -.6), (-1, .3, .4), (1, .3, .4), (2.8, .2, -.6)]), 2.6)]


# ---------------------------------------------------------------- the sole
RIM = 3.2          # how far under its upper edge the line round it is
LOW = [(1198, 1334.4), (1202, 1336), (1209, 1337.2), (1218, 1337.7), (1262, 1337.7), (1278, 1335.6), (1297, 1330.6), (1307.6, 1330.6), (1307.7, 1330.6), (1309.6, 1337.7), (1343, 1337.7), (1349, 1336)]
NOTCH = 2.6
# Where its profile has notches, in columns of the side view: the same on both sides. The toe has two more.
NOTCHES = [1213, 1229.5, 1246, 1262.4, 1277, 1320.6, 1334]


def plan():
    """Points round the sole, seen from above, from the middle of the toe along the outer side and back: x and z, the way out, and how deep the profile is there."""
    t = np.asarray(PLAN, float)
    c = np.sort(np.r_[1198.4, 1198.5, 1198.9, 1199.6, 1201.2, 1204, 1221, 1238, 1254, 1286, 1298, 1307.6, 1309.7, 1343, 1347, 1349, [x + d for x in NOTCHES for d in (-2, 0, 2)]])
    deep = np.isin(c, NOTCHES + [1198.5]) * 1.0
    l, r = pchip(c, t[:, 0], t[:, 1:]).T
    p = np.r_[np.c_[l, c], np.c_[r, c][::-1]] * [1, -1] + [-MIDDLE, SIDE]
    d = np.roll(p, -1, 0) - np.roll(p, 1, 0)
    n = np.stack([-d[:, 1], d[:, 0]], 1)
    n *= np.sign((n * (p - [MID - MIDDLE, SIDE - 1274])).sum(1))[:, None]
    return p, n / np.linalg.norm(n, axis=1)[:, None], np.r_[deep, deep[::-1]]


def sole():
    """Points, faces, normals, what each point is (0 its colour, 1 a line, 2 in a notch), ink."""
    p, out, deep = plan()
    m, col = len(p), SIDE - p[:, 1]
    top, low = FLOOR - curve(col, TOP), FLOOR - curve(col, LOW)
    rows = [  # inset, height, up or down, line, ink
        (2.6, low + deep * NOTCH, -3, 0, 1), (.4, low + .9 + deep * NOTCH, -.1, 0, 1), (0, top - RIM - .5, .1, 0, 1), (0, top - RIM - .5, .1, 1, 1), (0, top - RIM + .5, .1, 1, 1), (0, top - RIM + .5, .1, 0, 1), (.6, top - .3, .5, 0, 1), (2.6, top, 3, 0, .6)]
    v, n, tone, ink = [], [], [], []
    for inset, h, up, line, k in rows:
        q = p - out * inset
        v.append(np.c_[q[:, 0], h, q[:, 1]])
        w = np.c_[out[:, 0], np.full(m, up), out[:, 1]]
        n.append(w / np.linalg.norm(w, axis=1)[:, None])
        tone.append(np.full(m, line))
        ink.append(np.full(m, k))
    f = [(i * m + j, i * m + (j + 1) % m, (i + 1) * m + (j + 1) % m, (i + 1) * m + j) for i in range(len(rows) - 1) if i not in (2, 4) for j in range(m)]
    # The notches have points of their own on the underside: seen straight from below, only their colour shows them.
    for a in (v, n, ink):
        a.append(a[0])
    tone.append(np.full(m, 2))
    for j in range(m // 2 - 1):
        for row in (len(rows) if deep[j] or deep[j + 1] else 0, len(rows) - 1):
            f.append(tuple(row * m + k for k in (j, j + 1, m - 2 - j, m - 1 - j)))
    v, n = np.concatenate(v), np.concatenate(n)
    return v, facing(v, np.array(f), n), n, np.concatenate(tone), np.concatenate(ink)


def stands():
    """The line where the leather stands on the sole: a closed ring of points."""
    p, _, _ = plan()
    p = np.c_[p[:, 0], FLOOR - curve(SIDE - p[:, 1], TOP) + .5, p[:, 1]]
    loop = np.r_[p, p[:1]]
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(loop, axis=0), axis=1))]
    p = np.stack([np.interp(np.linspace(0, s[-1], 31)[:-1], s, c) for c in loop.T], 1)
    for _ in range(6):
        p[:, [0, 2]] -= (slope(leather, p) * leather(p)[:, None])[:, [0, 2]]
        p[:, 1] = FLOOR - curve(SIDE - p[:, 2], TOP) + .5
    return p


# ---------------------------------------------------------------- the sock
RIBS = 20


def sock():
    """A ribbed tube round her leg, from its upper edge down into the shaft: points, faces, normals, what each point is (2 shadow, 3 contour), ink. Then the lines of its ribs."""
    a = np.arange(RIBS) / RIBS * 2 * np.pi
    skin = lambda q: body.leg(q)
    rows = [(1196, .4, -1, 2, 0), (1189, .5, -1, 2, 0), (1187.4, .9, 0, 3, 0), (1187.4, 2, .4, 3, 0), (1188.6, 2.9, .2, 3, 1), (1188.6, 2.9, .2, 0, 1), (1207, 2.3, 0, 0, 1), (1242, 1.6, 0, 0, 0)]
    v, n, tone, ink = [], [], [], []
    for r, up, lean, kind, line in rows:
        p = settle(skin, body.ring(body.LEG, np.full(RIBS, float(r)), a), 3)
        p[:, 1] = FLOOR - r
        q = slope(skin, p) * [1, 0, 1]
        q /= np.linalg.norm(q, axis=1)[:, None]
        v.append(p + q * up)
        q = -q if lean == -1 else q + [0, lean, 0]
        n.append(q / np.linalg.norm(q, axis=1)[:, None])
        tone.append(np.full(RIBS, kind))
        ink.append(np.full(RIBS, line))
    f = np.array([(i * RIBS + j, i * RIBS + (j + 1) % RIBS, (i + 1) * RIBS + (j + 1) % RIBS, (i + 1) * RIBS + j) for i in range(len(rows) - 1) if i not in (1, 4) for j in range(RIBS)])
    ribs = [np.array([v[k][j] for k in ((5, 6) if v[5][j, 2] > 6 else (5, 6, 7))]) - [0, 2.4, 0] for j in range(RIBS)]     # in front they end behind the tongue
    v, n = np.concatenate(v), np.concatenate(n)
    return (v, facing(v, f, n), n, np.concatenate(tone), np.concatenate(ink)), ribs
