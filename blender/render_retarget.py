"""SignSync - check renders of a baked sign (avatar + orange ghost skeleton).

Run inside Blender after retarget_landmarks.bake_sample():

    ns = {}
    exec(compile(open(PATH, encoding='utf-8').read(), PATH, 'exec'), ns)
    ns['render_stills']('MOTHER', [20, 60, 100], r'...\\out_dir')      # PNG per view/frame
    ns['render_video']('MOTHER', r'...\\renders\\retarget')              # MP4 per view

Uses Workbench and a temporary orthographic camera; the scene camera and render settings
are restored afterwards.
"""
import bpy
import math
import os
from mathutils import Vector, Euler

# view -> (camera yaw around Z in degrees, 0 = front from -Y), frame centre x, ortho scale
VIEWS = {
    'front': (0, 0.5, 2.5),     # avatar + ghost (ghost is 1 m to +X)
    '3q': (-35, 0.0, 1.5),      # avatar only, from its right-front
    'side': (-90, 0.0, 1.5),    # avatar only, from its right
    'solo': (0, 0.0, 1.75, 1.47),  # avatar only, front, upper body (optional 4th value: centre z)
}
TARGET_Z = 1.45


def _setup(view):
    sc = bpy.context.scene
    yaw, cx, scale = VIEWS[view][:3]
    cz = VIEWS[view][3] if len(VIEWS[view]) > 3 else TARGET_Z
    cam = bpy.data.objects.get('_check_cam')
    if not cam:
        cam = bpy.data.objects.new('_check_cam', bpy.data.cameras.new('_check_cam'))
        sc.collection.objects.link(cam)
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = scale
    a = math.radians(yaw)
    centre = Vector((cx, 0, cz))
    cam.location = centre + Vector((5 * math.sin(a), -5 * math.cos(a), 0))
    cam.rotation_euler = Euler((math.radians(90), 0, a))
    sc.camera = cam
    ghost = bpy.data.collections.get('ghost')
    if ghost:
        ghost.hide_render = view != 'front'
    return cam


class _Saved:
    def __enter__(self):
        sc = bpy.context.scene
        r = sc.render
        self.v = dict(camera=sc.camera, engine=r.engine, rx=r.resolution_x, ry=r.resolution_y,
                      pct=r.resolution_percentage, path=r.filepath, fmt=r.image_settings.file_format,
                      media=getattr(r.image_settings, 'media_type', None),
                      light=sc.display.shading.light, color=sc.display.shading.color_type)
        r.engine = 'BLENDER_WORKBENCH'
        r.resolution_x, r.resolution_y, r.resolution_percentage = 1280, 720, 100
        sc.display.shading.light = 'STUDIO'
        sc.display.shading.color_type = 'MATERIAL'
        return self

    def __exit__(self, *exc):
        sc = bpy.context.scene
        r = sc.render
        v = self.v
        if v['media'] is not None:
            r.image_settings.media_type = v['media']
        r.image_settings.file_format = v['fmt']
        r.engine, r.resolution_x, r.resolution_y = v['engine'], v['rx'], v['ry']
        r.resolution_percentage, r.filepath = v['pct'], v['path']
        sc.display.shading.light, sc.display.shading.color_type = v['light'], v['color']
        sc.camera = v['camera']
        cam = bpy.data.objects.get('_check_cam')
        if cam:
            data = cam.data
            bpy.data.objects.remove(cam, do_unlink=True)
            bpy.data.cameras.remove(data)
        ghost = bpy.data.collections.get('ghost')
        if ghost:
            ghost.hide_render = False


def _image_mode(r, video):
    if hasattr(r.image_settings, 'media_type'):
        r.image_settings.media_type = 'VIDEO' if video else 'IMAGE'
    r.image_settings.file_format = 'FFMPEG' if video else 'PNG'
    if video:
        r.ffmpeg.format = 'MPEG4'
        r.ffmpeg.codec = 'H264'
        r.ffmpeg.constant_rate_factor = 'HIGH'


def render_stills(label, frames, out_dir, views=('front', '3q', 'side'), pct=100, action=None):
    """PNG per view and frame. pct: resolution percentage (of 1280x720). action: name of a
    sign_* action to show (the armature's current action is restored afterwards)."""
    os.makedirs(out_dir, exist_ok=True)
    sc = bpy.context.scene
    out = []
    ad = bpy.data.objects['Bones'].animation_data
    old = ad.action if ad else None
    if action:
        ad.action = bpy.data.actions[action]
    with _Saved():
        sc.render.resolution_percentage = pct
        _image_mode(sc.render, False)
        for view in views:
            _setup(view)
            for fr in frames:
                sc.frame_set(fr)
                p = os.path.join(out_dir, '%s_%s_%04d.png' % (label, view, fr))
                sc.render.filepath = p
                bpy.ops.render.render(write_still=True)
                out.append(p)
    if action:
        ad.action = old
    return out


def contact_sheet(paths, cols, out_file):
    """Tile same-sized PNGs (row-major, top-left first) into one PNG, using Blender's images."""
    import numpy as np
    imgs = []
    for p in paths:
        im = bpy.data.images.load(p, check_existing=False)
        w, h = im.size
        a = np.empty(w * h * 4, dtype=np.float32)
        im.pixels.foreach_get(a)
        imgs.append(a.reshape(h, w, 4))
        bpy.data.images.remove(im)
    h, w = imgs[0].shape[:2]
    rows = (len(imgs) + cols - 1) // cols
    sheet = np.ones((rows * h, cols * w, 4), dtype=np.float32)
    for k, a in enumerate(imgs):
        r, c = divmod(k, cols)
        # Blender image rows run bottom-up: row 0 of the sheet is its bottom
        y0 = (rows - 1 - r) * h
        sheet[y0:y0 + h, c * w:(c + 1) * w] = a
    out = bpy.data.images.new('_sheet', cols * w, rows * h, alpha=True)
    out.pixels.foreach_set(sheet.ravel())
    out.filepath_raw = out_file
    out.file_format = 'PNG'
    out.save()
    bpy.data.images.remove(out)
    return out_file


def render_video(label, out_dir, views=('front', '3q', 'side')):
    os.makedirs(out_dir, exist_ok=True)
    sc = bpy.context.scene
    out = []
    with _Saved():
        _image_mode(sc.render, True)
        for view in views:
            _setup(view)
            sc.render.filepath = os.path.join(out_dir, '%s_%s_' % (label, view))
            bpy.ops.render.render(animation=True)
            out.append(sc.render.frame_path(frame=sc.frame_start))
    return out


def render_sequence(labels, out_file, view='solo', hold=8):
    """One MP4 of several baked signs played back to back (actions 'sign_<LABEL>'), with each
    sign's name shown while it plays. The actions are chained as NLA strips on a temporary
    track; each starts and ends in the relaxed pose, so they join without a jump. `hold` frames
    of relaxed pose are kept between signs. Everything temporary is removed afterwards and the
    armature's action, scene frame range and render settings are restored."""
    sc = bpy.context.scene
    arm = bpy.data.objects['Bones']
    ad = arm.animation_data or arm.animation_data_create()
    old_action, old_range = ad.action, (sc.frame_start, sc.frame_end)
    track = ad.nla_tracks.new()
    track.name = '_sequence'
    texts = []
    start = 1
    try:
        ad.action = None
        for lab in labels:
            act = bpy.data.actions['sign_' + lab]
            a0, a1 = (int(round(x)) for x in act.frame_range)
            strip = track.strips.new(lab, start, act)
            strip.extrapolation = 'HOLD_FORWARD'
            end = start + (a1 - a0)
            texts.append(_label(lab, start, end + hold))
            start = end + hold + 1
        sc.frame_start, sc.frame_end = 1, start - 1
        os.makedirs(os.path.dirname(out_file), exist_ok=True)
        with _Saved():
            _image_mode(sc.render, True)
            cam = _setup(view)
            for t in texts:
                t.parent = cam
            sc.render.filepath = out_file
            bpy.ops.render.render(animation=True)
            path = sc.render.frame_path(frame=sc.frame_start)
    finally:
        ad.nla_tracks.remove(track)
        for t in texts:
            data = t.data
            act = t.animation_data.action if t.animation_data else None
            bpy.data.objects.remove(t, do_unlink=True)
            bpy.data.curves.remove(data)
            if act and act.users == 0:
                bpy.data.actions.remove(act)
        ad.action = old_action
        sc.frame_start, sc.frame_end = old_range
    return path


def _label(text, f0, f1):
    """Sign name in the top-left of the camera view, rendered only on frames f0..f1."""
    sc = bpy.context.scene
    cu = bpy.data.curves.new('_label_' + text, 'FONT')
    cu.body = text.replace('_', ' ')
    cu.size = 0.08
    ob = bpy.data.objects.new('_label_' + text, cu)
    sc.collection.objects.link(ob)
    mat = bpy.data.materials.get('_label_mat') or bpy.data.materials.new('_label_mat')
    mat.diffuse_color = (0.95, 0.45, 0.1, 1)
    cu.materials.append(mat)
    ob.location = (-0.8, 0.4, -1.0)            # camera-local: top-left, in front of the lens
    for fr, hide in ((1, True), (f0, False), (f1 + 1, True)):
        ob.hide_render = hide
        ob.keyframe_insert('hide_render', frame=fr)
    for fc in (ob.animation_data.action.fcurves if hasattr(ob.animation_data.action, 'fcurves') else []):
        for kp in fc.keyframe_points:
            kp.interpolation = 'CONSTANT'
    return ob
