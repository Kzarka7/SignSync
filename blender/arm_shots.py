"""Fixed orthographic close-ups of the right arm for before/after checks.

Run inside Blender:
    import runpy
    S = runpy.run_path(r".../arm_shots.py")
    S["shoot"](r"C:/out/dir", "before")      # -> before_<view>.png per view
Line Art and the Arm_Old collections are hidden for the render and restored
afterwards; the scene camera, resolution and output path are restored too.
"""
import math
import os
import bpy
from mathutils import Vector, Euler

# (name, camera location, rotation (deg), ortho scale), looking at the right arm
# (x < 0). Center ~(-0.25, 0.01, 1.20).
VIEWS = [
    ("side", (-3.0, 0.01, 1.20), (90, 0, -90), 0.62),       # from the figure's right
    ("front", (-0.25, -3.0, 1.20), (90, 0, 0), 0.62),
    ("back", (-0.25, 3.0, 1.20), (90, 0, 180), 0.62),
    ("f34", (-2.37, -2.37, 1.20), (90, 0, -45), 0.62),      # front 3/4
    ("b34", (-2.37, 2.37, 1.20), (90, 0, -135), 0.62),      # back 3/4
]


def shoot(out_dir, prefix, views=None, res=(700, 900)):
    os.makedirs(out_dir, exist_ok=True)
    sc = bpy.context.scene
    r = sc.render
    saved = dict(cam=sc.camera, rx=r.resolution_x, ry=r.resolution_y,
                 rp=r.resolution_percentage, fp=r.filepath)
    hide = []
    for o in bpy.data.objects:
        if o.type in ("GPENCIL", "GREASEPENCIL") and not o.hide_render:
            hide.append(o)
    for cn in ("Arm_Old_L", "Arm_Old_R", "Mannequin_Reference"):
        c = bpy.data.collections.get(cn)
        if c:
            for o in c.all_objects:
                if not o.hide_render:
                    hide.append(o)
    cd = bpy.data.cameras.new("_ArmShotCam")
    cd.type = "ORTHO"
    cam = bpy.data.objects.new("_ArmShotCam", cd)
    sc.collection.objects.link(cam)
    done = []
    try:
        for o in hide:
            o.hide_render = True
        sc.camera = cam
        r.resolution_x, r.resolution_y, r.resolution_percentage = res[0], res[1], 100
        todo = [v for v in VIEWS if not views or v[0] in views]
        todo += [v for v in (views or []) if isinstance(v, tuple)]   # custom (name, loc, rot, scale)
        for name, loc, rot, scale in todo:
            cam.location = Vector(loc)
            cam.rotation_euler = Euler([math.radians(a) for a in rot])
            cd.ortho_scale = scale
            r.filepath = os.path.join(out_dir, f"{prefix}_{name}.png")
            bpy.ops.render.render(write_still=True)
            done.append(r.filepath)
    finally:
        for o in hide:
            o.hide_render = False
        sc.camera = saved["cam"]
        r.resolution_x, r.resolution_y = saved["rx"], saved["ry"]
        r.resolution_percentage, r.filepath = saved["rp"], saved["fp"]
        bpy.data.objects.remove(cam)
        bpy.data.cameras.remove(cd)
    return done
