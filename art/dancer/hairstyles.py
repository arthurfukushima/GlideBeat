"""The five hairstyles of sheet-hair.jpg. The front of the hair is the same in all of them (hair.py); here is what differs behind it.

Points are (x, row, column): x from her middle, positive on her left; row and column as in the front and side view of sheet.jpg. The hair
sheet's drawings are 1.103 times as large; its tables were read with that taken out."""
import numpy as np
import hair as H
from shapes import FLOOR, SIDE, pchip, smooth, spline

# What a point of the hair is, kept in the colour channels (materials.ts turns it into a colour).
MAIN, END, LOW, UNDER = np.eye(4, 3, -1)
DARK = LOW   # on these hairstyles the second channel is a crisp patch of shadow: half way up is its edge

place = lambda p: np.asarray(p, float) * [1, -1, -1] + [0, FLOOR, SIDE]
other = lambda p: np.asarray(p, float) * [-1, 1, 1]


# ---------------------------------------------------------------- hair on the head

def table(rows):
    """Like hair.SHELL. Down to the ears the front half stays the one of the long hair, so all hairstyles share it."""
    return np.asarray(rows, float)


def on_head(*tables):
    """A shell that leaves the common front at the temples. With two tables the second is her right side."""
    def shape(angle, row):
        turn = np.degrees(np.abs((angle + np.pi) % (2 * np.pi) - np.pi))
        k = smooth(40, 88, turn)[..., None]
        own = [H.shell(angle, row, 0.0, t) for t in tables]
        p = own[0] if len(own) == 1 else np.where((np.sin(angle) > 0)[..., None], *own)
        return H.shell(angle, row) * (1 - k) + p * k
    return shape


def behind_ear(t, cols):
    """Front edge of the hair behind the ear as an angle by row, from its columns in the side view."""
    out = [(330, H.LONG)]
    for r, c in cols:
        _, _, b, m = pchip(np.array([float(r)]), t[:, 0], t[:, 1:])[0]
        a = 180 - np.degrees(np.arccos(np.clip((c - m) / (b - m), -1, .999)))
        out.append((r, max(a, H.LONG) if r < 357 else a))   # above the ear it has to stay behind the front part
    return out


def x_at(t, row, col):
    """How far out the shell is at a point of the side view."""
    w, _, b, m = pchip(np.asarray(row, float), t[:, 0], t[:, 1:]).T
    return w * np.sqrt(np.clip(1 - ((np.asarray(col, float) - m) / (b - m)) ** 2, .02, 1))


TIGHT = table([  # combed back to a tie: row, half width, front, back, column of the widest point
    (225.6, 6, 1291, 1309, 1300), (227.5, 21, 1276, 1319, 1299), (231, 34, 1262, 1329, 1298), (238, 49, 1245, 1342, 1297), (247, 61.5, 1229, 1353, 1296), (257, 70, 1215.5, 1362, 1295), (269, 77.5, 1204.5, 1371, 1294),
    (283, 83, 1196.5, 1379.5, 1293), (299, 86, 1191.8, 1386, 1293), (316, 87, 1190.5, 1388.5, 1293), (331, 86, 1192, 1388, 1294), (346, 81.5, 1196, 1383, 1295), (362, 73.5, 1201, 1375, 1297), (380, 62, 1210, 1361, 1299),
    (392, 51, 1220, 1346, 1299), (402, 41, 1230, 1331, 1298), (410, 34, 1240, 1320, 1296), (418, 30, 1250, 1313, 1294)])
TIGHT_HEM = [(H.LONG, 397), (112, 401), (122, 405), (135, 410), (148, 414), (160, 415), (170, 411), (180, 403)]
TIGHT_EDGE = behind_ear(TIGHT, [(340, 1303), (350, 1312), (358, 1323), (368, 1328), (382, 1327), (392, 1321), (400, 1317), (420, 1314)])

BOB = table([
    *[tuple(r) for r in H.SHELL if r[0] <= 331], (346, 104.5, 1196, 1404, 1301), (362, 108.5, 1201, 1408.5, 1307), (380, 111, 1210, 1410.5, 1313), (395, 110, 1220, 1408, 1316), (410, 106, 1230, 1401, 1318),
    (420, 100, 1240, 1393, 1318), (430, 90, 1250, 1382, 1317), (440, 77, 1260, 1366, 1315), (450, 62, 1270, 1346, 1312)])
BOB_HEM = [(H.LONG, 434), (112, 434), (125, 432), (138, 429), (152, 430), (166, 434), (180, 438)]
BOB_TIPS = 12.7   # degrees from one pointed tip to the next
BOB_EDGE = behind_ear(BOB, [(325, 1303), (340, 1311), (352, 1319), (366, 1329), (382, 1330), (396, 1325), (412, 1321), (430, 1319), (446, 1315)])

SWEPT_L = table([  # her left, where the braid starts
    *[tuple(r) for r in H.SHELL if r[0] <= 283], (299, 93.5, 1191.8, 1392.5, 1293), (316, 96.5, 1190.5, 1396, 1294), (331, 98.5, 1192, 1398, 1296), (346, 99, 1196, 1398.5, 1299), (362, 99, 1201, 1397.5, 1303), (380, 98, 1210, 1395, 1306),
    (400, 94.5, 1220, 1389, 1306), (415, 89, 1230, 1379, 1305), (425, 83, 1240, 1367, 1304), (436, 75, 1250, 1350, 1302), (446, 66, 1260, 1334, 1300)])
SWEPT_R = table([
    *[tuple(r) for r in H.SHELL if r[0] <= 257], (269, 80, 1204.5, 1382, 1294), (283, 85, 1196.5, 1389, 1293), (299, 89, 1191.8, 1392.5, 1293), (316, 90, 1190.5, 1396, 1294), (331, 88.5, 1192, 1398, 1296), (346, 85, 1196, 1398.5, 1299), (362, 79.5, 1201, 1397.5, 1303), (380, 71.5, 1210, 1395, 1306),
    (400, 60, 1220, 1389, 1306), (415, 49, 1230, 1379, 1305), (425, 41, 1240, 1367, 1304), (436, 34, 1250, 1350, 1302), (446, 30, 1260, 1334, 1300)])
SWEPT_HEM = ([(H.LONG, 440), (115, 441), (130, 440), (150, 437), (165, 435), (180, 434)], [(H.LONG, 398), (112, 402), (122, 408), (135, 416), (150, 425), (165, 431), (180, 434)])
SWEPT_EDGE = (behind_ear(SWEPT_L, [(325, 1303), (340, 1311), (352, 1319), (366, 1329), (382, 1329), (396, 1319), (408, 1311), (422, 1309), (446, 1308)]), behind_ear(SWEPT_R, [(325, 1303), (340, 1309), (352, 1317), (366, 1327), (382, 1327), (396, 1321), (410, 1318), (434, 1316)]))

HALF = table([  # the upper half, combed back
    (225.6, 6, 1291, 1309, 1300), (227.5, 22, 1276, 1320, 1299), (231, 35, 1262, 1331, 1298), (238, 50, 1245, 1344, 1297), (247, 61, 1229, 1355, 1296), (257, 68.5, 1215.5, 1364, 1295), (269, 75.5, 1204.5, 1373, 1294),
    (283, 81.5, 1196.5, 1381, 1293), (299, 87, 1191.8, 1387, 1293), (316, 89.5, 1190.5, 1388.5, 1293), (331, 90, 1192, 1387, 1294), (345, 88, 1196, 1383, 1295), (360, 84, 1201, 1377, 1297)])
HALF_HEM = [(H.LONG, 351), (112, 347), (127, 341), (145, 333), (160, 323), (168, 316), (180, 312)]
LOOSE = table([  # the hair under it: narrower than the long hair until it is past the ears
    *[(r, w * .84, f + 14, b - 20, c) for r, w, f, b, c in H.SHELL if r <= 316], (331, 85, 1206, 1383, 1297), (346, 89.5, 1210, 1387, 1302), (362, 94.5, 1212, 1390, 1309), (380, 101, 1216, 1393.5, 1318), (400, 108.5, 1222, 1399.5, 1328),
    (418, 115.5, 1231, 1407.5, 1336), (433, 121.5, 1240, 1417, 1341), *[tuple(r) for r in H.SHELL if r[0] >= 447]])


# ---------------------------------------------------------------- tails

class Loft:
    """A bundle of hair along a curve: (x, row, column, half width along `lateral`, half width across it) at its marks.
    Angle 0 points along `lateral`, 90 degrees to the inner side of the bend."""

    def __init__(self, marks, lateral=(1, 0, 0), n=26, k=14, ridges=(5, .05, 2.0), offset=None):
        m = np.asarray(marks, float)
        q = spline(np.c_[place(m[:, :3]), m[:, 3:]], n)
        self.c, self.a, self.b, self.n, self.k, self.ridges = q[:, :3], q[:, 3], q[:, 4], n, k, ridges
        if offset is not None:
            self.c = self.c + offset(np.linspace(0, 1, n), self)
        self.t = np.gradient(self.c, axis=0)
        self.t /= np.linalg.norm(self.t, axis=1)[:, None]
        l = np.asarray(lateral, float)
        l = np.broadcast_to(l, (n, 3)) if l.ndim == 1 else l
        l = l - self.t * (l * self.t).sum(1)[:, None]
        self.l = l / np.linalg.norm(l, axis=1)[:, None]
        self.m = np.cross(self.t, self.l)
        self.s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(self.c, axis=0), axis=1))]

    def at(self, u, angle):
        """Points and normals; u runs from 0 to 1."""
        i = np.asarray(u, float) * (self.n - 1)
        g = lambda x: np.stack([np.interp(i, np.arange(self.n), c) for c in np.atleast_2d(x.T)], -1)
        w, d, turn = self.ridges
        r = (1 + d * np.cos(w * angle + turn * np.asarray(u) * 6))[..., None]
        s, k = np.sin(angle)[..., None], np.cos(angle)[..., None]
        out = g(self.l) * g(self.a) * k + g(self.m) * g(self.b) * s
        nrm = g(self.l) * k / np.maximum(g(self.a), .5) + g(self.m) * s / np.maximum(g(self.b), .5)
        return g(self.c) + out * r, nrm / np.linalg.norm(nrm, axis=-1, keepdims=True)

    def mesh(self):
        u, a = np.repeat(np.linspace(0, 1, self.n), self.k), np.tile(np.arange(self.k) / self.k * 2 * np.pi, self.n)
        v, k = self.at(u, a)[0], self.k
        f = [(i * k + j, i * k + (j + 1) % k, (i + 1) * k + (j + 1) % k, (i + 1) * k + j) for i in range(self.n - 1) for j in range(k)]
        ends = [(0, j, j + 1, j + 1) for j in range(1, k - 1)] + [((self.n - 1) * k, (self.n - 1) * k + j + 1, (self.n - 1) * k + j, (self.n - 1) * k + j) for j in range(1, k - 1)]
        f = np.array(f)
        fn = np.cross(v[f[:, 2]] - v[f[:, 0]], v[f[:, 3]] - v[f[:, 1]])
        flip = (fn * (v[f].mean(1) - np.repeat((self.c[1:] + self.c[:-1]) / 2, k, 0))).sum() < 0
        f = np.r_[f, np.array(ends)]
        return v, f[:, ::-1] if flip else f, u, a


def shadow(d, soft=1.0):
    """Tone of a crisp shadow with its edge where d is 0; d counts in about half widths of a tail."""
    return np.clip(.5 + d / soft, 0, 1)[:, None] * DARK


class Look:
    """Everything one hairstyle consists of. build.py turns it into meshes."""

    def __init__(self):
        self.shells, self.lofts, self.ribbons, self.ties, self.strokes, self.veins = [], [], [], [], [], []
        self.chains = {}
        self.hems, self.gleams = [], []
        self.locks = []        # names of hair.py's locks that it shares with the long hair
        self.closer = [(0, 0)]  # how much closer to the middle those are here: row, distance
        self.shine = 180       # how far round the head the band of light goes

    def shell(self, shape, hem, edge, bind, tone=None, **more):
        self.shells.append(dict(shape=shape, hem=hem, edge=edge, bind=bind, tone=tone, **more))

    def tail(self, loft, bind, tone=None, mirror=False, root=0):
        """root: length of the start that sinks into other hair and gets no outline."""
        self.lofts.append((loft, bind, tone, mirror, root))
        return loft

    def lock(self, e1, e2, thick, out, bind, mirror=False, n=14, sink=0.0, grow=.35, full=True, tone=None, fade=.0):
        """A pointed lock between two edges, as hair.ribbon. fade: share of its length over which its outline appears.
        tone: one for all of it, or a function of angle and row like those of shells."""
        v, f, edge = H.ribbon(place(e1), place(e2), thick, out, n=n, sink=sink, grow=grow, full=full)
        self.ribbons.append((v, f, bind, tone, mirror, fade))

    def tie(self, loft, u, r, mirror=False, wide=5.5, bind='head'):
        """A hair tie round a loft."""
        self.ties.append((loft, u, r, mirror, wide, bind))

    def stroke(self, view, *runs, soft=False, width=1.4, both=True):
        self.strokes += [(view, run, width, soft, both) for run in runs]

    def hem(self, points, bind, r=1.3):
        """An outline along an edge that lies on other hair."""
        self.hems.append((points, bind, r))

    def gleam(self, loft, u, a0, a1, teeth=6, deep=.045, mirror=False):
        """A jagged patch of light across a loft, from one angle to another."""
        self.gleams.append((loft, u, np.radians(a0), np.radians(a1), teeth, deep, mirror))

    def vein(self, loft, angle, u0, u1, width=1.3, soft=False, mirror=False, drift=0.0):
        """A line along a loft."""
        self.veins.append((loft, np.radians(angle), u0, u1, width, soft, mirror, np.radians(drift)))


FAR_OUT = ('to', [1, 0, 0])
BEHIND = ('to', [0, 0, -1])
AHEAD = ('to', [0, 0, 1])


def tight_tone(border):
    """The lower part of tightly combed hair lies in shadow. border: its upper edge as angle and row."""
    b = np.asarray(border, float)

    def tone(angle, row):
        turn = np.degrees(np.abs((angle + np.pi) % (2 * np.pi) - np.pi))
        jag = 5 * np.abs((turn / 13 + .3) % 1 * 2 - 1) - 2.5
        return shadow(row - pchip(turn, *b.T) + jag, 16) * smooth(92, 99, turn)[:, None]
    return tone


def tail_tone(low, up=.1, k=8, inner=.28):
    """A tail lies in shadow on its inner side, where it leaves its tie, and in wedges towards its ends."""
    def tone(u, a):
        comb = np.abs((a / (2 * np.pi) * k) % 1 * 2 - 1)
        side = np.sin(a) - inner + .22 * np.sin(3 * a + 7 * u) * smooth(.15, .4, u)
        return shadow(np.maximum.reduce([side, (u - low + .2 * comb) * 7, (up + .05 * comb - u) * 14]), 1.1)
    return tone


def sides(s, shape, flick=True):
    """The locks beside her face when the hair behind them is tied up: slimmer than those of the long hair, so the ears show."""
    on = lambda *at: [tuple(shape(np.radians([-float(a)]), np.array([float(r)]))[0] * [1, -1, -1] + [350, FLOOR, SIDE]) for r, a in at]
    lock = lambda e1, e2, thick, out=(-.75, 0, .6), **more: s.lock(*([(x - 350, r, c) for x, r, c in e] for e in (e1, e2)), thick, ('to', out), 'side', mirror=True, full=False, **more)
    lock([(269, 272, 1273), (274, 298, 1276), (280, 316, 1275), (284.5, 330, 1273), (284, 343, 1273), (283, 356, 1274), (282, 375, 1274), (281, 398, 1273), (283, 417, 1270), (289, 433, 1266), (298, 446, 1264)],
         [*on((272, 86), (298, 90), (316, 92)), (259, 330, 1303), (262, 343, 1304), (265, 356, 1305), (263.5, 375, 1305), (260.5, 398, 1305), (262, 416, 1301), (270, 432, 1288), (298, 446, 1264)], 5, n=17, sink=11, grow=.3, fade=.36)
    lock([(278, 350, 1273), (279, 366, 1273), (279, 382, 1271), (279.5, 395, 1268), (281, 406, 1264)], [(272, 350, 1284), (273, 368, 1281), (275, 384, 1279), (277, 397, 1274), (281, 406, 1264)], 3, n=10, sink=5, grow=.3)
    lock([(268, 352, 1296), (267.5, 374, 1298), (266, 395, 1299), (266, 411, 1299), (267.5, 425, 1298), (271, 438, 1297)], [(263, 352, 1305), (261, 374, 1307), (258.5, 395, 1308), (260, 411, 1307), (264, 425, 1304), (271, 438, 1297)], 3, n=10, sink=5, grow=.3)
    if flick:   # at the temple
        lock([(277, 278, 1268), (269, 298, 1267), (261.5, 315, 1268), (256.5, 330, 1270), (254.5, 343, 1273), (254.5, 355, 1276)], [(262, 278, 1290), (256, 296, 1290), (250.5, 312, 1288), (248.5, 328, 1285), (250.5, 342, 1281), (254.5, 355, 1276)], 4, (-1, 0, .3), n=13, sink=9, grow=.4, fade=.42)


def nape_hairs(s):
    """The small loose hairs at the neck."""
    for x, r0, r1, bend in ((-21, 404, 420, -4), (-9, 402, 417, 3), (10, 403, 419, -3), (23, 403, 418, 4)):
        c = 1316 - abs(x) * .15
        s.lock([(x - 3.2, r0 - 6, c + 3), (x - 2 + bend * .4, r0 + 6, c + 2), (x + bend, r1, c - 1)], [(x + 3.2, r0 - 6, c + 3), (x + 2 + bend * .6, r0 + 6, c + 2), (x + bend, r1, c - 1)], 2, BEHIND, 'head', n=6, tone=DARK)


def ponytail():
    s = Look()
    s.shell(on_head(TIGHT), TIGHT_HEM, TIGHT_EDGE, 'head', tight_tone([(90, 352), (100, 349), (108, 343), (122, 326), (135, 303), (150, 290), (180, 284)]), ragged=3, waves=0, fine=1.5)
    sides(s, on_head(TIGHT))
    nape_hairs(s)
    body = s.tail(Loft([
        (0, 266, 1356, 13, 13), (0, 254, 1366, 17, 17), (0, 240, 1380, 27, 25), (0, 238, 1396, 36, 30), (0, 252, 1409, 42, 31), (0, 275, 1415, 45, 31), (0, 305, 1418, 46.5, 32.5), (0, 340, 1420, 45.5, 32.5),
        (0, 380, 1417, 46, 35), (0, 415, 1412, 45, 33), (2, 445, 1410, 37, 27), (7, 470, 1413, 25, 19), (12, 488, 1415, 13, 11), (17, 500, 1416, 5, 4)], n=36, k=22, ridges=(7, .045, 1.2)),
        'chain:pony', tail_tone(.84))
    s.tie(body, .075, 17.5)
    s.gleam(body, .33, 215, 330, 9)
    # Side strands with a swing of their own.
    s.lock([(41, 335, 1450), (55, 365, 1463), (67, 390, 1470), (71, 410, 1471), (67, 430, 1463), (59, 440, 1455), (49, 447, 1446)], [(33, 345, 1436), (45, 372, 1449), (56, 393, 1456), (61, 410, 1459), (61, 426, 1456), (57, 437, 1452), (49, 447, 1446)], 9, ('to', [.8, 0, -.6]), 'chain:strandR', sink=8, fade=.25)
    s.lock([(-39, 340, 1392), (-49, 372, 1384), (-60, 396, 1373), (-64, 415, 1366), (-62, 435, 1363), (-55, 452, 1367), (-43, 470, 1383)], [(-33, 350, 1405), (-42, 378, 1396), (-51, 400, 1386), (-55, 418, 1378), (-55, 434, 1373), (-51, 448, 1374), (-43, 470, 1383)], 9, ('to', [-.8, 0, .6]), 'chain:strandL', sink=8, fade=.25)
    # Its pointed ends.
    s.lock([(50, 395, 1448), (48, 425, 1442), (37, 447, 1435), (31, 462, 1436), (33, 475, 1445), (41, 484, 1456), (54, 484, 1468)], [(28, 395, 1428), (22, 425, 1422), (17, 450, 1424), (15, 470, 1431), (21, 483, 1441), (34, 490, 1454), (54, 484, 1468)], 10, ('to', [.5, 0, -.8]), 'chain:pony', sink=8, fade=.3)
    s.lock([(-45, 402, 1378), (-44, 430, 1381), (-37, 455, 1390), (-37, 472, 1397), (-45, 488, 1394), (-59, 497, 1381)], [(-20, 402, 1398), (-23, 440, 1402), (-25, 468, 1408), (-30, 485, 1407), (-42, 497, 1397), (-59, 497, 1381)], 10, ('to', [-.7, 0, -.5]), 'chain:pony', sink=8, fade=.3)
    s.lock([(30, 435, 1436), (19, 470, 1434), (12, 488, 1433), (12, 500, 1430), (18, 511, 1424), (29, 517, 1414)], [(-29, 435, 1400), (-26, 468, 1402), (-20, 486, 1405), (-9, 501, 1408), (7, 514, 1411), (29, 517, 1414)], 13, BEHIND, 'chain:pony', sink=6, fade=.3)
    # The lock that flicks out at the back.
    s.lock([(14, 272, 1440), (15, 292, 1446), (15, 312, 1450), (13, 328, 1457), (8, 340, 1469), (2, 346, 1485)], [(-8, 272, 1441), (-10, 292, 1447), (-9, 312, 1451), (-7, 328, 1458), (-3, 340, 1470), (2, 346, 1485)], 6, BEHIND, 'chain:pony', sink=9, fade=.45)
    s.chains = {
        'pony': [(0, 260, 1362), (0, 242, 1397), (0, 285, 1416), (0, 335, 1420), (0, 385, 1417), (2, 430, 1411), (8, 475, 1414)],
        'strandR': [(48, 372, 1455), (62, 402, 1464), (62, 432, 1457)], 'strandL': [(-45, 378, 1390), (-57, 410, 1374), (-57, 442, 1370)]}
    s.stroke('side', [(1297, 243), (1313, 241), (1330, 246), (1343, 252)], [(1326, 388), (1347, 368), (1363, 345), (1372, 320), (1374, 298), (1370, 280)], soft=True)
    s.stroke('side', [(1301, 271), (1320, 263), (1338, 259), (1352, 260)], [(1307, 319), (1325, 311), (1342, 297), (1354, 281), (1361, 268)], [(1309, 339), (1326, 334), (1340, 322)], [(1333, 353), (1350, 335), (1361, 311), (1365, 291), (1364, 273)], width=1.3)
    s.stroke('back', [(1654, 288), (1665, 272), (1682, 261)], [(1656, 323), (1664, 305), (1681, 286)], [(1669, 362), (1671, 343), (1680, 322)], width=1.3)
    s.vein(body, 196, .1, .3)
    s.vein(body, 218, .09, .42, soft=True, drift=8)
    s.vein(body, 232, .16, .62, drift=14)
    s.vein(body, 300, .2, .7, drift=-10)
    s.vein(body, 262, .5, .84, drift=-12, soft=True)
    s.vein(body, 152, .12, .5, drift=8)
    s.vein(body, 28, .12, .5, drift=-8)
    s.vein(body, 178, .3, .72, drift=10, soft=True)
    s.vein(body, 2, .3, .72, drift=-10, soft=True)
    s.shine = 104
    return s


def twintails():
    s = Look()
    s.shell(on_head(TIGHT), TIGHT_HEM, TIGHT_EDGE, 'head', tight_tone([(90, 352), (100, 348), (108, 337), (117, 320), (125, 306), (137, 325), (150, 344), (166, 356), (180, 343)]), ragged=3, waves=0, fine=1.5)
    sides(s, on_head(TIGHT))
    nape_hairs(s)
    tail = s.tail(Loft([
        (56, 280, 1341, 12, 12), (69, 275, 1348, 14, 14), (82, 267, 1357, 18, 16), (96, 267, 1368, 21, 18), (106, 280, 1380, 23, 21), (109, 300, 1388, 24.5, 23.5), (108, 330, 1394, 25, 24.5), (107, 365, 1395, 26, 25),
        (108, 400, 1397, 31, 27), (110, 430, 1400, 35, 28.5), (110, 455, 1402, 30, 24.5), (109, 480, 1404, 20, 16), (106, 500, 1404, 9, 8), (103, 509, 1404, 4, 3.5)], lateral=(0, 0, 1), n=32, k=20, ridges=(6, .045, 1.4)),
        'chain:twin', tail_tone(.86, k=7, inner=.3), mirror=True)
    s.tie(tail, .085, 16.5, mirror=True)
    s.gleam(tail, .3, 215, 330, 7, mirror=True)
    out, inside = ('to', [1, 0, -.4]), ('to', [-1, 0, .3])
    # The strand that leaves the outline and comes back, then flicks out.
    s.lock([(131, 372, 1417), (139, 396, 1425), (148, 416, 1436), (155, 436, 1445), (154, 453, 1448), (146, 469, 1444), (137, 482, 1432), (136, 494, 1428), (142, 502, 1433), (154, 503, 1444)],
           [(125, 388, 1410), (133, 408, 1421), (142, 424, 1430), (146, 439, 1437), (144, 452, 1438), (136, 464, 1432), (127, 478, 1420), (124, 492, 1416), (129, 505, 1424), (154, 503, 1444)], 7, out, 'chain:twin', mirror=True, n=20, sink=3, fade=.12)
    s.lock([(84, 382, 1369), (77, 408, 1364), (73, 428, 1361), (73, 446, 1362), (79, 462, 1369), (94, 477, 1385)], [(90, 396, 1378), (86, 414, 1373), (82, 430, 1370), (81, 446, 1371), (86, 460, 1377), (94, 477, 1385)], 7, inside, 'chain:twin', mirror=True, sink=3, fade=.15)
    s.lock([(124, 462, 1424), (126, 492, 1422), (122, 508, 1417), (111, 519, 1409), (92, 526, 1398)], [(97, 462, 1384), (99, 490, 1388), (102, 506, 1392), (101, 517, 1395), (92, 526, 1398)], 9, out, 'chain:twin', mirror=True, sink=5, fade=.3)
    s.lock([(93, 448, 1376), (96, 474, 1381), (95, 489, 1386), (88, 499, 1384), (76, 503, 1377)], [(109, 448, 1396), (108, 480, 1397), (103, 497, 1396), (93, 507, 1390), (76, 503, 1377)], 8, inside, 'chain:twin', mirror=True, sink=5, fade=.3)
    s.chains = {'twin': [(69, 275, 1348), (96, 267, 1368), (108, 310, 1391), (107, 355, 1395), (108, 400, 1397), (110, 445, 1401)]}
    s.stroke('back', [(1731, 243), (1731, 262), (1731, 288)], [(1731, 310), (1731, 345), (1731, 392)], both=False, width=1.4)
    s.stroke('back', [(1669, 270), (1690, 262), (1712, 259), (1726, 262)], [(1668, 283), (1690, 297), (1710, 306), (1726, 308)], [(1661, 299), (1675, 325), (1698, 349), (1712, 358)], [(1655, 311), (1668, 345), (1692, 371), (1720, 387)], [(1668, 258), (1681, 247), (1696, 240)], width=1.3)
    s.stroke('back', [(1707, 238), (1717, 236), (1727, 239)], soft=True)
    s.stroke('side', [(1300, 243), (1320, 247), (1340, 259)], [(1299, 266), (1320, 267), (1338, 274)], [(1310, 311), (1328, 305), (1342, 294)], [(1324, 338), (1342, 320), (1349, 300)], width=1.3)
    s.stroke('side', [(1331, 353), (1348, 332), (1354, 308)], [(1332, 390), (1352, 368), (1364, 340)], soft=True)
    s.vein(tail, 205, .1, .34, soft=True, mirror=True)
    s.vein(tail, 240, .18, .6, mirror=True, drift=12)
    s.vein(tail, 300, .22, .66, mirror=True, drift=-10)
    s.vein(tail, 268, .5, .84, soft=True, mirror=True, drift=-10)
    s.vein(tail, 160, .14, .5, mirror=True, drift=8)
    s.vein(tail, 22, .14, .5, mirror=True, drift=-8)
    s.shine = 104
    return s


def bob():
    s = Look()

    def tone(angle, row):
        # The ends lie in shadow; it reaches up between the strands.
        turn = np.degrees((angle + np.pi) % (2 * np.pi) - np.pi)
        t = np.abs(turn)
        comb = np.abs(((180 - t) / 9.5 + .5 + .12 * np.sin(t * .9)) % 1 * 2 - 1) ** 1.5
        return shadow(row - pchip(t, [90, 105, 125, 150, 168, 180], [400, 400, 404, 409, 418, 426]) + (34 + 12 * np.sin(t * .37 + (turn > 0))) * comb, 12) * smooth(92, 99, t)[:, None]
    head = on_head(BOB)

    def bell(angle, row):
        # Close to the lower edge the tips sweep forward at her ears and together at the back.
        turn = np.degrees((angle + np.pi) % (2 * np.pi) - np.pi)
        t = np.abs(turn)
        sweep = (7 * smooth(128, 146, t) * (1 - smooth(168, 180, t)) - 5 * smooth(100, 108, t) * (1 - smooth(112, 132, t))) * smooth(414, 446, row) ** 1.4
        return head(angle + np.radians(sweep) * np.sign(turn), row)
    point = lambda t: 15 * np.abs(((180 - t) / BOB_TIPS) % 1 * 2 - 1) - 8
    s.shell(bell, BOB_HEM, BOB_EDGE, 'ring:bob', tone, fine=2.25, waves=.3, rows=36, ragged=lambda t: point(t) * smooth(103, 106, t))
    sides(s, head)
    # Loose strands at the sides and at the back.
    s.lock([(101, 332, 1330), (113, 350, 1340), (122, 367, 1346), (124, 381, 1348), (120, 394, 1346), (112, 405, 1342)], [(103, 348, 1338), (112, 363, 1346), (116, 376, 1350), (116, 388, 1350), (112, 398, 1346), (108, 404, 1342)], 5, AHEAD, 'ring:bob', mirror=True, sink=8, grow=.25, fade=.2)
    s.lock([(15, 328, 1396), (12, 346, 1405), (11, 364, 1412), (12, 380, 1415), (15, 394, 1412), (22, 409, 1402)], [(29, 328, 1392), (28, 346, 1401), (28, 364, 1409), (28, 380, 1413), (27, 394, 1411), (22, 409, 1402)], 3, BEHIND, 'ring:bob', sink=7, grow=.3, fade=.3)
    # Flicked tips at the sides and at the back.
    s.lock([(110, 384, 1335), (107, 402, 1337), (104, 412, 1338), (106, 419, 1337), (114, 424, 1335)], [(94, 384, 1348), (94, 406, 1348), (96, 418, 1346), (103, 425, 1341), (114, 424, 1335)], 6, ('to', [.8, 0, -.6]), 'ring:bob', mirror=True, sink=4, fade=.35, tone=tone)
    s.lock([(24, 400, 1384), (24, 416, 1386), (25, 425, 1391), (26, 431, 1401)], [(42, 400, 1378), (38, 414, 1383), (33, 424, 1390), (26, 431, 1401)], 5, ('to', [.3, 0, -1]), 'ring:bob', mirror=True, sink=4, fade=.4, n=11, tone=tone)
    s.chains = {f'bob{i}_': [(p[0], r, SIDE - p[2]) for r in (350, 384, 414) for p in [H.shell(np.radians([180.0 - deg]), np.array([float(r)]), 0.0, BOB)[0]]] for i, deg in enumerate(H.ROUND)}
    s.stroke('side', [(1302, 243), (1318, 246), (1336, 260), (1351, 282), (1361, 306)], soft=True)
    s.stroke('side', [(1303, 298), (1315, 322), (1326, 350), (1331, 378), (1327, 402)], [(1329, 310), (1341, 336), (1351, 362), (1354, 384), (1347, 406), (1337, 418)], [(1366, 316), (1378, 342), (1386, 368), (1387, 390)], width=1.4)
    s.stroke('back', [(1722, 242), (1706, 262), (1695, 290), (1690, 322), (1693, 352), (1704, 378), (1719, 393)], [(1702, 306), (1701, 335), (1707, 362), (1720, 390)], [(1662, 304), (1652, 335), (1643, 365), (1641, 390), (1647, 412)], width=1.4)
    s.stroke('back', [(1671, 328), (1665, 352), (1664, 376), (1669, 398)], [(1722, 236), (1708, 238), (1696, 247), (1690, 255)], soft=True)
    return s


def braid():
    s = Look()
    dark_r = [(90, 380), (110, 385), (125, 392), (140, 400), (155, 408), (170, 414), (180, 416)]

    def tone(angle, row):
        turn = np.degrees((angle + np.pi) % (2 * np.pi) - np.pi)
        t = np.abs(turn)
        r = pchip(t, *np.array(dark_r, float).T) + np.where(turn > 0, (180 - t) * .28, 0)
        return shadow(row - r + 16 * np.abs((t / 15) % 1 * 2 - 1) - 5, 14) * smooth(92, 99, t)[:, None]
    s.shell(on_head(SWEPT_L, SWEPT_R), SWEPT_HEM, SWEPT_EDGE, 'head', tone, waves=0, fine=1.7)
    sides(s, on_head(SWEPT_L, SWEPT_R))
    # Rolled lower edge that sweeps the hair from her right side to the braid.
    roll = s.tail(Loft([(-48, 409, 1343, 4, 4), (-38, 418, 1353, 7, 7), (-18, 428, 1362, 9, 8), (6, 433, 1364, 11, 9), (30, 435, 1359, 13, 10.5), (50, 437, 1346, 15, 12), (62, 441, 1331, 15, 13), (66, 448, 1318, 12, 12)], lateral=(0, 1, 0), n=16, k=10), 'head',
                  lambda u, a: shadow(-np.cos(a) - .1, 1.1))
    s.vein(roll, 215, .15, .85)
    s.vein(roll, 250, .3, .95, soft=True)
    # The braid: over the shoulder, then down on the shirt.
    axis = np.array([(66, 418, 1335, 22), (66, 434, 1327, 27), (65, 450, 1312, 29.5), (63, 464, 1294, 29), (60, 478, 1272, 27), (57, 492, 1253, 24.5), (53, 507, 1237, 21), (50, 520, 1227, 15), (48.5, 529, 1222, 8.5)])
    q = spline(np.c_[place(axis[:, :3]), axis[:, 3]], 40)
    length = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q[:, :3], axis=0), axis=1))]
    t = np.gradient(q[:, :3], axis=0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    side = np.cross(t, np.cross([1.0, 0, 0], t))
    side /= np.linalg.norm(side, axis=1)[:, None]
    up = np.cross(side, t)
    up *= np.sign((up * [0, .5, 1]).sum(1))[:, None]
    # What shows of a plait are leaf-shaped pieces, left and right in turns: each comes from the outside and dives under the next one in the middle.
    at = lambda x, d: np.array([np.interp(d, length, c) for c in x.T])
    pieces = 9
    step = (length[-1] - 28) / (pieces - 1)
    s.tail(Loft(np.c_[q[::3, 0], FLOOR - q[::3, 1], SIDE - q[::3, 2], q[::3, 3] * .6, q[::3, 3] * .42], lateral=(1, 0, 0), n=16, k=10), 'chain:braid', lambda u, a: np.tile(DARK, (len(u), 1)))
    for i in range(pieces):
        way, start = 1 if i % 2 else -1, -12 + i * step
        path = []
        for t_, out, high, wide in ((0, .62, .02, .30), (.16, .72, .28, .50), (.34, .66, .50, .60), (.54, .50, .60, .58), (.74, .28, .56, .44), (.9, .1, .42, .26), (1, .02, .28, .10)):
            d = start + t_ * 40
            w, c = np.interp(d, length, q[:, 3]), at(q[:, :3], d) + at(t, d) * min(d, 0)
            c = c + at(side, d) * way * out * w + at(up, d) * high * w * .8
            path.append((c[0], FLOOR - c[1], SIDE - c[2], w * wide, w * (.16 + .42 * wide)))
        ahead = np.clip((start + np.linspace(0, 1, 18) * 40), 0, length[-1])
        lobe = s.tail(Loft(path, lateral=np.array([at(side, d) for d in ahead]), n=18, k=10, ridges=(4, .03, 0)), 'chain:braid',
                      lambda u, a: shadow(np.maximum((.2 - u) * 5, (u - .7 + .1 * np.cos(3 * a)) * 6), 1.0))
        face = 1 if at(up, start + 20) @ lobe.m[9] > 0 else -1
        for g, soft in ((58, True), (90, False), (122, True)):
            s.vein(lobe, face * g, .3, .9, width=1.1, soft=soft)
    end = Loft([(49, 524, 1224, 7.5, 7), (48.3, 530, 1221.5, 7.5, 7), (48, 540, 1219, 12, 9), (47.5, 553, 1216.5, 16.5, 10.5), (47, 565, 1215, 15, 9), (47, 577, 1214.5, 7, 5), (47, 586, 1214.5, 2, 2)], n=14, k=12, ridges=(6, .06, 1))
    s.tail(end, 'chain:tuft', lambda u, a: shadow(-np.cos(a) * .2 + np.sin(3 * a + 2) * .5 - .5 + .3 * u, 1.0))
    s.tie(end, .1, 9.2, wide=6, bind='chain:braid')
    s.lock([(58, 538, 1219), (65, 553, 1217), (67, 565, 1215), (66, 575, 1214)], [(50, 540, 1216), (55, 555, 1213), (60, 566, 1213), (66, 575, 1214)], 5, AHEAD, 'chain:tuft', n=9, sink=2, fade=.2)
    s.lock([(39, 538, 1219), (32, 550, 1217), (29, 560, 1215), (24, 571, 1214)], [(47, 540, 1216), (42, 554, 1213), (36, 565, 1213), (24, 571, 1214)], 5, AHEAD, 'chain:tuft', n=9, sink=2, fade=.2)
    for g in (60, 90, 122):
        s.vein(end, g if end.m[8] @ [0, 0, 1] > 0 else -g, .22, .8, width=1.1, soft=g != 90)
    # Loose strand at the back on her left.
    s.lock([(98, 338, 1340), (105, 358, 1346), (111, 378, 1349), (112, 394, 1348), (107, 410, 1342), (96, 422, 1334), (84, 432, 1326)], [(98, 362, 1344), (102, 378, 1348), (104, 392, 1348), (102, 404, 1344), (95, 416, 1338), (88, 426, 1330), (84, 432, 1326)], 5, ('to', [.3, 0, -1]), 'head', sink=2, fade=.12)
    s.lock([(4, 352, 1397), (5, 372, 1401), (9, 392, 1400), (16, 409, 1392), (26, 424, 1378), (39, 434, 1362)], [(22, 352, 1395), (24, 372, 1399), (27, 392, 1397), (31, 407, 1389), (35, 420, 1376), (39, 434, 1362)], 3, BEHIND, 'head', sink=8, grow=.35, fade=.35)
    s.chains = {'braid': [(66, 432, 1328), (64, 456, 1305), (60, 478, 1272), (55, 500, 1244), (49, 526, 1223)], 'tuft': [(48.3, 531, 1221), (47.5, 552, 1217), (47, 572, 1215)]}
    s.stroke('side', [(1302, 242), (1320, 246), (1340, 262), (1355, 290), (1362, 322), (1360, 352), (1350, 380), (1334, 402), (1323, 420)], [(1303, 278), (1318, 298), (1334, 325), (1343, 352), (1344, 380), (1337, 400)], [(1372, 335), (1371, 355), (1360, 378), (1342, 400), (1328, 418)], width=1.4)
    s.stroke('back', [(1722, 243), (1706, 256), (1694, 270), (1686, 286)], [(1748, 240), (1760, 254), (1765, 275), (1760, 305), (1748, 332), (1730, 360), (1704, 383), (1684, 402), (1674, 420)], [(1787, 255), (1795, 275), (1797, 300), (1789, 328), (1770, 352), (1738, 376), (1706, 393), (1686, 408), (1677, 422)],
             [(1660, 304), (1652, 330), (1651, 355), (1656, 380), (1666, 402), (1674, 416)], [(1684, 300), (1677, 325), (1676, 350), (1680, 372)], both=False, width=1.4)
    s.stroke('back', [(1720, 262), (1706, 290), (1692, 318), (1686, 345), (1690, 372)], [(1722, 237), (1712, 240), (1704, 250)], both=False, soft=True)
    return s


def halfup():
    s = Look()
    hem = np.array(HALF_HEM, float)

    def loose(angle, row):
        # In the shade of the upper half, and in wedges that reach up from its ends.
        t = np.degrees(np.abs((angle + np.pi) % (2 * np.pi) - np.pi))
        comb = np.abs((t / 8.5 + .1 * np.sin(t)) % 1 * 2 - 1) ** 1.4
        wedge = np.abs(((180 - t) / 13.5 + .5 + .1 * np.sin(t * .8) + .16 * np.sin(row / 26)) % 1 * 2 - 1) ** 1.7
        dark = np.maximum(shadow(pchip(t, *hem.T) + 8 + 30 * comb - row, 12), shadow(row - 655 + (105 + 40 * np.sin(t * .5)) * wedge, 22)) * smooth(92, 99, t)[:, None]
        return dark + .8 * smooth(560, 690, row)[:, None] * END * (1 - dark[:, 1:2])
    s.shell(on_head(LOOSE), H.HEM, H.EDGE, 'long', loose, top=300, rows=24)
    sides(s, on_head(HALF), flick=False)
    upper = tight_tone([(90, 352), (100, 340), (112, 336), (127, 329), (145, 320), (160, 312), (180, 306)])
    s.shell(on_head(HALF), HALF_HEM, [(200, H.LONG), (400, H.LONG)], 'head', upper, waves=0, fine=1.5, rows=19)
    a = np.radians(np.r_[np.linspace(H.LONG + 1, 180, 30), np.linspace(180, 360 - H.LONG - 1, 30)[1:]])
    s.hem(on_head(HALF)(a, pchip(np.minimum(np.degrees(a), 360 - np.degrees(a)), *hem.T)), 'head')
    s.locks = ['shoulder', 'loop', 'backloop', 'tip', 'tip behind', 'nape']
    s.closer = [(280, 0), (300, 6), (345, 17), (372, 20), (400, 18), (420, 16), (442, 9), (460, 7), (482, 11), (512, 11), (570, 0)]
    s.lock([(92, 338, 1324), (101, 358, 1333), (113, 380, 1341), (122, 400, 1348), (127, 418, 1352), (126, 430, 1356), (121, 442, 1360)], [(94, 368, 1332), (105, 388, 1343), (115, 405, 1350), (119, 418, 1354), (119, 428, 1357), (115, 437, 1360), (110, 444, 1362)], 4, ('to', [.3, 0, 1]), 'long', mirror=True, n=13, fade=.12, full=False)
    tail = s.tail(Loft([(0, 303, 1376, 12, 10), (0, 301, 1387, 14, 11.5), (0, 300, 1397, 16, 13), (0, 309, 1405, 19, 14.5), (0, 328, 1408, 24, 15.5), (0, 352, 1409, 27, 16), (0, 378, 1412, 28, 16.5), (0, 402, 1417, 25, 14), (1, 425, 1420, 17, 10), (3, 442, 1421, 8, 6), (4, 450, 1421, 3, 2.5)], n=22, k=14, ridges=(6, .05, 1.2)),
                  'chain:tail', tail_tone(.84, k=7, inner=.35))
    s.gleam(tail, .34, 225, 320, 6)
    s.tie(tail, .09, 13.6, wide=6)
    s.lock([(24, 345, 1412), (28, 366, 1420), (32, 381, 1430), (41, 393, 1441), (58, 398, 1452)], [(8, 352, 1410), (14, 376, 1414), (22, 390, 1422), (36, 401, 1436), (58, 398, 1452)], 6, ('to', [.6, 0, -.8]), 'chain:tail', sink=4, fade=.3, n=9)
    s.lock([(-24, 342, 1406), (-28, 362, 1406), (-32, 377, 1409), (-40, 388, 1412), (-53, 391, 1414)], [(-10, 352, 1410), (-15, 372, 1412), (-22, 385, 1414), (-34, 394, 1415), (-53, 391, 1414)], 6, ('to', [-.6, 0, -.8]), 'chain:tail', sink=4, fade=.3, n=9)
    s.lock([(30, 380, 1420), (37, 404, 1432), (38, 422, 1436), (33, 438, 1434), (22, 450, 1428)], [(12, 384, 1412), (20, 410, 1420), (25, 428, 1426), (25, 440, 1428), (22, 450, 1428)], 6, ('to', [.6, 0, -.8]), 'chain:tail', sink=4, fade=.3, n=9)
    s.lock([(-28, 378, 1404), (-34, 398, 1404), (-34, 412, 1406), (-29, 425, 1410), (-17, 435, 1413)], [(-12, 384, 1412), (-22, 404, 1414), (-25, 416, 1414), (-24, 426, 1414), (-17, 435, 1413)], 6, ('to', [-.6, 0, -.8]), 'chain:tail', sink=4, fade=.3, n=9)
    s.lock([(20, 412, 1424), (18, 438, 1426), (11, 452, 1424), (6, 462, 1421), (9, 470, 1418)], [(-18, 412, 1412), (-14, 436, 1414), (-6, 450, 1416), (0, 461, 1417), (9, 470, 1418)], 7, BEHIND, 'chain:tail', sink=3, fade=.35, n=9)
    s.lock([(-6, 415, 1414), (-9, 435, 1415), (-10, 446, 1416), (-19, 457, 1416)], [(-20, 410, 1410), (-20, 430, 1412), (-17, 444, 1414), (-19, 457, 1416)], 5, BEHIND, 'chain:tail', sink=3, fade=.35, n=8)
    # Locks that fall over the shoulders to the front.
    front = [(-78, 378, 1330), (-85, 405, 1326), (-90, 430, 1320), (-89, 450, 1309), (-87, 464, 1295), (-79, 477, 1277), (-66, 490, 1258), (-60, 505, 1240), (-61, 520, 1229), (-59, 535, 1221), (-46, 546, 1215)]
    inner = [(-60, 378, 1322), (-61, 405, 1314), (-56, 430, 1303), (-51, 450, 1291), (-48, 464, 1278), (-41, 477, 1262), (-37, 490, 1246), (-37, 505, 1233), (-43, 520, 1224), (-47, 535, 1218), (-46, 546, 1215)]
    s.lock(other(front), other(inner), 6.5, ('to', [.35, .1, 1]), 'chain:front', mirror=True, n=17, sink=5, grow=.2, fade=.12)
    s.lock(other([(-88, 452, 1306), (-85, 468, 1289), (-76, 486, 1266), (-69, 500, 1249), (-68, 512, 1238), (-74, 521, 1232), (-83, 524, 1230)]), other([(-72, 452, 1298), (-69, 470, 1278), (-60, 488, 1255), (-57, 504, 1240), (-61, 518, 1231), (-70, 526, 1229), (-83, 524, 1230)]), 4, ('to', [.5, .1, 1]), 'chain:front', mirror=True, n=11, sink=3, fade=.3)
    s.lock(other([(-46, 470, 1268), (-39, 486, 1247), (-36, 498, 1236), (-37, 511, 1228), (-44, 522, 1223)]), other([(-58, 474, 1266), (-49, 490, 1246), (-45, 502, 1235), (-43, 512, 1227), (-44, 522, 1223)]), 4, ('to', [.2, .1, 1]), 'chain:front', mirror=True, n=9, sink=2, fade=.3)
    s.chains = {'tail': [(0, 301, 1384), (0, 318, 1407), (0, 352, 1409), (0, 388, 1414), (1, 425, 1420)], 'front': [(70, 392, 1322), (74, 430, 1311), (68, 464, 1286), (53, 488, 1254), (50, 516, 1229)]}
    s.stroke('side', [(1277, 243), (1297, 239), (1318, 240), (1333, 245)], soft=True)
    s.stroke('side', [(1295, 258), (1320, 257), (1345, 265), (1366, 278), (1378, 290)], [(1301, 290), (1320, 300), (1345, 303), (1366, 300), (1380, 294)], [(1301, 311), (1318, 316), (1338, 315)], [(1310, 328), (1332, 328), (1355, 318), (1376, 305)], [(1306, 341), (1330, 341), (1352, 333), (1372, 318)], width=1.3)
    s.stroke('side', [(1344, 356), (1345, 380), (1343, 405), (1341, 435)], [(1363, 340), (1366, 365), (1373, 392), (1384, 418)], [(1340, 440), (1350, 460), (1368, 480), (1383, 500), (1386, 520)], [(1360, 430), (1374, 455), (1392, 478), (1396, 500), (1389, 525)], width=1.4)
    s.stroke('back', [(1709, 231), (1704, 248), (1709, 272), (1720, 288)], [(1669, 257), (1676, 275), (1692, 288), (1712, 295)], [(1668, 272), (1681, 286), (1697, 295), (1712, 299)], [(1651, 291), (1664, 303), (1688, 309), (1713, 305)], [(1645, 309), (1660, 318), (1677, 318)], width=1.3)
    s.stroke('back', [(1668, 343), (1668, 365), (1664, 392), (1650, 420), (1633, 440), (1623, 462), (1623, 485), (1630, 510)], [(1679, 408), (1671, 432), (1664, 458), (1666, 480), (1678, 502), (1685, 522)], [(1705, 455), (1714, 475), (1726, 495), (1729, 515)], width=1.5)
    s.stroke('back', [(1684, 337), (1683, 358), (1680, 378)], soft=True)
    s.stroke('back', [(1696, 478), (1702, 502), (1700, 528), (1691, 552), (1688, 574)], [(1652, 468), (1649, 492), (1655, 516), (1660, 540), (1654, 566)], [(1712, 512), (1716, 534), (1712, 556), (1705, 578)], width=1.4)
    s.stroke('back', [(1703, 482), (1709, 505), (1707, 530), (1699, 552)], [(1660, 476), (1658, 496), (1664, 518), (1668, 538)], [(1638, 486), (1637, 508), (1643, 530), (1640, 552)], [(1676, 515), (1680, 538), (1675, 562)], soft=True)
    s.vein(tail, 240, .16, .6, drift=12)
    s.vein(tail, 300, .2, .7, drift=-12)
    s.vein(tail, 270, .5, .85, soft=True, drift=8)
    return s


PAIRS = {'twin', 'front'}   # chains given for positive x that have a twin on the other side
STYLES = {'ponytail': ponytail, 'twintails': twintails, 'bob': bob, 'braid': braid, 'halfup': halfup}
LOOKS = {}


def look(name):
    if name not in LOOKS:
        LOOKS[name] = STYLES[name]()
    return LOOKS[name]


def bones(name):
    """Joints of a hairstyle by bone name, in units of the model. As for her arms, L is on the left of the front view."""
    out = {}
    for chain, pts in look(name).chains.items():
        for k, p in enumerate(pts):
            if chain in PAIRS:
                out[f'{chain}R{k}'], out[f'{chain}L{k}'] = place(p), place(other(p))
            else:
                out[f'{chain}{k}'] = place(p)
    return out
