import bpy,runpy,os
d=os.path.dirname(bpy.data.filepath)
v=runpy.run_path('review_render.py')
for l in ['YESTERDAY','NOT_FINE','AGAIN']:
 print(l,bpy.data.actions['sign_'+l].frame_range[:],flush=True)
 print(v['review_video'](l,d,50),flush=True)
