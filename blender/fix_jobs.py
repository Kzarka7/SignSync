"""SignSync - sign-fix jobs on Blender timers (bake with backup, review video, finger metrics).

One job per timer tick, so the UI and the Blender MCP get a turn between jobs. Status (done,
errors, per-job results) goes to `status_file` after every job and stays in
bpy.app.driver_namespace['fix_jobs']. The armature's action and the scene frame range are
restored at the end by NAME (a re-bake replaces the action datablock the old reference pointed to).

Jobs (dicts):
    {'do': 'bake', 'label': 'BOY', 'backup': '_pre3_'}   re-bake sign_BOY from its source sample;
        the current action is first copied to '<backup>sign_BOY' if that copy doesn't exist yet
    {'do': 'review', 'label': 'BOY', 'out': dir}         front | side MP4 (review_render.review_video)
    {'do': 'fingers', 'label': 'BOY'}                     motion_metrics.finger_report

Run inside Blender:
    ns = {}; exec(compile(open(PATH, encoding='utf-8').read(), PATH, 'exec'), ns)
    ns['start_jobs']([...], r'...\\status.json')
"""
import bpy
import json
import os
import time

HERE = r'C:\Users\johng\Documents\Softwares\SignSync\blender'


def _load(name):
    p = os.path.join(HERE, name)
    ns = {}
    exec(compile(open(p, encoding='utf-8').read(), p, 'exec'), ns)
    return ns


def _write(state, status_file):
    tmp = status_file + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as fh:
        json.dump({k: v for k, v in state.items() if not k.startswith('_')}, fh, indent=1, default=str)
    os.replace(tmp, status_file)


def backup_action(label, prefix):
    """Copy sign_<label> to <prefix>sign_<label> (fake user) unless that copy exists."""
    src = bpy.data.actions.get('sign_' + label)
    name = prefix + 'sign_' + label
    if src is None or bpy.data.actions.get(name):
        return None
    cp = src.copy()
    cp.name = name
    cp.use_fake_user = True
    return name


def source_of(label):
    act = bpy.data.actions.get('sign_' + label)
    return act.get('source_sample') if act else None


def run_job(job):
    lab = job['label']
    if job['do'] == 'bake':
        path = job.get('path') or source_of(lab)
        if not path or not os.path.exists(path):
            raise FileNotFoundError('%s: source sample %r not found' % (lab, path))
        bk = backup_action(lab, job.get('backup', '_pre3_'))
        st = _load('retarget_landmarks.py')['bake_sample'](path, ghost=False)
        st = {k: v for k, v in st.items() if k not in ('contact_gaps', 'face_gaps')}
        st['backup'] = bk
        st['file'] = os.path.basename(path)
        st['metrics'] = _load('motion_metrics.py')['compare']([st['action']])
        bpy.data.actions[st['action']].use_fake_user = True
        return st
    if job['do'] == 'review':
        return {'file': _load('review_render.py')['review_video'](lab, job['out'], job.get('pct', 60))}
    if job['do'] == 'handgap':
        return hand_gap_report(lab)
    if job['do'] == 'fingers':
        mm = _load('motion_metrics.py')
        mm['ensure_lead']('sign_' + lab)
        return mm['finger_report']('sign_' + lab)
    raise ValueError(job)


def frame_sheet(items, out_file, scale=0.75, z=1.5, pct=40, cols=6, action_prefix='sign_'):
    """Front + side close-ups of the upper body at chosen frames: items = [(label, frame), ...]
    (action = action_prefix + label). Two tiles per item, the front one labelled 'LABEL f<frame>'."""
    rr = _load('render_retarget.py')
    rv = _load('review_render.py')
    sc = bpy.context.scene
    arm = bpy.data.objects['Bones']
    ad = arm.animation_data
    old = (ad.action.name if ad.action else None, sc.frame_current)
    tmp = os.path.join(os.path.dirname(out_file), '_ftiles')
    os.makedirs(tmp, exist_ok=True)
    rr['VIEWS']['_fs_front'] = (0, 0.0, scale, z)
    rr['VIEWS']['_fs_side'] = (-90, 0.0, scale, z)
    tiles = []
    try:
        with rr['_Saved']():
            sc.render.resolution_percentage = pct
            rr['_image_mode'](sc.render, False)
            for k, (lab, fr) in enumerate(items):
                ad.action = bpy.data.actions[lab if lab in bpy.data.actions else action_prefix + lab]
                sc.frame_set(fr)
                for view in ('_fs_front', '_fs_side'):
                    cam = rr['_setup'](view)
                    txt = rv['_text']('%s f%d' % (lab, fr), cam) if view == '_fs_front' else None
                    if txt:                       # _text is placed for ortho scale 1.75
                        k_ = scale / 1.75
                        txt.location = (-0.82 * k_, 0.38 * k_, -1.0)
                        txt.scale = (k_ * 1.4,) * 3
                    p = os.path.join(tmp, '%03d%s.png' % (k, view))
                    sc.render.filepath = p
                    bpy.ops.render.render(write_still=True)
                    if txt:
                        rv['_drop_text'](txt)
                    tiles.append(p)
    finally:
        rr['VIEWS'].pop('_fs_front', None)
        rr['VIEWS'].pop('_fs_side', None)
        ad.action = bpy.data.actions.get(old[0]) if old[0] else None
        sc.frame_set(old[1])
    rr['contact_sheet'](tiles, cols, out_file)
    for t in tiles:
        os.remove(t)
    try:
        os.rmdir(tmp)
    except OSError:
        pass
    return out_file


def hand_gap_report(label, step=1):
    """Closest skin distance between the two hands per frame of sign_<label> (negative = one hand
    inside the other), from the bake's collider pieces: min over the sign, the frames below -1 mm,
    and the frames under 3 mm (touching). Stage 4 done-check."""
    rl = _load('retarget_landmarks.py')
    se = _load('sign_edit.py')
    col = rl['BodyCollider']()
    sc = bpy.context.scene
    arm = bpy.data.objects['Bones']
    ad = arm.animation_data
    old = (ad.action.name if ad.action else None, sc.frame_current)
    act = bpy.data.actions['sign_' + label]
    ad.action = act
    f0, f1 = (int(round(x)) for x in act.frame_range)
    me = bpy.data.objects['UE_Mannequin']
    mods = [m for m in me.modifiers if m.type == 'ARMATURE']
    for m in mods:
        m.show_viewport = False
    rows = []
    try:
        for fr in range(f0, f1 + 1, step):
            sc.frame_set(fr)
            rows.append((fr, se['_hand_gap'](col, 'L')))
    finally:
        for m in mods:
            m.show_viewport = True
        ad.action = bpy.data.actions.get(old[0]) if old[0] else None
        sc.frame_set(old[1])
    g = min(rows, key=lambda r: r[1])
    return {'min_mm': round(g[1] * 1000, 1), 'at': g[0],
            'overlap_frames': [fr for fr, v in rows if v < -0.001],
            'touch_frames': len([1 for fr, v in rows if v < 0.003])}


def start_jobs(jobs, status_file):
    sc = bpy.context.scene
    arm = bpy.data.objects['Bones']
    ad = arm.animation_data or arm.animation_data_create()
    queue = list(jobs)
    state = {'total': len(queue), 'left': len(queue), 'running': None, 'done': [], 'errors': [],
             'started': time.strftime('%H:%M:%S'),
             '_restore': (ad.action.name if ad.action else None, sc.frame_start, sc.frame_end, sc.frame_current),
             '_queue': queue, '_status_file': status_file}
    bpy.app.driver_namespace['fix_jobs'] = state

    def step():
        q = state['_queue']
        if not q:
            name, fs, fe, fc = state['_restore']
            ad.action = bpy.data.actions.get(name) if name else None
            sc.frame_start, sc.frame_end = fs, fe
            sc.frame_set(fc)
            state['running'] = 'finished'
            state['finished'] = time.strftime('%H:%M:%S')
            _write(state, status_file)
            return None
        job = q.pop(0)
        state['running'] = '%s %s' % (job['do'], job['label'])
        state['left'] = len(q)
        t = time.time()
        try:
            res = run_job(job)
            state['done'].append({'job': job, 'sec': round(time.time() - t), 'result': res})
        except Exception:
            import traceback
            state['errors'].append({'job': job, 'trace': traceback.format_exc()[-1500:]})
        _write(state, status_file)
        return 0.3

    _write(state, status_file)
    bpy.app.timers.register(step, first_interval=0.3)
    return {'queued': len(queue)}


def run_next(k=1, budget_sec=50):
    """Run up to k queued jobs of the current start_jobs queue right now (inside this call), at
    most until budget_sec has passed. Blender's timer only fires when the window gets events, so a
    queue can stall while nothing wakes Blender; this drives it from MCP calls instead. Returns the
    state summary."""
    st = bpy.app.driver_namespace.get('fix_jobs')
    if not st:
        return {'running': None}
    t0 = time.time()
    for _ in range(k):
        q = st['_queue']
        if not q or time.time() - t0 > budget_sec:
            break
        job = q.pop(0)
        st['running'] = '%s %s' % (job['do'], job['label'])
        st['left'] = len(q)
        t = time.time()
        try:
            res = run_job(job)
            st['done'].append({'job': job, 'sec': round(time.time() - t), 'result': res})
        except Exception:
            import traceback
            st['errors'].append({'job': job, 'trace': traceback.format_exc()[-1500:]})
        _write(st, st['_status_file'])
    return {'running': st['running'], 'left': len(st['_queue']), 'done': len(st['done']), 'errors': len(st['errors'])}


def stop_jobs():
    st = bpy.app.driver_namespace.get('fix_jobs')
    if st:
        st['_queue'].clear()
    return {'stopping_after': st['running'] if st else None}
