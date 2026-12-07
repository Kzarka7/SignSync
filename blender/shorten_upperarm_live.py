"""Shorten the upper arms in the live scene by moving the elbow (and everything
below it) up along the upper arm bone; the shoulder and deltoid stay put.

- Rig: upperarm.L/.R tail and every bone under forearm.L/.R move by -a*d
  (a = the upper arm's direction), in Edit Mode.
- Meshes: every object deformed only by those lower bones (forearm, hand,
  fingers, old hidden copies too) moves by the same offset; the elbow parts with
  blended weights (Forearm_Shell, Elbow_Hinge, Elbow_Pad) move as well and are
  rebuilt by reshape_arm_live.run(M), which also compresses UpperArm_Shell to the
  new bone length (UA_SRC_LEN / UA_KEEP_H there).

The applied amount is stored on the scene ("upperarm_shorten"), so run(d)
always ends at a total of d (run(0.0) puts everything back). Run in rest pose:
    import runpy
    Sh = runpy.run_path(r".../shorten_upperarm_live.py")
    Sh["run"](0.035)
then re-run reshape_arm_live.run(M).
"""
import bpy

KEY = "upperarm_shorten"
SKIP = ("UpperArm_Shell", "OLD_UpperArm_Shell", "OLD_Deltoid", "Deltoid")


def subtree(b):
    out = [b.name]
    for c in b.children:
        out += subtree(c)
    return out


def run(total, rig_name="Mannequin_Rig"):
    sc = bpy.context.scene
    done = float(sc.get(KEY, 0.0))
    d = total - done
    rig = bpy.data.objects[rig_name]
    if any(not pb.matrix_basis.is_identity for pb in rig.pose.bones):
        raise RuntimeError("put the rig in rest pose first")
    if abs(d) < 1e-9:
        return {"moved": 0.0, "total": total}
    vl = bpy.context.view_layer
    prev_active, prev_sel = vl.objects.active, [o for o in bpy.context.selected_objects]
    prev_mode = bpy.context.mode
    if prev_mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    mw = rig.matrix_world
    offsets = {}
    for s in ("L", "R"):
        ub = rig.data.bones[f"upperarm.{s}"]
        a = (ub.tail_local - ub.head_local).normalized()     # armature space
        offsets[s] = (a, set(subtree(rig.data.bones[f"forearm.{s}"])))
    # 1) bones
    hidden = rig.hide_get()
    rig.hide_set(False)
    for o in bpy.context.selected_objects:
        o.select_set(False)
    rig.select_set(True)
    vl.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    try:
        eb = rig.data.edit_bones
        # targets first, then assign twice: moving a parent's tail drags its
        # connected children along, so relative moves would add up
        targets = {}
        for s, (a, sub) in offsets.items():
            targets[f"upperarm.{s}"] = (eb[f"upperarm.{s}"].head.copy(),
                                        eb[f"upperarm.{s}"].tail - a * d)
            for nm in sub:
                targets[nm] = (eb[nm].head - a * d, eb[nm].tail - a * d)
        for _ in range(2):
            for nm, (hd, tl) in targets.items():
                eb[nm].head = hd
                eb[nm].tail = tl
    finally:
        bpy.ops.object.mode_set(mode="OBJECT")
        rig.hide_set(hidden)
    # 2) meshes deformed by the lower bones
    moved = []
    for o in bpy.data.objects:
        if o.type != "MESH" or o.name.startswith(SKIP):
            continue
        if not any(m.type == "ARMATURE" and m.object == rig for m in o.modifiers):
            continue
        groups = {g.name for g in o.vertex_groups if g.name in rig.data.bones}
        for s, (a, sub) in offsets.items():
            if groups & sub:
                off = mw.to_3x3() @ (a * d)
                o.matrix_world.translation -= off
                moved.append(o.name)
                break
    sc[KEY] = total
    # restore selection / active / mode
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for o in prev_sel:
        o.select_set(True)
    vl.objects.active = prev_active
    if prev_mode == "EDIT_MESH" and prev_active and prev_active.type == "MESH":
        bpy.ops.object.mode_set(mode="EDIT")
    lens = {s: round((rig.data.bones[f"upperarm.{s}"].tail_local -
                      rig.data.bones[f"upperarm.{s}"].head_local).length, 4) for s in "LR"}
    return {"moved": len(moved), "delta": d, "total": total, "upperarm_len": lens}
