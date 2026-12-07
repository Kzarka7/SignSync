"""SignSync - bake many signs in one go, without blocking the Blender MCP.

Run inside Blender:

    ns = {}
    exec(compile(open(PATH, encoding='utf-8').read(), PATH, 'exec'), ns)
    ns['start_batch']({'HELLO': r'...\\samples\\HELLO\\HELLO-<id>.json', ...}, r'...\\status.json')

Each sign is baked on its own Blender timer tick (retarget_landmarks.bake_sample(path,
ghost=False)), so the UI and the MCP get a turn between bakes. After every sign the status
(done / errors / per-sign stats and motion_metrics lines) is written to `status_file` and kept
in bpy.app.driver_namespace['batch']. The baked actions get a fake user. The armature's action
and the scene frame range are restored when the queue is empty. stop_batch() empties the queue
after the current sign.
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


def start_batch(paths, status_file):
    sc = bpy.context.scene
    arm = bpy.data.objects['Bones']
    ad = arm.animation_data or arm.animation_data_create()
    queue = list(paths.items())
    state = {'total': len(queue), 'queue': [q[0] for q in queue], 'running': None, 'done': {},
             'errors': {}, 'started': time.strftime('%H:%M:%S'),
             '_restore': (ad.action.name if ad.action else None, sc.frame_start, sc.frame_end),
             '_queue': queue}
    bpy.app.driver_namespace['batch'] = state

    def step():
        q = state['_queue']
        if not q:
            name, fs, fe = state['_restore']
            ad.action = bpy.data.actions.get(name) if name else None
            sc.frame_start, sc.frame_end = fs, fe
            state['running'] = 'finished'
            state['finished'] = time.strftime('%H:%M:%S')
            _write(state, status_file)
            return None
        lab, path = q.pop(0)
        state['running'] = lab
        state['queue'] = [x[0] for x in q]
        t = time.time()
        try:
            rl = _load('retarget_landmarks.py')
            st = rl['bake_sample'](path, ghost=False)
            st = {k: v for k, v in st.items() if k not in ('contact_gaps', 'face_gaps')}
            st['metrics'] = _load('motion_metrics.py')['compare']([st['action']])
            st['sec'] = round(time.time() - t)
            st['file'] = os.path.basename(path)
            bpy.data.actions[st['action']].use_fake_user = True
            state['done'][lab] = st
        except Exception:
            import traceback
            state['errors'][lab] = traceback.format_exc()[-1500:]
        _write(state, status_file)
        return 0.5

    _write(state, status_file)
    bpy.app.timers.register(step, first_interval=0.5)
    return {'queued': state['queue']}


def stop_batch():
    st = bpy.app.driver_namespace.get('batch')
    if st:
        st['_queue'].clear()
    return {'stopping_after': st['running'] if st else None}
