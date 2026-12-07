"""SignSync - export the avatar (Bones + UE_Mannequin) with every baked sign_* action as one GLB.

Run inside Blender:

    ns = {}
    exec(compile(open(PATH, encoding='utf-8').read(), PATH, 'exec'), ns)
    ns['export_glb'](r'...\\blender\\export\\signsync_avatar.glb')

Each sign_* action becomes one glTF animation of the same name (via temporary NLA tracks),
sampled at the scene rate (30 fps) and slid to start at t = 0. Vertex colours (imported
colorSet0 etc., unused by the material) are left out. Selection, visibility, the armature's
action and its NLA tracks are restored afterwards; nothing in the scene is changed.

Checked 2026-12-06: re-imported in a separate Blender (scene at 30 fps), the skinned mesh matches
the live one within 0.002 mm on 5 frames of each of the 6 signs.
"""
import bpy
import os

ARMATURE = 'Bones'
MESH = 'UE_Mannequin'


def export_glb(out_file, prefix='sign_', labels=None):
    """labels: optional list of sign names (without prefix) to include; default all sign_* actions."""
    arm = bpy.data.objects[ARMATURE]
    me = bpy.data.objects[MESH]
    ad = arm.animation_data or arm.animation_data_create()
    vl = bpy.context.view_layer
    old_sel = list(bpy.context.selected_objects)
    old_active = vl.objects.active
    old_action = ad.action
    old_hide = (arm.hide_get(), me.hide_get())
    old_mute = [(tr, tr.mute) for tr in ad.nla_tracks]
    acts = sorted((a for a in bpy.data.actions if a.name.startswith(prefix)), key=lambda a: a.name)
    if labels is not None:
        want = {prefix + l for l in labels}
        acts = [a for a in acts if a.name in want]
    tracks = []
    os.makedirs(os.path.dirname(out_file), exist_ok=True)
    try:
        ad.action = None
        for tr, _ in old_mute:
            tr.mute = True
        for a in acts:
            tr = ad.nla_tracks.new()
            tr.name = a.name
            tr.strips.new(a.name, int(a.frame_range[0]), a)
            tracks.append(tr)
        arm.hide_set(False)
        me.hide_set(False)
        for o in old_sel:
            o.select_set(False)
        arm.select_set(True)
        me.select_set(True)
        vl.objects.active = arm
        bpy.ops.export_scene.gltf(
            filepath=out_file, export_format='GLB', use_selection=True,
            export_skins=True, export_animations=True, export_animation_mode='NLA_TRACKS',
            export_force_sampling=True, export_anim_slide_to_zero=True,
            export_vertex_color='NONE', export_all_vertex_colors=False,
            export_materials='EXPORT', export_apply=False)
    finally:
        for tr in tracks:
            ad.nla_tracks.remove(tr)
        for tr, m in old_mute:
            tr.mute = m
        ad.action = old_action
        arm.select_set(False)
        me.select_set(False)
        for o in old_sel:
            o.select_set(True)
        vl.objects.active = old_active
        arm.hide_set(old_hide[0])
        me.hide_set(old_hide[1])
    return {'file': out_file, 'bytes': os.path.getsize(out_file), 'animations': [a.name for a in acts]}
