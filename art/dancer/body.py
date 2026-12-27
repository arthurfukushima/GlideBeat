"""Body, head and clothes, measured from the sheet. Columns and rows in the tables are sheet pixels."""
import numpy as np
from shapes import FAR, FLOOR, INK, MIDDLE, SIDE, across, join, pchip, pt, slices, slope, smooth, spline, tube, within


# ---------------------------------------------------------------- joints (left half; the right mirrors it)
SHOULDER, ELBOW, WRIST = pt(264, 497, 1312), pt(203, 640, 1320), pt(137, 762, 1294)
HIP, KNEE, ANKLE = pt(293, 772, 1288), pt(292.5, 1025, 1296), pt(289, 1262, 1314)
TOE = pt(286, 1322, 1228)
NECK, SKULL = pt(350, 466, 1300), pt(350, 428, 1292)
FINGERS = {  # knuckle, middle, tip
    'thumb': [pt(144, 777, 1287), pt(139, 797, 1281), pt(134, 816, 1279), pt(131, 829, 1279)],
    'index': [pt(102, 806, 1281), pt(90, 827, 1281), pt(78.5, 844, 1283)],
    'middle': [pt(108, 810, 1288), pt(101, 832, 1289), pt(93.5, 851, 1291)],
    'ring': [pt(114, 810, 1296), pt(109, 830, 1298), pt(103.5, 846, 1301)],
    'little': [pt(119, 806, 1303), pt(116.5, 822, 1306), pt(113.5, 836, 1309)],
}

CAMI = [  # row, half width, front, back
    (505, 68, 1240, 1348), (520, 71, 1229, 1350), (530, 73.5, 1220, 1349.5), (540, 77, 1212.5, 1348), (550, 80, 1207.5, 1346),
    (567, 82, 1204, 1343), (580, 80.5, 1206, 1340), (600, 75.5, 1211, 1336), (620, 72.5, 1212, 1333), (640, 70, 1213, 1331), (652, 69, 1214, 1330),
    (657, 71.5, 1214, 1331), (661, 73.5, 1214, 1332), (666, 71, 1215, 1332), (680, 78, 1213.5, 1335), (700, 87, 1211.5, 1340), (720, 95.5, 1210.5, 1346), (735, 102, 1210.5, 1351), (755, 104.5, 1211, 1353)]
CAMI = [(r, MIDDLE - w + INK, MIDDLE + w - INK, f + INK, b - INK) for r, w, f, b in CAMI]

PELVIS = [(690, 270, 430, 1224, 1337), (720, 257, 443, 1218, 1346), (740, 250, 450, 1215, 1351), (760, 243.5, 456.5, 1216, 1357), (780, 240, 460, 1219, 1360.5), (800, 237.5, 462.5, 1222, 1359), (810, 239, 461, 1228, 1353), (818, 244, 456, 1240, 1340), (823, 257, 443, 1257, 1320)]
SHORT_LEG = [(752, 264, 344, 1238, 1334), (775, 248, 348, 1226, 1348), (795, 238.6, 348.5, 1224, 1358), (815, 236.5, 346.5, 1226, 1353), (830, 235.5, 344, 1228, 1347), (856, 234.5, 343, 1230, 1345)]
LEG = [
    (790, 246, 342, 1234, 1344), (850, 240.5, 340, 1234, 1340), (870, 241, 339.5, 1236, 1339), (900, 244, 337, 1240, 1337), (930, 249.5, 332.5, 1244, 1333), (950, 253, 331, 1249, 1331), (975, 259, 330, 1254, 1329),
    (1000, 262, 328.5, 1259, 1329), (1025, 261, 326, 1264, 1332), (1050, 258.5, 320.5, 1270, 1339), (1075, 253.5, 318.5, 1277.5, 1345), (1100, 251.5, 317.5, 1284, 1350), (1125, 253, 316, 1287.5, 1350),
    (1150, 255.5, 313.5, 1290, 1347.5), (1175, 260.5, 311, 1292, 1344), (1200, 265.5, 308.5, 1293.5, 1340), (1225, 269, 307, 1294, 1337), (1245, 269.5, 308, 1293, 1335.5), (1258, 268, 309.5, 1290, 1336), (1272, 270, 308.5, 1284, 1337), (1300, 272, 306, 1284, 1340)]
FOOT = [  # column in the side view, top row, bottom row, left and right column in the front view
    (1206, 1318, 1334, 262, 308), (1222, 1310, 1337, 255.5, 315), (1235, 1305.5, 1338, 256, 315.5), (1250, 1299, 1336, 259, 313), (1270, 1287, 1333, 264, 310), (1290, 1268, 1331, 268, 308.5), (1310, 1255, 1330.5, 271, 306), (1330, 1262, 1330, 273, 304), (1341, 1290, 1326, 276, 301), (1344, 1305, 1320, 280, 297)]
TOES = [((300.5, 1326, 1226), (301, 1329.5, 1211), 9.6), ((288.5, 1328, 1224), (287, 1331.5, 1212), 6.6), ((278, 1328, 1227), (275.5, 1331, 1215), 6), ((269, 1327, 1231), (266.5, 1330, 1220), 5.6), ((262, 1325, 1238), (259.5, 1328, 1227), 5.4)]

ARM_OUT = [(280, 472), (265, 478), (255, 487), (247, 497), (240, 510), (233, 530), (226, 548), (217, 570), (208, 590), (198, 612), (186, 632), (174, 650), (164, 668), (150, 698), (135, 729), (120, 760), (108, 780), (98, 795)]
ARM_IN = [(292, 500), (281, 520), (271, 541), (268, 566), (257, 590), (246, 612), (235, 631), (225, 650), (213.5, 674), (196.5, 700), (174.5, 730), (154, 758), (148, 768), (147, 790)]


def boxy(row):
    """How square the chest is, seen from above: the straps sit on its corners."""
    return 2.1 + 1.0 * smooth(478, 505, row) * (1 - smooth(518, 578, row))


def shifted(d):
    return d + INK


def around(points, r):
    p = np.asarray(points, float)
    return p.min(0) - r, p.max(0) + r


def leg_axis_line(a, b, c, n):
    return spline([a, a + (b - a) * .5, b, b + (c - b) * .5, c], n)


ARM_AXIS = leg_axis_line(SHOULDER, ELBOW, WRIST, 22)
_mid = across(np.c_[ARM_AXIS[:, 0] + MIDDLE, FLOOR - ARM_AXIS[:, 1]], ARM_OUT, ARM_IN)
ARM_MID = np.c_[_mid[:, 0] - MIDDLE, FLOOR - _mid[:, 1], ARM_AXIS[:, 2]]
_s = np.linspace(0, 1, len(ARM_AXIS))
ARM_R = pchip(_s, [0, .1, .25, .5, .7, .85, 1], [21, 20, 20.5, 21, 20, 17.5, 15])          # front view, checked against the outlines below
ARM_R[2:] = np.minimum(_mid[2:, 2], 24)
ARM_D = pchip(_s, [0, .1, .2, .33, .5, .7, .85, 1], [33, 30, 26, 22.5, 21.5, 21, 18.5, 15])   # side view


def arm(P):
    return within(P, *around(ARM_MID, 45), lambda q: tube(q, ARM_MID, ARM_D, ARM_R))


def hand(P):
    def f(q):
        d = np.full(len(q), FAR)
        for name, r0, r1 in (('index', 12, 7.4), ('middle', 12.5, 7.4), ('ring', 12, 7), ('little', 11, 6.4)):
            k = FINGERS[name][0]
            d = join(d, tube(q, [WRIST + (k - WRIST) * .08, WRIST + (k - WRIST) * .6, k], [r0, (r0 + r1) / 2 + .8, r1]), 7)
        t = FINGERS['thumb']
        d = join(d, tube(q, [WRIST + (t[0] - WRIST) * .3, t[0], t[1]], [11, 10.5, 8.6]), 9)
        d = join(d, tube(q, spline(t[1:], 7), np.linspace(7.8, 5.6, 7)), 5)
        for name, r in (('index', 6.3), ('middle', 6.4), ('ring', 6), ('little', 5.4)):
            d = join(d, tube(q, spline(FINGERS[name], 7), [r + .7, r + .6, r + .5, r + .3, r, r - .3, r - .8]), 2.2)
        return d
    return within(P, *around([WRIST, *sum(FINGERS.values(), [])], 24), f)


NECK_T = [(405, 327.5, 372.5, 1262, 1308), (432, 327, 373, 1267, 1311), (445, 326.5, 373.5, 1270.5, 1314), (455, 325, 375, 1272, 1319), (464, 320, 380, 1272, 1326), (474, 311, 389, 1268, 1334), (486, 300, 400, 1259, 1342)]
CHEST_T = [(476, 296, 404, 1266, 1339), (488, 288, 412, 1256.5, 1345), (500, 284, 416, 1248, 1347.5)] + [(r, a + 2.6, b - 2.6, f + 2.6, k - 2.6) for r, a, b, f, k in CAMI if 510 < r < 590]


def upper(P):
    """Neck, shoulders, arms and hands. The part under the camisole is only a plug that the fabric covers."""
    d = within(P, (-70, FLOOR - 525, -80), (70, FLOOR - 400, 60), lambda q: shifted(slices(q, NECK_T)))
    chest = within(P, (-110, FLOOR - 600, -90), (110, FLOOR - 455, 110), lambda q: slices(q, CHEST_T, boxy(FLOOR - q[:, 1])) + INK * (1 - smooth(496, 516, FLOOR - q[:, 1])))
    d = join(d, chest, 16)
    c = [pt(350, 487, 1304), pt(318, 488, 1304), pt(290, 490, 1306), pt(268, 497, 1311)]
    d = join(d, within(P, *around(c, 40), lambda q: shifted(tube(q, spline(c, 12), pchip(np.linspace(0, 1, 12), [0, .35, .7, 1], [27, 28, 29, 31]), pchip(np.linspace(0, 1, 12), [0, .35, .7, 1], [20, 20.5, 20.5, 20])))), 13)
    # Under the fabric the skin steps back, so it can never show through.
    row = FLOOR - P[:, 1]
    under = within(P, (-110, FLOOR - 600, -90), (110, FLOOR - 505, 110), fabric)
    cut = 3 - 40 * (1 - smooth(-11, 1.5, row - cami_top(cami_angle(P))))
    d = np.where((under < FAR) & (row > 505), np.maximum(d, under + cut), d)
    sleeve = shifted(arm(P))
    # The arm must not reach the front of the camisole either.
    sleeve = np.where((under < FAR) & (row > 515) & (P[:, 0] > -84), np.maximum(sleeve, under + cut - .4), sleeve)
    d = join(d, sleeve, 9)
    return join(d, shifted(hand(P)), 8)


def foot(P):
    t = np.asarray(FOOT, float)

    def f(q):
        col = SIDE - q[:, 2]
        top, bot, xl, xr = pchip(col, t[:, 0], t[:, 1:]).T
        h, w = (bot - top) / 2, (xr - xl) / 2
        dy, dx = q[:, 1] - (FLOOR - (top + bot) / 2), q[:, 0] - ((xl + xr) / 2 - MIDDLE)
        k = ((np.abs(dx) / w) ** 2.6 + (np.abs(dy) / h) ** 2.6) ** (1 / 2.6)
        d = (k - 1) * np.minimum(h, w)
        e = np.maximum(t[0, 0] + 8 - col, col - t[-1, 0])
        d = np.hypot(np.maximum(d, 0), np.maximum(e, 0)) + np.minimum(np.maximum(d, e), 0)
        for a, b, r in TOES:
            d = join(d, tube(q, [pt(*a), pt(*b)], [r * .95, r]), 2.2)
        return d
    return within(P, (-115, -6, -70), (-15, 100, 100), f)


def leg(P):
    d = within(P, (-125, 25, -80), (8, FLOOR - 780, 75), lambda q: slices(q, LEG))
    return np.maximum(shifted(join(d, foot(P), 9)), -P[:, 1] + .3)


def hem(P):
    """Lower edge of the shorts: lowest under the middle of each leg, a little higher at its sides."""
    return FLOOR - 850 + ((P[:, 0] + 60) / 54) ** 2 * 6 - P[:, 1]


def shorts(P):
    hips = within(P, (-125, FLOOR - 840, -90), (125, FLOOR - 680, 90), lambda q: slices(q, PELVIS, 2.15))
    side = within(P, (-125, FLOOR - 870, -90), (8, FLOOR - 755, 90), lambda q: slices(q, SHORT_LEG, 2.1))
    d = np.maximum(shifted(join(hips, side, 9)), hem(P))
    # The waistband sits inside the camisole.
    row = FLOOR - P[:, 1]
    return np.maximum(d, np.where(row < 746, fabric(P) + 3 - 12 * smooth(728, 746, row), -FAR))


def fabric(P):
    return slices(P, CAMI, boxy(FLOOR - P[:, 1]))


def cami_angle(P):
    """Direction of a point seen from the middle of the camisole, as cami_ring counts it."""
    t = np.asarray(CAMI, float)
    xl, xr, sf, sb = pchip(FLOOR - P[:, 1], t[:, 0], t[:, 1:]).T
    return np.arctan2(P[:, 0] / (xr - xl), (P[:, 2] - SIDE + (sf + sb) / 2) / (sb - sf))


def cami_ring(row, angle, grow=0.0):
    return ring(CAMI, row, angle, grow, boxy(np.asarray(row, float)))


def ring(table, row, angle, grow=0.0, power=2.0):
    """A point on a sliced body: angle 0 is the front, 90 degrees the right side."""
    t = np.asarray(table, float)
    xl, xr, sf, sb = pchip(np.asarray(row, float), t[:, 0], t[:, 1:]).T
    a, b = (xr - xl) / 2 + grow, (sb - sf) / 2 + grow
    s, c = np.sin(angle), np.cos(angle)
    k = (np.abs(s) ** power + np.abs(c) ** power) ** (-1 / power)
    return np.stack([(xl + xr) / 2 - MIDDLE + a * s * k, FLOOR - np.asarray(row, float) * np.ones_like(s), SIDE - (sf + sb) / 2 + b * c * k], -1)


def cami_top(angle):
    """Row of the camisole's upper edge all the way round: neckline, strap, armhole, strap, back."""
    a = np.degrees(np.abs((angle + np.pi) % (2 * np.pi) - np.pi))
    return pchip(a, [0, 10, 22, 34, 41, 45, 67, 71, 76, 82, 89, 97, 106, 114, 121, 126, 137, 141, 155, 180], [533.5, 532.8, 529, 522.5, 517, 514, 514, 518, 533, 549, 562, 567, 562, 546, 527, 520, 518, 521, 528, 531])


def cami_bottom(angle):
    c = np.cos(angle)
    return np.where(c > 0, 737 + 14.5 * np.abs(c) ** 1.6, 737 + 6 * np.abs(c) ** 1.6)


def camisole(cols=64):
    """Fabric as a sleeve of rings with a real thickness at both edges."""
    # Columns follow the drawing: more of them where the edge turns.
    ang = np.linspace(-np.pi, np.pi, cols, endpoint=False)
    lift = [0, .022, .06, .11, .17, .23, .29, .36, .43, .5, .56, .61, .635, .655, .675, .7, .74, .8, .87, .93, .97, 1]
    top, bot = cami_top(ang), cami_bottom(ang)
    rows = [cami_ring(top + 9, ang, -2.4), cami_ring(top + .8, ang, -1.8)]
    rows += [cami_ring(top + (bot - top) * v, ang) for v in lift]
    rows += [cami_ring(bot - .6, ang, -3), cami_ring(bot - 20, ang, -4.2)]
    v = np.concatenate(rows)
    n = len(rows)
    f = [(i * cols + j, i * cols + (j + 1) % cols, (i + 1) * cols + (j + 1) % cols, (i + 1) * cols + j) for i in range(n - 1) for j in range(cols)]
    return v, np.array(f)[:, ::-1]


def strap(side):
    """One shoulder strap: from the front corner of the camisole over the shoulder to its back corner."""
    n, m = 26, 9
    turn = np.radians(np.linspace(86, 222, m))   # the stretch that lies on the shoulder
    rows = []
    for x, front, back in ((-65, 69, 126), (-59.5, 57, 132), (-54, 46, 138)):
        o = np.stack([np.full(m, x), np.full(m, FLOOR - 512.0), np.full(m, SIDE - 1301.0)], 1)
        d = np.stack([np.zeros(m), np.sin(turn - np.radians(55)), np.cos(turn - np.radians(55))], 1)
        t = np.full(m, 90.0)
        for _ in range(40):
            t -= np.clip(upper(o + d * t[:, None]), -6, 6) * .8
        ends = [cami_ring(cami_top(g) + down, g, up)[None] for g, down, up in ((np.radians(-front), 13, -5), (np.radians(-front), 2, 0), (np.radians(-back), 2, 0), (np.radians(-back), 13, -5))]
        p = spline(np.concatenate([*ends[:2], o + d * t[:, None], *ends[2:]]), n)
        rows.append(p + slope(upper, p) * np.maximum(.4 - upper(p), 0)[:, None])
    rows = np.array(rows)
    nrm = slope(lambda p: np.minimum(upper(p), fabric(p)), rows.reshape(-1, 3)).reshape(rows.shape)
    # Both ends slip under the edge of the fabric.
    tuck = np.where(np.minimum(np.arange(n), np.arange(n)[::-1]) == 0, 5, 0)[None, :, None]
    out, inn = rows + nrm * (np.array([1.8, 2.6, 1.8])[:, None, None] - tuck), rows - nrm * (1.5 + tuck)
    loop = np.stack([out[0], out[1], out[2], inn[2], inn[0]], 1)
    v = loop.reshape(-1, 3)
    k = loop.shape[1]
    f = [(i * k + j, i * k + (j + 1) % k, (i + 1) * k + (j + 1) % k, (i + 1) * k + j) for i in range(n - 1) for j in range(k)]
    f = np.array(f)
    if side > 0:
        v = v * [-1, 1, 1]
        f = f[:, ::-1]
    return v, f
