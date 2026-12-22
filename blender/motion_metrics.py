"""SignSync - measure how natural a baked sign looks (jitter, twitch, twist, back-and-forth).

Run inside Blender:
    ns = {}; exec(compile(open(PATH, encoding='utf-8').read(), PATH, 'exec'), ns)
    ns['metrics']('sign_AGAIN')            # dict of per-side numbers
    ns['compare'](['sign_AGAIN', ...])     # one compact row per action and side

Numbers are taken from the posed armature on every frame of the action (world space, mm and
degrees per frame at 30 fps). What they mean:
  wrist_acc      wrist acceleration (mm/frame^2): wobble / jitter of the hand path
  wrist_jerk     change of acceleration (mm/frame^3): twitch
  back_forth     velocity reversals per axis while moving (> 1 mm/frame): hand going back and forth
  hand_ang_acc   change of hand angular velocity (deg/frame^2): rotational twitch
  twist          wrist twist (hand about its own axis, relative to the forearm), range and
                 largest per-frame change: wrist corkscrewing
  bend           hand bend away from the forearm line (deg)
  elbow_acc      elbow acceleration (mm/frame^2): elbow wobble
  swivel_vel     elbow swivel about the shoulder-wrist line (deg/frame)
  finger_acc     finger joint angular acceleration (deg/frame^2), mean over all finger bones
"""
import bpy
import math
from mathutils import Vector, Quaternion

ARMATURE = 'Bones'
SIDES = ('L', 'R')
FINGERS = ('thumb', 'index', 'middle', 'ring', 'pinky')


def _sample(action):
    arm = bpy.data.objects[ARMATURE]
    ad = arm.animation_data or arm.animation_data_create()
    old = ad.action
    ad.action = bpy.data.actions[action]
    sc = bpy.context.scene
    oldf = sc.frame_current
    a0, a1 = (int(round(x)) for x in ad.action.frame_range)
    P = arm.pose.bones
    rows = []
    for fr in range(a0, a1 + 1):
        sc.frame_set(fr)
        r = {}
        for s in SIDES:
            h, fa, ua = P['hand.' + s], P['forearm.' + s], P['upper_arm.' + s]
            r[s] = {
                'wrist': h.head.copy(), 'elbow': fa.head.copy(), 'shoulder': ua.head.copy(),
                'hand_q': h.matrix.to_quaternion(), 'fore_q': fa.matrix.to_quaternion(),
                'hand_local': h.rotation_quaternion.normalized(),
                'twist_q': (P['forearm_twist.' + s].matrix.to_quaternion() if ('forearm_twist.' + s) in P else None),
                'fingers': {f: [P['%s_0%d.%s' % (f, k, s)].matrix.to_quaternion() for k in (1, 2, 3)] for f in FINGERS},
            }
        rows.append(r)
    sc.frame_set(oldf)
    ad.action = old
    return rows


def _d(seq):
    return [b - a for a, b in zip(seq, seq[1:])]


def _rotvec(q):
    """Rotation vector (rad) of q, shortest way round (q and -q are the same rotation)."""
    q = q.normalized()
    if q.w < 0:
        q = -q
    ang = 2 * math.acos(max(-1.0, min(1.0, q.w)))
    v = Vector((q.x, q.y, q.z))
    if v.length < 1e-9:
        return Vector()
    return v.normalized() * ang


def _unwrapped_angles(qs):
    """Rotation angle (deg) of each quaternion, continuous over time: _rotvec folds the angle
    back at 180 deg (a fingertip curling past 180 deg from the palm read 150, 178, 152 instead
    of 150, 178, 208, a fake 54 deg/frame^2 spike on GOOD_EVENING). Keeping the quaternion sign
    continuous from frame to frame and taking 2*acos(w) lets the angle go past 180."""
    out, prev = [], None
    for q in qs:
        q = q.normalized()
        if prev is None:
            if q.w < 0:
                q = -q
        elif q.dot(prev) < 0:
            q = -q
        prev = q
        out.append(math.degrees(2 * math.acos(max(-1.0, min(1.0, q.w)))))
    return out


def _ang(q1, q2):
    """Angle (deg) between two orientations."""
    return math.degrees(_rotvec(q1.rotation_difference(q2)).length)


def _twist_bend(rel):
    """Hand twist about its own Y axis and bend (deg), relative to the rest pose on the forearm
    (rel = the hand bone's local rotation)."""
    tw = Quaternion((rel.w, 0.0, rel.y, 0.0))
    if tw.magnitude < 1e-8:
        tw = Quaternion()
    tw.normalize()
    swing = rel @ tw.inverted()
    t = math.degrees(2 * math.atan2(tw.y, tw.w))
    t = (t + 180) % 360 - 180
    return t, math.degrees(_rotvec(swing).length)


def _swivel(sh, el, wr):
    """Elbow angle around the shoulder-wrist line, measured from straight down (deg)."""
    u = (wr - sh)
    if u.length < 1e-6:
        return 0.0
    u.normalize()
    e = el - sh
    e -= u * e.dot(u)
    down = Vector((0, 0, -1))
    down -= u * down.dot(u)
    if e.length < 1e-6 or down.length < 1e-6:
        return 0.0
    a = math.degrees(down.angle(e))
    return a if u.dot(down.cross(e)) >= 0 else -a


def _stats(vals):
    vals = [abs(v) for v in vals]
    if not vals:
        return (0.0, 0.0)
    return (round(sum(vals) / len(vals), 2), round(max(vals), 2))


def metrics(action):
    rows = _sample(action)
    out = {'frames': len(rows)}
    for s in SIDES:
        W = [r[s]['wrist'] * 1000 for r in rows]
        E = [r[s]['elbow'] * 1000 for r in rows]
        v = _d(W)
        travel = sum(x.length for x in v)
        if travel < 30:        # idle arm (hangs relaxed): skip
            out[s] = {'idle': True}
            continue
        a = _d(v)
        j = _d(a)
        back = {}
        for ax, name in enumerate('xyz'):
            n = 0
            prev = 0
            for x in v:
                c = x[ax]
                if abs(c) < 1.0:
                    continue
                sgn = 1 if c > 0 else -1
                if prev and sgn != prev:
                    n += 1
                prev = sgn
            back[name] = n
        hq = [r[s]['hand_q'] for r in rows]
        w = [_ang(a_, b_) for a_, b_ in zip(hq, hq[1:])]
        # angular acceleration: change of the per-frame rotation (world-space rotation vectors)
        dq = [b_ @ a_.inverted() for a_, b_ in zip(hq, hq[1:])]
        aa = [math.degrees((_rotvec(d2) - _rotvec(d1)).length) for d1, d2 in zip(dq, dq[1:])]
        tb = [_twist_bend(r[s]['hand_local']) for r in rows]
        tw = [t for t, _ in tb]
        tw_v = [((b - a_) + 180) % 360 - 180 for a_, b in zip(tw, tw[1:])]
        sw = [_swivel(r[s]['shoulder'], r[s]['elbow'], r[s]['wrist']) for r in rows]
        sw_v = [((b - a_) + 180) % 360 - 180 for a_, b in zip(sw, sw[1:])]
        fa = []
        for f in FINGERS:
            for k in range(3):
                q = [r[s]['fingers'][f][k] for r in rows]
                # finger angle relative to the hand, so whole-hand motion doesn't count
                ang = _unwrapped_angles([h.inverted() @ x for h, x in zip(hq, q)])
                fa += _d(_d(ang))
        out[s] = {
            'travel_mm': round(travel),
            'wrist_acc': _stats([x.length for x in a]),
            'wrist_jerk': _stats([x.length for x in j]),
            'back_forth': back,
            'hand_ang_vel': _stats(w),
            'hand_ang_acc': _stats(aa),
            'twist_range': [round(min(tw)), round(max(tw))],
            'twist_vel': _stats(tw_v),
            'bend_max': round(max(b for _, b in tb)),
            'elbow_acc': _stats([x.length for x in _d(_d(E))]),
            'swivel_vel': _stats(sw_v),
            'finger_acc': _stats(fa),
        }
    return out


def _peak(seq):
    """(largest value, its index)."""
    k = max(range(len(seq)), key=lambda i: seq[i])
    return seq[k], k


def jump_report(action):
    """Largest one-frame step of each elbow and wrist (mm) and the peak accelerations, each with
    its action frame and where it falls ('lead-in', 'sign', 'lead-out'). A sudden jump shows as a
    step far above its neighbours: 'ratio' = the step over the mean of the steps 2-4 frames away."""
    rows = _sample(action)
    act = bpy.data.actions[action]
    f0 = int(round(act.frame_range[0]))
    n = len(rows)
    lead = list(act['lead']) if 'lead' in act else None

    def where(fr):
        if not lead:
            return '?'
        k = fr - f0
        return 'lead-in' if k < lead[0] else ('lead-out' if k >= n - lead[1] else 'sign')
    out = {'frames': n, 'lead': lead}
    for s in SIDES:
        if sum(x.length for x in _d([r[s]['wrist'] * 1000 for r in rows])) < 30:
            out[s] = {'idle': True}
            continue
        d = {}
        for part in ('elbow', 'wrist'):
            v = _d([r[s][part] * 1000 for r in rows])
            st = [x.length for x in v]
            m, k = _peak(st)
            near = [st[j] for j in range(max(0, k - 4), min(len(st), k + 5)) if abs(j - k) >= 2]
            a, ka = _peak([x.length for x in _d(v)])
            d[part] = {'step_mm': round(m, 1), 'step_frame': f0 + k + 1, 'step_where': where(f0 + k + 1),
                       'ratio': round(m / max(1.0, sum(near) / max(1, len(near))), 1),
                       'acc': round(a, 1), 'acc_frame': f0 + ka + 1, 'acc_where': where(f0 + ka + 1)}
        out[s] = d
    return out


def compare(actions):
    lines = []
    for a in actions:
        m = metrics(a)
        for s in SIDES:
            d = m[s]
            if d.get('idle'):
                continue
            lines.append('%-12s %s acc %s jerk %s bf %s angacc %s tw %s twv %s bend %d elb %s swv %s fing %s' % (
                a, s, d['wrist_acc'], d['wrist_jerk'], '%d/%d/%d' % (d['back_forth']['x'], d['back_forth']['y'], d['back_forth']['z']),
                d['hand_ang_acc'], d['twist_range'], d['twist_vel'], d['bend_max'], d['elbow_acc'], d['swivel_vel'],
                d['finger_acc']))
    return lines


# ---------------------------------------------------------------- fingers: penetration and held shape
#
# finger_report(action) adds two numbers per hand (SIGN_FIX_PLAN.md, global rule 2):
#   finger_pen_mm   deepest point of a finger inside the palm or inside another finger (mm),
#                   any frame. Every hand piece of UE_Mannequin is weighted 100% to one bone, so
#                   pieces are moved rigidly with their bone's pose matrix (no mesh evaluation).
#                   Checked: finger _02/_03 and thumb _02/_03 pieces against the palm; every
#                   finger piece against the pieces of the other fingers (pieces of the same
#                   finger overlap at the joints by design and are not compared).
#   drift_deg       held-shape drift: largest finger-joint movement inside a gesture phase
#                   (sign_edit.find_phases / phase_drift); `changes` = number of handshape changes.

import os as _os

_HERE = r'C:\Users\johng\Documents\Softwares\SignSync\blender'
MESH = 'UE_Mannequin'
PEN_MIN_MM = 0.5          # shallower readings are numerical noise at touching surfaces
_PIECES = {}


def _sign_edit():
    p = _os.path.join(_HERE, 'sign_edit.py')
    ns = {}
    exec(compile(open(p, encoding='utf-8').read(), p, 'exec'), ns)
    return ns


def _hand_pieces():
    """{side: [piece]}: piece = {'bone', 'finger' ('palm' for the hand bone), 'seg', 'verts'
    (armature rest space), 'bvh' (rest space), 'c', 'r' (bounding sphere)}. Cached per mesh."""
    from mathutils.bvhtree import BVHTree
    ob = bpy.data.objects[MESH]
    arm = bpy.data.objects[ARMATURE]
    key = (ob.data.name, len(ob.data.vertices))
    if _PIECES.get('key') == key:
        return _PIECES['pieces']
    me = ob.data
    to_arm = arm.matrix_world.inverted() @ ob.matrix_world
    gname = {g.index: g.name for g in ob.vertex_groups}
    want = {}
    for s in SIDES:
        want['hand.' + s] = (s, 'palm', 0)
        for f in FINGERS:
            for k in (1, 2, 3):
                want['%s_0%d.%s' % (f, k, s)] = (s, f, k)
    owner = []
    for v in me.vertices:
        best = max(v.groups, key=lambda g: g.weight, default=None)
        owner.append(gname.get(best.group) if best else None)
    # islands (connected pieces) by union-find over the edges
    par = list(range(len(me.vertices)))

    def find(i):
        while par[i] != i:
            par[i] = par[par[i]]
            i = par[i]
        return i
    for e in me.edges:
        a, b = find(e.vertices[0]), find(e.vertices[1])
        if a != b:
            par[a] = b
    isl = {}
    for i, nm in enumerate(owner):
        if nm in want:
            isl.setdefault((find(i), nm), []).append(i)
    pieces = {s: [] for s in SIDES}
    for (root, nm), idx in isl.items():
        s, f, k = want[nm]
        vs = set(idx)
        co = [to_arm @ me.vertices[i].co for i in idx]
        remap = {i: n for n, i in enumerate(idx)}
        polys = [[remap[i] for i in p.vertices] for p in me.polygons if p.vertices[0] in vs]
        if len(polys) < 4:
            continue
        c = sum(co, Vector()) / len(co)
        pieces[s].append({'bone': nm, 'finger': f, 'seg': k, 'verts': co, 'polys': polys,
                          'bvh': BVHTree.FromPolygons(co, polys), 'c': c,
                          'r': max((p - c).length for p in co)})
    _PIECES.update(key=key, pieces=pieces)
    return pieces


_RAY_DIRS = [Vector(v).normalized() for v in ((0.31, 0.12, 0.94), (-0.83, 0.45, -0.33), (0.2, -0.96, 0.18))]


def _parity_inside(bvh, q):
    """Inside a closed piece: most of 3 rays cross its surface an odd number of times. (The
    nearest face's normal alone misreads points near edges and corners as inside.)"""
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


def _inside_depth(bvh, q):
    hit = bvh.find_nearest(q)
    if hit[0] is None:
        return 0.0
    loc, nrm, _, dist = hit
    if (q - loc).dot(nrm) >= 0 or dist * 1000 < PEN_MIN_MM:
        return 0.0
    return dist if _parity_inside(bvh, q) else 0.0


def finger_penetration(action, step=1):
    """Per side: {'palm_mm', 'palm_frame', 'finger_mm', 'finger_frame', 'pair'} (deepest points)."""
    arm = bpy.data.objects[ARMATURE]
    ad = arm.animation_data or arm.animation_data_create()
    old, sc = ad.action, bpy.context.scene
    oldf = sc.frame_current
    ad.action = bpy.data.actions[action]
    a0, a1 = (int(round(x)) for x in ad.action.frame_range)
    pieces = _hand_pieces()
    P, B = arm.pose.bones, arm.data.bones
    rest_inv = {nm: B[nm].matrix_local.inverted() for s in SIDES for nm in {p['bone'] for p in pieces[s]}}
    out = {s: {'palm_mm': 0.0, 'palm_frame': None, 'palm_piece': None, 'finger_mm': 0.0,
               'finger_frame': None, 'pair': None} for s in SIDES}
    try:
        for fr in range(a0, a1 + 1, step):
            sc.frame_set(fr)
            M = {nm: P[nm].matrix @ ri for nm, ri in rest_inv.items()}     # rest -> posed (armature)
            for s in SIDES:
                pcs = pieces[s]
                palm = [p for p in pcs if p['finger'] == 'palm']
                fing = [p for p in pcs if p['finger'] != 'palm']
                o = out[s]
                for p in fing:
                    if p['seg'] == 1:
                        continue
                    for q in palm:
                        T = M[q['bone']].inverted() @ M[p['bone']]
                        if (T @ p['c'] - q['c']).length > p['r'] + q['r']:
                            continue
                        d = max(_inside_depth(q['bvh'], T @ v) for v in p['verts'])
                        if d * 1000 > o['palm_mm']:
                            o['palm_mm'], o['palm_frame'], o['palm_piece'] = d * 1000, fr, p['bone']
                for i, p in enumerate(fing):
                    for q in fing:
                        if q['finger'] == p['finger']:
                            continue
                        T = M[q['bone']].inverted() @ M[p['bone']]
                        if (T @ p['c'] - q['c']).length > p['r'] + q['r']:
                            continue
                        d = max(_inside_depth(q['bvh'], T @ v) for v in p['verts'])
                        if d * 1000 > o['finger_mm']:
                            o['finger_mm'], o['finger_frame'] = d * 1000, fr
                            o['pair'] = '%s in %s' % (p['bone'], q['bone'])
    finally:
        ad.action = old
        sc.frame_set(oldf)
    for s in SIDES:
        for k in ('palm_mm', 'finger_mm'):
            v = out[s][k]
            out[s][k] = round(v, 1) if v >= PEN_MIN_MM else 0.0
    return out


def ensure_lead(action):
    """Store act['lead'] = [lead-in, lead-out] on an action baked before bake_sample did that,
    recomputed from its source sample with retarget_landmarks.lead_counts (no re-bake)."""
    act = bpy.data.actions[action]
    if 'lead' not in act and act.get('source_sample') and _os.path.exists(act['source_sample']):
        p = _os.path.join(_HERE, 'retarget_landmarks.py')
        ns = {}
        exec(compile(open(p, encoding='utf-8').read(), p, 'exec'), ns)
        act['lead'] = list(ns['lead_counts'](act['source_sample']))
    return list(act['lead']) if 'lead' in act else None


def finger_report(action, step=1):
    """finger_penetration + held-shape drift and handshape changes per side, for active hands
    only (an idle hand that hangs relaxed is reported as {'idle': True})."""
    pen = finger_penetration(action, step)
    ph = _sign_edit()['action_phases'](action)
    m = metrics(action)
    out = {'action': action, 'lead': ph['lead'], 'frames': m['frames']}
    for s in SIDES:
        if m[s].get('idle'):
            out[s] = {'idle': True}
            continue
        drifts = [p['drift']['deg'] for p in ph[s]['phases'] if p.get('drift')]
        worst = max((p for p in ph[s]['phases'] if p.get('drift')), key=lambda p: p['drift']['deg'], default=None)
        out[s] = dict(pen[s], drift_deg=max(drifts, default=0.0),
                      drift_where=(worst and '%d-%d %s' % (worst['start'], worst['end'], worst['drift']['bone'])),
                      changes=len(ph[s]['changes']))
    return out


FLAG_PEN_MM = 1.0       # finger inside the palm / another finger deeper than this
FLAG_DRIFT_DEG = 10.0   # a held handshape moving more than this inside a gesture


def finger_table(labels, out_file):
    """Markdown table of finger_report for sign_<label> actions (baseline before the fixes, and
    after each stage). Returns the rows."""
    rows = []
    for lab in labels:
        a = 'sign_' + lab
        ensure_lead(a)
        rows.append((lab, finger_report(a)))
    lines = ['# Finger metrics', '',
             'Per active hand: finger inside the palm (mm), finger inside another finger (mm, with the',
             'deepest pair), held-shape drift (largest finger-joint movement inside a gesture, deg; lead-in/out',
             'left out) and the number of handshape changes. Flags: penetration > %.0f mm, drift > %.0f deg.' % (FLAG_PEN_MM, FLAG_DRIFT_DEG),
             'Made by `motion_metrics.finger_table` (SIGN_FIX_PLAN.md stage 1).', '',
             'Frames are action frames (@f); "lead" marks a value inside the lead-in/out. Lead unknown (source',
             'sample moved since the bake): drift is measured over the whole action.', '',
             '| Sign | Hand | Lead in/out | Palm mm | Finger mm | Deepest pair | Drift deg | Changes | Flags |',
             '|---|---|---|---|---|---|---|---|---|']
    for lab, r in rows:
        for s in SIDES:
            d = r[s]
            if d.get('idle'):
                continue
            fl = []
            if d['palm_mm'] > FLAG_PEN_MM:
                fl.append('palm')
            if d['finger_mm'] > FLAG_PEN_MM:
                fl.append('fingers')
            if d['drift_deg'] > FLAG_DRIFT_DEG:
                fl.append('drift')
            lead = r.get('lead')
            n = r.get('frames')

            def at(v, fr):
                if not v:
                    return '0'
                tag = ''
                if lead and n and (fr <= lead[0] or fr > n - lead[1]):
                    tag = ' lead'
                return '%s @f%d%s' % (v, fr, tag)
            lines.append('| %s | %s | %s | %s | %s | %s | %s | %d | %s |' % (
                lab, s, '%d / %d' % tuple(lead) if lead else '?',
                at(d['palm_mm'], d['palm_frame']) + (' (%s)' % d['palm_piece'] if d['palm_mm'] else ''),
                at(d['finger_mm'], d['finger_frame']), d['pair'] or '',
                '%s (%s)' % (d['drift_deg'], d['drift_where']) if d['drift_deg'] else '0', d['changes'],
                ', '.join(fl) or '—'))
    with open(out_file, 'w', encoding='utf-8', newline='\n') as fh:
        fh.write('\n'.join(lines) + '\n')
    return rows
