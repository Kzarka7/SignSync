"""Regenerate the live scene's Torso_Plate with a deeper armpit cut on the sides
(more of the red torso core shows beside the arm), keeping a band of plate
below the cut so the front and back stay one piece.

Run inside Blender (1.blend), rig in any pose (the mesh is built at rest):
    import runpy
    R = runpy.run_path(r".../recut_torso_plate_live.py")
    R["run"]()            # or R["run"](top=[...]) / R["revert"]()

Uses build_mannequin.py's build_torso_plate() with PLATE_TOP replaced, and swaps
the new mesh into the existing object (modifiers and parenting kept; vertex
groups rebuilt with the same torso_weights). The previous mesh is kept once as
Torso_Plate_prev (fake user) for revert().
"""
import os
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
BUILD = os.path.join(HERE, "build_mannequin.py")

# Plate top edge by plan angle (deg from the front, mirrored). Only the armpit
# U (57..127 deg) differs from build_mannequin.PLATE_TOP: it starts under the
# outer edge of the pec (so red shows beside the arm from the front) and is
# ~8 cm lower at the side (1.377 -> 1.293). The plate's bottom edge there is
# ~1.184, so a ~11 cm band still joins front and back.
# 2026-12-02: small notch on the front-outer edge beside the shoulder (54..83 deg,
# up to 3.2 cm lower): the plate's front-view edge moves 4-7 mm in at z 1.40-1.48, so
# a strip of red shows between plate and deltoid and the plate's top corner meets
# the red. Previous values: (57, 1.474), (63, 1.445), (69, 1.395), (76, 1.345), (83, 1.312).
PLATE_TOP_CUT = [(0, 1.458), (4, 1.463), (9, 1.474), (14, 1.478), (30, 1.481), (50, 1.483),
                 (54, 1.475), (57, 1.450), (63, 1.413), (69, 1.367), (76, 1.329), (83, 1.306),
                 (90, 1.298),
                 (100, 1.293), (108, 1.295), (116, 1.310), (122, 1.345), (127, 1.392),
                 (131, 1.425), (136, 1.442), (143, 1.452), (150, 1.462), (158, 1.472),
                 (165, 1.483), (168, 1.492), (171, 1.505), (174, 1.518), (176.5, 1.530),
                 (178.5, 1.537), (180, 1.539)]


def load_build():
    g = {"__name__": "bm_mod", "__file__": BUILD}
    with open(BUILD, encoding="utf-8") as f:
        exec(compile(f.read(), BUILD, "exec"), g)
    return g


class _Capture:
    def add_mesh(self, name, bone, me, mat, origin, **kw):
        self.me, self.origin = me, origin


def run(top=None, name="Torso_Plate"):
    g = load_build()
    g["PLATE_TOP"] = top or PLATE_TOP_CUT
    ob = bpy.data.objects[name]
    prev_mode = bpy.context.mode
    if prev_mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    cap = _Capture()
    g["build_torso_plate"](cap, ob.data.materials[0])
    me = cap.me
    old = ob.data
    for m in old.materials:
        me.materials.append(m)
    if bpy.data.meshes.get(name + "_prev") is None:
        old.name = name + "_prev"
        old.use_fake_user = True
    me.name = name + "_cut"
    ob.data = me
    # vertex groups: same blend as the build script (pelvis -> spine_01 -> spine_02)
    ob.vertex_groups.clear()
    # same group order as the live object (spine_01, spine_02, outline_hull), so
    # the kept previous mesh still maps correctly after revert()
    groups = {bn: ob.vertex_groups.new(name=bn) for bn in ("spine_01", "spine_02")}
    hull = ob.vertex_groups.new(name="outline_hull")
    for v in me.vertices:
        for bn, w in g["torso_weights"](ob.location + v.co).items():
            if w > 1e-4:
                if bn not in groups:
                    groups[bn] = ob.vertex_groups.new(name=bn)
                groups[bn].add([v.index], w, "REPLACE")
    hull.add(list(range(me.get("body_verts", len(me.vertices)))), 1.0, "REPLACE")
    if prev_mode == "EDIT_MESH" and bpy.context.view_layer.objects.active == ob:
        bpy.ops.object.mode_set(mode="EDIT")
    return {"verts": len(me.vertices), "groups": list(groups)}


def revert(name="Torso_Plate"):
    ob = bpy.data.objects[name]
    prev = bpy.data.meshes.get(name + "_prev")
    if prev is None:
        return False
    mode = bpy.context.mode
    if mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    ob.data = prev
    if mode == "EDIT_MESH" and bpy.context.view_layer.objects.active == ob:
        bpy.ops.object.mode_set(mode="EDIT")
    return True
