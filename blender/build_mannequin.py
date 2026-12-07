"""
SignSync - Stylized athletic mannequin builder (Blender 4.x)

Builds, shades (cel / toon) and rigs a ~1.77 m armored mannequin in an A-pose,
palms facing inward. The head is a blank planar helmet: no eyes, nose or mouth;
the ears are small plates.

Run: Blender > Scripting > open this file > Run Script.
Re-running is safe: it removes only what a previous run created
(the "Mannequin" collection, its objects, and the Mat_* materials).

Conventions
- Units: meters, Z up, the character faces -Y (Blender "Front" view).
- ".L" = character's left = +X.
- Every mesh part has its origin at the joint it rotates around, a single
  vertex group at weight 1.0 for its bone, and an Armature modifier, so parts
  move rigidly (no stretching) and export cleanly to glTF/FBX as skinned meshes.
"""

import math
import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

# ---------------------------------------------------------------------------
# Settings
# ---------------------------------------------------------------------------
COL_ROOT = "Mannequin"
COL_MESH = "Mannequin_Mesh"
RIG_NAME = "Mannequin_Rig"
OUTLINE_THICKNESS = 0.008          # meters
SIDES = 16                         # segments per cross-section
SMOOTH_ANGLE = 35.0                # degrees; sharper edges stay crisp (planar panels)
BEVEL_WIDTH = 0.004                # rounded plate edges (meters)
INK_RADIUS = 0.0016               # interior ink-line thickness (meters, Line Art)
INK_WIDTH = 0.0045                 # painted seam strips (meters), visible in the viewport
INK_LIFT = 0.0022                  # ink bead height above the surface (reads edge-on too)
LINES_NAME = "Mannequin_InkLines"

HEX_WHITE = "#E6E8EC"
HEX_RED = "#B8252A"
HEX_BLACK = "#141416"


# ---------------------------------------------------------------------------
# Utilities
# ---------------------------------------------------------------------------
def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgba(h, mul=1.0):
    h = h.lstrip("#")
    rgb = [srgb_to_linear(int(h[i:i + 2], 16) / 255.0) * mul for i in (0, 2, 4)]
    return (*rgb, 1.0)


def V(*a):
    return Vector(a)


def mirror(v, side):
    """side: +1 for .L, -1 for .R"""
    return Vector((v.x * side, v.y, v.z))


# ---------------------------------------------------------------------------
# Cleanup of a previous run
# ---------------------------------------------------------------------------
def cleanup():
    root = bpy.data.collections.get(COL_ROOT)
    if root:
        cols = [root] + list(root.children_recursive)
        for c in cols:
            for ob in list(c.objects):
                data = ob.data
                bpy.data.objects.remove(ob, do_unlink=True)
                if data is not None and data.users == 0:
                    for store in (bpy.data.meshes, bpy.data.armatures,
                                  bpy.data.grease_pencils, bpy.data.lights):
                        if store.get(data.name) == data:
                            store.remove(data)
                            break
        for c in reversed(cols):
            bpy.data.collections.remove(c)
    for name in ("Mat_Armor_White", "Mat_Joints_Red", "Mat_Outline_Black", "Mat_Ink_Lines",
                 "Mat_Ground"):
        m = bpy.data.materials.get(name)
        if m:
            bpy.data.materials.remove(m)


# ---------------------------------------------------------------------------
# Materials
# ---------------------------------------------------------------------------
def make_toon_material(name, hex_color, shadow_mul=0.62, threshold=0.45,
                       interpolation="CONSTANT", shadow_pos=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.diffuse_color = hex_rgba(hex_color)          # solid-view color
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (800, 0)
    diff = nt.nodes.new("ShaderNodeBsdfDiffuse")
    diff.location = (0, 0)
    diff.inputs["Color"].default_value = (1, 1, 1, 1)
    s2rgb = nt.nodes.new("ShaderNodeShaderToRGB")
    s2rgb.location = (200, 0)
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.location = (400, 0)
    ramp.color_ramp.interpolation = interpolation
    e = ramp.color_ramp.elements
    e[0].position = shadow_pos
    e[0].color = hex_rgba(hex_color, shadow_mul)     # shadow tone
    e[1].position = threshold
    e[1].color = hex_rgba(hex_color)                 # lit tone
    emit = nt.nodes.new("ShaderNodeEmission")
    emit.location = (620, 0)

    nt.links.new(diff.outputs["BSDF"], s2rgb.inputs["Shader"])
    nt.links.new(s2rgb.outputs["Color"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], emit.inputs["Color"])
    nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
    return mat


def make_outline_material():
    mat = bpy.data.materials.new("Mat_Outline_Black")
    mat.use_nodes = True
    mat.diffuse_color = hex_rgba(HEX_BLACK)
    mat.use_backface_culling = True                  # required for inverted hull
    if hasattr(mat, "use_backface_culling_shadow"):
        mat.use_backface_culling_shadow = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (300, 0)
    emit = nt.nodes.new("ShaderNodeEmission")
    emit.inputs["Color"].default_value = hex_rgba(HEX_BLACK)
    nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
    return mat


# ---------------------------------------------------------------------------
# Geometry: faceted lofts
# ---------------------------------------------------------------------------
def resample_profile(profile, step=0.08):
    """
    Insert interpolated rings so localized muscle lobes have rings to act on.
    Returns (new_profile, index_map) where index_map[old_ring] = new_ring.
    """
    rows = [tuple(list(p) + [0.0] * (5 - len(p))) for p in profile]
    out, index_map = [], []
    for k, row in enumerate(rows):
        if k > 0:
            prev = rows[k - 1]
            n = int((row[0] - prev[0]) / step)
            for j in range(1, n + 1):
                f = j / (n + 1)
                out.append(tuple(p0 + (p1 - p0) * f for p0, p1 in zip(prev, row)))
        index_map.append(len(out))
        out.append(row)
    return out, index_map


def add_ink_bead(bm, path, slot, width=None, height=None):
    """
    Black ink line along a surface path: a low bead (trapezoid section) rather
    than a flat strip, so it stays visible when the surface is seen edge-on.
    path: list of (point, normal, tangent) on the surface; the ends are capped.
    """
    width = INK_WIDTH if width is None else width
    height = INK_LIFT if height is None else height
    sink = 0.0005                                  # base sits just under the surface
    rows = []
    for p, n, t in path:
        s = n.cross(t)
        if s.length < 1e-9:
            continue
        s.normalize()
        rows.append(([bm.verts.new(p - s * (width * 0.5) - n * sink),
                      bm.verts.new(p - s * (width * 0.3) + n * height),
                      bm.verts.new(p + s * (width * 0.3) + n * height),
                      bm.verts.new(p + s * (width * 0.5) - n * sink)], n, s, t))

    def face(verts, outward):
        f = bm.faces.new(verts)
        f.material_index = slot
        f.normal_update()
        if f.normal.dot(outward) < 0:
            f.normal_flip()

    for (a, n0, s0, _t0), (b, n1, _s1, _t1) in zip(rows[:-1], rows[1:]):
        for k, out in ((0, n0 - s0), (1, n0 + n1), (2, n0 + s0)):
            face((a[k], b[k], b[k + 1], a[k + 1]), out)
    if len(rows) >= 2:
        face(rows[0][0], -rows[0][3])
        face(rows[-1][0], rows[-1][3])


def add_ink_ribbon(bm, e, slot, width=None):
    """Ink bead over mesh edge e (follows the vertex normals), overlapping at joints."""
    width = INK_WIDTH if width is None else width
    v0, v1 = e.verts
    d = v1.co - v0.co
    if d.length < 1e-6:
        return
    d.normalize()
    ext = d * (width * 0.5)
    add_ink_bead(bm, [(v0.co - ext, v0.normal.copy(), d), (v1.co + ext, v1.normal.copy(), d)],
                 slot, width)


def build_loft_mesh(name, a, b, profile, origin, side_hint=V(1, 0, 0), sides=SIDES,
                    phase=None, marks=(), sq=2.0, lobes=(), mat_fn=None, resample=None,
                    ink_slot=None):
    """
    Loft cross-sections along segment a->b.
    profile: list of (t, ru, rv, ou, ov)  t in [0,1] along a->b,
             ru/rv radii along the section's u/v axes, ou/ov center offsets.
    u = side_hint made perpendicular to the segment; v = dir x u.
    Vertices are stored relative to `origin` (the joint pivot).

    Vertex i of a ring sits at angle phase + 2*pi*i/sides (0 = +u, quarter turn = +v).
    For torso parts (u=+X, v=+Y) with phase=0 and 16 sides: i=0 left side,
    4 back center, 8 right side, 12 front center.

    marks: ink seam lines (drawn by Line Art as edge marks)
        ("col", i, r0, r1)   edges along column i from ring r0 to ring r1
        ("ring", r, i0, i1)  edges along ring r from column i0 to i1 (wraps)
        Ring indices refer to the profile as written, even when lobes resample it.

    sq: cross-section squareness (superellipse exponent). 2 = ellipse,
        2.5-3.5 = slab-like armor plates with rounded corners.
    lobes: localized muscle bulges, each (t, t_width, angle_deg, amount, angle_width_deg).
        The radius is scaled by 1 + amount * gaussian(t) * gaussian(angle).
        On limbs (segment pointing down, side_hint=+X) angle 0 = +X,
        90 = front, 180 = -X, 270 = back. See limb_angles().
    mat_fn: optional fn(t, angle_deg) -> 0 or 1 choosing the material slot of each
        side face (by its center). Edges where the slot changes get an ink mark.
    resample: ring spacing (in t) to densify the profile, e.g. for crisp mat_fn shapes.
    ink_slot: material index for painted ink strips over the marked edges (None = none).
    """
    if phase is None:
        phase = math.pi / sides
    if lobes or resample:
        profile, index_map = resample_profile(profile, step=resample or 0.08)
        remapped = []
        for mk in marks:
            if mk[0] == "col":
                remapped.append(("col", mk[1], index_map[mk[2]], index_map[mk[3]]))
            else:
                remapped.append(("ring", index_map[mk[1]], mk[2], mk[3]))
        marks = remapped
    d = (b - a)
    length = d.length
    d.normalize()
    u = side_hint - d * side_hint.dot(d)
    if u.length < 1e-6:
        u = V(0, 1, 0) - d * d.y
    u.normalize()
    v = d.cross(u).normalized()

    bm = bmesh.new()
    rings = []
    e = 2.0 / sq
    for t, ru, rv, *off in profile:
        ou, ov = (list(off) + [0.0, 0.0])[:2]
        c = a + d * (t * length) + u * ou + v * ov
        ring = []
        for i in range(sides):
            ang = 2 * math.pi * i / sides + phase
            ca, sa = math.cos(ang), math.sin(ang)
            x = math.copysign(abs(ca) ** e, ca)          # superellipse
            y = math.copysign(abs(sa) ** e, sa)
            k = 1.0
            for lt, ltw, la, amt, law in lobes:
                da = (math.degrees(ang) - la + 180.0) % 360.0 - 180.0
                k += amt * math.exp(-((t - lt) / ltw) ** 2) * math.exp(-(da / law) ** 2)
            p = c + (u * (x * ru) + v * (y * rv)) * k
            ring.append(bm.verts.new(p - origin))
        rings.append(ring)
    ts = [row[0] for row in profile]
    for r, (r0, r1) in enumerate(zip(rings[:-1], rings[1:])):
        for i in range(sides):
            j = (i + 1) % sides
            f = bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
            if mat_fn is not None:
                t_mid = (ts[r] + ts[r + 1]) / 2
                a_mid = math.degrees(2 * math.pi * (i + 0.5) / sides + phase) % 360.0
                f.material_index = mat_fn(t_mid, a_mid)
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    marked = []
    if mat_fn is not None:                 # ink line along every color boundary
        for e_ in bm.edges:
            if len(e_.link_faces) == 2 and \
                    e_.link_faces[0].material_index != e_.link_faces[1].material_index:
                marked.append(e_)
    for mk in marks:
        if mk[0] == "col":
            _, i, r0, r1 = mk
            for r in range(r0, r1):
                marked.append(bm.edges.get((rings[r][i % sides], rings[r + 1][i % sides])))
        elif mk[0] == "ring":
            _, r, i0, i1 = mk                     # i1 may exceed `sides` to wrap
            for i in range(i0, i1):
                marked.append(bm.edges.get((rings[r][i % sides], rings[r][(i + 1) % sides])))
    marked = list(dict.fromkeys(e for e in marked if e is not None))

    # Painted ink lines: a thin black strip over every marked edge, so the seams
    # show from any angle (viewport, renders, glTF) - unlike Line Art, which is
    # computed from the scene camera. Strip vertices come after the body's.
    body_verts = len(bm.verts)
    if ink_slot is not None and marked:
        bm.normal_update()
        for e_ in marked:
            add_ink_ribbon(bm, e_, ink_slot)

    bm.verts.index_update()
    bm.edges.index_update()
    marked_idx = {e.index for e in marked}

    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me["body_verts"] = body_verts

    if marked_idx:
        attr = me.attributes.get("freestyle_edge") or \
            me.attributes.new("freestyle_edge", "BOOLEAN", "EDGE")
        attr.data.foreach_set("value", [i in marked_idx for i in range(len(me.edges))])

    # smooth shading, but keep panel creases sharp
    if hasattr(me, "shade_smooth"):
        me.shade_smooth()
    else:
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    if hasattr(me, "set_sharp_from_angle"):            # Blender 4.1+
        me.set_sharp_from_angle(angle=math.radians(SMOOTH_ANGLE))
    elif hasattr(me, "use_auto_smooth"):                # Blender 4.0
        me.use_auto_smooth = True
        me.auto_smooth_angle = math.radians(SMOOTH_ANGLE)
    return me


def limb_col(side, angle_l, sides=SIDES):
    """
    Column index for a seam on a limb (default phase), given the angle on the LEFT
    limb: 0 = lateral, 90 = front, 180 = medial, 270 = back. Mirrored for .R.
    """
    i = int(round(angle_l / (360.0 / sides) - 0.5)) % sides
    return i if side > 0 else (sides // 2 - 1 - i) % sides


def limb_angles(side):
    """Lobe angles for a limb section (segment pointing down, side_hint=+X)."""
    lat = 0.0 if side > 0 else 180.0          # lateral = away from the body
    med = 180.0 - lat
    return {
        "front": 90.0, "back": 270.0, "lat": lat, "med": med,
        "front_lat": 90.0 - 45.0 * side, "front_med": 90.0 + 45.0 * side,
        "back_lat": 270.0 + 45.0 * side, "back_med": 270.0 - 45.0 * side,
    }


def blob_profile(rx, ry, steps=4):
    """Faceted ellipsoid profile for build_loft_mesh along an axis of length 2*rz."""
    prof = []
    for k in range(steps + 1):
        t = 0.04 + 0.92 * k / steps
        s = math.sin(math.pi * t)
        prof.append((t, rx * s, ry * s))
    return prof


# ---------------------------------------------------------------------------
# Scene objects
# ---------------------------------------------------------------------------
class Builder:
    def __init__(self):
        self.root = bpy.data.collections.new(COL_ROOT)
        bpy.context.scene.collection.children.link(self.root)
        self.mesh_col = bpy.data.collections.new(COL_MESH)
        self.root.children.link(self.mesh_col)

        self.mat_white = make_toon_material("Mat_Armor_White", HEX_WHITE, 0.70)
        self.mat_red = make_toon_material("Mat_Joints_Red", HEX_RED, 0.62)
        self.mat_black = make_outline_material()
        self.parts = []      # (object, bone_name)
        self.weight_fns = {}  # part name -> fn(world point) -> {bone: weight}

    def part(self, name, bone, mat, a, b, profile, origin=None, side_hint=V(1, 0, 0),
             phase=None, marks=(), sq=2.0, lobes=(), sides=SIDES, mat2=None,
             mat_fn=None, resample=None, outline=None, ink=None):
        """
        mat2 + mat_fn: two-color part; mat_fn(t, angle_deg) -> 0 (mat) or 1 (mat2).
        outline: outline hull thickness for this part (default OUTLINE_THICKNESS);
            thinner on small pieces so the black does not swallow them.
        ink: per-object Line Art usage, e.g. "INTERSECTION_ONLY" to draw only the
            seam where the part meets others (no crease lines along its facets).
        """
        origin = a.copy() if origin is None else origin.copy()
        me = build_loft_mesh(name, a, b, profile, origin, side_hint, sides=sides,
                             phase=phase, marks=marks, sq=sq, lobes=lobes,
                             mat_fn=mat_fn if mat2 else None, resample=resample,
                             ink_slot=2 if mat2 else 1)        # a Mat_Outline_Black slot
        return self.add_mesh(name, bone, me, mat, origin, mat2=mat2, outline=outline, ink=ink)

    def add_mesh(self, name, bone, me, mat, origin, mat2=None, outline=None, ink=None,
                 weights=None):
        """Wrap a finished mesh (vertices relative to `origin`) as a rigged part.
        weights: optional fn(world_point) -> {bone: weight} instead of the single
        rigid bone (used by the neck yoke, which spans neck and chest)."""
        if weights is not None:
            self.weight_fns[name] = weights
        me.materials.append(mat)
        if mat2:
            me.materials.append(mat2)
            me.materials.append(self.mat_black)       # outline for slot 0
        me.materials.append(self.mat_black)           # outline for the last base slot
        ob = bpy.data.objects.new(name, me)
        ob["outline_offset"] = 2 if mat2 else 1
        if outline is not None:
            ob["outline_thickness"] = outline
        if ink is not None and hasattr(ob, "lineart"):
            ob.lineart.usage = ink
        ob.location = origin
        self.mesh_col.objects.link(ob)
        self.parts.append((ob, bone))
        return ob

    def blob(self, name, bone, mat, center, rx, ry, rz, axis=V(0, 0, 1), origin=None,
             side_hint=V(1, 0, 0), sq=2.0, steps=4, outline=None, marks=()):
        axis = axis.normalized()
        a = center - axis * rz
        b = center + axis * rz
        return self.part(name, bone, mat, a, b, blob_profile(rx, ry, steps),
                         origin=center if origin is None else origin,
                         side_hint=side_hint, sq=sq, outline=outline, marks=marks)


# ---------------------------------------------------------------------------
# Skeleton definition (rest pose = A-pose)
# ---------------------------------------------------------------------------
# The head tables (HEAD_*, EAR_*) were measured around HEAD_DESIGN; the built
# head is moved down by HEAD_DROP (shorter neck) and back by HEAD_BACK,
# together with the head joint.
HEAD_DROP = 0.03
HEAD_BACK = 0.015                # head (and the top of the neck) moved back
HEAD_DESIGN = V(0, -0.035, 1.62)
J = {
    "pelvis": V(0, 0.00, 0.96),
    "spine1": V(0, 0.00, 1.06),
    "spine2": V(0, 0.00, 1.26),
    "neck": V(0, -0.005, 1.50),
    "head": V(0, -0.035, 1.62) + V(0, HEAD_BACK, -HEAD_DROP),
    "head_top": V(0, -0.035, 1.80) + V(0, HEAD_BACK, -HEAD_DROP),
}
# left side (mirrored for right)
JL = {
    "clav": V(0.03, 0.00, 1.47),
    "shoulder": V(0.195, 0.01, 1.445),
    "elbow": V(0.272, 0.02, 1.170),
    "wrist": V(0.312, 0.00, 0.955),
    "knuckle": V(0.326, -0.005, 0.858),
    "hip": V(0.088, 0.00, 0.93),
    "knee": V(0.128, 0.015, 0.52),
    "ankle": V(0.152, 0.025, 0.09),
    "ball": V(0.160, -0.105, 0.03),
    "toe_tip": V(0.163, -0.185, 0.03),
}

# fingers: (name, y offset at knuckle, length, radius); thumb handled separately
FINGERS = [
    ("index", -0.033, 0.094, 0.0108),
    ("middle", -0.011, 0.102, 0.0112),
    ("ring", 0.011, 0.096, 0.0106),
    ("pinky", 0.031, 0.076, 0.0095),
]
PHALANX = (0.45, 0.31, 0.24)
FINGER_SPREAD = {"index": -0.11, "middle": -0.03, "ring": 0.04, "pinky": 0.12}


def finger_chain(side, name, y_off, length):
    """Return 4 joint points (base, mid1, mid2, tip) for one finger, slightly curled."""
    w, k = mirror(JL["wrist"], side), mirror(JL["knuckle"], side)
    hand_dir = (k - w).normalized()
    base = k + V(0, y_off, 0)
    curl_axis = V(-1 * side, 0, 0)   # curl toward the palm (palm faces inward)
    pts = [base]
    # relaxed fan: fingers splay slightly away from the middle finger
    d = (hand_dir + V(0, FINGER_SPREAD[name], 0)).normalized()
    for i, frac in enumerate(PHALANX):
        d = (d + curl_axis * 0.18 * (i + 1) * 0.5).normalized()
        pts.append(pts[-1] + d * (length * frac))
    return pts


def thumb_chain(side):
    w = mirror(JL["wrist"], side)
    base = w + V(-0.012 * side, -0.026, -0.025)
    d1 = V(-0.25 * side, -0.55, -0.80).normalized()
    d2 = V(-0.35 * side, -0.35, -0.87).normalized()
    p1 = base + d1 * 0.040
    p2 = p1 + d2 * 0.030
    p3 = p2 + d2 * 0.026
    return [base, p1, p2, p3]


# ---------------------------------------------------------------------------
# Armature
# ---------------------------------------------------------------------------
def build_armature(root_col):
    arm_data = bpy.data.armatures.new(RIG_NAME)
    arm_data.display_type = "OCTAHEDRAL"
    rig = bpy.data.objects.new(RIG_NAME, arm_data)
    root_col.objects.link(rig)
    rig.show_in_front = True

    view_layer = bpy.context.view_layer
    view_layer.update()
    for ob in view_layer.objects:
        if ob is not None:
            ob.select_set(False)
    view_layer.objects.active = rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    # Bone collections (Blender 4.0+) so animators can show/hide groups.
    groups = {}
    if hasattr(arm_data, "collections"):
        for g in ("Body", "Arms", "Fingers", "Legs"):
            groups[g] = arm_data.collections.new(g)

    def bone(name, head, tail, parent=None, connect=False, z_axis=V(0, -1, 0),
             group="Body"):
        """
        z_axis: world direction the bone's local Z should face (sets the roll).
        Rolls are chosen so that, on both sides, a POSITIVE local-X rotation is
        the natural bend: spine/neck/head bend forward, shoulders/hips swing
        forward, elbows flex, wrists flex toward the palm, fingers curl into
        the palm. Knees bend with NEGATIVE X.
        """
        b = eb.new(name)
        b.head, b.tail = head, tail
        b.align_roll(z_axis)
        if parent:
            b.parent = eb[parent]
            b.use_connect = connect
        if group in groups:
            groups[group].assign(b)
        return b

    FWD, UP = V(0, -1, 0), V(0, 0, 1)
    bone("root", V(0, 0, 0), V(0, 0.25, 0), z_axis=UP)
    bone("pelvis", J["pelvis"], J["spine1"], "root")
    bone("spine_01", J["spine1"], J["spine2"], "pelvis", True)
    bone("spine_02", J["spine2"], J["neck"], "spine_01", True)
    bone("neck", J["neck"], J["head"], "spine_02", True)
    bone("head", J["head"], J["head_top"], "neck", True)

    for side, sfx in ((1, ".L"), (-1, ".R")):
        m = lambda key: mirror(JL[key], side)
        palm = V(-side, 0, 0)                 # palms face the body
        bone("clavicle" + sfx, m("clav"), m("shoulder"), "spine_02", z_axis=UP, group="Arms")
        bone("upperarm" + sfx, m("shoulder"), m("elbow"), "clavicle" + sfx, True, group="Arms")
        bone("forearm" + sfx, m("elbow"), m("wrist"), "upperarm" + sfx, True, group="Arms")
        bone("hand" + sfx, m("wrist"), m("knuckle"), "forearm" + sfx, True,
             z_axis=palm, group="Arms")
        for fname, y_off, length, _r in FINGERS:
            pts = finger_chain(side, fname, y_off, length)
            parent = "hand" + sfx
            for i in range(3):
                n = f"{fname}_0{i + 1}{sfx}"
                bone(n, pts[i], pts[i + 1], parent, i > 0, z_axis=palm, group="Fingers")
                parent = n
        pts = thumb_chain(side)
        parent = "hand" + sfx
        thumb_z = V(-side, 0.6, 0).normalized()   # curls across the palm
        for i in range(3):
            n = f"thumb_0{i + 1}{sfx}"
            bone(n, pts[i], pts[i + 1], parent, i > 0, z_axis=thumb_z, group="Fingers")
            parent = n
        bone("thigh" + sfx, m("hip"), m("knee"), "pelvis", group="Legs")
        bone("shin" + sfx, m("knee"), m("ankle"), "thigh" + sfx, True, group="Legs")
        bone("foot" + sfx, m("ankle"), m("ball"), "shin" + sfx, True, z_axis=UP, group="Legs")
        bone("toe" + sfx, m("ball"), m("toe_tip"), "foot" + sfx, True, z_axis=UP, group="Legs")

    bpy.ops.object.mode_set(mode="OBJECT")
    setup_pose_controls(rig)
    return rig


def setup_pose_controls(rig):
    """
    Euler XYZ on every bone (easy to key from scripts: curl = X).
    Finger joints get Limit Rotation constraints and locked axes so they can
    only bend the way real fingers do.
    """
    rad = math.radians
    for pb in rig.pose.bones:
        pb.rotation_mode = "XYZ"
        n = pb.name
        is_finger = any(n.startswith(f) for f in ("index", "middle", "ring", "pinky"))
        is_thumb = n.startswith("thumb")
        if not (is_finger or is_thumb):
            continue
        base = n.split(".")[0].endswith("_01")
        lim = pb.constraints.new("LIMIT_ROTATION")
        lim.owner_space = "LOCAL"
        lim.use_limit_x = lim.use_limit_y = lim.use_limit_z = True
        if hasattr(lim, "use_transform_limit"):
            lim.use_transform_limit = True     # gizmo respects the limits
        lim.min_x, lim.max_x = rad(-15), rad(100 if not is_thumb else 70)
        lim.min_y = lim.max_y = 0.0            # no twisting
        if base:                               # knuckle can spread sideways
            lim.min_z, lim.max_z = rad(-25), rad(25)
            if is_thumb:
                lim.min_z, lim.max_z = rad(-45), rad(45)
        else:                                  # middle/tip joints: hinge only
            lim.min_z = lim.max_z = 0.0
            pb.lock_rotation[2] = True
        pb.lock_rotation[1] = True


# ---------------------------------------------------------------------------
# Head: helmet mesh from measured cross-sections + painted seam network
# ---------------------------------------------------------------------------
# All values are world meters (character faces -Y). Shape and seam layout follow
# the helmet wireframes (front / side / back / top / 3/4), scaled so the head
# runs from the chin (1.583) to the crown (1.80).
HEAD_HALF = 16                    # segments per half ring (front center -> back center)

# Cranium sections: z, front y, back y, half width. Seen from above the skull is
# widest ~55% of the way back from the face (longer front half, fuller back).
HEAD_SKULL = [
    (1.656, -0.133, 0.029, 0.063), (1.665, -0.133, 0.032, 0.067),
    (1.680, -0.134, 0.037, 0.0685), (1.692, -0.137, 0.041, 0.0687),
    (1.703, -0.142, 0.043, 0.0687), (1.712, -0.143, 0.044, 0.0687),
    (1.725, -0.141, 0.044, 0.0680), (1.739, -0.135, 0.041, 0.0670),
    (1.749, -0.131, 0.037, 0.0655), (1.759, -0.124, 0.032, 0.0620),
    (1.770, -0.116, 0.026, 0.0575), (1.780, -0.103, 0.016, 0.0505),
    (1.788, -0.089, 0.006, 0.0400), (1.794, -0.076, -0.007, 0.0285),
    (1.798, -0.060, -0.022, 0.0140),
]
HEAD_SKULL_WIDEST = 0.55          # widest point, as a fraction from front to back
HEAD_BACK_SQ = 2.3                # back half slightly fuller than an ellipse

# Face / jaw by height: face plate front (center), face plate edge x and y,
# and the front-view head width (cheek guard outer corner).
# Side profile: the face slopes smoothly back from the brow (1.712) to a flat
# plate (-0.132) and rounds under at the chin.
HEAD_FACE_Y = [(1.583, -0.117), (1.587, -0.126), (1.592, -0.130), (1.602, -0.131),
               (1.640, -0.132), (1.674, -0.132), (1.684, -0.134), (1.694, -0.138),
               (1.704, -0.142)]
# Face plate edge: brow corner (x 0.0405 @ 1.709) -> mask corner (0.050 @ 1.673)
# -> chin corner (0.020 @ 1.598).
HEAD_CHEEK_X = [(1.583, 0.0135), (1.598, 0.020), (1.673, 0.050), (1.690, 0.046),
                (1.704, 0.041)]
HEAD_CHEEK_Y = [(1.583, -0.115), (1.598, -0.125), (1.673, -0.110), (1.704, -0.132)]
HEAD_WIDTH_X = [(1.583, 0.015), (1.586, 0.0185), (1.5915, 0.027), (1.597, 0.0335),
                (1.6025, 0.039), (1.608, 0.044), (1.6135, 0.049), (1.619, 0.052),
                (1.6244, 0.0546), (1.635, 0.0575), (1.646, 0.060), (1.652, 0.061),
                (1.656, 0.0637), (1.665, 0.067), (1.680, 0.068), (1.704, 0.068)]
# Back edge of the cheek guard (side view): jawline from the chin up to the jaw
# corner (1.618), then a short, slightly sloped edge up to the ear.
HEAD_JAW_Y = [(1.583, -0.116), (1.592, -0.101), (1.602, -0.083), (1.613, -0.065),
              (1.618, -0.059), (1.633, -0.055), (1.651, -0.047)]
HEAD_SKULL_BOTTOM = 1.656         # below this the ring's back is the jaw underside
HEAD_JAW_CORNER = 1.618
HEAD_FACE_Z = [1.583, 1.587, 1.592, 1.598, 1.605, 1.612, 1.618, 1.628, 1.640, 1.651,
               1.656, 1.665, 1.673, 1.684, 1.694, 1.704]


def interp(table, z, col=1):
    if z <= table[0][0]:
        return table[0][col]
    for r0, r1 in zip(table[:-1], table[1:]):
        if z <= r1[0]:
            f = (z - r0[0]) / (r1[0] - r0[0])
            return r0[col] + (r1[col] - r0[col]) * f
    return table[-1][col]


def jaw_y(z):
    return interp(HEAD_JAW_Y, z)


def skull_width(z):
    return interp(HEAD_SKULL, z, 3)


def skull_point(z, i):
    """Cranium section: ellipse front half, slightly fuller back half."""
    yf, yb, w = (interp(HEAD_SKULL, z, c) for c in (1, 2, 3))
    yc = yf + HEAD_SKULL_WIDEST * (yb - yf)
    a = math.pi * i / HEAD_HALF
    s, c = math.sin(a), math.cos(a)
    if c >= 0:                                       # front half
        return (w * s, yc - (yc - yf) * c)
    e = 2.0 / HEAD_BACK_SQ
    return (w * abs(s) ** e, yc + (yb - yc) * abs(c) ** e)


def head_half_ring(z):
    """17 (x, y) points from front center (i=0) to back center (i=16), +X side."""
    if z >= 1.712:
        return [skull_point(z, i) for i in range(HEAD_HALF + 1)]
    lerp = lambda p, q, f: (p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f)
    yf = interp(HEAD_FACE_Y, z)
    xc, yc = interp(HEAD_CHEEK_X, z), interp(HEAD_CHEEK_Y, z)
    xs = interp(HEAD_WIDTH_X, z)
    skull = z >= HEAD_SKULL_BOTTOM
    yj = -0.030 if skull else jaw_y(z)
    k0 = (0.0, yf)                                  # face plate front center
    k2 = (xc * 0.5, yf + 0.22 * (yc - yf))          # soft front (no center ridge)
    k4 = (xc, yc)                                   # face plate edge (crease)
    k7 = (xs, yc + 0.45 * (yj - yc))                # cheek guard outer corner
    pts = [k0, lerp(k0, k2, 0.5), k2, lerp(k2, k4, 0.5), k4,
           lerp(k4, k7, 1 / 3), lerp(k4, k7, 2 / 3), k7]
    if skull:
        pts += [skull_point(z, i) for i in range(8, HEAD_HALF + 1)]
    else:
        k10 = (0.93 * xs, yj)                       # sharp jaw edge
        k16 = (0.0, yj + 0.004)                     # jaw underside, center
        pts += [lerp(k7, k10, 1 / 3), lerp(k7, k10, 2 / 3), k10]
        pts += [lerp(k10, k16, (i - 10) / 6) for i in range(11, HEAD_HALF + 1)]
    return pts


# Seam network (wireframe panel layout). Guide points are cast onto the head:
#   ("F", x, z) from the front, ("B", x, z) from the back, ("T", x, y) from above,
#   ("S", y, z[, side]) from the side (side overrides the mirroring sign).
# Sided lines are mirrored to both sides; lines share end points so the network
# is connected.
_CROWN = [(-0.035, 1.703), (-0.035, 1.730), (-0.034, 1.750), (-0.033, 1.770),
          (-0.032, 1.785)]                    # crown band, ear top -> near the top
HEAD_LINES_SIDED = [
    # top panel edges: brow corner -> up the forehead -> over the top -> down the
    # back to the bottom edge of the helmet (about +-5 cm from the center)
    [("F", 0.0405, 1.709), ("F", 0.043, 1.730), ("F", 0.046, 1.750), ("F", 0.048, 1.768),
     ("T", 0.051, -0.065), ("T", 0.051, -0.035), ("T", 0.050, -0.005),
     ("B", 0.049, 1.760), ("B", 0.047, 1.735), ("B", 0.046, 1.716), ("B", 0.044, 1.690),
     ("B", 0.042, 1.664)],
    # face plate edge: brow corner -> mask corner -> down to the chin corner
    [("F", 0.0405, 1.709), ("F", 0.050, 1.673), ("F", 0.020, 1.598)],
    # chin plate sides: chin corner -> bottom edge
    [("F", 0.020, 1.598), ("F", 0.0175, 1.586)],
    # temple seam: mask corner -> back to the front of the ear
    [("F", 0.050, 1.673), ("S", -0.095, 1.676), ("S", -0.072, 1.679), ("S", -0.050, 1.681)],
]
HEAD_LINES_CENTER = [
    [("F", -0.0405, 1.709), ("F", 0.0, 1.709), ("F", 0.0405, 1.709)],     # brow line
    [("F", -0.020, 1.598), ("F", 0.020, 1.598)],                          # chin plate
    [("B", -0.046, 1.716), ("B", 0.0, 1.718), ("B", 0.046, 1.716)],       # back panel
    # crown band: ear top -> over the top of the head -> other ear top
    [("S", y, z, 1) for y, z in _CROWN]
    + [("T", 0.030, -0.032), ("T", 0.0, -0.032), ("T", -0.030, -0.032)]
    + [("S", y, z, -1) for y, z in reversed(_CROWN)],
]


def paint_surface_lines(bm, lines, slot, step=0.003, tol=None):
    """
    Cast the guide points onto the head mesh in `bm` (vertices relative to the
    head joint), resample every `step` m along the surface and add one
    continuous ink bead per line.
    """
    from mathutils.bvhtree import BVHTree
    bm.normal_update()
    bvh = BVHTree.FromBMesh(bm)
    o = HEAD_DESIGN                       # head tables are in design space

    def cast(spec, sx):
        kind, a, b = spec[:3]
        if kind == "F":                       # (x, z) from the front
            hit = bvh.ray_cast(V(a * sx, -0.5, b) - o, V(0, 1, 0))
        elif kind == "S":                     # (y, z[, side]) from the side
            s = spec[3] if len(spec) > 3 else sx
            hit = bvh.ray_cast(V(0.5 * s, a, b) - o, V(-s, 0, 0))
        elif kind == "T":                     # (x, y) from above
            hit = bvh.ray_cast(V(a * sx, b, 2.5) - o, V(0, 0, -1))
        else:                                 # "B": (x, z) from the back
            hit = bvh.ray_cast(V(a * sx, 0.5, b) - o, V(0, -1, 0))
        return hit[0]

    for specs, sx in lines:
        guide = [p for p in (cast(s, sx) for s in specs) if p is not None]
        surface_bead(bm, bvh, guide, slot, step, tol)


def simplify_polyline(pts, tol):
    """Douglas-Peucker on (point, normal) samples: keeps a sample only where the
    path bends more than `tol` (m) or the surface normal turns more than ~8 deg."""
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        i, j = stack.pop()
        if j - i < 2:
            continue
        a, b = pts[i][0], pts[j][0]
        ab = b - a
        L2 = max(ab.length_squared, 1e-12)
        worst, wk = -1.0, -1
        for k in range(i + 1, j):
            p = pts[k][0]
            t = min(1.0, max(0.0, (p - a).dot(ab) / L2))
            d = (p - (a + ab * t)).length
            if pts[k][1].dot(pts[i][1]) < 0.99 or pts[k][1].dot(pts[j][1]) < 0.99:
                d = max(d, tol * 1.01)
            if d > worst:
                worst, wk = d, k
        if worst > tol:
            keep[wk] = True
            stack += [(i, wk), (wk, j)]
    return [p for p, k in zip(pts, keep) if k]


def surface_bead(bm, bvh, guide, slot, step=0.003, tol=None):
    """One continuous ink bead through `guide` points (mesh-local), kept on the
    surface of `bvh` by resampling every `step` m and snapping to the nearest point.
    tol: drop samples where the line runs straight on the surface (fewer vertices,
    same look); None keeps every sample."""
    if len(guide) < 2:
        return
    pts = []
    for p, q in zip(guide[:-1], guide[1:]):
        n = max(1, int(math.ceil((q - p).length / step)))
        for k in range(n):
            loc, nrm, _i, _d = bvh.find_nearest(p.lerp(q, k / n))
            pts.append((loc, nrm))
    loc, nrm, _i, _d = bvh.find_nearest(guide[-1])
    pts.append((loc, nrm))
    if tol is not None and len(pts) > 2:
        pts = simplify_polyline(pts, tol)
    # smooth the facet normals a little so the strip does not twist
    nrms = [(pts[max(k - 1, 0)][1] + pts[k][1] * 2 + pts[min(k + 1, len(pts) - 1)][1])
            .normalized() for k in range(len(pts))]
    path = []
    for k, (p, _n) in enumerate(pts):
        t = (pts[min(k + 1, len(pts) - 1)][0] - pts[max(k - 1, 0)][0])
        if t.length < 1e-9:
            continue
        t.normalize()
        if k == 0:                         # overlap the line it joins
            p = p - t * (INK_WIDTH * 0.5)
        elif k == len(pts) - 1:
            p = p + t * (INK_WIDTH * 0.5)
        path.append((p, nrms[k], t))
    add_ink_bead(bm, path, slot)


def cc_smooth(bm, levels=1, creases=()):
    """Catmull-Clark subdivide `bm` in place (evaluated through a temporary
    Subdivision Surface modifier), for smooth head / ear / neck surfaces.
    creases: (vert index, vert index, weight) edges that stay sharp (indices as
    in bm.verts after index_update). Open boundaries keep their corners."""
    me = bpy.data.meshes.new("_cc_tmp")
    bm.to_mesh(me)
    if creases:
        attr = me.attributes.get("crease_edge") or \
            me.attributes.new("crease_edge", "FLOAT", "EDGE")
        lookup = {tuple(sorted(e.vertices)): e.index for e in me.edges}
        vals = [0.0] * len(me.edges)
        for a, b, w in creases:
            i = lookup.get(tuple(sorted((a, b))))
            if i is not None:
                vals[i] = w
        attr.data.foreach_set("value", vals)
    ob = bpy.data.objects.new("_cc_tmp", me)
    bpy.context.scene.collection.objects.link(ob)
    try:
        mod = ob.modifiers.new("cc", "SUBSURF")
        mod.levels = mod.render_levels = levels
        mod.boundary_smooth = "PRESERVE_CORNERS"
        ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
        smooth = bpy.data.meshes.new_from_object(ev)
        bm.clear()
        bm.from_mesh(smooth)
        bpy.data.meshes.remove(smooth)
    finally:
        bpy.data.objects.remove(ob)
        bpy.data.meshes.remove(me)
    bm.normal_update()


HEAD_CREASE = (0.9, 1.0)          # face plate edge, jaw edge (kept crisp when smoothing)
# Ink beads on the head, ears, neck and deltoids: sampled every LOD_INK_STEP on the
# surface, then only kept where the line bends more than LOD_INK_TOL (the bead
# stands 2.2 mm proud, so a 0.25 mm chord is invisible).
LOD_INK_STEP = 0.003
LOD_INK_TOL = 0.00025
# Hidden inner wall of the thin shells (neck piece, deltoids): only a band this
# wide along the open edges is kept (the rest is inside the body / arm).
LOD_INNER_KEEP = 0.02


def open_edge_points(bm):
    """Positions of the vertices on the open (boundary) edges of a skin."""
    return [v.co.copy() for v in bm.verts if any(e.is_boundary for e in v.link_edges)]


def trim_inner_shell(bm, n_outer, edge_pts, keep=None):
    """After bmesh.ops.solidify (outer skin = the first n_outer vertices): delete
    the inner wall except a band `keep` wide along the open edges. The inner
    wall sits inside the body / arm and is never seen; the band keeps the shell
    thickness visible where you can look in past the open edges."""
    from mathutils.kdtree import KDTree
    keep = LOD_INNER_KEEP if keep is None else keep
    if not edge_pts:
        return
    kd = KDTree(len(edge_pts))
    for i, p in enumerate(edge_pts):
        kd.insert(p, i)
    kd.balance()
    bm.verts.ensure_lookup_table()
    far = {v.index for v in bm.verts if v.index >= n_outer and kd.find(v.co)[2] > keep}
    dead = [f for f in bm.faces if all(v.index in far for v in f.verts)]
    bmesh.ops.delete(bm, geom=dead, context="FACES_ONLY")
    loose_e = [e for e in bm.edges if not e.link_faces]
    bmesh.ops.delete(bm, geom=loose_e, context="EDGES")
    loose_v = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose_v, context="VERTS")
    bm.verts.index_update()
    # inner vertices well inside the kept band (their outline hull looks as it did
    # with the full inner wall; the hull is left off near the cut)
    return [v.index for v in bm.verts if v.index >= n_outer and kd.find(v.co)[2] < keep - 0.008]


def set_hull_verts(me, verts):
    """Vertices that grow the outline hull (default: the first body_verts)."""
    attr = me.attributes.get("hull_weight") or me.attributes.new("hull_weight", "FLOAT", "POINT")
    vals = [0.0] * len(me.vertices)
    for i in verts:
        vals[i] = 1.0
    attr.data.foreach_set("value", vals)


def bevel_body_only(me, n_solid):
    """Mark the edges the angle-limited Bevel would pick (face angle over the
    limit) but only among the first n_solid vertices, so the painted ink beads
    after them are not bevelled (they tripled the evaluated vertex count for no
    visible change). finish_parts then bevels by weight on this mesh."""
    bm = bmesh.new()
    bm.from_mesh(me)
    limit = math.radians(SMOOTH_ANGLE + 5)
    vals = [0.0] * len(bm.edges)
    for e in bm.edges:
        if e.verts[0].index < n_solid and e.verts[1].index < n_solid and \
                len(e.link_faces) == 2 and e.calc_face_angle(0.0) > limit:
            vals[e.index] = 1.0
    bm.free()
    attr = me.attributes.get("bevel_weight_edge") or \
        me.attributes.new("bevel_weight_edge", "FLOAT", "EDGE")
    attr.data.foreach_set("value", vals)
    me["bevel_by_weight"] = 1


def build_head(B, mat):
    origin = HEAD_DESIGN                  # vertices from design-space tables
    zs = HEAD_FACE_Z + [r[0] for r in HEAD_SKULL if r[0] >= 1.712]
    bm = bmesh.new()
    rings = []
    for z in zs:
        half = head_half_ring(z)
        full = half + [(-x, y) for x, y in reversed(half[1:-1])]
        rings.append([bm.verts.new(V(x, y, z) - origin) for x, y in full])
    n = len(rings[0])
    for r0, r1 in zip(rings[:-1], rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
    bm.faces.new(list(reversed(rings[0])))          # chin
    bm.faces.new(rings[-1])                          # crown
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    # Smooth the shell (one Catmull-Clark level) but keep the face plate edge
    # and the jaw edge creased, so the planar mask still reads.
    bm.verts.index_update()
    creases = []
    for k in range(len(rings) - 1):
        cols = []
        if zs[k + 1] < 1.712:
            cols += [(4, HEAD_CREASE[0]), (n - 4, HEAD_CREASE[0])]
        if zs[k + 1] < HEAD_SKULL_BOTTOM:
            cols += [(10, HEAD_CREASE[1]), (n - 10, HEAD_CREASE[1])]
        creases += [(rings[k][i].index, rings[k + 1][i].index, w) for i, w in cols]
    # Jaw edge (column i=10 on the jaw rings): chin -> jaw corner -> up to the ear.
    # It sits right against the neck, where the outline hull is hidden, so ink it.
    jaw = [[r[i].co.copy() for z, r in zip(zs, rings) if z < HEAD_SKULL_BOTTOM]
           for i in (10, n - 10)]
    cc_smooth(bm, creases=creases)
    body_verts = len(bm.verts)
    bvh = BVHTree.FromBMesh(bm)

    lines = [(l, sx) for l in HEAD_LINES_SIDED for sx in (1, -1)]
    lines += [(l, 1) for l in HEAD_LINES_CENTER]
    paint_surface_lines(bm, lines, slot=1, step=LOD_INK_STEP, tol=LOD_INK_TOL)
    for guide in jaw:
        surface_bead(bm, bvh, guide, slot=1, step=LOD_INK_STEP, tol=LOD_INK_TOL)

    me = bpy.data.meshes.new("Head_Shell")
    bm.to_mesh(me)
    bm.free()
    me["body_verts"] = body_verts
    me.shade_smooth()
    if hasattr(me, "set_sharp_from_angle"):
        me.set_sharp_from_angle(angle=math.radians(SMOOTH_ANGLE))
    bevel_body_only(me, body_verts)
    # Renders draw only the painted seams on the head (Line Art just uses it to
    # hide lines behind it), so the viewport and renders match.
    # 5 mm outline: thin enough that the brow / eye-plane notch stays readable
    return B.add_mesh("Head_Shell", "head", me, mat, J["head"].copy(), outline=0.005,
                      ink="OCCLUSION_ONLY")


# Ear plate, traced from the side wireframe: a trapezoid (flat top, near-vertical
# front edge, back edge leaning forward, bottom sloping down to the front along
# the jaw) with a smaller rounded face and a bevel that is widest at the lower
# front corner. (y, z) world points, corners in order top-back, top-front,
# bottom-front, bottom-back.
EAR_OUTER = [(-0.004, 1.702), (-0.047, 1.703), (-0.052, 1.6466), (-0.014, 1.6587)]
EAR_FACE = [(-0.016, 1.696), (-0.039, 1.694), (-0.043, 1.6606), (-0.0207, 1.6631)]
EAR_Y_MID, EAR_Z_MID = -0.028, 1.675
EAR_FACE_X = 0.081               # outer face distance from the center line at the middle
EAR_TILT = 0.143                 # dx/dz: top leans out ~8 deg (front / back views)
EAR_YAW = 0.087                  # dx/dy: face turned ~5 deg toward the back
EAR_DEPTH = (-0.026, -0.006, 0.0)   # base (in the skull), rim, face - along x
EAR_RADIUS = (0.007, 0.005)         # corner fillet radius: outer outline, face


def rounded_outline(corners, n=40, radius=0.006, k=6):
    """Closed polyline through 4 corners with filleted corners (quadratic arcs of
    `radius`), resampled to n points by arc length from the first corner."""
    c = [V(0.0, y, z) for y, z in corners]
    pts = []
    for i, p in enumerate(c):
        a, b = c[i - 1], c[(i + 1) % len(c)]
        r = min(radius, (a - p).length * 0.45, (b - p).length * 0.45)
        s, e = p + (a - p).normalized() * r, p + (b - p).normalized() * r
        for j in range(k + 1):
            t = j / k
            pts.append(s * (1 - t) ** 2 + p * (2 * (1 - t) * t) + e * t * t)
    seg = [(pts[i] - pts[i - 1]).length for i in range(1, len(pts))] + [(pts[0] - pts[-1]).length]
    total, out, acc, k = sum(seg), [], 0.0, 0
    for j in range(n):
        target = total * j / n
        while acc + seg[k] < target:
            acc += seg[k]
            k += 1
        f = (target - acc) / seg[k]
        out.append(pts[k].lerp(pts[(k + 1) % len(pts)], f))
    return [(p.y, p.z) for p in out]


def build_ear(B, mat, side, sfx):
    origin = HEAD_DESIGN                  # vertices from design-space tables
    n = 40
    outer = rounded_outline(EAR_OUTER, n, EAR_RADIUS[0])
    face = rounded_outline(EAR_FACE, n, EAR_RADIUS[1])
    bm = bmesh.new()

    def ring(outline, depth):
        def x(y, z):                         # tilted (top out) and turned to the back
            return (EAR_FACE_X + (z - EAR_Z_MID) * EAR_TILT
                    - (y - EAR_Y_MID) * EAR_YAW + depth)
        return [bm.verts.new(V(side * x(y, z), y, z) - origin) for y, z in outline]

    base, rim, top = ring(outer, EAR_DEPTH[0]), ring(outer, EAR_DEPTH[1]), ring(face, EAR_DEPTH[2])
    for r0, r1 in ((base, rim), (rim, top)):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
    bm.faces.new(top)
    bm.faces.new(list(reversed(base)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    rim_pts = [v.co.copy() for v in rim]
    cc_smooth(bm)                                # smooth, rounded plate
    body_verts = len(bm.verts)
    bvh = BVHTree.FromBMesh(bm)
    # painted outer rim only (closed loop), snapped onto the smoothed plate
    surface_bead(bm, bvh, rim_pts + rim_pts[:2], slot=1, step=LOD_INK_STEP, tol=LOD_INK_TOL)
    me = bpy.data.meshes.new("Head_Ear" + sfx)
    bm.to_mesh(me)
    bm.free()
    me["body_verts"] = body_verts
    me.shade_smooth()
    if hasattr(me, "set_sharp_from_angle"):
        me.set_sharp_from_angle(angle=math.radians(SMOOTH_ANGLE))
    bevel_body_only(me, body_verts)
    return B.add_mesh("Head_Ear" + sfx, "head", me, mat, J["head"].copy(), outline=0.004,
                      ink="OCCLUSION_ONLY")


# ---------------------------------------------------------------------------
# Neck yoke: traced from the user's yoke wireframe (front / back / side / 3/4).
# One red shell: a neck tube with a tilted top (hidden in the head) flaring into
# wings over the shoulders, a V-shaped bib down the front and a rounded cape
# down the back. Open, hollow wing ends; white plates sit over the lower parts.
# ---------------------------------------------------------------------------
YOKE_TIP_X = 0.147               # wing tips (tuck under the deltoid caps)
YOKE_THICK = 0.007               # shell thickness (shows at the open wing ends)
# Shoulder line (front view top edge): z by |x|. Behind the neck (|x| < ~0.045,
# hidden by the tube) it rises so the back of the neck can sweep down into the
# upper back; beside the neck it drops to a low, gentle trapezius slope (~23 deg)
# so the neck sides show as columns below the jaw corners.
YOKE_RIDGE_Z = [(0.0, 1.625), (0.020, 1.622), (0.035, 1.605), (0.045, 1.580),
                (0.055, 1.556), (0.065, 1.547), (0.080, 1.539), (0.100, 1.530),
                (0.120, 1.521), (0.135, 1.514), (0.142, 1.511), (0.147, 1.507)]
# Lower edges by |x|: the bib is a V down to a point, the cape a half circle.
# Both end under the torso plate (its top edge), inside the torso core.
YOKE_BIB_Z = [(0.0, 1.400), (0.040, 1.410), (0.080, 1.432), (0.103, 1.455),
              (0.124, 1.472), (0.147, 1.484)]
YOKE_CAPE_Z = [(0.0, 1.425), (0.040, 1.428), (0.080, 1.436), (0.109, 1.446),
               (0.129, 1.458), (0.147, 1.478)]
# Bib front and cape back at the center line (y by z), from the side view.
# Seen from above the bib is a V (a prow with a center crease): it angles back
# by FRONT_WRAP * |x|. The cape curves forward by BACK_WRAP * x^2. Back of the
# neck (reference side view): starts under the skull ~2 cm in front of the
# helmet's back edge, drops near vertical for ~5 cm, then sweeps back in a
# concave curve into the upper back.
YOKE_FRONT_Y = [(1.345, -0.119), (1.386, -0.107), (1.432, -0.092), (1.473, -0.074),
                (1.505, -0.065), (1.600, -0.062)]
YOKE_BACK_Y = [(1.343, 0.110), (1.386, 0.118), (1.432, 0.124), (1.478, 0.112),
               (1.490, 0.104), (1.505, 0.0911), (1.5175, 0.0741), (1.5275, 0.0576),
               (1.5375, 0.0426), (1.5475, 0.0306), (1.5625, 0.019), (1.5775, 0.014),
               (1.600, 0.012), (1.625, 0.011)]
YOKE_FRONT_WRAP, YOKE_BACK_WRAP = 0.38, 1.5
# Neck tube by z: front y, back y, half width (x). It leans toward the chin:
# the throat attaches just behind the chin and curves in (concave) - steep
# under the jaw, near vertical at the base. The back runs up under the skull.
YOKE_TUBE = [(1.450, -0.062, 0.066, 0.054), (1.490, -0.065, 0.057, 0.053),
             (1.515, -0.071, 0.045, 0.052), (1.545, -0.084, 0.025, 0.050),
             (1.560, -0.095, 0.017, 0.049), (1.575, -0.108, 0.0131, 0.048),
             (1.600, -0.112, 0.011, 0.047), (1.625, -0.112, 0.010, 0.046),
             (1.660, -0.112, 0.008, 0.045)]


def yoke_neck_shift(z):
    """Above the bib the neck follows the head back by HEAD_BACK (ramping in
    over z 1.49 -> 1.56); the YOKE_TUBE / FRONT_Y / BACK_Y tables are unshifted."""
    return HEAD_BACK * min(1.0, max(0.0, (z - 1.49) / 0.07))


# Tilted top rim, kept inside the head: 1.582 under the chin, 1.631 at the
# sides (above the jaw edge, behind the ears), 1.640 in the skull at the back.
YOKE_TOP_Z, YOKE_TOP_TILT, YOKE_TOP_SIDE = 1.611, 0.029, 0.020
YOKE_FLARE = 1.10                # tube radius where it flares into the wings
# Tendon creases on the front of the tube: angle from the front center by z
# (they converge toward the notch at the base). The throat between is recessed.
YOKE_TENDON = [(1.47, 10.0), (1.53, 18.0), (1.58, 26.0), (1.63, 30.0)]
YOKE_TENDON_DENT = 0.035
# Muscle lines as (plan angle from the front in deg, z) on the neck tube:
# sternocleidomastoid from under the ear to the notch, and the trapezius front
# edge from the back of the skull, continuing along the shoulder top (x, y).
YOKE_SCM = [(100.0, 1.618), (85.0, 1.595), (62.0, 1.565), (42.0, 1.535), (25.0, 1.505)]
YOKE_TRAP = [(150.0, 1.625), (135.0, 1.600), (118.0, 1.575), (102.0, 1.556)]
YOKE_TRAP_TOP = [(0.072, 0.000), (0.097, 0.003), (0.122, 0.006)]
# Chevron (collar line) across the top of the bib, (x, z) seen from the front.
YOKE_CHEVRON = [(-0.100, 1.490), (-0.050, 1.481), (0.0, 1.472), (0.050, 1.481),
                (0.100, 1.490)]
# (was 16, 14, 18 and 10, 14 rows: ~2.2x the vertices for a <=1 px difference in renders)
YOKE_COLS = (11, 9, 12)          # boundary columns per half: bib edge, wing end, cape edge
YOKE_TUBE_ROWS, YOKE_DRAPE_ROWS = 7, 10
YOKE_RELAX = 4                   # Laplacian relax passes on the skin before smoothing


def resample_polyline(pts, n):
    seg = [math.dist(p, q) for p, q in zip(pts[:-1], pts[1:])]
    total = sum(seg)
    out, acc, k = [], 0.0, 0
    for j in range(n):
        target = total * j / (n - 1)
        while k < len(seg) - 1 and acc + seg[k] < target:
            acc += seg[k]
            k += 1
        f = 0.0 if seg[k] < 1e-12 else min(1.0, (target - acc) / seg[k])
        p, q = pts[k], pts[k + 1]
        out.append((p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f))
    return out


def yoke_arch(x, n=64):
    """Side-plane section of the mantle at x: (y, z) from the bib's lower edge,
    up the front, over the shoulder and down the back to the cape edge."""
    ax = abs(x)
    zt = interp(YOKE_RIDGE_Z, ax)
    zf, zk = interp(YOKE_BIB_Z, ax), interp(YOKE_CAPE_Z, ax)
    yf = lambda z: interp(YOKE_FRONT_Y, z) + YOKE_FRONT_WRAP * ax + yoke_neck_shift(z)
    yb = lambda z: interp(YOKE_BACK_Y, z) - YOKE_BACK_WRAP * x * x + yoke_neck_shift(z)
    # Rounded shoulder corners; small at the center line, where the back of the
    # neck sweeps straight into the back (no hump behind the neck).
    ramp = lambda a, b: min(1.0, max(0.0, (ax - a) / (b - a)))
    rf = min(0.008 + 0.017 * ramp(0.0, 0.05), 0.7 * (zt - zf))
    rb = min(0.008 + 0.027 * ramp(0.01, 0.06), 0.7 * (zt - zk))
    pts = []
    for k in range(11):                                   # front face, upward
        z = zf + (zt - rf - zf) * k / 10
        pts.append((yf(z), z))
    cyf, cyb = pts[-1][0] + rf, yb(zt - rb) - rb
    for k in range(1, 7):                                 # front corner
        a = math.pi / 2 * k / 6
        pts.append((cyf - rf * math.cos(a), zt - rf + rf * math.sin(a)))
    for k in range(1, 6):                                 # shoulder top
        pts.append((cyf + (cyb - cyf) * k / 6, zt))
    for k in range(7):                                    # back corner
        a = math.pi / 2 * k / 6
        pts.append((cyb + rb * math.sin(a), zt - rb + rb * math.cos(a)))
    for k in range(1, 11):                                # back face, downward
        z = zt - rb - (zt - rb - zk) * k / 10
        pts.append((yb(z), z))
    return resample_polyline(pts, n)


def yoke_point(x, u):
    """World point on the mantle: x across, u = 0 (bib edge) .. 1 (cape edge)."""
    arch = yoke_arch(x)
    f = min(max(u, 0.0), 1.0) * (len(arch) - 1)
    i = min(int(f), len(arch) - 2)
    f -= i
    (y0, z0), (y1, z1) = arch[i], arch[i + 1]
    return V(x, y0 + (y1 - y0) * f, z0 + (z1 - z0) * f)


def yoke_tube_point(phi, z, scale=1.0, dent=1.0):
    """Neck tube section at height z; phi = plan angle from the front center."""
    yf, yb, rx = (interp(YOKE_TUBE, z, c) for c in (1, 2, 3))
    yc, ry = (yf + yb) / 2, (yb - yf) / 2
    k = scale
    pc = math.radians(interp(YOKE_TENDON, z))
    a = abs((phi + math.pi) % (2 * math.pi) - math.pi)
    if a < pc:                                            # recessed throat
        k *= 1 - YOKE_TENDON_DENT * dent * (1 - a / pc)
    return V(rx * k * math.sin(phi), yc - ry * k * math.cos(phi) + yoke_neck_shift(z), z)


def yoke_tube_center(z):
    return (interp(YOKE_TUBE, z, 1) + interp(YOKE_TUBE, z, 2)) / 2


def yoke_footprint(phi):
    """(x, u) on the mantle where the flared tube base sits, at plan angle phi.
    The tube leans, so the meeting height is found by iterating."""
    z, hist = 1.52, []
    for _ in range(6):
        p = yoke_tube_point(phi, z, YOKE_FLARE, dent=0.0)
        lo, hi = 0.0, 1.0
        for _ in range(40):                 # y grows monotonically with u
            mid = (lo + hi) / 2
            if yoke_point(p.x, mid).y < p.y:
                lo = mid
            else:
                hi = mid
        u = (lo + hi) / 2
        hist.append((p.x, u))
        z = yoke_point(p.x, u).z
    (x0, u0), (x1, u1) = hist[-2], hist[-1]
    return (x0 + x1) / 2, (u0 + u1) / 2


def yoke_boundary():
    """Outer edge loop in (x, u), starting at the bib point and going toward +X:
    bib edge -> open wing end -> cape edge -> other wing end -> bib edge."""
    nf, nt, nb = YOKE_COLS
    X = YOKE_TIP_X
    loop = [(X * k / nf, 0.0) for k in range(nf)]
    loop += [(X, k / nt) for k in range(nt)]
    loop += [(X * (1 - k / nb), 1.0) for k in range(nb)]
    loop += [(-X * k / nb, 1.0) for k in range(nb)]
    loop += [(-X, 1 - k / nt) for k in range(nt)]
    loop += [(-X * (1 - k / nf), 0.0) for k in range(nf)]
    return loop


def build_yoke(B, mat):
    origin = J["neck"]
    yc0 = yoke_tube_center(1.52)
    cols = []
    for x1, u1 in yoke_boundary():
        b = yoke_point(x1, u1)
        phi = math.atan2(b.x, -(b.y - yc0))
        x0, u0 = yoke_footprint(phi)
        foot = yoke_point(x0, u0)
        col = []
        z_top = (YOKE_TOP_Z - YOKE_TOP_TILT * math.cos(phi)
                 + YOKE_TOP_SIDE * math.sin(phi) ** 2)
        for k in range(YOKE_TUBE_ROWS):                   # tube: top rim -> flare
            t = k / YOKE_TUBE_ROWS
            z = z_top + (foot.z - z_top) * t
            s = 1 + (YOKE_FLARE - 1) * max(0.0, (t - 0.5) / 0.5) ** 2
            p = yoke_tube_point(phi, z, s, dent=1 - t)
            col.append(p.lerp(foot, max(0.0, (t - 0.7) / 0.3) ** 2))
        for k in range(YOKE_DRAPE_ROWS + 1):              # mantle: flare -> edge
            s = k / YOKE_DRAPE_ROWS
            col.append(yoke_point(x0 + (x1 - x0) * s, u0 + (u1 - u0) * s))
        cols.append(col)

    n, rows = len(cols), len(cols[0])
    bm = bmesh.new()
    outer = [[bm.verts.new(cols[j][r] - origin) for j in range(n)] for r in range(rows)]
    for r in range(rows - 1):
        for j in range(n):
            jj = (j + 1) % n
            bm.faces.new((outer[r][j], outer[r + 1][j], outer[r + 1][jj], outer[r][jj]))
    bm.normal_update()
    # make the outer skin face outward (test a face on the back of the neck)
    f = outer[YOKE_TUBE_ROWS // 2][n // 2].link_faces[0]
    if f.normal.y < 0:
        for f in bm.faces:
            f.normal_flip()
        bm.normal_update()
    # Smooth the skin: relax small wrinkles where the tube meets the mantle
    # (edge rows stay put), then one Catmull-Clark level.
    relax = [v for ring in outer[1:-1] for v in ring]
    for _ in range(YOKE_RELAX):
        bmesh.ops.smooth_vert(bm, verts=relax, factor=0.5,
                              use_axis_x=True, use_axis_y=True, use_axis_z=True)
    cc_smooth(bm)
    # Ink lines snap to this outer skin only (never to the inside of the shell).
    bvh = BVHTree.FromBMesh(bm)
    # Shell thickness (inward, with rims at the open edges). The inner wall stays
    # whole: its outline shows as the dark stroke where the deltoid meets the
    # trapezius, which trimming it removed.
    bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=YOKE_THICK)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    body_verts = len(bm.verts)

    # Ink: chevron, prow crease, tendons and neck muscle lines.
    bm.normal_update()

    def front(x, z):                       # cast (x, z) onto the yoke from the front
        return bvh.ray_cast(V(x, -0.5, z) - origin, V(0, 1, 0))[0]

    # tendons meet at the notch (the chevron / prow crease are under the torso plate)
    notch = YOKE_CHEVRON[len(YOKE_CHEVRON) // 2]
    lines = []
    lines_tendon = []
    for sx in (1, -1):
        zs = [1.595 - (1.595 - 1.51) * k / 8 for k in range(9)]
        lines_tendon.append((sx, [(interp(YOKE_TENDON, z), z) for z in zs]))

    def tube(sx, deg, z):
        """Outer surface point at plan angle deg / height z, cast inward from
        outside the neck (nearest-point snapping alone can land on the inside
        of the thin shell where the tube meets the mantle)."""
        p = yoke_tube_point(sx * math.radians(deg), z)
        c = V(0.0, yoke_tube_center(z) + yoke_neck_shift(z), z)
        d = V(p.x - c.x, p.y - c.y, 0.0).normalized()
        return bvh.ray_cast(p + d * 0.08 - origin, -d)[0]

    def tube_path(sx, pts, sub=4):
        """tube() along (deg, z) control points, densified."""
        out = []
        for (d0, z0), (d1, z1) in zip(pts[:-1], pts[1:]):
            out += [tube(sx, d0 + (d1 - d0) * k / sub, z0 + (z1 - z0) * k / sub)
                    for k in range(sub)]
        return out + [tube(sx, *pts[-1])]

    def top(x, y):                         # cast (x, y) onto the yoke from above
        return bvh.ray_cast(V(x, y, 2.0) - origin, V(0, 0, -1))[0]

    def back(x, z):                        # cast (x, z) onto the yoke from behind
        return bvh.ray_cast(V(x, 0.5, z) - origin, V(0, -1, 0))[0]

    # Neck muscle lines (reference side / front views)
    muscles = lines + [tube_path(sx, pts, sub=1) + [front(*notch)]
                       for sx, pts in lines_tendon]
    for sx in (1, -1):
        # sternocleidomastoid: from under the ear, diagonally down to the notch
        muscles.append(tube_path(sx, YOKE_SCM) + [front(*notch)])
        # front edge of the trapezius: back of the skull -> side of the neck ->
        # along the top of the shoulder
        muscles.append(tube_path(sx, YOKE_TRAP)
                       + [top(sx * x, y) for x, y in YOKE_TRAP_TOP])
    # groove down the back of the neck
    muscles.append(tube_path(1, [(180.0, 1.628), (180.0, 1.575)])
                   + [back(0.0, z) for z in (1.55, 1.525)])
    for guide in muscles:
        surface_bead(bm, bvh, [p for p in guide if p is not None], slot=1, step=LOD_INK_STEP, tol=LOD_INK_TOL)

    me = bpy.data.meshes.new("Neck_Yoke")
    bm.to_mesh(me)
    bm.free()
    me["body_verts"] = body_verts
    me.shade_smooth()
    if hasattr(me, "set_sharp_from_angle"):          # only the shell rims stay sharp
        me.set_sharp_from_angle(angle=math.radians(60))
    bevel_body_only(me, body_verts)

    def weights(p):
        """Tube follows the neck, the mantle stays with the chest."""
        w = min(1.0, max(0.0, (p.z - 1.535) / 0.065))
        return {"neck": w, "spine_02": 1.0 - w}
    # Renders: only the painted seams (Line Art creases scratch the curved mantle).
    return B.add_mesh("Neck_Yoke", "neck", me, mat, origin.copy(), outline=0.006,
                      ink="OCCLUSION_ONLY",
                      weights=weights)


# ---------------------------------------------------------------------------
# Torso: one red core (abs, lower back, armpits, the slope up to the neck)
# under one white wrap plate (chest + ribcage flanks + back), traced from the
# user's chest front / back references (reference/chest_front.png, chest_back.png).
# Plan angle phi: 0 = front center, 90 = +X side, 180 = back center.
# ---------------------------------------------------------------------------
# Core cross-sections: z, half width, front y, back y, squareness. The top rows
# roll in under the yoke (the core ends inside the neck / trapezius).
TORSO = [
    (0.990, 0.122, -0.100, 0.088, 2.4),
    (1.040, 0.129, -0.116, 0.093, 2.4),
    (1.100, 0.132, -0.133, 0.098, 2.4),
    (1.166, 0.127, -0.138, 0.104, 2.4),     # waist
    (1.236, 0.132, -0.134, 0.106, 2.4),
    (1.290, 0.150, -0.121, 0.108, 2.5),     # ribcage / lat flare
    (1.342, 0.168, -0.121, 0.117, 2.5),
    (1.371, 0.178, -0.124, 0.124, 2.5),
    (1.419, 0.186, -0.118, 0.130, 2.5),
    (1.455, 0.180, -0.106, 0.124, 2.5),
    (1.478, 0.165, -0.090, 0.114, 2.4),
    (1.498, 0.130, -0.060, 0.097, 2.3),
    (1.512, 0.085, -0.045, 0.065, 2.0),
]
TORSO_COLS = 216
TORSO_ROW_STEP = 0.005
PLATE_LIFT = 0.009               # plate outer surface above the core
PLATE_THICK = 0.007              # plate wall (the step seen at its edges)
PLATE_ROWS = 44
# Plate edges by plan angle (deg, mirrored): top edge = V notch at the sternum,
# flat over the chest, U cut around the armpit, diagonal up the back to the
# tongue under the neck. Bottom edge = rounded arch over the abs, down the
# ribcage flanks to the sides, pointed arch over the lower back.
PLATE_TOP = [(0, 1.458), (4, 1.463), (9, 1.474), (14, 1.478), (30, 1.481), (50, 1.483),
             (62, 1.480), (70, 1.465), (76, 1.435), (82, 1.400), (90, 1.377), (108, 1.372),
             (118, 1.380), (123, 1.398), (127, 1.420), (131, 1.432), (136, 1.442),
             (143, 1.452), (150, 1.462), (158, 1.472), (165, 1.483), (168, 1.492),
             (171, 1.505), (174, 1.518), (176.5, 1.530), (178.5, 1.537), (180, 1.539)]
# Above ~1.49 the back of the neck piece is outside the core; there the plate
# (the pointed tongue) is pushed out to ride TONGUE_GAP over the neck piece.
TONGUE_GAP = 0.008
PLATE_BOT = [(0, 1.302), (17, 1.300), (25, 1.290), (32, 1.272), (36, 1.255), (40, 1.238),
             (49, 1.222), (61, 1.207), (75, 1.195), (90, 1.187), (110, 1.184), (138, 1.183),
             (151, 1.195),
             (161, 1.207), (167, 1.219), (169.5, 1.231), (171.5, 1.243), (174.7, 1.255),
             (180, 1.267)]
# Pecs: lower edge (fold) by |x|, from the sternum V out and up to the armpit.
PEC_UNDER = [(0.0, 1.354), (0.013, 1.345), (0.033, 1.340), (0.080, 1.335), (0.120, 1.328),
             (0.150, 1.343), (0.175, 1.372)]
PEC_DEPTH = 0.012
# Shoulder-blade panels (back), as (fraction of the half width, z) corners.
SCAP_LOOP = [(0.40, 1.425), (0.40, 1.354), (0.46, 1.336), (0.74, 1.336), (0.80, 1.352),
             (0.80, 1.412), (0.72, 1.432), (0.50, 1.450)]
SCAP_DEPTH = 0.005
# Abs: rectus outer edge x by z, pillow bands between the tendon lines.
RECTUS_X = [(1.085, 0.066), (1.120, 0.076), (1.180, 0.084), (1.250, 0.088), (1.310, 0.088)]
AB_LINES = (1.255, 1.205, 1.150)
AB_BANDS = [(1.088, 1.147), (1.153, 1.202), (1.208, 1.252), (1.258, 1.310)]
AB_DEPTH = 0.0045
NAVEL = (0.0, 1.122)


def smoothstep(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def smooth_interp(table, x, col=1):
    """Monotone cubic (Fritsch-Carlson) through table rows: no overshoot, no kinks."""
    xs = [r[0] for r in table]
    ys = [r[col] for r in table]
    n = len(xs)
    if x <= xs[0]:
        return ys[0]
    if x >= xs[-1]:
        return ys[-1]
    d = [(ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]) for i in range(n - 1)]

    def slope(i):
        if i == 0:
            return d[0]
        if i == n - 1:
            return d[-1]
        if d[i - 1] * d[i] <= 0:
            return 0.0
        return 2.0 / (1.0 / d[i - 1] + 1.0 / d[i])

    for k in range(n - 1):
        if x <= xs[k + 1]:
            h = xs[k + 1] - xs[k]
            t = (x - xs[k]) / h
            t2, t3 = t * t, t * t * t
            return ((2 * t3 - 3 * t2 + 1) * ys[k] + (t3 - 2 * t2 + t) * h * slope(k)
                    + (-2 * t3 + 3 * t2) * ys[k + 1] + (t3 - t2) * h * slope(k + 1))
    return ys[-1]


def torso_section(z):
    return tuple(smooth_interp(TORSO, z, c) for c in (1, 2, 3, 4))


def torso_xy(phi, z, lift=0.0):
    w, yf, yb, sq = torso_section(z)
    e = 2.0 / sq
    s, c = math.sin(phi), math.cos(phi)
    x = (w + lift) * math.copysign(abs(s) ** e, s)
    y = (yf - lift if c >= 0 else yb + lift) * abs(c) ** e
    return x, y


def torso_point(phi, z, lift=0.0, relief=None):
    """Point on the torso section at plan angle phi, `lift` above the core,
    pushed out along the section normal by relief(x, y, z) (meters)."""
    x, y = torso_xy(phi, z, lift)
    d = relief(x, y, z) if relief else 0.0
    if abs(d) < 1e-7:
        return V(x, y, z)
    h = 0.004
    x0, y0 = torso_xy(phi - h, z, lift)
    x1, y1 = torso_xy(phi + h, z, lift)
    n = V(y1 - y0, -(x1 - x0), 0.0)
    if n.length < 1e-9:
        return V(x, y, z)
    n.normalize()
    if n.x * x + n.y * y < 0:
        n = -n
    return V(x, y, z) + n * d


def fold_deg(phi):
    """|plan angle| in degrees, 0..180 (left / right mirrored)."""
    return abs((math.degrees(phi) + 180.0) % 360.0 - 180.0)


def ab_relief(x, y, z):
    """Six-pack pillows on the red front: rectus columns split by the center line
    and the tendon lines."""
    if y >= 0:
        return 0.0
    ax, xr = abs(x), smooth_interp(RECTUS_X, z)
    if ax >= xr - 0.003:
        return 0.0
    px = math.sin(math.pi * max(0.0, (ax - 0.004)) / (xr - 0.007)) if ax > 0.004 else 0.0
    for za, zb in AB_BANDS:
        if za < z < zb:
            pz = math.sin(math.pi * (z - za) / (zb - za))
            return AB_DEPTH * max(0.0, px) ** 0.6 * pz ** 0.6
    return 0.0


def plate_relief(x, y, z):
    """Pecs on the front of the plate, shoulder-blade panels on the back."""
    ax = abs(x)
    if y < 0:
        zl = smooth_interp(PEC_UNDER, ax)
        rise = smoothstep(zl - 0.002, zl + 0.012, z)
        fall = 1.0 - 0.65 * smoothstep(zl + 0.05, 1.49, z)
        gx = (0.35 + 0.65 * smoothstep(0.0, 0.02, ax)) * (1.0 - smoothstep(0.125, 0.185, ax))
        return PEC_DEPTH * rise * fall * gx
    xf = ax / (torso_section(z)[0] + PLATE_LIFT)
    gx = smoothstep(0.40, 0.48, xf) * (1.0 - smoothstep(0.72, 0.80, xf))
    ztop = 1.450 - 0.100 * max(0.0, xf - 0.50)          # panel top slopes down outward
    gz = smoothstep(1.337, 1.36, z) * (1.0 - smoothstep(ztop - 0.02, ztop, z))
    return SCAP_DEPTH * gx * gz


def torso_weights(p):
    """Core and plate bend together: pelvis -> spine_01 -> spine_02 by height."""
    a = smoothstep(1.03, 1.10, p.z)
    b = smoothstep(1.22, 1.32, p.z)
    return {"pelvis": 1.0 - a, "spine_01": a * (1.0 - b), "spine_02": b}


def grid_mesh(bm, rows, closed_ends=False):
    """Quad faces between consecutive rings (each ring wraps around)."""
    n = len(rows[0])
    for r0, r1 in zip(rows[:-1], rows[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
    if closed_ends:
        bm.faces.new(list(reversed(rows[0])))
        bm.faces.new(rows[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)


def caster(bvh, origin):
    """Cast (x, z) guide points onto a mesh from the front ("F") or back ("B")."""
    def cast(kind, x, z):
        if kind == "F":
            return bvh.ray_cast(V(x, -0.6, z) - origin, V(0, 1, 0))[0]
        return bvh.ray_cast(V(x, 0.6, z) - origin, V(0, -1, 0))[0]
    return cast


def finish_torso_mesh(name, bm, body_verts):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me["body_verts"] = body_verts
    me.shade_smooth()
    if hasattr(me, "set_sharp_from_angle"):          # only the plate rims stay sharp
        me.set_sharp_from_angle(angle=math.radians(60))
    return me


def build_torso_core(B, mat):
    origin = J["spine2"]
    phis = [2 * math.pi * i / TORSO_COLS for i in range(TORSO_COLS)]
    z0, z1 = TORSO[0][0], TORSO[-1][0]
    nz = int(round((z1 - z0) / TORSO_ROW_STEP))
    bm = bmesh.new()
    rows = []
    for k in range(nz + 1):
        z = z0 + (z1 - z0) * k / nz
        rows.append([bm.verts.new(torso_point(p, z, relief=ab_relief) - origin) for p in phis])
    grid_mesh(bm, rows, closed_ends=True)
    body_verts = len(bm.verts)
    bvh = BVHTree.FromBMesh(bm)
    cast = caster(bvh, origin)

    def line(kind, pts):
        guide = [p for p in (cast(kind, x, z) for x, z in pts) if p is not None]
        surface_bead(bm, bvh, guide, slot=1)

    xr = lambda z: smooth_interp(RECTUS_X, z)
    zs = [1.300 - 0.215 * k / 12 for k in range(13)]
    line("F", [(0.0, z) for z in zs])                                  # linea alba
    for sx in (1, -1):                                                 # rectus edges
        line("F", [(sx * xr(z), z) for z in zs[1:]])
    for zl in AB_LINES:                                                # tendon lines
        line("F", [(xr(zl) * k / 8, zl - 0.006 * (k / 8) ** 2) for k in range(-8, 9)])
    line("F", [(xr(1.085) * k / 6, 1.085 - 0.010 * (1 - (k / 6) ** 2)) for k in range(-6, 7)])
    nx, nz_ = NAVEL                                                    # navel ring
    line("F", [(nx + 0.0045 * math.sin(a), nz_ + 0.0055 * math.cos(a))
               for a in (2 * math.pi * k / 12 for k in range(14))])
    # lower back: spine groove and the two erector columns
    line("B", [(0.0, 1.262 - 0.18 * k / 10) for k in range(11)])
    for sx in (1, -1):
        line("B", [(sx * (0.036 + 0.004 * k / 8), 1.226 - 0.15 * k / 8) for k in range(9)])

    me = finish_torso_mesh("Torso_Core", bm, body_verts)
    return B.add_mesh("Torso_Core", "spine_02", me, mat, origin.copy(), outline=0.006,
                      ink="OCCLUSION_ONLY", weights=torso_weights)


def build_torso_plate(B, mat):
    origin = J["spine2"]
    phis = [2 * math.pi * i / TORSO_COLS for i in range(TORSO_COLS)]
    # The neck piece (already built) in world space, to lift the tongue over it.
    yo = bpy.data.objects.get("Neck_Yoke")
    yoke_bvh = None
    if yo is not None:
        yoke_bvh = BVHTree.FromPolygons([yo.location + v.co for v in yo.data.vertices],
                                        [tuple(f.vertices) for f in yo.data.polygons])

    def over_yoke(p):
        """Smooth max of the plate's y and (neck piece behind it + TONGUE_GAP)."""
        if yoke_bvh is None or p.y <= 0 or p.z < 1.47 or abs(p.x) > 0.07:
            return p
        hit = yoke_bvh.ray_cast(V(p.x, 0.6, p.z), V(0, -1, 0))[0]
        if hit is None:
            return p
        a, b, k = p.y, hit.y + TONGUE_GAP, 0.004
        return V(p.x, 0.5 * (a + b + math.sqrt((a - b) ** 2 + k * k)), p.z)

    cols = []
    for p in phis:
        a = fold_deg(p)
        zb, zt = smooth_interp(PLATE_BOT, a), smooth_interp(PLATE_TOP, a)
        cols.append([over_yoke(torso_point(p, zb + (zt - zb) * k / PLATE_ROWS, PLATE_LIFT,
                                           plate_relief))
                     for k in range(PLATE_ROWS + 1)])
    bm = bmesh.new()
    rows = [[bm.verts.new(cols[i][k] - origin) for i in range(TORSO_COLS)]
            for k in range(PLATE_ROWS + 1)]
    grid_mesh(bm, rows)
    bm.normal_update()
    f = rows[PLATE_ROWS // 2][0].link_faces[0]           # front center faces -Y
    if f.normal.y > 0:
        for f in bm.faces:
            f.normal_flip()
        bm.normal_update()
    bvh = BVHTree.FromBMesh(bm)                          # ink snaps to the outer skin
    bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=PLATE_THICK)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    body_verts = len(bm.verts)
    bm.normal_update()
    cast = caster(bvh, origin)

    def line(kind, pts, closed=False):
        guide = [p for p in (cast(kind, x, z) for x, z in pts) if p is not None]
        if closed:
            guide += guide[:2]
        surface_bead(bm, bvh, guide, slot=1)

    # sternum (notch -> pec V) and one pec underline from armpit to armpit
    line("F", [(0.0, 1.456 - (1.456 - 1.352) * k / 8) for k in range(9)])
    under = sorted(PEC_UNDER + [(-x, z) for x, z in PEC_UNDER if x > 0])
    line("F", [(x, z) for x, z in under])
    # back: spine groove (tongue -> lower-back peak), shoulder-blade panels,
    # seams from the panels' lower inner corners down to the peak
    line("B", [(0.0, 1.533 - (1.533 - 1.270) * k / 14) for k in range(15)])
    wz = lambda z: torso_section(z)[0] + PLATE_LIFT
    for sx in (1, -1):
        loop = [(sx * f * wz(z), z) for f, z in SCAP_LOOP]
        dense = []
        for (xa, za), (xb, zb) in zip(loop, loop[1:] + loop[:1]):
            dense += [(xa + (xb - xa) * k / 4, za + (zb - za) * k / 4) for k in range(4)]
        line("B", dense, closed=True)
        fa, za = SCAP_LOOP[2]
        line("B", [(sx * fa * wz(za) * (1 - k / 6), za - (za - 1.268) * k / 6)
                   for k in range(7)])

    me = finish_torso_mesh("Torso_Plate", bm, body_verts)
    return B.add_mesh("Torso_Plate", "spine_02", me, mat, origin.copy(), outline=0.005,
                      weights=torso_weights)


# ---------------------------------------------------------------------------
# Deltoid: a rounded cap over the shoulder (front / side / rear heads) that
# runs down the arm to a V at the deltoid insertion on the outside, with a
# raised lower edge over the upper arm (torso chest / back references).
# Arm frame: h = distance down the arm from the shoulder joint, theta = angle
# around the arm (0 = outside, +90 = front, -90 = back, 180 = armpit side).
# ---------------------------------------------------------------------------
DELT_R = 0.073                    # dome radius at the joint
DELT_TOP = 0.064                  # dome height above the joint (along the arm axis)
DELT_TAPER = (0.13, 0.22)         # over this length the radius shrinks by this fraction
DELT_SQ = 2.3                     # slightly squared sections (armor)
DELT_LIFT = 0.008                 # minimum height over the upper arm / socket
DELT_THICK = 0.006
# Lower edge (h) by |theta|: V point on the outside, rising toward the armpit.
DELT_BOT = [(0, 0.125), (15, 0.112), (35, 0.092), (60, 0.068), (90, 0.050), (120, 0.034),
            (150, 0.024), (180, 0.020)]
# Heads: (theta, theta width, h center, h width, amount).
DELT_HEADS = [(70.0, 38.0, 0.015, 0.06, 0.07), (0.0, 32.0, 0.030, 0.07, 0.03),
              (-70.0, 38.0, 0.015, 0.06, 0.07)]
DELT_SEAMS = [(38.0, -0.050), (30.0, 0.0), (18.0, 0.055), (0.0, 0.118)]   # (theta, h)
# (was 72, 16, 24; coarser than this the smoothed cap starts to shrink ~2 mm)
DELT_COLS, DELT_DOME_ROWS, DELT_SLEEVE_ROWS = 40, 10, 14


def delt_frame(side, S, E):
    a = (E - S).normalized()                       # down the arm
    v = V(0, -1, 0)
    v = (v - a * a.dot(v)).normalized()            # front
    u = v.cross(a).normalized()                    # outside
    if u.x * side < 0:
        u = -u
    return a, u, v


def delt_point(frame, C, theta, h, arm_bvh=None):
    a, u, v = frame
    if h < 0:
        base = DELT_R * math.sqrt(max(0.0, 1.0 - (h / DELT_TOP) ** 2))
    else:
        base = DELT_R * (1.0 - DELT_TAPER[1] * min(1.0, h / DELT_TAPER[0]) ** 1.6)
    k = 1.0
    for th, tw, hc, hw, amt in DELT_HEADS:
        dt = (math.degrees(theta) - th + 180.0) % 360.0 - 180.0
        k += amt * math.exp(-(dt / tw) ** 2) * math.exp(-((h - hc) / hw) ** 2)
    c, s = math.cos(theta), math.sin(theta)
    sqk = 1.0 / (abs(c) ** DELT_SQ + abs(s) ** DELT_SQ) ** (1.0 / DELT_SQ)
    r = base * k * sqk
    d = u * c + v * s
    o = C + a * h
    if arm_bvh is not None:                        # stay clear of the arm / socket
        hit = arm_bvh.ray_cast(o + d * 0.3, -d)
        if hit[0] is not None:
            ra, kk = 0.3 - hit[3] + DELT_LIFT, 0.006
            r = 0.5 * (r + ra + math.sqrt((r - ra) ** 2 + kk * kk))
    return o + d * r


def build_deltoid(B, mat, side, sfx, S, E):
    frame = delt_frame(side, S, E)
    C = S + frame[1] * 0.006
    objs =[bpy.data.objects.get(n + sfx) for n in ("UpperArm_Shell", "Shoulder_Socket")]
    verts, polys = [], []
    for ob in objs:
        if ob is None:
            continue
        off = len(verts)
        verts += [ob.location + v.co for v in ob.data.vertices]
        polys += [tuple(off + i for i in f.vertices) for f in ob.data.polygons]
    arm_bvh = BVHTree.FromPolygons(verts, polys) if polys else None

    thetas = [2 * math.pi * i / DELT_COLS for i in range(DELT_COLS)]
    h0, h1 = -DELT_TOP * 0.97, -0.004
    bm = bmesh.new()
    rows = []
    for k in range(DELT_DOME_ROWS):                       # dome: shared heights
        h = h0 + (h1 - h0) * (k / DELT_DOME_ROWS) ** 0.8
        rows.append([delt_point(frame, C, t, h, arm_bvh) for t in thetas])
    for k in range(DELT_SLEEVE_ROWS + 1):                 # sleeve: down to the lower edge
        f = k / DELT_SLEEVE_ROWS
        rows.append([delt_point(frame, C, t, h1 + (smooth_interp(
            DELT_BOT, abs(math.degrees((t + math.pi) % (2 * math.pi) - math.pi))) - h1) * f,
            arm_bvh) for t in thetas])
    vrows = [[bm.verts.new(p - S) for p in row] for row in rows]
    n = DELT_COLS
    for r0, r1 in zip(vrows[:-1], vrows[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
    bm.faces.new(vrows[0])                                 # pole cap
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    probe = vrows[DELT_DOME_ROWS][0].link_faces[0]         # outside of the arm
    if probe.normal.dot(frame[1]) < 0:
        for f in bm.faces:
            f.normal_flip()
        bm.normal_update()
    # Where the cap rides on the faceted upper arm it picks up its facets: relax
    # (lower edge row kept) and smooth one Catmull-Clark level.
    relax = [v for row in vrows[1:-1] for v in row]
    for _ in range(3):
        bmesh.ops.smooth_vert(bm, verts=relax, factor=0.5,
                              use_axis_x=True, use_axis_y=True, use_axis_z=True)
    cc_smooth(bm)
    bvh = BVHTree.FromBMesh(bm)
    outer_verts, edge_pts = len(bm.verts), open_edge_points(bm)
    bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=DELT_THICK)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    trim_inner_shell(bm, outer_verts, edge_pts)          # inner wall: lower-edge band only
    solid_verts = len(bm.verts)
    bm.normal_update()
    # seams between the heads: front / side and rear / side, meeting at the V
    for sgn in (1, -1):
        guide = []
        for (t0, ha), (t1, hb) in zip(DELT_SEAMS[:-1], DELT_SEAMS[1:]):
            for q in range(6):
                f = q / 6
                guide.append(delt_point(frame, C, math.radians(sgn * (t0 + (t1 - t0) * f)),
                                        ha + (hb - ha) * f, arm_bvh) - S)
        guide.append(delt_point(frame, C, 0.0, DELT_SEAMS[-1][1], arm_bvh) - S)
        surface_bead(bm, bvh, guide, slot=1, step=LOD_INK_STEP, tol=LOD_INK_TOL)
    # painted rim just above the lower edge, front -> outside -> back (the armpit
    # side runs against the torso plate, where a line would break up)
    rim = [delt_point(frame, C, math.radians(d), smooth_interp(DELT_BOT, abs(d)) - 0.003,
                      arm_bvh) - S for d in range(-135, 136, 5)]
    surface_bead(bm, bvh, rim, slot=1, step=LOD_INK_STEP, tol=LOD_INK_TOL)

    # The outline hull grows from the outer skin only: a hull on the thin rim and
    # inner wall broke up into jagged black bits near the armpit.
    me = finish_torso_mesh("Deltoid" + sfx, bm, outer_verts)
    bevel_body_only(me, solid_verts)
    # Renders: painted seams + hull outline only (rim creases drew doubled lines).
    return B.add_mesh("Deltoid" + sfx, "upperarm" + sfx, me, mat, S.copy(), outline=0.006,
                      ink="OCCLUSION_ONLY")


# ---------------------------------------------------------------------------
# Body parts
# ---------------------------------------------------------------------------
def build_body(B):
    W, R = B.mat_white, B.mat_red

    # ---- Head: one helmet mesh (cranium + shield face mask + sharp jaw) ----
    # Built from cross-sections measured on the turnaround; seams are painted
    # along paths taken from the front / side / back views (see build_head).
    # Planar only - no eyes, nose, mouth; the ears are small plates.
    build_head(B, W)
    for sx, sfx in ((1, ".L"), (-1, ".R")):
        build_ear(B, W, sx, sfx)

    # ---- Neck yoke (red): neck tube + shoulder wings + bib + cape ----
    # Traced from the user's yoke wireframe; the white plates sit over it.
    build_yoke(B, R)

    # ---- Torso: red core (abs, lower back, armpits) + white wrap plate ----
    # (chest with pecs, ribcage flanks, back with shoulder-blade panels).
    build_torso_core(B, R)
    build_torso_plate(B, W)

    # ---- Pelvis shell (white) ----
    B.part("Pelvis_Shell", "pelvis", W, V(0, 0.0, 0.83), V(0, 0.0, 1.06), [
        (0.00, 0.060, 0.060, 0, 0.000),
        (0.25, 0.120, 0.090, 0, 0.000),
        (0.60, 0.150, 0.102, 0, 0.000),
        (1.00, 0.138, 0.098, 0, 0.000),
    ], origin=J["pelvis"], sq=2.6)

    for side, sfx in ((1, ".L"), (-1, ".R")):
        m = lambda key: mirror(JL[key], side)
        S, E, Wr, K = m("shoulder"), m("elbow"), m("wrist"), m("knuckle")
        H, Kn, A = m("hip"), m("knee"), m("ankle")
        LA = limb_angles(side)      # lobe angles: front/back/lat/med on limbs
        lc = lambda a, side=side: limb_col(side, a)    # seam column (left-limb angle)

        # Glute plate on the back of the pelvis.
        B.blob("Glute_Plate" + sfx, "pelvis", W, V(0.062 * side, 0.072, 0.905),
               0.066, 0.042, 0.072, origin=J["pelvis"])

        # ---- Shoulder ----
        B.blob("Shoulder_Socket" + sfx, "upperarm" + sfx, R,
               S + V(-0.025 * side, 0, -0.02), 0.058, 0.058, 0.060, origin=S)

        # ---- Upper arm / elbow / forearm ----
        B.part("UpperArm_Shell" + sfx, "upperarm" + sfx, W, S, E, [
            # limb sections: +v = forward, so +ov pushes the bicep bulge out front
            (0.15, 0.064, 0.068),
            (0.48, 0.066, 0.078, 0, 0.010),     # bicep peak
            (0.85, 0.050, 0.054, 0, 0.002),
            (0.94, 0.044, 0.046),
        ], origin=S, marks=[
            ("col", lc(15), 0, 2),        # outer bicep / triceps groove
            ("col", lc(165), 0, 2),       # inner bicep / triceps groove
        ], lobes=[
            (0.50, 0.17, LA["front"], 0.15, 40),      # bicep belly
            (0.38, 0.20, LA["back_lat"], 0.14, 45),   # triceps horseshoe
            (0.20, 0.10, LA["lat"], 0.06, 50),        # deltoid insertion
        ])
        # Deltoid cap over the socket and the top of the upper arm
        build_deltoid(B, W, side, sfx, S, E)
        B.blob("Elbow_Hinge" + sfx, "forearm" + sfx, R, E, 0.048, 0.048, 0.048,
               axis=Wr - E, origin=E)
        # Red pad in the crook of the elbow (front, slightly medial), bridging
        # the gap between the upper-arm and forearm shells.
        dArm = (Wr - S).normalized()
        B.blob("Elbow_Pad" + sfx, "forearm" + sfx, R,
               E + V(-0.010 * side, -0.032, 0.006), 0.034, 0.022, 0.062,
               axis=dArm, origin=E, sq=2.4, outline=0.006)
        B.part("Forearm_Shell" + sfx, "forearm" + sfx, W, E, Wr, [
            (0.08, 0.044, 0.046),
            (0.28, 0.052, 0.051, 0.003 * side, 0.0),   # forearm muscle (outer), slim
            (0.80, 0.036, 0.034),
            (0.92, 0.032, 0.030),
        ], origin=E, marks=[
            ("col", lc(15), 0, 2),        # brachioradialis / extensor groove
            ("col", lc(200), 0, 2),       # flexor line on the inner forearm
        ], lobes=[
            (0.24, 0.14, LA["front_lat"], 0.13, 38),  # brachioradialis
            (0.30, 0.16, LA["back_med"], 0.06, 45),   # flexor mass
        ])
        dW = (K - Wr).normalized()
        B.part("Wrist_Cuff" + sfx, "forearm" + sfx, R,
               Wr - dW * 0.022, Wr + dW * 0.014, [
                   (0.0, 0.034, 0.036), (1.0, 0.030, 0.032)], origin=E)

        # ---- Hand: core block, thin across X so the palm faces the body ----
        # u = X (palm -> back of hand), v = forward (-Y). Palm side white, back
        # side red; white plates on the back leave red gaps between segments.
        def hand_color(t, ang, side=side):
            return 1 if math.cos(math.radians(ang)) * side > 0.55 else 0
        h0 = Wr + dW * 0.010
        HAND_PROF = [(0.00, 0.021, 0.036), (0.55, 0.023, 0.052), (1.00, 0.019, 0.050)]
        B.part("Hand_Plate" + sfx, "hand" + sfx, W, h0, K, HAND_PROF, origin=Wr, sq=2.6,
               mat2=R, mat_fn=hand_color, resample=0.1, outline=0.006)

        def hand_r(t):
            """(ru, rv) of the hand core at t (linear between profile rings)."""
            for (t0, u0, v0), (t1, u1, v1) in zip(HAND_PROF[:-1], HAND_PROF[1:]):
                if t <= t1:
                    f = (t - t0) / (t1 - t0)
                    return u0 + (u1 - u0) * f, v0 + (v1 - v0) * f
            return HAND_PROF[-1][1:]

        def back_x(t, y):
            """Height of the core's back surface (sq 2.6 superellipse) at v = y."""
            ru, rv = hand_r(t)
            k = min(abs(y) / rv, 0.98)
            return ru * (1 - k ** 2.6) ** (1 / 2.6)

        hand_len = (K - h0).length
        # Proximal plate over the wrist half of the back of the hand.
        t0, t1 = 0.06, 0.46
        B.part("Hand_Back_Plate" + sfx, "hand" + sfx, W, h0 + dW * (hand_len * t0),
               h0 + dW * (hand_len * t1), [
                   (0.00, 0.0050, 0.026, (back_x(t0, 0) - 0.001) * side, 0),
                   (0.35, 0.0060, 0.034, (back_x(0.2, 0) - 0.001) * side, 0),
                   (1.00, 0.0060, 0.040, (back_x(t1, 0) - 0.001) * side, 0),
               ], origin=Wr, sq=3.2, outline=0.004)
        # Metacarpal plates: one segment per finger, lined up with the knuckles.
        t0, t1 = 0.52, 0.97
        for fname, y_off, _L, _r in FINGERS:
            ov = -y_off                     # v = forward (-Y)
            w = 0.0085 if fname != "pinky" else 0.0078
            B.part(f"Hand_Seg_{fname}{sfx}", "hand" + sfx, W, h0 + dW * (hand_len * t0),
                   h0 + dW * (hand_len * t1), [
                       (0.00, 0.0050, w * 0.85, (back_x(t0, ov) - 0.0012) * side, ov * 0.85),
                       (0.40, 0.0058, w, (back_x(0.7, ov) - 0.0012) * side, ov * 0.95),
                       (1.00, 0.0052, w, (back_x(t1, ov) - 0.0012) * side, ov),
                   ], origin=Wr, sq=3.0, outline=0.0035)

        # ---- Fingers: white phalanx plates, red knuckle joints ----
        chains = [(f, finger_chain(side, f, y, L), r) for f, y, L, r in FINGERS]
        chains.append(("thumb", thumb_chain(side), 0.0120))
        for fname, pts, rad in chains:
            for i in range(3):
                bn = f"{fname}_0{i + 1}{sfx}"
                a, b = pts[i], pts[i + 1]
                B.blob(f"Knuckle_{fname}_0{i + 1}{sfx}", bn, R, a,
                       rad * 1.05, rad * 1.05, rad * 1.05, axis=b - a, origin=a,
                       outline=0.004)
                r_end = rad * (0.82 if i == 2 else 0.92)
                B.part(f"Finger_{fname}_0{i + 1}{sfx}", bn, W, a, b, [
                    (0.18, rad * 0.95, rad),
                    (0.80, r_end * 0.95, r_end),
                    (1.00, r_end * 0.75, r_end * 0.8),
                ], origin=a, outline=0.004)

        # ---- Hip / thigh / knee / shin ----
        B.blob("Hip_Socket" + sfx, "thigh" + sfx, R, H + V(0.01 * side, 0, -0.01),
               0.068, 0.072, 0.064, origin=H)
        # thigh slimmed ~15-20% to the turnaround (front width ~0.13-0.16 m)
        B.part("Thigh_Shell" + sfx, "thigh" + sfx, W, H, Kn, [
            (0.06, 0.078, 0.082, 0.004 * side, 0.010),
            (0.32, 0.082, 0.088, 0.006 * side, 0.020),   # quad sweep (front/outer)
            (0.62, 0.064, 0.072, 0.002 * side, 0.016),   # stronger taper to the knee
            (0.80, 0.054, 0.060, 0, 0.010),
            (0.92, 0.049, 0.052),
        ], origin=H, marks=[
            ("col", lc(100), 1, 4),       # quad split (rectus / vastus medialis)
            ("col", lc(25), 0, 3),        # outer thigh (vastus lateralis edge)
            ("col", lc(160), 1, 3),       # inner thigh (adductor line)
            ("col", lc(270), 1, 4),       # hamstring split (back)
        ], lobes=[
            (0.45, 0.20, LA["lat"], 0.07, 50),         # vastus lateralis sweep
            (0.80, 0.09, LA["front_med"], 0.24, 35),   # vastus medialis teardrop
            (0.35, 0.18, LA["front"], 0.05, 35),       # rectus femoris
            (0.30, 0.20, LA["back"], 0.05, 50),        # hamstrings
        ])
        # Red band wrapping the top of the thigh at the hip / groin line.
        B.part("Hip_Band" + sfx, "thigh" + sfx, R, H, Kn, [
            (0.015, 0.081, 0.085, 0.004 * side, 0.0),
            (0.085, 0.086, 0.091, 0.005 * side, 0.002),
        ], origin=H)
        B.blob("Knee_Joint" + sfx, "shin" + sfx, R, Kn, 0.055, 0.055, 0.050, origin=Kn)
        # Diamond kneecap plate: linear (pointed) top/bottom profile and a
        # diamond-ish cross-section, so the front view reads as a diamond.
        kc = Kn + V(0, -0.052, 0.010)
        B.part("Kneecap" + sfx, "shin" + sfx, R, kc - V(0, 0, 0.060), kc + V(0, 0, 0.060), [
            (0.00, 0.010, 0.008),
            (0.25, 0.034, 0.020),
            (0.50, 0.056, 0.030),
            (0.75, 0.034, 0.020),
            (1.00, 0.010, 0.008),
        ], origin=Kn, phase=0.0, sq=1.6)
        B.part("Shin_Shell" + sfx, "shin" + sfx, W, Kn, A, [
            # slimmer lower leg (turnaround: ~0.08 m wide, ~0.11 m deep mid-shin)
            (0.10, 0.050, 0.054, 0, -0.006),
            (0.30, 0.054, 0.062, 0, -0.022),    # calf bulge (-v = toward the back)
            (0.75, 0.036, 0.040, 0, -0.004),
            (0.88, 0.034, 0.036),
        ], origin=Kn, sq=2.2, marks=[
            ("col", lc(65), 0, 2),        # shin bone edge (tibialis)
            ("col", lc(270), 0, 2),       # split between the two calf heads
            ("col", lc(355), 1, 2),       # outer calf edge
        ], lobes=[
            (0.30, 0.13, LA["back_lat"], 0.20, 30),    # gastrocnemius, outer head
            (0.26, 0.13, LA["back_med"], 0.24, 30),    # gastrocnemius, inner head
            (0.25, 0.15, LA["front_lat"], 0.05, 30),   # tibialis anterior
            (0.36, 0.15, LA["lat"], 0.09, 35),         # outer calf sweep (front view)
        ])
        B.part("Ankle_Collar" + sfx, "shin" + sfx, R, A + V(0, 0, 0.05), A + V(0, 0, -0.012), [
            (0.0, 0.041, 0.044), (1.0, 0.043, 0.046)], origin=Kn)

        # ---- Foot (boot) + toe cap ----
        # boot: tall at the ankle, flat sole (v = +Z here), sloping to the ball
        heel = V(A.x, 0.085, 0.050)
        ball = m("ball")
        B.part("Foot_Shell" + sfx, "foot" + sfx, W, heel, V(ball.x, ball.y, 0.040), [
            (0.00, 0.034, 0.036, 0, 0.008),     # rounded heel (no flat end disc)
            (0.07, 0.044, 0.048, 0, 0.008),
            (0.22, 0.052, 0.062, 0, 0.014),     # boot shaft under the ankle collar
            (0.55, 0.057, 0.046, 0, 0.000),
            (1.00, 0.057, 0.038, 0, -0.002),
        ], origin=A, sq=2.3, marks=[("ring", 3, 0, 16)])   # instep seam
        tip = m("toe_tip")
        # Toe cap: its rim is a touch larger than the boot so the seam reads as one
        # clean lip; it closes in a rounded nose instead of an open flat end.
        B.part("Toe_Cap" + sfx, "toe" + sfx, W, V(ball.x, ball.y + 0.006, 0.037),
               V(tip.x, tip.y - 0.014, 0.029), [
                   (0.00, 0.060, 0.039, 0, 0.000),
                   (0.10, 0.060, 0.038, 0, -0.001),
                   (0.50, 0.056, 0.032, 0, -0.004),
                   (0.78, 0.047, 0.026, 0, -0.006),
                   (0.92, 0.034, 0.019, 0, -0.007),
                   (1.00, 0.014, 0.010, 0, -0.008),
               ], origin=ball, sq=2.3)
        # Flat sole: a thin slab a few mm wider than the boot, bottom on the
        # ground (v = +Z). Split at the ball so the toe joint can still bend.
        SOLE_Z, SOLE_H = 0.0085, 0.0085
        B.part("Boot_Sole" + sfx, "foot" + sfx, W, V(heel.x, heel.y + 0.012, SOLE_Z),
               V(ball.x, ball.y - 0.004, SOLE_Z), [
                   (0.00, 0.026, SOLE_H * 0.8),
                   (0.06, 0.044, SOLE_H),
                   (0.40, 0.053, SOLE_H),
                   (1.00, 0.061, SOLE_H),
               ], origin=A, sq=4.0, sides=12, outline=0.005, ink="INTERSECTION_ONLY")
        B.part("Toe_Sole" + sfx, "toe" + sfx, W, V(ball.x, ball.y - 0.004, SOLE_Z),
               V(tip.x, tip.y - 0.008, SOLE_Z), [
                   (0.00, 0.062, SOLE_H),
                   (0.50, 0.058, SOLE_H),
                   (0.80, 0.046, SOLE_H),
                   (0.94, 0.030, SOLE_H * 0.9),
                   (1.00, 0.012, SOLE_H * 0.7),
               ], origin=ball, sq=4.0, sides=12, outline=0.005, ink="INTERSECTION_ONLY")


# ---------------------------------------------------------------------------
# Outline + skinning
# ---------------------------------------------------------------------------
def finish_parts(B, rig):
    for ob, bone_name in B.parts:
        wfn = B.weight_fns.get(ob.name)
        if wfn is None:
            # rigid skin: every vertex 100% on one bone
            vg = ob.vertex_groups.new(name=bone_name)
            vg.add(list(range(len(ob.data.vertices))), 1.0, "REPLACE")
        else:
            groups = {}
            for v in ob.data.vertices:
                for bn, w in wfn(ob.location + v.co).items():
                    if w > 1e-4:
                        if bn not in groups:
                            groups[bn] = ob.vertex_groups.new(name=bn)
                        groups[bn].add([v.index], w, "REPLACE")
        # the outline hull grows from the body only, not from the painted ink strips
        hull = ob.vertex_groups.new(name="outline_hull")
        hw = ob.data.attributes.get("hull_weight")
        if hw is not None:
            vals = [0.0] * len(ob.data.vertices)
            hw.data.foreach_get("value", vals)
            hull.add([i for i, w in enumerate(vals) if w > 0.5], 1.0, "REPLACE")
        else:
            nb = ob.data.get("body_verts", len(ob.data.vertices))
            hull.add(list(range(nb)), 1.0, "REPLACE")

        # keep ob.location (joint pivot) as-is; the inverse cancels the rig transform
        ob.parent = rig
        ob.matrix_parent_inverse = rig.matrix_world.inverted()

        # small rounded bevel on hard plate edges (end caps, creases)
        bv = ob.modifiers.new("Bevel", "BEVEL")
        if ob.data.get("bevel_by_weight"):          # same edges, ink beads left out
            bv.limit_method = "WEIGHT"
        else:
            bv.limit_method = "ANGLE"
            bv.angle_limit = math.radians(SMOOTH_ANGLE + 5)
        bv.width = BEVEL_WIDTH
        bv.segments = 2
        bv.use_clamp_overlap = True

        am = ob.modifiers.new("Armature", "ARMATURE")
        am.object = rig
        am.use_vertex_groups = True

        # inverted-hull outline (after deformation)
        so = ob.modifiers.new("Outline", "SOLIDIFY")
        so.thickness = ob.get("outline_thickness", OUTLINE_THICKNESS)
        so.offset = 1.0
        so.use_flip_normals = True
        so.use_rim = False
        so.material_offset = ob.get("outline_offset", 1)   # -> Mat_Outline_Black slot(s)
        so.use_quality_normals = True
        so.vertex_group = "outline_hull"     # strips get factor 0 = no hull
        so.thickness_vertex_group = 0.0


# ---------------------------------------------------------------------------
# Interior ink lines (Line Art): panel seams, pec / six-pack grooves, creases,
# and lines where armor pieces meet. Silhouettes stay with the inverted hull.
# ---------------------------------------------------------------------------
def add_ink_lines(root_col, mesh_col):
    gp = bpy.data.grease_pencils.new(LINES_NAME)
    ob = bpy.data.objects.new(LINES_NAME, gp)
    root_col.objects.link(ob)

    mat = bpy.data.materials.new("Mat_Ink_Lines")
    bpy.data.materials.create_gpencil_data(mat)
    mat.grease_pencil.color = hex_rgba(HEX_BLACK)
    gp.materials.append(mat)

    layer = gp.layers.new("Lines")
    if hasattr(ob, "grease_pencil_modifiers"):            # Blender 4.0 - 4.2
        layer.frames.new(bpy.context.scene.frame_current)
        m = ob.grease_pencil_modifiers.new("InkLines", "GP_LINEART")
        m.thickness = 3
    else:                                                 # Blender 4.3+
        m = ob.modifiers.new("InkLines", "LINEART")
        m.radius = INK_RADIUS

    m.source_type = "COLLECTION"
    m.source_collection = mesh_col
    m.target_layer = layer.name
    m.target_material = mat
    m.use_contour = False            # outer silhouette = inverted hull
    m.use_crease = True
    m.crease_threshold = math.radians(140)
    m.use_edge_mark = False          # marked seams are painted strips now (any angle)
    m.use_intersection = True        # seams where plates meet
    m.use_material = False
    m.use_loose = False
    m.use_back_face_culling = True   # ignore the outline hulls (flipped faces)

    # Line Art is computed from the scene camera, so in a free-orbiting viewport
    # the lines look offset and doubled. Draw them in renders only; to preview
    # them in the viewport, look through the camera (Numpad 0) and enable the
    # modifier's "Realtime" (monitor) toggle.
    m.show_viewport = False
    m.show_render = True
    return ob


# ---------------------------------------------------------------------------
# Scene look (flat toon colors)
# ---------------------------------------------------------------------------
def setup_scene():
    sc = bpy.context.scene
    for eng in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        try:
            sc.render.engine = eng
            break
        except TypeError:
            continue
    sc.view_settings.view_transform = "Standard"     # keep hex colors exact
    sc.view_settings.look = "None"

    world = sc.world or bpy.data.worlds.new("World")
    sc.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = hex_rgba("#2B2B2B")
        bg.inputs["Strength"].default_value = 1.0

    sun = bpy.data.objects.get("Mannequin_Key")
    if sun is None:
        ld = bpy.data.lights.new("Mannequin_Key", "SUN")
        ld.energy = 3.0
        sun = bpy.data.objects.new("Mannequin_Key", ld)
        bpy.data.collections[COL_ROOT].objects.link(sun)
    # key from the figure's left (+X), slightly in front, ~50 deg elevation:
    # the shadow falls out to the side where front / 3/4 cameras can see it
    sun.rotation_euler = (math.radians(40), 0.0, math.radians(75))
    sun.data.angle = math.radians(8)      # soft penumbra like the reference

    # Ground plane that catches the toon shadow (kept out of Mannequin_Mesh,
    # so Line Art and exports ignore it).
    gm = bpy.data.meshes.new("Mannequin_Ground")
    s = 3.0
    gm.from_pydata([(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)], [], [(0, 1, 2, 3)])
    # In shadow the ground still gets ~0.43 from sky/bounce light, lit ground >= 1.0,
    # so the soft ramp runs 0.55 -> 0.90 to separate them.
    gm.materials.append(make_toon_material("Mat_Ground", "#3A3A3C", 0.45, 0.90,
                                           interpolation="EASE", shadow_pos=0.55))
    ground = bpy.data.objects.new("Mannequin_Ground", gm)
    bpy.data.collections[COL_ROOT].objects.link(ground)

    # Line Art computes lines from the scene camera, so make sure there is one.
    if sc.camera is None:
        cd = bpy.data.cameras.new("Mannequin_Cam")
        cd.lens = 85
        cam = bpy.data.objects.new("Mannequin_Cam", cd)
        bpy.data.collections[COL_ROOT].objects.link(cam)
        cam.location = (0.0, -7.2, 1.0)
        cam.rotation_euler = (math.radians(89), 0.0, 0.0)
        sc.camera = cam


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------
def main():
    if bpy.context.object and bpy.context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    cleanup()
    B = Builder()
    rig = build_armature(B.root)
    build_body(B)
    finish_parts(B, rig)
    setup_scene()
    add_ink_lines(B.root, B.mesh_col)

    bpy.context.view_layer.update()
    for ob in bpy.context.view_layer.objects:
        if ob is not None:
            ob.select_set(False)
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    return {"parts": len(B.parts), "bones": len(rig.data.bones)}


if __name__ == "__main__":
    print(main())
