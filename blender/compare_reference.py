"""
SignSync - compare the mannequin silhouette against the reference turnaround.

Run inside Blender after build_mannequin.py:
    import runpy; runpy.run_path(r".../compare_reference.py", run_name="cmp")["compare"](out_dir)

For each view (front / side / back) it:
  1. renders the model with an orthographic camera at the reference scale
     (reference/reference.json: px_per_m, 1.80 m figure),
  2. places the reference crop on a canvas of the same size, feet aligned,
  3. builds silhouette masks for both and reports, every 5 cm of height, the
     outer width of each (meters) and the difference,
  4. writes an overlay PNG: white = both, red = reference only, cyan = model only.

Also adds orthographic image references (empties) to the scene in a separate
"Mannequin_Reference" collection, so Front / Left / Back views show the drawing
behind the model. The build script never deletes that collection.
"""

import json
import math
import os

import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
REF_DIR = os.path.join(HERE, "reference")
REF_COL = "Mannequin_Reference"
CANVAS_W, CANVAS_H = 600, 1000
CENTER_Z = 0.9

# camera position, ref empty location/rotation for each view.
# side: the reference faces right, which matches Blender's LEFT view (camera at -X).
VIEWS = {
    "front": {"cam": Vector((0, -10, CENTER_Z)), "empty_loc": Vector((0, 0.6, 0)),
              "empty_rot": (math.radians(90), 0, 0)},
    "side": {"cam": Vector((-10, 0, CENTER_Z)), "empty_loc": Vector((0.6, 0, 0)),
             "empty_rot": (math.radians(90), 0, math.radians(-90))},
    "back": {"cam": Vector((0, 10, CENTER_Z)), "empty_loc": Vector((0, -0.6, 0)),
             "empty_rot": (math.radians(90), 0, math.radians(180))},
}


def load_meta():
    with open(os.path.join(REF_DIR, "reference.json")) as f:
        return json.load(f)


def load_rgba(path):
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size
    a = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)   # row 0 = bottom
    bpy.data.images.remove(img)
    return a


def save_rgb(path, rgb):
    h, w = rgb.shape[:2]
    img = bpy.data.images.new(os.path.basename(path), w, h, alpha=True)
    rgba = np.concatenate([rgb, np.ones((h, w, 1), np.float32)], axis=2)
    img.pixels[:] = rgba.ravel()
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


def add_reference_empties(meta):
    """Orthographic-only image references behind the model (re-runnable)."""
    col = bpy.data.collections.get(REF_COL)
    if col is None:
        col = bpy.data.collections.new(REF_COL)
        bpy.context.scene.collection.children.link(col)
    pxm = meta["px_per_m"]
    for name, cfg in VIEWS.items():
        p = meta["panels"][name]
        cw, ch = p["crop_size"]
        fx0, fx1 = p["fig_x"]
        fy0 = p["fig_y_bottom_based"][0]
        ob_name = "Ref_" + name
        ob = bpy.data.objects.get(ob_name)
        if ob is None:
            ob = bpy.data.objects.new(ob_name, None)
            col.objects.link(ob)
        img = bpy.data.images.load(os.path.join(REF_DIR, name + ".png"), check_existing=True)
        ob.empty_display_type = "IMAGE"
        ob.data = img
        ob.empty_display_size = max(cw, ch) / pxm          # larger side, meters
        # offset so the image's figure-center / feet sit at the object origin
        ob.empty_image_offset = (-((fx0 + fx1) / 2) / cw, -fy0 / ch)
        ob.empty_image_depth = "BACK"
        ob.empty_image_side = "FRONT"
        ob.show_empty_image_perspective = False            # orthographic views only
        ob.show_empty_image_orthographic = True
        ob.use_empty_image_alpha = True
        ob.color[3] = 0.6
        ob.location = cfg["empty_loc"]
        ob.rotation_euler = cfg["empty_rot"]
        ob.hide_render = True
        ob.hide_select = True
    return col


def mask_from(rgb, bg, thresh):
    diff = np.abs(rgb - np.asarray(bg, np.float32)).max(axis=2)
    m = diff > thresh
    # drop horizontal grid / axis lines: they reach both edges of the crop,
    # where the figure (padded by 30 px) never is
    edge = 6
    line_rows = m[:, :edge].any(axis=1) & m[:, -edge:].any(axis=1)
    m[line_rows] = False
    m[:, :edge] = False
    m[:, -edge:] = False
    return m


def close_mask(m, r=2):
    """
    Morphological closing (4-neighbour, r steps): fills thin interior ink lines,
    which are near-black like the background and would otherwise punch holes in
    the silhouette (both in the drawing and in the model's painted seams).
    """
    def grow(a):
        g = a.copy()
        g[1:] |= a[:-1]
        g[:-1] |= a[1:]
        g[:, 1:] |= a[:, :-1]
        g[:, :-1] |= a[:, 1:]
        return g
    out = m.copy()
    for _ in range(r):
        out = grow(out)
    for _ in range(r):
        out = ~grow(~out)
    return out


def iou_best_shift(r_mask, m_mask, span=60):
    best = (0, -1.0)
    for dx in range(-span, span + 1):
        sh = np.roll(r_mask, dx, axis=1)
        inter = np.logical_and(sh, m_mask).sum()
        union = np.logical_or(sh, m_mask).sum()
        iou = inter / max(union, 1)
        if iou > best[1]:
            best = (dx, iou)
    return best


def render_view(view, pxm, out_png):
    sc = bpy.context.scene
    cam = sc.camera
    saved = (cam.location.copy(), cam.rotation_euler.copy(), cam.data.type,
             cam.data.ortho_scale, sc.render.resolution_x, sc.render.resolution_y,
             sc.render.resolution_percentage, sc.render.filepath)
    ground = bpy.data.objects.get("Mannequin_Ground")
    g_hidden = ground.hide_render if ground else None
    try:
        if ground:
            ground.hide_render = True
        cam.data.type = "ORTHO"
        cam.data.ortho_scale = CANVAS_H / pxm
        sc.render.resolution_x, sc.render.resolution_y = CANVAS_W, CANVAS_H
        sc.render.resolution_percentage = 100
        cfg = VIEWS[view]
        cam.location = cfg["cam"]
        target = Vector((0, 0, CENTER_Z))
        cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = out_png
        bpy.ops.render.render(write_still=True)
    finally:
        (cam.location, cam.rotation_euler, cam.data.type, cam.data.ortho_scale,
         sc.render.resolution_x, sc.render.resolution_y,
         sc.render.resolution_percentage, sc.render.filepath) = saved
        if ground:
            ground.hide_render = g_hidden
    return load_rgba(out_png)[..., :3]


def runs(row):
    xs = np.flatnonzero(row)
    if xs.size == 0:
        return []
    out, start = [], xs[0]
    for a, b in zip(xs[:-1], xs[1:]):
        if b != a + 1:
            out.append((start, a))
            start = b
    out.append((start, xs[-1]))
    return out


def compare(out_dir, views=("front", "side", "back")):
    meta = load_meta()
    pxm = meta["px_per_m"]
    add_reference_empties(meta)
    feet_row = int(round(CANVAS_H / 2 - CENTER_Z * pxm))      # bottom-based row of z=0
    report = {}
    for view in views:
        model = render_view(view, pxm, os.path.join(out_dir, f"cmp_model_{view}.png"))
        bg_model = model[2, 2]
        m_mask = mask_from(model, bg_model, 0.05)

        p = meta["panels"][view]
        ref = load_rgba(os.path.join(REF_DIR, view + ".png"))[..., :3]
        r_mask_crop = mask_from(ref, ref[2, 2], 0.07)
        fx0, fx1 = p["fig_x"]
        fy0 = p["fig_y_bottom_based"][0]

        # horizontal alignment: front/back by figure center, side by bbox center
        if view == "side":
            cols = np.flatnonzero(m_mask.any(axis=0))
            m_cx = (cols.min() + cols.max()) / 2
        else:
            m_cx = CANVAS_W / 2
        ox = int(round(m_cx - (fx0 + fx1) / 2))
        oy = feet_row - fy0
        canvas_ref = np.zeros((CANVAS_H, CANVAS_W, 3), np.float32)
        r_mask = np.zeros((CANVAS_H, CANVAS_W), bool)
        ch, cw = ref.shape[:2]
        ys0, xs0 = max(0, oy), max(0, ox)
        ys1, xs1 = min(CANVAS_H, oy + ch), min(CANVAS_W, ox + cw)
        canvas_ref[ys0:ys1, xs0:xs1] = ref[ys0 - oy:ys1 - oy, xs0 - ox:xs1 - ox]
        r_mask[ys0:ys1, xs0:xs1] = r_mask_crop[ys0 - oy:ys1 - oy, xs0 - ox:xs1 - ox]

        # refine horizontal alignment: shift the reference to maximize overlap (IoU).
        # iou_raw = the original metric (ink lines count as holes), kept for
        # continuity with earlier numbers; iou = with thin lines closed.
        raw = iou_best_shift(r_mask, m_mask)
        r_mask, m_mask = close_mask(r_mask), close_mask(m_mask)
        best = iou_best_shift(r_mask, m_mask)
        r_mask = np.roll(r_mask, best[0], axis=1)
        canvas_ref = np.roll(canvas_ref, best[0], axis=1)

        # overlay image
        ov = np.zeros((CANVAS_H, CANVAS_W, 3), np.float32) + 0.12
        ov[r_mask & m_mask] = (0.92, 0.92, 0.92)
        ov[r_mask & ~m_mask] = (0.85, 0.15, 0.15)
        ov[~r_mask & m_mask] = (0.15, 0.75, 0.85)
        save_rgb(os.path.join(out_dir, f"cmp_overlay_{view}.png"), ov)
        # side-by-side: reference | model
        save_rgb(os.path.join(out_dir, f"cmp_pair_{view}.png"),
                 np.concatenate([canvas_ref, model], axis=1))

        rows = []
        for zi in range(1, 36):
            z = zi * 0.05
            r = int(round(feet_row + z * pxm))
            rr, mr = runs(r_mask[r]), runs(m_mask[r])
            rw = (rr[-1][1] - rr[0][0]) / pxm if rr else 0.0
            mw = (mr[-1][1] - mr[0][0]) / pxm if mr else 0.0
            rows.append({
                "z": round(z, 2), "ref_w": round(rw, 3), "model_w": round(mw, 3),
                "diff": round(mw - rw, 3),
                "ref_runs": [[round((a - m_cx) / pxm, 3), round((b - m_cx) / pxm, 3)] for a, b in rr],
                "model_runs": [[round((a - m_cx) / pxm, 3), round((b - m_cx) / pxm, 3)] for a, b in mr],
            })
        report[view] = {"shift_px": best[0], "iou": round(float(best[1]), 4),
                        "iou_raw": round(float(raw[1]), 4), "rows": rows}
    with open(os.path.join(out_dir, "cmp_report.json"), "w") as f:
        json.dump(report, f, indent=1)
    return report
