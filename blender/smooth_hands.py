"""SignSync - smooth the mannequin's hands (non-destructive).

The palm is a low-poly block (visible flat faces) and each finger segment is a separate rigid
piece whose end edges stick out as sharp corners when a knuckle bends. This adds:
  - a vertex group 'hand_smooth' holding every hand piece (palm, finger segments, joint balls),
    found as vertices whose strongest weight is a hand or finger bone;
  - a Geometry Nodes modifier 'HandSmooth' after the Armature modifier that subdivides only
    that part (Catmull-Clark) and shades it smooth, after the pose is applied.
The base mesh is not edited; removing the modifier restores the old look. The retarget
scripts read the base mesh, so they are unaffected.

Run inside Blender:
    ns = {}; exec(compile(open(PATH, encoding='utf-8').read(), PATH, 'exec'), ns)
    ns['smooth_hands'](level=2)

Current setup (2026-12-07): round_fingers(level=0): rounded fingertips, closed segment ends and
smooth shading at the body's own density (2,162 hand vertices, 5,991 in all). level=2
(2026-12-05) made the hands 34,360 of 38,189 vertices and lagged the viewport; that mesh is kept
as 'Mesh_hands_subd2_backup' in the .blend. restore_coarse_hands() goes back to the original
mesh + this modifier.
"""
import bpy

MESH = 'UE_Mannequin'
HAND_PREFIX = ('hand.', 'thumb', 'index', 'middle', 'ring', 'pinky')
GROUP = 'hand_smooth'
MOD = 'HandSmooth'


def _hand_group(me):
    names = {g.index: g.name for g in me.vertex_groups}
    ids = []
    for v in me.data.vertices:
        # bone groups only: a vertex that also carries this group at full weight (the cap centres
        # made by round_fingers copy it) must still be judged by its bone
        ws = [(names[g.group], g.weight) for g in v.groups if g.weight > 0 and names[g.group] != GROUP]
        if ws and max(ws, key=lambda x: x[1])[0].startswith(HAND_PREFIX):
            ids.append(v.index)
    vg = me.vertex_groups.get(GROUP) or me.vertex_groups.new(name=GROUP)
    vg.remove(list(range(len(me.data.vertices))))
    vg.add(ids, 1.0, 'REPLACE')
    return len(ids)


# Per-corner data from the Unreal import that subdivision would have to interpolate; the
# custom normals are also what made the palm look faceted. Removed on the hand pieces only.
STRIP = ('custom_normal', 'colorSet0', 'sharp_edge')


def _node_group(level):
    """Hands only: imported custom normals removed + smooth shading. Renders additionally get
    Catmull-Clark subdivision (rounded palm, no sharp finger-segment corners).

    The subdivision is render-only on purpose: the Subdivision Surface node rebuilds its
    topology every frame, which cost 870 ms/frame (100 ms even with the import data stripped)
    and dropped viewport playback to ~1.6 fps. The viewport branch costs a few ms.
    """
    ng = bpy.data.node_groups.get(MOD) or bpy.data.node_groups.new(MOD, 'GeometryNodeTree')
    ng.nodes.clear()
    if not ng.interface.items_tree:
        ng.interface.new_socket(name='Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
        ng.interface.new_socket(name='Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    N, L = ng.nodes, ng.links
    gi, go = N.new('NodeGroupInput'), N.new('NodeGroupOutput')
    attr = N.new('GeometryNodeInputNamedAttribute')
    attr.data_type = 'FLOAT'
    attr.inputs['Name'].default_value = GROUP
    cmp = N.new('FunctionNodeCompare')
    cmp.data_type = 'FLOAT'
    cmp.operation = 'GREATER_THAN'
    cmp.inputs[1].default_value = 0.5
    sep = N.new('GeometryNodeSeparateGeometry')
    sep.domain = 'POINT'
    L.new(attr.outputs['Attribute'], cmp.inputs[0])
    L.new(gi.outputs[0], sep.inputs['Geometry'])
    L.new(cmp.outputs['Result'], sep.inputs['Selection'])
    prev = sep.outputs['Selection']
    for name in STRIP:
        rm = N.new('GeometryNodeRemoveAttribute')
        rm.inputs['Name'].default_value = name
        L.new(prev, rm.inputs['Geometry'])
        prev = rm.outputs['Geometry']
    sub = N.new('GeometryNodeSubdivisionSurface')
    sub.inputs['Level'].default_value = level
    L.new(prev, sub.inputs['Mesh'])
    is_vp = N.new('GeometryNodeIsViewport')
    switch = N.new('GeometryNodeSwitch')
    switch.input_type = 'GEOMETRY'
    L.new(is_vp.outputs[0], switch.inputs['Switch'])
    L.new(sub.outputs['Mesh'], switch.inputs['False'])       # render: subdivided
    L.new(prev, switch.inputs['True'])                       # viewport: shading only
    shade = N.new('GeometryNodeSetShadeSmooth')
    join = N.new('GeometryNodeJoinGeometry')
    L.new(switch.outputs[0], shade.inputs['Geometry'])
    L.new(shade.outputs['Geometry'], join.inputs['Geometry'])
    L.new(sep.outputs['Inverted'], join.inputs['Geometry'])
    L.new(join.outputs['Geometry'], go.inputs[0])
    return ng


def smooth_hands(level=2):
    me = bpy.data.objects[MESH]
    n = _hand_group(me)
    mod = me.modifiers.get(MOD) or me.modifiers.new(MOD, 'NODES')
    mod.node_group = _node_group(level)
    # after the Armature modifier, so the hands are smoothed in their posed shape
    names = [m.name for m in me.modifiers]
    if names.index(MOD) != len(names) - 1:
        bpy.context.view_layer.objects.active = me
        with bpy.context.temp_override(object=me):
            bpy.ops.object.modifier_move_to_index(modifier=MOD, index=len(names) - 1)
    return {'hand_vertices': n, 'modifiers': [m.name for m in me.modifiers], 'level': level}


def remove_smooth_hands():
    me = bpy.data.objects[MESH]
    m = me.modifiers.get(MOD)
    if m:
        me.modifiers.remove(m)
    vg = me.vertex_groups.get(GROUP)
    if vg:
        me.vertex_groups.remove(vg)


# ---------------------------------------------------------------- rounded fingers (baked)
#
# Close-ups showed two things that read as "sharp": each fingertip piece ends in a slanted
# point (the last 6 mm taper from ~8 mm radius to 2 mm, like a pencil tip), and every finger
# segment is an open 8-sided tube, so its ends are thin rims with the hollow inside showing.
# round_fingers() rebuilds the hands from a backup of the original mesh:
#   1. each fingertip's taper is replaced by a dome (the tip keeps its length),
#   2. every open tube end is closed with a slightly domed cap,
#   3. the hand pieces get Catmull-Clark subdivision baked into the mesh (once, at rest), so
#      the viewport stays fast (no per-frame subdivision) and a GLB export carries the smooth
#      hands too; the HandSmooth modifier is then no longer needed and is removed.
# The original mesh is kept as COARSE (fake user); the retarget collider reads that one, so
# bakes are unchanged. restore_coarse_hands() puts the original back.

COARSE = 'UE_Mannequin_coarse'
CAP_BULGE = 0.35     # tube-end cap centre pushed out by this share of the tube radius


def _dominant(me, arm):
    names = {g.index: g.name for g in me.vertex_groups}
    out = []
    for v in me.data.vertices:
        ws = [(names[g.group], g.weight) for g in v.groups if g.weight > 0 and names[g.group] in arm.data.bones]
        out.append(max(ws, key=lambda x: x[1])[0] if ws else '')
    return out


def _islands(bm, ids):
    """Connected pieces among the given vertex indices."""
    seen, out = set(), []
    for i in ids:
        if i in seen:
            continue
        v0 = bm.verts[i]
        seen.add(i)
        st, comp = [v0], []
        while st:
            x = st.pop()
            comp.append(x)
            for e in x.link_edges:
                o = e.other_vert(x)
                if o.index not in seen:
                    seen.add(o.index)
                    st.append(o)
        out.append(comp)
    return out


def _round_tip(comp, bone, A):
    """Replace a fingertip piece's slanted point by a dome.

    Along the bone axis the piece has a straight part and then the taper. The cross-section
    radius per angle, R(theta), is read at the last straight ring; the taper vertices are
    projected (from a centre on the axis where the taper starts) onto a half-ellipsoid with
    that cross-section and the original tip length, so their order is kept and the tip ends
    in a smooth dome instead of a point."""
    import math
    from mathutils import Vector
    h = bone.head_local
    ax = (bone.tail_local - h).normalized()
    m = bone.matrix_local.to_3x3()
    bx, bz = m.col[0].normalized(), m.col[2].normalized()
    Ai = A.inverted()

    def cyl(p):
        q = p - h
        s = q.dot(ax)
        r = q - ax * s
        return s, r.length, math.atan2(r.dot(bz), r.dot(bx)), r

    pts = [(v, A @ v.co) for v in comp]
    data = [(v, p) + cyl(p) for v, p in pts]
    s_vals = sorted(d[2] for d in data)
    s_max = s_vals[-1]
    # the taper begins after the biggest gap between consecutive rings along the axis (the
    # straight middle of the piece has no vertices)
    gaps = [(b - a, a, b) for a, b in zip(s_vals, s_vals[1:])]
    _, s_lo, s0 = max(gaps)
    ring = [d for d in data if s_lo - 0.004 <= d[2] <= s_lo]
    if len(ring) < 4:
        return 0
    ring.sort(key=lambda d: d[4])
    angs = [d[4] for d in ring]
    rads = [d[3] for d in ring]

    def R(t):
        # linear interpolation of the ring radius by angle (wrapping)
        n = len(angs)
        for k in range(n):
            a0, a1 = angs[k], angs[(k + 1) % n] + (2 * math.pi if k == n - 1 else 0)
            tt = t if t >= a0 else t + 2 * math.pi
            if a0 <= tt <= a1:
                w = (tt - a0) / max(1e-6, a1 - a0)
                return rads[k] + (rads[(k + 1) % n] - rads[k]) * w
        return sum(rads) / n

    L = s_max - s0
    if L <= 1e-4:
        return 0
    moved = 0
    for v, p, s, rho, th, r in data:
        if s < s0 - 1e-6:
            continue
        Rt = R(th)
        a, b = rho / Rt, (s - s0) / L
        n = math.hypot(a, b) or 1.0
        a, b = a / n, b / n
        dirv = r.normalized() if rho > 1e-6 else Vector()
        p2 = h + ax * (s0 + b * L) + dirv * (a * Rt)
        v.co = Ai @ p2
        moved += 1
    return moved


def _cap_holes(bm, comp, deform):
    """Close each open end of a tube piece with a slightly domed cap (fan around a centre
    vertex pushed outward), copying the ring's bone weights to the new centre."""
    import bmesh
    from mathutils import Vector
    edges = {e for v in comp for e in v.link_edges if e.is_boundary}
    if not edges:
        return 0
    centroid = sum((v.co for v in comp), Vector()) / len(comp)
    made = bmesh.ops.holes_fill(bm, edges=list(edges), sides=0)
    n = 0
    for f in made['faces']:
        ring = list(f.verts)
        c = f.calc_center_median()
        nrm = f.normal.copy()
        if nrm.dot(c - centroid) < 0:
            nrm.negate()
        rad = sum((v.co - c).length for v in ring) / len(ring)
        res = bmesh.ops.poke(bm, faces=[f])
        cv = res['verts'][0]
        cv.co = c + nrm * rad * CAP_BULGE
        if deform is not None:
            src = ring[0][deform]
            for k, w in src.items():
                cv[deform][k] = w
        n += 1
    return n


def _subdivide_group(me, level):
    """Bake Catmull-Clark subdivision of the hand_smooth part into the mesh: a temporary
    Geometry Nodes modifier, moved first in the stack and applied (vertex groups carry over)."""
    ng = bpy.data.node_groups.new('_bake_hand_subd', 'GeometryNodeTree')
    ng.interface.new_socket(name='Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
    ng.interface.new_socket(name='Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    N, L = ng.nodes, ng.links
    gi, go = N.new('NodeGroupInput'), N.new('NodeGroupOutput')
    attr = N.new('GeometryNodeInputNamedAttribute')
    attr.data_type = 'FLOAT'
    attr.inputs['Name'].default_value = GROUP
    cmp = N.new('FunctionNodeCompare')
    cmp.data_type = 'FLOAT'
    cmp.operation = 'GREATER_THAN'
    cmp.inputs[1].default_value = 0.5
    sep = N.new('GeometryNodeSeparateGeometry')
    sep.domain = 'POINT'
    L.new(attr.outputs['Attribute'], cmp.inputs[0])
    L.new(gi.outputs[0], sep.inputs['Geometry'])
    L.new(cmp.outputs['Result'], sep.inputs['Selection'])
    prev = sep.outputs['Selection']
    for name in STRIP:
        rm = N.new('GeometryNodeRemoveAttribute')
        rm.inputs['Name'].default_value = name
        L.new(prev, rm.inputs['Geometry'])
        prev = rm.outputs['Geometry']
    sub = N.new('GeometryNodeSubdivisionSurface')
    sub.inputs['Level'].default_value = level
    L.new(prev, sub.inputs['Mesh'])
    shade = N.new('GeometryNodeSetShadeSmooth')
    L.new(sub.outputs['Mesh'], shade.inputs['Geometry'])
    join = N.new('GeometryNodeJoinGeometry')
    L.new(shade.outputs['Geometry'], join.inputs['Geometry'])
    L.new(sep.outputs['Inverted'], join.inputs['Geometry'])
    L.new(join.outputs['Geometry'], go.inputs[0])
    mod = me.modifiers.new('_bake_hand_subd', 'NODES')
    mod.node_group = ng
    view = bpy.context.view_layer
    prev_active = view.objects.active
    view.objects.active = me
    with bpy.context.temp_override(object=me, active_object=me):
        bpy.ops.object.modifier_move_to_index(modifier=mod.name, index=0)
        bpy.ops.object.modifier_apply(modifier=mod.name)
    view.objects.active = prev_active
    bpy.data.node_groups.remove(ng)


def round_fingers(level=2):
    """Rounded fingertips, closed segment ends and baked smooth hands (see the notes above).
    Always rebuilds from the COARSE backup, so it can be re-run with other settings."""
    import bmesh
    obj = bpy.data.objects[MESH]
    arm = next(m.object for m in obj.modifiers if m.type == 'ARMATURE')
    if bpy.context.object and bpy.context.object.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')
    coarse = bpy.data.meshes.get(COARSE)
    if coarse is None:
        coarse = obj.data.copy()
        coarse.name = COARSE
        coarse.use_fake_user = True
    else:
        old = obj.data
        name = old.name
        old.name = name + '_old'
        new = coarse.copy()
        new.use_fake_user = False
        obj.data = new
        new.name = name
        if old.users == 0:
            bpy.data.meshes.remove(old)
    # the old modifier subdivided per frame; the bake replaces it
    m = obj.modifiers.get(MOD)
    if m:
        obj.modifiers.remove(m)
    _hand_group(obj)
    dom = _dominant(obj, arm)
    A = arm.matrix_world.inverted() @ obj.matrix_world
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    deform = bm.verts.layers.deform.active
    hand_ids = [i for i, d in enumerate(dom) if d.startswith(HAND_PREFIX)]
    comps = _islands(bm, hand_ids)
    tips = caps = 0
    for comp in comps:
        bones = {dom[v.index] for v in comp}
        bone = max(bones, key=lambda b: sum(1 for v in comp if dom[v.index] == b))
        tube = any(e.is_boundary for v in comp for e in v.link_edges)
        if tube and '_03.' in bone:
            tips += 1 if _round_tip(comp, arm.data.bones[bone], A) else 0
        if tube:
            caps += _cap_holes(bm, comp, deform)
            # consistent outward winding over the now closed piece
            faces = list({f for v in comp for f in v.link_faces})
            bmesh.ops.recalc_face_normals(bm, faces=faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    _hand_group(obj)
    _subdivide_group(obj, level)
    return {'tips_rounded': tips, 'ends_capped': caps, 'level': level,
            'verts': len(obj.data.vertices), 'faces': len(obj.data.polygons),
            'modifiers': [mm.name for mm in obj.modifiers]}


def restore_coarse_hands(smooth=True):
    """Put the original (coarse) mesh back; smooth=True re-adds the HandSmooth modifier."""
    obj = bpy.data.objects[MESH]
    coarse = bpy.data.meshes.get(COARSE)
    if coarse is None:
        return {'restored': False}
    old = obj.data
    name = old.name
    old.name = name + '_old'
    new = coarse.copy()
    new.use_fake_user = False
    obj.data = new
    new.name = name
    if old.users == 0:
        bpy.data.meshes.remove(old)
    if smooth:
        smooth_hands()
    return {'restored': True}
