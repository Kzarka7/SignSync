import bpy,os,runpy,math
from mathutils import Vector
base=os.path.dirname(bpy.data.filepath)
exec(open(base+'/check.py').read().split('for l in')[0])
sc=bpy.context.scene
def ramp(f,a,b,c,e):
 return .5-.5*math.cos(math.pi*max(0,min(1,(f-a)/(b-a),(e-f)/(e-c))))
def move(delta):
 u,r,h=[a.pose.bones[n+'.R'] for n in ('upper_arm','forearm','hand')]
 S,E,W=[b.head.copy() for b in (u,r,h)]
 H=h.matrix.copy();R=r.matrix.copy()
 D=W+delta-S
 x=(u.length**2-r.length**2+D.length_squared)/(2*D.length)
 P=S+x*D.normalized()+math.sqrt(u.length**2-x*x)*(E-S-(E-S).project(D)).normalized()
 for b,M,V,T in [(u,u.matrix.copy(),E-S,P-S),(r,R,W-E,W+delta-P),(h,H,None,None)]:
  q=b.rotation_quaternion.copy()
  if V is not None:M=V.rotation_difference(T).to_matrix().to_4x4()@M
  M.translation=b.head
  b.matrix=M
  b.rotation_quaternion.make_compatible(q)
  b.keyframe_insert('rotation_quaternion',frame=sc.frame_current)
  bpy.context.view_layer.update()
for l,F in [('YESTERDAY',range(36,86)),('NOT_FINE',range(22,50)),('AGAIN',range(63,71))]:
 a.animation_data.action=bpy.data.actions['sign_'+l]
 for f in F:
  sc.frame_set(f)
  if l=='YESTERDAY':
   delta=Vector((.006,.011,0))*ramp(f,40,47,69,75)+Vector((0,-.009,0))*ramp(f,77,81,81,85)
  elif l=='NOT_FINE':delta=Vector((0,-.0015,-.0015))*ramp(f,22,26,45,50)
  else:delta=Vector((0,-.0003,.001))*ramp(f,64,67,67,70)
  if delta.length:move(delta)
bpy.ops.wm.save_as_mainfile(filepath=base+'/final/candidate.blend')
exec(open(base+'/check.py').read())
