"""Shape tools for the dancer model. Everything works in sheet units: one unit is one pixel of the
2576-pixel-wide sheet. x = right of the body's middle, y = up from the floor, z = towards the viewer."""
import numpy as np

FLOOR, MIDDLE, SIDE = 1338.0, 350.0, 1290.0   # sheet rows/columns that are zero in the model
SCALE = 1.6 / 1112                            # metres per sheet pixel: she is 1.6 m tall


def pt(x, row, side):
    """A point from its column in the front view, its row, and its column in the side view."""
    return np.array([x - MIDDLE, FLOOR - row, SIDE - side], float)


def pchip(x, xs, ys):
    """Smooth interpolation that never overshoots the measured values."""
    xs, ys = np.asarray(xs, float), np.asarray(ys, float)
    if ys.ndim == 2:
        return np.stack([pchip(x, xs, c) for c in ys.T], -1)
    h, d = np.diff(xs), np.diff(ys) / np.diff(xs)
    m = np.zeros(len(xs))
    m[0], m[-1] = d[0], d[-1]
    same = d[:-1] * d[1:] > 0
    w1, w2 = 2 * h[1:] + h[:-1], h[1:] + 2 * h[:-1]
    with np.errstate(divide='ignore', invalid='ignore'):
        m[1:-1] = np.where(same, (w1 + w2) / (w1 / d[:-1] + w2 / d[1:]), 0)
    x = np.clip(x, xs[0], xs[-1])
    i = np.clip(np.searchsorted(xs, x, side='right') - 1, 0, len(h) - 1)
    t = (x - xs[i]) / h[i]
    return ((1 + 2 * t) * (1 - t) ** 2 * ys[i] + t * (1 - t) ** 2 * h[i] * m[i]
            + t * t * (3 - 2 * t) * ys[i + 1] + t * t * (t - 1) * h[i] * m[i + 1])


def spline(points, n):
    """A smooth curve (centripetal-like, by chord length) through points, resampled evenly."""
    p = np.asarray(points, float)
    s = np.r_[0, np.cumsum(np.maximum(np.linalg.norm(np.diff(p, axis=0), axis=1), 1e-6) ** 0.5)]
    m = np.gradient(p, s, axis=0) if len(p) > 2 else np.repeat((p[1:] - p[:1]) / s[1], 2, 0)
    u = np.linspace(0, s[-1], n)
    i = np.clip(np.searchsorted(s, u, side='right') - 1, 0, len(s) - 2)
    h = (s[i + 1] - s[i])[:, None]
    t = ((u - s[i])[:, None]) / h
    return ((1 + 2 * t) * (1 - t) ** 2 * p[i] + t * (1 - t) ** 2 * h * m[i]
            + t * t * (3 - 2 * t) * p[i + 1] + t * t * (t - 1) * h * m[i + 1])


INK = 1.25   # the tables follow the middle of the drawn lines; the model ends at their inner edge
FAR = 60.0


def within(P, lo, hi, f):
    """Evaluates f only inside a box, to save time."""
    out = np.full(len(P), FAR)
    m = ((P > lo) & (P < hi)).all(1)
    if m.any():
        out[m] = f(P[m])
    return out


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- distance fields

def join(a, b, k):
    """Union of two shapes with a soft seam about k wide."""
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * h * k / 6


def carve(a, b, k):
    return -join(-a, b, k)


def _ellipse(dx, dy, a, b):
    k0 = np.hypot(dx / a, dy / b)
    k1 = np.hypot(dx / a ** 2, dy / b ** 2)
    return np.where(k0 < 1e-6, -np.minimum(a, b), k0 * (k0 - 1) / np.maximum(k1, 1e-9))


def slices(P, table, power=2.0):
    """A body given by horizontal slices. Table rows: sheet row, left and right column in the front view,
    front and back column in the side view. The outline in both views is exactly the table's."""
    t = np.asarray(table, float)
    row = FLOOR - P[:, 1]
    xl, xr, sf, sb = pchip(row, t[:, 0], t[:, 1:]).T
    cx, a = (xl + xr) / 2 - MIDDLE, (xr - xl) / 2
    cz, b = SIDE - (sf + sb) / 2, (sb - sf) / 2
    dx, dz = P[:, 0] - cx, P[:, 2] - cz
    if not np.isscalar(power) or power != 2:
        k = ((np.abs(dx) / a) ** power + (np.abs(dz) / b) ** power) ** (1 / power)
        k2 = np.maximum(np.hypot(dx / a, dz / b), 1e-9)
        dx, dz = dx * k / k2, dz * k / k2
    d = _ellipse(dx, dz, a, b)
    e = np.maximum(t[0, 0] - row, row - t[-1, 0])
    return np.hypot(np.maximum(d, 0), np.maximum(e, 0)) + np.minimum(np.maximum(d, e), 0)


def tube(P, centres, ru, rv=None, u=(0, 0, 1)):
    """A tube along a polyline with round ends. ru is its radius along u, rv across it."""
    c, ru = np.asarray(centres, float), np.asarray(ru, float)
    rv = ru if rv is None else np.asarray(rv, float)
    best = np.full(len(P), 1e9)
    for i in range(len(c) - 1):
        ab = c[i + 1] - c[i]
        L = np.linalg.norm(ab)
        w = ab / L
        uu = np.asarray(u, float) - np.dot(u, w) * w
        uu /= np.linalg.norm(uu)
        vv = np.cross(w, uu)
        t = np.clip((P - c[i]) @ w / L, 0, 1)
        q = P - c[i] - t[:, None] * ab
        a, b = ru[i] + (ru[i + 1] - ru[i]) * t, rv[i] + (rv[i + 1] - rv[i]) * t
        r = np.minimum(a, b)
        x, y, z = q @ uu / a, q @ vv / b, q @ w / r
        k0 = np.sqrt(x * x + y * y + z * z)
        k1 = np.sqrt((x / a) ** 2 + (y / b) ** 2 + (z / r) ** 2)
        best = np.minimum(best, np.where(k0 < 1e-6, -r, k0 * (k0 - 1) / np.maximum(k1, 1e-9)))
    return best


def ball(P, c, r, turn=None):
    q = P - np.asarray(c, float)
    if turn is not None:
        q = q @ turn
    r = np.asarray(r, float)
    k0, k1 = np.linalg.norm(q / r, axis=1), np.linalg.norm(q / r ** 2, axis=1)
    return np.where(k0 < 1e-6, -r.min(), k0 * (k0 - 1) / np.maximum(k1, 1e-9))


def surface(field, lo, hi, step, mirror=False):
    """Turns a distance field into an even mesh of quads (surface nets), then settles it on the true surface.
    With mirror, the field is only sampled for x <= 0 and the other half is its reflection."""
    lo, hi = np.asarray(lo, float), np.asarray(hi, float)
    if mirror:
        n0 = int(np.ceil(-lo[0] / step))
        half = -(np.arange(n0, -1, -1)) * step
        xs = half
    else:
        xs = np.arange(lo[0], hi[0] + step, step)
    ys, zs = np.arange(lo[1], hi[1] + step, step), np.arange(lo[2], hi[2] + step, step)
    # Only blocks near the surface are sampled finely; the rest just need to know which side they are on.
    size, b = (len(xs), len(ys), len(zs)), 4
    mid = [s[np.minimum(np.arange(0, len(s), b) + b // 2, len(s) - 1)] for s in (xs, ys, zs)]
    rough = field(np.stack(np.meshgrid(*mid, indexing='ij'), -1).reshape(-1, 3)).reshape([len(m) for m in mid])
    g = np.repeat(np.repeat(np.repeat(rough, b, 0), b, 1), b, 2)[:size[0], :size[1], :size[2]].astype(np.float32)
    near = np.argwhere(np.abs(g) < b * step * 2)
    for part in np.array_split(near, len(near) // 60000 + 1):
        i, j, k = part.T
        g[i, j, k] = field(np.stack([xs[i], ys[j], zs[k]], 1))
    if mirror:
        g = np.concatenate([g, g[-2::-1]], 0)
        xs = np.r_[xs, -xs[-2::-1]]
    inside = g < 0
    shape = np.array(g.shape) - 1
    total, count = np.zeros((*shape, 3), np.float32), np.zeros(shape, np.int16)
    quads = []
    cell = lambda i, j, k: (i * shape[1] + j) * shape[2] + k
    for ax in range(3):
        sl = [slice(None)] * 3
        sl[ax] = slice(0, -1)
        sh = [slice(None)] * 3
        sh[ax] = slice(1, None)
        a, b = g[tuple(sl)], g[tuple(sh)]
        idx = np.argwhere(inside[tuple(sl)] != inside[tuple(sh)])
        va, vb = a[tuple(idx.T)], b[tuple(idx.T)]
        p = idx.astype(np.float32)
        p[:, ax] += va / (va - vb)
        o1, o2 = [(1, 2), (2, 0), (0, 1)][ax]
        ring = []
        ok = np.ones(len(idx), bool)
        for d1, d2 in ((0, 0), (-1, 0), (-1, -1), (0, -1)):
            c = idx.copy()
            c[:, o1] += d1
            c[:, o2] += d2
            good = ((c >= 0) & (c < shape)).all(1)
            ok &= good
            np.add.at(total, tuple(c[good].T), p[good])
            np.add.at(count, tuple(c[good].T), 1)
            ring.append(cell(*c.T))
        q = np.stack(ring, 1)
        flip = va > 0
        q[flip] = q[flip][:, ::-1]
        quads.append(q[ok])
    quads = np.concatenate(quads)
    used, faces = np.unique(quads, return_inverse=True)
    faces = faces.reshape(-1, 4)
    v = total.reshape(-1, 3)[used] / count.reshape(-1)[used][:, None]
    v = np.stack([np.interp(v[:, i], np.arange(len(s)), s) for i, s in enumerate((xs, ys, zs))], 1)
    sided = (lambda P: field(np.c_[-np.abs(P[:, :1]), P[:, 1:]])) if mirror else field
    return settle(sided, v, 3), faces


def steepness(field, P, e=0.4):
    return np.stack([field(P + d) - field(P - d) for d in np.eye(3) * e], 1) / (2 * e)


def slope(field, P, e=0.4):
    n = steepness(field, P, e)
    return n / np.maximum(np.linalg.norm(n, axis=1), 1e-9)[:, None]


def settle(field, P, steps=2):
    for _ in range(steps):
        n = steepness(field, P)
        size = np.maximum(np.linalg.norm(n, axis=1), .3)
        P = P - (np.clip(field(P) / size, -2, 2) / size)[:, None] * n
    return P


def crossing(field, cut, p):
    """Points moved to where two surfaces meet."""
    for _ in range(5):
        p = settle(field, settle(cut, p, 1), 1)
    return p


def across(axis, outer, inner):
    """Middle and half width of a limb at each point of its axis, from its two outlines in the front view."""
    axis = np.asarray(axis, float)
    d = np.gradient(axis, axis=0)
    out = []
    for c, w in zip(axis, d):
        n = np.array([-w[1], w[0]]) / np.linalg.norm(w)
        hit = []
        for line in (outer, inner):
            line = np.asarray(line, float)
            a, b = line[:-1] - c, line[1:] - c
            along_a, along_b = a @ w, b @ w
            k = np.where(along_a * along_b <= 0)[0]
            if not len(k):
                k = [np.argmin(np.minimum(abs(along_a), abs(along_b)))]
            best = min(((a[i] + (b[i] - a[i]) * (along_a[i] / (along_a[i] - along_b[i] + 1e-12))) @ n for i in k), key=abs)
            hit.append(best)
        out.append((*(c + n * (hit[0] + hit[1]) / 2), abs(hit[0] - hit[1]) / 2))
    return np.array(out)


# ---------------------------------------------------------------- bands and frames

def facing(v, f, n):
    """Faces turned to where their normals point."""
    turned = (np.cross(v[f[:, 2]] - v[f[:, 0]], v[f[:, 3]] - v[f[:, 1]]) * n[f].sum(1)).sum(1) < 0
    f[turned] = f[turned][:, ::-1]
    return f


def rim(field, p, into, rows, closed):
    """Rows of points along an edge on a surface, such as its dark line and its inner side. into: the way to the cloth.
    rows: how far that way (a number or one for each point), how high above the surface, how much the normal leans out over the edge (-1: it is inside), what the points are, ink. None between two rows leaves a gap.
    Gives points, faces, normals, what each point is, ink."""
    n = len(p)
    v, nr, tone, ink, faces = [], [], [], [], []
    for i, row in enumerate(rows):
        if row is None:
            continue
        far, high, lean, kind, line = row
        q = p
        for part in (.5, .5):
            q = settle(field, q + into * (part * np.broadcast_to(far, n))[:, None], 3)
        s = slope(field, q)
        v.append(q + s * high)
        s = -s if lean == -1 else s - into * lean
        nr.append(s / np.linalg.norm(s, axis=1)[:, None])
        tone.append(np.full(n, kind))
        ink.append(np.full(n, line))
        if i and rows[i - 1] is not None:
            j = len(v) - 1
            faces += [((j - 1) * n + k, (j - 1) * n + (k + 1) % n, j * n + (k + 1) % n, j * n + k) for k in range(n if closed else n - 1)]
    v, nr = np.concatenate(v), np.concatenate(nr)
    return v, facing(v, np.array(faces), nr), nr, np.concatenate(tone), np.concatenate(ink)


def strip(field, a, b, thick=2.5, low=.3, middle=1, closed=False, bevel=(1.4, 1.4), tip=False):
    """A band between two edges on a surface, with a dark bevel on both sides. thick, low: how far its upper side (at each edge) and the foot of its bevel are above it.
    tip: the band ends with a bevel too.
    Gives points, faces, normals, what each point is (0 its colour, 3 contour), ink."""
    n = len(a)
    a, b = settle(field, a, 4), settle(field, b, 4)
    side = b - a
    side /= np.linalg.norm(side, axis=1)[:, None]
    column = lambda x: np.reshape(x, (-1, 1)) if np.ndim(x) < 2 else np.asarray(x)
    thick, low = np.broadcast_to(column(thick), (n, 2)), np.broadcast_to(column(low), (n, 1))
    v, nr, tone, ink, faces = [], [], [], [], []

    def row(p, up, tilt, kind, line=1):
        q = slope(field, p)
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
        join_rows(row(settle(field, p + s * wide, 2), low, s * .6, 3, 0), row(p, up, s * .25, 3))
    last = row(a, thick[:, :1], -side * .25, 0)
    for u in np.linspace(0, 1, middle + 2)[1:]:
        now = row(settle(field, a + (b - a) * u, 3) if u < 1 else b, thick[:, :1] * (1 - u) + thick[:, 1:] * u + (.4 if u < 1 else 0), side * .25 * (u == 1), 0)
        join_rows(last, now)
        last = now
    if tip:
        ends = [k * n + n - 1 for k in (1, 3)]   # the dark edges on top
        d = (a[-1] + b[-1] - a[-2] - b[-2]) / 2
        d /= np.linalg.norm(d)
        foot = settle(field, np.array([a[-1], b[-1]]) + d * bevel[0], 3)
        q = slope(field, foot)
        v.append(foot + q * low[-1:])
        q = q + d * .6
        nr.append(q / np.linalg.norm(q, axis=1)[:, None])
        tone.append(np.full(2, 3))
        ink.append(np.zeros(2))
        k = n * (len(v) - 1)
        faces.append((ends[0], ends[1], k + 1, k))
    v, nr = np.concatenate(v), np.concatenate(nr)
    return v, facing(v, np.array(faces), nr), nr, np.concatenate(tone), np.concatenate(ink)


def frame(at, x, y, half, stroke, corner, up=2.4, low=-1.5, rim=1.5, m=3, inside=True):
    """A flat frame such as a buckle, or a plate without a hole (stroke 0): its middle, the ways across and up it, half its size, and heights above its middle.
    Gives points, faces, normals, what each point is (0 its colour, 3 contour), ink."""
    x, y = (np.asarray(q, float) / np.linalg.norm(q) for q in (x, y))
    out = np.cross(x, y)
    a = np.radians(np.linspace(0, 90, m))

    def loop(less):
        w, h = half[0] - less, half[1] - less
        r = min(max(corner - less, .4), w, h)
        q = np.stack([w - r + r * np.cos(a), h - r + r * np.sin(a)], 1)
        return np.concatenate([q, (q * [-1, 1])[::-1], -q, (q * [1, -1])[::-1]])

    rows = [(-rim, low, 1, 3, 0), (0, up - .4, 1, 3, 1), (0, up - .4, 1, 0, 1)]   # inset, height, which way it faces, tone, ink
    if stroke:
        rows += [(stroke, up, 0, 0, 0), (stroke, up, 0, 3, 0)] + ([(stroke + 1.2, low, 0, 3, 0)] if inside else [])
    v, n, tone, ink = [], [], [], []
    for less, height, way, kind, line in rows:
        q = loop(less)
        s = q / np.linalg.norm(q, axis=1)[:, None]
        v.append(at + q[:, :1] * x + q[:, 1:] * y + out * height)
        d = out + (s[:, :1] * x + s[:, 1:] * y) * way * .8
        n.append(d / np.linalg.norm(d, axis=1)[:, None])
        tone.append(np.full(len(q), kind))
        ink.append(np.full(len(q), line))
    k = len(v[0])
    f = [(i * k + j, i * k + (j + 1) % k, (i + 1) * k + (j + 1) % k, (i + 1) * k + j) for i in range(len(rows) - 1) if i not in (1, 3) for j in range(k)]
    if not stroke:
        f += [(2 * k + j, 2 * k + j + 1, 3 * k - 2 - j, 3 * k - 1 - j) for j in range(k // 2 - 1)]
    v, n = np.concatenate(v), np.concatenate(n)
    return v, facing(v, np.array(f), n), n, np.concatenate(tone), np.concatenate(ink)


# ---------------------------------------------------------------- cutting meshes

def outline_distance(P, loop):
    """Distance of 2D points from a closed outline, negative inside."""
    a = np.asarray(loop, float)
    b = np.roll(a, -1, 0)
    best, inside = np.full(len(P), 1e18), np.zeros(len(P), bool)
    for p, q in zip(a, b):
        e = q - p
        t = np.clip(((P - p) @ e) / max(e @ e, 1e-12), 0, 1)
        d = P - p - t[:, None] * e
        best = np.minimum(best, (d * d).sum(1))
        if p[1] != q[1]:
            inside ^= ((p[1] > P[:, 1]) != (q[1] > P[:, 1])) & (P[:, 0] < (q[0] - p[0]) * (P[:, 1] - p[1]) / (q[1] - p[1]) + p[0])
    return np.where(inside, -1, 1) * np.sqrt(best)


def trim(v, f, c):
    """Cuts a mesh along c = 0 and keeps the side where c is negative. Also says which points lie on the cut."""
    c = np.where(np.abs(c) < .15, 0, c)
    s = np.sign(c)
    keep = f[(s[f] <= 0).all(1) & (s[f] < 0).any(1)]
    points, faces, made = [], [], {}

    def crossing(a, b):
        a, b = min(a, b), max(a, b)
        if (a, b) not in made:
            made[a, b] = len(v) + len(points)
            points.append(v[a] + (v[b] - v[a]) * c[a] / (c[a] - c[b]))
        return made[a, b]

    for tri in f[(s[f] > 0).any(1) & (s[f] < 0).any(1)].tolist():
        out = []
        for a, b in zip(tri, tri[1:] + tri[:1]):
            if s[a] <= 0:
                out.append(a)
            if s[a] * s[b] < 0:
                out.append(crossing(a, b))
        faces += [(out[0], out[i], out[i + 1]) for i in range(1, len(out) - 1)]
    v = np.r_[v, np.array(points).reshape(-1, v.shape[1])]
    return v, np.r_[keep, np.array(faces, int).reshape(-1, 3)], np.r_[c == 0, np.ones(len(points), bool)]


def parted(v, f, c, *more):
    """Divides triangles along c = 0 and keeps both sides. more: what else belongs to the points."""
    k = len(v)
    together = np.concatenate([v, *more], 1)
    both = [trim(together, f, s * c)[:2] for s in (1, -1)]
    # Each side comes with its own points on the line, in the same places.
    out = np.r_[both[0][0], both[1][0][k:]]
    f = np.r_[both[0][1], np.where(both[1][1] < k, both[1][1], both[1][1] + len(both[0][0]) - k)]
    parts = np.split(out, np.cumsum([3, *(m.shape[1] for m in more)])[:-1], 1)
    return parts[0], f, *parts[1:]


def largest(f):
    """The triangles of the largest piece of a mesh. Cuts can leave crumbs in creases."""
    group = np.arange(f.max() + 1)
    while True:
        low = group[f].min(1)
        new = group.copy()
        for i in range(3):
            np.minimum.at(new, f[:, i], low)
        new = new[new]
        if (new == group).all():
            break
        group = new
    g = group[f[:, 0]]
    return f[g == np.bincount(g).argmax()]


def edges_on(f, on):
    """The open edge of a mesh along a cut, as lists of points in order. Closed rings repeat their first point."""
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    _, first, count = np.unique(np.sort(e, 1), axis=0, return_index=True, return_counts=True)
    e = e[first[count == 1]]
    after = {a: b for a, b in e[on[e].all(1)].tolist()}
    out = []
    while after:
        starts = set(after) - set(after.values())
        a = next(iter(starts or after))
        line = [a]
        while line[-1] in after:
            line.append(after.pop(line[-1]))
        if len(line) > 3:
            out.append(line)
    return out


def even(p, step):
    """Points along a line at equal distances."""
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    u = np.linspace(0, s[-1], max(4, int(round(s[-1] / step)) + 1))
    return np.stack([np.interp(u, s, c) for c in p.T], 1)
