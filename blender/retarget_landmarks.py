"""SignSync - retarget one recorded sign sample (MediaPipe landmarks) onto the mannequin rig.

Reads a SignSync Dataset sample JSON (schemaVersion 1: sequences[0].frames[].raw with
pose / leftHand / rightHand landmarks), converts the landmarks to bone rotations on the
armature and bakes them into an action named "sign_<LABEL>". Optionally builds a "ghost"
skeleton of the source landmarks next to the avatar for side-by-side checking.

Run inside Blender (the rig must use the cleaned bone names: upper_arm.L, hand.R, index_01.L ...):

    ns = {}
    exec(compile(open(PATH).read(), PATH, 'exec'), ns)
    ns['bake_sample'](r'...\\samples\\AGAIN\\AGAIN-<id>.json')

Per-sign corrections: if `sign_overrides.json` (next to this file) has an entry for the sign,
sign_edit.py is loaded and its operators run at fixed hook points of the bake (see
sign_edit.py and SIGN_FIX_PLAN.md). A sign without an entry bakes exactly as before.

Mapping (camera-facing signer, video not mirrored):
    image x (right)  -> avatar +X (signer's left)
    image y (down)   -> avatar -Z
    landmark z (toward camera is negative) -> avatar Y (front is -Y)
Arm depth is rebuilt from bone length (2D length + known segment length), using the
landmark z only for its sign, because single-camera pose z is noisy.
"""
import bpy
import json
import math
import os
from mathutils import Vector, Matrix, Quaternion

HERE = r'C:\Users\johng\Documents\Softwares\SignSync\blender'
ARMATURE = 'Bones'
MESH = 'UE_Mannequin'
COARSE_MESH = 'UE_Mannequin_coarse'   # backup kept by smooth_hands.round_fingers
FPS = 30
LEAD = 20          # nominal frames of the generated lead-in (rest -> first sign pose) and lead-out;
                   # the actual length scales with the hand's travel (LEAD_PER_M, LEAD_RANGE).
                   # A fixed 12 frames made the hand rise at up to 3.6 m/s
LEAD_PER_M = 42    # frames per metre of wrist travel: keeps the peak speed near 1.3 m/s
LEAD_RANGE = (16, 30)
LEAD_BULGE = 0.08  # m the hand path bows forward during the lead-in/out (clears hips and thighs)
LEAD_TUCK = 0.12   # share by which the hand comes closer to the shoulder mid-lead (elbow bends)
LEAD_X_LAG = 0.2   # share of the lead-in before the hand starts moving sideways (see lead_frames)
LEAD_ELBOW_ACC = 0.008   # m/frame^2: a lead whose planned elbow path accelerates harder is made
                         # longer (the elbow swings ~150 deg when the hand comes close to the
                         # shoulder: YESTERDAY, POSS-2), up to LEAD_MAX_FRAMES. The IK elbow of a
                         # folded arm comes out up to ~1.6x the planned one (HAPPY: 12 planned ->
                         # 19 baked; with 8: 13).
LEAD_MAX_FRAMES = 36
TIME_REG = 3       # half-window (frames) for regularising source timestamps: browser-recorded
                   # WebM clips stamp frames 6-109 ms apart, which made the motion stutter
# Natural-motion filtering. Landmarks say where the hand should be; how it gets there is
# shaped here. Sigmas are in output frames (30 fps); each channel's own speed picks a sigma
# between the "still" and the "moving" value, so holds are calm and fast moves stay sharp.
POS_SIGMA = (4.0, 1.5)       # wrist target: (still, moving)
POS_SPEED = (0.004, 0.02)    # m/frame: below = still, above = moving
DEPTH_SIGMA_MUL = 2.0        # depth (Y) is rebuilt from 2D length and is the noisiest axis
ROT_SIGMA = (3.5, 1.5)       # hand orientation
ROT_SPEED = (1.5, 6.0)       # deg/frame
FING_SIGMA = (3.0, 1.2)      # finger joints (handshape)
FING_SPEED = (2.0, 10.0)     # deg/frame, mean over the hand's finger joints
ROT_OUTLIER = math.radians(35)   # an orientation this far from its neighbourhood is a bad detection
FING_OUTLIER = math.radians(40)
ELBOW_SIGMA = 4.0            # elbow swivel (angle about the shoulder-wrist line) smoothing
ELBOW_NATURAL = 0.5          # share of a natural elbow (down and a little out) mixed into the
                             # signer's elbow; the pose elbow landmark is noisy and wanders
ELBOW_NATURAL_DEG = 20.0     # natural swivel: elbow this far outward from straight down
ELBOW_REF = (0.0, -0.3, -1.0)    # swivel 0 = elbow toward this direction (down, a little forward)
WRIST_KNEE = math.radians(25)    # wrist bend is kept as is up to here, then eased toward ...
WRIST_MAX = math.radians(50)     # ... this asymptote (soft limit, no kink when it engages)
TWIST_RANGE = (-175.0, 95.0)  # deg, plausible wrist twist (hand about its own axis relative to the IK
                             # forearm, from the rig's rest relation) for the left hand; mirrored
                             # for the right. Measured on good frames: -143..65 (L), -54..131 (R).
                             # A hand orientation needing more is a bad detection (THREE's first
                             # frames: 134-172 deg, then a 280 deg sweep in 5 frames)
DEPTH_KNEE = 0.24            # m in front of the shoulder joint kept as reconstructed ...
DEPTH_MAX = 0.40             # ... further forward is eased toward this
REACH_KNEE = 0.85            # share of the arm length reached unchanged (about 60 deg elbow bend) ...
REACH_MAX = 0.95             # ... the rest eased toward this (about 35 deg bend), see smooth_targets
TWIST_JUMP = 40.0            # deg/frame: a faster wrist-twist change is a detection jump
TWIST_SPIKE = 35.0           # deg off the local median: a spike
TWIST_RUN_MIN = 8            # frames: shorter runs between such jumps are bad detections
TWIST_SHARE = 0.6            # share of the wrist twist shown in the lower forearm (forearm_twist):
                             # pronation happens in the forearm, not in the wrist joint
SMOOTH = 5         # window (frames) for the hand-contact weight
LANDMARK_SIGMA = 1.5   # Gaussian smoothing (frames) of raw landmarks
CORR_SIGMA = 2.0       # Gaussian smoothing (frames) of contact/collision corrections
REFINE_ROUNDS = 2      # contact/collision re-solve + re-smooth rounds before keying
REFINE_SIGMA = 2.0     # smoothing after each refine round
WARM_DECAY = 0.0       # warm-start decay (0 = solve each frame from scratch; measured smoother
                       # here than warm-starting, once targets and corrections are smoothed)
SIDES = ('L', 'R')
POSE_NAME = {'L': 'left', 'R': 'right'}
FINGERS = {
    'thumb': [1, 2, 3, 4],
    'index': [5, 6, 7, 8],
    'middle': [9, 10, 11, 12],
    'ring': [13, 14, 15, 16],
    'pinky': [17, 18, 19, 20],
}
CURL_MIN, CURL_MAX = math.radians(-15), math.radians(110)
TARGET_SCALE = 'scale'   # 'scale' = body (shoulder width), 'arm_scale' = arm length
RELAX_ABDUCT_DEG = 24.0  # relaxed upper-arm angle out from the body; armpit overlap measured
                         # (elbow forward -0.12): 24 deg 2.0 cm (7 inner vertices); earlier (0.05):
                         # 35 deg 0, 30 deg 1.0 cm, 28 deg 1.4 cm (2 inner vertices), 24 deg 2.3 cm
RELAX_UPPER_Y = -0.12    # relaxed upper-arm lean (negative = elbow forward; eases the armpit)
RELAX_FOREARM_X = 0.30   # relaxed forearm slant (negative = inward); 0.30 = nearly straight elbow
                         # (8.6 deg bend with RELAX_ABDUCT_DEG 24); -0.15 was a visibly bent elbow
RELAX_HAND_X = 0.35      # relaxed hand outward slant (about in line with the forearm)
IDLE_HAND_FRAC = 0.2    # hand detected in fewer frames than this -> that arm hangs relaxed
FINGER_CLAMP = True     # move fingers that pass into the palm / another finger toward rest just
                        # enough (handshapes.clamp_sequence, time-smoothed); SIGN_FIX_PLAN.md rule 2


# ---------------------------------------------------------------- data loading

def _px(p, W, H):
    return Vector((p['x'] * W, p['y'] * H, p.get('z', 0.0) * W))


def load_sample(path):
    with open(path, encoding='utf-8') as fh:
        d = json.load(fh)
    q = d['sequences'][0]
    vi = q.get('videoImport') or {}
    W = vi.get('width') or 1280
    H = vi.get('height') or 720
    frames = []
    for fr in q['frames']:
        raw = fr.get('raw') or {}
        pose = raw.get('pose')
        if not pose:
            continue
        f = {'t': fr['timestamp']}
        for s in SIDES:
            n = POSE_NAME[s]
            f['sh' + s] = _px(pose[n + 'Shoulder'], W, H)
            f['el' + s] = _px(pose[n + 'Elbow'], W, H)
            f['wr' + s] = _px(pose[n + 'Wrist'], W, H)
        f['nose'] = _px(pose['nose'], W, H)
        # Assign hands to sides by nearest pose wrist (raw labels are not trusted).
        hands = [h for h in (raw.get('leftHand'), raw.get('rightHand')) if h]
        pts = [[_px(p, W, H) for p in h] for h in hands]
        f['handL'] = f['handR'] = None
        def d2(a, b):
            return (a.x - b.x) ** 2 + (a.y - b.y) ** 2
        if len(pts) == 2:
            a, b = pts
            keep = d2(a[0], f['wrL']) + d2(b[0], f['wrR'])
            swap = d2(a[0], f['wrR']) + d2(b[0], f['wrL'])
            f['handL'], f['handR'] = (a, b) if keep <= swap else (b, a)
        elif len(pts) == 1:
            a = pts[0]
            side = 'L' if d2(a[0], f['wrL']) <= d2(a[0], f['wrR']) else 'R'
            f['hand' + side] = a
        frames.append(f)
    return d['labels'][0] if d.get('labels') else q.get('label', 'SIGN'), frames


def fill_and_smooth(frames):
    """Hold the nearest detected hand over gaps, then smooth every point over time."""
    n = len(frames)
    for s in SIDES:
        k = 'hand' + s
        idx = [i for i, f in enumerate(frames) if f[k]]
        if not idx:
            continue
        for i, f in enumerate(frames):
            if not f[k]:
                j = min(idx, key=lambda j: abs(j - i))
                f[k] = [v.copy() for v in frames[j][k]]
        # The arm chain ends at the hand model's wrist point, not the pose model's: the pose
        # wrist jumps when the hand moves fast or enters the frame (THREE: hip to chest height
        # and back from frame to frame) while the hand landmarks stay steady. Depth sign still
        # comes from the pose (hand landmark z is relative to the hand's own wrist).
        for f in frames:
            h0 = f[k][0]
            f['wr' + s] = Vector((h0.x, h0.y, f['wr' + s].z))
    frames = resample(frames)
    n = len(frames)
    keys = [k for k in frames[0] if k != 't']
    out = [{'t': f['t']} for f in frames]
    for k in keys:
        if any(f[k] is None for f in frames):
            for g in out:
                g[k] = None
        elif isinstance(frames[0][k], list):
            per_lm = [asmooth([f[k][m] for f in frames], [LANDMARK_SIGMA] * n) for m in range(21)]
            for i, g in enumerate(out):
                g[k] = [per_lm[m][i] for m in range(21)]
        else:
            for g, v in zip(out, asmooth([f[k] for f in frames], [LANDMARK_SIGMA] * n)):
                g[k] = v
    return out


def resample(frames):
    """Even 30 fps frames from irregularly timed ones.

    Timestamps are first regularised (centred moving average, TIME_REG frames each side): the
    browser-recorded clips stamp frames 6-109 ms apart around a steady ~24 fps, and keying them
    where they fell made the speed jump from frame to frame. Every landmark is then linearly
    interpolated at each 1/30 s.
    """
    n = len(frames)
    t = [f['t'] for f in frames]
    tr = []
    for i in range(n):
        r = min(TIME_REG, i, n - 1 - i)
        tr.append(sum(t[i - r:i + r + 1]) / (2 * r + 1))
    for i in range(1, n):
        tr[i] = max(tr[i], tr[i - 1] + 1.0)
    step = 1000.0 / FPS
    count = int((tr[-1] - tr[0]) // step) + 1
    out = []
    j = 0
    for k in range(count):
        tk = tr[0] + k * step
        while j < n - 2 and tr[j + 1] < tk:
            j += 1
        a = 0.0 if tr[j + 1] == tr[j] else min(1.0, max(0.0, (tk - tr[j]) / (tr[j + 1] - tr[j])))
        f0, f1 = frames[j], frames[j + 1] if j + 1 < n else frames[j]
        g = {'t': tk}
        for key, v in f0.items():
            if key == 't':
                continue
            w = f1[key]
            if v is None or w is None:
                # after fill only idle hands are None, and then on every frame
                g[key] = None if v is None else ([p.copy() for p in v] if isinstance(v, list) else v.copy())
            elif isinstance(v, list):
                g[key] = [p.lerp(q, a) for p, q in zip(v, w)]
            else:
                g[key] = v.lerp(w, a)
        out.append(g)
    return out


def _ext(seq, j):
    """seq[j] for any j: beyond the ends, point-reflected (linear extrapolation), so smoothing
    keeps the motion's speed at the clip ends instead of flattening it (which made the hand
    stall where the clip meets the generated lead-out)."""
    n = len(seq)
    if j < 0:
        return seq[0] * 2 - seq[min(n - 1, -j)]
    if j >= n:
        return seq[-1] * 2 - seq[max(0, 2 * (n - 1) - j)]
    return seq[j]


def asmooth(seq, sigmas):
    """Gaussian smoothing with a per-frame sigma (Vectors or floats), speed kept at the ends."""
    n = len(seq)
    out = []
    for i in range(n):
        s = sigmas[i]
        if s <= 0.05:
            out.append(seq[i].copy() if hasattr(seq[i], 'copy') else seq[i])
            continue
        r = max(1, int(math.ceil(2.5 * s)))
        acc, tot = seq[i] * 0.0, 0.0
        for j in range(i - r, i + r + 1):
            w = math.exp(-0.5 * ((j - i) / s) ** 2)
            acc = acc + _ext(seq, j) * w
            tot += w
        out.append(acc / tot)
    return out


def qsmooth(seq, sigmas):
    """Gaussian smoothing of quaternions with a per-frame sigma (sign-aligned weighted mean)."""
    n = len(seq)
    out = []
    for i in range(n):
        s = sigmas[i] if not isinstance(sigmas, (int, float)) else sigmas
        c = seq[i]
        if s <= 0.05:
            out.append(c.copy())
            continue
        r = max(1, int(math.ceil(2.5 * s)))
        acc = Quaternion((0, 0, 0, 0))
        for j in range(max(0, i - r), min(n, i + r + 1)):
            q = seq[j]
            w = math.exp(-0.5 * ((j - i) / s) ** 2)
            if q.dot(c) < 0:
                w = -w
            acc = Quaternion((acc.w + q.w * w, acc.x + q.x * w, acc.y + q.y * w, acc.z + q.z * w))
        out.append(acc.normalized())
    return out


def speed_sigmas(speeds, speed_lims, sigma_lims):
    """Per-frame sigma from a channel's speed: still -> sigma_lims[0], moving -> [1]."""
    sp = gsmooth([Vector((v, 0, 0)) for v in speeds], 2.0)
    lo, hi = speed_lims
    out = []
    for v in sp:
        u = min(1.0, max(0.0, (v.x - lo) / (hi - lo)))
        u = u * u * (3 - 2 * u)
        out.append(sigma_lims[0] + (sigma_lims[1] - sigma_lims[0]) * u)
    return out


def _qangle(a, b):
    """Angle (rad) between two orientations."""
    return 2 * math.acos(min(1.0, abs(a.dot(b))))


def fix_outliers(seq, limit, half=3, extra_bad=None):
    """Replace orientations that jump away from their neighbourhood (a bad detection, e.g. a
    hand flipped 180 deg for a few frames) by slerping between the nearest good frames.
    The neighbourhood reference is the medoid of the window (the sample closest to the rest).
    extra_bad: frames already known to be bad (e.g. anatomically impossible)."""
    n = len(seq)
    bad = []
    for i in range(n):
        if extra_bad and extra_bad[i]:
            bad.append(True)
            continue
        win = [q for k, q in enumerate(seq[max(0, i - half):i + half + 1], max(0, i - half))
               if not (extra_bad and extra_bad[k])] or [seq[i]]
        med = min(win, key=lambda q: sum(_qangle(q, p) for p in win))
        bad.append(_qangle(seq[i], med) > limit)
    good = [i for i in range(n) if not bad[i]]
    if not good or len(good) == n:
        return [q.copy() for q in seq]
    out = []
    for i in range(n):
        if not bad[i]:
            out.append(seq[i].copy())
            continue
        lo = max((g for g in good if g < i), default=None)
        hi = min((g for g in good if g > i), default=None)
        if lo is None:
            out.append(seq[hi].copy())
        elif hi is None:
            out.append(seq[lo].copy())
        else:
            out.append(seq[lo].slerp(seq[hi], (i - lo) / (hi - lo)))
    return out


def minjerk(u):
    """Minimum-jerk easing 0..1 (how people time a reach: smooth start and stop)."""
    u = min(1.0, max(0.0, u))
    return u * u * u * (10 - 15 * u + 6 * u * u)


def gsmooth(seq, sigma):
    """Gaussian smoothing of a sequence of Vectors (kernel renormalised at the clip ends)."""
    if sigma <= 0 or len(seq) < 3:
        return [v.copy() for v in seq]
    r = max(1, int(math.ceil(2.5 * sigma)))
    w = [math.exp(-0.5 * (k / sigma) ** 2) for k in range(-r, r + 1)]
    n = len(seq)
    out = []
    for i in range(n):
        acc, tot = seq[i] * 0.0, 0.0
        for k in range(-r, r + 1):
            j = i + k
            if 0 <= j < n:
                acc = acc + seq[j] * w[k + r]
                tot += w[k + r]
        out.append(acc / tot)
    return out


# ---------------------------------------------------------------- rig helpers

def _arm():
    return bpy.data.objects[ARMATURE]


def _upd():
    bpy.context.view_layer.update()


def _to_av(v):
    """Pixel-space delta -> avatar-space direction (unscaled)."""
    return Vector((v.x, v.z, -v.y))


def _reset_pose():
    for pb in _arm().pose.bones:
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
        pb.scale = (1, 1, 1)
    _upd()


def set_world_rot(pb, head, rot3):
    """Set a pose bone's armature-space orientation about its head, as pure rotation.

    Assigning pb.matrix decomposes into loc/rot/scale and leaks small scale/shear errors
    that compound across frames, so location and scale are forced back to rest here.
    """
    pb.matrix = Matrix.Translation(head) @ rot3.to_4x4()
    pb.location = (0, 0, 0)
    pb.scale = (1, 1, 1)
    pb.rotation_quaternion = pb.rotation_quaternion.normalized()
    _upd()


def aim(pb, direction):
    """Rotate pose bone (world space, about its head) so its Y axis points along direction."""
    _upd()
    m = pb.matrix.copy()
    rot = m.to_3x3().normalized()
    cur = (rot @ Vector((0, 1, 0))).normalized()
    q = cur.rotation_difference(direction.normalized())
    set_world_rot(pb, m.translation.copy(), q.to_matrix() @ rot)


def curl_x(pb, direction):
    """Hinge joint: rotate about the bone's local X only, toward direction (clamped)."""
    pb.rotation_quaternion = (1, 0, 0, 0)
    _upd()
    t = pb.matrix.to_3x3().transposed() @ direction
    ang = max(CURL_MIN, min(CURL_MAX, math.atan2(t.z, t.y)))
    pb.rotation_quaternion = Quaternion((1, 0, 0), ang)
    _upd()


def _basis(wrist, middle, index, pinky):
    a = (middle - wrist).normalized()
    b = index - pinky
    n = a.cross(b).normalized()
    b = n.cross(a).normalized()
    return Matrix((a, b, n)).transposed()


def segment_dir(a, b, length_px):
    """3D direction from a to b: 2D from the image, depth from the known segment length."""
    d = b - a
    l2 = math.hypot(d.x, d.y)
    depth = math.sqrt(max(length_px ** 2 - l2 ** 2, 0.0))
    depth = -depth if (b.z - a.z) < 0 else depth
    return _to_av(Vector((d.x, d.y, depth)))


_RELAXED = {}


def relaxed_targets():
    """Relaxed pose per side as IK inputs: wrist, elbow, hand orientation (armature space) and
    finger rotations. Built once from the aimed relaxed pose (_relax_aim), so the relaxed arm,
    the lead-in/out and the idle arm all come from the same IK solve and join without a pop."""
    if _RELAXED:
        return _RELAXED
    P = _arm().pose.bones
    _reset_pose()
    for s in SIDES:
        _relax_aim(s)
    _upd()
    for s in SIDES:
        _RELAXED[s] = {
            'wrist': P['hand.' + s].head.copy(),
            'elbow': P['forearm.' + s].head.copy(),
            'dir': P['hand.' + s].tail - P['hand.' + s].head,
            'fq': {n: P[n].rotation_quaternion.copy() for n in _finger_bones(s)},
        }
    # Hand orientation under the IK forearm: the hand is only bent toward its relaxed direction
    # (no twist), so the resting wrist and forearm aren't wrung (the aimed hand carried 56 deg
    # of twist relative to the IK forearm).
    _reset_pose()
    for s in SIDES:
        r = _RELAXED[s]
        solve_arm(s, r['wrist'], r['elbow'])
        aim(P['hand.' + s], r['dir'])
        r['hq'] = P['hand.' + s].matrix.to_quaternion()
        r['hl'] = P['hand.' + s].rotation_quaternion.normalized()
    _reset_pose()
    return _RELAXED


def _finger_bones(s):
    return ['%s_0%d.%s' % (name, k + 1, s) for name in FINGERS for k in range(3)]


def relax_side(s):
    """Relaxed hanging arm on one side (IK through the relaxed wrist and elbow)."""
    r = relaxed_targets()[s]
    solve_arm(s, r['wrist'], r['elbow'])
    set_hand(s, r['hq'], r['fq'])


def _relax_aim(s):
    """Relaxed hanging arm by aiming bones (expects that side's arm bones at rest)."""
    P = _arm().pose.bones
    x = 1 if s == 'L' else -1
    # Arms hang about 28 deg out and slightly forward (see RELAX_ABDUCT_DEG): this mannequin's
    # torso is wide, so closer sinks the armpit into it.
    ab = math.tan(math.radians(RELAX_ABDUCT_DEG))
    aim(P['upper_arm.' + s], Vector((ab * x, RELAX_UPPER_Y, -1)))
    aim(P['forearm.' + s], Vector((RELAX_FOREARM_X * x, -0.2, -1)))
    aim(P['hand.' + s], Vector((RELAX_HAND_X * x, -0.12, -1)))
    for f in ('index', 'middle', 'ring', 'pinky'):
        for i, a in enumerate((15, 20, 10)):
            P['%s_0%d.%s' % (f, i + 1, s)].rotation_quaternion = Quaternion((1, 0, 0), math.radians(a))
    _upd()


def relaxed_pose():
    _reset_pose()
    for s in SIDES:
        relax_side(s)


def arm_targets(f, info):
    """Wrist target and elbow hint per side, in armature space.

    The signer's arm chain (2D from the image, depth rebuilt from segment length) is scaled
    by body size (shoulder width) and hung from the avatar's own shoulder, so the hand keeps
    its location relative to the body (a phonological parameter of the sign), not only the
    bone directions. Targets beyond the avatar's reach are clamped by solve_arm.
    """
    if '_tgtL' in f:                       # time-smoothed targets (see smooth_targets)
        return {s: f['_tgt' + s] for s in SIDES}
    B = _arm().data.bones
    out = {}
    for s in SIDES:
        S = B['upper_arm.' + s].head_local
        k = info[TARGET_SCALE]
        ua = segment_dir(f['sh' + s], f['el' + s], info['ua' + s]).normalized() * info['ua' + s] * k
        fa = segment_dir(f['el' + s], f['wr' + s], info['fa' + s]).normalized() * info['fa' + s] * k
        out[s] = (S + ua + fa, S + ua)
    return out


def _swivel_frame(S, T):
    """(axis u, reference r) for measuring the elbow swivel about the shoulder-wrist line."""
    u = T - S
    u = u.normalized() if u.length > 1e-6 else Vector((0, 0, -1))
    r = Vector(ELBOW_REF)
    r -= u * r.dot(u)
    if r.length < 1e-4:
        r = Vector((0, -1, 0)) - u * (-u.y)
    return u, r.normalized()


def swivel_angle(s, S, T, E):
    """Elbow swivel (rad) about the shoulder-wrist line, from ELBOW_REF; positive = outward."""
    u, r = _swivel_frame(S, T)
    e = E - S
    e -= u * e.dot(u)
    if e.length < 1e-6:
        return 0.0
    a = math.atan2(u.dot(r.cross(e)), r.dot(e))
    return a if s == 'L' else -a


def elbow_from_swivel(s, S, T, ang, length):
    u, r = _swivel_frame(S, T)
    return S + (Quaternion(u, ang if s == 'L' else -ang) @ r) * length


# The swivel reference (ELBOW_REF projected across the shoulder-wrist line) is undefined when
# that line points along ELBOW_REF, and flips 180 deg as the wrist passes there. A sign whose
# wrist comes closer than SWIVEL_SAFE_DEG gets its elbow carried along the wrist path instead
# (_carried_elbows); the generated leads pick the smoother of the two (_lead_elbows).
SWIVEL_SAFE_DEG = 20.0          # 15 missed PERSON (sign frames at 16 deg: elbow accel 64)
SWIVEL_NAT_MIN_DEG = 20.0   # deg from ELBOW_REF: closer, the natural elbow (defined in that
                            # frame) is taken from the neighbouring frames (_carried_elbows)


def _ref_angle(S, T):
    d = T - S
    return math.degrees(d.angle(Vector(ELBOW_REF))) if d.length > 1e-6 else 90.0


def _carried_elbows(s, S, Ts, raw_e, length):
    """Elbow hints for a wrist path that passes near the swivel singularity: the signer's elbow
    is measured and smoothed as an angle about the shoulder-wrist line from a reference carried
    along the path (rotation-minimising, so it never flips), and the natural-elbow mix fades out
    where its own reference is undefined (NUMBER, HAPPY: the elbow jumped 45 cm between the first
    two sign frames)."""
    def perp(v, u):
        v = v - u * v.dot(u)
        return v.normalized() if v.length > 1e-6 else None

    us = [(t - S).normalized() for t in Ts]
    best = max(range(len(Ts)), key=lambda i: _ref_angle(S, Ts[i]))
    q = _swivel_frame(S, Ts[best])[1]
    # carry the reference from the best-defined frame outward in both directions
    refs = [None] * len(Ts)
    refs[best] = q
    for rng in (range(best + 1, len(Ts)), range(best - 1, -1, -1)):
        q = refs[best]
        for i in rng:
            q = perp(q, us[i]) or q
            refs[i] = q

    def angle(u, q, v):
        return math.atan2(u.dot(q.cross(v)), q.dot(v))

    ang = []
    for u, q, e in zip(us, refs, raw_e):
        v = perp(e - S, u)
        ang.append(angle(u, q, v) if v else (ang[-1] if ang else 0.0))
    for i in range(1, len(ang)):           # unwrap
        while ang[i] - ang[i - 1] > math.pi:
            ang[i] -= 2 * math.pi
        while ang[i] - ang[i - 1] < -math.pi:
            ang[i] += 2 * math.pi
    ang = [v.x for v in gsmooth([Vector((a, 0, 0)) for a in ang], ELBOW_SIGMA)]
    # Natural elbow (ELBOW_NATURAL_DEG in the ELBOW_REF frame) as an angle in the carried frame,
    # only where that frame is defined (SWIVEL_NAT_MIN_DEG); in between it is interpolated, at
    # the ends held. Fading the mix out instead made it swing 46% -> 3% -> 25% in four frames on
    # HAPPY, whose hand sits on the chest 12 cm below the shoulder.
    nat = math.radians(ELBOW_NATURAL_DEG)
    n = [None] * len(Ts)
    for i, (t, u, q) in enumerate(zip(Ts, us, refs)):
        if _ref_angle(S, t) >= SWIVEL_NAT_MIN_DEG:
            nv = perp(elbow_from_swivel(s, S, t, nat, 1.0) - S, u)
            if nv is not None:
                n[i] = angle(u, q, nv)
    known = [i for i, v in enumerate(n) if v is not None]
    if not known:
        return [S + (Quaternion(u, a) @ q) * length for u, q, a in zip(us, refs, ang)]
    # unwrap the known values, the first one onto the elbow's own angle
    i0 = known[0]
    while n[i0] - ang[i0] > math.pi:
        n[i0] -= 2 * math.pi
    while n[i0] - ang[i0] < -math.pi:
        n[i0] += 2 * math.pi
    for a_, b_ in zip(known, known[1:]):
        while n[b_] - n[a_] > math.pi:
            n[b_] -= 2 * math.pi
        while n[b_] - n[a_] < -math.pi:
            n[b_] += 2 * math.pi
    for i in range(len(n)):
        if n[i] is None:
            prev = max((k for k in known if k < i), default=None)
            nxt = min((k for k in known if k > i), default=None)
            if prev is None or nxt is None:
                n[i] = n[nxt if prev is None else prev]
            else:
                w = (i - prev) / (nxt - prev)
                n[i] = n[prev] + (n[nxt] - n[prev]) * w
    n = [v.x for v in gsmooth([Vector((v, 0, 0)) for v in n], ELBOW_SIGMA)]
    return [S + (Quaternion(u, a + (b - a) * ELBOW_NATURAL) @ q) * length
            for u, q, a, b in zip(us, refs, ang, n)]


def smooth_targets(frames, info):
    """Store smoothed wrist targets and elbow hints on each frame (as '_tgtL/R').

    Wrist: Gaussian with a speed-dependent sigma (POS_SIGMA): calm where the hand holds, sharp
    where it moves; depth (Y) gets DEPTH_SIGMA_MUL times more, since it is rebuilt from 2D
    segment length and was what made the hand drift back and forth in holds.
    Elbow: the signer's elbow is turned into a swivel angle about the shoulder-wrist line,
    smoothed (ELBOW_SIGMA) and mixed with a natural elbow (ELBOW_NATURAL); the hint is rebuilt
    from that angle around the smoothed wrist target, so the elbow can't wander on its own.
    """
    raw = [arm_targets(f, info) for f in frames]
    B = _arm().data.bones
    for s in SIDES:
        S = B['upper_arm.' + s].head_local
        T = [r[s][0] for r in raw]
        # speed from the 2D wrist landmark relative to the shoulders (depth noise excluded)
        k = 'hand' + s
        pts = [((f[k][0] if f[k] else f['wr' + s]) - (f['shL'] + f['shR']) / 2) for f in frames]
        sp = [0.0] + [((b - a).xy.length * info['scale']) for a, b in zip(pts, pts[1:])]
        sig = speed_sigmas(sp, POS_SPEED, POS_SIGMA)
        xz = asmooth([Vector((t.x, 0, t.z)) for t in T], sig)
        yy = asmooth([t.y for t in T], [x * DEPTH_SIGMA_MUL for x in sig])
        Ts = [Vector((a.x, b, a.z)) for a, b in zip(xz, yy)]
        # Soft reach limit: a signing arm keeps some elbow bend. Targets past REACH_KNEE of the
        # arm length are eased toward REACH_MAX; at full stretch the IK elbow is unstable and
        # the straight arm looks locked (THREE: depth rebuilt the hand 55 cm out, the elbow
        # jolted at 73 mm/frame^2).
        reach = B['upper_arm.' + s].length + B['forearm.' + s].length
        # Height above the shoulders scales with the face, not the shoulder width: this
        # mannequin's nose is 0.53 shoulder widths above its shoulder line, a signer's about
        # 0.7, so hands near the face (YES's fist at the chin) landed at forehead height and
        # the elbow had to lift to reach them. Below the shoulders nothing changes.
        r_up = info.get('up_scale', 1.0)
        for i, t in enumerate(Ts):
            if t.z > S.z:
                Ts[i] = Vector((t.x, t.y, S.z + (t.z - S.z) * r_up))
        # Signing space: hands work about 20-40 cm in front of the shoulders. Depth rebuilt
        # from a foreshortened forearm put them 50-60 cm out with the arm stuck straight
        # forward (AGAIN, FATHER's raise); forward distance past DEPTH_KNEE is eased toward
        # DEPTH_MAX. Relative placement (contacts) is restored by the contact passes.
        for i, t in enumerate(Ts):
            fwd = S.y - t.y
            if fwd > DEPTH_KNEE:
                Ts[i] = Vector((t.x, S.y - _soft(fwd, DEPTH_KNEE, DEPTH_MAX), t.z))
        for i, t in enumerate(Ts):
            d = t - S
            if d.length > REACH_KNEE * reach:
                Ts[i] = S + d.normalized() * _soft(d.length, REACH_KNEE * reach, REACH_MAX * reach)
        length = B['upper_arm.' + s].length
        if min(_ref_angle(S, t) for t in Ts) < SWIVEL_SAFE_DEG:
            for f, t, e in zip(frames, Ts, _carried_elbows(s, S, Ts, [r[s][1] for r in raw], length)):
                f['_tgt' + s] = (t, e)
            continue
        ang = [swivel_angle(s, S, t, r[s][1]) for t, r in zip(T, raw)]
        for i in range(1, len(ang)):           # unwrap
            while ang[i] - ang[i - 1] > math.pi:
                ang[i] -= 2 * math.pi
            while ang[i] - ang[i - 1] < -math.pi:
                ang[i] += 2 * math.pi
        ang = [v.x for v in gsmooth([Vector((a, 0, 0)) for a in ang], ELBOW_SIGMA)]
        nat = math.radians(ELBOW_NATURAL_DEG)
        length = B['upper_arm.' + s].length
        for f, t, a in zip(frames, Ts, ang):
            a = a + (nat - a) * ELBOW_NATURAL
            f['_tgt' + s] = (t, elbow_from_swivel(s, S, t, a, length))


def solve_arm(s, target, elbow_hint, swivel=0.0):
    """Analytic two-bone IK: upper arm + forearm reach target, elbow toward the hint.

    swivel (rad, >= 0) turns the elbow outward around the shoulder-wrist line without moving
    the hand (used to clear the armpit from the torso).
    """
    arm = _arm()
    P, B = arm.pose.bones, arm.data.bones
    ua, fa = P['upper_arm.' + s], P['forearm.' + s]
    a, b = B['upper_arm.' + s].length, B['forearm.' + s].length
    _upd()
    S = ua.matrix.translation.copy()
    d = target - S
    dist = min(max(d.length, abs(a - b) + 1e-4), a + b - 1e-4)
    u = d.normalized()
    T = S + u * dist
    along = (a * a - b * b + dist * dist) / (2 * dist)
    h = math.sqrt(max(a * a - along * along, 0.0))
    pole = elbow_hint - S
    if swivel:
        pole = Quaternion(u, swivel * (1 if s == 'L' else -1)) @ pole
    pole -= u * pole.dot(u)
    if pole.length < 1e-4:
        pole = Vector((0, 0.3, -1))
        pole -= u * pole.dot(u)
    E = S + u * along + pole.normalized() * h
    y = (E - S).normalized()
    x = y.cross((T - E).normalized())
    if x.length < 1e-5:
        aim(ua, E - S)
    else:
        x.normalize()
        z = x.cross(y)
        set_world_rot(ua, S, Matrix((x, y, z)).transposed())
    aim(fa, T - E)
    return (T - target).length       # > 0 when the target was out of reach


# MediaPipe hand landmark index -> (bone, 'head'|'tail') on the rig
LM_POINT = {0: ('hand', 'head')}
for _name, _chain in FINGERS.items():
    for _k in range(3):
        LM_POINT[_chain[_k]] = ('%s_0%d' % (_name, _k + 1), 'head')
    LM_POINT[_chain[3]] = ('%s_03' % _name, 'tail')


def rig_point(s, idx):
    pb = _arm().pose.bones['%s.%s' % (LM_POINT[idx][0], s)]
    return (pb.head if LM_POINT[idx][1] == 'head' else pb.tail).copy()


def set_hand_local(s, hl, fq):
    """Like set_hand, with the hand rotation given relative to the forearm (bone-local)."""
    P = _arm().pose.bones
    P['hand.' + s].rotation_quaternion = hl
    limit_wrist(P['hand.' + s], P.get('forearm_twist.' + s))
    for n, q in fq.items():
        P[n].rotation_quaternion = q
    _upd()


def _soft(a, knee, top):
    """Soft limit: a unchanged up to knee, then eased toward top (continuous slope)."""
    if a <= knee:
        return a
    return knee + (top - knee) * math.tanh((a - knee) / (top - knee))


def wrist_twist(q):
    """Twist (rad, -pi..pi) of a hand-bone local rotation about the hand's own axis (Y)."""
    q = q.normalized()
    if q.w < 0:
        q = -q
    t = 2 * math.atan2(q.y, q.w)
    return (t + math.pi) % (2 * math.pi) - math.pi


def limit_wrist(pb, twist_pb=None):
    """Keep the wrist near neutral: ease how far the hand bends away from the forearm, keep its
    twist (palm direction), and show part of that twist in the lower forearm.

    The forearm comes from the pose landmarks and the hand orientation from the hand
    landmarks; the two disagree, and the wrist took the whole difference (AGAIN-34: the
    palm-up left hand bent 57-84 deg down from the forearm, so the arm looked broken at the
    wrist). The hand's local rotation is split into twist about its own axis (Y) and the
    swing (bend) that remains; the swing is soft-limited (WRIST_KNEE..WRIST_MAX), so the hand
    doesn't snap when the limit engages. A hard 40 deg cap made the hand follow the forearm
    abruptly whenever it was reached.
    """
    q = pb.rotation_quaternion.normalized()
    if q.w < 0:
        q = -q
    twist = Quaternion((q.w, 0.0, q.y, 0.0))
    if twist.magnitude < 1e-6:
        twist = Quaternion()
    twist.normalize()
    swing = q @ twist.inverted()
    if swing.w < 0:
        swing = -swing
    a = swing.angle
    if a > WRIST_KNEE and a < math.pi:
        swing = Quaternion(swing.axis, _soft(a, WRIST_KNEE, WRIST_MAX))
    pb.rotation_quaternion = (swing @ twist).normalized()
    if twist_pb is not None:
        t = 2 * math.atan2(twist.y, twist.w)
        t = (t + math.pi) % (2 * math.pi) - math.pi
        twist_pb.rotation_quaternion = Quaternion((0, 1, 0), t * TWIST_SHARE)
    _upd()


def set_hand(s, hq, fq):
    """Hand orientation (armature space) at the posed wrist, soft wrist limit, forearm twist,
    then the handshape (finger rotations relative to their parents)."""
    P = _arm().pose.bones
    pb = P['hand.' + s]
    _upd()
    set_world_rot(pb, pb.matrix.translation.copy(), hq.to_matrix())
    limit_wrist(pb, P.get('forearm_twist.' + s))
    for n, q in fq.items():
        P[n].rotation_quaternion = q
    _upd()


_CUR_FRAME = {}        # the frame last posed (BodyCollider.push reads its face-contact weights)


def pose_frame(f, scale_info, corr=None):
    global _CUR_FRAME
    _CUR_FRAME = f
    arm = _arm()
    P = arm.pose.bones
    B = arm.data.bones
    _reset_pose()
    if corr:
        for s in SIDES:      # shoulder protraction (clavicle forward), from the collision pass
            ang = corr.get('p' + s, Vector()).x
            if ang:
                P['clavicle.' + s].rotation_quaternion = Quaternion((1, 0, 0), ang)
        _upd()
    targets = arm_targets(f, scale_info)
    for s in SIDES:
        if s in scale_info.get('idle', ()):
            # One-handed sign: this arm's hand is (almost) never detected and its pose wrist is
            # usually off-frame, so it hangs relaxed instead of following noisy landmarks.
            relax_side(s)
            continue
        tgt, elbow = targets[s]
        swivel = 0.0
        if corr:
            tgt = tgt + corr.get(s, Vector()) + upper_shift_dir(s) * corr.get('f' + s, Vector()).x
            elbow = elbow + corr.get('e' + s, Vector())
            swivel = corr.get('s' + s, Vector()).x
        solve_arm(s, tgt, elbow, swivel)
        if ('_hl' + s) in f:          # lead-in/out: hand orientation relative to the forearm
            set_hand_local(s, f['_hl' + s], f['_fq' + s])
        elif ('_hq' + s) in f:
            set_hand(s, f['_hq' + s], f['_fq' + s])


def hand_from_landmarks(f, s):
    """Raw (unsmoothed) hand orientation (armature space) and finger rotations for one frame,
    read off a scratch pose: the hand is oriented from the palm landmarks and the fingers are
    aimed along the finger landmarks. Only rotations are kept, so the wrist position doesn't
    matter here."""
    P, B = _arm().pose.bones, _arm().data.bones
    h = f['hand' + s]
    hv = [_to_av(p - h[0]) for p in h]
    # Wrist orientation: map the rig's rest palm frame onto the landmark palm frame.
    rest = _basis(B['hand.' + s].head_local, B['middle_01.' + s].head_local,
                  B['index_01.' + s].head_local, B['pinky_01.' + s].head_local)
    tgt = _basis(hv[0], hv[9], hv[5], hv[17])
    R = tgt @ rest.transposed()
    hand_rot = R @ B['hand.' + s].matrix_local.to_3x3()
    pb = P['hand.' + s]
    _upd()
    set_world_rot(pb, pb.matrix.translation.copy(), hand_rot)
    for name, chain in FINGERS.items():
        for k in range(3):
            bone = P['%s_0%d.%s' % (name, k + 1, s)]
            d = hv[chain[k + 1]] - hv[chain[k]]
            if name == 'thumb' or k == 0:
                aim(bone, d)
            else:
                curl_x(bone, d)
    return hand_rot.to_quaternion(), {n: P[n].rotation_quaternion.copy() for n in _finger_bones(s)}


def _wrap(d):
    return (d + 180) % 360 - 180


def twist_outliers(tw, lo, hi):
    """Per frame True where the wrist twist (deg) can't be a real forearm: outside lo..hi, a
    one- or two-frame spike (more than TWIST_SPIKE off the median of its +-3 frames; YES: 20 ->
    96 -> 44), or a short run separated from the main run by a jump faster than TWIST_JUMP
    deg/frame (THREE: the hand entering the frame swung -142 -> +35 in 5 frames, then held +58
    for the whole sign)."""
    n = len(tw)
    bad = [not (lo <= t <= hi) for t in tw]
    for i in range(n):
        d = sorted(_wrap(tw[j] - tw[i]) for j in range(max(0, i - 3), min(n, i + 4)))
        if abs(d[len(d) // 2]) > TWIST_SPIKE:
            bad[i] = True
    good = [i for i in range(n) if not bad[i]]
    runs, cur = [], []
    for i in good:
        if cur and abs(_wrap(tw[i] - tw[cur[-1]])) > TWIST_JUMP * (i - cur[-1]):
            runs.append(cur)
            cur = []
        cur.append(i)
    if cur:
        runs.append(cur)
    if runs:
        main = max(runs, key=len)
        short = max(TWIST_RUN_MIN, int(0.15 * n))
        for r in runs:
            if r is not main and len(r) < short:
                for i in r:
                    bad[i] = True
    return bad


def precompute_hands(frames, info):
    """Per frame and active side: '_hq' hand orientation and '_fq' finger rotations, cleaned
    of bad detections (fix_outliers) and smoothed over time with a speed-dependent sigma, so a
    held handshape stays still and a handshape change stays crisp."""
    for s in SIDES:
        if s in info.get('idle', ()):
            continue
        raw_h, raw_f = [], []
        for f in frames:
            _reset_pose()
            hq, fq = hand_from_landmarks(f, s)
            raw_h.append(hq)
            raw_f.append(fq)
        # anatomical check: the wrist twist this orientation needs on the (uncorrected) IK arm
        P = _arm().pose.bones
        lo, hi = TWIST_RANGE if s == 'L' else (-TWIST_RANGE[1], -TWIST_RANGE[0])
        tw = []
        for f, q in zip(frames, raw_h):
            _reset_pose()
            T, E = f['_tgt' + s]
            solve_arm(s, T, E)
            pb = P['hand.' + s]
            _upd()
            set_world_rot(pb, pb.matrix.translation.copy(), q.to_matrix())
            tw.append(math.degrees(wrist_twist(pb.rotation_quaternion)))
        _reset_pose()
        info.setdefault('impossible_twist_frames', {})[s] = twist_outliers(tw, lo, hi)
        impossible = info['impossible_twist_frames'][s]
        hq = fix_outliers(raw_h, ROT_OUTLIER, extra_bad=impossible)
        info['impossible_twist_frames'][s] = sum(impossible)
        sp = [0.0] + [math.degrees(_qangle(a, b)) for a, b in zip(hq, hq[1:])]
        hq = qsmooth(hq, speed_sigmas(sp, ROT_SPEED, ROT_SIGMA))
        names = _finger_bones(s)
        per = {n: fix_outliers([fq[n] for fq in raw_f], FING_OUTLIER) for n in names}
        sp = [0.0] + [sum(math.degrees(_qangle(per[n][i - 1], per[n][i])) for n in names) / len(names)
                      for i in range(1, len(frames))]
        sig = speed_sigmas(sp, FING_SPEED, FING_SIGMA)
        per = {n: qsmooth(per[n], sig) for n in names}
        for i, f in enumerate(frames):
            f['_hq' + s] = hq[i]
            f['_fq' + s] = {n: per[n][i] for n in names}


_NOSE = []


def avatar_nose():
    """Armature-space front-most point of the head (the face has no features): the avatar's
    'nose', as in BodyCollider."""
    if not _NOSE:
        arm, me = _arm(), bpy.data.objects[MESH]
        A = arm.matrix_world.inverted() @ me.matrix_world
        names = {g.index: g.name for g in me.vertex_groups}
        best = None
        for v in me.data.vertices:
            ws = [(names[g.group], g.weight) for g in v.groups if g.weight > 0]
            if ws and max(ws, key=lambda x: x[1])[0].startswith(FACE_PREFIX):
                p = A @ v.co
                if best is None or p.y < best.y:
                    best = p
        _NOSE.append(best)
    return _NOSE[0]


def _scale_info(frames):
    arm = _arm()
    B = arm.data.bones
    sw_av = (B['upper_arm.L'].head_local - B['upper_arm.R'].head_local).length
    sw_px = sorted(math.hypot(*(f['shL'] - f['shR']).xy) for f in frames)[len(frames) // 2]
    info = {}
    for s in SIDES:
        r_ua = B['upper_arm.' + s].length / sw_av
        r_fa = (B['forearm.' + s].length) / sw_av
        ua2d = max(math.hypot(*(f['el' + s] - f['sh' + s]).xy) for f in frames)
        fa2d = max(math.hypot(*(f['wr' + s] - f['el' + s]).xy) for f in frames)
        info['ua' + s] = max(ua2d, r_ua * sw_px)
        info['fa' + s] = max(fa2d, r_fa * sw_px)
    info['sw_px'] = sw_px
    # nose height above the shoulder line (px, median): face size, for face_spot
    info['nose_px'] = sorted(((f['shL'] + f['shR']) / 2 - f['nose']).y for f in frames)[len(frames) // 2]
    info['scale'] = sw_av / sw_px
    # above the shoulders: face height ratio (avatar nose height / signer nose height above the
    # shoulder line), relative to the shoulder-width scale; see smooth_targets
    sh_z = (B['upper_arm.L'].head_local.z + B['upper_arm.R'].head_local.z) / 2
    info['up_scale'] = min(1.0, ((avatar_nose().z - sh_z) / info['nose_px']) / info['scale'])
    # metres per signer-pixel along the arm: avatar arm length / signer arm length
    info['arm_scale'] = sum((B['upper_arm.' + s].length + B['forearm.' + s].length) /
                            (info['ua' + s] + info['fa' + s]) for s in SIDES) / 2
    return info


# ---------------------------------------------------------------- hand contact

CONTACT_GAP = 0.035     # m between matched rig points (bone axes) when the hand surfaces touch:
                        # finger radius ~0.9 cm + palm half-thickness ~1.5 cm + clearance.
                        # Smaller values pull the hands into each other and fight the collision.
CONTACT_NEAR = 0.15     # 2D distance / hand size at which contact is full
CONTACT_FAR = 0.6       # 2D distance / hand size at which contact is off
CONTACT_ITERS = 4


def contact_track(frames):
    """Per frame: (weight 0..1, closest landmark pair (iL, iR)) from 2D overlap of the hands."""
    raw = []
    for f in frames:
        hL, hR = f['handL'], f['handR']
        if not (hL and hR):
            raw.append((0.0, None))
            continue
        size = ((hL[0] - hL[9]).xy.length + (hR[0] - hR[9]).xy.length) / 2
        best = min(((hL[i] - hR[j]).xy.length, i, j) for i in range(21) for j in range(21))
        w = (CONTACT_FAR - best[0] / size) / (CONTACT_FAR - CONTACT_NEAR)
        raw.append((max(0.0, min(1.0, w)), (best[1], best[2])))
    half = SMOOTH // 2
    out = []
    for i, (_, pair) in enumerate(raw):
        win = raw[max(0, i - half):i + half + 1]
        out.append((sum(w for w, _ in win) / len(win), pair))
    return out


COLLIDE_ITERS = 10


# wrist offset, elbow-hint offset, clavicle protraction (x = rad), elbow swivel outward (x = rad),
# forward hand shift for a cross-body upper arm in the torso (x = m, see UPPER_FWD_GAIN)
CORR_KEYS = ('L', 'R', 'eL', 'eR', 'pL', 'pR', 'sL', 'sR', 'fL', 'fR')


def _zero_corr():
    return {k: Vector() for k in CORR_KEYS}


def _add(corr, res):
    for k in corr:
        corr[k] += res[k]
        if k.startswith('e') and corr[k].length > MAX_ELBOW_HINT:
            corr[k] = corr[k].normalized() * MAX_ELBOW_HINT
        if k.startswith('p'):
            corr[k].x = min(max(corr[k].x, 0.0), MAX_PROTRACT)
        if k.startswith('s'):
            corr[k].x = min(max(corr[k].x, 0.0), MAX_SWIVEL)
        if k.startswith('f'):
            corr[k].x = min(max(corr[k].x, 0.0), MAX_UPPER_FWD)


def resolve_collisions(f, info, corr, collider, iters=COLLIDE_ITERS, pairs=True):
    """Collision-only refinement of corr on frame f (pose is left applied). Returns residual depth.
    pairs=False: only the body counts (not the other arm/hand)."""
    # Keep the best step and stop when pushing stops helping: a push that doesn't reduce the
    # overlap (NUMBER's lead-in: upper arm 1.6 cm past its allowance, the whole-arm outward shift
    # moved the wrist ~4 cm per step) otherwise kept adding up, to an 11 cm wrist jolt.
    best, best_corr, stale = None, None, 0
    for _ in range(iters):
        res, worst = collider.push(pairs)
        if all(v.length < 1e-4 for v in res.values()):
            return worst
        if best is None or worst < best - 5e-4:
            best, best_corr, stale = worst, {k: v.copy() for k, v in corr.items()}, 0
        else:
            stale += 1
            if stale >= 3:
                break
        _add(corr, res)
        pose_frame(f, info, corr)
    final = collider.penetration(pairs)
    if best is not None and final > best + 5e-4:
        for k in corr:
            corr[k] = best_corr[k]
        pose_frame(f, info, corr)
        return best
    return final


FACE_PREFIX = ('head',)  # not the neck: hands in front of the throat are usually neutral space
                         # (FAMILY starts there), not touching
FACE_RAY = Vector((0, 1, 0))   # backwards, away from the camera (the avatar faces -Y)
FACE_CLEAR = 0.02       # m from the touching bone axis to the face surface (thumb/finger radius
                        # ~1 cm + the collision margin), so contact and collision don't fight
FACE_TOUCH = 0.01       # m hand-surface-to-face distance that counts as touching (above the
                        # 8 mm collision margin, so the collision push doesn't undo it)
FACE_MAX_SPEED = 0.03   # shoulder widths/frame: faster than this over the face is passing, not touching
FACE_HOVER = 0.05      # m: a hand over the face but not in face contact stays this far from it
FACE_HOLD_FRAMES = 15   # a still overlap this long (0.5 s) is a touch whatever the depth says
FACE_MAX_GAP = 0.30  # m: a hand further in front of the face than this is not pulled in
FACE_MIN_RUN = 6        # frames: shorter face overlaps are a hand passing by, not a touch
FACE_RUN_MIN_GAP = 0.05  # m: an overlap run counts as a touch only if the reconstructed hand comes
                         # this close to the face somewhere in the run (MOTHER: 0.8 cm; FAMILY's
                         # hand circling past the face: never under 10 cm)
FACE_ITERS = 3


def face_track(frames, info, collider, track=None):
    """Per frame {side: weight 0..1} for hand-to-face contact.

    Only the 2D image is trusted, so contact is assumed when the hand overlaps the face in the
    front view, within FACE_MAX_GAP in depth, for at least FACE_MIN_RUN frames in a row. Chest
    contact is not handled: hands in front of the chest are usually in neutral signing space.
    Frames where the two hands touch each other (hand-contact weight >= 0.5) don't count: the
    hands are then together in signing space in front of the face (FAMILY's start), not on it.
    """
    raw = []
    for k, f in enumerate(frames):
        pose_frame(f, info)
        row = {}
        together = track is not None and track[k][0] >= 0.5
        for s in SIDES:
            ok = f['hand' + s] and s not in info.get('idle', ()) and not together
            g = collider.face_gap(s, f, info) if ok else None
            if g is not None:
                # A touching point holds still against the face; a hand crossing in front of it
                # moves fast (AGAIN: 0.06-0.09 shoulder widths/frame; MOTHER/FATHER: < 0.016).
                j = k - 1 if k > 0 else min(k + 1, len(frames) - 1)
                fj = frames[j]
                if fj['hand' + s]:
                    v = ((f['hand' + s][g[1]] - f['nose']) - (fj['hand' + s][g[1]] - fj['nose'])).xy.length
                    if v / info['sw_px'] > FACE_MAX_SPEED:
                        g = None
            row[s] = g[0] if (g is not None and g[0] < FACE_MAX_GAP) else None
        raw.append(row)
    out = [dict() for _ in frames]
    half = SMOOTH // 2
    for s in SIDES:
        gaps = [r[s] for r in raw]
        on = [0.0] * len(gaps)
        i = 0
        while i < len(gaps):               # keep runs long enough and close enough to the face
            if gaps[i] is not None:
                j = i
                while j < len(gaps) and gaps[j] is not None:
                    j += 1
                # a touch: the hand gets close in depth somewhere in the run, or it holds still
                # over the face long enough that depth can't be trusted to say otherwise
                # (FATHER-16: thumb held on the forehead, depth rebuilt 16-19 cm in front)
                if j - i >= FACE_MIN_RUN and (min(gaps[i:j]) < FACE_RUN_MIN_GAP or j - i >= FACE_HOLD_FRAMES):
                    for k in range(i, j):
                        on[k] = 1.0
                i = j
            else:
                i += 1
        for i in range(len(on)):
            win = on[max(0, i - half):i + half + 1]
            out[i][s] = sum(win) / len(win)
    return out


def pull_to_face(f, info, corr, collider, face):
    """Place each touching hand on the face: the touching point goes to the same spot relative to
    the nose as on the signer (scaled by shoulder width), then the hand moves straight back
    (depth only) until it rests on the face.

    A hand in front of the face that is NOT in face contact is kept at least FACE_HOVER away
    (depth only), so the depth reconstruction can't make it touch by accident (FAMILY's
    fingertips came within 0.3 cm of the chin).
    """
    for _ in range(FACE_ITERS):
        moved = False
        for s in SIDES:
            w = face.get(s, 0.0)
            if s in info.get('idle', ()) or not f['hand' + s]:
                continue
            if w < 0.99:
                # measured on the avatar, not the 2D overlap: the arm-hung hand can sit at the
                # chin even where the signer's hand is below it in the image
                short = FACE_HOVER - collider.face_surface_dist(s)
                if short > 0.002:
                    corr[s] -= FACE_RAY * short * (1.0 - w)
                    moved = True
            if w < 0.01:
                continue
            g = collider.face_gap(s, f, info)
            if g is None:
                continue
            # Location on the face: put the touching point at its face-relative spot.
            want = collider.face_spot(f, info, s, g[1])
            p = rig_point(s, g[1])
            d = Vector((want.x - p.x, 0.0, want.z - p.z))
            if d.length > 0.003:
                corr[s] += d * w
                moved = True
            # Stop when either the point straight in front of the face reaches it, or any part of
            # the hand surface already touches the head (e.g. the hand's edge on the cheek);
            # pulling further would only fight the collision push.
            excess = min(g[0] - FACE_CLEAR, collider.face_surface_dist(s) - FACE_TOUCH)
            if excess <= 0.002:
                continue
            corr[s] += FACE_RAY * excess * w
            moved = True
        if not moved:
            break
        pose_frame(f, info, corr)


LAND_SIGMA = 1.5        # smoothing (frames) of the final contact-landing delta
LAND_PEN = 0.002        # m the hands may sink into each other when landing


def land_contacts(frames, corrs, track, info, collider=None):
    """Final hand-to-hand landing, after all smoothing: the smoothing of corrections pulls
    touching hands apart again (AGAIN: 5.4 cm between bone axes where touching is 3.5 cm), so
    the hands didn't land. Per contact frame the remaining gap is closed (both wrists half each,
    weighted by the contact weight), but never further than where the skinned hands meet
    (collider: at most LAND_PEN inside each other or the body); only this delta is smoothed
    lightly over time."""
    deltas = []
    for f, c, (w, pair) in zip(frames, corrs, track):
        d = Vector()
        if w >= 0.01 and pair:
            cc = {k: v.copy() for k, v in c.items()}
            pose_frame(f, info, cc)
            base = collider.penetration() if collider else 0.0
            for _ in range(3):
                gap = rig_point('R', pair[1]) - rig_point('L', pair[0])
                excess = gap.length - CONTACT_GAP
                if excess <= 0.002:
                    break
                step = gap.normalized() * excess * w * 0.5
                k, lo, hi = 1.0, 0.0, 1.0
                if collider:
                    # largest share of the step that keeps the hands from sinking into each other
                    for it in range(6):
                        t = {kk: v.copy() for kk, v in cc.items()}
                        t['L'] += step * k
                        t['R'] -= step * k
                        pose_frame(f, info, t)
                        ok = collider.penetration() <= max(base, LAND_PEN)
                        if it == 0 and ok:
                            break
                        lo, hi = (k, hi) if ok else (lo, k)
                        k = (lo + hi) / 2
                    else:
                        k = lo
                if k < 0.05:
                    break
                cc['L'] += step * k
                cc['R'] -= step * k
                d += step * k
                pose_frame(f, info, cc)
        deltas.append(d)
    deltas = gsmooth(deltas, LAND_SIGMA)
    for c, d in zip(corrs, deltas):
        c['L'] = c['L'] + d
        c['R'] = c['R'] - d
    return max((d.length for d in deltas), default=0.0)


SETTLE_TOL = 0.002      # m of leftover overlap that the settle pass fixes
SETTLE_MAX = 0.03       # m, cap on the settle pass's wrist shift per frame: it runs after smoothing,
                        # so a bigger fix is a visible jump (NUMBER 10-12 cm -> wrist accel 12 -> 29;
                        # typical fixes are 0-3 cm). What it can't fix shows in the stats.
SETTLE_EXTRA = 2        # extra settle rounds at the end while a round still moves something


def settle_collisions(frames, corrs, info, collider, track=None):
    """Final collision clean-up, after all smoothing (which lets an arm sink back in by up to
    ~1 cm, e.g. MOTHER's hand on the chin as it leaves the face). Frames still overlapping are
    re-resolved; the fix (wrist and elbow-hint offsets only) is spread over its neighbours with
    a peak-preserving blend (largest fix in +-2 frames, then a light Gaussian), so it neither
    pops in nor gets averaged away. On hand-contact frames only the body counts: the hands are
    meant to touch there, and keeping them a margin apart undid the landing (AGAIN 3.6 -> 4.4 cm,
    FAMILY popped). Returns the largest wrist fix (m)."""
    keys = CORR_KEYS
    deltas = []
    for i, (f, c) in enumerate(zip(frames, corrs)):
        d = {k: Vector() for k in keys}
        pairs = not (track and track[i][0] >= 0.01)
        pose_frame(f, info, c)
        if collider.penetration(pairs) > SETTLE_TOL:
            cc = {k: v.copy() for k, v in c.items()}
            resolve_collisions(f, info, cc, collider, pairs=pairs)
            d = {k: cc[k] - c[k] for k in keys}
            for k in SIDES:
                if d[k].length > SETTLE_MAX:
                    d[k] = d[k].normalized() * SETTLE_MAX
        deltas.append(d)
    big = 0.0
    for k in keys:
        seq = [d[k] for d in deltas]
        seq = [max(seq[max(0, i - 2):i + 3], key=lambda v: v.length) for i in range(len(seq))]
        for c, v in zip(corrs, gsmooth(seq, 1.0)):
            c[k] = c[k] + v
            if k in ('L', 'R'):
                big = max(big, v.length)
    for c in corrs:                         # keep the caps of _add
        _add(c, _zero_corr())
    return big


def solve_frame(f, info, weight, pair, collider=None, start=None, face=None):
    """Pose the frame; pull the hands into contact (each other, the face), then push the arms
    out of the body/other arm."""
    corr = {k: v.copy() for k, v in start.items()} if start else _zero_corr()
    pose_frame(f, info, corr)
    for _ in range(CONTACT_ITERS):
        if weight < 0.01 or not pair:
            break
        gap = rig_point('R', pair[1]) - rig_point('L', pair[0])
        excess = gap.length - CONTACT_GAP
        if excess <= 0.002:
            break
        step = gap.normalized() * excess * weight * 0.5
        corr['L'] += step
        corr['R'] -= step
        if collider:
            res, _ = collider.push()
            _add(corr, res)
        pose_frame(f, info, corr)
    if collider and face:
        # after hand-to-hand contact, which can move the hands toward the face
        pull_to_face(f, info, corr, collider, face)
    if collider:
        resolve_collisions(f, info, corr, collider)
    return corr


# ---------------------------------------------------------------- body collision

BODY_PREFIX = ('pelvis', 'spine', 'chest', 'neck', 'head', 'clavicle', 'thigh', 'calf', 'foot', 'toe')
ARM_PREFIX = ('upper_arm', 'forearm', 'hand', 'thumb', 'index', 'middle', 'ring', 'pinky')
COLLIDE_MARGIN = 0.008      # m of clearance kept while solving (slack for time smoothing)
UPPER_ARM_SKIP_T = 0.55     # upper arm below this (from the shoulder) is the shoulder joint:
                            # its overlap with the chest is fixed by protracting the clavicle,
                            # not by the elbow swivel (which only breaks hand contact)
JOINT_T_MIN = 0.2           # the shoulder ball itself (t < this) overlaps by design
UPPER_ARM_TOLERANCE = 0.015  # m the elbow half of the upper arm may sink into the torso before
                             # the elbow is pushed out
JOINT_TOLERANCE = 0.03      # m armpit overlap allowed before the elbow is swung outward.
                            # Both: this mannequin's torso is wide, so a tucked elbow (AGAIN-34's
                            # palm-up left arm) overlaps the torso side by a few cm; fixing that
                            # pushed the elbow 22 cm out and swung it 20 deg, and the forearm
                            # angled inward ("bent arm"). The overlap is inside the arm, hidden.
ARM_SHIFT_GAIN = 2.5        # m of outward arm shift per metre of armpit overlap (own-side reach)
ARM_SHIFT_WRIST = 0.5       # share of an elbow push that also moves the wrist (keeps the forearm
                            # direction without moving the hand as far as the elbow)
MAX_PUSH = 0.08           # m, cap per iteration
ELBOW_GAIN = 3.0            # elbow-hint shift per metre of upper-arm penetration
MAX_ELBOW_HINT = 0.6        # m, cap on the accumulated elbow-hint offset
SWIVEL_GAIN = 6.0           # rad of outward elbow swivel per metre of shoulder-joint overlap
MAX_SWIVEL = math.radians(20)    # more lifts the elbow into an unnatural "chicken wing"
                                 # for only a few armpit vertices (measured on AGAIN)
OTHER_ARM_MAX_DEPTH = 0.045      # deeper "inside the other arm" readings are false (open
                                 # piece edges); a forearm is only ~4 cm thick
PROTRACT_GAIN = 2.0         # rad of clavicle protraction per metre, only for cross-body reach
MAX_PROTRACT = math.radians(12)   # more folds this mesh's collar (clavicle weights reach the sternum)
CROSS_BODY_X = 0.06         # wrist this close to / past the midline counts as a cross-body reach
# Inside test. The nearest face's normal alone is not enough: this mannequin is built from open
# shell pieces, and a point beside a piece's rim (a hanging hand beside the pelvis rim) has its
# nearest point on the rim with the normal facing away, which read as 14-15 cm "inside" (WHERE,
# PERSON) and as 4-19 cm inside the other hand (open finger tubes; CORRECT, DAY, SIGN). The
# solver pushed on those readings and the elbow jolted. A point the normal test calls inside is
# confirmed by rays: inside only if most rays leave through a back face (a closed volume around it).
INSIDE_DIRS = [Vector(v).normalized() for v in (
    (1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1),
    (1, 1, 1), (1, 1, -1), (1, -1, 1), (1, -1, -1), (-1, 1, 1), (-1, 1, -1), (-1, -1, 1), (-1, -1, -1))]
INSIDE_VOTE = 0.5           # share of rays that must exit through a back face
INSIDE_REACH = 0.6          # m ray length
# Hands and lower forearms inside the body are pushed out FORWARD (depth only, to the front
# surface), not along the nearest face's normal: the camera fixes x/z, only depth is guessed.
# Deep inside (HAPPY's hand 10 cm into the chest) the nearest surface flipped between the front,
# the back and the bottom from frame to frame, and the smoothing of those opposite fixes left
# the hand inside (65 mm).
FORWARD = Vector((0, -1, 0))
FWD_SKIP_PREFIX = ('head',)   # body pieces that keep the normal push (face contact is placed there)
FWD_MIN_DEPTH = 0.02          # m: only deeper hits go out forward; near the surface the nearest normal
                              # is reliable
FWD_FACE_MAX = 0.5            # ... and not for a hand in face contact (weight >= this): its chin/mouth
                              # placement is pull_to_face's; forward exits out of the chest and collar
                              # lifted WATER's hand off the chin (5.4 -> 7.4 cm). (Limiting forward exits
                              # to back/side-facing nearest surfaces fixed WATER too but jolted BAD's
                              # hands at the lead-out, wrist accel 9 -> 18.)
FWD_MAX_RATIO, FWD_SLACK = 2.0, 0.02   # ... and only when the forward way out is at most this much longer
                              # than the nearest one: NUMBER's forearm 3.6 cm in near the chest's side
                              # went 17.5 cm forward through the chest (wrist jolt 12 -> 29 mm/frame^2)


def upper_shift_dir(s):
    """Direction of the 'f' correction for side s: forward and toward the arm's own side."""
    out = Vector((1.0 if s == 'L' else -1.0, 0.0, 0.0))
    return (FORWARD + out * UPPER_OUT_SHARE).normalized()
# Cross-body reach whose upper arm is still inside the torso: the elbow alone can't clear this
# wide torso (DAY: 4-7 cm for 70 frames), so the hand also moves forward by this share of it.
UPPER_FWD_GAIN = 1.0
UPPER_OUT_SHARE = 1.0   # the shift also goes this much toward the arm's own side (1 = 45 deg): a
                        # nearly straight cross-body arm (DAY: shoulder-hand 0.53 m of 0.57 m reach)
                        # passes through the chest wherever the elbow swings; forward alone can't
                        # open it (8 cm forward left 5.6 cm in the chest)
MAX_UPPER_FWD = 0.12    # m, cap on that shift: it is its own correction ('fL'/'fR'), because added
                        # to the wrist offset it kept growing over the solver rounds until DAY's
                        # arm was locked straight (elbow bend 2 deg, hand 47 cm out, 17 cm off its spot)


def _ray_inside(tree, p):
    k = 0
    for d in INSIDE_DIRS:
        loc, n, _, _ = tree.ray_cast(p, d, INSIDE_REACH)
        if loc is not None and n.dot(d) > 0:
            k += 1
    return k / len(INSIDE_DIRS) > INSIDE_VOTE


class BodyCollider:
    """Keeps the arms, hands and fingers outside the body and outside the other arm.

    The torso, head and legs never move during a sign, so they are one static BVH built from
    the rest mesh. Arm vertices are skinned here directly (linear blend of pose-bone matrices,
    same as the Armature modifier), so no mesh evaluation is needed per iteration.
    """

    def __init__(self):
        from mathutils.bvhtree import BVHTree
        self.BVHTree = BVHTree
        self.skip = set()          # sides not to correct (idle arms), set by bake_sample
        arm = _arm()
        me = bpy.data.objects[MESH]
        # the coarse original mesh when the hands were rounded/subdivided (smooth_hands.round_fingers):
        # same shapes for collision, and far fewer hand vertices to skin per solver step
        md = bpy.data.meshes.get(COARSE_MESH) or me.data
        A = arm.matrix_world.inverted() @ me.matrix_world
        names = {g.index: g.name for g in me.vertex_groups}
        self.rest = [A @ v.co for v in md.vertices]
        weights, dom = [], []
        for v in md.vertices:
            ws = [(names[g.group], g.weight) for g in v.groups if g.weight > 0 and names[g.group] in arm.data.bones]
            tot = sum(w for _, w in ws) or 1.0
            weights.append([(n, w / tot) for n, w in ws])
            dom.append(max(ws, key=lambda x: x[1])[0] if ws else '')
        self.weights = weights
        body = [tuple(p.vertices) for p in md.polygons if all(dom[i].startswith(BODY_PREFIX) for i in p.vertices)]
        self.body = BVHTree.FromPolygons(self.rest, body)
        # body faces on the head: a hand there is in face contact (pull_to_face places it), so it
        # gets the normal push, not the forward one (forward put EAT/WHO/WATER 1.5-2 cm off the face)
        self.body_head = [dom[f[0]].startswith(FWD_SKIP_PREFIX) for f in body]
        self.body_piece = [dom[f[0]] for f in body]
        self.fwd_log = None              # debug: list to collect (side, kind, piece, depth) of forward exits
        face = [tuple(p.vertices) for p in md.polygons if all(dom[i].startswith(FACE_PREFIX) for i in p.vertices)]
        self.face = BVHTree.FromPolygons(self.rest, face)
        # The avatar's "nose": front-most point of the head (the face has no features).
        self.nose = min((self.rest[i] for i, d in enumerate(dom) if d.startswith(FACE_PREFIX)),
                        key=lambda p: p.y).copy()
        B = arm.data.bones
        self.inv_rest = {b.name: b.matrix_local.inverted() for b in B}
        self.side = {}
        for s in SIDES:
            ids = [i for i, d in enumerate(dom) if d.endswith('.' + s) and d.startswith(ARM_PREFIX)]
            idset = set(ids)
            faces = [tuple(p.vertices) for p in md.polygons if all(i in idset for i in p.vertices)]
            ua_h, ua_t = B['upper_arm.' + s].head_local, B['upper_arm.' + s].tail_local
            fa_h, fa_t = B['forearm.' + s].head_local, B['forearm.' + s].tail_local
            probes = []
            for i in ids:
                d, p = dom[i], self.rest[i]
                if d.startswith('upper_arm'):
                    t = (p - ua_h).dot(ua_t - ua_h) / (ua_t - ua_h).length_squared
                    if t < JOINT_T_MIN:
                        continue
                    if t < UPPER_ARM_SKIP_T:
                        probes.append((i, 'joint', t))
                    else:
                        probes.append((i, 'upper', max(t, 0.35)))
                elif d.startswith('forearm'):
                    t = (p - fa_h).dot(fa_t - fa_h) / (fa_t - fa_h).length_squared
                    probes.append((i, 'fore', min(max(t, 0.0), 1.0)))
                elif i % 2 == 0:                      # hand and finger pieces, every 2nd vertex
                    probes.append((i, 'hand', 1.0))
            self.side[s] = {'ids': ids, 'faces': faces, 'probes': probes, 'hand_ids': [i for i in ids if not dom[i].startswith(('upper_arm', 'forearm'))]}

    def _skin(self, ids):
        P = _arm().pose.bones
        mats = {}
        out = {}
        for i in ids:
            acc = Vector()
            for n, w in self.weights[i]:
                m = mats.get(n)
                if m is None:
                    m = mats[n] = P[n].matrix @ self.inv_rest[n]
                acc += (m @ self.rest[i]) * w
            out[i] = acc
        return out

    def push(self, pairs=True):
        """One collision step on the current pose: returns wrist and elbow-hint pushes.
        pairs=False: ignore the other arm (hands meant to touch)."""
        _upd()
        res = _zero_corr()
        pos = {s: self._skin(self.side[s]['ids']) for s in SIDES}
        worst = 0.0
        self.last_body = 0.0               # deepest arm point inside the body (m)
        self.last_other = 0.0              # deepest hand/forearm point inside the other arm (m)
        self.last_joint = 0.0
        self.last_joint_verts = 0          # upper-arm vertices > 1 cm inside the torso
        for s in SIDES:
            if s in self.skip:
                # Idle (relaxed) arm: pose_frame ignores its corrections, so pushing it would only
                # keep the solver iterating. It still blocks the other arm (as `other` below).
                continue
            o = 'R' if s == 'L' else 'L'
            other_ids = self.side[o]['ids']
            remap = {i: k for k, i in enumerate(other_ids)}
            other = self.BVHTree.FromPolygons([pos[o][i] for i in other_ids],
                                              [tuple(remap[i] for i in f) for f in self.side[o]['faces']])
            best_w, best_e, best_pair = Vector(), Vector(), Vector()
            best_joint = 0.0
            best_upper = 0.0                 # deepest upper-arm (elbow half) body overlap
            for i, kind, t in self.side[s]['probes']:
                p = pos[s][i]
                for tree, is_other in ((self.body, False), (other, True)):
                    if is_other and (kind in ('upper', 'joint') or not pairs):
                        continue
                    hit, n, hidx, dist = tree.find_nearest(p, 0.25)
                    if hit is None:
                        continue
                    inside = (p - hit).dot(n) < 0
                    if inside and kind != 'joint' and dist > COLLIDE_MARGIN and not _ray_inside(tree, p):
                        # beside an open rim, not inside (see INSIDE_DIRS); a shallow reading
                        # (< margin) is kept: it only keeps the surface clearance
                        continue
                    if is_other and inside and dist > OTHER_ARM_MAX_DEPTH:
                        continue
                    if kind == 'joint':
                        if inside:
                            best_joint = max(best_joint, dist)
                            self.last_joint = max(self.last_joint, dist)
                            if dist > 0.01:
                                self.last_joint_verts += 1
                        continue
                    depth = (dist + COLLIDE_MARGIN) if inside else (COLLIDE_MARGIN - dist)
                    if kind == 'upper' and not is_other:
                        # the inner upper arm may sink a little into the (wide) torso: it is
                        # hidden behind the arm, and pushing it out splays the elbow
                        depth = (dist - UPPER_ARM_TOLERANCE) if inside else 0.0
                    if depth <= 0:
                        continue
                    worst = max(worst, dist if inside else 0.0)
                    if inside:
                        if is_other:
                            self.last_other = max(self.last_other, dist)
                        else:
                            # the elbow half of the upper arm may sink UPPER_ARM_TOLERANCE by design
                            self.last_body = max(self.last_body, depth if kind == 'upper' else dist)
                    v = n.normalized() * depth
                    if inside and dist > FWD_MIN_DEPTH and not is_other and not self.body_head[hidx] and                             (kind == 'hand' or (kind == 'fore' and t >= 0.5)):
                        # out through the front surface (see FORWARD)
                        loc, fn, _, _ = tree.ray_cast(p, FORWARD, 0.5)
                        if loc is not None and fn.dot(FORWARD) > 0                                 and _CUR_FRAME.get('_faceW', {}).get(s, 0.0) < FWD_FACE_MAX                                 and (p - loc).length <= FWD_MAX_RATIO * dist + FWD_SLACK:
                            v = FORWARD * ((p - loc).length + COLLIDE_MARGIN)
                            if self.fwd_log is not None:
                                self.fwd_log.append((s, kind, self.body_piece[hidx], round(dist, 3),
                                                     round((p - loc).length, 3), tuple(round(x, 2) for x in n)))
                    if kind == 'upper' and not is_other:
                        best_upper = max(best_upper, depth)
                    if is_other:
                        if v.length > best_pair.length:
                            best_pair = v
                    elif kind == 'upper':
                        e = v / t
                        if e.length > best_e.length:
                            best_e = e
                    elif kind == 'fore' and t < 0.5:
                        e = v / max(1 - t, 0.5)
                        if e.length > best_e.length:
                            best_e = e
                    else:
                        w = v / max(t, 0.5)
                        if w.length > best_w.length:
                            best_w = w
            # Upper-arm / elbow hits only swing the elbow (pole) outward; moving the wrist for
            # them would push the hands sideways and break hand-to-hand contact.
            res[s] += _cap(best_w) + _cap(best_pair * 0.5)
            res[o] -= _cap(best_pair * 0.5)
            wx = _arm().pose.bones['hand.' + s].head.x
            cross = (wx < CROSS_BODY_X) if s == 'L' else (wx > -CROSS_BODY_X)
            out = Vector((1.0 if s == 'L' else -1.0, 0.0, 0.0))
            if cross:
                # Reaching across the body: the hand location matters, so swing the elbow only
                # (the hand stays put) and bring the shoulder forward a little.
                res['e' + s] += _cap(best_e) * ELBOW_GAIN
                # only a hand clearly past the midline at chest height (DAY): a hand at the mouth
                # (EAT, WHO, WATER: 1.3-2 cm further off the face) or meeting the other hand at
                # the centre (NUMBER: an 11 cm wrist jolt) also counts as cross-body, but the shift
                # only pulled it away from where it belongs
                past = (wx > CROSS_BODY_X) if s == 'R' else (wx < -CROSS_BODY_X)
                low = _arm().pose.bones['hand.' + s].head.z < _arm().pose.bones['upper_arm.' + s].head.z
                if best_upper > 0 and past and low:
                    res['f' + s] = Vector((min(best_upper * UPPER_FWD_GAIN, MAX_PUSH), 0, 0))
                if best_joint > JOINT_TOLERANCE:
                    d = min(best_joint - JOINT_TOLERANCE, MAX_PUSH)
                    res['s' + s] = Vector((d * SWIVEL_GAIN, 0, 0))
                    res['p' + s] = Vector((d * PROTRACT_GAIN, 0, 0))
            else:
                # On its own side: move the whole arm out (elbow and wrist together), so the
                # forearm keeps the signer's direction. Swinging only the elbow while the hand
                # stayed put angled the forearm inward and the arm looked bent (AGAIN-34).
                e = _cap(best_e) * ELBOW_GAIN
                if best_joint > JOINT_TOLERANCE:
                    e = e + out * min(best_joint - JOINT_TOLERANCE, MAX_PUSH) * ARM_SHIFT_GAIN
                res['e' + s] += e
                res[s] += Vector((e.x, e.y, 0.0)) * ARM_SHIFT_WRIST
        return res, worst

    def face_spot(self, f, info, s, i):
        """Avatar (x, z) of signer hand landmark i, placed relative to the nose rather than hung
        from the shoulder: the avatar's head proportions differ from the signer's (MOTHER's
        thumb landed 10 cm high; FATHER's above the head).

        Scaled by face size, measured as nose height above the shoulder line (median over the
        clip), not by shoulder width: on the MOTHER-7 clip the signer's nose is 0.74 shoulder
        widths above the shoulders but the avatar's only 0.53, so shoulder-width scaling put
        the signer's chin below the avatar's chin."""
        if 'face_scale' not in info:
            B = _arm().data.bones
            sh_z = (B['upper_arm.L'].head_local.z + B['upper_arm.R'].head_local.z) / 2
            info['face_scale'] = (self.nose.z - sh_z) / info['nose_px']
        off = _to_av(f['hand' + s][i] - f['nose']) * info['face_scale']
        return Vector((self.nose.x + off.x, 0.0, self.nose.z + off.z))

    def face_gap(self, s, f, info):
        """(depth gap m, landmark index) between the hand and the face, or None.

        For each landmark, its face-relative spot (face_spot) is ray-cast from the front onto the
        head: a hit means the signer's hand overlaps the face there in the image. The gap is how
        far the avatar's hand point (bone axis) is in front of that face surface (0 if level
        with or behind it). None: the hand doesn't overlap the face.
        """
        _upd()
        best = None
        for i in range(21):
            w = self.face_spot(f, info, s, i)
            loc, _, _, _ = self.face.ray_cast(Vector((w.x, -1.0, w.z)), FACE_RAY, 2.0)
            if loc is None:
                continue
            gap = max(0.0, loc.y - rig_point(s, i).y)
            if best is None or gap < best[0]:
                best = (gap, i)
        return best

    def face_surface_dist(self, s):
        """Closest distance (m) from the hand's skinned surface to the head/neck surface."""
        ids = [i for i, kind, _ in self.side[s]['probes'] if kind == 'hand']
        pos = self._skin(ids)
        best = 1.0
        for i in ids:
            hit, n, _, d = self.face.find_nearest(pos[i], best)
            if hit is not None:
                best = 0.0 if (pos[i] - hit).dot(n) < 0 else min(best, d)
        return best

    def penetration(self, pairs=True):
        """Deepest arm-into-body / arm-into-other-arm penetration in the current pose (m),
        excluding the shoulder-joint region (see last_joint for that)."""
        _, worst = self.push(pairs)
        return worst


def _cap(v):
    return v if v.length <= MAX_PUSH else v.normalized() * MAX_PUSH


def contact_gap(pair):
    if not pair:
        return None
    return (rig_point('R', pair[1]) - rig_point('L', pair[0])).length


KEY_BONES_PREFIX = ('clavicle', 'upper_arm', 'forearm.', 'forearm_twist', 'hand', 'thumb', 'index', 'middle',
                    'ring', 'pinky')


def _key_all(frame, prev):
    arm = _arm()
    for pb in arm.pose.bones:
        if not pb.name.startswith(KEY_BONES_PREFIX):
            continue
        q = pb.rotation_quaternion.copy()
        if pb.name in prev and prev[pb.name].dot(q) < 0:
            q.negate()
            pb.rotation_quaternion = q
        prev[pb.name] = q
        pb.keyframe_insert('rotation_quaternion', frame=frame, group=pb.name)


# ---------------------------------------------------------------- ghost skeleton

POSE_EDGES = [('shL', 'shR'), ('shL', 'elL'), ('elL', 'wrL'), ('shR', 'elR'), ('elR', 'wrR')]
HAND_EDGES = [(0, 1), (1, 2), (2, 3), (3, 4), (0, 5), (5, 6), (6, 7), (7, 8), (5, 9), (9, 10), (10, 11),
              (11, 12), (9, 13), (13, 14), (14, 15), (15, 16), (13, 17), (0, 17), (17, 18), (18, 19), (19, 20)]


def build_ghost(frames, scale, frame_of, offset=Vector((1.0, 0, 0)), name='ghost'):
    """Flat (front-view) skeleton of the source landmarks, scaled to the avatar, beside it."""
    arm = _arm()
    B = arm.data.bones
    anchor = (B['upper_arm.L'].head_local + B['upper_arm.R'].head_local) / 2 + offset
    old = bpy.data.collections.get(name)
    if old:
        for o in list(old.objects):
            act = o.animation_data.action if o.animation_data else None
            bpy.data.objects.remove(o, do_unlink=True)
            if act and act.users == 0:
                bpy.data.actions.remove(act)
        bpy.data.collections.remove(old)
    col = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)

    def place(f, p):
        mid = (f['shL'] + f['shR']) / 2
        d = p - mid
        return anchor + Vector((d.x, 0, -d.y)) * scale

    keys = ['shL', 'shR', 'elL', 'elR', 'wrL', 'wrR'] + ['h%s%d' % (s, i) for s in SIDES for i in range(21)]
    empties = {}
    for k in keys:
        e = bpy.data.objects.new('%s_%s' % (name, k), None)
        e.empty_display_size = 0.01
        col.objects.link(e)
        empties[k] = e
    for f in frames:
        fr = frame_of(f)
        for k, e in empties.items():
            if k.startswith('h'):
                h = f['hand' + k[1]]
                if not h:
                    continue
                e.location = place(f, h[int(k[2:])])
            else:
                e.location = place(f, f[k])
            e.keyframe_insert('location', frame=fr)
    # Tube mesh hooked to the empties.
    bpy.context.scene.frame_set(frame_of(frames[0]))
    edges = [(keys.index(a), keys.index(b)) for a, b in POSE_EDGES]
    for s in SIDES:
        base = keys.index('h%s0' % s)
        edges += [(base + a, base + b) for a, b in HAND_EDGES]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([empties[k].matrix_world.translation.copy() for k in keys], edges, [])
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    for i, k in enumerate(keys):
        hk = obj.modifiers.new('hook_%s' % k, 'HOOK')
        hk.object = empties[k]
        hk.vertex_indices_set([i])
        hk.matrix_inverse = empties[k].matrix_world.inverted()
    mat = bpy.data.materials.get('ghost_mat') or bpy.data.materials.new('ghost_mat')
    mat.diffuse_color = (0.95, 0.45, 0.1, 1)
    mod = obj.modifiers.new('tubes', 'NODES')
    mod.node_group = _tube_nodes(mat)
    return obj


def _tube_nodes(mat, radius=0.005):
    """Geometry Nodes: edges -> curves -> round tubes (renders in Workbench and EEVEE)."""
    ng = bpy.data.node_groups.get('ghost_tubes')
    if ng:
        return ng
    ng = bpy.data.node_groups.new('ghost_tubes', 'GeometryNodeTree')
    ng.interface.new_socket(name='Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
    ng.interface.new_socket(name='Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    N = ng.nodes
    gi = N.new('NodeGroupInput')
    go = N.new('NodeGroupOutput')
    m2c = N.new('GeometryNodeMeshToCurve')
    circ = N.new('GeometryNodeCurvePrimitiveCircle')
    circ.inputs['Resolution'].default_value = 8
    circ.inputs['Radius'].default_value = radius
    c2m = N.new('GeometryNodeCurveToMesh')
    c2m.inputs['Fill Caps'].default_value = True
    pts = N.new('GeometryNodeMeshToPoints')
    pts.inputs['Radius'].default_value = radius * 1.6
    sph = N.new('GeometryNodeInstanceOnPoints')
    ico = N.new('GeometryNodeMeshIcoSphere')
    ico.inputs['Radius'].default_value = radius * 1.6
    ico.inputs['Subdivisions'].default_value = 2
    real = N.new('GeometryNodeRealizeInstances')
    join = N.new('GeometryNodeJoinGeometry')
    setm = N.new('GeometryNodeSetMaterial')
    setm.inputs['Material'].default_value = mat
    L = ng.links
    L.new(gi.outputs[0], m2c.inputs['Mesh'])
    L.new(m2c.outputs['Curve'], c2m.inputs['Curve'])
    L.new(circ.outputs['Curve'], c2m.inputs['Profile Curve'])
    L.new(gi.outputs[0], pts.inputs['Mesh'])
    L.new(pts.outputs['Points'], sph.inputs['Points'])
    L.new(ico.outputs['Mesh'], sph.inputs['Instance'])
    L.new(sph.outputs['Instances'], real.inputs['Geometry'])
    L.new(c2m.outputs['Mesh'], join.inputs['Geometry'])
    L.new(real.outputs['Geometry'], join.inputs['Geometry'])
    L.new(join.outputs['Geometry'], setm.inputs['Geometry'])
    L.new(setm.outputs['Geometry'], go.inputs[0])
    return ng


# ---------------------------------------------------------------- main entry

def _quintic(p0, v0, p1, v1, u):
    """Quintic Hermite (zero acceleration at both ends): position at u from end positions and
    velocities (per unit u). With zero velocities it is the minimum-jerk path."""
    u2, u3 = u * u, u * u * u
    u4, u5 = u3 * u, u3 * u * u
    h0 = 1 - 10 * u3 + 15 * u4 - 6 * u5
    h1 = u - 6 * u3 + 8 * u4 - 3 * u5
    h4 = -4 * u3 + 7 * u4 - 3 * u5
    h5 = 10 * u3 - 15 * u4 + 6 * u5
    return p0 * h0 + v0 * h1 + v1 * h4 + p1 * h5


def lead_frames(frames, info):
    """Generated lead-in (relaxed -> first sign frame) and lead-out (last frame -> relaxed).

    The arm is driven by IK along a quintic path that bows a little forward (LEAD_BULGE) and
    joins the clip with the clip's own wrist velocity: a lead-out that started from standstill
    while the signer's hand was already dropping made the hand stop and restart. The elbow
    eases its swivel angle, the hand turns relative to the forearm (no transient wrist twist)
    and the handshape forms on the way (it arrives a little before the hand: people preshape).
    Keying only the two end poses let Blender interpolate each bone separately: the wrist
    corkscrewed up to 130 deg and the elbow swung around in 0.4 s.
    """
    rel = relaxed_targets()
    arm = _arm()
    B, P = arm.data.bones, arm.pose.bones
    first, last = frames[0], frames[-1]
    # the sign's end poses, hand rotation relative to the forearm (no corrections yet)
    local = {}
    for key, f in (('first', first), ('last', last)):
        pose_frame(f, info)
        local[key] = {s: P['hand.' + s].rotation_quaternion.normalized() for s in SIDES}
    _reset_pose()

    def vel(f0, f1, s):
        return f1['_tgt' + s][0] - f0['_tgt' + s][0]

    def make(src, key, k, n, inward):
        # weights from the start pose to the end pose; orientation and handshape lead the hand
        # (preshaping on the way in, relaxing early on the way out)
        u = k / n
        w_p = minjerk(u)
        w_o = minjerk(min(1.0, u * 1.2))
        w_f = minjerk(min(1.0, u * 1.35))
        g = {'t': None, 'lead': True}
        for s in SIDES:
            g['hand' + s] = None
            T, E = src['_tgt' + s]
            r = rel[s]
            sign = {'wrist': T, 'elbow': E, 'hl': local[key][s], 'fq': src.get('_fq' + s)}

            a, b = (r, sign) if inward else (sign, r)
            dist = (b['wrist'] - a['wrist']).length
            if inward:
                v0, v1 = Vector(), vel(frames[0], frames[1], s) * n
            else:
                v0, v1 = vel(frames[-2], frames[-1], s) * n, Vector()
            for v in (v0, v1):              # a fast clip end must not overshoot the path
                if v.length > 1.5 * dist:
                    v *= 1.5 * dist / v.length
            # sideways (x) motion lags on the way in and leads on the way out: the hand is lifted
            # forward and up first, then brought in (a straight path from beside the thigh to the
            # chest midline brushed the hips and the other hand: FAMILY's lead-in jolted)
            ux = min(1.0, max(0.0, (u - LEAD_X_LAG) / (1 - LEAD_X_LAG))) if inward else min(1.0, u / (1 - LEAD_X_LAG))
            p = _quintic(a['wrist'], v0, b['wrist'], v1, u)
            px = _quintic(a['wrist'], v0, b['wrist'], v1, ux)
            p = Vector((px.x, p.y, p.z)) + Vector((0, -1, 0)) * LEAD_BULGE * math.sin(math.pi * u) ** 2
            # keep the elbow bent on the way (the same soft reach limit as the sign targets,
            # faded out at both ends): between a hanging arm and a far target the path stayed at
            # full stretch, where the elbow direction is undefined (THREE: elbow jumped 48 mm/f^2)
            S0 = B['upper_arm.' + s].head_local
            reach = B['upper_arm.' + s].length + B['forearm.' + s].length
            # the elbow bends while the hand travels (the hand comes closer to the shoulder
            # mid-move); the straight path kept the arm at full length, raised like a barrier
            d = p - S0
            # (sin^2: no kink where the lead joins the sign)
            p = S0 + d * (1 - LEAD_TUCK * math.sin(math.pi * u) ** 2)
            d = p - S0
            if d.length > REACH_KNEE * reach:
                lim = S0 + d.normalized() * _soft(d.length, REACH_KNEE * reach, REACH_MAX * reach)
                p = p.lerp(lim, math.sin(math.pi * u) ** 2)
            # elbow: ease the swivel angle about the (moving) shoulder-wrist line; blending the
            # elbow position swung the elbow ~110 deg in a few frames (hanging: elbow back,
            # signing: elbow down)
            S = B['upper_arm.' + s].head_local
            a0 = swivel_angle(s, S, a['wrist'], a['elbow'])
            a1 = swivel_angle(s, S, b['wrist'], b['elbow'])
            while a1 - a0 > math.pi:
                a1 -= 2 * math.pi
            while a1 - a0 < -math.pi:
                a1 += 2 * math.pi
            e = elbow_from_swivel(s, S, p, a0 + (a1 - a0) * w_p, B['upper_arm.' + s].length)
            g['_tgt' + s] = (p, e)      # elbow replaced by _lead_elbows (see there)
            g['_wp'] = w_p
            if a['fq'] is not None and b['fq'] is not None:
                g['_hl' + s] = a['hl'].slerp(b['hl'], w_o)
                g['_fq' + s] = {nm: a['fq'][nm].slerp(b['fq'][nm], w_f) for nm in a['fq']}
                g['_hlmix' + s] = (w_o, inward)       # for relink_lead_hands
        return g

    def length(f):
        d = max(((f['_tgt' + s][0] - rel[s]['wrist']).length for s in SIDES
                 if s not in info.get('idle', ())), default=0.3)
        return int(min(LEAD_RANGE[1], max(LEAD_RANGE[0], round(LEAD_PER_M * d))))

    def build(n, inward):
        src = first if inward else last
        seq = [make(src, 'first' if inward else 'last', k, n, inward)
               for k in (range(n) if inward else range(1, n + 1))]
        for s in SIDES:
            S, L = B['upper_arm.' + s].head_local, B['upper_arm.' + s].length
            r = rel[s]
            if inward:
                _lead_elbows(seq, s, S, L, r['wrist'], r['elbow'], *src['_tgt' + s])
            else:
                _lead_elbows(seq, s, S, L, *src['_tgt' + s], r['wrist'], r['elbow'])
            if s not in info.get('idle', ()) and len(frames) > 1:
                # only the difference to the lead's own arrival velocity: the planned elbow rides
                # on the moving shoulder-wrist line and already moves at the join; adding the
                # sign's whole velocity counted that twice (POSS-2: 31 -> 255 mm/frame^2 after
                # the collision pass pushed the doubled swing out of the chest)
                if inward:
                    v = frames[1]['_tgt' + s][1] - frames[0]['_tgt' + s][1]
                    v -= frames[0]['_tgt' + s][1] - seq[-1]['_tgt' + s][1]
                else:
                    v = frames[-1]['_tgt' + s][1] - frames[-2]['_tgt' + s][1]
                    v -= seq[0]['_tgt' + s][1] - frames[-1]['_tgt' + s][1]
                _match_elbow_velocity(seq, s, v, inward)
        return seq

    def elbow_acc(seq, inward):
        """peak acceleration (m/frame^2) of the planned elbow hints, the join with the sign included"""
        worst = 0.0
        for s in SIDES:
            if s in info.get('idle', ()):
                continue
            e = [g['_tgt' + s][1] for g in seq]
            e = (e + [f['_tgt' + s][1] for f in frames[:2]]) if inward else \
                ([f['_tgt' + s][1] for f in frames[-2:]] + e)
            worst = max([worst] + [(e[i + 1] - 2 * e[i] + e[i - 1]).length for i in range(1, len(e) - 1)])
        return worst

    leads = []
    for inward, f in ((True, first), (False, last)):
        n = length(f)
        seq = build(n, inward)
        # accel scales with 1/n^2: stretch a lead whose elbow swings too hard
        for _ in range(3):
            acc = elbow_acc(seq, inward)
            if acc <= LEAD_ELBOW_ACC or n >= LEAD_MAX_FRAMES:
                break
            n = min(LEAD_MAX_FRAMES, max(n + 1, int(math.ceil(n * math.sqrt(acc / LEAD_ELBOW_ACC)))))
            seq = build(n, inward)
        leads.append(seq)
    return leads[0], leads[1]


def _lead_elbows(seq, s, S, length, p0, e0, p1, e1):
    """Elbow hints of the lead frames `seq` (in time order) going from the pose (p0 wrist, e0
    elbow) to (p1, e1): the start elbow direction is carried along the wrist path without
    spinning about the shoulder-wrist line (rotation-minimising frame), and the remaining turn
    to the end elbow is eased in with the path weight.

    The swivel angle measured from the fixed ELBOW_REF (down, a little forward) is undefined
    when the shoulder-wrist line points along ELBOW_REF, and a rising hand passes right there:
    the reference flipped 180 deg in one frame and so did the elbow (HARD_OF_HEARING, NUMBER,
    POSS-2: elbow accel ~490 mm/frame^2 at lead-in frames 15-17; WITH, WHERE in the lead-out)."""
    pts = [p0] + [g['_tgt' + s][0] for g in seq] + [p1]
    w = [0.0] + [g['_wp'] for g in seq] + [1.0]
    eased = [g['_tgt' + s][1] for g in seq]       # make(): swivel angle eased in the ELBOW_REF frame

    def perp(v, u):
        v = v - u * v.dot(u)
        return v.normalized() if v.length > 1e-6 else None

    u = (p0 - S).normalized()
    ref = perp(e0 - S, u) or perp(Vector(ELBOW_REF), u) or perp(Vector((0, -1, 0)), u)
    frames = []
    for p in pts:
        u = (p - S).normalized()
        ref = perp(ref, u) or ref
        frames.append((u, ref))
    uN, rN = frames[-1]
    eN = perp(e1 - S, uN)
    delta = math.atan2(uN.dot(rN.cross(eN)), rN.dot(eN)) if eN else 0.0
    carried = [S + (Quaternion(u, delta * k) @ ref) * length for (u, ref), k in zip(frames[1:-1], w[1:-1])]
    # Keep whichever is smoother. Near the singular direction the eased swivel flips; far from it
    # the carried elbow can turn later and faster (BOY: elbow accel 18 eased, 32 carried); a
    # fixed angle threshold between them failed on paths that skim it (POSS-2 at 20 deg: 66).
    d0, d1 = perp(e0 - S, (p0 - S).normalized()), perp(e1 - S, (p1 - S).normalized())
    ends0 = S + d0 * length if d0 else e0
    ends1 = S + d1 * length if d1 else e1

    def peak(es):
        es = [ends0] + es + [ends1]
        return max([0.0] + [(es[i + 1] - 2 * es[i] + es[i - 1]).length for i in range(1, len(es) - 1)])

    if peak(carried) < peak(eased):
        for g, e in zip(seq, carried):
            g['_tgt' + s] = (g['_tgt' + s][0], e)


def _quintic_vel(u):
    """0 at both ends with zero 1st/2nd derivatives, except slope 1 at u = 1."""
    return -4 * u ** 3 + 7 * u ** 4 - 3 * u ** 5


def _match_elbow_velocity(seq, s, v, inward):
    """Add the sign's own elbow velocity v (m/frame) at the join to the lead's elbow hints, fading
    to nothing at the rest end: the lead elbow started / arrived at standstill while the sign's
    elbow was moving (WHERE's lead-out: a 61 mm/frame^2 kink at the join)."""
    n = len(seq)
    for k, g in enumerate(seq):
        if inward:          # lead-in frames k = 0..n-1, the sign starts at u = 1
            off = v * n * _quintic_vel(k / n)
        else:               # lead-out frames k = 1..n, the sign ended at u = 0
            off = v * n * -_quintic_vel(1 - (k + 1) / n)
        T, E = g['_tgt' + s]
        g['_tgt' + s] = (T, E + off)


def relink_lead_hands(allf, corrs, info, n_in, n_out):
    """Re-aim the lead frames' hand rotation (relative to the forearm) at the sign's first/last
    frame as actually solved: contact corrections move the forearm, and the hand's forearm-
    relative rotation taken from the uncorrected pose jumped by up to 37 deg at the join."""
    P = _arm().pose.bones
    rel = relaxed_targets()
    ends = {}
    for key, i in (('in', n_in), ('out', len(allf) - n_out - 1)):
        pose_frame(allf[i], info, corrs[i])
        ends[key] = {s: P['hand.' + s].rotation_quaternion.normalized() for s in SIDES}
    _reset_pose()
    for f in allf:
        for s in SIDES:
            mix = f.get('_hlmix' + s)
            if not mix:
                continue
            w, inward = mix
            if inward:
                f['_hl' + s] = rel[s]['hl'].slerp(ends['in'][s], w)
            else:
                f['_hl' + s] = ends['out'][s].slerp(rel[s]['hl'], w)


def _handshapes():
    p = os.path.join(HERE, 'handshapes.py')
    ns = {}
    exec(compile(open(p, encoding='utf-8').read(), p, 'exec'), ns)
    return ns


def clamp_fingers(allf, idle=()):
    """Finger collision (global rule 2): per active hand, over all frames (leads included),
    fingers inside the palm or another finger are moved toward rest just enough, with the
    amounts smoothed over time. Returns {side: largest amount per finger}."""
    hs = _handshapes()
    stats = {}
    for s in SIDES:
        if s in idle:
            continue
        idx = [i for i, f in enumerate(allf) if f.get('_fq' + s)]
        if not idx:
            continue
        new, st = hs['clamp_sequence'](hs['Hand'](s), [allf[i]['_fq' + s] for i in idx])
        for i, sh in zip(idx, new):
            allf[i]['_fq' + s] = sh
        stats[s] = st
    return stats


def _sign_edit():
    p = os.path.join(HERE, 'sign_edit.py')
    ns = {}
    exec(compile(open(p, encoding='utf-8').read(), p, 'exec'), ns)
    return ns


def load_override(label, overrides=None):
    """(entry, sign_edit namespace) for a sign with an entry in sign_overrides.json, else
    (None, None). overrides: a dict {label: entry} to use instead of the file (tests)."""
    if overrides is None:
        p = os.path.join(HERE, 'sign_overrides.json')
        if not os.path.exists(p):
            return None, None
        with open(p, encoding='utf-8') as fh:
            overrides = json.load(fh).get('signs', {})
    entry = overrides.get(label)
    if entry is None:
        return None, None
    edit = _sign_edit()
    edit['check'](label, entry)
    return entry, edit


def _trim_take(frames, path):
    """Idle arm detection + trim to the frames where every active hand is detected."""
    # A side whose hand is detected in under IDLE_HAND_FRAC of the frames is an idle arm
    # (one-handed sign): drop its stray detections so they are not held over the whole clip.
    idle = {s for s in SIDES if sum(1 for f in frames if f['hand' + s]) < IDLE_HAND_FRAC * len(frames)}
    if idle == set(SIDES):
        raise ValueError('no hand detected in enough frames: %s' % path)
    for f in frames:
        for s in idle:
            f['hand' + s] = None
    # Trim to the first..last frame where every active hand is really detected: before and
    # after that the hand is still entering / already leaving the picture, the filled frames
    # only repeat the nearest detection and the pose wrist jumps (THREE's first frames made
    # the arm jolt); the generated lead-in / lead-out covers that transition instead.
    active = [s for s in SIDES if s not in idle]
    seen = [i for i, f in enumerate(frames) if all(f['hand' + s] for s in active)]
    if seen and seen[-1] - seen[0] >= 8:
        frames = frames[seen[0]:seen[-1] + 1]
    return frames, idle


def lead_counts(path):
    """(lead-in, lead-out) frame counts bake_sample generates for a sample, without solving or
    keying (cheap; for actions baked before bake_sample stored act['lead']). Leaves the pose
    as it was found (rest pose is reset at the start of every bake anyway)."""
    label, frames = load_sample(path)
    frames, idle = _trim_take(frames, path)
    frames = fill_and_smooth(frames)
    info = _scale_info(frames)
    info['idle'] = idle
    arm = _arm()
    old = arm.animation_data.action if arm.animation_data else None
    meshobj = bpy.data.objects.get(MESH)
    armmods = [m for m in (meshobj.modifiers if meshobj else []) if m.type == 'ARMATURE']
    for m in armmods:
        m.show_viewport = False
    try:
        if arm.animation_data:
            arm.animation_data.action = None
        for pb in arm.pose.bones:
            pb.rotation_mode = 'QUATERNION'
        _RELAXED.clear()
        relaxed_targets()
        smooth_targets(frames, info)
        precompute_hands(frames, info)
        lead_in, lead_out = lead_frames(frames, info)
    finally:
        for m in armmods:
            m.show_viewport = True
        if arm.animation_data:
            arm.animation_data.action = old
    return len(lead_in), len(lead_out)


def bake_sample(path, ghost=True, contact=True, collide=True, overrides=None, action_name=None):
    """Bake one sample into 'sign_<LABEL>' (or action_name). overrides: see load_override."""
    label, frames = load_sample(path)
    entry, edit = load_override(label, overrides)

    def hook(name, **ctx):
        if entry is not None:
            ctx.setdefault('label', label)
            edit['run_hook'](name, entry, ctx)
    frames, idle = _trim_take(frames, path)
    frames = fill_and_smooth(frames)
    info = _scale_info(frames)
    info['idle'] = idle
    hook('take', frames=frames, info=info)
    # (a sign can turn off the take's 2D hand-to-hand contact: sign_edit 'no_hand_contact')
    track = contact_track(frames) if (contact and not info.get('no_hand_contact')) else [(0.0, None)] * len(frames)
    collider = BodyCollider() if collide else None
    if collider:
        collider.skip = set(idle)
    arm = _arm()
    meshobj = bpy.data.objects.get(MESH)
    armmods = [m for m in (meshobj.modifiers if meshobj else []) if m.type == 'ARMATURE']
    for m in armmods:
        m.show_viewport = False

    try:
        if arm.animation_data:
            arm.animation_data.action = None
        for pb in arm.pose.bones:
            pb.rotation_mode = 'QUATERNION'
        _RELAXED.clear()
        relaxed_targets()
        # Smooth the wrist targets / elbow swivel (speed-dependent; depth smoothed more).
        smooth_targets(frames, info)
        hook('targets', frames=frames, info=info)
        # Hand orientation and handshape per frame: outliers repaired, speed-dependent smoothing.
        precompute_hands(frames, info)
        hook('hands', frames=frames, info=info, pose=lambda f: pose_frame(f, info))
        # Hand-to-face contact track (needs the head/neck surface from the collider).
        face = face_track(frames, info, collider, track) if (collider and contact) else None
        # Generated lead-in / lead-out frames around the sign; they go through the same solve
        # (collision included) but get no contact.
        lead_in, lead_out = lead_frames(frames, info)
        allf = lead_in + frames + lead_out
        for i, f in enumerate(allf):
            f['_frame'] = 1 + i
        n_in, n_out = len(lead_in), len(lead_out)
        hook('leads', allf=allf, n_in=n_in, n_out=n_out, info=info)
        clamp_stats = clamp_fingers(allf, idle) if FINGER_CLAMP else {}
        track_all =[(0.0, None)] * n_in + list(track) + [(0.0, None)] * n_out
        face_all = ([{}] * n_in + face + [{}] * n_out) if face else None
        for f, fw in zip(allf, face_all or []):
            f['_faceW'] = fw            # read by BodyCollider.push (no forward exits in face contact)

        def frame_of(f):
            return f['_frame']

        # Pass 1: contact + collision corrections per frame (solved from scratch, WARM_DECAY = 0),
        # then smoothed over time.
        corrs = smooth_corrections(solve_sequence(allf, info, track_all, collider, face=face_all))
        # Refine on the smoothed result (smoothing can let an arm sink back in), then smooth
        # lightly again.
        for _ in range(REFINE_ROUNDS if collider else 0):
            corrs = smooth_corrections(solve_sequence(allf, info, track_all, collider, init=corrs, face=face_all),
                                       sigma=REFINE_SIGMA)
        land = land_contacts(allf, corrs, track_all, info, collider) if contact else 0.0
        settle = settle_collisions(allf, corrs, info, collider, track_all) if collider else 0.0
        relink_lead_hands(allf, corrs, info, n_in, n_out)
        if collider:
            # the re-aimed lead-frame hands can dip into the chest where they join the sign
            # (5-10 mm for 2-3 frames on BAD, HAPPY, HAVE, SIGN, COME): settle once more, and
            # again while something is still fixed: each round moves a wrist at most SETTLE_MAX,
            # and GRANDMOTHER's lead-in rising through the chin needed 4 cm (8 mm left after one)
            for _ in range(1 + SETTLE_EXTRA):
                shift = settle_collisions(allf, corrs, info, collider, track_all)
                settle = max(settle, shift)
                if shift < 1e-4:
                    break
        hook('corrections', allf=allf, corrs=corrs, n_in=n_in, n_out=n_out, info=info, collider=collider,
             pose=lambda f, c: pose_frame(f, info, c))
        # Fade corrections out toward the first and last (relaxed) frames, so every sign starts
        # and ends in exactly the same rest pose and signs chain without a jump.
        fade = LEAD // 3
        for i in range(fade):
            k = minjerk(i / fade)
            for c in (corrs[i], corrs[-1 - i]):
                for key in c:
                    c[key] = c[key] * k
        # Final pass: pose, measure, key.
        prev = {}
        gaps = []
        face_gaps = []
        residual = []
        body_pen = []
        other_pen = []
        joint = []
        for i, (f, c, (w, pair)) in enumerate(zip(allf, corrs, track_all)):
            pose_frame(f, info, c)
            if face_all:
                for s in SIDES:
                    if face_all[i].get(s, 0.0) >= 0.5:
                        # hand-surface-to-face distance (the real touch measure)
                        face_gaps.append((frame_of(f), s, round(collider.face_surface_dist(s), 4)))
            if collider:
                residual.append((frame_of(f), round(collider.penetration(), 4)))
                body_pen.append((frame_of(f), round(collider.last_body, 4)))
                if w < 0.5:                 # the hands are meant to overlap a little on contact frames
                    other_pen.append((frame_of(f), round(collider.last_other, 4)))
                joint.append((frame_of(f), round(collider.last_joint, 4), round(math.degrees(max(c['pL'].x, c['pR'].x)), 1),
                              collider.last_joint_verts))
            hook('pose', f=f, i=i, frame=frame_of(f), corr=c, n_in=n_in, n_out=n_out, info=info)
            _key_all(frame_of(f), prev)
            if w >= 0.5:
                gaps.append((frame_of(f), round(contact_gap(pair), 4)))
        end = len(allf)
        act = arm.animation_data.action
        name = action_name or ('sign_' + label)
        stale = bpy.data.actions.get(name)
        if stale and stale != act:
            bpy.data.actions.remove(stale)
        act.name = name
        act.use_fake_user = True
        act['source_sample'] = path
        act['lead'] = [n_in, n_out]          # lead-in / lead-out frame counts (sign_edit.action_phases)
        if entry is not None:
            act['override'] = json.dumps(entry, sort_keys=True)
        elif 'override' in act:
            del act['override']
        sc = bpy.context.scene
        sc.render.fps = FPS
        sc.frame_start, sc.frame_end = 1, end
        g = build_ghost(frames, info['scale'], frame_of) if ghost else None
    finally:
        for m in armmods:
            m.show_viewport = True
    return {'label': label, 'frames': len(frames), 'frame_end': end, 'action': act.name,
            'scale_m_per_px': info['scale'], 'arm_scale': info['arm_scale'],
            'ghost': g.name if g else None,
            'contact_frames': len(gaps),
            'contact_gap_m': {'max': max((g_ for _, g_ in gaps), default=None),
                              'mean': (sum(g_ for _, g_ in gaps) / len(gaps)) if gaps else None},
            'contact_gaps': gaps,
            'face_contact_frames': len(face_gaps),
            'face_surface_gap_m': {'max': max((g_[2] for g_ in face_gaps), default=None),
                                   'mean': (sum(g_[2] for g_ in face_gaps) / len(face_gaps)) if face_gaps else None},
            'face_gaps': face_gaps,
            'penetration_m': {'max': max((r for _, r in residual), default=None),
                              'frames_over_2mm': [fr for fr, r in residual if r > 0.002]},
            'body_penetration_m': {'max': max((r for _, r in body_pen), default=None),
                                   'frames_over_4mm': [fr for fr, r in body_pen if r > 0.004]},
            'other_arm_overlap_m': {'max': max((r for _, r in other_pen), default=None),
                                    'frames_over_1cm': [fr for fr, r in other_pen if r > 0.01]},
            'shoulder_joint_overlap_m': {'max': max((j[1] for j in joint), default=None),
                                         'frames_over_1cm': [j[0] for j in joint if j[1] > 0.01],
                                         'max_verts_over_1cm': max((j[3] for j in joint), default=0)},
            'max_protraction_deg': max((j[2] for j in joint), default=0),
            'impossible_twist_frames': info.get('impossible_twist_frames', {}),
            'finger_clamp': clamp_stats,
            'spot_touches': info.get('spot_touches', []),
            'spot_settle_m': info.get('spot_settle_m'),
            'hand_touches': info.get('hand_touches', []),
            'no_pass': info.get('no_pass', []),
            'elbow_smooth': info.get('elbow_smooth', []),
            'time_edits': info.get('time_edits', []),
            'placements': info.get('placements', []),
            'touch_lift_m': info.get('touch_lift_m', []),
            'landing_max_shift_m': round(land, 4),
            'settle_max_shift_m': round(settle, 4)}


def smooth_corrections(corrs, sigma=None):
    sigma = CORR_SIGMA if sigma is None else sigma
    out = [dict() for _ in corrs]
    for k in CORR_KEYS:
        seq = [c[k] for c in corrs]
        if k[0] in ('s', 'p', 'f'):
            # one-sided fixes (swivel / protraction): rolling max first, so the Gaussian eases
            # the fix in around a peak instead of averaging it away
            r = max(1, int(math.ceil(2 * sigma)))
            seq = [Vector((max(v.x for v in seq[max(0, i - r):i + r + 1]), 0, 0)) for i in range(len(seq))]
        for o, v in zip(out, gsmooth(seq, sigma)):
            o[k] = v
    return out


def solve_sequence(frames, info, track, collider, init=None, face=None):
    """Solve every frame in order, warm-starting from the previous frame's corrections
    (decayed, so a fix relaxes once it is no longer needed) or from init[i] when refining."""
    out = []
    prev = _zero_corr()
    for i, (f, (w, pair)) in enumerate(zip(frames, track)):
        if init is not None:
            start = init[i]
        else:
            start = {k: v * WARM_DECAY for k, v in prev.items()}
        prev = solve_frame(f, info, w, pair, collider, start=start, face=face[i] if face else None)
        out.append(prev)
    return out
