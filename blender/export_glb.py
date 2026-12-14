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

Next to the GLB it writes <name>.clips.json (write_clips), read by the app's avatar sync:
    {"fps": 30, "exportedAt": "<ISO time>", "clips": {"sign_AGAIN": {"lead": [n_in, n_out], "frames": 117}, ...}}
lead = act['lead'] (lead-in / lead-out frame counts stored by retarget_landmarks.bake_sample);
frames = the exported clip's frame count. An action without 'lead' is listed under
"missingLead" (no numbers invented); motion_metrics can recompute and store it from the sample.
"""
import bpy
import datetime
import json
import os

ARMATURE = 'Bones'
MESH = 'UE_Mannequin'


def _sign_actions(prefix='sign_', labels=None):
    acts = sorted((a for a in bpy.data.actions if a.name.startswith(prefix)), key=lambda a: a.name)
    if labels is not None:
        want = {prefix + l for l in labels}
        acts = [a for a in acts if a.name in want]
    return acts


def clips_path(out_file):
    """<out_file without .glb>.clips.json"""
    base = out_file[:-4] if out_file.lower().endswith('.glb') else out_file
    return base + '.clips.json'


def write_clips(out_file, prefix='sign_', labels=None):
    """Write the clips.json sidecar for the GLB out_file from the current sign_* actions
    (lead-in / lead-out and frame count per clip). Changes nothing in the scene."""
    sc = bpy.context.scene
    fps = sc.render.fps / sc.render.fps_base
    clips, missing = {}, []
    for a in _sign_actions(prefix, labels):
        f0, f1 = a.frame_range
        # Same range the export samples: the NLA strip starts at int(frame_range[0]).
        frames = int(round(f1)) - int(f0) + 1
        clip = {}
        if 'lead' in a:
            clip['lead'] = [int(v) for v in a['lead']]
        else:
            missing.append(a.name)
        clip['frames'] = frames
        clips[a.name] = clip
    doc = {'fps': int(fps) if float(fps).is_integer() else fps,
           'exportedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds'),
           'clips': clips}
    if missing:
        doc['missingLead'] = missing
    path = clips_path(out_file)
    with open(path, 'w', encoding='utf-8', newline='\n') as fh:
        json.dump(doc, fh, indent=2)
        fh.write('\n')
    return {'file': path, 'clips': len(clips), 'missingLead': missing}


def export_glb(out_file, prefix='sign_', labels=None):
    """labels: optional list of sign names (without prefix) to include; default all sign_* actions.
    Also writes the <name>.clips.json sidecar (write_clips) next to the GLB."""
    arm = bpy.data.objects[ARMATURE]
    me = bpy.data.objects[MESH]
    ad = arm.animation_data or arm.animation_data_create()
    vl = bpy.context.view_layer
    old_sel = list(bpy.context.selected_objects)
    old_active = vl.objects.active
    old_action = ad.action
    old_hide = (arm.hide_get(), me.hide_get())
    old_mute = [(tr, tr.mute) for tr in ad.nla_tracks]
    acts = _sign_actions(prefix, labels)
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
    clips = write_clips(out_file, prefix, labels)
    return {'file': out_file, 'bytes': os.path.getsize(out_file), 'animations': [a.name for a in acts],
            'clips_file': clips['file'], 'missingLead': clips['missingLead']}
