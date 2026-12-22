"""SignSync - rank signs by how bad their faults are (SIGN_FIX_PLAN.md stage 8). Plain Python.

    python rank_signs.py MEASURE.jsonl... --out SEVERITY.csv [--md SEVERITY.md]
    python rank_signs.py --compare OLD.jsonl... --with NEW.jsonl... [--out FILE.md]    (release check)

Input lines come from the measuring script (metrics + jump_report + finger_report + surface_check).
Severity = sum over the exceeded limits of value / limit, each capped at 10. A sign with an elbow
acceleration above 60 goes to the top group whatever its score. The compare form lists, per sign,
what got better, what got worse (by more than the tolerance) and what is still over a limit.
"""
import csv
import json
import sys

# measure: (limit, tolerance for "worse")
LIMITS = {'wrist_acc': (15, 1.5), 'elbow_acc': (18, 1.5), 'wrist_jerk': (29.4, 3), 'twist_vel': (12, 1.5),
          'finger_acc': (30, 3), 'palm_mm': (1, 0.3), 'finger_mm': (1, 0.3), 'drift_deg': (10, 2),
          'body_cross_mm': (4, 0.5), 'hands_cross_mm': (1.5, 0.5)}
ELBOW_TOP = 60


def read(paths):
    rows = {}
    for p in paths:
        for line in open(p, encoding='utf-8'):
            if line.strip():
                r = json.loads(line)
                rows[r['sign']] = r
    return rows


def values(r):
    out = {}
    for s in 'LR':
        m = r['m'][s]
        if m.get('idle'):
            continue
        v = {k: m[k][1] for k in ('wrist_acc', 'elbow_acc', 'wrist_jerk', 'twist_vel', 'finger_acc')}
        v.update({k: r['f'][s][k] for k in ('palm_mm', 'finger_mm', 'drift_deg')})
        for k, x in v.items():
            out[k] = max(out.get(k, 0), x)
    out['body_cross_mm'] = max([e['depth_mm'] for k, e in r['s'].items() if k.endswith('body')], default=0)
    out['hands_cross_mm'] = max([e['depth_mm'] for k, e in r['s'].items() if not k.endswith('body')], default=0)
    return out


def where(r, part):
    best = None
    for s in 'LR':
        j = r['j'][s]
        if not j.get('idle') and (best is None or j[part]['acc'] > best[0]):
            best = (j[part]['acc'], '%s f%d %s, step %s mm' % (s, j[part]['acc_frame'], j[part]['acc_where'], j[part]['step_mm']))
    return best[1] if best else ''


def severity(v):
    return round(sum(min(10, v[k] / lim) for k, (lim, _) in LIMITS.items() if v[k] > lim), 1)


def rank(rows):
    out = [(v['elbow_acc'] > ELBOW_TOP, severity(v), sign, v, rows[sign]) for sign, v in ((s, values(r)) for s, r in rows.items())]
    return sorted(out, key=lambda x: (-x[0], -x[1], x[2]))


def main(a):
    out = a[a.index('--out') + 1] if '--out' in a else None
    if a[0] == '--compare':
        end = a.index('--out') if out else len(a)
        w = a.index('--with')
        old, new = read(a[1:w]), read(a[w + 1:end])
        lines = ['| Sign | Severity | Better | Worse | Still over the limit |', '|---|---|---|---|---|']
        for s in sorted(new):
            o, n = values(old[s]), values(new[s])
            f = lambda ks: ', '.join('%s %.1f → %.1f' % (k, o[k], n[k]) for k in ks) or '—'
            lines.append('| %s | %.1f → %.1f | %s | %s | %s |' % (
                s, severity(o), severity(n), f([k for k, (_, t) in LIMITS.items() if o[k] - n[k] > t]),
                f([k for k, (_, t) in LIMITS.items() if n[k] - o[k] > t]),
                ', '.join('%s %.1f' % (k, n[k]) for k, (lim, _) in LIMITS.items() if n[k] > lim) or '—'))
        text = '\n'.join(lines) + '\n'
        open(out, 'w', encoding='utf-8', newline='\n').write(text) if out else print(text)
        return
    rows = rank(read([x for x in a[:a.index('--out')]]))
    with open(out, 'w', encoding='utf-8', newline='') as fh:
        w = csv.writer(fh)
        w.writerow(['rank', 'sign', 'top_group', 'severity', *LIMITS, 'elbow_peak', 'wrist_peak', 'crossings'])
        for i, (top, sev, s, v, r) in enumerate(rows, 1):
            w.writerow([i, s, top, sev, *(round(v[k], 1) for k in LIMITS), where(r, 'elbow'), where(r, 'wrist'),
                        '; '.join('%s %s mm @%s (%d frames)' % (k, e['depth_mm'], e['at'], len(e['frames'])) for k, e in r['s'].items())])


if __name__ == '__main__':
    main(sys.argv[1:])
