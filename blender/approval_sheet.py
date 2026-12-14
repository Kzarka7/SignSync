"""SignSync - approval sheet for a batch of baked signs.

Run inside Blender after the signs are baked (actions 'sign_<LABEL>'):

    ns = {}
    exec(compile(open(PATH, encoding='utf-8').read(), PATH, 'exec'), ns)
    ns['approval_sheet'](['ONE', 'TWO', ...], r'...\\renders\\retarget\\approval\\numbers.png')

Per sign, at its middle frame (the hold of a static sign): a front upper-body view with the
sign's name in the corner, the same view from the avatar's right side (side=True, the default:
the owner checks every sign from the front and the side), and a front close-up centred on the
active hand (the hand that moves most during the action). Tiles are laid out per sign,
row-major (sign 1 body, sign 1 side, sign 1 hand, sign 2 body, ...), `cols` tiles per row
(default: two signs per row). Uses render_retarget's camera / render settings and
contact_sheet; temporary objects are removed and the scene is left as it was.
"""
import bpy
import os

HERE = r'C:\Users\johng\Documents\Softwares\SignSync\blender'
HAND_SCALE = 0.5     # ortho scale (m) of the hand close-up
SIDE_VIEW = (-90, 0.0, 1.75, 1.47)   # upper body from the avatar's right, same scale as 'solo'


def _rr():
    p = os.path.join(HERE, 'render_retarget.py')
    ns = {}
    exec(compile(open(p, encoding='utf-8').read(), p, 'exec'), ns)
    return ns


def _active_hand(arm, frames):
    """'hand.L' or 'hand.R': whichever hand bone travels further over the given frames
    (the action must already be assigned)."""
    sc = bpy.context.scene
    travel = {'hand.L': 0.0, 'hand.R': 0.0}
    last = {}
    for fr in frames:
        sc.frame_set(fr)
        for b in travel:
            p = arm.matrix_world @ arm.pose.bones[b].head
            if b in last:
                travel[b] += (p - last[b]).length
            last[b] = p.copy()
    return max(travel, key=travel.get)


def _text(body):
    cu = bpy.data.curves.new('_sheet_label', 'FONT')
    cu.body = body.replace('_', ' ')
    cu.size = 0.09
    ob = bpy.data.objects.new('_sheet_label', cu)
    bpy.context.scene.collection.objects.link(ob)
    mat = bpy.data.materials.get('_sheet_label_mat') or bpy.data.materials.new('_sheet_label_mat')
    mat.diffuse_color = (0.95, 0.45, 0.1, 1)
    cu.materials.append(mat)
    return ob


def _remove_text(ob):
    data = ob.data
    bpy.data.objects.remove(ob, do_unlink=True)
    bpy.data.curves.remove(data)


def approval_sheet(labels, out_file, pct=40, cols=None, side=True):
    cols = cols or (6 if side else 4)
    rr = _rr()
    sc = bpy.context.scene
    arm = bpy.data.objects['Bones']
    ad = arm.animation_data
    old_action, old_frame = ad.action, sc.frame_current
    tmp = os.path.join(os.path.dirname(out_file), '_tiles')
    os.makedirs(tmp, exist_ok=True)
    tiles, info = [], []
    try:
        with rr['_Saved']():
            sc.render.resolution_percentage = pct
            rr['_image_mode'](sc.render, False)
            for lab in labels:
                act = bpy.data.actions['sign_' + lab]
                ad.action = act
                f0, f1 = (int(round(x)) for x in act.frame_range)
                mid = (f0 + f1) // 2
                hand = _active_hand(arm, range(f0, f1 + 1, 3))
                sc.frame_set(mid)
                side = hand[-1]
                p = arm.matrix_world @ ((arm.pose.bones[hand].head + arm.pose.bones['middle_01.' + side].tail) / 2)
                # body view with the sign's name
                cam = rr['_setup']('solo')
                txt = _text(lab)
                txt.parent = cam
                txt.location = (-0.82, 0.38, -1.0)
                path = os.path.join(tmp, '%s_body.png' % lab)
                sc.render.filepath = path
                bpy.ops.render.render(write_still=True)
                _remove_text(txt)
                tiles.append(path)
                if side:
                    rr['VIEWS']['_side'] = SIDE_VIEW
                    rr['_setup']('_side')
                    path = os.path.join(tmp, '%s_side.png' % lab)
                    sc.render.filepath = path
                    bpy.ops.render.render(write_still=True)
                    tiles.append(path)
                # hand close-up
                rr['VIEWS']['_hand'] = (0, p.x, HAND_SCALE, p.z)
                rr['_setup']('_hand')
                path = os.path.join(tmp, '%s_hand.png' % lab)
                sc.render.filepath = path
                bpy.ops.render.render(write_still=True)
                tiles.append(path)
                info.append({'label': lab, 'frame': mid, 'frames': f1 - f0 + 1, 'hand': hand})
    finally:
        rr['VIEWS'].pop('_hand', None)
        rr['VIEWS'].pop('_side', None)
        ad.action = old_action
        sc.frame_set(old_frame)
        m = bpy.data.materials.get('_sheet_label_mat')
        if m and m.users == 0:
            bpy.data.materials.remove(m)
    rr['contact_sheet'](tiles, cols, out_file)
    for t in tiles:
        os.remove(t)
    try:
        os.rmdir(tmp)
    except OSError:
        pass
    return {'sheet': out_file, 'signs': info}
