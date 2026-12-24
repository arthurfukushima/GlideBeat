"""Hair: one smooth shell from the crown down the back, with separate pointed locks laid over it.
Every lock is given by its two drawn edges, so its outline in the sheet's view is the drawn one."""
import numpy as np
from shapes import FLOOR, MIDDLE, SIDE, pchip, smooth, spline

SHELL = [  # row, half width, front, back, column of the widest point in the side view
    (225.6, 6, 1291, 1309, 1300), (227.5, 24, 1276, 1323, 1299), (231, 38, 1262, 1335, 1298), (238, 53, 1245, 1350, 1297), (247, 65, 1229, 1363, 1296), (257, 74.5, 1215.5, 1373, 1295), (269, 83, 1204.5, 1382, 1294),
    (283, 89.5, 1196.5, 1389, 1293), (299, 94.5, 1191.8, 1394, 1293), (316, 98.5, 1190.5, 1397.5, 1294), (331, 101, 1192, 1399.5, 1297), (346, 102.5, 1196, 1401, 1302), (362, 103, 1201, 1401, 1309), (380, 106.5, 1210, 1402.5, 1318), (400, 112, 1220, 1406.5, 1328),
    (418, 117.5, 1230, 1413, 1336), (433, 122.5, 1240, 1421, 1341), (447, 129, 1250, 1429, 1345), (460, 135.5, 1258, 1434, 1348), (474, 142, 1264, 1436, 1350), (491, 148.5, 1270, 1438, 1352), (510, 152, 1272, 1439, 1353), (528, 151.5, 1274, 1440, 1353), (546, 151, 1276, 1443, 1353), (565, 152.5, 1278, 1442, 1353), (585, 153, 1280, 1441, 1353), (606, 149, 1282, 1438, 1353), (640, 138, 1284, 1430, 1353), (690, 120, 1284, 1415, 1353)]
_T = np.asarray(SHELL, float)
LINE = 1.25

BASE, UNDER, SHINE = 'hair', 'hair_under', 'shine'


def measures(row, table=_T):
    w, f, b, c = pchip(np.asarray(row, float), table[:, 0], table[:, 1:]).T
    return w - LINE, (SIDE - f) - LINE, (SIDE - b) + LINE, SIDE - c


def shell(angle, row, grow=0.0, table=_T):
    """A point on the shell; angle 0 is the front, 180 degrees the back."""
    w, f, b, c = measures(row, table)
    s, k = np.sin(angle), np.cos(angle)
    return np.stack([(w + grow) * s, FLOOR - np.asarray(row) * np.ones_like(s), c + np.where(k > 0, (f - c + grow) * k, (c - b + grow) * k)], -1)


def on_front(x, row, lift=0.0):
    w, f, _, c = measures(row)
    k = np.clip((np.asarray(x) - MIDDLE) / w, -.985, .985)
    return c + (f - c) * np.sqrt(1 - k * k) + lift


def on_face(x, row, lift=0.0):
    """Where the fringe hangs: on the shell at its roots, then closer and closer to the temples."""
    z = on_front(x, row, lift)
    near = SIDE - pchip(np.abs(np.asarray(x, float) - MIDDLE), [0, 18, 35, 51, 62, 70, 79, 88, 98], [1191, 1197.5, 1210, 1225, 1243, 1257, 1271, 1285, 1298]) + lift
    k = smooth(280, 322, row)
    return z * (1 - k) + np.minimum(z, near) * k


def on_back(x, row, lift=0.0, table=_T):
    w, _, b, c = measures(row, table)
    k = np.clip(np.asarray(x) / w, -.985, .985)
    return c - (c - b) * np.sqrt(1 - k * k) - lift


def wavy(angle, row):
    """Soft ridges that wander sideways on the way down, so the light breaks into waves."""
    turn = np.pi - np.abs((angle + np.pi) % (2 * np.pi) - np.pi)
    sway = .16 * np.sin((row - 400) / 31.0) + .1 * np.sin((row - 330) / 57.0)
    side = np.sign(np.sin(angle) + 1e-9)
    a = turn * 7.5 + side * sway * 7.5 * smooth(0, .4, turn)
    return smooth(380, 520, row) * 3.6 * np.cos(a) + smooth(300, 420, row) * 1.0 * np.cos(turn * 15 + sway * 9)


SHORT, LONG = 101.0, 103.5   # last column that stops above the ear, first one that runs down the back
HEM = [(0, 286), (17, 286), (24, 293), (44, 294), (50, 295), (60, 298), (72, 304), (84, 326), (92, 343), (96.5, 347), (SHORT, 354), (LONG, 566), (112, 588), (140, 598), (180, 602)]
EDGE = [(345, LONG), (358, 102.5), (365, 103.5), (385, 107.5), (400, 108.5), (420, 104), (436, 98.5), (470, 98.5), (620, 99)]   # row, angle of the front edge behind the ear
INNER = (1, 2, 4, 7, 10, 14, 18, 22)   # rings, counted from the lower edge, that have a wall inside
ROUND = [-90, -60, -30, 0, 30, 60, 90]   # where chains hang in hair that falls all round, in degrees from the back


def zipper(a, b, va, vb):
    """Triangles between two chains of points, a on the left; va and vb say how far along each point is."""
    out, i, j = [], 0, 0
    while i < len(a) - 1 or j < len(b) - 1:
        if j == len(b) - 1 or (i < len(a) - 1 and va[i + 1] <= vb[j + 1]):
            out.append((a[i], b[j], a[i + 1]))
            i += 1
        else:
            out.append((a[i], b[j], b[j + 1]))
            j += 1
    return out


def body_shell(rows=30, shape=shell, hem=HEM, edge=EDGE, waves=1.0, fine=1.0, ragged=0.0, front=20):
    """The hair on the head. Hairstyles bring their own shape, and from behind the ears on their own lower and front edge (a pair of
    lists when her two sides differ, the one with positive x first). ragged: how far neighbouring points of the lower edge at the neck go
    up and down, or a function of the angle that says how much lower it is. front: columns on each side of the part under the fringe."""
    # More columns where the lower edge changes quickly.
    t = np.r_[np.linspace(0, 80, front)[:-1], np.linspace(80, SHORT, 11), LONG, np.linspace(106, 112, 4), np.linspace(116.5, 180, int(14 * fine))]
    a = np.radians(np.r_[t, -t[1:-1][::-1]])
    t = np.r_[t, t[1:-1][::-1]]
    n = len(a)
    long = t >= LONG
    sides = lambda x: x if isinstance(x, tuple) else (x, x)
    each = lambda pair, f: np.where(a > 0, f(np.array(pair[0], float)), f(np.array(pair[1], float)))
    ends = each(tuple(h if h[0][0] < LONG else [*(x for x in HEM if x[0] <= SHORT), *h] for h in sides(hem)), lambda h: pchip(t, *h.T))
    ends = ends + (ragged(t) if callable(ragged) else ragged * np.where(np.arange(n) % 2, 1, -1) * smooth(136, 142, t))
    edges, strength = sides(edge), waves
    out, waves, line, deep, hem, turns = [], [], [], [], [], []
    for v in np.linspace(0, 1, rows) ** 1.12:
        r = 225.9 + (ends - 225.9) * v
        # Behind the ear the front edge first swings back, then closes up into a curtain behind the shoulders.
        edge = each(edges, lambda e: pchip(r, *e.T))
        b = np.radians(np.where(long, 180 - (180 - t) * (180 - edge) / (180 - LONG), t)) * np.sign(a + 1e-12)
        p = shape(b, r)
        nrm = p - np.c_[np.zeros(n), p[:, 1], measures(r)[3]]
        nrm /= np.maximum(np.linalg.norm(nrm, axis=1), 1e-6)[:, None]
        # The front edge dips under the fringe.
        k = smooth(14, 24, t)
        dip = (4 + 5 * k) * smooth(-9 - 9 * k, -1 - 5 * k, r - ends) * (1 - smooth(320, 350, ends)) + 6 * smooth(-34, -8, r - ends) * smooth(500, 560, ends)
        out.append(p + nrm * (strength * wavy(b, r) - dip)[:, None])
        turns.append(b)
        # Beside the shoulders the front edge lies under a lock, which has its own outline.
        line.append(1 - smooth(438, 462, r) * (t < 109))
        waves.append(-wavy(b, r) / 3.6 * smooth(410, 500, r))
        deep.append(r)
        hem.append(smooth(-30, -16, r - ends) * (ends < 350))
    grid = np.array(out)
    nrm = np.cross(np.gradient(grid, axis=0), np.roll(grid, -1, 1) - np.roll(grid, 1, 1))
    # The columns on either side of the step belong to different edges.
    for j in range(n):
        for k in (-1, 1):
            if long[j] != long[(j + k) % n]:
                nrm[:, j] = np.cross(np.gradient(grid[:, j], axis=0), (grid[:, j] - grid[:, j - k]) * k)
    nrm /= np.maximum(np.linalg.norm(nrm, axis=2), 1e-6)[..., None]
    nrm *= np.sign(((grid - grid.mean(1, keepdims=True)) * nrm).sum(2).mean())
    inner = [grid[rows - k] - nrm[rows - k] * (4 if k == 1 else 7) for k in INNER]
    v = np.concatenate(out + inner)
    deep = np.array(deep + [deep[rows - k] for k in INNER])
    at = lambda i, j: int(i) * n + int(j) % n
    f = []
    total = rows + len(INNER)
    for j in range(n):
        k = (j + 1) % n
        if long[j] == long[k]:
            f += [(at(i, j), at(i, k), at(i + 1, k), at(i + 1, j)) for i in range(total - 1)]
            continue
        # The step beside the ear: the long column is joined only down to where the short one ends.
        s, l = (k, j) if long[j] else (j, k)
        stop = ends[s] + 4
        o = [i for i in range(rows) if deep[i, l] <= stop]
        q = [i for i in range(rows, total) if deep[i, l] <= stop]
        chain = lambda idx, c: ([at(i, c) for i in idx], [deep[i, c] / deep[idx, c].max() for i in idx])
        so, si, lo, li = list(range(rows)), list(range(rows, total)), o, q
        flat = []
        for x, y, sign in ((so, lo, 1), (si, li, -1)):
            (px, dx), (py, dy) = chain(x, s), chain(y, l)
            dx, dy = np.array(dx) * sign, np.array(dy) * sign
            flat += zipper(px, py, dx, dy) if s == j else zipper(py, px, dy, dx)
        A, B = ((at(rows - 1, s), at(rows, s)), (at(o[-1], l), at(q[0], l)))
        if s != j:
            A, B = B, A
        f += [(*x, x[-1]) for x in flat] + [(A[0], B[0], B[1], A[1])]
        # From there on the long column has a side of its own.
        down = [at(i, l) for i in range(o[-1], rows)]
        up = [at(i, l) for i in range(rows, q[0] + 1)][::-1]
        side = zipper(up, down, [deep[x // n, l] for x in up], [deep[x // n, l] for x in down])
        side = [(c, b, a) for a, b, c in side] if s != j else side
        f += [(*x, x[-1]) for x in side]
    tone = np.r_[np.zeros(rows * n, int), np.ones(len(INNER) * n, int)]
    return (v, np.array(f)[:, ::-1], tone, np.r_[np.concatenate(waves), np.zeros(len(INNER) * n)], np.concatenate(line + [line[rows - k] for k in INNER]), np.r_[np.concatenate(hem), np.zeros(len(INNER) * n)],
            np.concatenate(turns + [turns[rows - k] for k in INNER]), deep.ravel())


def ribbon(e1, e2, thick, out, n=15, sink=0.0, grow=.35, full=False):
    """A pointed lock between two edges. `out` is the side it bulges to: a direction, or a point it faces away from."""
    e1, e2 = np.asarray(e1, float), np.asarray(e2, float)
    if len(e1) != len(e2):
        e1, e2 = spline(e1, 24), spline(e2, 24)
    both = spline(np.c_[e1, e2], n)
    a, b = both[:, :3], both[:, 3:]
    mid, half = (a + b) / 2, (b - a) / 2
    w = np.linalg.norm(half, axis=1)
    t = np.gradient(mid, axis=0)
    t /= np.maximum(np.linalg.norm(t, axis=1), 1e-9)[:, None]
    h = half.copy()
    for i in range(1, n):
        if w[i] < .4:
            h[i] = h[i - 1]
    h /= np.maximum(np.linalg.norm(h, axis=1), 1e-9)[:, None]
    nrm = np.cross(h, t)
    nrm /= np.maximum(np.linalg.norm(nrm, axis=1), 1e-9)[:, None]
    face = np.asarray(out[1], float) if out[0] == 'to' else mid - np.asarray(out[1], float) * [1, 0, 1] - np.c_[np.zeros(n), mid[:, 1], np.zeros(n)]
    s = np.sign(np.sum(nrm * face, axis=1))
    s = np.where(s == 0, 1, s)
    nrm *= (s if abs(s.sum()) == n else np.full(n, np.sign(s.sum()) or 1))[:, None]
    th = thick * np.clip(w / np.maximum(w.max(), 1e-6), .12, 1) ** .7
    drop = sink * (1 - smooth(0, grow, np.linspace(0, 1, n)))
    ring = [(-1, 0), (-.62, .72), (0, 1), (.62, .72), (1, 0), (.5, -.42), (-.5, -.42)]
    if full:  # as deep behind as in front
        ring = [(-1, 0), (-.66, .75), (0, 1), (.66, .75), (1, 0), (.55, -.85), (-.55, -.85)]
    v = np.stack([mid + h * (w * x)[:, None] + nrm * (th * y - drop)[:, None] for x, y in ring], 1)
    k = len(ring)
    f = [(i * k + j, i * k + (j + 1) % k, (i + 1) * k + (j + 1) % k, (i + 1) * k + j) for i in range(n - 1) for j in range(k)]
    f = np.array(f)
    cap = [[0, 6, 5, 4], [0, 4, 3, 1], [1, 3, 2, 2]]
    f = np.r_[f, np.array(cap)]
    v = v.reshape(-1, 3)
    # Point the faces outwards.
    q = v[f[:(n - 1) * k]]
    c = q.mean(1) - np.repeat(mid[:-1] + np.diff(mid, axis=0) / 2, k, 0)
    fn = np.cross(q[:, 2] - q[:, 0], q[:, 3] - q[:, 1])
    if np.sum(fn * c) < 0:
        f = f[:, ::-1]
    edge = np.zeros((n, k, 3))
    edge[:, 0], edge[:, 4] = -h, h
    return v, f, edge.reshape(-1, 3)


def front(points, lift=0.0):
    p = np.asarray(points, float)
    return np.c_[p[:, 0] - MIDDLE, FLOOR - p[:, 1], on_face(p[:, 0], p[:, 1], lift)]


def back(points, lift=0.0):
    """Points of the back view (its middle is column 1731)."""
    p = np.asarray(points, float)
    x = 1731 - p[:, 0]
    return np.c_[x, FLOOR - p[:, 1], on_back(x, p[:, 1], lift)]


def both_views(points):
    """Points given as front column, row, side column."""
    p = np.asarray(points, float)
    return np.c_[p[:, 0] - MIDDLE, FLOOR - p[:, 1], SIDE - p[:, 2]]


def on_shell(*at):
    """Points on the left of the shell, given as row and angle, written as front column, row, side column."""
    return [(MIDDLE + p[0], FLOOR - p[1], SIDE - p[2]) for r, a in at for p in [shell(np.radians(-float(a)), float(r))]]


AXIS = np.array([0, 0, -14.0])
OUT, FRONT = ('from', AXIS), ('to', [0, 0, 1])

FRINGE = [  # left edge, right edge, lift, thickness, rows where the drawn line of each edge starts
    ([(296, 262), (299, 286), (298, 306), (300, 324), (306, 339)], [(328, 262), (322, 286), (312, 303), (306, 320), (306, 339)], 2.4, 2.8, (292, 284)),
    ([(320, 260), (320, 288), (324, 310), (332, 327), (344, 340)], [(348, 260), (338, 288), (334, 307), (337, 325), (344, 340)], 2.4, 2.6, (284, 302)),
    ([(334, 262), (333, 290), (339, 316), (351, 331), (368, 341)], [(377, 262), (370, 288), (367, 308), (366.5, 325), (368, 341)], 1.8, 3.6, (314, 288)),
    ([(362, 262), (369, 289), (376, 310), (387, 327), (401, 339)], [(394, 262), (390, 288), (389, 310), (393, 326), (401, 339)], .4, 2.8, (288, 310)),
    ([(376, 260), (384, 288), (396, 313), (411, 332), (429, 343)], [(402, 262), (400, 288), (406, 308), (416, 327), (429, 343)], 3, 3.2, (298, 292)),
    # The lock at the left temple with its two tips.
    ([(286, 262), (272, 296), (269, 320), (276, 342), (297, 361)], [(318, 264), (303, 298), (295, 320), (291, 341), (297, 361)], -1, 2.4, (334, 310)),
    ([(280, 270), (269, 300), (266, 322), (268.5, 340), (274, 353)], [(292, 270), (281, 300), (275, 320), (272.5, 337), (274, 353)], 2.6, 2.2, (322, 310)),
]
TEMPLE = ([(390, 262), (392, 284), (397, 302), (408, 322), (430, 342)], [(428, 262), (435, 282), (439, 298), (441, 320), (430, 342)])   # fills in under the fringe on both sides
SIDE_LOCKS = [  # inner edge, outer edge as front column, row, side column
    ([(269, 272, 1273), (274, 298, 1276), (280, 316, 1275), (284.5, 330, 1272), (285.3, 343, 1270), (284.5, 356, 1269), (283, 375, 1268), (281.5, 398, 1267), (283.5, 417, 1264), (290, 433, 1262), (298, 445, 1261)],
     [*on_shell((272, 88), (298, 93), (316, 96)), (249, 330, 1303), (249.5, 343, 1303), (250.5, 356, 1303), (253, 375, 1300), (254, 398, 1296), (258, 416, 1289), (270, 433, 1277), (298, 445, 1261)], 5),
    ([(280, 350, 1272), (282.5, 368, 1265), (283.5, 388, 1262), (285.5, 405, 1260), (290, 418, 1258), (297, 428, 1256)], [(268, 350, 1284), (275, 368, 1277), (278, 388, 1274), (280.5, 406, 1271), (286, 420, 1265), (297, 428, 1256)], 3),
    ([(270, 352, 1290), (269, 372, 1292), (266, 392, 1293), (263, 408, 1291), (262.5, 421, 1289), (266, 432, 1288)], [(258, 352, 1298), (254, 372, 1303), (253.5, 392, 1303), (255, 408, 1300), (258.5, 421, 1296), (266, 432, 1288)], 3),
]
NAPE = ([(298, 350, 1332), (300, 372, 1332), (304, 400, 1331), (308, 435, 1332), (314, 470, 1341)], [(402, 350, 1332), (400, 372, 1332), (396, 400, 1331), (392, 435, 1332), (386, 470, 1341)])   # the dark hair right behind the neck
SHOULDER_LOCK = (  # the wide wave that falls beside and behind each shoulder
    [(261, 390, 1318), (259, 425, 1312), (252, 450, 1322), (240, 470, 1344), (229, 490, 1366), (224, 512, 1380), (229, 532, 1378), (229, 552, 1366), (221, 574, 1359), (209, 592, 1365), (200, 606, 1384)],
    [(257, 386, 1322), (243, 404, 1337), (229, 425, 1353), (218, 447, 1364), (207, 470, 1378), (202, 492, 1392), (207, 512, 1397), (207, 531, 1395), (202, 550, 1386), (196, 571, 1376), (191, 589, 1376), (200, 606, 1384)], 7)
LOOPS = [  # loose strands that leave the outline and come back: outer edge, inner edge, thickness
    ([(250, 328, 1322), (240, 349, 1330), (229, 370, 1338), (219, 390, 1345), (212, 409, 1350), (211, 426, 1354), (217, 443, 1358), (232, 458, 1362)],
     [(256, 338, 1326), (249, 356, 1334), (239, 374, 1342), (228, 390, 1349), (220, 407, 1354), (220, 422, 1358), (227, 435, 1362), (240, 446, 1364)], 4),
    ([(232, 432, 1352), (218, 447, 1358), (201, 467, 1366), (187, 487, 1373), (180, 507, 1378), (183, 524, 1381), (191, 538, 1383), (196, 548, 1384), (193, 558, 1385), (185, 565, 1386), (176, 567, 1387), (168, 563, 1388), (163, 555, 1388)],
     [(246, 440, 1358), (232, 452, 1363), (213, 468, 1370), (195, 487, 1377), (188, 503, 1382), (194, 518, 1385), (204, 530, 1387), (212, 545, 1388), (212, 563, 1389), (202, 573, 1390), (188, 578, 1390), (172, 573, 1389), (163, 555, 1388)], 5),
]
BACK_LOOPS = [  # the same at the very back, seen from the side: outer and inner edge as row, side column
    ([(326, 1395), (346, 1402), (370, 1414), (392, 1427), (412, 1434), (429, 1435), (446, 1433), (460, 1430)], [(340, 1388), (360, 1395), (384, 1409), (402, 1421), (414, 1426), (424, 1425), (438, 1423), (449, 1424)], 14, 7),
    ([(437, 1420), (449, 1433), (468, 1448), (488, 1460), (508, 1463), (525, 1456), (539, 1447), (550, 1444), (561, 1449), (566, 1460), (563, 1470), (555, 1475)],
     [(447, 1422), (461, 1429), (476, 1440), (494, 1451), (506, 1454), (518, 1449), (530, 1439), (546, 1432), (566, 1434), (578, 1446), (575, 1466), (555, 1475)], -12, 7),
]
TIPS = [  # back view, left half; outer edge, inner edge, lift
    ([(1588, 540), (1582, 578), (1584, 600), (1591, 616), (1601, 626), (1611, 629)], [(1616, 545), (1613, 578), (1604, 600), (1601.5, 612), (1604, 622), (1611, 629)], 1),
    ([(1602, 550), (1603, 590), (1614, 610), (1629, 621), (1634.5, 634), (1632, 645), (1623, 651.5)], [(1654, 550), (1653, 596), (1650, 622), (1645, 640), (1636, 649.5), (1623, 651.5)], 2.5),
    ([(1637, 565), (1639, 610), (1652, 629), (1665, 643), (1669, 655), (1664, 667)], [(1692, 565), (1692, 610), (1690, 638), (1684, 655), (1676, 664.5), (1664, 667)], 1.5),
]
SIDE_TIPS = [  # the ends seen behind the arm in the side view, as front column, row, side column
    ([(242, 462, 1350), (238, 500, 1348), (240, 540, 1346), (246, 580, 1344), (253, 607, 1345), (257, 628, 1349), (253, 643, 1351), (243, 651, 1347)],
     [(236, 462, 1366), (236, 500, 1374), (240, 540, 1376), (246, 580, 1375), (252, 607, 1371), (256, 628, 1364), (252, 643, 1357), (243, 651, 1347)]),
    ([(232, 535, 1368), (246, 580, 1365), (264, 605, 1364), (281, 632, 1372), (291, 652, 1385), (284, 666, 1398)],
     [(230, 535, 1408), (246, 580, 1407), (264, 605, 1405), (281, 625, 1402), (291, 645, 1400), (284, 666, 1398)]),
]
CENTRE_TIPS = [
    ([(1684, 575), (1696, 620), (1713, 645), (1722, 661), (1720, 676), (1709, 684)], [(1764, 575), (1756, 615), (1752, 646), (1746, 666), (1731, 680), (1709, 684)], 3.5),
    ([(1674, 566), (1685, 625), (1699, 648), (1720, 661)], [(1714, 566), (1711, 625), (1715, 647), (1720, 661)], 0),
    ([(1742, 566), (1750, 625), (1751, 650), (1745, 669)], [(1786, 566), (1775, 619), (1765, 645), (1745, 669)], .5),
]
AHOGE = ([(344, 246, 1250), (339, 232, 1243), (331, 218, 1235), (327, 204, 1234), (336, 191, 1244), (350, 182, 1257), (364, 178.5, 1270), (374, 181, 1279), (381, 188, 1286)],
         [(349, 246, 1256), (345, 231, 1252), (342.5, 216, 1248), (344, 203, 1250), (349, 194, 1256), (357, 187, 1263), (366, 183, 1271), (374, 183.5, 1279), (381, 188, 1286)])


def flip(v, f, edge):
    return v * [-1, 1, 1], f[:, ::-1], edge * [-1, 1, 1]


def locks():
    """All locks: name, vertices, faces, and the direction of the drawn edge at the points that lie on it."""
    out = []
    for i, (a, b, lift, th, _) in enumerate(FRINGE):
        out.append((f'fringe{i}', *ribbon(front(a, lift), front(b, lift), th, FRONT, n=16, sink=7.5, grow=.42)))
    r = ribbon(front(TEMPLE[0], -1.5), front(TEMPLE[1], -1.5), 3, FRONT, n=14, sink=8, grow=.25)
    out += [('temple', *r), ('temple', *flip(*r))]
    out.append(('nape', *ribbon(both_views(NAPE[0]), both_views(NAPE[1]), 27, ('to', [0, 0, -1]), n=8, full=True)))
    for i, (a, b, th) in enumerate(SIDE_LOCKS):
        r = ribbon(both_views(a), both_views(b), th, ('to', [-.75, 0, .6]), n=17 if not i else 10, sink=11 if not i else 5, grow=.3)
        out += [(f'side{i}', *r), (f'side{i}', *flip(*r))]
    r = ribbon(both_views(SHOULDER_LOCK[0]), both_views(SHOULDER_LOCK[1]), SHOULDER_LOCK[2], ('to', [-.8, 0, .6]), n=20, sink=9, grow=.25)
    out += [('shoulder', *r), ('shoulder', *flip(*r))]
    for i, (a, b, th) in enumerate(LOOPS):
        r = ribbon(both_views(a), both_views(b), th, ('to', [-.3, 0, 1]), n=18, sink=0)
        name = 'loop' if i else 'loop closed'
        out += [(name, *r), (name, *flip(*r))]
    for i, (a, b, x, th) in enumerate(BACK_LOOPS):
        e1 = np.array([(x, FLOOR - r, SIDE - s) for r, s in a], float)
        e2 = np.array([(x, FLOOR - r, SIDE - s) for r, s in b], float)
        out.append(('backloop' if i else 'backloop closed', *ribbon(e1, e2, th, ('to', [1, 0, 0]), n=18, full=True)))
    for a, b, lift in TIPS:
        r = ribbon(back(a, lift), back(b, lift), 6, ('to', [0, 0, -1]), n=14, sink=7, grow=.4)
        out += [('tip', *r), ('tip', *flip(*r))]
    for a, b in SIDE_TIPS:
        r = ribbon(both_views(a), both_views(b), 5, ('to', [-1, 0, 0]), n=16, sink=3, grow=.3)
        out += [('tip behind', *r), ('tip behind', *flip(*r))]
    for a, b, lift in CENTRE_TIPS:
        out.append(('tip', *ribbon(back(a, lift), back(b, lift), 6, ('to', [0, 0, -1]), n=14, sink=7, grow=.4)))
    out.append(('ahoge', *ribbon(both_views(AHOGE[0]), both_views(AHOGE[1]), 4.5, ('to', [-.7, 0, .7]), n=18)))
    return out
