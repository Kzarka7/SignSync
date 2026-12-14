"""SignSync - named contact spots on the mannequin and named points on its hands (SIGN_FIX_PLAN.md 1.1).

Body spots are positions only: the head has no facial features, and none are added
(SIGN_FIXES.md rule 6). Each spot is found by a ray cast onto the body surface (the coarse mesh,
torso/neck/head pieces, as retarget_landmarks.BodyCollider) at fixed heights measured on this
mannequin. The body never moves during a sign (only the clavicles and arms are keyed), so the
spots are fixed points in armature space; each is (point on the surface, outward normal).

Head measurements (armature space, m): chin bottom 1.58, front-most point 1.675 (the 'nose'
of avatar_nose), top 1.82, half width 0.097. Heights follow the usual head proportions
(eye line halfway between chin and crown).

Hand points (hand_point): bone-axis points of the posed hand, with the side they touch with
and how far that skin is from the bone axis, so a touch puts the skin (not the bone) on a spot.

Run inside Blender:
    ns = {}; exec(compile(open(PATH, encoding='utf-8').read(), PATH, 'exec'), ns)
    ns['spots']()               # {name: (point, normal)}
    ns['spot_table']()          # rounded, for the notes
"""
import bpy
import math
from mathutils import Vector

ARMATURE = 'Bones'
MESH = 'UE_Mannequin'
COARSE_MESH = 'UE_Mannequin_coarse'
BODY_PREFIX = ('pelvis', 'spine', 'chest', 'neck', 'head', 'clavicle')
SIDE_X = {'L': 1.0, 'R': -1.0}   # avatar's left is +X; the avatar faces -Y

# Heights (z, m) on this mannequin.
Z_FOREHEAD = 1.755
Z_TEMPLE = 1.745
Z_EYE = 1.700
Z_EAR = 1.685
Z_NOSE = 1.675
Z_CHEEK = 1.640
Z_MOUTH = 1.625
Z_JAW = 1.612
Z_CHIN = 1.595
Z_CHEST = 1.380
Z_STOMACH_CHEST = 1.230
EYE_X = 0.032

# (name, ray origin, ray direction); '{s}' spots are made for L and R with x mirrored.
_RAYS = [
    ('forehead', (0.0, -1.0, Z_FOREHEAD), (0, 1, 0)),
    ('temple.{s}', (0.5, -0.5, Z_TEMPLE), (-1, 1, 0)),
    ('eye_line', (0.0, -1.0, Z_EYE), (0, 1, 0)),
    ('eye.{s}', (EYE_X, -1.0, Z_EYE), (0, 1, 0)),
    ('ear.{s}', (1.0, 0.005, Z_EAR), (-1, 0, 0)),
    ('nose', (0.0, -1.0, Z_NOSE), (0, 1, 0)),
    ('cheek.{s}', (0.5, -0.5, Z_CHEEK), (-1, 1, 0)),
    ('mouth', (0.0, -1.0, Z_MOUTH), (0, 1, 0)),
    ('jaw.{s}', (1.0, -0.04, Z_JAW), (-1, 0, 0)),
    ('chin', (0.0, -1.0, Z_CHIN), (0, 1, 0)),
    ('under_chin', (0.0, -0.085, 1.55), (0, 0, 1)),     # starts above the chest top (1.51 there)
    ('shoulder.{s}', (0.16, 0.03, 2.5), (0, 0, -1)),
    ('shoulder_front.{s}', (0.15, -1.0, 1.47), (0, 1, 0)),   # front of the shoulder, above the chest
    ('chest', (0.0, -1.0, Z_CHEST), (0, 1, 0)),
    ('stomach_chest', (0.0, -1.0, Z_STOMACH_CHEST), (0, 1, 0)),
]

_CACHE = {}


def _body_tree():
    from mathutils.bvhtree import BVHTree
    arm = bpy.data.objects[ARMATURE]
    me = bpy.data.objects[MESH]
    md = bpy.data.meshes.get(COARSE_MESH) or me.data
    A = arm.matrix_world.inverted() @ me.matrix_world
    names = {g.index: g.name for g in me.vertex_groups}
    dom = []
    for v in md.vertices:
        ws = [(names[g.group], g.weight) for g in v.groups if g.weight > 0]
        dom.append(max(ws, key=lambda x: x[1])[0] if ws else '')
    rest = [A @ v.co for v in md.vertices]
    polys = [tuple(p.vertices) for p in md.polygons if all(dom[i].startswith(BODY_PREFIX) for i in p.vertices)]
    return BVHTree.FromPolygons(rest, polys)


def spots(refresh=False):
    """{name: (point, outward normal)} in armature space."""
    if _CACHE and not refresh:
        return _CACHE
    tree = _body_tree()
    out = {}
    for name, o, d in _RAYS:
        sides = ('L', 'R') if '{s}' in name else (None,)
        for s in sides:
            k = SIDE_X[s] if s else 1.0
            org = Vector((o[0] * k, o[1], o[2]))
            dirn = Vector((d[0] * k, d[1], d[2])).normalized()
            loc, n, _, _ = tree.ray_cast(org, dirn, 3.0)
            if loc is None:
                raise RuntimeError('body spot %s: ray missed the body' % name.format(s=s))
            n = n.normalized()
            if n.dot(dirn) > 0:        # facing away: open-shell back face, flip
                n = -n
            out[name.format(s=s)] = (loc.copy(), n)
    # The chin ray can hit facets tilted sideways; spots on the midline get a symmetric normal.
    for name in ('forehead', 'eye_line', 'nose', 'mouth', 'chin', 'under_chin', 'chest', 'stomach_chest'):
        p, n = out[name]
        n = Vector((0.0, n.y, n.z)).normalized()
        out[name] = (p, n)
    _CACHE.clear()
    _CACHE.update(out)
    return _CACHE


def spot(name, side=None):
    """One spot. '{s}' or a trailing '.S' in the name takes the given side ('L'/'R')."""
    if side and '{s}' in name:
        name = name.format(s=side)
    elif side and name + '.' + side in spots():
        name = name + '.' + side
    return spots()[name]


def spot_table():
    return {n: {'p': [round(x, 4) for x in p], 'n': [round(x, 2) for x in nn]} for n, (p, nn) in sorted(spots().items())}


# ---------------------------------------------------------------- hand points

# skin distance (m) from the bone axis to the surface on the touching side, measured on the
# coarse hand pieces (fingertip ~0.8 cm, thumb ~0.9 cm, palm block ~1.5 cm)
SKIN = {'tip': 0.008, 'thumb': 0.009, 'palm': 0.015, 'back': 0.013, 'edge': 0.012}
FINGERS = ('thumb', 'index', 'middle', 'ring', 'pinky')


def _palm_axes(P, s):
    """(palm normal, thumb-side direction, finger direction) of the posed hand, armature space.
    The palm faces the hand bone's local +Z on both sides; the thumb side is local -X on the
    left hand and +X on the right."""
    M = P['hand.' + s].matrix.to_3x3()
    z = (M @ Vector((0, 0, 1))).normalized()
    x = (M @ Vector((-1 if s == 'L' else 1, 0, 0))).normalized()
    y = (M @ Vector((0, 1, 0))).normalized()
    return z, x, y


def hand_point(s, name, P=None):
    """(point on the bone axis, direction the touching skin faces, skin distance) for a named
    hand point of side s in the current pose.

    Names: '<finger>_tip' (thumb_tip, index_tip, ...), '<finger>_pad' (its last joint, palm
    side), 'fingertips' (mean of the four finger tips, toward the fingertip direction),
    'finger_pads' (four distal pads, palm side), 'palm' (palm centre), 'back' (back of the hand),
    'index_side' / 'pinky_side' (edges of the hand at the knuckles), 'knuckles' (back of the
    first knuckles), 'wrist'.
    """
    P = P or bpy.data.objects[ARMATURE].pose.bones
    z, x, y = _palm_axes(P, s)
    b = lambda n: P['%s.%s' % (n, s)]
    if name.endswith('_tip'):
        f = name[:-4]
        pb = b(f + '_03')
        d = (pb.tail - pb.head).normalized()
        return pb.tail.copy(), d, SKIN['thumb' if f == 'thumb' else 'tip']
    if name.endswith('_pad'):                 # distal pad, palm side: thumb_pad, index_pad, middle_pad ...
        f = name[:-4]
        pb = b(f + '_03')
        n = z if f == 'thumb' else (pb.matrix.to_3x3() @ Vector((0, 0, 1))).normalized()
        return pb.head.lerp(pb.tail, 0.6), n, SKIN['thumb' if f == 'thumb' else 'tip']
    if name == 'fingertips':
        tips = [b(f + '_03') for f in FINGERS[1:]]
        p = sum((t.tail for t in tips), Vector()) / 4
        d = sum(((t.tail - t.head).normalized() for t in tips), Vector()).normalized()
        return p, d, SKIN['tip']
    if name == 'finger_pads':
        pads = [b(f + '_03') for f in FINGERS[1:]]
        p = sum((t.head.lerp(t.tail, 0.6) for t in pads), Vector()) / 4
        n = sum(((t.matrix.to_3x3() @ Vector((0, 0, 1))).normalized() for t in pads), Vector()).normalized()
        return p, n, SKIN['tip']
    knuck = [b(f + '_01').head for f in ('index', 'middle', 'ring', 'pinky')]
    centre = (b('hand').head + sum(knuck, Vector()) / 4) / 2
    if name == 'palm':
        return centre, z, SKIN['palm']
    if name == 'back':
        return centre, -z, SKIN['back']
    if name == 'knuckles':
        return sum(knuck, Vector()) / 4, -z, SKIN['back']
    if name == 'index_side':
        return b('index_01').head.copy(), x, SKIN['edge']
    if name == 'pinky_side':
        return b('pinky_01').head.copy(), -x, SKIN['edge']
    if name == 'wrist':
        return b('hand').head.copy(), z, SKIN['palm']
    raise ValueError('unknown hand point %r' % name)


_TREE = []


def front_surface(p):
    """(point, normal) of the body's front surface straight behind p (ray from the front at p's
    height and sideways position): the '@front' spot, for placements at the hand's own x/z."""
    if not _TREE:
        _TREE.append(_body_tree())
    loc, n, _, _ = _TREE[0].ray_cast(Vector((p.x, -1.0, p.z)), Vector((0, 1, 0)), 3.0)
    if loc is None:
        return None
    n = n.normalized()
    return loc, (n if n.y < 0 else -n)


def touch_target(s, point, spot_name, gap=0.0, P=None):
    """Where the hand point's bone axis must be for its skin to rest `gap` m off the spot:
    the spot plus its normal times (skin + gap). Returns (target, current point).
    spot_name '@front': the body surface straight behind the point (front_surface)."""
    p, _, skin = hand_point(s, point, P)
    if spot_name == '@front':
        r = front_surface(p)
        if r is None:
            return p.copy(), p
        sp, n = r
        return sp + n * (skin + gap), p
    sp, n = spot(spot_name, s)
    return sp + n * (skin + gap), p
