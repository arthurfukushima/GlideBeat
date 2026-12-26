"""The sports top of sheet-athletic.jpg, and what only a short top shows: the skin of her waist, and an upper edge for what she wears below it.
Same units as body.py. The top is a closed shape with cuts, like the T-shirt; the black layer is the same shape a little further in, with wider cuts."""
import numpy as np
import body as B
from clothes import col_of, row_of, turn
from shapes import FLOOR, INK, MIDDLE, SIDE, _ellipse, crossing, even, facing, join, pchip, settle, slices, slope, smooth, within

table = lambda rows: [(r, MIDDLE - w, MIDDLE + w, f, b) for r, w, f, b in rows]
TOP = table([  # row, half width, front, back
    (505, 67, 1240, 1348.5), (520, 70.5, 1227.5, 1350.5), (530, 73.5, 1218.5, 1350.5), (540, 78, 1210, 1349.5), (550, 82, 1203.4, 1348), (560, 84.4, 1199, 1346.5), (570, 85.6, 1197.2, 1345), (580, 85.4, 1197.8, 1343), (590, 83.6, 1200.6, 1341),
    (600, 80.6, 1204.8, 1339), (608, 78, 1208, 1337.6), (620, 75.6, 1210, 1335.6), (640, 74, 1210.6, 1334), (652, 73.6, 1211, 1333.6), (662, 73.8, 1211.4, 1334), (680, 76, 1212, 1336)])
UNDER = 1.5         # how much further in the black layer is
ON_SKIN = 2.8       # how far it stands off her shoulders


def cloth(P):
    """The white layer without its openings. On her shoulders it follows her skin."""
    row = row_of(P)
    d = within(P, (-125, FLOOR - 700, -95), (125, FLOOR - 490, 110), lambda q: slices(q, TOP, B.boxy(row_of(q)))) + INK
    on = np.maximum.reduce([B.upper(P) - ON_SKIN, row - 556, -90 - P[:, 0], 440 - row])
    return join(d, on, 6)


def neckline(P, black=False):
    a, row, x, front = turn(P, MIDDLE, 1302), row_of(P), np.abs(P[:, 0]), col_of(P) < 1302
    low = pchip(a, [0, 9, 17, 29, 39.6, 54, 75, 94, 118, 132, 144, 160, 180], [537.5, 535, 527.5, 515, 500, 480, 466.5, 462, 466, 480, 497, 508, 512]) - row
    # On her shoulders it keeps off her neck.
    beside = np.where(front, pchip(row, [455, 463, 472, 485, 500, 512], [41, 42.5, 44, 45, 42.5, 36]), pchip(row, [455, 463, 472, 480, 490, 497], [41, 42.5, 40.5, 35.5, 30, 25.5])) - x
    c = -join(-low, np.maximum(-beside, row - np.where(front, 505, 494)), 5)
    # The black shows in front and at the back; beside her neck the white covers it.
    return np.maximum(pchip(a, [0, 9, 17, 29, 38, 46, 122, 132, 144, 160, 180], [521.5, 520.5, 516.5, 507.5, 500.5, 494, 470, 479, 490.5, 500, 503.5]) - row, c + 1.5 - 60 * (1 - smooth(37, 43, a) * smooth(131, 125, a))) if black else c


def armhole(P, black=False):
    """In front and below an oval seen from the side, behind and over the shoulder a line in the front view."""
    x, row, col = np.abs(P[:, 0]), row_of(P), col_of(P)
    over = np.maximum(pchip(row, [460, 480, 500, 520, 540], [69, 69, 69.5, 73, 79]) - x, row - 540)
    front = join(np.maximum(_ellipse(col - 1308, row - 525, 38, 57), 56 - x), over, 7)
    back = pchip(row, [460, 480, 500, 520, 540, 555, 568, 577, 582, 584, 586], [69, 69, 67, 64.5, 63, 64, 67, 71.5, 75, 80, 92]) - x
    k = smooth(1302, 1314, col)
    c = -(front * (1 - k) + back * k)
    return c - pchip(row, [500, 515, 535, 560, 582], [-1.5, 2.5, 5, 8.5, 13]) if black else c


def fold(P):
    """The skin between her back and the back of her arm, where the two nearly touch: how far a place is inside of it, seen from behind."""
    x, row = np.abs(P[:, 0]), row_of(P)
    behind = pchip(row, [530, 540, 550, 560, 570], [-24.8, -26.5, -21.5, -14.5, -12]) - .5 * (x - 66) - P[:, 2]   # in front of it is the skin of her armpit
    beside = pchip(row, [514, 520, 530, 540, 552, 563, 573, 580], [82, 86, 91, 93, 94, 94, 93, 91]) - x
    return np.where(behind > -1, np.minimum.reduce([x - 58, beside, row - 513, 1.5 * (571 - row)]), -1)


def behind(p, into, field, cloth, skin):
    """New skin for that place, for a top whose edge runs right through it: from under the edge (points and the way to the cloth) to the back of the arm.
    It moves like the cloth on one side and like the arm on the other. Points, faces, normals, weights."""
    on = (p[:, 2] < 0) & (row_of(p) > 503) & (row_of(p) < 566)
    at = np.roll(np.arange(len(p)), -np.flatnonzero(on & ~np.roll(on, 1))[0])[:on.sum()]
    p, into = p[at], into[at]
    if p[0, 1] < p[-1, 1]:
        p, into = p[::-1], into[::-1]
    arm = lambda q: B.shifted(B.arm(q * [-1, 1, 1])) + .4   # a little inside of her own skin, which goes on over it
    m = len(p)
    ends = np.array([(76, 505, -53), (92, 515, -54), (100, 526, -54), (104, 536, -52), (105, 546, -50), (104, 555, -47), (102, 565, -44), (99, 572, -40), (91, 574, -28)], float)
    ends = np.stack([np.interp(np.linspace(0, 1, m), np.linspace(0, 1, len(ends)), c) for c in ends.T], 1) * [1, -1, 1] + [0, FLOOR, 0]
    n = slope(field, p)
    # Its last row closes it from below, up to the skin in front.
    p, into, n, ends, m = np.r_[p, p[-1:] + [1, 1, 8]], np.r_[into, into[-1:]], np.r_[n, n[-1:]], np.r_[ends, ends[-1:] + [1, 1, 12]], m + 1
    ends = settle(arm, ends, 6)
    start = p - n * 1.2
    a, b, c = cloth(p), skin(ends), np.linspace([.5, 0, -.87], [.9, -.15, -.4], m)
    v, w, nr = [p + into * 4 - n * 1.8, start], [a, a], [c, c]
    # Between the two it is straight: a bend there would hang down from a raised arm.
    for u in (.4, .55, .7, .85, 1):
        q = settle(arm, start + (ends - start) * u, 6)
        v.append(q)
        w.append(b)
        nr.append(slope(arm, q))
    v, w, n = map(np.concatenate, (v, w, nr))
    n /= np.linalg.norm(n, axis=1)[:, None]
    i, j = np.meshgrid(np.arange(len(v) // m - 1), np.arange(m - 1), indexing='ij')
    f = np.stack([i * m + j, (i + 1) * m + j, (i + 1) * m + j + 1, i * m + j + 1], -1).reshape(-1, 4)
    return v, f, n, w


def white_hem(P):
    return row_of(P) - 642.5


def hem(P):
    return row_of(P) - 659.5 - 1.2 * np.cos(np.radians(turn(P, MIDDLE, 1272)))


def lying(ring, field, cut, step):
    """An edge as evenly spaced points on the surface, and the way from it to the cloth."""
    closed = np.allclose(ring[0], ring[-1])
    p = crossing(field, cut, even(ring, step)[:len(ring) and (-1 if closed else None)])
    n, d = slope(field, p), -slope(cut, p)
    d -= n * (d * n).sum(1)[:, None]
    return p, d / np.linalg.norm(d, axis=1)[:, None]


def black(p, into, white, field):
    """The black layer from its edge to a little under the white one."""
    wide = np.zeros(len(p))
    for _ in range(12):   # until it is 4 units past the edge of the white
        q = settle(field, p + into * wide[:, None], 4)
        wide = np.clip(wide + 4 + white(q), 5, 30)
    return wide


# ---------------------------------------------------------------- the skin of her waist
WAIST = table([
    (630, 70, 1215.6, 1331), (640, 69, 1215.6, 1329.8), (652, 68.8, 1215.4, 1328.6), (660, 69.4, 1215.2, 1328.8), (670, 71, 1215.2, 1330.4), (680, 74, 1215.2, 1333), (690, 78.6, 1215, 1335.6), (700, 83.4, 1214.2, 1338.4), (710, 87.4, 1213.2, 1341.2),
    (720, 91.2, 1212.4, 1344), (730, 94.8, 1212.2, 1347), (745, 98, 1213, 1350)])
COLUMNS = 40


def waist(P):
    return slices(P, WAIST, 2.1) + INK


def ring(rows, inset, columns=COLUMNS, field=waist, table=WAIST):
    """Rings of points round her at rows that can depend on the angle. inset: how far inside the surface each lies."""
    a = np.linspace(-np.pi, np.pi, columns, endpoint=False)
    v = []
    for row, deep in zip(rows, inset):
        r = row(a) if callable(row) else np.full(columns, float(row))
        p = B.ring(table, r, a, -INK - deep, 2.1)
        v.append(p)
    v = np.concatenate(v)
    i, j = np.meshgrid(np.arange(len(rows) - 1), np.arange(columns), indexing='ij')
    f = np.stack([i * columns + j, (i + 1) * columns + j, (i + 1) * columns + (j + 1) % columns, i * columns + (j + 1) % columns], -1).reshape(-1, 4)
    return v, f


def skin():
    """Under the top and below the waistband it steps back, so it can't come through them."""
    v, f = ring([638, 654, 664, 675, 687, 700, 716, 735], [2.5, 0, 0, 0, 0, 0, 0, 1.5])
    n = slope(waist, v)
    return v, facing(v, f, n), n


NAVEL = [(349.2, 691.6), (346.6, 695.6), (346.4, 701.4), (348.8, 707), (351, 702.6), (350.6, 695.8)]
NAVEL_LINE = [(349.6, 692), (351.2, 696), (351.4, 701.4), (349.2, 707)]


# ---------------------------------------------------------------- the upper edge of what she wears below it
BAND = table([(696, 85.4, 1212, 1340), (704, 88.4, 1210.8, 1342.4), (712, 91.4, 1210, 1344.8), (722, 95.2, 1209.8, 1347.8), (732, 98.8, 1210.4, 1350.6), (742, 101.6, 1212, 1353)])
edge_row = lambda front, side, back: lambda a: pchip(np.degrees(np.abs(a)), [0, 30, 60, 90, 120, 150, 180], [front, front - .12 * (front - side), front - .5 * (front - side), side, back + .5 * (side - back), back + .12 * (side - back), back])


def band(edge, below, deep, turn_in=1.6):
    """A waistband from its edge down to where the piece's own cloth begins (row `deep`), whose surface `below` it runs into.
    Points, faces, normals, tones (0 its colour, 2 shade, 3 contour), ink."""
    off = lambda by: lambda a: edge(a) + by
    rows = [off(15), off(.4), off(-.5), off(1.3), off(1.3), off(12)]
    v, f = ring(rows, [3.6, 2.6, turn_in * .5, 0, 0, 0], table=BAND)
    n = slope(lambda P: slices(P, BAND, 2.1) + INK, v)
    a = np.linspace(-np.pi, np.pi, COLUMNS, endpoint=False)
    # Down to the piece itself.
    low = []
    for row, share in ((deep - 11, .5), (deep, 1)):
        p = B.ring(BAND, np.full(COLUMNS, float(min(row, BAND[-1][0]))), a, -INK, 2.1)
        p[:, 1] = FLOOR - row
        q = p.copy()
        for _ in range(8):   # straight in or out, so the ring stays level
            s = slope(below, q) * [1, 0, 1]
            q = q - s * (np.clip(below(q), -3, 3) / np.maximum((s ** 2).sum(1), .3))[:, None]
        low.append(p * (1 - share) + (q - slope(below, q) * 2) * share)   # its end is under the cloth
    m = len(rows)
    v = np.r_[v, *low]
    n = np.r_[n, slope(lambda P: slices(P, BAND, 2.1) + INK, low[0]), slope(below, low[1])]
    n[(m - 2) * COLUMNS:, 1] = np.maximum(n[(m - 2) * COLUMNS:, 1], 0)   # no hard shadow where it goes in
    n /= np.linalg.norm(n, axis=1)[:, None]
    i, j = np.meshgrid(np.arange(m - 1, m + 1), np.arange(COLUMNS), indexing='ij')
    f = np.r_[f, np.stack([i * COLUMNS + j, (i + 1) * COLUMNS + j, (i + 1) * COLUMNS + (j + 1) % COLUMNS, i * COLUMNS + (j + 1) % COLUMNS], -1).reshape(-1, 4)]
    f = f[(f[:, 0] // COLUMNS) != 3]   # the two rings in the same place only part the tones
    n[:COLUMNS] *= -1
    n[COLUMNS:2 * COLUMNS] = [0, 1, 0]
    tone = np.repeat([2, 2, 3, 3, 0, 0, 0, 0], COLUMNS)
    line = np.repeat([0, 0, 0, 1, 1, 1, 1, .2], COLUMNS).astype(float)
    return v, facing(v, f, slope(lambda P: slices(P, BAND, 2.1), v) * np.where(np.arange(len(v)) < COLUMNS, -1, 1)[:, None]), n, tone, line
