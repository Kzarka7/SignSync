import bpy
a=bpy.data.objects['Bones'];a.animation_data.action=bpy.data.actions['sign_YESTERDAY']
for f in [55,81,93,110]:
 bpy.context.scene.frame_set(f)
 for n in ['upper_arm.R','forearm.R','hand.R','thumb_03.R','clavicle.R']:
  b=a.pose.bones[n]; print(f,n,b.parent.name,b.rotation_mode,tuple(round(x,3) for x in a.matrix_world@b.head),tuple(round(x,3) for x in a.matrix_world@b.tail),len(b.constraints))
print(a.matrix_world)
