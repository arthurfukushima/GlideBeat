"""The first set of clothes, measured from sheet-clothes.jpg: T-shirt, pants and sneakers. Same units as body.py.

Each piece is a closed shape plus the cuts that open it. A cut is a function that is negative where the cloth stays."""
import numpy as np
import body as B
from shapes import FAR, FLOOR, INK, MIDDLE, SIDE, across, join, outline_distance, pchip, pt, slices, smooth, spline, tube, within

row_of = lambda P: FLOOR - P[:, 1]
col_of = lambda P: SIDE - P[:, 2]          # column in the side view


def turn(P, x, side):
    """Direction seen from an upright axis, in degrees: 0 is the front, 180 the back."""
    return np.degrees(np.abs(np.arctan2(P[:, 0] - (x - MIDDLE), P[:, 2] - (SIDE - side))))


# ---------------------------------------------------------------- T-shirt
TEE = [  # row, half width, front, back
    (454, 28, 1290, 1326), (460, 34, 1283, 1330), (465, 44, 1275, 1335), (474, 56, 1265, 1340), (482, 66, 1258, 1344), (490, 74, 1251.5, 1346.5), (500, 79, 1244.5, 1348.5), (512, 83, 1236, 1350), (525, 85.5, 1225.5, 1350.5),
    (540, 85, 1212.5, 1350), (552, 84.5, 1206, 1348.5), (565, 85, 1203, 1346), (575, 84.8, 1203.3, 1344), (587, 83.5, 1205, 1342), (600, 81.3, 1208.5, 1340), (612, 79, 1211, 1338), (630, 75.5, 1212.3, 1336), (645, 75.5, 1213, 1335),
    (653, 76.5, 1213, 1334.5), (659, 81, 1213, 1335), (665, 83.3, 1212.8, 1335.5), (674, 82, 1212.2, 1336), (685, 86, 1211.2, 1337.5), (700, 91.5, 1210, 1342), (717, 97.5, 1208.6, 1350), (735, 103, 1207.8, 1355.5), (752, 107.8, 1207.5, 1359), (768, 111.5, 1207.5, 1361.5), (795, 115, 1208, 1364)]
TEE = [(r, MIDDLE - w, MIDDLE + w, f, b) for r, w, f, b in TEE]
SHOULDER_TOP = [(332, 461), (311, 464.5), (297, 467), (284, 470.3), (272, 474)]
SLEEVE_OUT = [(262, 477), (257.5, 479.5), (246, 490), (236, 507), (221, 537), (201, 572), (184, 602), (172, 624)]
SLEEVE_IN = [(292, 505), (281, 528), (272, 548), (267, 562), (262.5, 590), (260, 608), (254, 634)]
_axis = spline([(262, 497), (249, 532), (237, 566), (224, 602), (216, 624)], 12)
_mid = across(_axis, SLEEVE_OUT, SLEEVE_IN)
_s = np.linspace(0, 1, 12)
SLEEVE = np.c_[_mid[:, 0] - MIDDLE, FLOOR - _mid[:, 1], SIDE - pchip(_s, [0, .5, 1], [1314, 1316, 1319])]
SLEEVE_R = np.maximum(_mid[:, 2], 20)
SLEEVE_D = pchip(_s, [0, .15, .4, .7, 1], [33, 35, 36, 37, 39])
SLEEVE_END, SLEEVE_DOWN = pt(231, 589.5, 1318), np.array([-.507, -.862, 0])


def between(row):
    """Where sleeve and body part below the armpit."""
    return np.interp(row, [540, 556, 610, 640], [-83, -83.6, -86, -88])


def tee_body(P):
    d = slices(P, TEE, B.boxy(row_of(P)))
    c = np.array([pt(x, r + 20, s) for (x, r), s in zip(SHOULDER_TOP, (1306, 1306, 1307, 1309, 1311))])
    return join(d, within(P, *B.around(c, 45), lambda q: tube(q, c, [27, 28, 29, 30, 32], [20] * 5)), 10)


def tee_sleeve(P):
    return within(P, *B.around(SLEEVE, 60), lambda q: tube(q, SLEEVE, SLEEVE_D, SLEEVE_R))


def tee(P):
    d = join(tee_body(P), tee_sleeve(P), 6)
    row = row_of(P)
    slit = 2.1 * np.clip((row - 556) / 9, -9, 1) - np.abs(P[:, 0] - between(row))
    return np.where((row > 530) & (row < 668), np.maximum(d + INK, slit), d + INK)


def neckline(P, out=0.0):
    """out moves the line away from the neck."""
    a = turn(P, MIDDLE, 1302)
    return pchip(a, [0, 14, 33, 54, 83, 120, 150, 180], [489, 487.8, 483.3, 476.5, 466.5, 461, 459, 458.5]) + out * pchip(a, [0, 60, 100, 180], [1, .85, .72, .8]) - row_of(P)


def tee_hem(P):
    w = (P[:, 0] / 107) ** 2
    back = 1 - smooth(-30, 30, P[:, 2] - 6)
    return row_of(P) - (772 - 19.5 * w) * (1 - back) - (767.5 - 16.5 * w) * back


def sleeve_hem(P):
    """Counts in both halves."""
    q = np.c_[-np.abs(P[:, 0]), P[:, 1:]]
    row = row_of(P)
    on = (q[:, 0] < between(row)) & (row > 530) & (row < 668)
    return np.where(on, (q - SLEEVE_END) @ SLEEVE_DOWN, -40)


def armhole(P):
    """Zero on the seam that joins sleeve and body."""
    row, x = row_of(P), -np.abs(P[:, 0])
    return np.where(row < 554, x - np.interp(row, [470, 485.5, 510, 540, 556], [-95, -94, -89, -84, -83.6]), np.where((x < between(row)) & (row < 668), -30, 30))


# ---------------------------------------------------------------- pants
HIPS = [(690, 270, 430, 1224, 1337), (720, 257, 443, 1217, 1346), (740, 250, 450, 1214, 1351), (760, 243.8, 456.2, 1214.5, 1357), (780, 240, 460, 1216.5, 1360.5), (800, 237.5, 462.5, 1218, 1360), (812, 239.5, 460.5, 1220, 1355.5), (820, 245, 455, 1226, 1349), (827, 253, 447, 1240, 1338), (833, 266, 434, 1260, 1318)]
PANT_LEG = [
    (752, 262, 344, 1236, 1334), (775, 247, 347.5, 1222, 1350), (795, 238.4, 348.6, 1219, 1359.5), (815, 236.6, 347.6, 1222, 1356), (830, 236.8, 346.4, 1226, 1349), (845, 237.4, 345, 1229, 1345.5), (860, 238.3, 342.8, 1231, 1342.5), (880, 239.6, 340.5, 1234, 1340.5), (900, 242, 338.6, 1237, 1338.5),
    (920, 245, 336.8, 1240.5, 1337), (940, 248.3, 335, 1244.5, 1336), (960, 251.5, 333, 1249.5, 1335), (980, 254.2, 331.3, 1254, 1334), (1000, 255.6, 330.2, 1257, 1333.3), (1010, 255, 330.3, 1258.5, 1334), (1020, 253.2, 330.2, 1259.6, 1337), (1027, 252.8, 329.4, 1260.5, 1340), (1036, 254.6, 327.6, 1262.5, 1337.8),
    (1046, 254, 325.4, 1265, 1340.5), (1060, 251.4, 323.8, 1269, 1345), (1080, 248.3, 323, 1273.5, 1350), (1100, 247.2, 322.8, 1277.5, 1353), (1120, 248, 321.8, 1279.5, 1354), (1140, 250, 320, 1281, 1354), (1160, 251.8, 318.8, 1282.5, 1353), (1180, 253.8, 318.2, 1284.3, 1352),
    (1200, 254.4, 318.8, 1284.5, 1351), (1220, 253.4, 320.6, 1283.5, 1351), (1235, 253.6, 320.4, 1280.5, 1351.6), (1250, 254, 320.6, 1280.4, 1352), (1270, 254, 321, 1279, 1352.6), (1300, 254, 321, 1279, 1353)]


def pants(P):
    hips = within(P, (-125, FLOOR - 850, -90), (125, FLOOR - 680, 90), lambda q: slices(q, HIPS, 2.15))
    side = within(P, (-125, FLOOR - 1310, -90), (8, FLOOR - 745, 90), lambda q: slices(q, PANT_LEG, 2.1))
    d = join(hips, side, 8) + INK
    # The waistband sits inside the camisole and the shirt.
    row = row_of(P)
    return np.maximum(d, np.where(row < 746, B.fabric(P) + 3 - 12 * smooth(728, 746, row), -FAR))


def cuff(P):
    """Lowest under the middle of each leg."""
    return row_of(P) - (1267.5 - 8.5 * ((np.abs(P[:, 0]) - 62.6) / 34) ** 2)


def side_seam(P):
    """Zero on the seams down both sides of the leg."""
    return col_of(P) - pchip(row_of(P), [750, 870, 955, 1000, 1032, 1072, 1097, 1147, 1210, 1272], [1293, 1297.5, 1300, 1302.5, 1307, 1315, 1320, 1324, 1324, 1321])


# ---------------------------------------------------------------- sneakers (the left one; the right mirrors it)
PLAN = [  # column in the side view, left and right column in the front view: the edge of the sole
    (1194, 278, 291), (1195.2, 270, 299), (1198, 262.5, 305.5), (1204, 255.8, 311), (1213, 251, 315.2), (1225, 249, 317.4), (1240, 248.8, 317.6), (1257, 250.6, 316.6), (1277, 254.4, 315), (1297, 257.8, 314.4),
    (1317, 259.8, 314.6), (1333, 261.6, 314), (1343, 264.4, 311.4), (1349, 269, 307), (1352, 275, 301), (1353, 281, 295)]
_p = np.asarray(PLAN)
_c = 1194 + 159 * (1 - np.cos(np.linspace(0, np.pi, 34))) / 2
_l, _r = pchip(_c, _p[:, 0], _p[:, 1:]).T
SOLE_EDGE = np.r_[np.c_[_l - MIDDLE, SIDE - _c], np.c_[_r - MIDDLE, SIDE - _c][::-1]]
SOLE_TOP = [(1194, 1319), (1199, 1320), (1211, 1322), (1230, 1323.4), (1255, 1323.6), (1280, 1321.5), (1305, 1319.3), (1330, 1317), (1343, 1315), (1353, 1312.5)]
SOLE_LOW = [(1194, 1330), (1203, 1334.6), (1215, 1337), (1232, 1337.8), (1330, 1337.6), (1353, 1335.8)]
RIDGE = [(1194, 1320), (1197, 1314), (1201, 1309), (1207, 1305), (1217, 1302), (1230, 1300.2), (1240, 1296.4), (1255, 1286.4), (1267, 1277.4), (1280, 1269), (1292, 1262), (1304, 1258)]
ANKLE = [(1246, 267, 310, 1287, 1341), (1262, 265.5, 311, 1282, 1343.5), (1270, 264.5, 311.6, 1277.5, 1345), (1277, 263.6, 312.2, 1269, 1346.4), (1290, 262.4, 313, 1262, 1348.4), (1302, 262, 313.4, 1256, 1350.2), (1313, 262, 313.6, 1254, 1350.6), (1330, 262, 313.6, 1254, 1350.6)]
curve = lambda x, table: pchip(x, *np.asarray(table, float).T)


def sole_top(P):
    return curve(col_of(P), SOLE_TOP)


def sole(P):
    edge, row = outline_distance(P[:, [0, 2]], SOLE_EDGE) + INK, row_of(P)
    r = 4
    # Its sides leave the floor a little, as a rubber sole does.
    low = curve(col_of(P), SOLE_LOW) - 3 * smooth(-9, 0, edge)
    a, b = edge + r, np.maximum(sole_top(P) - row, row - low) + r
    return np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - r


def upper(P):
    col, row = col_of(P), row_of(P)
    l, r = pchip(np.clip(col, 1194.6, 1352), _p[:, 0], _p[:, 1:]).T
    w = np.maximum((r - l) / 2 - 2.4, 1.5)
    base = sole_top(P) + 6
    h = np.maximum(base - curve(col, RIDGE), 2)
    p = 2.6 - .7 * smooth(1236, 1262, col)
    x, y = np.abs(P[:, 0] - ((l + r) / 2 - MIDDLE)) / w, np.maximum(base - row, 0) / h
    k = (x ** p + y ** p) ** (1 / p)
    front = np.maximum.reduce([(k - 1) * np.minimum(h, w), row - base, 1197.4 - col, col - 1304])
    back = within(P, (-105, 2, -75), (-20, FLOOR - 1240, 45), lambda q: slices(q, ANKLE, 2.35))
    return np.maximum(join(front, back, 7) + INK, row - base)


def shoe_opening(P, down=0.0):
    a = turn(P, 287.5, 1316)
    return pchip(a, [0, 22, 36, 53, 72, 90, 110, 130, 155, 180], [1262, 1263.5, 1269, 1279.5, 1285.5, 1287.5, 1287, 1284, 1277.5, 1275.5]) + down - row_of(P)


def toe_cap(P):
    """Negative in front of the cap's edge."""
    return col_of(P) - (1231 + (row_of(P) - 1301) * .22)


# Laces: points in the front view of the left shoe. The bow stands off the shoe a little.
LACES = [
    [(267.3, 1298.6), (275, 1296.4), (283.6, 1295.6), (292, 1296.4), (300, 1298.6)],
    [(271, 1294.4), (284, 1290.4), (297.6, 1286.8)], [(298, 1294), (285, 1290.4), (271, 1286.4)],
    [(271.8, 1286.6), (285, 1283.4), (296.8, 1280.6)], [(298.4, 1286.8), (285.6, 1283.4), (273.6, 1280.6)],
    [(275.4, 1280.4), (286, 1277), (295, 1274)], [(296, 1280.2), (286.4, 1277), (276.6, 1274.4)],
]
KNOT = (286.6, 1271)
BOW = [
    [KNOT, (279, 1271), (271, 1272.6), (266, 1275.6), (267, 1280.2), (272.4, 1278.4), (279, 1274), KNOT],
    [KNOT, (294.5, 1271), (302.5, 1272), (307, 1275.6), (305.4, 1280.4), (300, 1278.4), (293.6, 1274), KNOT],
    [KNOT, (280, 1274.4), (273.4, 1280), (266.6, 1289)], [KNOT, (293, 1274), (299.4, 1279.8), (305, 1289.6)],
]
