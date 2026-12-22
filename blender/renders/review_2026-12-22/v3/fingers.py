import bpy,runpy,json,os
d=os.path.dirname(bpy.data.filepath)
m=runpy.run_path('motion_metrics.py')
json.dump([m['finger_report']('sign_'+l) for l in ['YESTERDAY','NOT_FINE','AGAIN']],open(d+'/fingers.json','w'))
