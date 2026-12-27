"""The head, measured from the sheet: skull, jaw, profile and ears."""
import numpy as np
from shapes import FLOOR, INK, MIDDLE, ball, join, pchip, pt, slices, slope, smooth, within

HEAD = [  # row, half width, front without nose, back
    (239, 24, 1266, 1318), (250, 48, 1243, 1345), (265, 60, 1228, 1364), (280, 66, 1221, 1376), (300, 69, 1217, 1384), (320, 69.5, 1216, 1385), (340, 68, 1217, 1381), (355, 66, 1219, 1372), (363, 65, 1219.5, 1366),
    (372, 63.2, 1219.5, 1358), (378, 61, 1219, 1352), (384, 59.5, 1218.5, 1347), (390, 57.8, 1217.6, 1340), (396, 55.8, 1217, 1333), (402, 53.7, 1217.2, 1325), (408, 50.7, 1218, 1317), (414, 46.2, 1220, 1308), (420, 40, 1223, 1300),
    (426, 30.8, 1225.6, 1289), (429, 25.2, 1226.6, 1282), (432, 19.5, 1228, 1273), (434.5, 14, 1230.5, 1261), (436.5, 9.5, 1234, 1253), (438, 5.8, 1238, 1247.5), (439, 2.5, 1241, 1245)]
HEAD = [(r, MIDDLE - w + min(INK, w / 3), MIDDLE + w - min(INK, w / 3), f + min(INK, (b - f) / 4), b - min(INK, (b - f) / 4)) for r, w, f, b in HEAD]
# How far nose and lips stand out of that, traced from the side view.
PROFILE = [(356, 0), (362, .8), (368, 2.6), (372, 5), (376, 8.7), (380, 13.9), (382, 14.4), (384, 13.6), (386, 12.3), (388, 11), (390, 9.2), (392, 7.4), (394, 6), (398, 4.4), (402, 4.1), (406, 2.9), (408, 1.3), (410, .3), (412, .9), (414, 1.3), (417, .8), (421, 0), (430, 0)]


def head(P):
    row = FLOOR - P[:, 1]
    x = np.abs(P[:, 0])
    front = P[:, 2] > 0
    bump = pchip(row, *np.array(PROFILE).T)
    width = pchip(row, [355, 372, 382, 392, 400, 420], [5, 4.6, 5, 6.6, 9.5, 9.5])
    # The eyes lie a little deeper than brow and cheeks.
    socket = 8.3 * np.exp(-((x - 36) / np.where(x < 36, 18, 11)) ** 2 - ((row - 361) / np.where(row < 361, 17, 15)) ** 2)
    q = P.copy()
    q[:, 2] -= (bump * np.exp(-(x / width) ** 2) - socket) * front
    d = slices(q, HEAD, pchip(row, [340, 352, 378, 402, 416, 430], [2.12, 2.12, 2.08, 1.72, 1.8, 2.0]))
    # Ears: flat discs tipped back like the drawing.
    a = np.radians(12)
    turn = np.array([[1, 0, 0], [0, np.cos(a), np.sin(a)], [0, -np.sin(a), np.cos(a)]])
    ear = within(P, (-90, FLOOR - 405, -50), (-45, FLOOR - 335, 5), lambda p: ball(p, pt(284, 370.5, 1314.7), (6.2, 25.5, 11.8), turn))
    return join(d, ear, 1)


def head_normals(P, field=None):
    """Normals for the outline: the face counts as one smooth egg, so nose and lips draw no stray lines."""
    n = slope(field or head, P)
    egg = (P - np.array([0, FLOOR - 352, 0])) / np.array([70, 92, 74]) ** 2
    egg /= np.linalg.norm(egg, axis=1)[:, None]
    front = (smooth(-8, 18, P[:, 2]) * (1 - smooth(424, 432, FLOOR - P[:, 1])))[:, None]
    m = n * (1 - .92 * front) + egg * .92 * front
    return m / np.maximum(np.linalg.norm(m, axis=1), 1e-9)[:, None]


def face_patch(v, f):
    """The part of the head that carries the drawn face: its own triangles, with flat front-view UVs."""
    row, n = FLOOR - v[:, 1], slope(head, np.c_[-np.abs(v[:, 0]), v[:, 1:]])
    on = (np.abs(v[:, 0]) < 66) & (row > 296) & (row < 438) & (n[:, 2] > .02) & (v[:, 2] > 5)
    f = f[on[f].all(1)]
    return f, np.stack([(v[:, 0] + 70) / 140, (v[:, 1] - (FLOOR - 440)) / 145], 1)
