"""SignSync - handshape library and finger collision (SIGN_FIX_PLAN.md stage 2).

Everything here works in the space of the hand bone (hand-local: +Y toward the fingers, +Z toward
the palm, +X toward the thumb on the right hand), with finger forward kinematics done in mathutils,
so shapes can be tested and solved without posing Blender.

    hand = Hand('R')                 # rig + rigid mesh pieces of one hand (cached)
    hand.penetration(shape)          # deepest finger-in-palm / finger-in-finger point (m)
    clamp_shape(hand, shape)         # move penetrating fingers toward rest just enough
    preset('FIST_S', 'L')            # a library shape, mirrored for the left hand
    build_library()                  # (re)solve every preset into handshapes.json

A shape is {finger bone name: local Quaternion} for the 15 finger bones of one hand: the same
values retarget_landmarks keys (f['_fqL'/'_fqR']). Curl toward the palm is +X rotation on every
finger bone of both hands; the left hand is the mirror (local rotation (w, x, -y, -z)).

Penetration follows motion_metrics.finger_penetration: finger _02/_03 and thumb _02/_03 pieces
against the palm, every finger piece against the pieces of the other fingers (pieces of one
finger overlap at its joints by design).
"""
import bpy
import json
import math
import os
from mathutils import Vector, Matrix, Quaternion, Euler
from mathutils.bvhtree import BVHTree

HERE = r'C:\Users\johng\Documents\Softwares\SignSync\blender'
LIBRARY = os.path.join(HERE, 'handshapes.json')
ARMATURE = 'Bones'
MESH = 'UE_Mannequin'
FINGERS = ('thumb', 'index', 'middle', 'ring', 'pinky')
TOL = 0.0005            # m: penetration up to this is a surface touch, not "through"
CLAMP_STEPS = 7         # bisection steps of the clamp (1/128 of the way to rest)


def bone(f, k, s):
    return '%s_0%d.%s' % (f, k, s)


def bones(s):
    return [bone(f, k, s) for f in FINGERS for k in (1, 2, 3)]


def mirror_q(q):
    """Local rotation of the mirrored bone on the other hand (rolls are mirror-symmetric)."""
    return Quaternion((q.w, q.x, -q.y, -q.z))


def mirror_shape(shape, to_side):
    frm = 'R' if to_side == 'L' else 'L'
    return {n[:-1] + to_side: mirror_q(q) for n, q in shape.items() if n.endswith('.' + frm)}


# ---------------------------------------------------------------- hand model

_HANDS = {}


class Hand:
    """Rig and rigid mesh pieces of one hand, in hand-bone space."""

    def __new__(cls, s):
        arm = bpy.data.objects[ARMATURE]
        ob = bpy.data.objects[MESH]
        key = (s, ob.data.name, len(ob.data.vertices), arm.data.name)
        h = _HANDS.get(key)
        if h is None:
            h = super().__new__(cls)
            h._build(s, arm, ob)
            _HANDS[key] = h
        return h

    def _build(self, s, arm, ob):
        self.s = s
        B = arm.data.bones
        Hi = B['hand.' + s].matrix_local.inverted()
        self.rest = {}          # bone -> rest matrix in hand space
        self.parent = {}
        for n in bones(s):
            self.rest[n] = Hi @ B[n].matrix_local
            p = B[n].parent.name
            self.parent[n] = p if p != 'hand.' + s else None
        self.rel = {n: (self.rest[self.parent[n]].inverted() @ self.rest[n]) if self.parent[n] else self.rest[n]
                    for n in self.rest}
        self.length = {n: B[n].length for n in self.rest}
        # pieces: reuse motion_metrics' island split (one piece = one island weighted to one bone)
        p = os.path.join(HERE, 'motion_metrics.py')
        ns = {}
        exec(compile(open(p, encoding='utf-8').read(), p, 'exec'), ns)
        self.pieces = []
        for pc in ns['_hand_pieces']()[s]:
            nm = pc['bone']
            to_local = B[nm].matrix_local.inverted()        # armature rest -> bone local
            verts = [to_local @ v for v in pc['verts']]
            polys = [list(pl) for pl in _polys_of(pc)]
            c = sum(verts, Vector()) / len(verts)
            self.pieces.append({'bone': nm, 'finger': pc['finger'], 'seg': pc['seg'], 'verts': verts,
                                'bvh': BVHTree.FromPolygons(verts, polys), 'c': c,
                                'r': max((v - c).length for v in verts)})
        # finger tips (hand rest space): the vertex of each _03 piece furthest along the bone
        self.tip_local = {}
        for f in FINGERS:
            n = bone(f, 3, s)
            vs = [v for pc in self.pieces if pc['bone'] == n for v in pc['verts']]
            self.tip_local[f] = max(vs, key=lambda v: v.y) if vs else Vector((0, self.length[n], 0))

    # -- kinematics

    def fk(self, shape):
        """{bone: posed matrix in hand space} (hand bone = identity)."""
        M = {}
        for n in bones(self.s):          # parents come first (thumb_01, _02, _03, index_01 ...)
            q = shape.get(n, Quaternion())
            par = self.parent[n]
            base = (M[par] @ self.rel[n]) if par else self.rel[n]
            M[n] = base @ q.to_matrix().to_4x4()
        return M

    def tip(self, M, f):
        return M[bone(f, 3, self.s)] @ self.tip_local[f]

    # -- penetration

    def _pairs(self, only=None):
        palm = [p for p in self.pieces if p['finger'] == 'palm']
        fing = [p for p in self.pieces if p['finger'] != 'palm']
        for p in fing:
            if only and p['finger'] not in only:
                continue
            if p['seg'] != 1:
                for q in palm:
                    yield p, q
            for q in fing:
                if q['finger'] != p['finger'] and (not only or q['finger'] not in only or q['finger'] > p['finger']):
                    yield p, q

    def penetration(self, shape, only=None, M=None, early=None):
        """Deepest point (m) of a finger piece inside the palm or another finger's piece.
        only: limit to pieces of these fingers (against everything). early: stop as soon as a
        depth above this is found (for bisection)."""
        M = M or self.fk(shape)
        I = Matrix.Identity(4)
        worst = 0.0
        for p, q in self._pairs(only):
            Mp = M.get(p['bone'], I)
            Mq = M.get(q['bone'], I)
            T = Mq.inverted() @ Mp
            if (T @ p['c'] - q['c']).length > p['r'] + q['r']:
                continue
            bvh = q['bvh']
            for v in p['verts']:
                x = T @ v
                hit = bvh.find_nearest(x)
                if hit[0] is None:
                    continue
                loc, nrm, _, dist = hit
                if dist <= worst or dist <= TOL or (x - loc).dot(nrm) >= 0:
                    continue
                if _parity_inside(bvh, x):
                    worst = dist
                    if early is not None and worst > early:
                        return worst
        return worst

    def finger_pen(self, shape, f, M=None):
        """Penetration of finger f's pieces against the palm and all other fingers."""
        return self.penetration(shape, only=(f,), M=M, early=TOL)


def _polys_of(pc):
    """Polygons of a motion_metrics piece, as index lists into its verts (rebuilt from its BVH
    source mesh: motion_metrics keeps only the BVH, so re-read the mesh islands here)."""
    return pc.get('polys') or []


_RAY_DIRS = [Vector(v).normalized() for v in ((0.31, 0.12, 0.94), (-0.83, 0.45, -0.33), (0.2, -0.96, 0.18))]


def _parity_inside(bvh, q):
    votes = 0
    for d in _RAY_DIRS:
        n, o = 0, q
        for _ in range(16):
            loc = bvh.ray_cast(o, d, 1.0)[0]
            if loc is None:
                break
            n += 1
            o = loc + d * 1e-5
        votes += n % 2
    return votes >= 2


# ---------------------------------------------------------------- clamp (global rule 2)

CLAMP_ORDER = ('thumb', 'index', 'middle', 'ring', 'pinky')   # the thumb usually is what intrudes


CLAMP_PASSES = 3


def clamp_amounts(hand, shape):
    """Per finger, the share t (0..1) of the way toward the rest pose that clears its
    penetration (0 = unchanged). Fingers are cleared in CLAMP_ORDER, each against the palm and
    every other finger as already cleared; passes repeat while anything still penetrates (a
    finger cleared early can be hit by one moved later)."""
    total = {f: 0.0 for f in CLAMP_ORDER}
    cur = dict(shape)
    for _ in range(CLAMP_PASSES):
        if hand.penetration(cur, early=TOL) <= TOL:
            break
        t = _clamp_pass(hand, cur)
        for f, a in t.items():
            total[f] = 1 - (1 - total[f]) * (1 - a)
        cur = apply_amounts(hand, shape, total)
    return total


def _clamp_pass(hand, shape):
    cur = dict(shape)
    t_out = {}
    for f in CLAMP_ORDER:
        names = [bone(f, k, hand.s) for k in (1, 2, 3)]
        orig = {n: shape.get(n, Quaternion()) for n in names}
        if hand.finger_pen(cur, f) <= TOL:
            t_out[f] = 0.0
            continue
        full = dict(cur)
        for n in names:
            full[n] = Quaternion()
        if hand.finger_pen(full, f) > TOL:
            # even at rest this finger is inside something: the other finger has to move
            t_out[f] = 0.0
            continue
        lo, hi = 0.0, 1.0
        for _ in range(CLAMP_STEPS):
            mid = (lo + hi) / 2
            trial = dict(cur)
            for n in names:
                trial[n] = orig[n].slerp(Quaternion(), mid)
            if hand.finger_pen(trial, f) <= TOL:
                hi = mid
            else:
                lo = mid
        t_out[f] = hi
        for n in names:
            cur[n] = orig[n].slerp(Quaternion(), hi)
    return t_out


def apply_amounts(hand, shape, t):
    out = dict(shape)
    for f, a in t.items():
        if a > 0:
            for k in (1, 2, 3):
                n = bone(f, k, hand.s)
                out[n] = shape.get(n, Quaternion()).slerp(Quaternion(), a)
    return out


def clamp_shape(hand, shape):
    return apply_amounts(hand, shape, clamp_amounts(hand, shape))


CANDIDATES = ('open', 'tips', 'spread+', 'spread-', 'lift')
CAND_MAX = {'spread+': 14.0, 'spread-': 14.0, 'lift': 20.0}     # deg at t = 1


def _candidate(hand, shape, f, kind, t):
    """Finger f of shape corrected by `kind` at strength t (0..1):
    open: all three joints toward rest; tips: only the outer two; spread+/-: first joint turned
    about its local Z (sideways); lift: first joint turned about its local X away from the palm."""
    names = [bone(f, k, hand.s) for k in (1, 2, 3)]
    out = {}
    if kind == 'open':
        for n in names:
            out[n] = shape.get(n, Quaternion()).slerp(Quaternion(), t)
    elif kind == 'tips':
        out[names[0]] = shape.get(names[0], Quaternion())
        for n in names[1:]:
            out[n] = shape.get(n, Quaternion()).slerp(Quaternion(), t)
    else:
        ax = (0, 0, 1) if kind.startswith('spread') else (1, 0, 0)
        sg = -1.0 if kind in ('spread-', 'lift') else 1.0
        rot = Quaternion(ax, math.radians(CAND_MAX[kind] * t * sg))
        out[names[0]] = shape.get(names[0], Quaternion()) @ rot
        for n in names[1:]:
            out[n] = shape.get(n, Quaternion())
    return out


def _change(hand, shape, new, f):
    return max(_qang_deg(shape.get(n, Quaternion()), q) for n, q in new.items())


def _qang_deg(a, b):
    d = abs(a.normalized().dot(b.normalized()))
    return math.degrees(2 * math.acos(min(1.0, d)))


CLAMP_MAX_CHANGE = 15.0   # deg: the clamp never turns a finger joint further than this, so a
                          # take-driven sign keeps its look (the approved FOUR's tucked thumb needs
                          # 37 deg to clear this mesh's thick palm block and then reads as FIVE);
                          # what is left is hidden inside the palm and reported by the metrics


def _t_for(hand, cur, f, kind, cap):
    """(t, residual depth): the smallest t that clears finger f with this correction, but no
    more than the t where its joint change reaches `cap` degrees."""
    def trial(t):
        tr = dict(cur)
        new = _candidate(hand, cur, f, kind, t)
        tr.update(new)
        return tr, new
    # cap: largest t with change <= cap (change grows with t)
    tr, new = trial(1.0)
    t_cap = 1.0
    if _change(hand, cur, new, f) > cap:
        lo, hi = 0.0, 1.0
        for _ in range(CLAMP_STEPS):
            mid = (lo + hi) / 2
            if _change(hand, cur, trial(mid)[1], f) <= cap:
                lo = mid
            else:
                hi = mid
        t_cap = lo
    tr, _ = trial(t_cap)
    if hand.finger_pen(tr, f) > TOL:
        return t_cap, hand.penetration(tr, only=(f,))
    lo, hi = 0.0, t_cap
    for _ in range(CLAMP_STEPS):
        mid = (lo + hi) / 2
        if hand.finger_pen(trial(mid)[0], f) <= TOL:
            hi = mid
        else:
            lo = mid
    return hi, 0.0


def clamp_sequence(hand, shapes, sigma=1.5, cap=CLAMP_MAX_CHANGE):
    """Clamp a sequence of shapes (one hand, consecutive frames). Per finger (CLAMP_ORDER), the
    correction kind is chosen for the whole sequence (no switching between frames): the one that
    leaves the least penetration within `cap` degrees of joint change, then the smallest change.
    Its per-frame strength is smoothed over time (rolling max, then Gaussian, never below a
    frame's need, never past the cap). Returns (new shapes, stats {finger: (kind, max t,
    max change deg, max residual mm)})."""
    n = len(shapes)
    cur = [dict(sh) for sh in shapes]
    stats = {}
    r = max(1, int(math.ceil(2 * sigma)))
    w = [math.exp(-0.5 * (k / sigma) ** 2) for k in range(-r, r + 1)]
    for f in CLAMP_ORDER:
        bad = [i for i in range(n) if hand.finger_pen(cur[i], f) > TOL]
        if not bad:
            continue
        best = None
        for kind in CANDIDATES:
            ts, res, worst = {}, 0.0, 0.0
            for i in bad:
                t, d = _t_for(hand, cur[i], f, kind, cap)
                ts[i] = t
                res = max(res, d)
                worst = max(worst, _change(hand, cur[i], _candidate(hand, cur[i], f, kind, t), f))
            key = (round(res * 1000, 1), worst)
            if best is None or key < best[0]:
                best = (key, kind, ts)
        (res_mm, worst), kind, ts = best
        raw = [ts.get(i, 0.0) for i in range(n)]
        seq = [max(raw[max(0, i - r):i + r + 1]) for i in range(n)]
        for i in range(n):
            a_ = ws = 0.0
            for k, wk in zip(range(-r, r + 1), w):
                j = min(n - 1, max(0, i + k))
                a_ += wk * seq[j]
                ws += wk
            t = max(a_ / ws, raw[i])
            if t > 0:
                new = _candidate(hand, cur[i], f, kind, t)
                if _change(hand, cur[i], new, f) > cap + 0.5:        # smoothing went past the cap
                    new = _candidate(hand, cur[i], f, kind, raw[i])
                cur[i].update(new)
        stats[f] = (kind, round(max(raw), 3), round(worst, 1), res_mm)
    return cur, stats


# ---------------------------------------------------------------- presets

def load_library(path=LIBRARY):
    if not os.path.exists(path):
        return {}
    with open(path, encoding='utf-8') as fh:
        data = json.load(fh)
    return data.get('shapes', {})


def preset(name, s, library=None):
    """Library shape `name` for side s: {bone: Quaternion}. Stored for the right hand."""
    lib = library if library is not None else load_library()
    if name not in lib:
        raise KeyError('handshape %r is not in %s (%s)' % (name, LIBRARY, sorted(lib)))
    shape = {n: Quaternion(v) for n, v in lib[name]['R'].items()}
    return shape if s == 'R' else mirror_shape(shape, 'L')


# ---------------------------------------------------------------- building shapes
#
# A spec gives each finger in anatomical terms, all angles in degrees:
#   {'index': {'flex': (mcp, pip, dip), 'yaw': deg}, ..., 'thumb': {'dir': (x, y, z), 'flex': (ip1, ip2)}}
# flex: bend of each joint toward the palm (0 = straight in line with the palm, mcp measured
# from the palm plane); yaw: direction of the first segment in the palm plane (0 = along the
# hand's +Y, positive toward the thumb; None = the rig's rest yaw). The thumb's first bone is
# aimed along `dir` (hand space) and turned by `twist` about its own axis (opposition: which way
# its outer joints bend), its two outer joints bend by `flex`. Finger shapes are then
# tightened with solve() (contacts, no penetration) and stored in handshapes.json.

def _rest_yaw(hand, f):
    y = hand.rest[bone(f, 1, hand.s)].to_3x3().col[1]
    return math.degrees(math.atan2(y.x, y.y))


def _rest_bend(hand, n):
    y = hand.rel[n].to_3x3().col[1]
    return math.degrees(math.atan2(y.z, y.y))


def aim_local(hand, M, n, d):
    """Local rotation that points bone n along hand-space direction d (swing only), given the
    posed matrices M of its parents."""
    par = hand.parent[n]
    base = (M[par] @ hand.rel[n]) if par else hand.rel[n]
    R = base.to_3x3().normalized()
    cur = R @ Vector((0, 1, 0))
    S = cur.rotation_difference(d.normalized()).to_matrix()
    return (R.inverted() @ S @ R).to_quaternion()


def finger_dir(yaw, flex):
    y, f = math.radians(yaw), math.radians(flex)
    sx = 1 if True else -1
    return Vector((math.sin(y) * math.cos(f), math.cos(y) * math.cos(f), math.sin(f)))


def build(hand, spec):
    """Shape from a spec (see above); fingers missing from the spec stay at rest. For the left
    hand the spec is read mirrored (x of thumb dir and yaw sign flipped)."""
    s = hand.s
    mx = -1 if s == 'L' else 1
    shape = {}
    M = {}
    for f in FINGERS:
        sp = spec.get(f)
        names = [bone(f, k, s) for k in (1, 2, 3)]
        if sp is None:
            for n in names:
                shape[n] = Quaternion()
            M.update(hand.fk(shape))
            continue
        if f == 'thumb':
            dx, dy, dz = sp['dir']
            d = Vector((dx * mx, dy, dz))
            q = aim_local(hand, M, names[0], d)
            tw = sp.get('twist', 0.0)          # opposition: turn about the thumb's own axis
            shape[names[0]] = q @ Quaternion((0, 1, 0), math.radians(tw * mx)) if tw else q
            flex = sp.get('flex', (0, 0))
        else:
            yaw = sp.get('yaw')
            yaw = _rest_yaw(hand, f) * mx if yaw is None else yaw
            fl = sp.get('flex', (0, 0, 0))
            d = finger_dir(yaw * mx, fl[0])
            shape[names[0]] = aim_local(hand, M, names[0], d)
            flex = fl[1:]
        # optional 'side': sideways bend (deg, about the bone's local z) of segments 2 and 3, used
        # by close_finger to straighten the rest pose's outward angle at the middle joint
        side = (sp.get('side') or (0.0, 0.0)) if f != 'thumb' else (0.0, 0.0)
        for n, a, sd in zip(names[1:], flex, side):
            q = Quaternion((1, 0, 0), math.radians(a - _rest_bend(hand, n)))
            shape[n] = Quaternion((0, 0, 1), math.radians(sd * mx)) @ q if sd else q
        M = hand.fk(shape)
    return shape


def piece_gap(hand, M, bone_a, bone_b):
    """Signed surface gap (m) between the pieces of bone_a and bone_b (negative = overlap)."""
    best = 1.0
    I = Matrix.Identity(4)
    A = [p for p in hand.pieces if p['bone'] == bone_a]
    Bp = [p for p in hand.pieces if p['bone'] == bone_b]
    for p in A:
        for q in Bp:
            T = M.get(q['bone'], I).inverted() @ M.get(p['bone'], I)
            for v in p['verts']:
                x = T @ v
                hit = q['bvh'].find_nearest(x)
                if hit[0] is None:
                    continue
                loc, nrm, _, dist = hit
                sd = -dist if (x - loc).dot(nrm) < 0 else dist
                best = min(best, sd)
    return best


def solve(hand, make, x0, cost, step=6.0, min_step=0.25, iters=400):
    """Coordinate search on the parameter list x (degrees): make(x) -> shape, cost(shape, M)
    -> float. Penetration is always added (100 per mm squared). Returns (x, shape, cost)."""
    def total(x):
        sh = make(x)
        M = hand.fk(sh)
        pen = hand.penetration(sh, M=M) * 1000
        return cost(sh, M) + 100 * pen * pen, sh
    x = list(x0)
    best, sh = total(x)
    st = step
    n = 0
    while st >= min_step and n < iters:
        improved = False
        for i in range(len(x)):
            for d in (st, -st):
                y = list(x)
                y[i] += d
                c, s2 = total(y)
                n += 1
                if c < best - 1e-9:
                    x, best, sh, improved = y, c, s2, True
                    break
        if not improved:
            st /= 2
    return x, sh, best


def mm(v):
    return v * 1000


# Shared finger settings (degrees)
STRAIGHT = (0, 0, 0)
TUCK = (88, 100, 65)          # curled into the palm (tightened by the clamp)
TOGETHER_YAW = {'index': -4.0, 'middle': -7.5, 'ring': -10.5, 'pinky': -13.5}   # side by side
SPREAD_YAW = {'index': 2.0, 'middle': -7.5, 'ring': -16.0, 'pinky': -25.0}       # 5-10 mm gaps


def _f(flex, yaw=None):
    return {'flex': flex, 'yaw': yaw}


def _tight(hand, shape):
    """Final safety: back off anything still penetrating (the clamp)."""
    return clamp_shape(hand, shape)


def palm_surface(hand, x, y):
    """Hand-space point on the palm-side surface of the palm block at (x, y)."""
    palm = [p for p in hand.pieces if p['finger'] == 'palm'][0]
    loc = palm['bvh'].ray_cast(Vector((x, y, 0.2)), Vector((0, 0, -1)), 1.0)[0]
    return loc if loc is not None else Vector((x, y, 0.03))


def tuck(hand, spec, fingers, back=0.045, lift=0.006):
    """Solve (mcp, pip, dip) of each finger in `fingers` so its tip rests on the palm about
    `back` m behind its knuckle (lift = m above the palm surface), with no penetration. spec
    holds the other fingers; fingers are solved index first. Returns the updated spec."""
    sp = dict(spec)
    for f in fingers:
        k0 = hand.rest[bone(f, 1, hand.s)].translation
        tgt = palm_surface(hand, k0.x * 0.9, k0.y - back) + Vector((0, 0, lift))
        yaw = (sp.get(f) or {}).get('yaw')

        def make(x, f=f, yaw=yaw):
            s2 = dict(sp)
            s2[f] = _f((x[0], x[1], x[2]), yaw)
            return build(hand, s2)

        def cost(sh, M, f=f, tgt=tgt):
            return 0.05 * mm((hand.tip(M, f) - tgt).length) ** 2

        x, sh, c = solve(hand, make, [60, 95, 45], cost, step=8.0)
        sp[f] = _f(tuple(x), yaw)
    return sp


def thumb_spec(x):
    """[yaw, pitch, flex2, flex3, twist] (deg) -> thumb spec."""
    yaw, pitch = math.radians(x[0]), math.radians(x[1])
    return {'dir': (math.sin(yaw) * math.cos(pitch), math.cos(yaw) * math.cos(pitch), math.sin(pitch)),
            'flex': (x[2], x[3]), 'twist': x[4] if len(x) > 4 else 0.0}


THUMB_SEEDS = [(-10, 70, 50, 10, -120), (10, 50, 30, 30, -90), (20, 40, 20, 20, -60), (0, 30, 10, 10, -30),
               (25, 35, 10, 10, 0), (30, 20, 5, 5, 20)]


def _thumb_to(hand, base_spec, target_fn, x0=None, gap=0.0006, extra=None, seeds=None):
    """Solve the thumb (yaw, pitch, 2 flex, twist) so its tip reaches target_fn(hand, M) (a
    point; or ('gap', bone) to touch that bone's piece), plus extra(shape, M); base_spec gives
    the fingers. Several seeds; the best result is kept."""
    def make(x):
        sp = dict(base_spec)
        sp['thumb'] = thumb_spec(x)
        return build(hand, sp)

    def cost(sh, M):
        tgt = target_fn(hand, M)
        if isinstance(tgt, tuple):          # ('gap', bone): touch that bone's piece
            g = piece_gap(hand, M, bone('thumb', 3, hand.s), tgt[1])
            c = (mm(g) - mm(gap)) ** 2
        else:
            c = mm((hand.tip(M, 'thumb') - tgt).length) ** 2 * 0.1
        return c + (extra(sh, M) if extra else 0.0)
    best = None
    for sd in ([list(x0) + [0.0] * (5 - len(x0))] if x0 else []) + [list(v) for v in (seeds or THUMB_SEEDS)]:
        r = solve(hand, make, sd, cost, step=10.0, min_step=0.5)
        if best is None or r[2] < best[2]:
            best = r
    return best


def _multi(hand, make, fingers_x0, cost):
    """solve() from each thumb seed (finger params fingers_x0 + thumb params), best kept."""
    best = None
    for sd in THUMB_SEEDS:
        r = solve(hand, make, list(fingers_x0) + list(sd), cost, step=10.0, min_step=0.5)
        if best is None or r[2] < best[2]:
            best = r
    return best


def _half_width(hand, f):
    """Half the sideways width (m) of finger f's tip piece."""
    vs = [v for p in hand.pieces if p['bone'] == bone(f, 3, hand.s) for v in p['verts']]
    return (max(v.x for v in vs) - min(v.x for v in vs)) / 2 if vs else 0.008


SEG_GAP = 0.0008      # "fingers together": surface gap between neighbouring middle/end segments
SIDE_COST = 0.05      # per deg^2 of sideways bend at the middle/end joints (keeps them small)
FINGER_ORDER = ('index', 'middle', 'ring', 'pinky')


def pair_gap(hand, M, a, b, k):
    """Surface gap (m) between segment k of fingers a and b, tested both ways (negative = overlap)."""
    ba, bb = bone(a, k, hand.s), bone(b, k, hand.s)
    return min(piece_gap(hand, M, ba, bb), piece_gap(hand, M, bb, ba))


def close_fingers(hand, sp, fingers, gap=SEG_GAP):
    """Fingers side by side and touching (2026-12-14). The middle finger (or the first of
    `fingers`) stays; every other finger gets its knuckle yaw and a sideways bend of segments 2
    and 3 (spec 'side') solved so neighbouring middle/end segments are `gap` apart, with no overlap
    anywhere (solve's penetration penalty) and as little sideways bend as needed. Replaces the old
    tip-width rule + 'open while anything overlaps' loop, which ran its full 30 steps on the rig's
    own 0.5 mm ring/pinky knuckle overlap and fanned FLAT_B, U and the bent-B shapes 15-23 mm
    apart (the rest pose also angles the pinky's end segments outward, which yaw alone can't fix)."""
    fs = [f for f in FINGER_ORDER if f in fingers]
    if len(fs) < 2:
        return sp
    anchor = 'middle' if 'middle' in fs else fs[0]
    movers = [f for f in fs if f != anchor]
    pairs = list(zip(fs, fs[1:]))
    mx = -1 if hand.s == 'L' else 1
    for f in fs:
        if sp[f].get('yaw') is None:
            sp[f] = dict(sp[f], yaw=_rest_yaw(hand, f) * mx)
    x0 = []
    for f in movers:
        x0 += [sp[f]['yaw'], 0.0, 0.0]
    last = {}

    def make(x):
        last['x'] = x
        s2 = dict(sp)
        for i, f in enumerate(movers):
            y, a2, a3 = x[3 * i:3 * i + 3]
            s2[f] = dict(sp[f], yaw=y, side=(a2, a3))
        return build(hand, s2)

    def cost(sh, M):
        c = 0.0
        for a, b in pairs:
            for k in (2, 3):
                c += (mm(pair_gap(hand, M, a, b, k)) - mm(gap)) ** 2
        x = last['x']
        c += SIDE_COST * sum(x[3 * i + 1] ** 2 + x[3 * i + 2] ** 2 for i in range(len(movers)))
        return c
    x, sh, c = solve(hand, make, x0, cost, step=4.0, min_step=0.25, iters=600)
    for i, f in enumerate(movers):
        y, a2, a3 = x[3 * i:3 * i + 3]
        sp[f] = dict(sp[f], yaw=y, side=(a2, a3))
    return sp


def together_spec(hand, flex, gap=SEG_GAP, fingers=('index', 'middle', 'ring', 'pinky')):
    """Spec with the given fingers at `flex`, side by side and touching: middle at its rest yaw,
    the others turned toward it until their middle/end segments are `gap` apart (close_fingers)."""
    mx = -1 if hand.s == 'L' else 1
    sp = {f: _f(flex, _rest_yaw(hand, f) * mx) for f in fingers}
    return close_fingers(hand, sp, fingers, gap)


def thumb_side(hand, sp):
    """Thumb straight and flat against the index side (B hand)."""
    def make(x):
        s2 = dict(sp)
        s2['thumb'] = thumb_spec(x)
        return build(hand, s2)

    def cost(sh, M):
        g = min(piece_gap(hand, M, bone('thumb', k, hand.s), bone('index', 1, hand.s)) for k in (2, 3))
        t = hand.tip(M, 'thumb')
        level = M[bone('index', 2, hand.s)].translation.z      # in the palm plane, not under it
        return 2 * (mm(g) - 1.5) ** 2 + 0.02 * max(0.0, 150 - mm(t.y)) ** 2 + 0.1 * mm(t.z - level) ** 2
    best = None
    for sd in ((30, 10, 0, 0, 0), (20, 15, 5, 5, 0), (35, 5, 0, 0, -20), (15, 20, 5, 0, 20)):
        r = solve(hand, make, list(sd), cost, step=8.0, min_step=0.5)
        if best is None or r[2] < best[2]:
            best = r
    s2 = dict(sp)
    s2['thumb'] = thumb_spec(best[0])
    return s2


def library_specs():
    """name -> (builder(hand) -> shape, about). Right-hand definitions."""
    T = TOGETHER_YAW

    def thumb_over(h, base, over, x0=None):
        """Thumb across the outside of the tucked fingers `over` (middle phalanges)."""
        def target(hh, M):
            pts = [M[bone(f, 2, h.s)] @ Vector((0, h.length[bone(f, 2, h.s)] * 0.5, 0)) for f in over]
            c = sum(pts, Vector()) / len(pts)
            return c + Vector((0.0, 0.012, 0.008))

        def extra(sh, M):
            g = min(piece_gap(h, M, bone('thumb', 3, h.s), bone(f, 2, h.s)) for f in over)
            return 2.0 * (mm(g) - 0.8) ** 2
        x, th, _ = _thumb_to(h, base, target, x0, extra=extra)
        return _tight(h, th)

    def fist_s(h):
        base = tuck(h, {}, ('index', 'middle', 'ring', 'pinky'))
        return thumb_over(h, base, ('index', 'middle'))

    def point(h):
        base = tuck(h, {'index': _f(STRAIGHT, -3.0)}, ('middle', 'ring', 'pinky'))
        return thumb_over(h, base, ('middle', 'ring'))

    def touch(finger, others_flex=STRAIGHT, others_yaw=SPREAD_YAW, f_x0=(35, 40, 20), others_spec=None):
        # others_spec: optional {finger: spec} for the other fingers (e.g. close_fingers output),
        # used as is instead of others_flex / others_yaw
        def b(h):
            fingers = [f for f in ('index', 'middle', 'ring', 'pinky') if f != finger]
            spec = others_spec(h) if callable(others_spec) else others_spec

            def make(x):
                sp = {f: (dict(spec[f]) if spec else _f(others_flex, others_yaw[f])) for f in fingers}
                sp[finger] = _f((x[0], x[1], x[2]), others_yaw[finger] * 0.5)
                sp['thumb'] = thumb_spec(x[3:8])
                return build(h, sp)

            def cost(sh, M):
                g = piece_gap(h, M, bone('thumb', 3, h.s), bone(finger, 3, h.s))
                tip_d = (h.tip(M, 'thumb') - h.tip(M, finger)).length
                return (mm(g) - 0.6) ** 2 + 0.05 * mm(tip_d) ** 2
            x, sh, c = _multi(h, make, list(f_x0), cost)
            return sh
        return b

    def together(flex, thumb=None):
        def b(h):
            sp = together_spec(h, flex)
            if thumb == 'side':
                sp = thumb_side(h, sp)
            elif thumb:
                sp['thumb'] = thumb
            return _tight(h, build(h, sp))
        return b

    def v_shape(h):
        base = tuck(h, {'index': _f(STRAIGHT, 6.0), 'middle': _f(STRAIGHT, -14.0)}, ('ring', 'pinky'))
        return thumb_over(h, base, ('ring', 'pinky'))

    def _im_together(h):
        # index + middle straight and touching (close_fingers), as the start of U / NO_OPEN
        sp = {f: _f(STRAIGHT, _rest_yaw(h, f)) for f in ('index', 'middle')}
        return close_fingers(h, sp, ('index', 'middle'))

    def u_shape(h):
        base = tuck(h, _im_together(h), ('ring', 'pinky'))
        return thumb_over(h, base, ('ring', 'pinky'))

    def r_cross(h):
        # index crosses over the middle finger on the palm side: index yawed toward the pinky
        # and bent a little more at the knuckle, middle yawed toward the thumb
        base = tuck(h, {'index': _f((14, 0, 0), -16.0), 'middle': _f((0, 0, 0), 4.0)}, ('ring', 'pinky'))
        return thumb_over(h, base, ('ring', 'pinky'))

    def d_up(h):
        # index straight up; middle, ring, pinky curled onto the thumb tip
        def make(x):
            sp = {'index': _f(STRAIGHT, -3.0)}
            for f, k in (('middle', 1.0), ('ring', 1.05), ('pinky', 1.1)):
                sp[f] = _f((x[0] * k, x[1], x[2]), T[f])
            sp['thumb'] = thumb_spec(x[3:8])
            return build(h, sp)

        def cost(sh, M):
            g = piece_gap(h, M, bone('thumb', 3, h.s), bone('middle', 3, h.s))
            return (mm(g) - 0.6) ** 2 + 0.05 * mm((h.tip(M, 'thumb') - h.tip(M, 'middle')).length) ** 2
        x, sh, c = _multi(h, make, [55, 60, 30], cost)
        return _tight(h, sh)

    def o_flat(h, oval=False):
        # all four fingertips on the thumb tip (EAT form); oval=True: a rounder O (GOOD_EVENING)
        fs = ('index', 'middle', 'ring', 'pinky')

        def make(x):
            sp = {}
            for i, f in enumerate(fs):
                mcp, pip, yaw = x[3 * i:3 * i + 3]
                sp[f] = _f((mcp, pip, pip * (0.9 if oval else 0.5)), yaw)
            sp['thumb'] = thumb_spec(x[12:17])
            return build(h, sp)

        def cost(sh, M):
            t = h.tip(M, 'thumb')
            c = 0.0
            for f, w in (('index', 1.0), ('middle', 1.0), ('ring', 0.8), ('pinky', 0.6)):
                c += w * max(0.0, mm((h.tip(M, f) - t).length) - (18.0 if f in ('ring', 'pinky') else 12.0)) ** 2
            g = piece_gap(h, M, bone('thumb', 3, h.s), bone('middle', 3, h.s))
            return c + 0.5 * (mm(g) - 0.6) ** 2
        x0 = [45, 35, 2, 48, 35, -6, 52, 35, -14, 56, 35, -22]
        best = None
        for sd in THUMB_SEEDS[:4]:
            r = solve(h, make, x0 + list(sd), cost, step=8.0, min_step=0.5, iters=900)
            if best is None or r[2] < best[2]:
                best = r
        return _tight(h, best[1])

    def mid_bent(h):
        sp = {'index': _f(STRAIGHT, SPREAD_YAW['index']), 'middle': _f((48, 25, 10), -6.0),
              'ring': _f(STRAIGHT, SPREAD_YAW['ring']), 'pinky': _f(STRAIGHT, SPREAD_YAW['pinky']),
              'thumb': {'dir': (0.85, 0.5, 0.15), 'flex': (5, 5)}}
        return _tight(h, build(h, sp))

    def open5_soft(h):
        sp = {f: _f((4, 4, 2), SPREAD_YAW[f]) for f in ('index', 'middle', 'ring', 'pinky')}
        sp['thumb'] = {'dir': (0.88, 0.47, 0.05), 'flex': (4, 4)}
        return _tight(h, build(h, sp))

    def no_open(h):
        sp = tuck(h, _im_together(h), ('ring', 'pinky'))
        sp['thumb'] = {'dir': (0.8, 0.55, 0.25), 'flex': (5, 5)}
        return _tight(h, build(h, sp))

    def no_closed(h):
        rp = tuck(h, {}, ('ring', 'pinky'))

        def make(x):
            sp = {'index': _f((x[0], x[1], x[2]), T['index'] + 1.5),
                  'middle': _f((x[0] + 3, x[1], x[2]), T['middle'] - 1.0),
                  'ring': rp['ring'], 'pinky': rp['pinky']}
            sp['thumb'] = thumb_spec(x[3:8])
            return build(h, sp)

        def cost(sh, M):
            t = h.tip(M, 'thumb')
            c = max(0.0, mm((h.tip(M, 'index') - t).length) - 14.0) ** 2
            c += max(0.0, mm((h.tip(M, 'middle') - t).length) - 16.0) ** 2
            g = piece_gap(h, M, bone('thumb', 3, h.s), bone('index', 3, h.s))
            return c + (mm(g) - 0.6) ** 2
        x, sh, c = _multi(h, make, [45, 30, 10], cost)
        return _tight(h, sh)

    # ---- stage 3-6 additions (SIGN_FIX_PLAN.md 1.5)

    def _fist(h):
        return tuck(h, {}, ('index', 'middle', 'ring', 'pinky'))

    def thumbs_up(h):
        # "LIKE": four tucked, thumb straight out of the thumb side of the fist, clear of the index
        # (a solved thumb curled back into the fist; a fixed direction reads as "LIKE": tip ~10 cm
        # out to the thumb side and level with the index knuckle, no penetration)
        sp = dict(_fist(h))
        sp['thumb'] = {'dir': (0.85, 0.5, -0.05), 'flex': (5, 3)}
        return _tight(h, build(h, sp))

    def fist_a(h):
        # four tucked, thumb straight along the side of the curled index (thumb visible from the side)
        base = _fist(h)

        def target(hh, M):
            pb = M[bone('index', 2, h.s)]
            return pb @ Vector((0.011, h.length[bone('index', 2, h.s)] * 0.6, -0.004))

        def extra(sh, M):
            g = min(piece_gap(h, M, bone('thumb', kk, h.s), bone('index', kk2, h.s)) for kk in (2, 3) for kk2 in (1, 2))
            return 2.0 * (mm(g) - 1.0) ** 2
        x, th, _ = _thumb_to(h, base, target, (20, 0, 5, 5, 0), extra=extra,
                             seeds=[(20, 0, 5, 5, 0), (30, -10, 5, 5, 0), (15, 10, 10, 5, -20), (25, 5, 0, 0, 20)])
        return _tight(h, th)

    def index_thumb(h):
        # index straight; thumb straight and flat along the index's thumb side, both pointing the
        # same way; three tucked. (A thumb under the index, on its palm side, can't get past the
        # tucked middle finger: 2-7 mm inside it for every direction tried.)
        base = tuck(h, {'index': _f(STRAIGHT, -3.0)}, ('middle', 'ring', 'pinky'))
        return _tight(h, build(h, thumb_side(h, base)))

    def cup_c(h):
        # fingers together, curved as if holding a cup; thumb opposite them
        sp = together_spec(h, (32, 38, 18))

        def target(hh, M):
            i2 = M[bone('index', 2, h.s)].translation
            return i2 + Vector((0.012, 0.0, 0.048))
        x, th, _ = _thumb_to(h, sp, target, (40, 40, 15, 10, -60))
        return _tight(h, th)

    def point_hook(h):
        base = tuck(h, {'index': _f((12, 75, 55), -3.0)}, ('middle', 'ring', 'pinky'))
        return thumb_over(h, base, ('middle', 'ring'))

    def m_thumb(h):
        # fist, thumb across the fingers with its tip in the gap between ring and pinky
        base = _fist(h)

        def target(hh, M):
            pts = [M[bone(f, 2, h.s)] @ Vector((0, h.length[bone(f, 2, h.s)] * 0.5, 0)) for f in ('ring', 'pinky')]
            return (pts[0] + pts[1]) / 2 + Vector((0.0, 0.010, 0.009))

        def extra(sh, M):
            g = min(piece_gap(h, M, bone('thumb', 3, h.s), bone(f, 2, h.s)) for f in ('index', 'middle', 'ring', 'pinky'))
            return 2.0 * (mm(g) - 0.8) ** 2
        x, th, _ = _thumb_to(h, base, target, None, extra=extra)
        return _tight(h, th)

    def claw_up(h):
        sp = together_spec(h, (40, 50, 30))
        sp['thumb'] = {'dir': (0.8, 0.45, 0.4), 'flex': (15, 15)}
        return _tight(h, build(h, sp))

    # ---- A-Z fingerspelling additions (2026-12-14)

    def thumb_gap(f1, f2):
        # fist, thumb across the fingers with its tip in the gap between f1 and f2 (T, N; M = M_THUMB)
        def b(h):
            base = _fist(h)

            def target(hh, M):
                pts = [M[bone(f, 2, h.s)] @ Vector((0, h.length[bone(f, 2, h.s)] * 0.5, 0)) for f in (f1, f2)]
                return (pts[0] + pts[1]) / 2 + Vector((0.0, 0.010, 0.009))

            def extra(sh, M):
                g = min(piece_gap(h, M, bone('thumb', 3, h.s), bone(f, 2, h.s)) for f in ('index', 'middle', 'ring', 'pinky'))
                return 2.0 * (mm(g) - 0.8) ** 2
            x, th, _ = _thumb_to(h, base, target, None, extra=extra)
            return _tight(h, th)
        return b

    def pinky_i(h):
        # I / J: pinky straight up, three tucked, thumb across the index/middle
        base = tuck(h, {'pinky': _f(STRAIGHT, -12.0)}, ('index', 'middle', 'ring'))
        return thumb_over(h, base, ('index', 'middle'))

    def y_shape(h):
        # Y: pinky straight and spread, thumb straight out to the side, three tucked
        sp = tuck(h, {'pinky': _f(STRAIGHT, -24.0)}, ('index', 'middle', 'ring'))
        sp['thumb'] = {'dir': (0.85, 0.5, -0.05), 'flex': (5, 3)}
        return _tight(h, build(h, sp))

    def l_shape(h):
        # L: index straight, thumb straight out to the side (right angle), three tucked
        sp = tuck(h, {'index': _f(STRAIGHT, -3.0)}, ('middle', 'ring', 'pinky'))
        sp['thumb'] = {'dir': (0.92, 0.38, 0.0), 'flex': (3, 2)}
        return _tight(h, build(h, sp))

    def k_shape(h):
        # K / P: index straight, middle straight and apart, thumb tip on the middle finger's base
        base = tuck(h, {'index': _f(STRAIGHT, 6.0), 'middle': _f((20, 0, 0), -14.0)}, ('ring', 'pinky'))
        x, th, _ = _thumb_to(h, base, lambda hh, M: ('gap', bone('middle', 1, h.s)), None, gap=0.0008)
        return _tight(h, th)

    def f_shape(h):
        # middle, ring, pinky straight and touching (close_fingers); index tip on the thumb tip
        sp = together_spec(h, STRAIGHT, fingers=('middle', 'ring', 'pinky'))
        return touch('index', STRAIGHT, TOGETHER_YAW, others_spec=sp)(h)

    def point_in(h):
        # IX-1 ("I"): POINT with the index bent ~80 deg at the knuckle toward the palm side, so a
        # hand held sideways in front of the chest points into the chest
        base = tuck(h, {'index': _f((80, 4, 0), -3.0)}, ('middle', 'ring', 'pinky'))
        return thumb_over(h, base, ('middle', 'ring'))

    def e_shape(h):
        # E: four fingers bent down at the middle joints, tips resting on the thumb across the palm
        sp = together_spec(h, (30, 95, 70))
        x, th, _ = _thumb_to(h, sp, lambda hh, M: ('gap', bone('middle', 3, h.s)), None, gap=0.0008)
        return _tight(h, th)

    return {
        'THUMBS_UP': (thumbs_up, '"LIKE": four tucked, thumb straight up out of the fist'),
        'FIST_A': (fist_a, 'four tucked, thumb straight along the side of the index'),
        'INDEX_THUMB': (index_thumb, 'index straight, thumb straight under it on its palm side, three tucked'),
        'CUP_C': (cup_c, 'fingers together and curved, thumb opposite: holding a cup'),
        'BENT_B_SLIGHT': (together((25, 6, 3), 'side'), 'four straight together, bent ~25 deg at the knuckles, thumb at the side'),
        'POINT_HOOK': (point_hook, 'index hooked (X), three tucked, thumb over middle/ring'),
        'M_THUMB': (m_thumb, 'fist, thumb tip in the gap between ring and pinky'),
        'CLAW_UP': (claw_up, 'fingers together and half closed, thumb opposed (closing flat hand)'),
        'FIST_S': (fist_s, 'four fingers tucked, thumb across the index/middle middle phalanges'),
        'POINT': (point, 'index straight, three tucked, thumb over middle/ring'),
        'V': (v_shape, 'index + middle straight and apart, thumb over ring/pinky'),
        'U': (u_shape, 'index + middle straight and touching, thumb over ring/pinky'),
        'R_CROSS': (r_cross, 'index crossed over the middle, thumb over ring/pinky'),
        'D_UP': (d_up, 'index straight up, middle/ring/pinky curled onto the thumb tip'),
        'F': (f_shape, 'thumb + index tips touching, three straight together'),
        'TOUCH_8': (touch('middle'), 'thumb tip on the middle fingertip, others straight'),
        'TOUCH_7': (touch('ring'), 'thumb tip on the ring fingertip, others straight'),
        'TOUCH_6': (touch('pinky', f_x0=(40, 45, 20)), 'thumb tip on the pinky tip, others straight'),
        'FLAT_B': (together(STRAIGHT, 'side'),
                   'four straight together, thumb against the index side'),
        'BENT_B_90': (together((88, 2, 2), 'side'),
                      'four straight, bent 90 deg at the knuckles, together'),
        'OPEN_5_SOFT': (open5_soft, 'fingers straight with 5-10 mm gaps, thumb further out'),
        'O_FLAT': (o_flat, 'all four fingertips on the thumb tip (EAT form)'),
        'O_OVAL': (lambda h: o_flat(h, oval=True), 'thumb and fingers touching in a rounder oval O'),
        'MID_BENT': (mid_bent, 'middle finger bent forward, others straight'),
        'NO_OPEN': (no_open, 'index + middle straight together, thumb out'),
        'NO_CLOSED': (no_closed, 'index + middle tips on the thumb tip'),
        'T_THUMB': (thumb_gap('index', 'middle'), 'fist, thumb tip in the gap between index and middle (T)'),
        'N_THUMB': (thumb_gap('middle', 'ring'), 'fist, thumb tip in the gap between middle and ring (N)'),
        'PINKY_I': (pinky_i, 'pinky straight, three tucked, thumb across index/middle (I, J)'),
        'Y': (y_shape, 'pinky and thumb straight out, three tucked (Y)'),
        'L': (l_shape, 'index straight, thumb straight out at a right angle, three tucked (L)'),
        'K': (k_shape, 'index + middle straight and apart, thumb tip on the middle finger base (K, P)'),
        'POINT_IN': (point_in, 'as POINT, index bent ~80 deg at the knuckle toward the palm (IX-1 pointing at the chest)'),
        'E': (e_shape,'four fingers bent at the middle joints, tips on the thumb across the palm (E)'),
    }


def from_action(action, frame, s='R'):
    """Right-hand shape copied from a baked action at a frame (e.g. the approved THREE)."""
    arm = bpy.data.objects[ARMATURE]
    ad = arm.animation_data
    old, sc = ad.action, bpy.context.scene
    oldf = sc.frame_current
    ad.action = bpy.data.actions[action]
    sc.frame_set(frame)
    sh = {n: arm.pose.bones[n].rotation_quaternion.copy() for n in bones(s)}
    ad.action = old
    sc.frame_set(oldf)
    return sh if s == 'R' else mirror_shape(sh, 'R')


def build_library(names=None, extra=None, path=LIBRARY):
    """Solve presets (all, or `names`) for the right hand and store them; extra: {name:
    (shape_R, about)} added as is (e.g. from_action copies). Returns {name: stats}."""
    import time
    lib = load_library(path)
    hand = Hand('R')
    specs = library_specs()
    stats = {}
    for name in (names or list(specs)):
        t = time.time()
        sh = specs[name][0](hand)
        lib[name] = {'about': specs[name][1], 'R': {n: list(q) for n, q in sh.items()}}
        stats[name] = {'pen_mm': round(hand.penetration(sh) * 1000, 2), 'sec': round(time.time() - t, 1)}
    for name, (sh, about) in (extra or {}).items():
        lib[name] = {'about': about, 'R': {n: list(q) for n, q in sh.items()}}
        stats[name] = {'pen_mm': round(hand.penetration(sh) * 1000, 2)}
    data = {'version': 1, 'about': 'Handshape library (right hand; left = mirror). Built by handshapes.build_library().',
            'shapes': {k: lib[k] for k in sorted(lib)}}
    with open(path, 'w', encoding='utf-8', newline='\n') as fh:
        json.dump(data, fh, indent=1)
    return stats


def preview_sheet(names, out_file, s='R', pct=45, library=None, scale=0.2):
    """Close-ups of library shapes on the rest-pose avatar: per shape a view onto the back of
    the hand, the palm, the thumb side and the fingertips (4 tiles per shape, one shape per row), with the
    name in the corner. The armature's action and pose are restored afterwards."""
    p = os.path.join(HERE, 'render_retarget.py')
    rr = {}
    exec(compile(open(p, encoding='utf-8').read(), p, 'exec'), rr)
    arm = bpy.data.objects[ARMATURE]
    ad = arm.animation_data
    old_action = ad.action if ad else None
    sc = bpy.context.scene
    P = arm.pose.bones
    saved = {pb.name: (pb.rotation_mode, pb.rotation_quaternion.copy()) for pb in P}
    lib = library if library is not None else load_library()
    tmp = os.path.join(os.path.dirname(out_file), '_hs_tiles')
    os.makedirs(tmp, exist_ok=True)
    tiles = []
    try:
        if ad:
            ad.action = None
        for pb in P:
            pb.rotation_mode = 'QUATERNION'
            pb.rotation_quaternion = Quaternion()
        # arm straight out to the side, palm down, so nothing hides the hand
        out_dir = Vector((-1.0, 0.0, 0.0)) if s == 'R' else Vector((1.0, 0.0, 0.0))
        for n in ('upper_arm.' + s, 'forearm.' + s, 'hand.' + s):
            bpy.context.view_layer.update()
            pb = P[n]
            m = pb.matrix.copy()
            rot = m.to_3x3().normalized()
            cur = (rot @ Vector((0, 1, 0))).normalized()
            q = cur.rotation_difference(out_dir)
            new = (q.to_matrix() @ rot).to_4x4()
            new.translation = m.translation
            pb.matrix = new
            bpy.context.view_layer.update()
            pb.location = (0, 0, 0)
            pb.scale = (1, 1, 1)
        bpy.context.view_layer.update()
        hz = (P['hand.' + s].matrix.to_3x3().normalized() @ Vector((0, 0, 1)))
        twist = Quaternion((0, 1, 0), hz.angle(Vector((0, 0, -1))) * (1 if hz.y > 0 else -1))
        P['hand.' + s].rotation_quaternion = P['hand.' + s].rotation_quaternion @ twist
        bpy.context.view_layer.update()
        with rr['_Saved']():
            sc.render.resolution_percentage = pct
            rr['_image_mode'](sc.render, False)
            for name in names:
                sh = preset(name, s, lib)
                for n, q in sh.items():
                    P[n].rotation_quaternion = q
                bpy.context.view_layer.update()
                hm = arm.matrix_world @ P['hand.' + s].matrix
                c = hm @ Vector((0, 0.13, 0.02))
                R = hm.to_3x3().normalized()
                views = (-R.col[2], R.col[2], R.col[0] * (1 if s == 'R' else -1), R.col[1])
                for k, d in enumerate(views):
                    cam = rr['_setup']('solo')
                    cam.data.ortho_scale = scale
                    cam.location = c + d.normalized() * 1.0
                    cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
                    txt = None
                    if k == 0:
                        cu = bpy.data.curves.new('_hs_label', 'FONT')
                        cu.body = name
                        cu.size = 0.012
                        txt = bpy.data.objects.new('_hs_label', cu)
                        sc.collection.objects.link(txt)
                        txt.parent = cam
                        txt.location = (-0.095, 0.045, -0.2)
                        mat = bpy.data.materials.get('_sheet_label_mat') or bpy.data.materials.new('_sheet_label_mat')
                        mat.diffuse_color = (0.95, 0.45, 0.1, 1)
                        cu.materials.append(mat)
                    f = os.path.join(tmp, '%s_%d.png' % (name, k))
                    sc.render.filepath = f
                    bpy.ops.render.render(write_still=True)
                    tiles.append(f)
                    if txt:
                        data = txt.data
                        bpy.data.objects.remove(txt, do_unlink=True)
                        bpy.data.curves.remove(data)
    finally:
        for pb in P:
            m, q = saved[pb.name]
            pb.rotation_quaternion = q
            pb.rotation_mode = m
            pb.location = (0, 0, 0)
            pb.scale = (1, 1, 1)
        if ad:
            ad.action = old_action
    rr['contact_sheet'](tiles, 4, out_file)
    for t in tiles:
        os.remove(t)
    try:
        os.rmdir(tmp)
    except OSError:
        pass
    return out_file
