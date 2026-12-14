"""SignSync - add/replace entries in sign_overrides.json and write it back in its compact layout
(one sign per block, one op per line). Run with Python 3 outside Blender:
    py ov_tool.py <entries.json>     (a {"LABEL": entry} file; entries replace existing ones)
"""
import json
import sys

PATH = 'sign_overrides.json'


def dump(data):
    out = ['{', '  "version": %d,' % data['version'], '  "about": %s,' % json.dumps(data['about']), '  "signs": {']
    items = list(data['signs'].items())
    for k, (lab, e) in enumerate(items):
        ops = e.get('ops', [])
        lines = ['    %s: {"note": %s,' % (json.dumps(lab), json.dumps(e.get('note', '')))]
        if len(ops) == 1:
            lines.append('      "ops": [%s]}' % json.dumps(ops[0]))
        else:
            lines.append('      "ops": [')
            for j, o in enumerate(ops):
                lines.append('        %s%s' % (json.dumps(o), ',' if j < len(ops) - 1 else ''))
            lines.append('      ]}')
        if k < len(items) - 1:
            lines[-1] += ','
        out.extend(lines)
    out += ['  }', '}']
    return '\n'.join(out) + '\n'


if __name__ == '__main__':
    data = json.load(open(PATH, encoding='utf-8'))
    for a in sys.argv[1:]:
        data['signs'].update(json.load(open(a, encoding='utf-8')))
    open(PATH, 'w', encoding='utf-8', newline='\n').write(dump(data))
    print(len(data['signs']), 'signs')
