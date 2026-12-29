"""Skeleton and skin weights. Weights are worked out from positions alone, so skin and the cloth over it move together."""
import re
import numpy as np
import body as B
import dress
import hair as H
import hairstyles
import shorts as sportswear
from shapes import FLOOR, SIDE, pt, slices, smooth, tube

mirror = lambda p: np.asarray(p) * [-1, 1, 1]
row_y = lambda r: FLOOR - r
CHAINS = H.ROUND
CHAIN_ROWS = [385, 435, 485, 535, 585]
LOCK_ROWS = [335, 378, 412]
# The skirt of a dress moves by itself from its waist on: twelve chains round it, a bone at each of these rows.
SKIRT_TOP, SKIRT_ROWS, SKIRT_CHAINS = 674, [728, 790, 855, 922, 990], 12
AHOGE_AT = [pt(343, 243, 1250), pt(336, 212, 1241), pt(350, 188, 1257)]


def chain_point(deg, row):
    a = np.radians(180 - deg)
    p = H.shell(np.array([a]), np.array([float(row)]))[0]
    c = np.array([0, p[1], H.measures(row)[3]])
    return c + (p - c) * .93


BONES = {'hips': pt(350, 747, 1290), 'waist': pt(350, 700, 1284), 'chest': pt(350, 678, 1284), 'neck': B.NECK, 'head': B.SKULL}
for s, m in (('L', np.asarray), ('R', mirror)):
    BONES |= {f'arm{s}': m(B.SHOULDER), f'fore{s}': m(B.ELBOW), f'twist{s}': m((B.ELBOW + B.WRIST) / 2), f'hand{s}': m(B.WRIST)}
    for f, p in B.FINGERS.items():
        BONES |= {f'{f}{s}1': m(p[0] if f != 'thumb' else p[0]), f'{f}{s}2': m(p[1])}
    BONES |= {f'thigh{s}': m(B.HIP), f'shin{s}': m(B.KNEE), f'foot{s}': m(B.ANKLE), f'toe{s}': m(B.TOE)}
for i, deg in enumerate(CHAINS):
    for k, r in enumerate(CHAIN_ROWS):
        BONES[f'hair{i}_{k}'] = chain_point(deg, r)
for s, m in (('L', np.asarray), ('R', mirror)):
    for k, r in enumerate(LOCK_ROWS):
        BONES[f'lock{s}{k}'] = m(pt(270, r, 1280))
for k, p in enumerate(AHOGE_AT):
    BONES[f'ahoge{k}'] = p
# Each hairstyle is a file of its own and brings its own bones; the long hair's are the ones above.
OWN = {'long': [n for n in BONES if n.startswith('hair')]}
BODY = [n for n in BONES if not n.startswith('hair')]
for style in hairstyles.STYLES:
    more = hairstyles.bones(style)
    OWN[style] = [*(OWN['long'] if style == 'halfup' else []), *more]
    BONES |= more
# So does a dress. Its chains run along the inner side of the folds, so whatever they keep out stays out of all of the cloth.
OWN['sundress'] = [f'skirt{i}_{k}' for i in range(SKIRT_CHAINS) for k in range(len(SKIRT_ROWS))]
for i in range(SKIRT_CHAINS):
    for k, p in enumerate(dress.inside(np.full(len(SKIRT_ROWS), 2 * np.pi * i / SKIRT_CHAINS), np.array(SKIRT_ROWS, float))):
        BONES[f'skirt{i}_{k}'] = p
# The pouches of the shorts hang from their upper edges on the belt, and a raised thigh pushes them out.
OWN['shorts'] = ['pouchL', 'pouchR']
BONES |= {'pouchL': sportswear.POUCH, 'pouchR': mirror(sportswear.POUCH)}
NAMES = list(BONES)
INDEX = {n: i for i, n in enumerate(NAMES)}
OTHER = [INDEX.get(re.sub(r'[LR](?=\d?$)', lambda m: 'LR'[m[0] == 'L'], n), i) for i, n in enumerate(NAMES)]   # the same bone on her other side


def blank(n):
    return np.zeros((n, len(NAMES)), np.float32)


def trunk(P):
    """Hips, waist and chest by height."""
    w = blank(len(P))
    r = FLOOR - P[:, 1]
    chest = 1 - smooth(652, 704, r)
    hips = smooth(684, 738, r)
    w[:, INDEX['chest']] = chest * (1 - hips)
    w[:, INDEX['hips']] = hips * (1 - chest)
    w[:, INDEX['waist']] = 1 - w.sum(1)
    return w


def soften(w, F, share, rounds):
    """Evens the weights out over the mesh where share is 1, so sharp bends stretch the surface instead of tearing it."""
    F = np.asarray(F)
    e = np.unique(np.sort(np.concatenate([F[:, [k, (k + 1) % F.shape[1]]] for k in range(F.shape[1])]), 1), axis=0)
    a, b = np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]]
    count = np.maximum(np.bincount(a, minlength=len(w)), 1)[:, None]
    used = np.flatnonzero(w.any(0))
    v = w[:, used].astype(float)
    for _ in range(rounds):
        mean = np.stack([np.bincount(a, v[b, k], len(w)) for k in range(len(used))], 1) / count
        v += (mean - v) * (share[:, None] * .7)
    out = w.copy()
    out[:, used] = v
    return out


def armpit(P):
    """1 where skin goes from her chest to the inside of her arm, 0 away from there and on the outside of the arm."""
    q = np.c_[-np.abs(P[:, 0]), P[:, 1:]]
    middle = np.interp(-P[:, 1], [-B.SHOULDER[1], -B.ELBOW[1]], [B.SHOULDER[0], B.ELBOW[0]])
    return smooth(-6, 10, q[:, 0] - middle) * (1 - smooth(60, 100, np.linalg.norm((q - pt(278, 530, 1312)) * [1, .8, 1], axis=1))) * smooth(464, 486, FLOOR - P[:, 1])


def webbed(P, F, kept):
    """Skin that stretches evenly in the armpits. Arm and chest meet in a fold there, so by position alone the weights change within one triangle, and a raised
    arm pulls that into a strip. Along the surface they change slowly. What lies under the camisole moves with it, or it would come over the edge. `kept`:
    points that stay as they are, because the skin beside them does."""
    share = armpit(P) * ~kept
    under = share * smooth(-24, -10, FLOOR - P[:, 1] - B.cami_top(B.cami_angle(P))) * (1 - smooth(3, 8, B.fabric(P)))
    return soften(upper(P) * (1 - under)[:, None] + upper(P, .8) * under[:, None], F, share * (1 - under), 250)


def around_seat(P):
    """Ends above the hem, which has to move exactly like the leg in it."""
    r = FLOOR - P[:, 1]
    return smooth(735, 760, r) * (1 - smooth(822, 846, r))


def upper(P, cloth=0.0, sleeve=None, body=None):
    """Neck, shoulders, arms and hands. cloth lowers how much the sleeve holes follow the arms.
    Cloth with sleeves brings its own distances from sleeve and body, which decide what follows the arm."""
    w = trunk(P)
    r = FLOOR - P[:, 1]
    q = np.c_[-np.abs(P[:, 0]), P[:, 1:]]
    left = P[:, 0] <= 0
    neck = (1 - smooth(450, 484, r)) * smooth(-52, -26, q[:, 0])
    top = 1 - smooth(424, 442, r)
    w *= (1 - neck)[:, None]
    w[:, INDEX['neck']] = neck * (1 - top)
    w[:, INDEX['head']] = neck * top
    d = B.ELBOW - B.SHOULDER
    t = (q - B.SHOULDER) @ d / (d @ d)
    d_arm = tube(q, B.ARM_MID, B.ARM_D, B.ARM_R)
    d_chest = slices(q, B.CHEST_T, B.boxy(FLOOR - q[:, 1]))
    # Below the armpit arm and chest nearly touch, but each keeps its own skin.
    soft = 9 if cloth else 9 - 7.8 * smooth(.08, .3, t)
    if sleeve:
        soft, d_arm, d_chest = 9 - 7 * smooth(.2, .42, t), sleeve(q), body(q)
    a = smooth(-.16, .24, t) * smooth(-soft, soft, d_chest - np.maximum(d_arm, 0)) * (1 - cloth)
    if cloth:
        a *= 1 - smooth(540, 590, r)   # below the arm hole the cloth hangs from the chest alone
    w *= (1 - a)[:, None]
    # Down the arm.
    f = B.WRIST - B.ELBOW
    fl = np.linalg.norm(f)
    bis = f / fl + d / np.linalg.norm(d)
    s = (q - B.ELBOW) @ (bis / np.linalg.norm(bis))
    fore = smooth(-15, 15, s)
    along = (q - B.ELBOW) @ f / fl
    twist = smooth(.18, .85, along / fl)
    hand = smooth(-13, 5, along - fl)
    parts = {'arm': a * (1 - fore), 'fore': a * fore * (1 - twist) * (1 - hand), 'twist': a * fore * twist * (1 - hand), 'hand': a * hand}
    # Fingers.
    far = along > fl + 10
    if far.any():
        Q = q[far]
        names = list(B.FINGERS)
        dist = np.stack([tube(Q, B.FINGERS[n], [6] * len(B.FINGERS[n])) for n in names], 1)
        near = np.exp(-np.maximum(dist, 0) / 1.6)
        near /= near.sum(1, keepdims=True)
        h = parts['hand'][far]
        rest = np.ones(len(Q))
        for i, n in enumerate(names):
            p = B.FINGERS[n]
            e = (p[1] - p[0]) / np.linalg.norm(p[1] - p[0])
            g = (p[-1] - p[1]) / np.linalg.norm(p[-1] - p[1])
            k1 = smooth(-5, 5, (Q - p[0]) @ e) * near[:, i]
            k2 = smooth(-4, 4, (Q - p[1]) @ g)
            for j, v in ((1, k1 * (1 - k2)), (2, k1 * k2)):
                full = np.zeros(len(P))
                full[far] = v * h
                parts[(n, j)] = full
            rest -= k1
        full = parts['hand'].copy()
        full[far] = np.maximum(rest, 0) * h
        parts['hand'] = full
    for key, v in parts.items():
        for s_, m in (('L', left), ('R', ~left)):
            w[m, INDEX[f'{key[0]}{s_}{key[1]}' if isinstance(key, tuple) else key + s_]] += v[m]
    return w


def vest(P, skin):
    """A top without sleeves, and the straps on it: like her skin as far down as she has any under it, then like the camisole. `skin` gives the weights
    of the nearest place on it. Under the hem all of this is the same as her waist."""
    k = smooth(566, 600, FLOOR - P[:, 1])[:, None]
    return skin(P) * (1 - k) + upper(P, .8) * k


def shorts(P, belt):
    """Like the legs, but under the belt (it ends at the row `belt`) like the belt, and further down each leg on its own. Give it soften() as well."""
    r, start = FLOOR - P[:, 1], 748 + 24 * smooth(-10, -55, P[:, 2])
    late = np.maximum(belt + 2 - start, 0) * (1 - smooth(belt, belt + 45, r))
    apart = np.sign(P[:, 0]) * 10 * smooth(832, 848, r)
    # In front, between the legs, it stays with the hips: raised thighs would pull it up over the belt.
    held = .8 * (1 - smooth(10, 48, np.abs(P[:, 0]))) * smooth(-5, 35, P[:, 2]) * (1 - smooth(830, 850, r))
    return lower(P + np.stack([apart, late, 0 * r], 1)) * (1 - held)[:, None] + trunk(P) * held[:, None]


def belted(w, P, belt):
    """Whatever softening did, the cloth under the belt keeps to it."""
    k = smooth(belt - 3, belt + 14, FLOOR - P[:, 1])[:, None]
    return w * k + trunk(P) * (1 - k)


def waisted(w, P):
    """Trousers whose waistband can be seen: it keeps to the hips, and so does the cloth between the legs, or raised thighs would pull it up over the band.
    From row 870 on nothing is different, so the rest of the legs fits on."""
    r = FLOOR - P[:, 1]
    held = .8 * (1 - smooth(20, 90, np.abs(P[:, 0]))) * smooth(-5, 35, P[:, 2])
    k = (np.maximum(1 - smooth(752, 806, r), held) * (1 - smooth(830, 870, r)))[:, None]
    return w * (1 - k) + trunk(P) * k


def lower(P, ankle=1.0):
    """Hips and legs, for skin and cloth alike. ankle is how much the lowest part follows the foot."""
    w = trunk(P)
    r = FLOOR - P[:, 1]
    # Between the legs both thighs share the cloth.
    right = smooth(-9, 9, P[:, 0])
    # The seat follows later than the front, or a deep crouch would pull it out from under the camisole.
    seat = 24 * smooth(-10, -55, P[:, 2]) if len(P) else 0
    thigh = smooth(748, 826, r - seat)
    shin = smooth(1003, 1047, r)
    foot = smooth(1246, 1276, r) * ankle
    toe = smooth(-6, 6, P[:, 2] - B.TOE[2]) * foot
    w *= (1 - thigh)[:, None]
    for s, k in (('L', 1 - right), ('R', right)):
        w[:, INDEX['thigh' + s]] += k * thigh * (1 - shin)
        w[:, INDEX['shin' + s]] += k * shin * (1 - foot)
        w[:, INDEX['foot' + s]] += k * (foot - toe)
        w[:, INDEX['toe' + s]] += k * toe
    return w


def skirt(P):
    """From the waist down the nearest two chains and rows, each by how close it is: that way the cloth can bend, spread and slide together evenly."""
    w = blank(len(P))
    r = FLOOR - P[:, 1]
    u = np.degrees(dress.around(P)) / (360 / SKIRT_CHAINS) % SKIRT_CHAINS
    i = u.astype(int) % SKIRT_CHAINS
    k = u - np.floor(u)
    on = np.interp(r, [SKIRT_TOP, *SKIRT_ROWS], np.arange(len(SKIRT_ROWS) + 1))
    n = np.arange(len(P))
    for j in range(len(SKIRT_ROWS)):
        share = np.maximum(1 - np.abs(on - j - 1), 0)
        w[n, [INDEX[f'skirt{x}_{j}'] for x in i]] = share * (1 - k)
        w[n, [INDEX[f'skirt{(x + 1) % SKIRT_CHAINS}_{j}'] for x in i]] = share * k
    return w + trunk(P) * np.maximum(1 - on, 0)[:, None]


def tee(P, sleeve, body):
    """A shirt: like the skin above the hips, and like the legs' cloth where it hangs over them."""
    low = FLOOR - P[:, 1] > 745
    w = upper(P, 0, sleeve, body)
    w[low] = lower(P[low])
    return w


def shoe(P):
    """Bends at the ball of the foot and nowhere else."""
    w = blank(len(P))
    toe = smooth(-22, 4, P[:, 2] - B.TOE[2])
    for s, m in (('L', P[:, 0] <= 0), ('R', P[:, 0] > 0)):
        w[m, INDEX['toe' + s]] = toe[m]
        w[m, INDEX['foot' + s]] = 1 - toe[m]
    return w


def sandal(P):
    """A foot that shows in its shoe, and the straps on it: like the leg at the ankle, and like the shoe where it stands on the sole."""
    foot = smooth(1246, 1276, FLOOR - P[:, 1])[:, None]
    return lower(P, 0) * (1 - foot) + shoe(P) * foot


def boot(P):
    """A shaft round the ankle: it stays with the leg at its upper edge and bends in the creases above the foot, further up than her skin does."""
    foot = smooth(1238, 1284, FLOOR - P[:, 1])[:, None]
    return lower(P, 0) * (1 - foot) + shoe(P) * foot


def rigid(P, name):
    w = blank(len(P))
    w[:, INDEX[name]] = 1
    return w


def steps(r, rows, soft):
    """Share of each link of a chain, plus what stays with its root."""
    on = [smooth(a - soft, a + soft, r) for a in rows]
    return 1 - on[0], [on[k] - (on[k + 1] if k + 1 < len(on) else 0) for k in range(len(on))]


def long_hair(P):
    w = blank(len(P))
    r = FLOOR - P[:, 1]
    c = H.measures(np.clip(r, 226, 689))[3]
    deg = np.degrees(np.arctan2(P[:, 0], -(P[:, 2] - c)))
    u = np.clip((deg + 90) / 30, 0, 6 - 1e-6)
    i = u.astype(int)
    k = smooth(0, 1, u - i)
    head, links = steps(r, CHAIN_ROWS, 20)
    w[:, INDEX['head']] = head
    n = np.arange(len(P))
    for j, v in enumerate(links):
        for ch, share in ((i, 1 - k), (i + 1, k)):
            w[n, [INDEX[f'hair{x}_{j}'] for x in ch]] += v * share
    return w


def ring(P, name, table, rows, soft=13):
    """Hair that ends all round at the same height: a short chain every 30 degrees."""
    w = blank(len(P))
    r = FLOOR - P[:, 1]
    c = H.measures(r, table)[3]
    u = np.clip((np.degrees(np.arctan2(P[:, 0], -(P[:, 2] - c))) + 90) / 30, 0, 6 - 1e-6)
    i = u.astype(int)
    k = smooth(0, 1, u - i)
    head, links = steps(r, rows, soft)
    w[:, INDEX['head']] = head
    n = np.arange(len(P))
    for j, v in enumerate(links):
        for ch, share in ((i, 1 - k), (i + 1, k)):
            w[n, [INDEX[f'{name}{x}_{j}'] for x in ch]] += v * share
    return w


def chain(P, name, root=None, soft=.38):
    """Hair along one chain of joints. root: weights of what the chain grows out of; without it that is the head."""
    names = [n for n in NAMES if n[:len(name)] == name and n[len(name):].isdigit()]
    p = np.array([BONES[n] for n in names])
    p = np.r_[[p[0] - (p[1] - p[0]) * .6], p, [p[-1] + (p[-1] - p[-2]) * 1.5]]
    d = np.diff(p, axis=0)
    size = np.linalg.norm(d, axis=1)
    start = np.r_[0, np.cumsum(size)]
    best, at = np.full(len(P), np.inf), np.zeros(len(P))
    for i in range(len(d)):
        t = np.clip((P - p[i]) @ d[i] / size[i] ** 2, 0, 1)
        far = np.linalg.norm(P - p[i] - t[:, None] * d[i], axis=1)
        on = far < best
        best, at = np.where(on, far, best), np.where(on, start[i] + t * size[i], at)
    w = blank(len(P))
    on = [smooth(start[k + 1] - soft * min(size[k], size[k + 1]), start[k + 1] + soft * min(size[k], size[k + 1]), at) for k in range(len(names))]
    if root is None:
        w[:, INDEX['head']] = 1 - on[0]
    else:
        w += root * (1 - on[0])[:, None]
    for k, n in enumerate(names):
        w[:, INDEX[n]] = on[k] - (on[k + 1] if k + 1 < len(names) else 0)
    return w


def styled(P, bind, table=None):
    """Weights of a piece of a hairstyle: 'head', 'side', 'long', 'ring:bob' or 'chain:' and a name."""
    if bind == 'head':
        return rigid(P, 'head')
    if bind == 'side':
        return side_lock(P)
    if bind == 'long':
        return long_hair(P)
    kind, name = bind.split(':')
    if kind == 'ring':
        return ring(P, name, hairstyles.BOB, [350, 384, 414])
    if name in hairstyles.PAIRS:
        name += 'R' if P[:, 0].mean() > 0 else 'L'
    root = {'strandL': 'pony', 'strandR': 'pony', 'tuft': 'braid'}.get(name)
    return chain(P, name, root and chain(P, root))


def side_lock(P):
    w = blank(len(P))
    head, links = steps(FLOOR - P[:, 1], LOCK_ROWS, 15)
    w[:, INDEX['head']] = head
    for s, m in (('L', P[:, 0] <= 0), ('R', P[:, 0] > 0)):
        for j, v in enumerate(links):
            w[m, INDEX[f'lock{s}{j}']] = v[m]
    return w


def stray(P):
    w = blank(len(P))
    r = -(FLOOR - P[:, 1])
    head, links = steps(r, [-243, -214, -193], 9)
    w[:, INDEX['head']] = head
    for j, v in enumerate(links):
        w[:, INDEX[f'ahoge{j}']] = v
    return w


def hair(P, kind):
    if kind.startswith('fringe') or kind == 'temple':
        return rigid(P, 'head')
    if kind.startswith('side'):
        return side_lock(P)
    return stray(P) if kind == 'ahoge' else long_hair(P)


def four(w):
    """Keeps the four strongest bones of each point."""
    cut = np.sort(w, 1)[:, -4][:, None]
    w = np.where(w >= np.maximum(cut, .004), w, 0)
    return w / w.sum(1, keepdims=True)
