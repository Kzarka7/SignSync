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
                ang = [math.degrees(_rotvec(h.inverted() @ x).length) for h, x in zip(hq, q)]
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
