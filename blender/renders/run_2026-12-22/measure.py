"""blender -b FILE --python measure.py -- OUT.jsonl LABEL...   (one JSON line per sign, resumable)"""
import bpy,sys,os,json,time
H=r'C:\Users\johng\Documents\Softwares\SignSync\blender'
def load(n):
    ns={};p=os.path.join(H,n);exec(compile(open(p,encoding='utf8').read(),p,'exec'),ns);return ns
def measure(mm,sc,l,fv=None,name=None):
    a=name or 'sign_'+l;mm['ensure_lead'](a)
    ob=bpy.data.objects['UE_Mannequin'];mods=[m for m in ob.modifiers if m.type=='ARMATURE']
    for m in mods:m.show_viewport=False
    try:r={'sign':l,'m':mm['metrics'](a),'j':mm['jump_report'](a),'f':mm['finger_report'](a)}
    finally:
        for m in mods:m.show_viewport=True
    r['s']=sc['surface_check'](a,faces_verts=fv);return r
if __name__=='__main__':
    args=sys.argv[sys.argv.index('--')+1:];out=args[0]
    done={json.loads(x)['sign'] for x in open(out)} if os.path.exists(out) else set()
    mm=load('motion_metrics.py');sc=load('surface_check.py');fv=sc['_groups'](bpy.data.objects['UE_Mannequin'])
    for l in args[1:]:
        if l in done:continue
        t=time.time();r=measure(mm,sc,l,fv);r['sec']=round(time.time()-t,1)
        with open(out,'a') as h:h.write(json.dumps(r)+'\n')
        print('M',l,r['sec'],flush=True)
