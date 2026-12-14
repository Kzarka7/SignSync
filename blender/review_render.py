"""SignSync - front + side review renders of baked signs (owner rule: check every sign from the
front and the side; SIGN_FIX_PLAN.md stage 1).

Run inside Blender:

    ns = {}
    exec(compile(open(PATH, encoding='utf-8').read(), PATH, 'exec'), ns)
    ns['review_video']('CAN', r'...\\renders\\review')          # CAN_review.mp4: front | side
    ns['review_videos'](['CAN', 'YES'], r'...\\renders\\review')

Each frame shows the upper body from the front (left half, with the sign's name) and from the
avatar's right side (right half), at the same scale. Frames are rendered with Workbench through
render_retarget's temporary camera, joined side by side, and encoded to MP4 in a temporary
scene's sequencer. The armature's action, frame range, render settings and the temporary
scene/images are restored or removed afterwards. The approval sheet's side tile comes from
approval_sheet.py (front, side, hand close-up per sign).
"""
import bpy
import os
import shutil

HERE = r'C:\Users\johng\Documents\Softwares\SignSync\blender'
VIEW_FRONT = (0, 0.0, 1.75, 1.47)
VIEW_SIDE = (-90, 0.0, 1.75, 1.47)     # camera on the avatar's right (-X), looking at +X


def _rr():
    p = os.path.join(HERE, 'render_retarget.py')
    ns = {}
    exec(compile(open(p, encoding='utf-8').read(), p, 'exec'), ns)
    return ns


def _text(body, cam):
    cu = bpy.data.curves.new('_review_label', 'FONT')
    cu.body = body.replace('_', ' ')
    cu.size = 0.09
    ob = bpy.data.objects.new('_review_label', cu)
    bpy.context.scene.collection.objects.link(ob)
    mat = bpy.data.materials.get('_review_label_mat') or bpy.data.materials.new('_review_label_mat')
    mat.diffuse_color = (0.95, 0.45, 0.1, 1)
    cu.materials.append(mat)
    ob.parent = cam
    ob.location = (-0.82, 0.38, -1.0)
    return ob


def _drop_text(ob):
    data = ob.data
    bpy.data.objects.remove(ob, do_unlink=True)
    bpy.data.curves.remove(data)
    m = bpy.data.materials.get('_review_label_mat')
    if m and m.users == 0:
        bpy.data.materials.remove(m)


def _join(left, right, out_file):
    """Two same-sized PNGs side by side into one PNG."""
    import numpy as np
    arrs = []
    for p in (left, right):
        im = bpy.data.images.load(p, check_existing=False)
        w, h = im.size
        a = np.empty(w * h * 4, dtype=np.float32)
        im.pixels.foreach_get(a)
        arrs.append(a.reshape(h, w, 4))
        bpy.data.images.remove(im)
    h, w = arrs[0].shape[:2]
    sheet = np.concatenate(arrs, axis=1)
    out = bpy.data.images.new('_review_join', 2 * w, h, alpha=True)
    out.pixels.foreach_set(sheet.ravel())
    out.filepath_raw = out_file
    out.file_format = 'PNG'
    out.save()
    bpy.data.images.remove(out)
    return 2 * w, h


def _encode(frames_dir, names, size, fps, out_file):
    """PNG sequence -> H.264 MP4 through a temporary scene's sequencer."""
    scn = bpy.data.scenes.new('_review_encode')
    try:
        ed = scn.sequence_editor_create()
        coll = ed.strips if hasattr(ed, 'strips') else ed.sequences
        strip = coll.new_image('frames', os.path.join(frames_dir, names[0]), 1, 1)
        for n in names[1:]:
            strip.elements.append(n)
        r = scn.render
        r.resolution_x, r.resolution_y, r.resolution_percentage = size[0], size[1], 100
        r.fps = fps
        scn.frame_start, scn.frame_end = 1, len(names)
        r.use_sequencer = True
        if hasattr(r.image_settings, 'media_type'):
            r.image_settings.media_type = 'VIDEO'
        r.image_settings.file_format = 'FFMPEG'
        r.ffmpeg.format = 'MPEG4'
        r.ffmpeg.codec = 'H264'
        r.ffmpeg.constant_rate_factor = 'HIGH'
        r.filepath = out_file
        bpy.ops.render.render(animation=True, scene=scn.name)
        return scn.render.frame_path(frame=1)
    finally:
        bpy.data.scenes.remove(scn)


def review_video(label, out_dir, pct=60, action=None):
    """MP4 '<label>_review.mp4' in out_dir: front | side for every frame of sign_<label>
    (or the named action). Returns the file path."""
    rr = _rr()
    sc = bpy.context.scene
    arm = bpy.data.objects['Bones']
    ad = arm.animation_data or arm.animation_data_create()
    old = (ad.action, sc.frame_current, sc.frame_start, sc.frame_end)
    act = bpy.data.actions[action or ('sign_' + label)]
    f0, f1 = (int(round(x)) for x in act.frame_range)
    os.makedirs(out_dir, exist_ok=True)
    tmp = os.path.join(out_dir, '_frames_' + label)
    os.makedirs(tmp, exist_ok=True)
    names = []
    rr['VIEWS']['_rv_front'] = VIEW_FRONT
    rr['VIEWS']['_rv_side'] = VIEW_SIDE
    txt = None
    try:
        ad.action = act
        with rr['_Saved']():
            sc.render.resolution_percentage = pct
            rr['_image_mode'](sc.render, False)
            for fr in range(f0, f1 + 1):
                sc.frame_set(fr)
                parts = []
                for view in ('_rv_front', '_rv_side'):
                    cam = rr['_setup'](view)
                    if view == '_rv_front':
                        txt = _text(label, cam)
                    p = os.path.join(tmp, '%s_%04d.png' % (view, fr))
                    sc.render.filepath = p
                    bpy.ops.render.render(write_still=True)
                    if txt:
                        _drop_text(txt)
                        txt = None
                    parts.append(p)
                name = 'j_%04d.png' % fr
                size = _join(parts[0], parts[1], os.path.join(tmp, name))
                for p in parts:
                    os.remove(p)
                names.append(name)
        out = _encode(tmp, names, size, sc.render.fps, os.path.join(out_dir, '%s_review.mp4' % label))
    finally:
        if txt:
            _drop_text(txt)
        rr['VIEWS'].pop('_rv_front', None)
        rr['VIEWS'].pop('_rv_side', None)
        ad.action = old[0]
        sc.frame_start, sc.frame_end = old[2], old[3]
        sc.frame_set(old[1])
        shutil.rmtree(tmp, ignore_errors=True)
    return out


def review_videos(labels, out_dir, pct=60):
    return [review_video(lab, out_dir, pct) for lab in labels]
