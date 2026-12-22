import runpy,bpy,os
d=os.path.dirname(bpy.data.filepath)
j=runpy.run_path('fix_jobs.py')
j['frame_sheet']([('YESTERDAY',f) for f in (55,95,101,110)]+[('NOT_FINE',f) for f in (38,85)]+[('AGAIN',f) for f in (67,80)],d+'/contacts.png',scale=.99,z=1.45,pct=42,cols=4)
exec(open(os.path.dirname(d)+'/watch.py').read())
