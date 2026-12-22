import bpy,os,runpy
from mathutils.bvhtree import BVHTree as B
d=os.path.dirname(bpy.data.filepath)
a=bpy.data.objects['Bones'];m=bpy.data.objects['UE_Mannequin']
dom=[m.vertex_groups[max(v.groups,key=lambda g:g.weight).group].name if v.groups else '' for v in m.data.vertices]
print(set(dom),flush=True)
def group(n):
 if n.startswith(('hand','thumb','index','middle','ring','pinky')):return n[-1]
 if n.startswith(('forearm','upper_arm')):return 'arm'+n[-1]
 return 'body'
g=list(map(group,dom))
faces={k:[tuple(p.vertices) for p in m.data.polygons if max(set(g[i] for i in p.vertices),key=lambda b:(sum(g[i]==b for i in p.vertices),b))==k] for k in set(g)}
print({k:len(f) for k,f in faces.items()},flush=True)
for l in ['YESTERDAY','NOT_FINE','AGAIN']:
 a.animation_data.action=act=bpy.data.actions['sign_'+l]
 with open(d+'/'+l+'.seams.txt','w') as out:
  for fr in range(1,int(act.frame_range[1])+1):
   bpy.context.scene.frame_set(fr)
   ob=m.evaluated_get(bpy.context.evaluated_depsgraph_get())
   assert len(ob.data.vertices)==len(dom)
   v=[ob.matrix_world@x.co for x in ob.data.vertices]
   t={k:B.FromPolygons(v,f) for k,f in faces.items()}
   cross=[x+y for x,y in [('R','body'),('L','body'),('R','L'),('R','armL'),('L','armR')] if t[x].overlap(t[y])]
   k='L' if l=='AGAIN' else 'body'
   def nearest(prefix):
    return min((round(h[3]*1000,2),dom[i],dom[faces[k][h[2]][0]]) for i in range(len(v)) if g[i]=='R' and dom[i].startswith(prefix) for h in [t[k].find_nearest(v[i])])
   print(fr,*nearest(''),*nearest('thumb'),cross,file=out,flush=True)


