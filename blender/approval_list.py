"""SignSync - rewrite the measured columns of renders/retarget/approval/APPROVAL_LIST.md.

Take, Hands, Frames, Contact and Auto flags are rebuilt for every sign from a bake status JSON
(bake_sample results per sign) and a metrics JSON ({sign: {'metrics': motion_metrics.metrics,
'fingers': motion_metrics.finger_report, 'hand_gap': fix_jobs.hand_gap_report or None}}); the
Notes and OK columns (the owner's) are kept as they are. Plain Python, no Blender needed:

    py approval_list.py <bake_status.json> <metrics.json> [<header note>]
"""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
LIST = os.path.join(HERE, 'renders', 'retarget', 'approval', 'APPROVAL_LIST.md')

BODY_MM = 4.0
OTHER_ARM_MM = 15.0
ARMPIT_VERTS = 20
WRIST_ACC = 15.0
TWIST_VEL = 12.0
FINGER_ACC = 30.0
ELBOW_ACC = 18.0
SHORT_TAKE = 40
TOUCH_MM = 5.0
HAND_OVERLAP_MM = 1.0
FINGER_PEN_MM = 1.0
DRIFT_DEG = 10.0


def take_name(path):
    b = os.path.splitext(os.path.basename(path or ''))[0]
    m = re.match(r'(.+?-[0-9a-f]{8})[0-9a-f-]*$', b)
    return m.group(1) if m else b


def flags(r, m):
    out = []
    bp = (r.get('body_penetration_m') or {}).get('max') or 0.0
    if bp * 1000 > BODY_MM:
        out.append('body penetration %d mm' % round(bp * 1000))
    oa = (r.get('other_arm_overlap_m') or {}).get('max') or 0.0
    if oa * 1000 > OTHER_ARM_MM:
        out.append('hand in other arm %d mm' % round(oa * 1000))
    v = (r.get('shoulder_joint_overlap_m') or {}).get('max_verts_over_1cm') or 0
    if v > ARMPIT_VERTS:
        out.append('armpit overlap %d verts' % v)
    mt = m.get('metrics') or {}
    for s in 'LR':
        d = mt.get(s) or {}
        if d.get('idle'):
            continue
        if d['wrist_acc'][1] > WRIST_ACC:
            out.append('%s wrist accel %d' % (s, round(d['wrist_acc'][1])))
        if d['twist_vel'][1] > TWIST_VEL:
            out.append('%s wrist twist %d°/frame' % (s, round(d['twist_vel'][1])))
        if d['finger_acc'][1] > FINGER_ACC:
            out.append('%s finger accel %d' % (s, round(d['finger_acc'][1])))
        if d['elbow_acc'][1] > ELBOW_ACC:
            out.append('%s elbow accel %d' % (s, round(d['elbow_acc'][1])))
    fr = m.get('fingers') or {}
    for s in 'LR':
        d = fr.get(s) or {}
        if d.get('idle') or not d:
            continue
        if d.get('palm_mm', 0) > FINGER_PEN_MM:
            out.append('%s finger in palm %s mm' % (s, d['palm_mm']))
        if d.get('finger_mm', 0) > FINGER_PEN_MM:
            out.append('%s finger in finger %s mm' % (s, d['finger_mm']))
        if d.get('drift_deg', 0) > DRIFT_DEG:
            out.append('%s held shape drift %s°' % (s, d['drift_deg']))
    if r.get('frames', 99) < SHORT_TAKE:
        out.append('short take %d frames' % r['frames'])
    it = {k: v for k, v in (r.get('impossible_twist_frames') or {}).items() if v}
    if it:
        out.append('impossible twist frames %s' % it)
    for t in r.get('spot_touches') or []:
        g = t['gap_mm'].get('min')
        if g is not None and g > TOUCH_MM:
            out.append('touch %s %d mm off' % (t['spot'], round(g)))
    for t in r.get('hand_touches') or []:
        g = t['gap_mm'].get('min')
        if g is not None and g > TOUCH_MM:
            out.append('hand touch %s-%s %d mm off' % (t['point'], t['other_point'], round(g)))
    hg = m.get('hand_gap')
    if hg and hg['min_mm'] < -HAND_OVERLAP_MM:
        out.append('hands overlap %s mm (%d frames)' % (-hg['min_mm'], len(hg['overlap_frames'])))
    return '; '.join(out) or '—'


def hands(m):
    mt = m.get('metrics') or {}
    act = [s for s in 'LR' if not (mt.get(s) or {}).get('idle')]
    return 'both' if len(act) == 2 else (act[0] if act else '—')


def rewrite(status_path, metrics_path, note=None, path=LIST):
    st = json.load(open(status_path, encoding='utf-8'))
    done = st['done'] if isinstance(st['done'], dict) else {d['job']['label']: d['result'] for d in st['done']}
    mets = json.load(open(metrics_path, encoding='utf-8'))
    lines = open(path, encoding='utf-8').read().split('\n')
    out, n = [], 0
    for ln in lines:
        m = re.match(r'^\| ([A-Z][A-Za-z0-9_\-]*) \| ', ln)
        if m and m.group(1) in done and m.group(1) != 'Sign':
            lab = m.group(1)
            cells = ln.split(' | ')
            # cells: '| Sign', Take, Hands, Frames, Contact, Auto flags, Notes, 'OK |'
            r, mm = done[lab], mets.get(lab, {})
            cells[1] = take_name(r.get('file') or mm.get('source') or cells[1])
            cells[2] = hands(mm)
            cells[3] = '%d → %d' % (r['frames'], r['frame_end'])
            cells[4] = '%d / %d' % (r.get('contact_frames', 0), r.get('face_contact_frames', 0))
            cells[5] = flags(r, mm)
            ln = ' | '.join(cells)
            n += 1
        out.append(ln)
    text = '\n'.join(out)
    if note:
        text = re.sub(r'\*\*2026-12-08:\*\* the 28 signs.*?\(finger numbers for them are current in `FINGER_METRICS.md`\)\. ',
                      note + ' ', text, flags=re.S)
    open(path, 'w', encoding='utf-8', newline='\n').write(text)
    return n


if __name__ == '__main__':
    print(rewrite(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else None), 'rows')
