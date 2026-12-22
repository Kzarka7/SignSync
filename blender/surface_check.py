"""SignSync - do the hands cross a surface? (SIGN_FIX_PLAN.md stage 8)

Every rendered frame of a sign, plus half-frames where a hand is close to a contact, on the full
(evaluated) mesh. Pairs checked: each hand against the body, the other hand and the other arm.

Run inside Blender (or headless with a scene loaded):
    ns = {}; exec(compile(open(PATH, encoding='utf-8').read(), PATH, 'exec'), ns)
    ns['surface_check']('sign_AGAIN')
        -> {'R-body': {'frames': [...], 'depth_mm': deepest vertex, 'at': frame}, ...} (crossing pairs only)
"""
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

MESH, ARMATURE = 'UE_Mannequin', 'Bones'
HAND = ('hand', 'thumb', 'index', 'middle', 'ring', 'pinky')
PAIRS = (('R', 'body'), ('L', 'body'), ('R', 'L'), ('R', 'armL'), ('L', 'armR'))
NEAR_M = 0.012            # half-frames are added next to frames with a gap below this
MAX_DEPTH_M = 0.06        # a deeper reading is a far vertex behind a face, not an overlap
_DIRS = [Vector(v).normalized() for v in ((0.31, 0.12, 0.94), (-0.83, 0.45, -0.33), (0.2, -0.96, 0.18))]


def _groups(me):
    def g(n):
        if n.startswith(HAND):
            return n[-1]
        if n.startswith(('forearm', 'upper_arm')):
            return 'arm' + n[-1]
        return 'body'
    names = {x.index: x.name for x in me.vertex_groups}
    of = [g(names[max(v.groups, key=lambda w: w.weight).group]) if v.groups else 'body' for v in me.data.vertices]
    faces = {}
    for p in me.data.polygons:                       # a seam face goes to its majority group
        k = [of[i] for i in p.vertices]
        faces.setdefault(max(set(k), key=lambda b: (k.count(b), b)), []).append(tuple(p.vertices))
    verts = {k: [i for i, x in enumerate(of) if x == k] for k in set(of)}
    return faces, verts


def _inside(tree, p):
    votes = 0
    for d in _DIRS:
        n, o = 0, p
        for _ in range(16):
            loc = tree.ray_cast(o, d, 3.0)[0]
            if loc is None:
                break
            n += 1
            o = loc + d * 1e-5
        votes += n % 2
    return votes >= 2


def _depth(tree, pts):
    best = 0.0
    for p in pts:
        loc, nrm, _, dist = tree.find_nearest(p, MAX_DEPTH_M)
        if loc is not None and dist > best and (p - loc).dot(nrm) < 0 and _inside(tree, p):
            best = dist
    return best


def surface_check(action, half=True, faces_verts=None):
    ob, arm, sc = bpy.data.objects[MESH], bpy.data.objects[ARMATURE], bpy.context.scene
    faces, verts = faces_verts or _groups(ob)
    ad = arm.animation_data
    old = (ad.action, sc.frame_current)
    act = bpy.data.actions[action]
    ad.action = act
    f0, f1 = (int(round(x)) for x in act.frame_range)
    out = {}

    def look(t):
        """Crossing pairs at time t; returns True if any pair is close or crossing."""
        sc.frame_set(int(t), subframe=t - int(t))
        ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
        co = [ob.matrix_world @ v.co for v in ev.data.vertices]
        tree = {k: BVHTree.FromPolygons(co, f) for k, f in faces.items()}
        close = False
        for a, b in PAIRS:
            if tree[a].overlap(tree[b]):
                close = True
                d = max(_depth(tree[b], [co[i] for i in verts[a]]),
                        _depth(tree[a], [co[i] for i in verts[b]]) if b in ('L', 'R') else 0.0) * 1000
                e = out.setdefault(a + '-' + b, {'frames': [], 'depth_mm': 0.0, 'at': t})
                e['frames'].append(t)
                if d > e['depth_mm']:
                    e['depth_mm'], e['at'] = round(d, 1), t
            elif not close and b != 'body':
                close = any(tree[b].find_nearest(co[i], NEAR_M)[0] is not None for i in verts[a][::4])
            elif not close:
                close = any(tree[b].find_nearest(co[i], NEAR_M)[0] is not None for i in verts[a][::4])
        return close
    try:
        near = [f for f in range(f0, f1 + 1) if look(f)]
        if half:
            for t in sorted({f + 0.5 for f in near if f < f1} | {f - 0.5 for f in near if f > f0}):
                look(t)
    finally:
        ad.action = old[0]
        sc.frame_set(old[1])
    for e in out.values():
        e['frames'].sort()
    return out
