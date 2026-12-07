"""Rebuild the live scene's Deltoid.L/.R meshes: flat top sloping down from the
trapezius to a sharp outer corner, near-vertical outer wall, lower part
narrowing onto the upper arm (thin panel step), inner top edge meeting the
trapezius. Swaps mesh data on the existing objects (modifiers, parenting kept).
Run with the rig in rest pose."""
import math
import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

V = lambda *a: Vector(a)

# Defaults = the version installed on 2026-12-02 (run(M) with no overrides):
# the top arcs up from the neck and rolls into a rounded outer corner; the
# neck piece's wings reach the deltoid's top inner corner; the inner edge
# slants down to a "<" at the chest plate's top corner; below that the deltoid
# sits behind the plate's edge with a small gap (reference chest_front.png).
P = dict(
    R_OUT=0.092, R_IN=0.060, R_FRONT=0.081, R_BACK=0.081, PLAN_SQ=2.3, PLAN_SQ_IN=3.0,
    YOKE_EXT=0.035, YOKE_DROP=0.005,                    # neck piece wing tips: further out, a bit lower
    # inner edge: "<" -> top corner (0.138, tucked ~8 mm behind the plate's top corner
    # at 0.1455 after its armpit cut, so no red shows there; top corner stays 0.176)
    X_WALL=0.138, WALL_SLANT=0.038, WALL_Z0=1.478, WALL_Z1=1.51,
    CLAMP_WALL=True,                                    # whole inner side kept outside that edge
    # deltoid sits behind the red core up to 6 mm outside the chest plate edge, so a
    # strip of red shows between them (with the plate's notch, recut_torso_plate_live)
    # (the per-vertex push behind the plate, GAP_X, folded the shell into a slit seen
    # from below; off since 2026-12-02 in favour of TUCK, which pulls the front-inner
    # columns in as a whole: radius scale by plan angle, +90 = front)
    GAP_X=None, RAMP_X=0.02, Y_HIDE=-0.012,
    # (was 0.8 / 0.72 / 0.9: wide red strip; now closer to the torso, thin red line)
    TUCK=[(50, 1.0), (90, 0.85), (125, 0.79), (160, 0.92), (180, 1.0)],
    # pull-in factor by world z, fitted (gap_R view measurements) so the red gap to
    # the chest plate is an even ~4.5 mm along the shoulder (was 11.5 top, 2.9 middle,
    # 10.1 bottom)
    # back side: pulled in so a red recess runs down between the shoulder's back edge
    # and the back plate (reference side view); more toward the bottom (TUCK_H_BACK)
    TUCK_BACK=[(50, 1.0), (90, 0.86), (125, 0.78), (160, 0.9), (180, 1.0)],
    # lowest RIM_CLEAR of the shell stays >= GAP off the upper arm despite the tuck,
    # and the painted lower-edge line runs nearly all the way round (EDGE_BOT), so the
    # rim's outline shows on the inner side too
    RIM_CLEAR=0.035, EDGE_BOT=(-175, 175),
    TUCK_H_BACK=[(1.39, 1.6), (1.42, 1.4), (1.45, 1.0), (1.48, 0.6)],
    # (refitted for the rounder side shape: BOT_SIGNED / CURVE_Y / RC_FB / BULGE)
    TUCK_H=[(1.395, 0.733), (1.405, 0.733), (1.415, 1.248), (1.425, 1.38), (1.435, 1.268),
            (1.445, 0.951), (1.455, 0.633), (1.465, 0.419), (1.475, -0.165), (1.485, -0.2)],
    # optional: the pushed part hugs the red core (CORE_MARGIN < 0: that far inside it;
    # > 0: in front of it) within CORE_BAND of the plate edge, faded out over
    # CORE_ZTOP. Off: the core's curve made the target bumpy and the shell creased.
    CORE_MARGIN=None, CORE_BAND=1.0, CORE_ZTOP=None,
    # PUSH_SMOOTH: relax the push offsets over the grid (the push jumped 3-5 cm between
    # neighbouring columns and folded the shell into a slit / cavity); PUSH_KEEP
    # "gap": hold the full push only in the red strip beside the plate edge.
    PUSH_SMOOTH=20, PUSH_KEEP="gap",
    # that hidden part follows spine_02 (weight BODY_W, full from BODY_RAMP[0] inside
    # the plate edge to 0 at BODY_RAMP[1] outside), so on arm raises it stays on the
    # torso instead of poking white through the trapezius.
    BODY_W=1.0, BODY_RAMP=(-0.01, 0.006),
    SIL_Z=(1.472, 1.507),                               # painted front-view inner edge (z range)
    Z0=1.510, X0=0.176, SLOPE_X=0.12, CURVE_Y=4.0,      # top surface z(x, y) (CURVE_Y 2 -> 4: domed side view)
    ROLL_IN=0.6,                                        # top rolls down inside X0
    DOME=0.014, DOME_X1=0.282,                          # convex arc over the top (0 at X0 and DOME_X1)
    EDGE_IN=None,                                       # painted inner rim (plan angles), off
    BOT=[(0, 0.115), (20, 0.106), (45, 0.086), (70, 0.068), (90, 0.058), (120, 0.042),
         (150, 0.030), (180, 0.025)],                   # lower edge h by |theta|
    GAP=0.0035,                                         # outer surface above the arm at the edge
    H_BLEND=-0.02,                                      # wall starts narrowing onto the arm here
    # lower edge as a smooth curve by signed plan angle (+90 front): a soft U in side
    # view, lowest slightly to the front, front end lower than the back end
    # (reference side view); BOT (by |angle|, linear) made a V at the outside
    BOT_SIGNED=[(180, .025), (150, .030), (120, .044), (90, .064), (60, .092), (35, .110),
                (12, .118), (-12, .115), (-35, .102), (-60, .078), (-90, .052), (-120, .036),
                (-150, .028)],
    BULGE=0.02, BULGE_POW=1.2,                          # deltoid belly on the wall (0.014 -> 0.02)
    RC_OUT=0.015, RC_IN=0.003, FILLET_SEG=5,            # corner fillet: outer (rounded) .. inner
    RC_FB=0.03,                                         # rounder top corners at front / back
    THICK=(0.0025, 0.004),                              # inner band wall: bottom edge .. band top
    COLS=64, CAP_ROWS=6, WALL_ROWS=9, BAND_ROWS=4,
)


def smoothstep(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def interp(table, x):
    if x <= table[0][0]:
        return table[0][1]
    for (x0, y0), (x1, y1) in zip(table[:-1], table[1:]):
        if x <= x1:
            return y0 + (y1 - y0) * (x - x0) / (x1 - x0)
    return table[-1][1]


def stretch_yoke(ext, x_a=0.09, x_b=0.147, name="Neck_Yoke", drop=0.0):
    """Stretch the neck piece's shoulder wings outward by `ext` at the tips
    (0 inside |x| < x_a, ramping to full at x_b and beyond), so the red
    trapezius reaches the deltoid's top inner corner (reference). Always starts
    from the untouched mesh, kept once as <mesh>_orig (fake user)."""
    ob = bpy.data.objects[name]
    me = ob.data
    base_name = me.name + "_orig" if not me.name.endswith("_stretched") else \
        me.name.replace("_stretched", "_orig")
    orig = bpy.data.meshes.get(base_name)
    if orig is None:
        orig = me.copy()
        orig.name = base_name
        orig.use_fake_user = True
    if not me.name.endswith("_stretched"):
        me.name = base_name.replace("_orig", "_stretched")
    co = [0.0] * (len(orig.vertices) * 3)
    orig.vertices.foreach_get("co", co)
    mw = ob.matrix_world
    inv = mw.inverted()
    for i in range(0, len(co), 3):
        w = mw @ V(co[i], co[i + 1], co[i + 2])
        ax = abs(w.x)
        if ax > x_a:
            f = smoothstep(x_a, x_b, ax)
            w.x += math.copysign(ext * f, w.x)
            w.z -= drop * f                  # trapezius keeps sloping down to the tip
            loc = inv @ w
            co[i], co[i + 1], co[i + 2] = loc.x, loc.y, loc.z
    me.vertices.foreach_set("co", co)
    me.update()
    return {"mesh": me.name, "orig": orig.name}


def plate_silhouette(name="Torso_Plate", z0=1.37, z1=1.50, step=0.0025, x0=0.09, x1=0.26):
    """Front-view outer edge of the chest plate on the +X side: [(z, x_max)]
    for heights where the plate is present (rest pose, white faces only)."""
    o = bpy.data.objects.get(name)
    if o is None:
        return []
    vs = [o.matrix_world @ x.co for x in o.data.vertices]
    bvh = BVHTree.FromPolygons(vs, [tuple(f.vertices) for f in o.data.polygons
                                    if f.material_index == 0])
    def hit(x, z):                       # front half only (not the back plate)
        loc = bvh.ray_cast(V(x, -1.0, z), V(0, 1, 0))[0]
        return loc is not None and loc.y < 0.0
    out = []
    z = z0
    while z <= z1 + 1e-9:
        if hit(x0, z):
            lo, hi = x0, x1
            for _ in range(30):
                m = (lo + hi) / 2
                if hit(m, z):
                    lo = m
                else:
                    hi = m
            out.append((z, lo))
        elif out:
            break
        z += step
    return out


def build_left(M, p=P):
    rig = bpy.data.objects["Mannequin_Rig"]
    bones = rig.data.bones
    S = rig.matrix_world @ bones["upperarm.L"].head_local
    E = rig.matrix_world @ bones["upperarm.L"].tail_local
    a = (E - S).normalized()
    v = V(0, -1, 0)
    v = (v - a * a.dot(v)).normalized()                 # front
    u = v.cross(a).normalized()                         # outside
    if u.x < 0:
        u = -u

    arm_ob = bpy.data.objects["UpperArm_Shell.L"]
    ink_mat = len(arm_ob.data.materials) - 2            # painted ink slot (black)
    vs = [arm_ob.matrix_world @ x.co for x in arm_ob.data.vertices]
    arm_bvh = BVHTree.FromPolygons(vs, [tuple(f.vertices) for f in arm_ob.data.polygons
                                        if f.material_index < ink_mat])

    def d_of(th):
        return u * math.cos(th) + v * math.sin(th)

    def r_arm(th, h):
        d = d_of(th)
        o = S + a * max(h, 0.02)
        hit = arm_bvh.ray_cast(o + d * 0.3, -d)
        return 0.3 - hit[3] if hit[0] is not None else 0.062

    def r_in(h):
        """Inner side: near-vertical wall at world x = X_WALL (just inside the
        trapezius wing tip), instead of a wall parallel to the leaning arm."""
        if p.get("X_WALL") is None:
            return p["R_IN"]
        # WALL_SLANT: above the chest plate's top corner (WALL_Z0) the wall leans
        # out toward the top, so the inner edge makes a "<" against the trapezius.
        r = 0.04
        for _ in range(4):
            z = S.z + a.z * h - u.z * r
            xw = p["X_WALL"] + p.get("WALL_SLANT", 0.0) * smoothstep(
                p.get("WALL_Z0", 1.478), p.get("WALL_Z1", 1.51), z)
            r = max(0.03, (S.x + a.x * h - xw) / u.x)
        return r

    def r_top(th, h=0.0):
        c, s = math.cos(th), math.sin(th)
        ru = p["R_OUT"] if c > 0 else r_in(h)
        rv = p["R_FRONT"] if s > 0 else p["R_BACK"]
        q = p["PLAN_SQ"] if c > 0 else p.get("PLAN_SQ_IN", p["PLAN_SQ"])
        return 1.0 / ((abs(c) / ru) ** q + (abs(s) / rv) ** q) ** (1.0 / q)

    def h_bot(th):
        d = math.degrees(math.atan2(math.sin(th), math.cos(th)))
        bs = p.get("BOT_SIGNED")
        if bs:
            # smooth periodic curve through (signed deg, h), +90 = front: a soft U
            # under the shoulder in side view instead of a V at the outside
            pts = sorted(bs)
            # wrap two points each side so every segment has Catmull-Rom neighbours
            ext = [(x - 360, y) for x, y in pts[-2:]] + pts + [(x + 360, y) for x, y in pts[:2]]
            for i in range(1, len(ext) - 2):
                (xa, ya), (x0, y0), (x1, y1), (xb, yb) = ext[i - 1:i + 3]
                if x0 <= d <= x1:
                    t = (d - x0) / (x1 - x0)
                    m0 = (y1 - ya) / (x1 - xa) * (x1 - x0)          # tangents
                    m1 = (yb - y0) / (xb - x0) * (x1 - x0)
                    t2, t3 = t * t, t * t * t
                    return ((2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * m0 +
                            (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * m1)
        return interp(p["BOT"], abs(d))

    def r_wall(th, h):
        # same blend heights on every column (column-specific heights folded
        # the surface beside the V, and the outline shell showed through)
        hb = p.get("H_END") or h_bot(th)
        w = smoothstep(p["H_BLEND"], hb, h)
        r = (1 - w) * r_top(th, h) + w * (r_arm(th, h) + p["GAP"])
        f = min(1.0, max(0.0, (h - p["H_BLEND"]) / (hb - p["H_BLEND"])))
        r += p["BULGE"] * math.sin(math.pi * f) ** p.get("BULGE_POW", 1.0) * (1 - smoothstep(110, 160, abs(math.degrees(
            math.atan2(math.sin(th), math.cos(th))))))
        return r

    def z_top(x, y):
        # DOME: convex arc over the top (0 at the neck-side edge X0 and at DOME_X1,
        # the outer corner), so the top rises a little from the trapezius and
        # rolls down into the corner instead of running flat.
        t = min(1.0, max(0.0, (x - p["X0"]) / (p.get("DOME_X1", 0.282) - p["X0"])))
        # inside X0 (past the inner top edge) the top rolls down instead of
        # rising on, so the wall clamp does not squash it into a lip
        dx = x - p["X0"]
        lin = -p["SLOPE_X"] * dx if dx >= 0 else p.get("ROLL_IN", -p["SLOPE_X"]) * dx
        return (p["Z0"] + lin - p["CURVE_Y"] * (y - 0.008) ** 2
                + p.get("DOME", 0.0) * 4.0 * t * (1.0 - t))

    def h_top(th, r):
        """h on the column where the point lies on the top surface."""
        d = d_of(th)
        h = -0.06
        for _ in range(8):
            q = S + a * h + d * r
            h += (q.z - z_top(q.x, q.y)) / (-a.z)
        return h

    def corner(th):
        lo, hi = 0.0, 0.15
        for _ in range(40):
            mid = (lo + hi) / 2
            if r_wall(th, h_top(th, mid)) - mid > 0:
                lo = mid
            else:
                hi = mid
        r = (lo + hi) / 2
        return h_top(th, r), r

    tuck = p.get("TUCK")

    def tuck_s(th):
        """Radius scale by plan angle (TUCK table, deg; +90 = front). Pulls the
        front-inner side in behind the chest plate as whole columns, so the shell
        bends back smoothly instead of folding (as a per-vertex push did)."""
        d = math.degrees(math.atan2(math.sin(th), math.cos(th)))
        if d > 0:
            return interp(tuck, d) if tuck else 1.0
        tb = p.get("TUCK_BACK")                  # back side, by |angle| (red gap to the back plate)
        return interp(tb, -d) if tb else 1.0

    tuck_h = p.get("TUCK_H")

    def s_at(th, z):
        s = tuck_s(th)
        th_tab = tuck_h if math.sin(th) > 0 else p.get("TUCK_H_BACK")
        if th_tab and s != 1.0:
            # TUCK_H / TUCK_H_BACK: (world z, factor) on the pull-in, fitted so the red
            # gap to the chest / back plate is the same width down the shoulder
            s = 1.0 - (1.0 - s) * interp(th_tab, z)
        return s

    def pt(th, h, r):
        s = s_at(th, (S + a * h + d_of(th) * r).z)
        re = r * s
        fade = p.get("RIM_CLEAR")
        if fade and s != 1.0:
            # near the lower edge keep the pulled-in shell at least GAP off the upper
            # arm, so the rim's step / outline shows all the way round instead of
            # sinking into the arm on the inner side
            hb = h_bot(th)
            w = smoothstep(hb - fade, hb - 0.004, h)
            if w > 0:
                ra = r_arm(th, h) + p["GAP"]
                if re < ra:
                    re += (ra - re) * w
        return S + a * h + d_of(th) * re

    def rc_of(th):
        """Top-corner fillet radius by plan angle: RC_OUT at the outside, RC_FB at
        the front and back (rounder dome in side view), RC_IN on the inner side."""
        ad = abs(math.degrees(math.atan2(math.sin(th), math.cos(th))))
        rc = p["RC_OUT"]
        if p.get("RC_FB") is not None:
            rc += (p["RC_FB"] - p["RC_OUT"]) * math.sin(th) ** 2
        return rc + (p["RC_IN"] - rc) * smoothstep(110, 180, ad)

    def column(th):
        hc, rcn = corner(th)
        ad = abs(math.degrees(math.atan2(math.sin(th), math.cos(th))))
        rc = rc_of(th)
        col = [S + a * h_top(th, 0.0)]
        r0 = max(rcn - rc, 0.002)
        for k in range(1, 13):
            r = r0 * k / 12
            col.append(pt(th, h_top(th, r), r))
        he = hc + rc
        hb = h_bot(th)
        for k in range(0, 21):
            h = he + (hb - he) * k / 20
            col.append(pt(th, h, r_wall(th, h)))
        return col

    n = p["COLS"]
    thetas = [2 * math.pi * i / n for i in range(n)]
    cols, band = [], []
    for th in thetas:
        hc, rcn = corner(th)
        ad = abs(math.degrees(math.atan2(math.sin(th), math.cos(th))))
        rc = rc_of(th)
        col = []
        r0 = max(rcn - rc, 0.002)
        for k in range(1, p["CAP_ROWS"] + 1):            # cap, pole -> fillet start
            r = r0 * k / p["CAP_ROWS"]
            col.append(pt(th, h_top(th, r), r))
        A = col[-1]
        C = pt(th, hc, rcn)
        he = hc + rc
        B = pt(th, he, r_wall(th, he))
        nf = p.get("FILLET_SEG", 2)                      # corner fillet (quadratic, A -> B)
        for k in range(1, nf + 1):
            t = k / nf
            col.append(A * (1 - t) ** 2 + C * (2 * t * (1 - t)) + B * (t * t))
        hb = h_bot(th)
        for k in range(1, p["WALL_ROWS"] + 1):          # wall -> lower edge
            f = k / p["WALL_ROWS"]
            h = he + (hb - he) * f
            col.append(pt(th, h, r_wall(th, h)))
        cols.append(col)
        # inner band (red), bottom edge -> up, offset inward
        bl = []
        nb = p["BAND_ROWS"]
        for k in range(nb):
            idx = len(col) - 1 - k
            f = k / (nb - 1)
            t = p["THICK"][0] + (p["THICK"][1] - p["THICK"][0]) * f
            q = col[idx]
            h = (q - S).dot(a)
            rq = q - S - a * h                           # inward from the shell point
            bl.append(q - rq.normalized() * t)
        band.append(bl)
    # Gap to the chest plate: seen from the front, the plate's outer edge is the
    # line from the "<" at the trapezius down to the armpit (reference). Roll the
    # deltoid's front-inner surface back behind that edge, GAP_X beyond it, over
    # RAMP_X, so the plate edge and the deltoid edge each draw their own outline
    # with a dark slit between them.
    def x_wall(z):
        return p["X_WALL"] + p.get("WALL_SLANT", 0.0) * smoothstep(
            p.get("WALL_Z0", 1.478), p.get("WALL_Z1", 1.51), z)

    def clamp_wall(q):
        """Keep the whole inner side (front-inner plan corner included) outside
        the slanted wall plane: monotonic smooth max in x, so nothing folds."""
        if p.get("X_WALL") is None or not p.get("CLAMP_WALL", False):
            return q
        xw, k = x_wall(q.z), 0.004
        return V(0.5 * (q.x + xw + math.sqrt((q.x - xw) ** 2 + k * k)), q.y, q.z)

    cols = [[clamp_wall(q) for q in col] for col in cols]
    band = [[clamp_wall(q) for q in bl] for bl in band]
    push = lambda q: q
    body_w = lambda q: 0.0
    if p.get("GAP_X") is not None:
        sil = plate_silhouette()
        if sil:
            z_lo, z_hi = sil[0][0], sil[-1][0]

            core_bvh = None
            if p.get("CORE_MARGIN") is not None:
                co = bpy.data.objects.get("Torso_Core")
                if co is not None:
                    cme = co.data
                    ink = len(cme.materials) - 2 if len(cme.materials) > 2 else 99
                    core_bvh = BVHTree.FromPolygons(
                        [co.matrix_world @ x.co for x in cme.vertices],
                        [tuple(f.vertices) for f in cme.polygons if f.material_index < ink])

            def y_hide(q, xs):
                """How far back the deltoid goes behind the plate edge. With
                CORE_MARGIN: near the plate edge (xs) stop that far in front of the
                red torso core (a fixed depth let the core poke through beside the
                edge). Deeper under the plate it keeps Y_HIDE, so the hidden part
                does not swing up through the trapezius on forward arm raises."""
                yh = p.get("Y_HIDE", -0.012)
                if core_bvh is not None:
                    w = smoothstep(xs - p.get("CORE_BAND", 0.02), xs - 0.005, q.x)
                    zt = p.get("CORE_ZTOP")       # only up to this height (fade z0 -> z1)
                    if zt is not None:
                        w *= 1.0 - smoothstep(zt[0], zt[1], q.z)
                    hit = core_bvh.ray_cast(V(q.x, -1.0, q.z), V(0, 1, 0))[0] if w > 0 else None
                    if hit is not None and hit.y < 0.0:
                        yh = min(yh, yh + (hit.y - p["CORE_MARGIN"] - yh) * w)
                return yh

            def push_w(q):
                if q.y > 0.02 or q.z < z_lo - 0.01:
                    return 0.0
                xs = interp(sil, min(max(q.z, z_lo), z_hi))
                w = 1.0 - smoothstep(xs + p["GAP_X"], xs + p["GAP_X"] + p["RAMP_X"], q.x)
                return w * (1.0 - smoothstep(z_hi - 0.004, z_hi + 0.006, q.z))

            def body_w(q):
                """Torso share for the hidden part: full well behind the plate
                edge, fading out over BODY_RAMP to the visible strip."""
                if p.get("BODY_RAMP") is None:
                    return push_w(q)
                if q.y > 0.02 or q.z < z_lo - 0.01:
                    return 0.0
                xs = interp(sil, min(max(q.z, z_lo), z_hi))
                r0, r1 = p["BODY_RAMP"]
                w = 1.0 - smoothstep(xs + r0, xs + r1, q.x)
                return w * (1.0 - smoothstep(z_hi - 0.004, z_hi + 0.006, q.z))

            def push(q):
                w = push_w(q)
                if w <= 0.0:
                    return q
                xs = interp(sil, min(max(q.z, z_lo), z_hi))
                yt = max(q.y, y_hide(q, xs))
                return V(q.x, q.y + (yt - q.y) * w, q.z)

            pushed = [[push(q) for q in col] for col in cols]
            ns = p.get("PUSH_SMOOTH", 0)
            if ns:
                # The push changes by several cm between neighbouring columns at the
                # plate edge, which folds the shell over itself (a slit). Relax the
                # y offsets over the grid so the surface bends back gradually.
                nc, nr = len(cols), len(cols[0])
                dy = [[pushed[i][k].y - cols[i][k].y for k in range(nr)] for i in range(nc)]
                raw = dy
                # where the push must hold in full: PUSH_KEEP "gap" = only the red strip
                # beside the plate edge (full push weight), True = everywhere,
                # False = nowhere (smoothest, but the strip fills in)
                pk = p.get("PUSH_KEEP", "gap")
                if pk == "gap":
                    keep = [[smoothstep(0.9, 0.999, push_w(q)) for q in col] for col in cols]
                else:
                    keep = [[1.0 if pk else 0.0] * nr for _ in range(nc)]
                for _ in range(ns):
                    new = []
                    for i in range(nc):
                        a_, b_ = dy[(i - 1) % nc], dy[(i + 1) % nc]
                        row = []
                        for k in range(nr):
                            s = a_[k] + b_[k] + (dy[i][k - 1] if k > 0 else dy[i][k]) + \
                                (dy[i][k + 1] if k + 1 < nr else dy[i][k])
                            # never less far back than the push asked for (the
                            # hidden part stays hidden; only neighbours move back)
                            sm = 0.5 * dy[i][k] + 0.125 * s
                            row.append(max(sm, keep[i][k] * raw[i][k]))
                        new.append(row)
                    dy = new
                pushed = [[V(q.x, q.y + dy[i][k], q.z) for k, q in enumerate(col)]
                          for i, col in enumerate(cols)]
                # inner band follows the column point it was offset from
                band = [[V(q.x, q.y + dy[i][nr - 1 - k], q.z) for k, q in enumerate(bl)]
                        for i, bl in enumerate(band)]
            else:
                band = [[push(q) for q in bl] for bl in band]
            cols = pushed
    top = S + a * h_top(0.0, 0.0)
    return dict(S=S, a=a, u=u, v=v, cols=cols, band=band, top=top, pt=pt, r_wall=r_wall,
                h_bot=h_bot, corner=corner, column=column, body_w=body_w,
                warp=lambda q: push(clamp_wall(q)))


def make_mesh(M, name, geo, mirror_x=False, seams=True):
    """Mesh in world coords (rest pose); returns (bmesh, body_verts)."""
    sx = -1.0 if mirror_x else 1.0
    W = lambda q: V(q.x * sx, q.y, q.z)
    cols, band = geo["cols"], geo["band"]
    n, rows = len(cols), len(cols[0])
    bm = bmesh.new()
    pole = bm.verts.new(W(geo["top"]))
    grid = [[bm.verts.new(W(cols[j][r])) for j in range(n)] for r in range(rows)]
    faces_out = []
    for j in range(n):
        jj = (j + 1) % n
        faces_out.append(bm.faces.new((pole, grid[0][j], grid[0][jj])))
    for r in range(rows - 1):
        for j in range(n):
            jj = (j + 1) % n
            faces_out.append(bm.faces.new((grid[r][j], grid[r + 1][j], grid[r + 1][jj], grid[r][jj])))
    nb = len(band[0])
    inner = [[bm.verts.new(W(band[j][k])) for j in range(n)] for k in range(nb)]
    rim = []
    for j in range(n):
        jj = (j + 1) % n
        rim.append(bm.faces.new((grid[-1][j], inner[0][j], inner[0][jj], grid[-1][jj])))
    faces_in = []
    for k in range(nb - 1):
        for j in range(n):
            jj = (j + 1) % n
            faces_in.append(bm.faces.new((inner[k][j], inner[k + 1][j], inner[k + 1][jj], inner[k][jj])))
    for f in faces_in:
        f.material_index = 1
    bm.normal_update()
    # outer skin faces away from the arm axis (outward)
    probe = grid[rows // 2][0].link_faces[0]
    out_dir = W(geo["u"]) if not mirror_x else V(-geo["u"].x, geo["u"].y, geo["u"].z)
    if probe.normal.dot(out_dir) < 0:
        for f in faces_out + rim:
            f.normal_flip()
    pin = inner[1][0].link_faces[0]
    if pin.normal.dot(out_dir) > 0:
        for f in faces_in:
            f.normal_flip()
    bm.normal_update()
    body = len(bm.verts)
    if seams:
        bm.verts.index_update()
        bvh = BVHTree.FromPolygons([vv.co for vv in bm.verts][:1 + n * rows],
                                   [tuple(x.index for x in f.verts) for f in faces_out])
        # front seam (front head / chest side), corner -> lower edge
        for th_deg in geo.get("seams", ()):
            th = math.radians(th_deg)
            hc, rcn = geo["corner"](th)
            hb = geo["h_bot"](th)
            guide = []
            for k in range(9):
                h = hc + 0.006 + (hb - 0.004 - hc - 0.006) * k / 8
                guide.append(W(geo["pt"](th, h, geo["r_wall"](th, h))))
            M["surface_bead"](bm, bvh, guide, slot=2, step=M["LOD_INK_STEP"], tol=M["LOD_INK_TOL"])
        # inner edge: where the deltoid meets the trapezius / chest / back plate
        # front-view inner edge (top corner -> the "<" at the chest plate): its
        # outline shell is buried in the neck piece, so paint it
        sil = []
        if geo.get("sil_z"):
            za, zb = geo["sil_z"]
            yo = bpy.data.objects.get("Neck_Yoke")
            ybvh = None
            if yo is not None:
                yv = [yo.matrix_world @ x.co for x in yo.data.vertices]
                ybvh = BVHTree.FromPolygons(yv, [tuple(f.vertices) for f in yo.data.polygons])

            def hit(x, z):
                """Deltoid point seen from the front at (x, z), None where the
                neck piece (or nothing) is in front."""
                o, d = V(x * sx, -1.0, z), V(0, 1, 0)
                q = bvh.ray_cast(o, d)
                if q[0] is None:
                    return None
                if ybvh is not None:
                    r = ybvh.ray_cast(o, d)
                    if r[0] is not None and r[3] < q[3]:
                        return None
                return q[0]
            z = za
            while z <= zb + 1e-9:
                prev = 0.11
                x = 0.11
                while x < 0.26 and hit(x, z) is None:
                    prev, x = x, x + 0.002
                if x < 0.26:
                    lo, hi = prev, x
                    for _ in range(20):
                        m = (lo + hi) / 2
                        if hit(m, z) is None:
                            lo = m
                        else:
                            hi = m
                    q = hit(hi + geo.get("sil_in", 0.002), z)   # just onto the visible side
                    if q is not None:
                        sil.append(q)
                z += 0.002
        for edge in [geo.get("junction") or [], sil] + geo.get("lines", []):
            if edge is sil and len(edge) > 2:
                M["surface_bead"](bm, bvh, edge, slot=2, step=M["LOD_INK_STEP"],
                                  tol=M["LOD_INK_TOL"])
                continue
            if len(edge) > 2:
                M["surface_bead"](bm, bvh, [W(q) for q in edge], slot=2,
                                  step=M["LOD_INK_STEP"], tol=M["LOD_INK_TOL"])
    return bm, body


def junction(geo, names=("Neck_Yoke", "Torso_Plate", "Torso_Core"), th0=70.0, th1=290.0,
             lift=0.0015, step=5.0):
    """Curve where the left deltoid surface enters the neck piece / torso, swept
    over the inner half of the columns (front -> inner -> back)."""
    trees = []
    for n in names:
        o = bpy.data.objects.get(n)
        if o is None:
            continue
        me = o.data
        ink = len(me.materials) - 2 if len(me.materials) > 2 else 99
        vs = [o.matrix_world @ x.co for x in me.vertices]
        trees.append(BVHTree.FromPolygons(vs, [tuple(f.vertices) for f in me.polygons
                                               if f.material_index < ink]))

    def inside(q):
        for t in trees:
            loc, nrm, _i, dist = t.find_nearest(q, 0.05)
            if loc is not None and (q - loc).dot(nrm) < 0 and dist < 0.012:
                return True
        return False

    n = len(geo["cols"])
    pts = []
    th = th0
    while th <= th1 + 1e-6:
        x = math.radians(th)
        col = geo["column"](x)
        hit = None
        for q0, q1 in zip(col[:-1], col[1:]):
            if not inside(q0) and inside(q1):
                lo, hi = 0.0, 1.0
                for _ in range(20):
                    m = (lo + hi) / 2
                    if inside(q0.lerp(q1, m)):
                        hi = m
                    else:
                        lo = m
                d = (q0 - q1).normalized()
                hit = q0.lerp(q1, lo) + d * lift
                break
        if hit is not None:
            pts.append(hit)
        th += step
    return pts


def install(name, bm, body, bone, body_w=None, mirror_x=False, body_bone="spine_02", gain=1.0):
    """body_w(q) (left-side world coords): share of the vertex that follows the
    torso (body_bone) instead of the arm. The part tucked behind the chest plate
    stays against the red core on arm raises instead of swinging through the
    trapezius."""
    ob = bpy.data.objects[name]
    inv = ob.matrix_world.inverted()
    bw = []
    if body_w is not None and gain > 0:
        for x in bm.verts:
            q = x.co.copy()
            if mirror_x:
                q.x = -q.x
            bw.append(min(1.0, gain * body_w(q)))
    for x in bm.verts:
        x.co = inv @ x.co
    old = ob.data
    me = bpy.data.meshes.new(name + "_shoulder")
    bm.to_mesh(me)
    bm.free()
    for m in old.materials:
        me.materials.append(m)
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(35))
    # keep only the very first (pre-reshape) mesh as <name>_prev for revert();
    # later rebuilds just orphan the previous one (purged on save)
    if bpy.data.meshes.get(name + "_prev") is None:
        old.name = name + "_prev"
        old.use_fake_user = True
    ob.data = me
    ob.vertex_groups.clear()
    vg = ob.vertex_groups.new(name=bone)
    if bw and max(bw) > 1e-4:
        vb = ob.vertex_groups.new(name=body_bone)
        for i, w in enumerate(bw):
            vg.add([i], 1.0 - w, "REPLACE")
            if w > 1e-4:
                vb.add([i], w, "REPLACE")
    else:
        vg.add(list(range(len(me.vertices))), 1.0, "REPLACE")
    hull = ob.vertex_groups.new(name="outline_hull")
    hull.add(list(range(body)), 1.0, "REPLACE")
    bv = ob.modifiers.get("Bevel")
    if bv:
        bv.limit_method = "WEIGHT"          # keep the shoulder corner crisp (no weights)
    return {"verts": len(me.vertices), "faces": len(me.polygons)}


def run(M, **over):
    p = dict(P)
    p.update(over)
    if p.get("YOKE_EXT") is not None:     # before the deltoid (its gap / walls use the scene)
        stretch_yoke(p["YOKE_EXT"], drop=p.get("YOKE_DROP", 0.0))
    geo = build_left(M, p)
    if p.get("JUNCTION", False):
        geo["junction"] = junction(geo, lift=p.get("JLIFT", 0.003))
    geo["seams"] = p.get("SEAMS", ())
    geo["sil_z"] = p.get("SIL_Z")
    # Painted lines: the inner top edge (seen against the red trapezius; its
    # outline shell is buried in the neck piece) and the lower edge over the
    # arm (the step is only a few mm, too small for the outline to read).
    rad = math.radians
    t0, t1 = p.get("EDGE_IN") or (0, -1)              # None: no inner-rim line
    inner = []
    for d in range(t0, t1 + 1, 4):
        hc, rcn = geo["corner"](rad(d))
        inner.append(geo["pt"](rad(d), hc, rcn))
    b0, b1 = p.get("EDGE_BOT", (-135, 135))
    lift = p.get("BOT_LIFT", 0.003)
    bottom = []
    for d in range(b0, b1 + 1, 4):
        h = geo["h_bot"](rad(d)) - lift
        bottom.append(geo["pt"](rad(d), h, geo["r_wall"](rad(d), h)))
    geo["lines"] = [[geo["warp"](q) for q in inner], [geo["warp"](q) for q in bottom]]
    out = {"junction_pts": len(geo.get("junction") or [])}
    for name, mx, bone in (("Deltoid.L", False, "upperarm.L"), ("Deltoid.R", True, "upperarm.R")):
        bm, body = make_mesh(M, name, geo, mirror_x=mx)
        out[name] = install(name, bm, body, bone, body_w=geo.get("body_w"), mirror_x=mx,
                            gain=p.get("BODY_W", 0.0))
    c0 = geo["corner"](0.0)
    out["outer_corner_world"] = tuple(round(x, 4) for x in geo["pt"](0.0, c0[0], c0[1]))
    return out


def revert():
    for name in ("Deltoid.L", "Deltoid.R"):
        ob = bpy.data.objects[name]
        prev = bpy.data.meshes.get(name + "_prev")
        if prev:
            ob.data = prev
    yo = bpy.data.objects.get("Neck_Yoke")              # undo stretch_yoke
    if yo is not None and yo.data.name.endswith("_stretched"):
        orig = bpy.data.meshes.get(yo.data.name.replace("_stretched", "_orig"))
        if orig is not None:
            co = [0.0] * (len(orig.vertices) * 3)
            orig.vertices.foreach_get("co", co)
            yo.data.vertices.foreach_set("co", co)
            yo.data.update()
