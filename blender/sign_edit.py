"""SignSync - per-sign corrections on top of the landmark retarget (see SIGN_FIX_PLAN.md).

retarget_landmarks.bake_sample() reads `sign_overrides.json` and, for a sign that has an entry,
calls run_hook(<hook>, entry, ctx) at fixed points of the bake. A sign without an entry is baked
exactly as before (this module isn't even loaded).

Entry format (sign_overrides.json -> "signs" -> "<LABEL>"):

    {"note": "free text",
     "ops": [{"op": "<operator>", ...operator arguments...}, ...]}

Hooks, in bake order, with what `ctx` holds:
    take        after loading + gap filling:  frames, info, label
    targets     after smooth_targets:         frames, info, label   (f['_tgtL'/'_tgtR'] = (wrist, elbow))
    hands       after precompute_hands:       frames, info, label, pose(f)   (f['_hqS'] hand rot, f['_fqS'] finger rots)
    leads       after lead-in/out are added:  allf, n_in, n_out, info, label
    corrections after contact/collision solve, before the fade to rest: allf, corrs, n_in, n_out, info, label,
                collider, pose(f, corr); then settle_spots and the deferred touch measurements
    pose        each final frame, after posing, before keying: f, i, frame, corr, n_in, n_out, info, label

Operators are registered with @op(name, hook) (stage 1: 'noop', which exercises every hook
without changing anything); the real operators come in later stages.

Also here: gesture phases (find_phases / action_phases) and the held-handshape measures used by
motion_metrics.finger_report().

Run inside Blender:
    ns = {}; exec(compile(open(PATH, encoding='utf-8').read(), PATH, 'exec'), ns)
    ns['action_phases']('sign_CAN')
"""
import bpy
import json
import math
import os
from mathutils import Quaternion, Vector

HERE = r'C:\Users\johng\Documents\Softwares\SignSync\blender'
OVERRIDES = os.path.join(HERE, 'sign_overrides.json')
HOOKS = ('take', 'targets', 'hands', 'leads', 'corrections', 'pose')
ENTRY_KEYS = {'note', 'ops'}
SIDES = ('L', 'R')
FINGERS = ('thumb', 'index', 'middle', 'ring', 'pinky')


def finger_bone_names(s):
    return ['%s_0%d.%s' % (f, k, s) for f in FINGERS for k in (1, 2, 3)]


# ---------------------------------------------------------------- overrides

OPS = {}


def op(name, hook):
    assert hook in HOOKS, hook

    def reg(fn):
        OPS[name] = (hook, fn)
        return fn
    return reg


@op('noop', 'pose')
def _noop(o, ctx):
    """Does nothing; used to check that a sign with an entry still bakes identically."""
    return None


def _handshapes():
    p = os.path.join(HERE, 'handshapes.py')
    ns = {}
    exec(compile(open(p, encoding='utf-8').read(), p, 'exec'), ns)
    return ns


def _sides(o):
    s = o.get('side', 'both')
    return SIDES if s == 'both' else (s,)


def _take_frames(frames, s):
    """Indices of the frames where hand s is active: its finger rotations once precompute_hands has
    run ('hands' hook on), its wrist target before that ('targets' hook)."""
    if any(f.get('_fqL') or f.get('_fqR') for f in frames):
        return [i for i, f in enumerate(frames) if f.get('_fq' + s)]
    return [i for i, f in enumerate(frames) if ('_tgt' + s) in f]


def _phase_range(o, frames, s, idx):
    """Take-frame indices (into idx) the op covers: 'phase': 'all' (default), k (1-based gesture
    from find_phases on the take's handshapes), or [a, b] (shares 0..1 of the take)."""
    ph = o.get('phase', 'all')
    n = len(idx)
    if ph == 'all':
        return 0, n - 1
    if isinstance(ph, list):
        return int(round(ph[0] * (n - 1))), int(round(ph[1] * (n - 1)))
    res = find_phases([frames[i]['_fq' + s] for i in idx], 0)['phases']
    if not 1 <= ph <= len(res):
        raise ValueError('%s: phase %s, the take has %d gestures on %s' % (o, ph, len(res), s))
    p = res[ph - 1]
    return p['start'], p['end']


@op('handshape', 'hands')
def _handshape(o, ctx):
    """Hold a library handshape: {"op": "handshape", "shape": NAME, "side": "R"|"L"|"both",
    "phase": "all"|k|[a, b], "keep": [fingers left from the take], "blend": frames}.
    Inside the range the fingers take the preset; `blend` frames at an inner range edge ease
    from/to the take (no blend at the take's start/end: the lead-in/out does that)."""
    hs = _handshapes()
    frames = ctx['frames']
    keep = set(o.get('keep', ()))
    blend = int(o.get('blend', 4))
    for s in _sides(o):
        idx = _take_frames(frames, s)
        if not idx:
            continue
        a, b = _phase_range(o, frames, s, idx)
        sh = hs['preset'](o['shape'], s)
        sh = {n: q for n, q in sh.items() if n.split('_0')[0] not in keep}
        for j in range(a, b + 1):
            w = 1.0
            if blend and a > 0 and j - a < blend:
                w = min(w, (j - a + 1) / (blend + 1))
            if blend and b < len(idx) - 1 and b - j < blend:
                w = min(w, (b - j + 1) / (blend + 1))
            f = frames[idx[j]]
            cur = f['_fq' + s]
            f['_fq' + s] = {n: (cur[n].slerp(sh[n], w) if n in sh else cur[n]) for n in cur}


@op('handshape_blend', 'hands')
def _handshape_blend(o, ctx):
    """Two library shapes, mixed per frame by how far apart two fingertips are in the take:
    {"op": "handshape_blend", "side": ..., "open": NAME, "closed": NAME,
     "tips": ["index", "thumb"], "range_mm": [closed_at, open_at]}. Keeps the take's timing of
    opening and closing with clean shapes (NO)."""
    hs = _handshapes()
    frames = ctx['frames']
    near, far = o.get('range_mm', (20.0, 50.0))
    t1, t2 = o.get('tips', ('index', 'thumb'))
    for s in _sides(o):
        idx = _take_frames(frames, s)
        if not idx:
            continue
        hand = hs['Hand'](s)
        A, B = hs['preset'](o['open'], s), hs['preset'](o['closed'], s)
        ws = []
        for i in idx:
            M = hand.fk(frames[i]['_fq' + s])
            d = (hand.tip(M, t1) - hand.tip(M, t2)).length * 1000
            ws.append(min(1.0, max(0.0, (d - near) / (far - near))))
        ws = _gauss(ws, 1.5)
        for i, w in zip(idx, ws):
            frames[i]['_fq' + s] = {n: B[n].slerp(A[n], w) for n in A}


# ---------------------------------------------------------------- stage 3: placement, orientation, body contact

_BS = {}


def _spots():
    """body_spots.py namespace (loaded once per bake module)."""
    if not _BS:
        p = os.path.join(HERE, 'body_spots.py')
        exec(compile(open(p, encoding='utf-8').read(), p, 'exec'), _BS)
    return _BS


def _profile(o, frames, s, n_before=0, total=None, ease_default=6):
    """Per-frame weight 0..1 of an op over a frame list: 1 inside its window ('phase' as in
    _phase_range, on take frames), eased in/out over 'ease' frames outside it. frames: the take
    frames (their indices are offset by n_before inside a list of length total)."""
    total = total if total is not None else len(frames)
    idx = _take_frames(frames, s)
    w = [0.0] * total
    if not idx:
        return w, None
    a, b = _phase_range(o, frames, s, idx)
    a, b = n_before + idx[a], n_before + idx[b]
    ease = int(o.get('ease', ease_default))
    for i in range(total):
        if a <= i <= b:
            w[i] = 1.0
        elif ease > 0 and i < a and a - i <= ease:
            w[i] = _ease(1 - (a - i) / (ease + 1))
        elif ease > 0 and i > b and i - b <= ease:
            w[i] = _ease(1 - (i - b) / (ease + 1))
    return w, (a, b)


_AXIS = {'supinate': 'Y', 'flex': 'X', 'radial': 'Z'}


def _roll_q(s, axis, deg):
    """Hand-local rotation: 'supinate' (+ = palm turns toward the thumb side, i.e. palm down ->
    palm up), 'flex' (+ = fingers bend toward the palm side), 'radial' (+ = fingers swing toward
    the thumb side). Same meaning on both hands (mirrored axes): the palm faces local +Z, the
    thumb side is local -X on the left hand and +X on the right."""
    a = math.radians(deg)
    if axis == 'supinate':
        return Quaternion((0, 1, 0), a if s == 'R' else -a)
    if axis == 'flex':
        return Quaternion((1, 0, 0), a)
    if axis == 'radial':
        return Quaternion((0, 0, 1), a if s == 'L' else -a)
    raise ValueError('roll axis %r (supinate, flex, radial)' % axis)


@op('roll', 'hands')
def _roll(o, ctx):
    """Turn the hand about its own axes: {"op": "roll", "side": ..., "axis": "supinate"|"flex"|
    "radial", "deg": d, "phase": ..., "ease": frames}. Several rolls apply in order."""
    frames = ctx['frames']
    for s in _sides(o):
        w, win = _profile(o, frames, s)
        osc = float(o.get('osc', 0))
        for i, (f, wi) in enumerate(zip(frames, w)):
            if wi > 0 and ('_hq' + s) in f:
                deg = o['deg']
                if osc and win:                  # oscillating roll: deg * sin, osc cycles over the window
                    u = (i - win[0]) / max(1, win[1] - win[0])
                    deg = deg * math.sin(2 * math.pi * osc * u)
                f['_hq' + s] = (f['_hq' + s] @ _roll_q(s, o['axis'], deg * wi)).normalized()


def _hand_axes(hq, s):
    """World (armature) finger direction Y and palm normal Z of an armature-space hand rotation."""
    M = hq.to_matrix()
    return (M @ Vector((0, 1, 0))).normalized(), (M @ Vector((0, 0, 1))).normalized()


def _dir(o, key, s):
    d = Vector(o[key])
    if o.get('mirror', True) and s == 'L':      # directions are given for the right hand
        d.x = -d.x
    return d.normalized()


@op('aim', 'hands')
def _aim(o, ctx):
    """Swing the hand so its finger direction (bone Y: wrist -> knuckles) turns toward a world
    direction: {"op": "aim", "side": ..., "dir": [x, y, z] (given for the right hand, mirrored for
    the left), "amount": share of the way 0..1, "max_deg": cap, "phase": ..., "ease": frames};
    "level": true instead of dir: fingers to horizontal, keeping their heading (STOP's base hand).
    Avatar space: +x = avatar's left, -y = forward (toward the camera), +z = up."""
    frames = ctx['frames']
    for s in _sides(o):
        w, _ = _profile(o, frames, s)
        level = o.get('level', False)
        tgt0 = None if level else _dir(o, 'dir', s)
        k = float(o.get('amount', 1.0))
        cap = math.radians(float(o.get('max_deg', 90.0)))
        for f, wi in zip(frames, w):
            hq = f.get('_hq' + s)
            if wi <= 0 or hq is None:
                continue
            y, _ = _hand_axes(hq, s)
            if level:                         # fingers to horizontal, same heading
                tgt = Vector((y.x, y.y, 0.0))
                if tgt.length < 1e-4:
                    continue
                tgt.normalize()
            else:
                tgt = tgt0
            q = y.rotation_difference(tgt)
            ang = min(q.angle * k, cap) * wi
            if q.angle > 1e-6:
                f['_hq' + s] = (Quaternion(q.axis, ang) @ hq).normalized()


@op('palm', 'hands')
def _palm(o, ctx):
    """Twist the hand about its own finger axis so the palm turns toward a world direction (the
    finger direction stays): {"op": "palm", "side": ..., "dir": [x, y, z] (right hand; mirrored),
    "amount": 0..1, "max_deg": cap, "phase": ..., "ease": frames}. "back": true turns the back of
    the hand toward dir instead (UNDERSTAND, WHY: back of the hand to the camera); "face": "thumb"
    or "pinky" turns that edge of the hand toward dir (GOOD_EVENING's O seen through)."""
    frames = ctx['frames']
    for s in _sides(o):
        w, _ = _profile(o, frames, s)
        tgt = _dir(o, 'dir', s)
        face = o.get('face', 'back' if o.get('back') else 'palm')
        k = float(o.get('amount', 1.0))
        cap = math.radians(float(o.get('max_deg', 180.0)))
        for f, wi in zip(frames, w):
            hq = f.get('_hq' + s)
            if wi <= 0 or hq is None:
                continue
            y, z = _hand_axes(hq, s)
            # the side of the hand to turn: palm (+Z), back (-Z), thumb side (-X left / +X right),
            # pinky side; all turn about the finger axis y
            if face == 'back':
                z = -z
            elif face in ('thumb', 'pinky'):
                xs = (hq.to_matrix() @ Vector((-1 if s == 'L' else 1, 0, 0))).normalized()
                z = xs if face == 'thumb' else -xs
            t = tgt - y * tgt.dot(y)               # target projected onto the plane the palm turns in
            if t.length < 1e-4:
                continue
            t.normalize()
            ang = math.atan2(z.cross(t).dot(y), z.dot(t))
            ang = max(-cap, min(cap, ang * k)) * wi
            f['_hq' + s] = (Quaternion(y, ang) @ hq).normalized()


@op('smooth', 'targets')
def _smooth(o, ctx):
    """Extra smoothing of the wrist path (and elbow hint) inside a phase: {"op": "smooth", "side":
    ..., "sigma": frames, "phase": ..., "ease": frames} (a jittery sign phase: DRINK)."""
    frames = ctx['frames']
    sig = float(o.get('sigma', 3.0))
    for s in _sides(o):
        idx = [i for i, f in enumerate(frames) if ('_tgt' + s) in f]
        if not idx:
            continue
        w, _ = _profile(o, frames, s)
        T = [frames[i]['_tgt' + s][0] for i in idx]
        E = [frames[i]['_tgt' + s][1] for i in idx]
        sm = [_gauss([v[k] for v in T], sig) for k in range(3)]
        se = [_gauss([v[k] for v in E], sig) for k in range(3)]
        for j, i in enumerate(idx):
            wi = w[i]
            if wi <= 0:
                continue
            t = Vector((sm[0][j], sm[1][j], sm[2][j]))
            e = Vector((se[0][j], se[1][j], se[2][j]))
            frames[i]['_tgt' + s] = (T[j].lerp(t, wi), E[j].lerp(e, wi))


@op('place', 'hands')
def _place(o, ctx):
    """Whole-sign placement before the lead-in/out and the contact/collision solve: the hand point
    (or, with "both_mid", the midpoint of both hands' points) is brought to a body spot at the
    frame of the window that needs the least move, and that one offset moves the window (wrist
    target and elbow hint), eased in/out inside the take: {"op": "place", "side": ..., "point":
    ..., "spot": ..., "gap": m, "axes": "xyz", "both_mid": false, "phase": ..., "ease": frames}.
    The leads are then built to and from the moved sign, and the collision solve keeps it out of
    the body (BOY, HEARING, FRIEND, WHERE, SAD, WRONG)."""
    bs = _spots()
    frames, pose = ctx['frames'], ctx['pose']
    axes = o.get('axes', 'xyz')
    gap = float(o.get('gap', 0.0))
    sides = SIDES if o.get('both_mid') else _sides(o)
    ref_side = 'R' if o.get('both_mid') else None
    for s in ([ref_side] if ref_side else sides):
        w, win = _profile(o, frames, s, ease_default=8)
        if not win:
            continue
        # ease only inside the take: the leads are built from the moved first/last frames
        a, b = win
        ease = int(o.get('ease', 8))
        if a == 0 or b == len(frames) - 1:
            for i in range(len(frames)):
                w[i] = 1.0 if a <= i <= b else w[i]
        idx = [i for i in range(a, b + 1) if ('_tgt' + s) in frames[i]]
        step = max(1, len(idx) // 25)
        best = None
        for i in idx[::step]:
            pose(frames[i])
            if o.get('both_mid'):
                p = sum((bs['hand_point'](ss, o['point'])[0] for ss in SIDES), Vector()) / 2
                tgt = bs['spot'](o['spot'])[0]
            else:
                tgt, p = bs['touch_target'](s, o['point'], o['spot'], gap)
            d = _axes_mask(tgt - p, axes)
            if best is None or d.length < best.length:
                best = d
        for ss in (sides if o.get('both_mid') else [s]):
            for i, f in enumerate(frames):
                if w[i] > 0 and ('_tgt' + ss) in f:
                    T, E = f['_tgt' + ss]
                    f['_tgt' + ss] = (T + best * w[i], E + best * w[i])
        ctx['info'].setdefault('placements', []).append({'side': s, 'point': o['point'], 'spot': o['spot'],
                                                          'offset_mm': [round(x * 1000) for x in best]})


@op('hold_orient', 'hands')
def _hold_orient(o, ctx):
    """Keep the hand orientation fixed from a frame on (GIRL: no extra roll after the head):
    {"op": "hold_orient", "side": ..., "from": share 0..1 of the take, "blend": frames}."""
    frames = ctx['frames']
    blend = int(o.get('blend', 4))
    for s in _sides(o):
        idx = [i for i in _take_frames(frames, s) if ('_hq' + s) in frames[i]]
        if not idx:
            continue
        k = idx[int(round(o['from'] * (len(idx) - 1)))]
        ref = frames[k]['_hq' + s].copy()
        for j in idx:
            if j <= k:
                continue
            u = min(1.0, (j - k) / max(1, blend))
            f = frames[j]
            f['_hq' + s] = f['_hq' + s].slerp(ref, _ease(u) if blend else 1.0)


@op('offset', 'targets')
def _offset(o, ctx):
    """Move the signing location (wrist target and elbow hint together, so the arm keeps its
    shape) by d = [dx, dy, dz] m (avatar space: +x = avatar's left, -y = forward, +z = up), or by
    "toward_midline" m for each hand: {"op": "offset", "side": ..., "d": [...], "phase": ...,
    "ease": frames}. Runs before the contact/collision solve, so it can't push a hand into the body."""
    frames = ctx['frames']
    for s in _sides(o):
        d = Vector(o.get('d', (0, 0, 0)))
        if 'out' in o:                         # sideways away from the midline, mirrored per hand
            d = d + Vector(((1 if s == 'L' else -1) * o['out'], 0, 0))
        w, _ = _profile(o, frames, s)
        for f, wi in zip(frames, w):
            if wi > 0 and ('_tgt' + s) in f:
                T, E = f['_tgt' + s]
                f['_tgt' + s] = (T + d * wi, E + d * wi)


def _axes_mask(v, axes):
    return Vector((v.x if 'x' in axes else 0.0, v.y if 'y' in axes else 0.0, v.z if 'z' in axes else 0.0))


def _surface_gap(collider, s, point):
    """Distance (m) from a point to the skinned surface of hand s (its hand and finger pieces)."""
    from mathutils.bvhtree import BVHTree
    side = collider.side[s]
    hid = set(side['hand_ids'])
    faces = [f for f in side['faces'] if all(i in hid for i in f)]
    pos = collider._skin(sorted(hid))
    order = sorted(hid)
    remap = {i: k for k, i in enumerate(order)}
    tree = BVHTree.FromPolygons([pos[i] for i in order], [tuple(remap[i] for i in f) for f in faces])
    hit, n, _, d = tree.find_nearest(point, 1.0)
    if hit is None:
        return None
    return -d if (point - hit).dot(n) < 0 else d


def _take_slice(ctx):
    allf, n_in, n_out = ctx['allf'], ctx['n_in'], ctx['n_out']
    return allf[n_in:len(allf) - n_out]


def _contact_frames(o, ctx, s):
    """Weights over allf for a 'corrections' op: 'when': 'face' (the take's detected face contact
    for that hand) or the op's 'phase' window (eased)."""
    allf, n_in = ctx['allf'], ctx['n_in']
    when = o.get('when')
    if when in ('face', 'near'):
        ease = int(o.get('ease', 6))
        if when == 'face':
            w = [f.get('_faceW', {}).get(s, 0.0) if f.get('_faceW') else 0.0 for f in allf]
            if max(w, default=0.0) < 0.5:
                raise ValueError('%s: %s has no face contact in the take; give a phase instead' % (o, s))
            on = [i for i, x in enumerate(w) if x >= 0.5]
            a, b = on[0], on[-1]
        else:
            # the stretch (inside the op's phase) where the hand point is within `near` m of its
            # closest approach to the spot: where the take's hand goes to that spot
            w0, win = _profile(o, _take_slice(ctx), s, n_in, len(allf), ease_default=0)
            if not win:
                return [0.0] * len(allf), None
            bs = _spots()
            d = {}
            for i in range(win[0], win[1] + 1):
                ctx['pose'](allf[i], ctx['corrs'][i])
                tgt, p = bs['touch_target'](s, o['point'], o['spot'], 0.0)
                d[i] = (tgt - p).length
            k = min(d, key=d.get)
            lim = d[k] + float(o.get('near', 0.02))
            a = b = k
            while a - 1 in d and d[a - 1] <= lim:
                a -= 1
            while b + 1 in d and d[b + 1] <= lim:
                b += 1
            if b - a < int(o.get('min_frames', 3)):          # widen a sharp minimum a little
                a, b = max(win[0], k - 1), min(win[1], k + 1)
        out = []
        for i in range(len(allf)):
            if a <= i <= b:
                out.append(1.0)
            elif ease and i < a and a - i <= ease:
                out.append(_ease(1 - (a - i) / (ease + 1)))
            elif ease and i > b and i - b <= ease:
                out.append(_ease(1 - (i - b) / (ease + 1)))
            else:
                out.append(0.0)
        return out, (a, b)
    return _profile(o, _take_slice(ctx), s, n_in, len(allf))


SPOT_SETTLE_TOL = 0.003     # m of body penetration left alone after the spot ops
SPOT_SETTLE_MAX = 0.12      # m, largest forward shift
_FWD = Vector((0.0, -1.0, 0.0))


TOUCH_BODY_TOL = 0.003      # m: on touch frames the rest of the hand may sink this far into the body


def _body_ok(ctx, s):
    ctx['collider'].penetration(False)
    return ctx['collider'].last_body <= TOUCH_BODY_TOL


def _hands_ok(ctx, s):
    return _hand_gap(ctx['collider'], s) >= -0.0015


def _lift_out(ctx, s, frames_idx, normal_fn, ok=None):
    """No pass-through beats an exact touch: on the given (touch) frames, a hand still inside the
    body by more than TOUCH_BODY_TOL moves out along the spot normal (normal_fn(i)) just enough
    (bisection, at most 8 cm); the lifts are spread over the neighbours (peak kept, light
    Gaussian). Returns the largest lift (m)."""
    allf, corrs, pose, collider = ctx['allf'], ctx['corrs'], ctx['pose'], ctx['collider']
    if collider is None:
        return 0.0
    ok = ok or _body_ok
    fr = sorted(set(frames_idx))
    need = {}
    for i in fr:
        pose(allf[i], corrs[i])
        if ok(ctx, s):
            continue
        n0 = normal_fn(i)
        best = None
        # the spot normal can point into the body elsewhere (under the chin: straight down into
        # the chest), so forward and the mix are tried too; the smallest lift wins
        for n in (n0, _FWD, (n0 + _FWD).normalized()):
            c = dict(corrs[i])
            c[s] = corrs[i][s] + n * 0.08
            pose(allf[i], c)
            if not ok(ctx, s):
                continue
            lo, hi = 0.0, 0.08
            for _ in range(7):
                m = (lo + hi) / 2
                c = dict(corrs[i])
                c[s] = corrs[i][s] + n * m
                pose(allf[i], c)
                if ok(ctx, s):
                    hi = m
                else:
                    lo = m
            if best is None or hi < best[0]:
                best = (hi, n)
        need[i] = best or (0.08, _FWD)
    if not need:
        return 0.0
    mags = [need.get(i, (0.0, None))[0] for i in fr]
    peak = [max(mags[max(0, k - 2):k + 3]) for k in range(len(mags))]
    sm = _gauss(peak, 1.0)
    big = 0.0
    for k, i in enumerate(fr):
        if sm[k] > 1e-5:
            n = need[i][1] if i in need else normal_fn(i)
            corrs[i][s] = corrs[i][s] + n * sm[k]
            big = max(big, sm[k])
    ctx['info'].setdefault('touch_lift_m', []).append(round(big, 4))
    return big


def _protect(ctx, s, frames_idx):
    ctx.setdefault('_protect', {}).setdefault(s, set()).update(frames_idx)


MAX_ELBOW_HINT = 0.6
MAX_SWIVEL = math.radians(20)
MAX_PROTRACT = math.radians(12)


def _settle_elbows(ctx, s, iters=6):
    """Upper arm (elbow half) pushed into the torso by the spot ops: the collider's elbow-only
    corrections (elbow hint, outward swivel, shoulder protraction; the wrist target is not moved,
    so placed hands and touches stay) are re-applied per frame, then smoothed over time."""
    allf, corrs, pose, collider = ctx['allf'], ctx['corrs'], ctx['pose'], ctx['collider']
    keys = ('e' + s, 's' + s, 'p' + s)
    deltas = []
    for i, f in enumerate(allf):
        d = {k: Vector() for k in keys}
        pose(f, corrs[i])
        res, _ = collider.push(False)
        if collider.last_body > SPOT_SETTLE_TOL and any(res[k].length > 1e-5 for k in keys):
            c = {k: v.copy() for k, v in corrs[i].items()}
            for _ in range(iters):
                for k in keys:
                    c[k] = c[k] + res[k]
                if c['e' + s].length > MAX_ELBOW_HINT:
                    c['e' + s] = c['e' + s].normalized() * MAX_ELBOW_HINT
                c['s' + s].x = min(max(c['s' + s].x, 0.0), MAX_SWIVEL)
                c['p' + s].x = min(max(c['p' + s].x, 0.0), MAX_PROTRACT)
                pose(f, c)
                res, _ = collider.push(False)
                if collider.last_body <= SPOT_SETTLE_TOL or not any(res[k].length > 1e-5 for k in keys):
                    break
            d = {k: c[k] - corrs[i][k] for k in keys}
        deltas.append(d)
    for k in keys:
        seq = [d[k] for d in deltas]
        lens = [v.length for v in seq]
        if not any(lens):
            continue
        pk = [seq[max(range(max(0, i - 2), min(len(seq), i + 3)), key=lambda j: lens[j])] for i in range(len(seq))]
        xs = [_gauss([v[a] for v in pk], 1.5) for a in range(3)]
        for i in range(len(allf)):
            corrs[i][k] = corrs[i][k] + Vector((xs[0][i], xs[1][i], xs[2][i]))


def settle_spots(ctx, sides):
    """After the spot ops (which run after the bake's own collision passes): frames where an
    edited arm is inside the body by more than SPOT_SETTLE_TOL get that hand moved forward
    (depth only, like the collider's forward exit) just enough, found by bisection; the shifts
    are spread over the neighbours (peak kept over +-3 frames, then a light Gaussian). Touch
    frames (to_spot pin / tap windows) are left as placed. Returns the largest shift (m)."""
    allf, corrs, pose, collider = ctx['allf'], ctx['corrs'], ctx['pose'], ctx['collider']
    if collider is None:
        return 0.0
    prot = ctx.get('_protect', {})
    big = 0.0
    for s in sides:
        _settle_elbows(ctx, s)
        dy = [0.0] * len(allf)
        for i, f in enumerate(allf):
            if i in prot.get(s, ()):
                continue
            pose(f, corrs[i])
            collider.penetration(False)
            if collider.last_body <= SPOT_SETTLE_TOL:
                continue
            lo, hi = 0.0, SPOT_SETTLE_MAX
            for _ in range(7):
                m = (lo + hi) / 2
                c = dict(corrs[i])
                c[s] = corrs[i][s] + _FWD * m
                pose(f, c)
                collider.penetration(False)
                if collider.last_body <= SPOT_SETTLE_TOL:
                    hi = m
                else:
                    lo = m
            dy[i] = hi
        if not any(dy):
            continue
        dy = [max(dy[max(0, i - 3):i + 4]) for i in range(len(dy))]
        dy = _gauss(dy, 1.5)
        for i, v in enumerate(dy):
            if v > 1e-5 and i not in prot.get(s, ()):
                corrs[i][s] = corrs[i][s] + _FWD * v
                big = max(big, v)
    return big


def _log_touch(ctx, o, s, frames_idx, gaps):
    log = ctx['info'].setdefault('spot_touches', [])
    gs = [g for g in gaps if g is not None]
    log.append({'op': o['op'], 'side': s, 'point': o['point'], 'spot': o['spot'],
                'frames': [ctx['allf'][i]['_frame'] for i in frames_idx],
                'gap_mm': {'min': round(min(gs) * 1000, 1) if gs else None,
                           'median': round(sorted(gs)[len(gs) // 2] * 1000, 1) if gs else None,
                           'max': round(max(gs) * 1000, 1) if gs else None}})


@op('to_spot', 'corrections')
def _to_spot(o, ctx):
    """Bring a hand point onto a body spot: {"op": "to_spot", "side": ..., "point": hand point
    (body_spots.hand_point), "spot": body spot ('temple' etc. take the hand's side), "gap": m
    between skin and spot (0 = touching), "when": "face" | (phase as in _phase_range), "mode":
    "pin" (the point stays on the spot in every frame of the window) | "shift" (the whole window
    moves by the offset measured at its closest frame: placement, the path keeps its shape),
    "axes": "xyz" (or a subset: "z" moves height only), "touch": true (log the skin gap)}.
    Wrist corrections only, after the contact/collision solve; the final pass measures the body
    penetration."""
    if o.get('both_mid'):
        return _to_spot_mid(o, ctx)
    bs = _spots()
    allf, corrs, info = ctx['allf'], ctx['corrs'], ctx['info']
    pose, collider = ctx['pose'], ctx['collider']
    mode = o.get('mode', 'pin')
    axes = o.get('axes', 'xyz')
    gap = float(o.get('gap', 0.0))
    for s in _sides(o):
        w, win = _contact_frames(o, ctx, s)
        if not win:
            continue
        a, b = win
        span = [i for i, x in enumerate(w) if x > 0]
        for it in range(int(o.get('iters', 3))):
            ds = {}
            for i in (range(a, b + 1) if mode == 'pin' else span):
                pose(allf[i], corrs[i])
                if o.get('both_mid'):            # the midpoint of both hands' points goes to the spot
                    pts = [bs['hand_point'](ss, o['point'])[0] for ss in SIDES]
                    tgt = bs['spot'](o['spot'])[0]
                    p = (pts[0] + pts[1]) / 2
                else:
                    tgt, p = bs['touch_target'](s, o['point'], o['spot'], gap)
                ds[i] = _axes_mask(tgt - p, axes)
            if mode == 'shift':
                if it == 0:
                    ref = min(range(a, b + 1), key=lambda i: ds[i].length)
                    o_ref = ref
                d0 = ds[o_ref]
                seq = {i: d0 for i in span}
            else:
                keys = list(range(a, b + 1))
                sm = _gauss([ds[i].x for i in keys], 1.0), _gauss([ds[i].y for i in keys], 1.0), \
                    _gauss([ds[i].z for i in keys], 1.0)
                seq = {i: Vector((sm[0][k], sm[1][k], sm[2][k])) for k, i in enumerate(keys)}
                for i in span:
                    if i < a:
                        seq[i] = seq[a]
                    elif i > b:
                        seq[i] = seq[b]
            moved = 0.0
            for i in span:
                corrs[i][s] = corrs[i][s] + seq[i] * w[i]
                moved = max(moved, (seq[i] * w[i]).length)
            if moved < 0.0005:
                break
        if mode == 'pin':
            _protect(ctx, s, range(a, b + 1))
            if o['spot'] == '@front':
                nf = lambda i: Vector((0.0, -1.0, 0.0))
            else:
                n0 = bs['spot'](o['spot'], s)[1]
                nf = lambda i, n0=n0: n0
            _lift_out(ctx, s, range(a, b + 1), nf)
        if o.get('touch', mode == 'pin' and axes == 'xyz'):
            fr = list(range(a, b + 1)) if mode == 'pin' else [o_ref]
            _defer(ctx, _spot_check, o, s, fr)


def _defer(ctx, fn, *args):
    """Touch measurements run after settle_spots (which can still move unprotected frames)."""
    ctx.setdefault('_checks', []).append((fn, args))


def _spot_check(ctx, o, s, fr):
    bs = _spots()
    allf, corrs, pose, collider = ctx['allf'], ctx['corrs'], ctx['pose'], ctx['collider']
    gaps = []
    for i in fr:
        pose(allf[i], corrs[i])
        if o['spot'] == '@front':
            r = bs['front_surface'](bs['hand_point'](s, o['point'])[0])
            sp = r[0] if r else None
        else:
            sp = bs['spot'](o['spot'], s)[0]
        gaps.append(_surface_gap(collider, s, sp) if sp is not None else None)
    _log_touch(ctx, o, s, fr, gaps)


def _to_spot_mid(o, ctx):
    """Two-handed placement: the midpoint of both hands' points goes to the spot (masked by
    'axes'), as one offset for both hands measured at the frame needing the least, eased in/out
    (FRIEND: the sign moved to the chest centre)."""
    bs = _spots()
    allf, corrs, pose = ctx['allf'], ctx['corrs'], ctx['pose']
    axes = o.get('axes', 'xyz')
    w, win = _profile(o, _take_slice(ctx), 'R', ctx['n_in'], len(allf))
    if not win:
        return
    a, b = win
    tgt = bs['spot'](o['spot'])[0]
    for it in range(3):
        ds = {}
        for i in range(a, b + 1):
            pose(allf[i], corrs[i])
            m = sum((bs['hand_point'](ss, o['point'])[0] for ss in SIDES), Vector()) / 2
            ds[i] = _axes_mask(tgt - m, axes)
        if it == 0:
            ref = min(ds, key=lambda i: ds[i].length) if o.get('ref') != 'mid' else (a + b) // 2
        d = ds[ref]
        if d.length < 0.0005:
            break
        for i, x in enumerate(w):
            if x > 0:
                for ss in SIDES:
                    corrs[i][ss] = corrs[i][ss] + d * x


@op('tap', 'corrections')
def _tap(o, ctx):
    """n touch-and-release cycles of a hand point on a body spot inside the window:
    {"op": "tap", "side": ..., "point": ..., "spot": ..., "n": 2, "release": 0.025 (m off the
    surface between taps, along the spot normal), "when"/"phase": window, "hold": share of each
    cycle spent touching (0.25)}. The point follows the spot in the window (the take's path is
    replaced there; orientation and handshape stay the take's), eased in/out at the window edges."""
    bs = _spots()
    allf, corrs = ctx['allf'], ctx['corrs']
    pose, collider = ctx['pose'], ctx['collider']
    n = int(o.get('n', 2))
    rel = float(o.get('release', 0.025))
    hold = float(o.get('hold', 0.25))
    gap = float(o.get('gap', 0.0))
    for s in _sides(o):
        w, win = _contact_frames(o, ctx, s)
        if not win:
            continue
        a, b = win
        L = max(1, b - a)
        sp, nrm = bs['spot'](o['spot'], s)

        def lift(i):
            if i <= a or i >= b:
                return rel
            u = (i - a) / L * n                  # cycles done
            ph = u - math.floor(u)               # 0..1 inside a cycle; touching around 0.5
            dist = abs(ph - 0.5) * 2             # 0 at the touch, 1 at the cycle edges
            k = max(0.0, (dist - hold) / (1 - hold))
            return rel * (math.sin(k * math.pi / 2) ** 2)

        core = list(range(a, b + 1))
        total = {i: Vector() for i in core}
        for it in range(3):
            moved = 0.0
            for i in core:
                pose(allf[i], corrs[i])
                tgt, p = bs['touch_target'](s, o['point'], o['spot'], gap + lift(i))
                d = tgt - p
                corrs[i][s] = corrs[i][s] + d
                total[i] += d
                moved = max(moved, d.length)
            if moved < 0.0005:
                break
        # eased edges: the window's first/last correction, faded
        for i, x in enumerate(w):
            if x > 0 and (i < a or i > b):
                corrs[i][s] = corrs[i][s] + total[a if i < a else b] * x
        _protect(ctx, s, core)
        _lift_out(ctx, s, core, lambda i, n0=nrm: n0)
        # the touch frames: the middle of each cycle
        touch = sorted({a + int(round((k + 0.5) * L / n)) for k in range(n)})
        _defer(ctx, _tap_check, o, s, touch, sp)


def _tap_check(ctx, o, s, touch, sp):
    allf, corrs, pose, collider = ctx['allf'], ctx['corrs'], ctx['pose'], ctx['collider']
    gaps = []
    for i in touch:
        pose(allf[i], corrs[i])
        gaps.append(_surface_gap(collider, s, sp))
    _log_touch(ctx, o, s, touch, gaps)


# ---------------------------------------------------------------- stage 4: hand to hand

def _ref_index(o, idx, w):
    """Reference frame (index into frames) of a hold: 'first' / 'last' / 'mid' of its window, or a
    share 0..1 of the take."""
    win = [i for i in idx if w[i] >= 1.0] or idx
    ref = o.get('ref', 'first')
    if ref == 'first':
        return win[0]
    if ref == 'last':
        return win[-1]
    if ref == 'mid':
        return win[len(win) // 2]
    return idx[int(round(float(ref) * (len(idx) - 1)))]


@op('hold', 'targets')
def _hold(o, ctx):
    """Stationary base hand: wrist target, elbow hint (and, at the 'hands' hook, the hand
    orientation) frozen at a reference frame of the window: {"op": "hold", "side": ..., "phase":
    ..., "ref": "first"|"mid"|"last"|share, "ease": frames, "orient": true, "axes": "xyz"}.
    axes: freeze only these axes of the position (SAD: "xy" keeps the hands side by side where they
    start while the take still moves them down; default all three)."""
    frames = ctx['frames']
    axes = o.get('axes', 'xyz')
    for s in _sides(o):
        idx = [i for i, f in enumerate(frames) if ('_tgt' + s) in f]
        if not idx:
            continue
        w, _ = _profile(o, frames, s)
        k = _ref_index(o, idx, w)
        T0, E0 = frames[k]['_tgt' + s]
        for i in idx:
            if w[i] > 0:
                T, E = frames[i]['_tgt' + s]
                if axes == 'xyz':
                    frames[i]['_tgt' + s] = (T.lerp(T0, w[i]), E.lerp(E0, w[i]))
                else:
                    frames[i]['_tgt' + s] = (T + _axes_mask(T0 - T, axes) * w[i], E + _axes_mask(E0 - E, axes) * w[i])


def _hold_hands(o, ctx):
    if not o.get('orient', True):
        return
    frames = ctx['frames']
    for s in _sides(o):
        idx = [i for i, f in enumerate(frames) if ('_hq' + s) in f]
        if not idx:
            continue
        w, _ = _profile(o, frames, s)
        k = _ref_index(o, idx, w)
        q0 = frames[k]['_hq' + s].copy()
        for i in idx:
            if w[i] > 0:
                frames[i]['_hq' + s] = frames[i]['_hq' + s].slerp(q0, w[i])


def _other(s):
    return 'R' if s == 'L' else 'L'


def _pair_target(bs, s, o, gap, u=None):
    """(target for the moving point's bone axis, moving point) for a contact of hand s's point onto
    the other hand's point: the other point plus its facing direction times both skins + gap.
    With "other_to" (and u 0..1) the contact point slides from other_point to other_to, the normal
    taken from "other_normal" (SLOW: along the back of the base hand)."""
    p, _, skin = bs['hand_point'](s, o['point'])
    q, n, skin_q = bs['hand_point'](_other(s), o['other_point'])
    if o.get('other_to') and u is not None:
        q2 = bs['hand_point'](_other(s), o['other_to'])[0]
        _, n, skin_q = bs['hand_point'](_other(s), o.get('other_normal', o['other_point']))
        q = q.lerp(q2, u)
    return q + n * (skin_q + skin + gap), p


def _pair_frames(o, ctx, s):
    """Window over allf for a contact: the op's phase, or 'when': 'near' = the stretch where the
    two hand points are within `near` m of their closest approach."""
    allf, n_in = ctx['allf'], ctx['n_in']
    w0, win = _profile(o, _take_slice(ctx), s, n_in, len(allf), ease_default=0 if o.get('when') == 'near' else 6)
    if not win or o.get('when') != 'near':
        return w0, win
    bs = _spots()
    d = {}
    for i in range(win[0], win[1] + 1):
        ctx['pose'](allf[i], ctx['corrs'][i])
        tgt, p = _pair_target(bs, s, o, 0.0)
        d[i] = (tgt - p).length
    k = min(d, key=d.get)
    lim = d[k] + float(o.get('near', 0.02))
    a = b = k
    while a - 1 in d and d[a - 1] <= lim:
        a -= 1
    while b + 1 in d and d[b + 1] <= lim:
        b += 1
    if o.get('stay'):                       # once touched, the hands stay together to the window end
        b = win[1]
    ease = int(o.get('ease', 6))
    out = []
    for i in range(len(allf)):
        if a <= i <= b:
            out.append(1.0)
        elif ease and i < a and a - i <= ease:
            out.append(_ease(1 - (a - i) / (ease + 1)))
        elif ease and i > b and i - b <= ease:
            out.append(_ease(1 - (i - b) / (ease + 1)))
        else:
            out.append(0.0)
    return out, (a, b)


def _hand_gap(collider, s, max_depth=None):
    """Closest distance (m) between the two hands' skinned surfaces (negative: overlapping).
    max_depth: an 'inside' reading deeper than this is a far vertex on the wrong side of a face
    normal, not an overlap (a hand can't sit 5+ cm inside the other one; SLOW read 88 mm with the
    hands apart), and counts as a positive distance."""
    from mathutils.bvhtree import BVHTree
    o = _other(s)
    side = collider.side[o]
    hid = sorted(set(side['hand_ids']))
    hs = set(hid)
    faces = [f for f in side['faces'] if all(i in hs for i in f)]
    pos = collider._skin(hid)
    remap = {i: k for k, i in enumerate(hid)}
    tree = BVHTree.FromPolygons([pos[i] for i in hid], [tuple(remap[i] for i in f) for f in faces])
    mine = collider._skin(collider.side[s]['hand_ids'])
    best = 1.0
    for v in mine.values():
        hit, n, _, d = tree.find_nearest(v, best)
        if hit is not None:
            dd = -d if ((v - hit).dot(n) < 0 and (max_depth is None or d <= max_depth)) else d
            best = min(best, dd)
    return best


@op('contact', 'corrections')
def _contact(o, ctx):
    """A point of the moving hand onto a point of the other (held) hand: {"op": "contact", "side":
    moving hand, "point": its hand point, "other_point": the other hand's point (its facing
    direction is the contact normal: 'palm' = palm side, 'back', 'fingertips', ...), "gap": m,
    "when": "near" | phase, "stay": true (keep the touch to the window end), "n": taps (0 = held
    touch), "release": m between taps}. Only the moving hand is corrected; the touch frames are
    logged (closest skin distance between the hands, negative = overlap)."""
    bs = _spots()
    allf, corrs, pose, collider = ctx['allf'], ctx['corrs'], ctx['pose'], ctx['collider']
    gap = float(o.get('gap', 0.0))
    n = int(o.get('n', 0))
    rel = float(o.get('release', 0.03))
    for s in _sides(o):
        w, win = _pair_frames(o, ctx, s)
        if not win:
            continue
        a, b = win
        L = max(1, b - a)

        def lift(i):
            if n <= 0:
                return 0.0
            u = (i - a) / L * n
            ph = u - math.floor(u)
            dist = abs(ph - 0.5) * 2
            k = max(0.0, (dist - 0.25) / 0.75)
            return rel * math.sin(k * math.pi / 2) ** 2

        core = list(range(a, b + 1))
        total = {i: Vector() for i in core}
        for it in range(3):
            moved = 0.0
            for i in core:
                pose(allf[i], corrs[i])
                tgt, p = _pair_target(bs, s, o, gap + lift(i), _ease((i - a) / L))
                d = tgt - p
                corrs[i][s] = corrs[i][s] + d
                total[i] += d
                moved = max(moved, d.length)
            if moved < 0.0005:
                break
        for i, x in enumerate(w):
            if x > 0 and (i < a or i > b):
                corrs[i][s] = corrs[i][s] + total[a if i < a else b] * x
        _protect(ctx, s, core)

        def other_n(i, s=s):
            ctx['pose'](allf[i], corrs[i])
            return bs['hand_point'](_other(s), o.get('other_normal', o['other_point']))[1]
        _lift_out(ctx, s, core, other_n, _hands_ok)
        touch = core if n <= 0 else sorted({a + int(round((k + 0.5) * L / n)) for k in range(n)})
        _defer(ctx, _contact_check, o, s, touch, n)


def _contact_check(ctx, o, s, touch, n):
    allf, corrs, pose, collider = ctx['allf'], ctx['corrs'], ctx['pose'], ctx['collider']
    gaps = []
    for i in touch:
        pose(allf[i], corrs[i])
        gaps.append(_hand_gap(collider, s))
    log = ctx['info'].setdefault('hand_touches', [])
    log.append({'side': s, 'point': o['point'], 'other_point': o['other_point'],
                    'frames': [allf[i]['_frame'] for i in (touch[0], touch[-1])], 'n': n,
                    'gap_mm': {'min': round(min(gaps) * 1000, 1), 'max': round(max(gaps) * 1000, 1)}})


@op('above', 'corrections')
def _above(o, ctx):
    """The moving hand stays above the other hand: {"op": "above", "side": moving hand, "point":
    its lowest point (e.g. 'palm'), "other_point": the other hand's top point (e.g. 'palm' of a
    palm-up base), "clear": m, "phase": ..., "axis": [0, 0, 1]}: frames where it dips below are
    moved along the axis (up; [0, -1, 0] = keeps it in front: ROOM)."""
    bs = _spots()
    allf, corrs, pose = ctx['allf'], ctx['corrs'], ctx['pose']
    clear = float(o.get('clear', 0.02))
    ax = Vector(o.get('axis', (0, 0, 1))).normalized()
    for s in _sides(o):
        w, win = _profile(o, _take_slice(ctx), s, ctx['n_in'], len(allf))
        if not win:
            continue
        dz = [0.0] * len(allf)
        for i, x in enumerate(w):
            if x <= 0:
                continue
            pose(allf[i], corrs[i])
            p, _, sk = bs['hand_point'](s, o['point'])
            q, _, skq = bs['hand_point'](_other(s), o['other_point'])
            need = (q.dot(ax) + skq + sk + clear) - p.dot(ax)
            if need > 0:
                dz[i] = need * x
        dz = [max(dz[max(0, i - 2):i + 3]) for i in range(len(dz))]
        dz = _gauss(dz, 1.5)
        for i, v in enumerate(dz):
            if v > 1e-5:
                corrs[i][s] = corrs[i][s] + ax * v


@op('no_pass', 'corrections')
def _no_pass(o, ctx):
    """The moving hand never goes through the other hand: {"op": "no_pass", "side": moving hand,
    "clear": m (skin to skin; negative = that much overlap allowed), "contacts": true (also on
    contact-op frames, where only an overlap beyond 'clear' is fixed)}. Frames where the hands'
    skins overlap (or come closer than clear) move the moving hand straight away from the other
    hand's palm centre, just enough (bisection), spread over the neighbours. Without "contacts",
    contact-op frames are left as placed.
    Opt-in (2026-12-09, CORRECT/FRIEND/SAD/SLOW): "two_way": true measures both directions (this
    hand's skin in the other hand and the other hand's skin in this one: the one-way check missed
    the base hand's fingers inside the moving hand); "dir": [x, y, z] pushes along a fixed
    direction instead (e.g. up, for a hand that rests on top of the other); "rounds": n repeats
    the pass (the smoothing spreads each shift thinner than the frame needed); "max": m largest
    push per frame (default 0.10); "sigma": smoothing (default 1.5)."""
    bs = _spots()
    allf, corrs, pose, collider = ctx['allf'], ctx['corrs'], ctx['pose'], ctx['collider']
    clear = float(o.get('clear', 0.0))
    prot = {} if o.get('contacts') else ctx.get('_protect', {})
    two = bool(o.get('two_way'))
    fixed = Vector(o['dir']).normalized() if o.get('dir') else None
    top = float(o.get('max', 0.10))
    sigma = float(o.get('sigma', 1.5))

    def gap(s):
        if not two:
            return _hand_gap(collider, s)
        return min(_hand_gap(collider, s, 0.035), _hand_gap(collider, _other(s), 0.035))

    for s in _sides(o):
        for rnd in range(int(o.get('rounds', 1))):
            shift = [Vector() for _ in allf]
            worst = 0.0
            for i in range(len(allf)):
                if i in prot.get(s, ()):
                    continue
                pose(allf[i], corrs[i])
                g = gap(s)
                if g >= clear:
                    continue
                if fixed is not None:
                    d = fixed
                else:
                    c_s = bs['hand_point'](s, 'palm')[0]
                    c_o = bs['hand_point'](_other(s), 'palm')[0]
                    d = (c_s - c_o)
                    d = d.normalized() if d.length > 1e-4 else Vector((0, 0, 1))
                lo, hi = 0.0, top
                for _ in range(8):
                    m = (lo + hi) / 2
                    c = dict(corrs[i])
                    c[s] = corrs[i][s] + d * m
                    pose(allf[i], c)
                    if gap(s) >= clear:
                        hi = m
                    else:
                        lo = m
                shift[i] = d * hi
                worst = max(worst, -g)
            lens = [v.length for v in shift]
            if not any(lens):
                break
            peak = [shift[max(range(max(0, i - 2), min(len(shift), i + 3)), key=lambda j: lens[j])] for i in range(len(shift))]
            xs = [_gauss([v[k] for v in peak], sigma) for k in range(3)]
            for i in range(len(allf)):
                if i in prot.get(s, ()):
                    continue
                v = Vector((xs[0][i], xs[1][i], xs[2][i]))
                if v.length > 1e-5:
                    corrs[i][s] = corrs[i][s] + v
            ctx['info'].setdefault('no_pass', []).append({'side': s, 'round': rnd, 'worst_overlap_mm': round(worst * 1000, 1),
                                                           'max_shift_mm': round(max(lens) * 1000, 1)})


@op('lead_relax', 'corrections')
def _lead_relax(o, ctx):
    """Fade the bake's wrist corrections back to the planned lead path inside the lead-in/out:
    {"op": "lead_relax", "side": ..., "which": "in"|"out"|"both", "ramp": share of the lead}.
    Full at the join with the sign (continuity), gone after `ramp` of the lead. The spot settle
    that runs after the corrections ops still pushes a hand that ends up in the body forward.
    FRIEND: the armpit rule shifted both arms 20-34 cm out in the lead-out (arms flung wide)."""
    allf, corrs, n_in, n_out = ctx['allf'], ctx['corrs'], ctx['n_in'], ctx['n_out']
    N = len(allf)
    which = o.get('which', 'out')
    ramp = float(o.get('ramp', 0.3))
    rows = []
    if which in ('out', 'both'):
        rows += [(N - n_out + j, (j + 1) / (n_out + 1)) for j in range(n_out)]
    if which in ('in', 'both'):
        rows += [(i, 1.0 - (i + 1) / (n_in + 1)) for i in range(n_in)]
    big = 0.0
    for s in _sides(o):
        for i, u in rows:
            w = _ease(u / ramp)
            big = max(big, corrs[i][s].length * w)
            corrs[i][s] = corrs[i][s] * (1.0 - w)
    ctx['info'].setdefault('lead_relax', []).append(round(big * 1000))


@op('elbow_smooth', 'corrections')
def _elbow_smooth(o, ctx):
    """No sudden elbow swing (CORRECT, FRIEND, SAD, SLOW: the elbow jumped where the lead-in/out
    joins the sign, or where a hand was pushed): {"op": "elbow_smooth", "side": ..., "max_acc": m
    per frame^2 (default 0.012), "sigmas": [2, 3, 4.5, 6], "hang": share of the lead-in/out over which
    the elbow turns from hanging to the sign's elbow, "bias": 0..1 turn toward hanging over the
    whole sign}. Put it last in the sign's ops. Each
    frame is posed as corrected; where the solved elbow's acceleration is above max_acc, the elbow
    path near it is replaced by a Gaussian-smoothed one (wider sigma until it passes), and each
    frame turns its elbow toward that path about the shoulder-wrist line (the swivel correction):
    the hands don't move. Frames with a nearly straight arm are skipped (no defined swivel)."""
    allf, corrs, pose = ctx['allf'], ctx['corrs'], ctx['pose']
    P = bpy.data.objects['Bones'].pose.bones
    lim = float(o.get('max_acc', 0.012))
    n = len(allf)
    idle = ctx['info'].get('idle', ())

    def sample(s):
        rows = []
        for i in range(n):
            pose(allf[i], corrs[i])
            rows.append((P['upper_arm.' + s].head.copy(), P['forearm.' + s].head.copy(), P['hand.' + s].head.copy()))
        return rows

    def accs(E):
        return [0.0] + [(E[i + 1] - 2 * E[i] + E[i - 1]).length for i in range(1, n - 1)] + [0.0]

    hang = o.get('hang')
    n_in, n_out = ctx['n_in'], ctx['n_out']

    def turn(i, s, S, El, W, want_dir, k):
        """Turn frame i's elbow by k (0..1) of the angle toward want_dir (any vector; its part
        across the shoulder-wrist line is used) about that line."""
        u = W - S
        if u.length < 1e-4:
            return
        u.normalize()
        cur = El - S
        cur -= u * cur.dot(u)
        want = want_dir - u * want_dir.dot(u)
        if cur.length < 0.01 or want.length < 1e-4:
            return
        k *= min(1.0, cur.length / 0.08)      # a nearly straight arm: no defined swivel, turn less
        ang = math.atan2(u.dot(cur.cross(want)), cur.dot(want)) * k
        key = 's' + s
        corrs[i][key] = corrs[i][key] + Vector((ang * (1 if s == 'L' else -1), 0, 0))

    log = []
    for s in _sides(o):
        if s in idle:
            continue
        rows = sample(s)
        before = max(accs([r[1] for r in rows]))
        if hang:
            # lead-in / lead-out: the elbow hangs (down, a little out and forward) while the hand is
            # low, and turns out to the sign's elbow only over the last `hang` share of the lead-in
            # (first share of the lead-out); keeping the sign's sideways elbow while the hand
            # dropped lifted both elbows to shoulder height (CORRECT's lead-out)
            # down, a little out and back: with the arm hanging this is the rest elbow (back/out);
            # with the forearm raised it is 'elbow down'
            nat = Vector((0.3 if s == 'L' else -0.3, 0.4, -1.0))
            h = float(hang)
            for i in range(n_in):
                k = 1.0 - _ease(((i + 1) / (n_in + 1) - (1 - h)) / h)
                turn(i, s, rows[i][0], rows[i][1], rows[i][2], nat, k)
            for j in range(n_out):
                i = n - n_out + j
                k = _ease(((j + 1) / (n_out + 1)) / h)
                turn(i, s, rows[i][0], rows[i][1], rows[i][2], nat, k)
            rows = sample(s)
        if o.get('bias'):
            # whole sign: the elbow turned part way toward hanging down/out at the side (SLOW: the
            # reach across to the base wrist swung the elbow ~19 cm in, in front of the chest)
            nat = Vector((0.3 if s == 'L' else -0.3, 0.4, -1.0))
            for i in range(n):
                turn(i, s, rows[i][0], rows[i][1], rows[i][2], nat, float(o['bias']))
            rows = sample(s)
        used = None
        trail = []
        for sig in o.get('sigmas', (2.0, 3.0, 4.5, 6.0)):
            E = [r[1] for r in rows]
            a = accs(E)
            bad = [i for i, x in enumerate(a) if x > lim]
            if not bad:
                break
            used = sig
            r = int(math.ceil(2.5 * sig))
            wv = [0.0] * n
            for i in bad:
                for j in range(max(0, i - r), min(n, i + r + 1)):
                    wv[j] = max(wv[j], 0.5 + 0.5 * math.cos(math.pi * abs(j - i) / (r + 1)))
            sm = [_gauss([e[k] for e in E], sig) for k in range(3)]
            for i in range(n):
                if wv[i] <= 0:
                    continue
                S, El, W = rows[i]
                u = W - S
                if u.length < 1e-4:
                    continue
                u.normalize()
                cur = El - S
                cur -= u * cur.dot(u)
                want = Vector((sm[0][i], sm[1][i], sm[2][i])) * wv[i] + El * (1 - wv[i]) - S
                want -= u * want.dot(u)
                if cur.length < 0.01 or want.length < 0.01:
                    continue
                ang = math.atan2(u.dot(cur.cross(want)), cur.dot(want))
                key = 's' + s
                corrs[i][key] = corrs[i][key] + Vector((ang * (1 if s == 'L' else -1), 0, 0))
            rows = sample(s)
            aa = accs([r[1] for r in rows])
            k = max(range(n), key=lambda i: aa[i])
            trail.append((sig, len(bad), round(aa[k] * 1000, 1), allf[k]['_frame']))
        after = max(accs([r[1] for r in rows]))
        log.append({'side': s, 'before_mm': round(before * 1000, 1), 'after_mm': round(after * 1000, 1), 'sigma': used,
                    'trail': trail})
    ctx['info'].setdefault('elbow_smooth', []).extend(log)


# ---------------------------------------------------------------- stage 8: small exact moves

# These run after every other corrections op and after settle_spots, which would otherwise move
# the hand again. They are small on purpose: check them with surface_check.py.
LATE_OPS = {'nudge'}
_BODY_TOLS = (TOUCH_BODY_TOL, SPOT_SETTLE_TOL)


@op('strict_body', 'corrections')
def _strict_body(o, ctx):
    """No depth at all inside the body for this sign (the defaults leave 3 mm): {"op":
    "strict_body", "side": edited hand, "tol": m (default 0), "passes": extra forward clearance
    passes over the touch frames after the settle (default 3)}. Applied by run_hook, wherever the
    op is in the list (YESTERDAY, NOT_FINE)."""
    return None


@op('nudge', 'corrections')
def _nudge(o, ctx):
    """Small wrist move; the hand's orientation in space is kept: {"op": "nudge", "side": ...,
    "d": [x, y, z] m (avatar space, not mirrored), "frames": [a, b, c, e]}: action frames, eased in
    over a..b, full b..c, eased out c..e. Or {"path": {"26": [x, y, z], ...}}: one move per action
    frame, no easing (reproduces hand-keyed corrections). Frame numbers count from the lead-in, so
    check them again if an earlier op changes the timing."""
    allf, corrs = ctx['allf'], ctx['corrs']
    path = {int(k): Vector(v) for k, v in o.get('path', {}).items()}
    if not path:
        a, b, c, e = o['frames']
        d = Vector(o['d'])
    for s in _sides(o):
        for i, f in enumerate(allf):
            fr = f['_frame']
            if path:
                v = path.get(fr)
                if v is None:
                    continue
            else:
                if fr <= a or fr >= e:
                    continue
                u = min(1.0, (fr - a) / max(1, b - a), (e - fr) / max(1, e - c))
                v = d * (0.5 - 0.5 * math.cos(math.pi * u))
            corrs[i][s] = corrs[i][s] + v


# ---------------------------------------------------------------- stage 5: motion

def _lerp_frame(f0, f1, a):
    g = {}
    for k, v in f0.items():
        w = f1.get(k)
        if k == 't':
            g[k] = v + (w - v) * a
        elif v is None or w is None:
            g[k] = None if v is None else ([p.copy() for p in v] if isinstance(v, list) else v.copy())
        elif isinstance(v, list):
            g[k] = [p.lerp(q, a) for p, q in zip(v, w)]
        else:
            g[k] = v.lerp(w, a)
    return g


def _at(frames, tau):
    """Landmark frame at fractional index tau (linear)."""
    n = len(frames)
    tau = min(max(tau, 0.0), n - 1.0)
    i = int(math.floor(tau))
    if i >= n - 1:
        return _lerp_frame(frames[-1], frames[-1], 0.0)
    return _lerp_frame(frames[i], frames[i + 1], tau - i)


def _share_range(o, n, key='phase'):
    ph = o.get(key, [0.0, 1.0])
    return int(round(ph[0] * (n - 1))), int(round(ph[1] * (n - 1)))


@op('mirror_take', 'take')
def _mirror_take(o, ctx):
    """Make a one-handed take two-handed: the landmarks of one arm and hand are mirrored in the
    image about the shoulder midpoint onto the other side, which stops being idle: {"op":
    "mirror_take", "from": "R", "to": "L"} (THANK_YOU's two-hand variant)."""
    frames = ctx['frames']
    fr, to = o['from'], o['to']
    for f in frames:
        cx = (f['shL'].x + f['shR'].x) / 2

        def m(v):
            return Vector((2 * cx - v.x, v.y, v.z))
        for k in ('el', 'wr'):
            f[k + to] = m(f[k + fr])
        if f.get('hand' + fr):
            f['hand' + to] = [m(v) for v in f['hand' + fr]]
    ctx['info']['idle'].discard(to)


@op('timewarp', 'take')
def _timewarp(o, ctx):
    """Faster (k < 1) or slower (k > 1) phase: {"op": "timewarp", "phase": [a, b] shares of the take,
    "k": duration factor, "ease": frames over which the speed changes}. The take is resampled;
    everything after the phase shifts in time (HELLO's quick salute, WITHOUT's longer end)."""
    frames = ctx['frames']
    n = len(frames)
    a, b = _share_range(o, n)
    k = float(o['k'])
    ease = int(o.get('ease', 4))

    def w(tau):
        if a <= tau <= b:
            return 1.0
        if tau < a and a - tau <= ease:
            return _ease(1 - (a - tau) / (ease + 1))
        if tau > b and tau - b <= ease:
            return _ease(1 - (tau - b) / (ease + 1))
        return 0.0
    taus, tau = [], 0.0
    while tau <= n - 1 + 1e-6:
        taus.append(tau)
        tau += 1.0 + (1.0 / k - 1.0) * w(tau)
    new = [_at(frames, t) for t in taus]
    for i, f in enumerate(new):
        f['t'] = frames[0]['t'] + i * 1000.0 / 30.0
    frames[:] = new
    ctx['info'].setdefault('time_edits', []).append({'op': 'timewarp', 'frames': [n, len(new)]})


@op('no_hand_contact', 'take')
def _no_hand_contact(o, ctx):
    """The take's hands overlap in the 2D video but don't touch: no hand-to-hand contact pull
    (SAD: the contact pass drew the two hands together in front of the face and crossed the
    forearms): {"op": "no_hand_contact"}."""
    ctx['info']['no_hand_contact'] = True


@op('trim', 'take')
def _trim(o, ctx):
    """Cut the take: {"op": "trim", "start": share, "end": share} (keep start..end). The generated
    lead-in/out then go straight from/to rest (GRANDFATHER/GRANDMOTHER: the hesitation before rest
    cut; LEFT: the take's own wind-up cut)."""
    frames = ctx['frames']
    n = len(frames)
    a = int(round(float(o.get('start', 0.0)) * (n - 1)))
    b = int(round(float(o.get('end', 1.0)) * (n - 1)))
    frames[:] = frames[a:b + 1]
    ctx['info'].setdefault('time_edits', []).append({'op': 'trim', 'frames': [n, len(frames)]})


def _hand_px(f, s):
    """Image position of a hand (palm centre: wrist + middle knuckle) relative to the shoulder midpoint."""
    h = f.get('hand' + s)
    c = (f['shL'] + f['shR']) / 2
    if h:
        return Vector(((h[0].x + h[9].x) / 2 - c.x, (h[0].y + h[9].y) / 2 - c.y))
    return Vector((f['wr' + s].x - c.x, f['wr' + s].y - c.y))


@op('cycles', 'take')
def _cycles(o, ctx):
    """Keep n circles of a circling phase: {"op": "cycles", "side": hand that circles, "n": circles,
    "phase": [a, b] shares, "blend": frames}. Turns are counted from the hand's angle about its
    mean position in the image; the take is cut after n turns and cross-faded into the frames after
    the phase (FRIDAY, WEDNESDAY: 2-3 circles). A phase with fewer turns is left as it is."""
    frames = ctx['frames']
    s = o.get('side', 'R')
    n = len(frames)
    a, b = _share_range(o, n)
    pts = [_hand_px(frames[i], s) for i in range(a, b + 1)]
    c = sum(pts, Vector((0.0, 0.0))) / len(pts)
    ang = [math.atan2((p - c).y, (p - c).x) for p in pts]
    tot, cum = 0.0, [0.0]
    for x0, x1 in zip(ang, ang[1:]):
        d = (x1 - x0 + math.pi) % (2 * math.pi) - math.pi
        tot += d
        cum.append(tot)
    turns = abs(tot) / (2 * math.pi)
    want = float(o['n'])
    log = {'op': 'cycles', 'side': s, 'turns_before': round(turns, 2), 'n': want}
    if turns <= want + 0.25:
        log['changed'] = False
        ctx['info'].setdefault('time_edits', []).append(log)
        return
    cut = next(j for j, v in enumerate(cum) if abs(v) >= want * 2 * math.pi)
    cut += a
    bl = int(o.get('blend', 8))
    new = frames[:cut]
    for k in range(bl + 1):
        u = _ease(k / bl)
        new.append(_lerp_frame(_at(frames, cut + k), _at(frames, b + k), u))
    new += frames[b + bl + 1:]
    for i, f in enumerate(new):
        f['t'] = frames[0]['t'] + i * 1000.0 / 30.0
    frames[:] = new
    log.update(changed=True, frames=[n, len(new)])
    ctx['info'].setdefault('time_edits', []).append(log)


@op('scale', 'targets')
def _scale(o, ctx):
    """Bigger/smaller motion about its centre: {"op": "scale", "side": ..., "k": factor, "phase":
    ..., "axes": "xyz"} (MONDAY's circle 1.7x)."""
    frames = ctx['frames']
    k = float(o['k'])
    axes = o.get('axes', 'xyz')
    for s in _sides(o):
        w, win = _profile(o, frames, s)
        if not win:
            continue
        idx = [i for i in range(win[0], win[1] + 1) if ('_tgt' + s) in frames[i]]
        c = sum((frames[i]['_tgt' + s][0] for i in idx), Vector()) / len(idx)
        for i, f in enumerate(frames):
            if w[i] > 0 and ('_tgt' + s) in f:
                T, E = f['_tgt' + s]
                d = _axes_mask((T - c) * (k - 1.0), axes) * w[i]
                f['_tgt' + s] = (T + d, E + d)


@op('alternate', 'targets')
def _alternate(o, ctx):
    """Two-hand oscillation: {"op": "alternate", "axis": [x, y, z], "amp": m, "n": cycles, "phase":
    ..., "mode": "alternate" (hands half a cycle apart: MAYBE, WHICH, COMMUNICATION) | "mirror"
    (same phase, x mirrored: WHERE), "replace": true (the take's own motion along the axis is
    flattened first), "side": "both"}."""
    frames = ctx['frames']
    ax = Vector(o['axis']).normalized()
    amp = float(o['amp'])
    nc = float(o.get('n', 2))
    mode = o.get('mode', 'alternate')
    for s in _sides(o):
        w, win = _profile(o, frames, s)
        if not win:
            continue
        a, b = win
        L = max(1, b - a)
        axs = Vector((-ax.x, ax.y, ax.z)) if (mode == 'mirror' and s == 'L') else ax
        ph0 = (math.pi if (mode == 'alternate' and s == 'L') else 0.0) + float(o.get('phase0', 0.0))
        idx = [i for i, f in enumerate(frames) if ('_tgt' + s) in f]
        if o.get('replace', True):
            comp = [frames[i]['_tgt' + s][0].dot(axs) for i in idx]
            sm = _gauss(comp, float(o.get('flatten_sigma', 12.0)))
            for j, i in enumerate(idx):
                if w[i] > 0:
                    T, E = frames[i]['_tgt' + s]
                    d = axs * ((sm[j] - comp[j]) * w[i])
                    frames[i]['_tgt' + s] = (T + d, E + d)
        for i in idx:
            if w[i] <= 0:
                continue
            u = min(1.0, max(0.0, (i - a) / L))
            d = axs * (amp * math.sin(2 * math.pi * nc * u + ph0) * w[i])
            T, E = frames[i]['_tgt' + s]
            frames[i]['_tgt' + s] = (T + d, E + d)


def _mirror_v(v):
    return Vector((-v.x, v.y, v.z))


def _mirror_q(q):
    return Quaternion((q.w, q.x, -q.y, -q.z))


@op('mirror_arm', 'targets')
def _mirror_arm(o, ctx):
    """One arm's motion mirrored onto the other across the body midplane: wrist target, elbow
    hint and (at the 'hands' hook) hand orientation: {"op": "mirror_arm", "from": "L", "to": "R",
    "phase": ..., "ease": frames} (HAPPY, PERSON: the right arm's bend fixed)."""
    frames = ctx['frames']
    fr, to = o['from'], o['to']
    w, _ = _profile(o, frames, to)
    for i, f in enumerate(frames):
        if w[i] > 0 and ('_tgt' + fr) in f and ('_tgt' + to) in f:
            T, E = f['_tgt' + fr]
            T0, E0 = f['_tgt' + to]
            f['_tgt' + to] = (T0.lerp(_mirror_v(T), w[i]), E0.lerp(_mirror_v(E), w[i]))


def _mirror_hands(o, ctx, fingers=False):
    frames = ctx['frames']
    fr, to = o['from'], o['to']
    w, _ = _profile(o, frames, to)
    for i, f in enumerate(frames):
        if w[i] > 0 and ('_hq' + fr) in f and ('_hq' + to) in f:
            f['_hq' + to] = f['_hq' + to].slerp(_mirror_q(f['_hq' + fr]), w[i])


@op('mirror_orient', 'hands')
def _mirror_orient(o, ctx):
    """Hand orientation only, mirrored from one hand onto the other: {"op": "mirror_orient",
    "from": "L", "to": "R"} (GO: the right hand turns as the left one, mirrored)."""
    _mirror_hands(o, ctx)


@op('shape_seq', 'hands')
def _shape_seq(o, ctx):
    """A sequence of library shapes over a phase: {"op": "shape_seq", "side": ..., "shapes": [A, B,
    ...], "at": [shares where each change is centred] (default even), "blend": frames, "phase":
    ...} (LEARN: open -> grab; WANT: flat -> closing; HARD_OF_HEARING: V/U cuts)."""
    hs = _handshapes()
    frames = ctx['frames']
    names = o['shapes']
    blend = int(o.get('blend', 4))
    for s in _sides(o):
        idx = _take_frames(frames, s)
        if not idx:
            continue
        a, b = _phase_range(o, frames, s, idx)
        L = max(1, b - a)
        at = o.get('at') or [(k + 1) / len(names) for k in range(len(names) - 1)]
        cuts = [a + c * L for c in at]
        shapes = [hs['preset'](nm, s) for nm in names]
        for j in range(a, b + 1):
            k = sum(1 for c in cuts if j >= c)
            sh = shapes[k]
            # blend around the nearest cut
            for ci, c in enumerate(cuts):
                if abs(j - c) < blend:
                    u = _ease((j - c + blend) / (2 * blend))
                    A, B = shapes[ci], shapes[ci + 1]
                    sh = {nm: A[nm].slerp(B[nm], u) for nm in A}
                    break
            f = frames[idx[j]]
            f['_fq' + s] = {nm: sh.get(nm, q) for nm, q in f['_fq' + s].items()}


@op('wobble', 'corrections')
def _wobble(o, ctx):
    """Small damped reaction of the base hand after the other hand strikes it: {"op": "wobble",
    "side": base hand, "points": [moving hand point, base hand point] (the strike = their closest
    frame), "amp": m, "cycles": n, "frames": duration, "axis": [x, y, z]} (CANT)."""
    bs = _spots()
    allf, corrs, pose = ctx['allf'], ctx['corrs'], ctx['pose']
    s = o['side']
    pm, pb = o.get('points', ['index_tip', 'index_tip'])
    n_in, n_out = ctx['n_in'], ctx['n_out']
    best = None
    for i in range(n_in, len(allf) - n_out):
        pose(allf[i], corrs[i])
        d = (bs['hand_point'](_other(s), pm)[0] - bs['hand_point'](s, pb)[0]).length
        if best is None or d < best[0]:
            best = (d, i)
    i0 = best[1]
    amp = float(o.get('amp', 0.008))
    cyc = float(o.get('cycles', 2))
    dur = int(o.get('frames', 9))
    ax = Vector(o.get('axis', (0, 0, -1))).normalized()
    for k in range(dur + 1):
        i = i0 + k
        if i >= len(allf):
            break
        u = k / dur
        v = amp * math.sin(2 * math.pi * cyc * u) * math.exp(-3.0 * u) * math.sin(math.pi * min(1.0, u * 4)) ** 0.5
        corrs[i][s] = corrs[i][s] + ax * v
    ctx['info'].setdefault('time_edits', []).append({'op': 'wobble', 'strike_frame': allf[i0]['_frame']})


@op('arc', 'corrections')
def _arc(o, ctx):
    """Replace a hand path by a half-circle seen from the side: {"op": "arc", "side": ..., "point":
    hand point, "from": spot, "to": spot, "gap": m off the body at the ends, "bulge": m forward at
    the middle, "phase": ...} (WELCOME: chin -> stomach-chest midpoint)."""
    bs = _spots()
    allf, corrs, pose = ctx['allf'], ctx['corrs'], ctx['pose']
    gap = float(o.get('gap', 0.04))
    bulge = float(o.get('bulge', 0.12))
    for s in _sides(o):
        w, win = _profile(o, _take_slice(ctx), s, ctx['n_in'], len(allf))
        if not win:
            continue
        a, b = win
        A, nA = bs['spot'](o['from'], s)
        B, nB = bs['spot'](o['to'], s)
        A = A + nA * gap
        B = B + nB * gap
        L = max(1, b - a)
        total = {}
        for i in range(a, b + 1):
            u = _ease((i - a) / L)
            tgt = A.lerp(B, u) + Vector((0, -1, 0)) * bulge * math.sin(math.pi * u)
            d = Vector()
            for it in range(2):
                pose(allf[i], corrs[i])
                p = bs['hand_point'](s, o['point'])[0]
                dd = tgt - p
                corrs[i][s] = corrs[i][s] + dd
                d += dd
            total[i] = d
        for i, x in enumerate(w):
            if x > 0 and (i < a or i > b):
                corrs[i][s] = corrs[i][s] + total[a if i < a else b] * x


@op('regular_circle', 'targets')
def _regular_circle(o, ctx):
    """Circling made smooth and even: the wrist path in the phase is fitted with a circle (best
    plane, mean radius) and the hand moves along it at constant speed, as many turns as the take:
    {"op": "regular_circle", "side": ..., "phase": ...} (SUNDAY)."""
    import numpy as np
    frames = ctx['frames']
    for s in _sides(o):
        w, win = _profile(o, frames, s)
        if not win:
            continue
        a, b = win
        idx = [i for i in range(a, b + 1) if ('_tgt' + s) in frames[i]]
        P = np.array([list(frames[i]['_tgt' + s][0]) for i in idx])
        c = P.mean(axis=0)
        _, _, vt = np.linalg.svd(P - c)
        e1, e2 = vt[0], vt[1]
        q = P - c
        x, y = q @ e1, q @ e2
        r = float(np.sqrt(x * x + y * y).mean())
        ang = np.unwrap(np.arctan2(y, x))
        lin = np.linspace(ang[0], ang[-1], len(ang))
        for j, i in enumerate(idx):
            t = c + r * (math.cos(lin[j]) * e1 + math.sin(lin[j]) * e2)
            T, E = frames[i]['_tgt' + s]
            d = (Vector(t.tolist()) - T) * w[i]
            frames[i]['_tgt' + s] = (T + d, E + d)
        # eased edges outside the phase: carry the first/last change
        d0 = None


def load_overrides(path=OVERRIDES):
    if not os.path.exists(path):
        return {}
    with open(path, encoding='utf-8') as fh:
        data = json.load(fh)
    return data.get('signs', {})


def check(label, entry):
    """Raise on anything this module can't apply, so a typo never bakes silently unchanged."""
    bad = set(entry) - ENTRY_KEYS
    if bad:
        raise ValueError('%s: unknown keys %s (allowed: %s)' % (label, sorted(bad), sorted(ENTRY_KEYS)))
    for k, o in enumerate(entry.get('ops', [])):
        if o.get('op') not in OPS:
            raise ValueError('%s: op %d %r is not a known operator (%s)' % (label, k, o.get('op'), sorted(OPS)))


def run_hook(hook, entry, ctx):
    global TOUCH_BODY_TOL, SPOT_SETTLE_TOL
    edited = set()
    strict = next((o for o in entry.get('ops', []) if o['op'] == 'strict_body'), None)
    TOUCH_BODY_TOL, SPOT_SETTLE_TOL = (float(strict.get('tol', 0.0)),) * 2 if strict else _BODY_TOLS
    for o in entry.get('ops', []):
        h, fn = OPS[o['op']]
        if h == hook and o['op'] not in LATE_OPS:
            fn(o, ctx)
            if h == 'corrections':
                edited.update(_sides(o))
    if hook == 'hands':
        for o in entry.get('ops', []):
            if o['op'] == 'hold':
                _hold_hands(o, ctx)
            elif o['op'] == 'mirror_arm' and o.get('orient', True):
                _mirror_hands(o, ctx)
    if hook == 'corrections' and edited:
        ctx['info']['spot_settle_m'] = round(settle_spots(ctx, sorted(edited)), 4)
        if strict:
            for s in _sides(strict):
                fr = ctx.get('_protect', {}).get(s, ())
                for _ in range(int(strict.get('passes', 3))):
                    if not fr or _lift_out(ctx, s, fr, lambda i: _FWD) < 1e-5:
                        break
        # ops marked "after_settle": true run once more after the settle (a no_pass whose hands
        # the settle's forward push moved back into each other: FRIEND 2.8 mm)
        for o in entry.get('ops', []):
            if o.get('after_settle') and OPS[o['op']][0] == 'corrections':
                OPS[o['op']][1](o, ctx)
    if hook == 'corrections':
        for o in entry.get('ops', []):
            if o['op'] in LATE_OPS:
                OPS[o['op']][1](o, ctx)
        for fn, args in ctx.pop('_checks', []):
            fn(ctx, *args)
    if hook == 'leads' and any(o['op'] in ('handshape', 'handshape_blend') for o in entry.get('ops', [])):
        stagger_leads(ctx)


def _ease(u):
    u = min(1.0, max(0.0, u))
    return u * u * u * (10 - 15 * u + 6 * u * u)


@op('lead_bulge', 'leads')
def _lead_bulge(o, ctx):
    """Carry the hands further forward through the lead-in/out (wrist target and elbow hint):
    {"op": "lead_bulge", "d": m forward at the middle of the lead, "which": "in"|"out"|"both",
    "side": ..., "apart": m, "elbow_out": m}. elbow_out: the elbow hint eased outward (sin^2) so
    the upper arm stays clear of the torso side: FRIEND's tucked lead-out elbows sank the upper
    arm into this wide torso and the armpit rule (ARM_SHIFT_GAIN) shoved the whole arm, wrist
    included, ~30 cm out. apart: the hands first separate sideways by this much (each),
    over the first quarter of the lead-out (last quarter of the lead-in), then join the planned
    path: FRIEND ends with the index fingers hooked, and once the take's contact ends the
    collision pass pushed the interlocked hands apart by 20-32 cm, flinging both arms out."""
    allf, n_in, n_out = ctx['allf'], ctx['n_in'], ctx['n_out']
    d = float(o.get('d', 0.0))
    apart = float(o.get('apart', 0.0))
    eout = float(o.get('elbow_out', 0.0))
    which = o.get('which', 'both')
    N = len(allf)
    spans = []
    if which in ('in', 'both'):
        spans += [(i, (i + 1) / (n_in + 1)) for i in range(n_in)]
    if which in ('out', 'both'):
        spans += [(N - n_out + j, (j + 1) / (n_out + 1)) for j in range(n_out)]
    fwd = Vector((0, -d, 0))
    for s in _sides(o):
        out_dir = Vector((1.0 if s == 'L' else -1.0, 0, 0))
        for i, u in spans:
            g = allf[i]
            if ('_tgt' + s) in g:
                T, E = g['_tgt' + s]
                k = math.sin(math.pi * u) ** 2
                uo = u if i >= n_in else 1.0 - u          # 0 at the sign, 1 at rest
                a = _ease(uo / 0.25) * (1.0 - _ease((uo - 0.25) / 0.75))
                off = fwd * k + out_dir * apart * a
                g['_tgt' + s] = (T + off, E + off + out_dir * eout * k)


def stagger_leads(ctx):
    """Re-blend the fingers of the lead-in/out frames between the relaxed hand and the sign's
    first/last handshape with the thumb out of step: forming the shape, the fingers close first
    and the thumb wraps last; releasing it, the thumb lets go first. Blending all five at once
    swept the uncurling index through the unfolding thumb (CAN, TODAY lead-outs, 3.5 mm)."""
    allf, n_in, n_out = ctx['allf'], ctx['n_in'], ctx['n_out']
    N = len(allf)
    for s in SIDES:
        key = '_fq' + s
        if n_in and allf[0].get(key) and allf[n_in].get(key):
            A, B = allf[0][key], allf[n_in][key]
            for i in range(1, n_in):
                u = i / n_in
                wf, wt = _ease(u * 1.25), _ease((u - 0.35) / 0.65)
                allf[i][key] = {n: A[n].slerp(B[n], wt if n.startswith('thumb') else wf) for n in A}
        if n_out and allf[N - 1].get(key) and allf[N - 1 - n_out].get(key):
            B, A = allf[N - 1 - n_out][key], allf[N - 1][key]
            for j in range(1, n_out):
                u = j / n_out
                wt, wf = _ease(u * 1.6), _ease((u - 0.25) / 0.75)
                allf[N - 1 - n_out + j][key] = {n: B[n].slerp(A[n], wt if n.startswith('thumb') else wf) for n in B}


# ---------------------------------------------------------------- gesture phases

SPEED_SIGMA = 1.0     # frames: smoothing of the handshape speed
SPEED_ON = 6.0        # deg/frame of the fastest finger joint: above = handshape changing
CHANGE_MIN = 30.0     # deg: a change run must add up to this much to count
# Speeds and drift use the bend of each finger bone (its Y axis against its parent), not the
# full rotation: twist about a round finger segment doesn't show. The fastest joint is used,
# not the mean: one finger curling (ONE's index straightening half-way through the take) is a
# handshape change, and averaged over 15 joints it stayed under any useful threshold.
MERGE_GAP = 2         # frames: change runs this close are one change
EDGE = 3              # frames left out at each end of a phase when measuring drift


def _gauss(xs, sigma):
    if sigma <= 0 or len(xs) < 3:
        return list(xs)
    r = int(math.ceil(3 * sigma))
    w = [math.exp(-0.5 * (k / sigma) ** 2) for k in range(-r, r + 1)]
    n = len(xs)
    out = []
    for i in range(n):
        s = ws = 0.0
        for k, wk in zip(range(-r, r + 1), w):
            j = min(n - 1, max(0, i + k))
            s += wk * xs[j]
            ws += wk
        out.append(s / ws)
    return out


def _qang(a, b):
    """Angle (deg) between two rotations (q and -q are the same)."""
    d = abs(a.normalized().dot(b.normalized()))
    return math.degrees(2 * math.acos(min(1.0, d)))


_Y = Vector((0.0, 1.0, 0.0))


def _bend(a, b):
    """Angle (deg) between the bone directions (local Y) of two local rotations: bend only."""
    return math.degrees((a @ _Y).angle(b @ _Y, 0.0))


def find_phases(shapes, first_frame=1):
    """Split a sequence of handshapes into gestures at the handshape changes.

    shapes: one dict {finger bone name: local Quaternion} per frame (one hand).
    Returns {'phases': [{'start', 'end'} ...], 'changes': [{'start', 'end', 'deg'} ...],
             'speed': [...]} with frame numbers counted from first_frame.
    A change is a run of frames where the fastest finger joint bends faster than SPEED_ON and
    that adds up to CHANGE_MIN or more; the phase boundary is the speed-weighted middle of the run.
    """
    n = len(shapes)
    if n < 2:
        return {'phases': [{'start': first_frame, 'end': first_frame + n - 1}], 'changes': [], 'speed': [0.0] * n}
    names = list(shapes[0])
    sp = [0.0]
    for a, b in zip(shapes, shapes[1:]):
        sp.append(max(_bend(a[nm], b[nm]) for nm in names))
    sp = _gauss(sp, SPEED_SIGMA)
    runs, cur = [], None
    for i, v in enumerate(sp):
        if v > SPEED_ON:
            if cur and i - cur[1] <= MERGE_GAP + 1:
                cur[1] = i
            else:
                cur = [i, i]
                runs.append(cur)
    changes = []
    for a, b in runs:
        tot = sum(sp[a:b + 1])
        if tot >= CHANGE_MIN:
            mid = sum(i * sp[i] for i in range(a, b + 1)) / tot
            changes.append({'start': a, 'end': b, 'mid': int(round(mid)), 'deg': round(tot, 1)})
    cuts = [0] + [c['mid'] for c in changes] + [n]
    phases = [{'start': first_frame + a, 'end': first_frame + b - 1} for a, b in zip(cuts, cuts[1:]) if b > a]
    for c in changes:
        for k in ('start', 'end', 'mid'):
            c[k] += first_frame
    return {'phases': phases, 'changes': changes, 'speed': [round(v, 2) for v in sp]}


def phase_drift(shapes, phases, first_frame=1):
    """Largest finger-joint bend change (deg) inside each phase, its EDGE frames at both ends
    left out: per joint, the largest bend away from the phase's middle frame. A held handshape
    reads near 0; fingers opening and closing inside a gesture read high."""
    out = []
    names = list(shapes[0]) if shapes else []
    for p in phases:
        a = p['start'] - first_frame + EDGE
        b = p['end'] - first_frame - EDGE
        if b - a < 2:
            out.append(None)
            continue
        mid = shapes[(a + b) // 2]
        worst, wname = 0.0, None
        for nm in names:
            m = max(_bend(mid[nm], shapes[i][nm]) for i in range(a, b + 1))
            if m > worst:
                worst, wname = m, nm
        out.append({'deg': round(worst, 1), 'bone': wname})
    return out


def action_shapes(action, s):
    """Per-frame local finger rotations of side s, read from the action's F-curves (no posing)."""
    act = bpy.data.actions[action] if isinstance(action, str) else action
    a0, a1 = (int(round(x)) for x in act.frame_range)
    curves = {}
    for fc in _fcurves(act):
        dp = fc.data_path
        if dp.startswith('pose.bones["') and dp.endswith('"].rotation_quaternion'):
            curves.setdefault(dp[len('pose.bones["'):-len('"].rotation_quaternion')], {})[fc.array_index] = fc
    shapes = []
    for fr in range(a0, a1 + 1):
        d = {}
        for nm in finger_bone_names(s):
            c = curves.get(nm)
            d[nm] = Quaternion([c[k].evaluate(fr) for k in range(4)]) if c and len(c) == 4 else Quaternion()
        shapes.append(d)
    return shapes, a0


def _fcurves(act):
    """F-curves of an action (Blender 4.4+ slotted actions keep them in layers/strips/channelbags)."""
    if getattr(act, 'fcurves', None) is not None and len(act.fcurves):
        return list(act.fcurves)
    out = []
    for layer in getattr(act, 'layers', []):
        for strip in layer.strips:
            for bag in getattr(strip, 'channelbags', []):
                out.extend(bag.fcurves)
    return out


def action_phases(action, sides=SIDES, sign_only=True):
    """Gesture phases per hand of a baked sign_* action, with the held-shape drift of each phase.
    act['lead'] = [lead-in, lead-out] frame counts (stored by bake_sample, or by
    motion_metrics.ensure_lead for older bakes). sign_only: phases cover only the sign's own
    frames (the lead-in/out, where the hand forms or releases its shape, are left out)."""
    act = bpy.data.actions[action] if isinstance(action, str) else action
    lead = list(act['lead']) if 'lead' in act else None
    out = {'action': act.name, 'lead': lead}
    for s in sides:
        shapes, a0 = action_shapes(act, s)
        if sign_only and lead:
            shapes = shapes[lead[0]:len(shapes) - lead[1]]
            a0 += lead[0]
        ph = find_phases(shapes, a0)
        for p, d in zip(ph['phases'], phase_drift(shapes, ph['phases'], a0)):
            p['drift'] = d
        ph.pop('speed')
        out[s] = ph
    return out
