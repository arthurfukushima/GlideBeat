"""The sundress, measured from sheet-dress.jpg. Same units as body.py.

Top and skirt are even grids round her body, bows and straps are ribbons. Everything drawn on them (flowers, folds, seams) is a list of flat
shapes that the game paints into one picture (src/dancer/print.ts); it lies on the grids by angle and row, so it bends with the cloth."""
import json
import os
import numpy as np
import body as B
from shapes import FLOOR, INK, MIDDLE, SIDE, pchip, slope, smooth, spline

rad, deg = np.radians, np.degrees
BACK = 1731.0
PICTURE = (2048, 1024)
AT = {'skirt': (6, 4, 2036, 700), 'top': (6, 712, 1010, 308), 'bows': (1030, 712, 1012, 308)}   # left, top, size

# ---------------------------------------------------------------- shapes

TOP = [  # row, half width, front, back
    (505, 66, 1236, 1349), (520, 69, 1223.5, 1351), (527, 71, 1219.5, 1351), (537, 77.5, 1214, 1350.5), (547, 83, 1207, 1349), (558, 85.3, 1201, 1347.5), (570, 86.6, 1198.2, 1346), (580, 87, 1197.6, 1344.5), (590, 86.2, 1198.6, 1343),
    (600, 84.5, 1200.8, 1341), (615, 81, 1204.4, 1338.6), (627, 77.5, 1205.8, 1337.4), (640, 76.2, 1205.6, 1336.6), (650, 74.8, 1209, 1335), (658, 74.3, 1212, 1334), (674, 74.3, 1212, 1334)]
SKIRT = [  # row, half width, front, back: the crests of its folds
    (664, 73, 1213, 1333), (670, 76, 1211.6, 1335), (680, 84, 1209.3, 1338), (692, 89.6, 1206.9, 1342), (704, 95.6, 1204.3, 1347), (716, 100.2, 1201.1, 1352), (728, 104.8, 1197.6, 1357), (740, 109.6, 1194.5, 1361.8), (752, 113.6, 1191.4, 1366.6),
    (764, 117.6, 1189, 1370.8), (776, 121.4, 1187, 1374.4), (788, 124.6, 1184.9, 1377.6), (800, 128, 1183.1, 1380.8), (824, 135.4, 1179.9, 1386), (848, 142.6, 1176.2, 1391.6), (872, 151.2, 1172.6, 1398), (884, 157, 1168.9, 1403.6), (896, 163, 1164.8, 1408.6), (908, 167.2, 1161.3, 1412.8), (920, 171.4, 1157.8, 1416.8), (932, 175.3, 1154.3, 1420.8),
    (944, 179, 1152, 1424.8), (956, 182.4, 1150, 1427.8), (968, 184.8, 1147.6, 1431), (980, 187, 1145.6, 1433.6), (992, 189, 1143.8, 1436), (1020, 192, 1141, 1440)]
table = lambda rows: [(r, MIDDLE - w + INK, MIDDLE + w - INK, f + INK, b - INK) for r, w, f, b in rows]
TOP, SKIRT = table(TOP), table(SKIRT)
# Where the skirt folds inwards: the notches of the drawn hem, in degrees from the front.
VALLEYS = [-196.4, -163.6, -131, -86, -42, 0, 34, 58, 95, 131, 163.6, 196.4]
COLUMNS = 88
turned = lambda a: (np.asarray(a, float) + np.pi) % (2 * np.pi) - np.pi


def wave(a):
    """-1 in the valleys between the folds, 1 on their crests."""
    k = pchip(deg(turned(a)), VALLEYS, np.arange(len(VALLEYS)))
    return -np.cos(2 * np.pi * k)


def edge(a):
    """Row of the upper edge of the top: neckline, strap, armhole, strap, back."""
    a = np.abs(deg(turned(a)))
    return pchip(a, [0, 4, 12, 22, 34, 41, 47, 56, 62, 67, 72, 78, 84, 90, 97, 106, 114, 121, 126, 137, 141, 155, 180], [538.7, 537.6, 534.4, 530.2, 525.4, 522.4, 521.2, 521.4, 524.5, 529.5, 537, 547, 557, 564, 568, 563, 548, 531, 524, 521, 523.5, 529, 531.5])


front = lambda a: np.maximum(np.cos(a), 0) ** 2
waist = lambda a: 653.5 + 6.5 * front(a) + 1.5 * np.maximum(-np.cos(a), 0) ** 2   # upper and lower edge of the band
belt = lambda a: 666.5 + 3.2 * front(a)
seam = lambda a: 890 + 2.5 * np.cos(a) ** 2
# The sheet looks down at the skirt (its hem hangs 45 lower in the middle than at the sides), as the game does while she dances. Seen level,
# hem and seam lie between the two.
hem = lambda a: 993 + 6 * np.cos(a) ** 2 + 4 * wave(a)


def top(a, row, out=0.0):
    return B.ring(TOP, row, a, out, B.boxy(np.asarray(row, float)))


def skirt(a, row, out=0.0):
    row = np.asarray(row, float)
    deep = pchip(row, [668, 700, 760, 870, 900, 960, 1010], [0, .3, .7, 1.3, 2.4, 6.6, 8.5])
    # Down her sides the sheet draws one smooth outline: the folds there are flat, and only open towards the hem.
    side = 1 - smooth(12, 30, np.abs(np.abs(deg(turned(a))) - 90))
    deep = deep * (1 - side * (.85 - .5 * smooth(925, 995, row)))
    return B.ring(SKIRT, row, a, out + deep * (wave(a) - 1), 2.05)


def inside(a, row):
    """The skirt without its folds, as deep as they go."""
    deep = pchip(row, [668, 700, 760, 870, 900, 960, 1010], [0, .3, .7, 1.3, 2.4, 6.6, 8.5])
    return B.ring(SKIRT, row, a, -2 * deep, 2.05)


def around(P):
    """The angle in skirt() that belongs to a point, wherever it is between the folds."""
    left, right, near, far = pchip(FLOOR - P[:, 1], [s[0] for s in SKIRT], [s[1:] for s in SKIRT]).T
    return np.arctan2((P[:, 0] + MIDDLE - (left + right) / 2) / (right - left), (P[:, 2] - SIDE + (near + far) / 2) / (far - near))


def angles(region, columns):
    """Where the columns of a grid are: evenly round the skirt, closer together on the top where its edge falls to the armhole."""
    if region == 'skirt':
        return np.linspace(-np.pi, np.pi, columns + 1)
    a = np.linspace(0, 180, 181)
    close = np.cumsum(1 + 1.3 * (np.abs(a - 72) < 28) + .8 * (np.abs(a - 116) < 14))
    half = np.radians(np.interp(np.linspace(close[0], close[-1], columns // 2 + 1), close, a))
    return np.r_[-half[:0:-1], half]


def grid(place, rows, columns, region):
    """Rings of points (angle, row, how far out), closed at the back, where the picture begins and ends."""
    a = angles(region, columns)
    v, uv = [], []
    for row, out in rows:
        r = row(a) if callable(row) else np.full(len(a), float(row))
        v.append(place(a, r, out))
        uv.append(paper(region, a, r))
    m, i, j = columns + 1, *np.meshgrid(np.arange(len(rows) - 1), np.arange(columns), indexing='ij')
    f = np.stack([i * m + j, (i + 1) * m + j, (i + 1) * m + j + 1, i * m + j + 1], -1).reshape(-1, 4)
    return np.concatenate(v), f, np.concatenate(uv) / PICTURE


# ---------------------------------------------------------------- the picture

_rows = np.linspace(660, 1016, 90)
_size = np.linalg.norm(np.diff(B.ring(SKIRT, _rows, np.full(90, .4), 0, 2.05), axis=0), axis=1)
_down = np.r_[0, np.cumsum(_size)]


def paper(region, a, row):
    """Where a point of the cloth lies in the picture."""
    x, y, w, h = AT[region]
    a, row = np.asarray(a, float), np.asarray(row, float)
    down = np.interp(row, _rows, _down) / _down[-1] if region == 'skirt' else (row - 516) / (674 - 516)
    return np.stack([x + (a + np.pi) / (2 * np.pi) * w, y + down * h], -1)


PLACE = {'skirt': skirt, 'top': top}


def fineness(region, a, row):
    """Pixels for each unit, across and down."""
    e = 1e-3
    p = lambda a, r: PLACE[region](a, r) if region == 'top' else B.ring(SKIRT, r, a, 0, 2.05)
    wide = np.linalg.norm(p(a + e, row) - p(a - e, row), axis=-1) / (2 * e)
    tall = np.linalg.norm(p(a, row + 1) - p(a, row - 1), axis=-1) / 2
    down = (paper(region, a, row + 1) - paper(region, a, row - 1))[..., 1] / 2
    return AT[region][2] / (2 * np.pi) / wide, down / tall


# The sheet looks at the skirt from a little above: seam and hem are drawn in bows. These are the rows it has them at (column, row).
SEAM_AT = {
    'front': [(208, 869), (225, 875), (250, 880.5), (257, 885), (270, 890), (285, 893), (305, 894), (320, 893), (340, 896.5), (355, 895), (368, 892), (381, 894), (400, 895.5), (415, 894), (430, 888.5), (450, 884.5), (463, 882), (472, 876.5), (492, 868)],
    'side': [(1176, 881), (1195, 886), (1215, 888), (1230, 893), (1260, 895), (1280, 893), (1300, 890), (1325, 891), (1345, 889), (1360, 882), (1385, 877), (1398, 871)],
    'back': [(1585, 868), (1600, 875.5), (1625, 880.5), (1648, 890.5), (1668, 893), (1688, 890), (1718, 897), (1745, 897.5), (1783, 890), (1805, 890), (1832, 880), (1860, 874), (1876, 868)],
}
HEM_AT = {
    'front': [(173, 966), (190, 980), (210, 987), (236, 992), (262, 1008), (292, 1013), (315, 1010), (345, 1004), (362, 1005), (374, 1010), (397, 1014), (430, 1010), (449, 998), (475, 994), (497, 983), (515, 976), (528, 966)],
    'side': [(1153, 977), (1170, 988), (1202, 995), (1225, 1008), (1252, 1012), (1280, 1008), (1300, 1001), (1322, 1006), (1347, 1008), (1370, 1003), (1386, 992), (1410, 985), (1431, 970)],
    'back': [(1550, 964), (1565, 975), (1599, 988), (1615, 1003), (1640, 1007), (1665, 1004), (1680, 1003), (1697, 1010), (1735, 1016), (1762, 1012), (1778, 1005), (1790, 1003), (1825, 1007), (1845, 1003), (1860, 990), (1885, 981), (1908, 966)],
}


def angle(view, region, col, row):
    """The angle at which a view shows a point of the cloth."""
    col, row = np.atleast_1d(np.asarray(col, float)), np.atleast_1d(np.asarray(row, float))
    middle = {'front': 0, 'side': np.pi / 2, 'back': np.pi}[view]
    a = np.linspace(-np.pi / 2, np.pi / 2, 121) + middle
    p = PLACE[region](np.tile(a, len(col)), np.repeat(np.clip(row, 520, 1012), 121)).reshape(-1, 121, 3)
    across = {'front': p[..., 0] + MIDDLE, 'side': SIDE - p[..., 2], 'back': BACK - p[..., 0]}[view]
    return np.array([np.interp(c, x, a) for c, x in zip(col, np.maximum.accumulate(across, 1))])


BOWS = {(view, name): (np.sort(angle(view, 'skirt', *np.array(t, float).T)), np.array(t, float)[:, 1]) for name, at in (('seam', SEAM_AT), ('hem', HEM_AT)) for view, t in at.items()}


def on_cloth(view, region, pts):
    """Angle and row on the dress for points of the sheet."""
    p = np.asarray(pts, float)
    a = angle(view, region, *p.T)
    if region == 'top':
        return a, p[:, 1]
    for _ in range(3):
        s, h = (np.interp(a, *BOWS[view, name]) for name in ('seam', 'hem'))
        s1, h1, r = seam(a), hem(a), p[:, 1]
        row = np.where(r < s, 668 + (r - 668) * (s1 - 668) / (s - 668), np.where(r < h, s1 + (r - s) * (h1 - s1) / (h - s), h1 + r - h))
        a = angle(view, region, p[:, 0], row)
    return a, row


def corners(runs):
    """A closed outline from curves that meet in corners. In a plain list of points only sharp turns are corners."""
    if isinstance(runs[0], tuple):
        p = np.array(runs, float)
        for _ in range(2):
            a, b = p - np.roll(p, 1, 0), np.roll(p, -1, 0) - p
            soft = (a * b).sum(1) > .7 * np.linalg.norm(a, axis=1) * np.linalg.norm(b, axis=1)
            p = np.concatenate([[q - u / 4, q + w / 4] if s else [q] for q, u, w, s in zip(p, a, b, soft)])
        return p
    return np.concatenate([spline(r, max(3, int(np.linalg.norm(np.diff(np.asarray(r, float), axis=0), axis=1).sum() / 5) + 1))[:-1] for r in runs])


class Print:
    def __init__(self):
        self.areas = {k: {'at': list(v), 'flowers': [], 'shades': [], 'lines': [], 'inks': []} for k, v in AT.items()}
        flowers = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'flowers.json'), encoding='utf-8'))
        del flowers['about']
        self.at = {k: m['at'] for k, m in flowers.items()}
        self.motifs = {k: [np.array(p).reshape(-1, 2) for p in m['shapes']] for k, m in flowers.items()}
        self.taken = {'skirt': [], 'top': []}   # flowers so far: point in space and size

    def shape(self, region, kind, px):
        """Adds a closed outline in pixels; at the back also on the other end of the picture."""
        wide = AT[region][2] if region != 'bows' else 0
        for shift in ((0, wide, -wide) if wide else (0,)):
            q = px + [shift, 0]
            if q[:, 0].max() > AT[region][0] - 6 and q[:, 0].min() < AT[region][0] + AT[region][2] + 6:
                self.areas[region][kind].append(np.round(q, 1).ravel().tolist())

    def shade(self, view, region, runs, other=False):
        a, row = on_cloth(view, region, corners(runs))
        self.shape(region, 'shades', paper(region, -a if other else a, row))

    def line(self, view, region, pts, width, kind='lines', other=False):
        """A line that gets thinner towards its ends."""
        n = max(6, int(np.linalg.norm(np.diff(np.asarray(pts, float), axis=0), axis=1).sum() / 5))
        a, row = on_cloth(view, region, spline(pts, n))
        if kind == 'inks':
            # The edge of a fold is one calm curve from every side, not only from the one that was drawn.
            u = np.linspace(-1, 1, n)
            a = np.polyval(np.polyfit(u, a, 2), u)
        self.stroke(region, -a if other else a, row, width, kind, (.7, .4) if kind == 'inks' else (.25, .1))

    def stroke(self, region, a, row, width, kind='lines', ends=(1, 1)):
        px, fine = paper(region, a, row), np.stack(fineness(region, a, row), -1)
        d = np.gradient(px, axis=0) / fine
        d /= np.maximum(np.linalg.norm(d, axis=1), 1e-9)[:, None]
        u = np.linspace(0, 1, len(px))
        half = width / 2 * np.minimum(1, np.minimum(ends[0] + u * 5, ends[1] + (1 - u) * 5))
        side = np.stack([-d[:, 1], d[:, 0]], 1) * half[:, None] * fine
        self.shape(region, kind, np.r_[px + side, (px - side)[::-1]])

    def flower(self, region, a, row, name, turn=0, size=1.0):
        a, row = float(turned(a)), float(row)
        k = list(self.motifs).index(name)
        x, y = paper(region, a, row)
        w, h = (float(s) for s in fineness(region, np.array(a), np.array(row)))
        c, s = np.cos(rad(turn)) * size, np.sin(rad(turn)) * size
        for shift in (0, AT[region][2], -AT[region][2]):
            if AT[region][0] - 90 < x + shift < AT[region][0] + AT[region][2] + 90:
                self.areas[region]['flowers'].append([k, *np.round([w * c, h * s, -w * s, h * c, x + shift, y], 3).tolist()])
        r = max(np.abs(np.concatenate(self.motifs[name])).max(0)) * size
        self.taken[region].append((*PLACE[region](np.array(a), np.array(row)).tolist(), r))

    def fill(self, region, a, row, names, gap, seed):
        """More flowers where there is room, each as far from the others as it gets. gap: free space round them."""
        rng = np.random.default_rng(seed)
        q, n, seen, free = PLACE[region](a, row), 0, 0, np.full(len(a), np.inf)
        while True:
            for *at, r in self.taken[region][seen:]:
                free = np.minimum(free, np.linalg.norm(q - at, axis=1) - r)
            seen = len(self.taken[region])
            i = free.argmax()
            if free[i] < gap + 6:
                return n
            fits = [m for m in names if max(np.abs(np.concatenate(self.motifs[m])).max(0)) < free[i] - gap + 3] or [names[-1]]
            self.flower(region, a[i], row[i], fits[rng.integers(min(len(fits), 5))], rng.uniform(0, 360), 1)
            n += 1

    def done(self):
        return {'size': list(PICTURE), 'motifs': [[np.round(p, 2).ravel().tolist() for p in m] for m in self.motifs.values()], 'areas': list(self.areas.values())}


# ---------------------------------------------------------------- ribbons

def ribbon(a, b, thick, out, n=7, closed=1, rim=.93, round_=0, hangs=0):
    """A flat soft solid between two edges. thick: its thickness from start to end. out: roughly where its upper side faces. closed: how many of
    its ends can be seen, the last one first. rim: size of the flat part of the last one; when small, its rim is where lines at the end lie.
    round_: points round it, for a knot. hangs: nothing touches it from below, so it has its contour there as well; 1 only below its first edge.
    Gives points, faces, normals, for each point how far along and across it is, and its ink."""
    a, b = spline(a, n), spline(b, n)
    mid = (a + b) / 2
    along = np.gradient(mid, axis=0)
    along /= np.linalg.norm(along, axis=1)[:, None]
    side = b - a
    side /= np.maximum(np.linalg.norm(side, axis=1), 1e-9)[:, None]
    up = np.cross(along, side)
    up /= np.linalg.norm(up, axis=1)[:, None]
    if (up * out).sum() < 0:
        up = -up
    t = pchip(np.linspace(0, 1, n), np.linspace(0, 1, len(thick)), thick)[:, None] / 2
    # Its underside turns away sideways and hardly swells: so the contour stands beside the ribbon, also where it lies on something. Lines along
    # its edges go all the way round below.
    ring, ways = [(0, 0), (.15, 1), (.85, 1), (1, 0), (.85, -1), (.15, -1)], [(-1, .1), (-.15, 1), (.15, 1), (1, .1), (.95, -.3), (-.95, -.3)]
    across, ink = [0, .15, .85, 1, .98, .02], [1, 1, 1, 1, .4, .4]
    if hangs:
        ways[4:], across, ink = [(.6, -.8) if hangs > 1 else ways[4], (-.6, -.8)], [.05, .2, .8, .95 if hangs > 1 else .9, 1, 0], [1, 1, 1, 1, 1 if hangs > 1 else .4, 1]
    if round_:
        w = np.linspace(0, 2 * np.pi, round_, endpoint=False) + np.pi / round_
        ring, ways, across, ink = np.c_[.5 - .5 * np.cos(w), np.sin(w)], np.c_[-np.cos(w), np.sin(w)], .5 - .5 * np.cos(w), np.ones(round_)
    v = np.stack([a + (b - a) * c + up * t * h for c, h in ring], 1)
    nr = np.stack([side * s + up * h for s, h in ways], 1)
    at = np.linspace(0, 1, n)
    if closed:
        # Its end is a face of its own, so the contour goes round it.
        v = np.concatenate([v, (v[-1:] * rim + mid[-1] * (1 - rim)) + along[-1] * .5])
        nr = np.concatenate([nr, nr[-1:] * .6 + along[-1]])
        at = np.r_[np.linspace(0, 1, n), 1 if rim > .9 else .85]
    if closed > 1:
        v = np.concatenate([(v[:1] * .93 + mid[0] * .07) - along[0] * .5, v])
        nr = np.concatenate([nr[:1] * .6 - along[0], nr])
        at = np.r_[0, at]
    n = len(v)
    k = len(ring)
    f = [(i * k + j, i * k + (j + 1) % k, (i + 1) * k + (j + 1) % k, (i + 1) * k + j) for i in range(n - 1) for j in range(k)]
    # Upper side and underside are cut into triangles along the same diagonal, or one comes through the other where the ribbon turns.
    if not round_:
        f = [(*q[1:], q[0]) if j % k == 4 else q for j, q in enumerate(f)]
    f += [(0, k - 1 - j, k - 2 - j, 0) for j in range(k - 2)] + [((n - 1) * k, (n - 1) * k + j + 1, (n - 1) * k + j + 2, (n - 1) * k) for j in range(k - 2)]
    v, nr, f = v.reshape(-1, 3), nr.reshape(-1, 3), np.array(f)
    q = v[f[1]]
    if np.cross(q[2] - q[0], q[3] - q[1]) @ nr[f[1][0]] < 0:
        f = f[:, ::-1]
    uv = np.stack([np.repeat(at, k), np.tile(across, n)], 1)
    return v, f, nr / np.linalg.norm(nr, axis=1)[:, None], uv, np.tile(ink, n)


# ---------------------------------------------------------------- what is drawn on it
# Everything is given where the sheet has it: view, then points (column, row).

TOP_SHADES = [
    ('front', [[(280, 586.5), (286, 584), (292, 583)], [(292, 583), (315, 589), (345, 590), (375, 588), (397, 586), (412, 585), (420, 586.5)],
               [(420, 586.5), (420.5, 602), (420, 616)], [(420, 616), (415, 618), (410, 622)], [(410, 622), (396, 622), (380, 619), (370, 616), (360, 606)], [(360, 606), (346, 602), (334, 610), (322, 618), (308, 622), (296, 627)],
               [(296, 627), (288, 624.5), (280, 621)], [(280, 621), (280, 586.5)]]),
    ('front', [(296, 612), (302, 624), (308, 638), (316, 650), (324, 659), (312, 658), (304, 641), (298, 625)]),
    ('front', [(319, 630), (324, 646), (332, 659), (341, 661), (331, 646)]),
    ('front', [(381, 632), (379, 640), (382, 645), (376, 655), (370, 661), (362, 661), (371, 648)]),
    ('front', [(402, 618), (396, 640), (384, 659), (392, 659), (399, 642), (405, 624)]),
    ('front', [(278, 624), (286, 642), (294, 653), (300, 659), (276, 658)]), ('front', [(421, 624), (418, 634), (411, 648), (402, 658), (424, 657)]),
    ('front', [(355, 545), (363, 541), (366, 546), (363, 562), (359, 561)]), ('front', [(344, 545), (350, 547), (346, 560), (342, 558)]), ('front', [(328, 533), (338, 536), (336, 542), (328, 539)]),
    ('side', [(1277, 552), (1280, 585), (1279, 603), (1274, 620), (1272, 632), (1273, 645), (1277, 657), (1300, 657), (1318, 657), (1318, 530), (1300, 552)]),
    ('side', [(1222, 585), (1235, 588), (1252, 592), (1264, 601), (1279, 614), (1278, 628), (1270, 618), (1262, 609), (1250, 603), (1246, 613), (1242, 621), (1235, 626), (1222, 621)]),
    ('side', [(1249, 620), (1257, 630), (1266, 640), (1274, 645), (1276, 657), (1252, 657), (1262, 650), (1262, 641)]),
]
TOP_LINES = [
    ('front', [(290, 591), (293, 603), (299, 620), (303, 635), (308, 648), (313, 659)], 1.5), ('front', [(306, 642), (313, 651), (320, 659)], 1.2), ('front', [(278, 624), (284, 638), (290, 650), (298, 657)], 1.3),
    ('front', [(319, 630), (328, 643), (340, 660)], 1.3), ('front', [(324, 648), (332, 660)], 1.2), ('front', [(381, 632), (373, 645), (363, 660)], 1.3), ('front', [(378, 643), (371, 649), (365, 659)], 1.1), ('front', [(376, 652), (371, 659)], 1.1), ('front', [(276, 650), (282, 653), (290, 652)], 1.3), ('front', [(403, 653), (413, 653.5), (423, 650)], 1.3),
    ('front', [(408, 596), (406, 612), (401, 630), (394, 648), (386, 659)], 1.5), ('front', [(397, 640), (388, 658)], 1.1), ('front', [(423, 614), (418, 632), (410, 648), (402, 657)], 1.4),
    ('front', [(343, 581), (343, 590), (342.5, 601)], 1), ('front', [(349, 580), (349, 595), (352, 608)], 1.3), ('front', [(353, 580), (356, 592), (361, 605), (369, 611)], 1.3),
    ('front', [(296, 529), (294, 538), (292, 548)], 2), ('front', [(308, 532), (301, 541)], 1.3), ('front', [(314, 533.5), (310.5, 546)], 1.6), ('front', [(326, 538), (319, 549)], 1.5), ('front', [(335, 541), (328, 555)], 1.4),
    ('front', [(341, 544), (339, 551)], 1.8), ('front', [(347, 546), (344, 554), (341, 563)], 1.4), ('front', [(350, 547), (348, 553), (347, 559)], 1.7), ('front', [(355, 547), (358, 562)], 1.7), ('front', [(357, 548), (361, 563)], 1.3),
    ('front', [(366, 542), (370, 550), (374, 556)], 1.2), ('front', [(372, 538.5), (375, 548)], 1.5), ('front', [(386, 534), (388, 544), (388, 551)], 1.5), ('front', [(393, 532), (399, 540)], 1.2), ('front', [(404, 528.5), (405, 540)], 1.6),
    ('front', [(421, 536), (428, 549)], 1.2), 
    ('side', [(1250, 541), (1250, 551), (1248, 561)], 1.3), ('side', [(1283, 622), (1284, 636), (1283, 648)], 1.3), ('side', [(1249, 620), (1257, 634), (1263, 643)], 1.2), ('side', [(1255, 642), (1251, 648), (1250, 656)], 1.2),
    ('side', [(1281, 634), (1282, 643), (1278, 652), (1271, 657)], 1.3), ('side', [(1300, 625), (1302, 640), (1300, 655)], 1.2), ('side', [(1318, 622), (1315, 640), (1316, 655)], 1.2),
    ('back', [(1669, 640), (1672, 655)], 1.2), ('back', [(1690, 630), (1695, 645), (1697, 656)], 1.3), ('back', [(1714, 638), (1716, 656)], 1.2), ('back', [(1748, 634), (1744, 656)], 1.2), ('back', [(1770, 630), (1766, 645), (1764, 656)], 1.3), ('back', [(1793, 640), (1790, 655)], 1.2),
    ('back', [(1690, 542), (1692, 553)], 1.3), ('back', [(1712, 543), (1713, 556)], 1.4), ('back', [(1735, 543), (1734, 554)], 1.3), ('back', [(1757, 543), (1755, 556)], 1.4), ('back', [(1777, 542), (1774, 552)], 1.3),
]
SKIRT_SHADES = [
    # Folds from under the band
    ('front', [(290, 669), (297, 670), (289, 682), (281, 696), (274, 712), (268, 728), (272, 705), (281, 685)]), ('front', [(308, 670), (317, 671), (309, 683), (302, 702), (295, 722), (287, 746), (281, 768), (283, 745), (290, 722), (296, 700)]),
    ('front', [(322, 671), (334, 671), (325, 681), (319, 689), (315, 686)]), ('front', [(377, 671), (393, 671), (401, 700), (404, 722), (413, 765), (420, 794), (414, 790), (409, 765), (400, 728), (396, 700), (388, 682)]),
    ('front', [(406, 669), (418, 684), (426, 702), (437, 733), (450, 775), (460, 798), (450, 780), (439, 752), (427, 722), (414, 692)]), ('front', [(377, 671), (384, 681), (383, 690), (379, 684)]),
    ('side', [(1240, 671), (1249, 671), (1246, 700), (1244, 740), (1243, 763), (1240, 737), (1238, 700)]), ('side', [(1259, 671), (1265, 671), (1272, 700), (1276, 733), (1270, 715), (1262, 690)]),
    ('side', [(1281, 671), (1292, 671), (1292, 700), (1290, 730), (1287, 700)]),
    ('back', [(1666, 669), (1685, 669), (1672, 688), (1660, 706), (1652, 740), (1645, 758), (1648, 725), (1655, 700)]), ('back', [(1690, 671), (1702, 671), (1692, 695), (1682, 725), (1672, 756), (1676, 725), (1684, 695)]),
    ('back', [(1760, 671), (1776, 671), (1783, 700), (1788, 735), (1790, 760), (1783, 735), (1776, 705), (1768, 690)]), ('back', [(1786, 670), (1798, 671), (1806, 690), (1812, 720), (1817, 752), (1808, 722), (1798, 700)]),
    # What the bow in front throws on the skirt
    ('front', [(320, 717), (333, 712), (330, 724), (327, 732), (326, 724)]), ('front', [(371, 720), (383, 717), (390, 707), (386, 720), (376, 729)]), ('front', [(343, 700), (348, 690), (346, 740), (342, 779), (339, 777), (341, 740)]),
    ('front', [(343, 673), (357, 673), (353, 690), (350, 701), (347, 690)]),
    # The great folds, down to the hem
    ('front', [(277, 767), (274, 792), (265, 838), (259, 878), (256, 890), (250, 915), (242, 950), (236, 996), (214, 988), (220, 960), (230, 925), (239, 893), (244, 870), (254, 835), (267, 798)]),
    ('front', [(323, 785), (328, 835), (333, 870), (336, 893), (339, 925), (342, 960), (345, 978), (352, 978), (358, 930), (362, 900), (366, 870), (371, 838), (375, 816), (377.5, 850), (377, 893), (372, 920), (369, 960), (367, 1012), (324, 1012), (324, 975), (322, 935), (319, 905), (318, 880), (320, 830)]),
    ('front', [(412, 762), (418, 790), (430, 830), (441, 880), (448, 903), (456, 935), (463, 970), (467, 1000), (449, 1002), (447, 985), (443, 950), (436, 915), (430, 888), (425, 850), (417, 800)]),
    ('front', [(445, 764), (455, 782), (464, 803), (474, 838), (484, 872), (495, 905), (506, 940), (512, 981), (497, 985), (490, 950), (482, 915), (472, 882), (466, 850), (457, 815), (450, 788)]),
    ('side', [(1313, 757), (1317, 790), (1313, 840), (1309, 870), (1309, 893), (1309, 940), (1314, 965), (1319, 1008), (1298, 1006), (1297, 985), (1290, 935), (1286, 893), (1291, 862), (1300, 820)]),
    ('back', [(1639, 788), (1635, 822), (1626, 878), (1613, 920), (1603, 960), (1599, 990), (1580, 986), (1590, 955), (1600, 920), (1612, 878), (1621, 842), (1632, 808)]),
    ('back', [(1675, 822), (1680, 850), (1684, 888), (1684, 930), (1682, 965), (1676, 975), (1668, 960), (1669, 900), (1671, 860)]), ('back', [(1728, 783), (1729, 805), (1726, 845), (1721, 885), (1715, 868), (1721, 830)]),
    ('back', [(1711, 848), (1717, 870), (1718, 893), (1711, 935), (1705, 965), (1702, 1010), (1682, 1008), (1690, 965), (1696, 930), (1703, 895), (1706, 872)]),
    ('back', [(1785, 818), (1791, 840), (1796, 885), (1795, 930), (1797, 975), (1799, 1009), (1778, 1010), (1774, 945), (1768, 900), (1778, 912), (1786, 930), (1782, 885)]),
    ('back', [(1820, 792), (1831, 812), (1841, 842), (1849, 872), (1858, 905), (1868, 935), (1876, 984), (1860, 990), (1855, 960), (1845, 915), (1834, 878), (1826, 838)]),
    # Gathers under the seam
    ('front', [(214, 879), (223, 879), (214, 900), (205, 922), (208, 902)]), ('front', [(224, 881), (229, 881), (227, 915), (228, 945), (225, 935), (223, 905)]), ('front', [(276, 896), (283, 896), (280, 916), (276, 933), (274, 925)]),
    ('front', [(301, 897), (307, 897), (305, 912), (303, 926), (301, 910)]), ('front', [(396, 899), (401, 899), (401, 928), (397, 928)]), ('front', [(418, 896), (424, 896), (428, 915), (428, 941), (423, 915)]),
    ('front', [(456, 886), (464, 885), (468, 905), (469, 921), (464, 916), (459, 906)]),
    ('side', [(1234, 898), (1239, 898), (1236, 918), (1233, 939), (1232, 920)]), ('side', [(1258, 897), (1262, 897), (1265, 920), (1265, 942), (1262, 922)]), ('side', [(1323, 894), (1333, 894), (1331, 912), (1330, 933), (1326, 918)]),
    ('back', [(1592, 879), (1599, 879), (1592, 903), (1588, 916), (1588, 900)]), ('back', [(1636, 889), (1646, 892), (1639, 908), (1632, 929), (1634, 906)]), ('back', [(1656, 896), (1660, 897), (1658, 917), (1656, 917)]), ('back', [(1744, 901), (1749, 901), (1748, 930), (1746, 932)]),
    ('back', [(1852, 880), (1860, 878), (1862, 905), (1861, 935), (1856, 912)]),
]
SKIRT_LINES = [
    ('front', [(290, 669), (283, 681), (276, 700), (271, 716), (267, 732)], 1.6), ('front', [(308, 670), (301, 684), (296, 700), (292, 718)], 1.6), ('front', [(321, 672), (316, 685)], 1.2), ('front', [(393, 670), (397, 685), (402, 715), (408, 745), (411, 763)], 1.6),
    ('front', [(406, 669), (416, 688), (428, 715), (436, 742)], 1.6), ('front', [(412, 669), (422, 688), (430, 706)], 1.1), ('front', [(400, 671), (403, 684)], 1.1),
    ('side', [(1231, 671), (1226, 686), (1224, 706)], 1.4), ('side', [(1240, 671), (1240, 702)], 1.3), ('side', [(1247, 671), (1245, 690), (1243, 716)], 1.6), ('side', [(1264, 671), (1270, 691), (1275, 724)], 1.4), ('side', [(1281, 671), (1287, 690)], 1.3),
    ('side', [(1296, 670), (1299, 692), (1300, 715)], 1.4),
    ('back', [(1668, 669), (1660, 681), (1654, 694)], 1.3), ('back', [(1678, 669), (1668, 690), (1658, 713)], 1.4), ('back', [(1694, 671), (1685, 695), (1677, 725), (1672, 746)], 1.5), ('back', [(1709, 672), (1704, 684)], 1.2),
    ('back', [(1767, 671), (1773, 690), (1778, 710)], 1.5), ('back', [(1771, 669), (1779, 690)], 1.1), ('back', [(1791, 670), (1800, 693), (1808, 718), (1815, 745), (1816, 753)], 1.4), ('back', [(1737, 672), (1737, 692)], 1.2),
    ('front', [(274, 790), (266, 838), (258, 881)], 1.5), ('front', [(377, 850), (377, 880)], 1.1), ('front', [(414, 770), (420, 812), (429, 884)], 1.5), ('front', [(466, 852), (472, 877)], 1.5), ('side', [(1351, 829), (1359, 872)], 1.4),
    ('back', [(1635, 800), (1631, 838), (1626, 876)], 1.5), ('back', [(1822, 800), (1828, 838), (1834, 877)], 1.5),
    ('front', [(322, 900), (324, 940), (325, 985)], 1.6), ('front', [(373, 902), (370, 914), (370, 921)], 1.6), ('front', [(227, 881), (225, 900), (224, 921)], 1.8), ('front', [(283, 896), (278, 921)], 1.3), ('front', [(410, 898), (413, 916)], 1),
    ('front', [(418, 896), (426, 921)], 1.4), ('front', [(456, 886), (462, 911)], 1.5), ('front', [(483, 877), (490, 904)], 1.4), ('front', [(491, 876), (495, 894)], 1.2),
    ('side', [(1259, 897), (1264, 926)], 1.3), ('side', [(1235, 899), (1233, 922)], 1.2), ('side', [(1325, 894), (1329, 930)], 1.5), ('side', [(1348, 895), (1355, 927)], 1),
    ('back', [(1598, 880), (1589, 913)], 1.3), ('back', [(1608, 882), (1604, 923)], 1.5), ('back', [(1639, 890), (1634, 910)], 1.2), ('back', [(1646, 893), (1638, 909)], 1.4), ('back', [(1657, 897), (1656, 917)], 1.3), ('back', [(1672, 895), (1671, 935), (1670, 976)], 1.7),
    ('back', [(1701, 900), (1692, 957)], 1.6), ('back', [(1717, 900), (1711, 936)], 1.5), ('back', [(1790, 893), (1790, 920), (1792, 952)], 1.7), ('back', [(1821, 891), (1830, 916)], 1.4), ('back', [(1851, 882), (1858, 931)], 1.5), ('back', [(1861, 878), (1873, 916)], 1.3), ('back', [(1870, 875), (1876, 916)], 1.3),
]
# The edges of the great folds of the ruffle, as dark as the contour.
SKIRT_INKS = [
    ('front', [(257, 888), (250, 915), (242, 950), (236.5, 994)], 2), ('front', [(430, 890), (438, 918), (444, 953), (449, 1000)], 2), ('front', [(473, 881), (482, 915), (490, 950), (495, 976)], 1.9),
    ('side', [(1286, 897), (1290, 930), (1295, 965), (1300, 992)], 1.7), ('side', [(1309, 893), (1309, 940)], 1.6),
    ('back', [(1626, 884), (1613, 920), (1604, 960), (1599.5, 994)], 2), ('back', [(1768, 900), (1773, 945), (1778, 994)], 1.8), ('back', [(1835, 883), (1845, 915), (1855, 960), (1860, 992)], 2),
]
# Flowers of flowers.json: view, middle, which, turned by, size. Those without a view lie where they were traced, in the front view.
TOP_FLOWERS = ['F1', 'F2', 'F3', 'F4', 'F27', 'F28', ('front', 408, 594.5, 'F1', 14), ('front', 293, 606, 'F24', -20, .95), ('front', 372, 609.5, 'F12', 20), ('front', 415, 620, 'F26', 60, .8), ('front', 430, 565, 'F13', 40, .9),
               ('side', 1285, 587, 'F2', 60, .8), ('side', 1266, 568, 'F13', 0, .9), ('side', 1277, 625, 'F3', 30, .9), ('side', 1291, 650, 'F13', 20, .8),
               ('belt', -58, 0, 'F13', 30, .8), ('belt', -44, 0, 'F3', 0, .8), ('belt', -28, 0, 'F12', 0, .7), ('belt', 24, 0, 'F18', 0, .8), ('belt', 42, 0, 'F3', 60, .8), ('belt', 72, 0, 'F12', 40, .9), ('belt', 95, 0, 'F3', 200, .9), ('belt', 125, 0, 'F13', 0, .8), ('belt', 150, 0, 'F12', 0, .8),
               ('belt', -80, 0, 'F18', 0, .8), ('belt', -105, 0, 'F3', 120, .9), ('belt', -130, 0, 'F12', 10, .8), ('belt', -158, 0, 'F13', 50, .8), ('belt', 176, 0, 'F3', 10, .8)]
SKIRT_FLOWERS = [f'F{i}' for i in (5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26)] + [
    ('front', 269, 686, 'F7', 0, .9), ('front', 427, 686, 'F3', 20, 1), ('front', 290, 712, 'F13', 0, .9), ('front', 410, 722, 'F3', 180, 1), ('front', 342, 734, 'F28', 30, .8), ('front', 354, 748, 'F24', 90, .8),
    ('front', 465, 792, 'F8', 30, .85), ('front', 221, 841, 'F7', 40, .8), ('front', 231, 857, 'F14', 0, .9), ('front', 327, 853, 'F3', 40, .8), ('front', 330, 885, 'F4', 0, .9), ('front', 339, 873, 'F14', 60, .85),
    ('front', 191, 931, 'F10', 60, .95), ('front', 197, 953, 'F12', 30, 1.35), ('front', 245, 895, 'F3', 0, 1), ('front', 224, 973, 'F3', 200, 1.5), ('front', 442, 901, 'F19', 0, .8), ('front', 447, 931, 'F7', 100, .7), ('front', 478, 952, 'F9', 100, .8),
    ('front', 504, 941, 'F5', 20, .85), ('front', 495, 898, 'F14', 0, 1), ('front', 474, 988, 'F18', 0, .8), ('front', 411, 1005, 'F18', 40, .8), ('front', 345, 990, 'F26', 0, .8),
    ('side', 1230, 683, 'F24', 70, .8), ('side', 1249, 719, 'F3', 30, 1.2), ('side', 1227, 731, 'F11', 0, .9), ('side', 1265, 759, 'F10', 0, .9), ('side', 1238, 827, 'F13', 0, .9), ('side', 1238, 867, 'F22', 20, 1),
    ('side', 1326, 801, 'F8', 20, .85), ('side', 1328, 856, 'F8', 60, .9), ('side', 1240, 910, 'F26', 0, 1), ('side', 1277, 905, 'F25', 0, .9), ('side', 1294, 915, 'F13', 30, .9), ('side', 1344, 908, 'F11', 20, .9), ('side', 1337, 941, 'F12', 0, 1),
    ('side', 1251, 943, 'F16', 0, 1), ('side', 1284, 972, 'F21', 0, 1), ('side', 1312, 953, 'F17', 0, .9), ('side', 1226, 987, 'F20', 0, 1), ('side', 1349, 992, 'F15', 80, .8), ('side', 1259, 1007, 'F18', 0, .8),
    ('back', 1686, 682, 'F13', 0, .9), ('back', 1676, 698, 'F26', 0, .8), ('back', 1787, 681, 'F3', 30, .9), ('back', 1652, 680, 'F3', 0, .9), ('back', 1645, 698, 'F12', 0, .8), ('back', 1818, 706, 'F7', 40, .85), ('back', 1670, 731, 'F24', 40, 1), ('back', 1711, 734, 'F26', 0, 1),
    ('back', 1636, 759, 'F12', 0, 1), ('back', 1734, 754, 'F8', 90, .75), ('back', 1777, 760, 'F28', 10, 1), ('back', 1809, 742, 'F10', 20, .8), ('back', 1664, 782, 'F5', 0, 1), ('back', 1817, 791, 'F1', 20, 1), ('back', 1841, 774, 'F18', 0, 1), ('back', 1707, 798, 'F18', 0, 1),
    ('back', 1618, 800, 'F23', 0, .9), ('back', 1752, 818, 'F7', 0, 1), ('back', 1673, 818, 'F14', 0, 1), ('back', 1802, 842, 'F6', 160, .85), ('back', 1822, 861, 'F12', 20, 1.2), ('back', 1856, 841, 'F10', 100, .9), ('back', 1648, 850, 'F8', 0, 1), ('back', 1708, 846, 'F16', 0, 1),
    ('back', 1771, 865, 'F3', 0, .9), ('back', 1745, 874, 'F24', 40, .9), ('back', 1670, 878, 'F28', 0, 1), ('back', 1612, 852, 'F13', 0, 1), ('back', 1618, 887, 'F3', 90, .9), ('back', 1814, 911, 'F11', 10, 1), ('back', 1773, 912, 'F3', 70, .9), ('back', 1698, 912, 'F22', 0, .9),
    ('back', 1729, 913, 'F26', 0, 1), ('back', 1657, 941, 'F16', 0, 1), ('back', 1748, 946, 'F16', 0, 1), ('back', 1803, 943, 'F18', 0, .9), ('back', 1835, 966, 'F21', 0, 1), ('back', 1616, 966, 'F17', 0, 1), ('back', 1641, 990, 'F13', 0, 1.1), ('back', 1782, 980, 'F25', 60, .9), ('back', 1690, 978, 'F12', 0, 1),
    ('back', 1720, 995, 'F20', 0, 1), ('back', 1820, 994, 'F18', 0, 1), ('back', 1755, 1012, 'F19', 0, .7), ('back', 1881, 950, 'F9', 0, .85), ('back', 1571, 948, 'F12', 0, 1.3), ('back', 1568, 928, 'F7', 0, .9),
]


def draw():
    """The whole picture."""
    p = Print()
    for region, shades, lines, inks in (('top', TOP_SHADES, TOP_LINES, ()), ('skirt', SKIRT_SHADES, SKIRT_LINES, SKIRT_INKS)):
        # The sheet shows one of her sides; the other one has the same folds.
        for other in (False, True):
            for view, shape in shades:
                if view == 'side' or not other:
                    p.shade(view, region, shape, other)
            for kind, marks in (('lines', lines), ('inks', inks)):
                for view, pts, w in marks:
                    if view == 'side' or not other:
                        p.line(view, region, pts, w, kind, other)
    around = np.radians(np.linspace(-183, 183, 245))
    p.stroke('top', around, edge(around) + 8.3, 1.1)
    # Behind her shoulders the straps lie over the contour of the edge.
    for s in (1, -1):
        t = np.radians(np.linspace(114, 138, 16)) * s
        p.stroke('top', t, edge(t) + 1.2, 2.4, 'inks')
    p.stroke('top', around, waist(around) + .2, 1.2, 'inks')
    p.stroke('top', around, belt(around) - .2, 1.6, 'inks')
    # The double seam, interrupted where a fold crosses it.
    gaps = [-131, -42, 0, 34, 60, 131, 163.6]
    for off, w in ((-2.8, 1.5), (2.8, 1.6)):
        for a, b in zip([-196.4, *gaps], [*gaps, 191]):
            t = np.radians(np.linspace(max(a, -183) + 1.2, min(b, 183) - 1.2, max(8, int((b - a) / 2))))
            p.stroke('skirt', t, seam(t) + off + 1.3 * np.cos(np.linspace(-1, 1, len(t)) * np.pi / 2), w, 'lines', (.4, .4))
    for region, flowers in (('top', TOP_FLOWERS), ('skirt', SKIRT_FLOWERS)):
        for x in flowers:
            if isinstance(x, str):
                x = ('front', *p.at[x], x)
            view, col, row, name, turn, size = (*x, *(0, 1)[len(x) - 4:])
            if view == 'belt':
                a = rad(col)
                p.flower(region, a, (waist(a) + belt(a)) / 2 + row, name, turn, size)
                continue
            a, row = (float(q[0]) for q in on_cloth(view, region, [(col, row)]))
            if view != 'side':
                p.flower(region, a, row, name, turn, size)
            elif rad(56) < a < rad(128):
                p.flower(region, a, row, name, turn, size)
                p.flower(region, -a, row, name, turn + 140, size)
    a, row = np.meshgrid(np.radians(np.arange(-180, 180, 3.0)), np.arange(545, 640, 5.0))
    a, row = (x[row > edge(a) + 17] for x in (a, row))
    few = ['F2', 'F24', 'F28', 'F13', 'F3']
    log = {'top': p.fill('top', a, row, few, 12, 3)}
    a, row = np.meshgrid(np.radians(np.arange(-180, 180, 2.0)), np.arange(690, 992, 6.0))
    log['skirt'] = p.fill('skirt', a.ravel(), row.ravel(), ['F7', 'F8', 'F11', 'F24', 'F12', 'F13'], 14, 4)
    return p, log


# ---------------------------------------------------------------- bows and straps
# Edges are given as (column in the front view, row, column in the side view), for the shoulder bow of her left side.
point = lambda c, r, s: np.array([c - MIDDLE, FLOOR - r, SIDE - s], float)
BOW = [
    # what, its two edges, thickness, where its upper side faces, creases and shades (share of length and width)
    ('loop', [(414.5, 465.5, 1309), (416, 470, 1289), (420, 480, 1276), (426, 494, 1266.5)], [(424, 470, 1310), (431, 476, 1301), (438.5, 487, 1289), (443.5, 497, 1278.5)], (3, 8, 9, 7), (.4, .8, .5)),
    ('back loop', [(422, 461.5, 1320), (430, 462, 1332), (439, 465, 1345), (447.5, 472, 1357)], [(423, 468, 1319), (430, 474.5, 1331), (438, 482, 1339), (444.5, 487, 1345)], (4, 6, 5, 3), (.75, .5, 0)),
    ('tail', [(422, 490, 1276), (427, 506, 1272), (431.5, 535, 1267.5)], [(434, 489, 1287), (440, 507, 1284), (445.3, 530.5, 1279)], (2.5, 2.5, 2), (.4, .3, .8)),
    ('back tail', [(417, 468, 1316), (419, 483, 1333), (421, 500, 1344), (423, 527, 1349)], [(429, 470, 1318), (433, 486, 1341), (437, 503, 1352), (440, 522, 1359)], (2.5, 2.5, 2), (.4, .2, -.9)),
    ('knot', [(407, 464, 1314), (412, 459.5, 1314), (420, 459.5, 1314), (427, 460.8, 1314)], [(407, 472, 1314), (412, 474, 1314), (420, 474, 1314), (427, 472.5, 1314)], (9, 13, 13, 12.5), (0, 0, 1)),
]
# The place of a bow on her shoulder.
KNOT = np.array([point(*q) for edge_ in BOW[-1][1:3] for q in edge_]).mean(0)[None]


def ground(p, field, off):
    """Moves the points of a line out of what it lies on, and its neighbours along."""
    for _ in range(8):
        move = slope(field, p) * np.clip(off - field(p), 0, 4)[:, None]
        soft = np.r_[move[:1], move, move[-1:]]
        soft = (soft[:-2] + 2 * soft[1:-1] + soft[2:]) / 4
        p = p + np.where(np.linalg.norm(soft, axis=1) > np.linalg.norm(move, axis=1), soft.T, move.T).T
    return p


class Strips:
    """Room for the bows in the picture, one strip for each ribbon."""

    def __init__(self, paint):
        self.paint, (self.x, self.y, self.w, self.h) = paint, AT['bows']
        self.left, self.down, self.tall = 4, 4, 0

    def add(self, long, wide):
        w, h = long * 2.2, wide * 2.2
        if self.left + w > self.w - 4:
            self.left, self.down, self.tall = 4, self.down + self.tall + 8, 0
        at = np.array([self.x + self.left, self.y + self.down])
        assert self.down + h < self.h, 'no room for the bows'
        self.left, self.tall = self.left + w + 8, max(self.tall, h)
        return at, np.array([w, h])


def ribbons(paint, skin):
    """Bows and straps: what they hang on, points, faces, normals, places in the picture, ink."""
    strips, out = Strips(paint), []

    def add(kind, solid, long, wide, shades=(), lines=(), inks=(), edged=None):
        v, f, n, uv, ink = solid
        at, size = strips.add(long, wide)
        for shape in shades:
            paint.shape('bows', 'shades', at + corners(shape) * size)
        for name, marks in (('lines', lines), ('inks', inks)):
            for pts, w in marks:
                p = at + spline(pts, 12) * size
                d = np.gradient(p, axis=0)
                d /= np.linalg.norm(d, axis=1)[:, None]
                u = np.linspace(0, 1, 12)
                side = np.stack([-d[:, 1], d[:, 0]], 1) * (w * 1.1 * np.minimum(1, np.minimum(.3 + u * 5, .1 + (1 - u) * 4)))[:, None]
                paint.shape('bows', name, np.r_[p + side, (p - side)[::-1]])
        if edged:
            # The contour only shows where an edge turns away. Towards the eye it is this line.
            u0, u1, w, *only = edged
            for c in ((wide - w, wide + 1),) if only else ((-1, w), (wide - w, wide + 1)):
                paint.shape('bows', 'inks', at + np.array([(u0, c[0]), (u1, c[0]), (u1, c[1]), (u0, c[1])]) / [1, wide] * size)
        out.append((kind, v, f, n, (at + uv * size) / PICTURE, ink))
        return at, size

    # The bow in front of the waist.
    on_skirt = lambda c, r, off: skirt(angle('front', 'skirt', c, max(r, 672)), np.array([max(r, 672.0)]), off)[0] * [1, 0, 1] + [0, FLOOR - r, 0]
    loop = ([(342, 664, 3), (333.5, 672, 8), (322, 687, 10), (313, 704.5, 3.5)], [(343.5, 672, 4), (340, 689, 10), (335, 705, 14), (328, 718.5, 9)])
    tail = ([(346, 672, 3), (338, 694, 4), (331, 716, 4.5), (326.5, 738, 4.5), (322.8, 762, 4)], [(349, 674, 3), (345.5, 700, 5), (343, 720, 6), (340.6, 748, 6), (339, 776.5, 5)])
    for s in (1, -1):
        edges = lambda x: [np.array([on_skirt(MIDDLE + s * (c - MIDDLE), r, o) for c, r, o in e]) for e in x]
        a, b = edges(tail)
        add('skirt', ribbon(a, b, (2, 2.4, 2.2, 2), (0, 0, 1)), 92, 15, [[(0, 0), (.16, 0), (.4, .35), (.44, 1), (0, 1)]] if s > 0 else [[(0, 0), (.16, 0), (.42, .2), (.44, 1), (0, 1)]])
        a, b = edges(loop)
        add('waist', ribbon(a, b, (5, 10, 12, 6), (0, 0, 1)), 54, 22, [[(0, .4), (.25, .62), (.6, .7), (.94, .74), (.93, .95), (.6, .98), (0, 1)], [(0, .1), (.3, .2), (.5, .42), (.3, .45), (0, .4)]],
            [([(0, .25), (.3, .3), (.62, .32)], .9), ([(.02, .42), (.25, .47), (.45, .5)], .8)], [([(0, .5), (.3, .64), (.6, .71), (.94, .75)], 1.5)])
    a, b = (np.array([on_skirt(c, r, o) for c, r, o in e]) for e in ([(343, 662.5, 5), (344.2, 668, 7), (346.3, 676, 8)], [(357, 662.5, 5), (355.8, 668, 7), (353.7, 676, 8)]))
    add('waist', ribbon(a, b, (7, 9, 5), (0, 0, 1), 4, 2), 18, 14, [[(.1, .62), (.9, .6), (1, 1), (0, 1)]], [([(.2, .5), (.8, .55)], 1)])
    # Straps and the bows on them.
    add('strap', strap(skin), 118, 16, [[(.16, 0), (.18, .3), (.14, .5), (.17, .65), (.15, 1), (.5, 1), (.5, 0)], [(.5, .5), (1, .4), (1, 1), (.5, 1)]], edged=(.06, .97, 1.1))
    marks = {
        # From the front one long side of the loop faces the eye, from the side the other. The sheet has a fold on it from both.
        'loop': ([[(0, 0), (.9, 0), (.92, .14), (0, .22)], [(0, .7), (.45, .78), (.88, .86), (.9, 1), (0, 1)]], [([(.05, .4), (.3, .42), (.5, .46)], .8)], [([(.03, .22), (.45, .18), (.9, .15)], 1.1), ([(.05, .7), (.4, .77), (.82, .85)], 1.1)]),
        'back loop': ([[(0, .5), (.35, .6), (.7, .66), (.92, .8), (.92, 1), (0, 1)]], [([(0, .3), (.3, .34), (.55, .42)], .8)], [([(.05, .55), (.4, .62), (.7, .68), (.9, .82)], 1.1)]),
        'tail': ([[(0, 0), (.33, 0), (.33, 1), (0, 1)]], [], []),
        'back tail': ([[(0, 0), (.5, 0), (.44, 1), (0, 1)]], [], []),
        'knot': ([[(.5, 0), (.8, 0), (.8, 1), (.5, 1)]], [([(.4, .2), (.5, .75)], .9)], []),
    }
    for name, a, b, thick, up in BOW:
        a, b = np.array([point(*q) for q in a]), np.array([point(*q) for q in b])
        if name != 'knot':
            mirrored = lambda q: skin(q * [-1, 1, 1])
            t = max(thick) / 2
            a, b = ground(spline(a, 7), mirrored, t), ground(spline(b, 7), mirrored, t)
        long = np.linalg.norm(np.diff((a + b) / 2, axis=0), axis=1).sum()
        at, size = add('bow', ribbon(a, b, thick, up, *((4, 2, .78, 10) if name == 'knot' else (7, 1, .93, 0, {'loop': 1, 'back loop': 2}.get(name, 0)))), long, np.linalg.norm(b - a, axis=1).mean(), *marks[name], edged={'tail': (0, 1, 1.4), 'back tail': (0, 1, 1.1), 'loop': (0, 1, 1, 'second')}.get(name))
        if name == 'knot':
            paint.shape('bows', 'inks', at + corners([(.93, -.1), (1.05, -.1), (1.05, 1.1), (.93, 1.1)]) * size)
    return out


def strap(skin):
    """The shoulder strap of her left side, from the front edge of the top to its back edge."""
    n, m = 14, 9
    turn = rad(np.linspace(86, 222, m))
    rows = []
    for x, f, b, near in ((53, 45, 139, 59.5), (70, 70, 118, 67)):
        x = near + (x - near) * np.abs(np.linspace(-1, 1, m)) ** 1.5
        o = np.stack([x, np.full(m, FLOOR - 512.0), np.full(m, SIDE - 1301.0)], 1)
        d = np.stack([np.zeros(m), np.sin(turn - rad(55)), np.cos(turn - rad(55))], 1)
        t = np.full(m, 90.0)
        for _ in range(40):
            t -= np.clip(skin((o + d * t[:, None]) * [-1, 1, 1]), -6, 6) * .8
        ends = [top(np.array([rad(g)]), edge(rad(g)) + down, up) for g, down, up in ((f, 13, -5.5), (f, 1.5, -3.6), (b, 1.5, -3.6), (b, 13, -5.5))]
        rows.append(spline(np.concatenate([*ends[:2], o + d * t[:, None], *ends[2:]]), n))
    # Its ends stay behind the edge of the top.
    inside = np.clip(np.minimum(np.arange(n), np.arange(n)[::-1]) - 1, 0, 1)[:, None]
    a, b = (p + (ground(p, lambda q: skin(q * [-1, 1, 1]), 2.8) - p) * inside for p in rows)
    up = (a + b) / 2 - [61, FLOOR - 530, SIDE - 1301]
    v, f, n, uv, ink = ribbon(a, b, (2, 2.6, 2.6, 2), up, n, False)
    # The light sees it as facing outwards a little, or it would be dark from the side, and its lower end from the front.
    n = n + (np.outer(smooth(.12, .3, uv[:, 0]), [.55, 0, 0]) + np.outer(1 - smooth(.12, .3, uv[:, 0]), [.1, .3, .5])) * (np.abs(uv[:, 1:] - .5) < .4)
    # On top of her shoulder its inner edge faces away from eyes beside her. Turned up a little it still counts as an edge.
    n = n + np.outer(smooth(.35, .5, uv[:, 0]) * (1 - smooth(.7, .85, uv[:, 0])) * (uv[:, 1] < .1), [0, .9, 0])
    return v, f, n / np.linalg.norm(n, axis=1)[:, None], uv, ink


# ---------------------------------------------------------------- the whole piece

def facing(place, a, row, out=0.0, smoothed=0.0):
    e = 1e-3
    def n(p):
        q = np.cross(p(a, row - .5) - p(a, row + .5), p(a + e, row) - p(a - e, row))
        return -q / np.linalg.norm(q, axis=1)[:, None]
    m = n(lambda a, r: place(a, r, out))
    if smoothed:
        m = m * (1 - smoothed) + n(lambda a, r: B.ring(SKIRT, r, a, 0, 2.05)) * smoothed
    return m / np.linalg.norm(m, axis=1)[:, None]


def cloth(region, rows, columns):
    """rows: where, how far out, which way it faces, ink. The last result says for each point if it is on the inner side (1) or in front of it (.5)."""
    v, f, uv = grid(PLACE[region], [(r, o) for r, o, _, _ in rows], columns, region)
    a = angles(region, columns)
    n, ink, side, lined = [], [], [], [np.mean(r(a) if callable(r) else r) for r, _, way, _ in rows if way == 'in']
    for r, o, way, k in rows:
        r = r(a) if callable(r) else np.full(len(a), float(r))
        m = facing(PLACE[region], a, r, 0, .85 if region == 'skirt' else 0)
        if way == 'in':
            m = -m
        elif way != 'out':
            # Away from the cloth, so the contour runs along the edge.
            p = np.stack([PLACE[region](t, q) for t, q in ((a - .01, np.interp(turned(a - .01), a, r)), (a + .01, np.interp(turned(a + .01), a, r)))])
            m = np.cross(p[1] - p[0], m) * (-1 if way == 'up' else 1)
            m /= np.linalg.norm(m, axis=1)[:, None]
        elif region == 'top':
            # The sheet leaves the chest light up to its sides.
            m = m + np.outer(.35 * (1 - smooth(580, 600, r)), [0, 1, 0])
            m /= np.linalg.norm(m, axis=1)[:, None]
        n.append(m)
        # Contour in the depth of a fold would show beyond the crest in front of it.
        ink.append(np.full(len(a), k) * (1 - .8 * smooth(.2, -.8, wave(a)) if region == 'skirt' and way == 'out' else 1))
        side.append(np.full(len(a), 1 if way == 'in' else .5 * (region == 'skirt' and way == 'out' and r.mean() >= min(lined))))
    return v, f, np.concatenate(n), uv, np.concatenate(ink), np.concatenate(side)


def between(a, b, u):
    return lambda t: a(t) + (b(t) - a(t)) * u


def body():
    """Top with its band, and skirt."""
    after = lambda f, d: lambda a: f(a) + d
    rows = [(after(edge, 14), -2.8, 'in', 0), (after(edge, 1.6), -2.4, 'in', 0), (edge, -1, 'up', 1), (after(edge, 1.4), 0, 'out', 1), (after(edge, 8), .3, 'out', 1)]
    start = after(edge, 8)
    rows += [(between(start, waist, u), o, 'out', 1) for u, o in ((.14, .5), (.3, .2), (.46, 0), (.62, 0), (.77, 1), (.87, 2.4), (.95, 3))]
    rows += [(after(waist, -.4), 1.3, 'out', 1), (after(waist, .3), 0, 'out', 1), (belt, 0, 'out', 1), (after(belt, .8), -2, 'out', 0)]
    yield cloth('top', rows, 56)
    rows = [(after(belt, .3), -1, 'out', 1)]
    # It bends at the rows of its bones (rig.py). A ring at each of them on both sides keeps the inner one behind the outer one.
    rows += [(r, 0, 'out', 1) for r in (677, 692, 710, 728, 758, 790, 822, 855, seam, 922, 956)]
    rows += [(after(hem, -1.6), 0, 'out', 1), (hem, -1, 'down', 1), (after(hem, -2.4), -2.2, 'in', 0)]
    rows += [(r, -2.2, 'in', 0) for r in (922, 855, 790, 728)]
    yield cloth('skirt', rows, COLUMNS)
