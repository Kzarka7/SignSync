"""Rebuild the live scene's arm shells around the elbow and add the bicep seams
(reference: side / front / back turnaround, 2026-12-03).

- Elbow: the red band was a 4-5 cm straight ring. Now the upper arm comes down
  and the forearm comes up to leave a thin (~1 cm) red ring that slants (lower
  at the front), with a U notch in the forearm's top at the crook where the red
  shows (reference front view). The rims turn inward (red lip + red cap), and
  Elbow_Hinge is shrunk to sit recessed under them.
- Upper arm: painted bicep seams from under the deltoid down to the elbow ring
  (outer one curving back toward the middle at the bottom; inner one in the
  front view). The old short front line is dropped; other ink lines are kept.

Shells are resampled from the current meshes (same surface, 48 columns instead
of 16), so the rest of the arm keeps its shape. Run inside Blender, rig in
rest pose:
    import runpy
    M = runpy.run_path(r".../build_mannequin.py", run_name="bm_mod")
    A = runpy.run_path(r".../reshape_arm_live.py")
    A["run"](M)          # or A["run"](M, GAP=0.012, ...) / A["revert"]()
The meshes from before the first run are kept as <mesh>_prevarm (fake user).
"""
import math
import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

V = lambda *a: Vector(a)

P = dict(
    COLS=48, ROW_STEP=0.006,                # rows every ~6 mm (room for the muscle forms)
    UA_SRC_LEN=0.285752, UA_KEEP_H=0.12,     # source upper arm length; kept as is above UA_KEEP_H
    # rims in the elbow frame (axis = bisector of upper arm and forearm, h from the
    # elbow joint, + down the arm; theta: 0 outside, +90 front)
    UA_RIM=0.006, UA_SLANT=0.008,          # upper arm rim: h = -UA_RIM + UA_SLANT*sin(theta)
    GAP=0.010,                             # red ring height between the rims
    NOTCH_C=85.0, NOTCH_FLAT=20.0, NOTCH_SIDE=48.0, NOTCH_D=0.027,   # forearm crook notch
    LIP=0.005,                             # rims turn in this far (red)
    HINGE_R=0.045,                         # Elbow_Hinge outer radius cap (recessed)
    # bicep seams on the upper arm: (h along the upper arm from the shoulder, theta deg)
    # (outer seam: near-straight down the front-outer side, then curves back to
    # the middle of the ring over the last ~4 cm)
    SEAM_LAT=[(0.07, 56), (0.15, 54), (0.21, 50), (0.24, 40), (0.258, 25), (0.274, 10)],
    RIM_INK=0.0025,                        # painted line this far from each rim (0: off)
    SEAM_MED=[(0.06, 132), (0.15, 134), (0.21, 138), (0.25, 150), (0.274, 162)],
    DROP_FRONT_INK=True,                   # old short front line on the upper arm
    # 2026-12-03 round 2 (reference back view): triceps panel = an inverted U seam on
    # the back of the upper arm (top ~9 cm above the ring, ~5.7 cm wide, legs down to
    # the ring beside the elbow cap); replaces the old single back line
    # (centred at -80: -90 sat ~1 cm toward the inside of the arm in the back view)
    # (2026-12-03: centre moved -80 -> -68 with the elbow cap, TH_OFF 22, so both sit
    # in the middle of the back of the arm, as in the reference back view)
    SEAM_TRI=[(0.268, -40), (0.24, -39), (0.212, -40), (0.198, -44), (0.191, -53),
              (0.189, -68), (0.191, -83), (0.198, -92), (0.212, -96), (0.24, -97),
              (0.268, -96)],
    DROP_BACK_INK=True,
    # bicep: front bulge (excess over the back at the mirrored angle) scaled by this
    BICEP=0.5,
    # elbow cap (Elbow_Pad, forearm bone), forearm frame: h from the elbow joint, a
    # dome centred on the back; ~9.4 cm tall, ~5.5 cm wide, ~2.5 cm proud of the forearm
    # elbow bend (2026-12-03): skin weights near the joint instead of rigid parts;
    # forearm share blends from UP above to FORE below the joint at the crook,
    # BACK_K times that at the back; the elbow cap stays rigid on the forearm (CAP 0)
    BEND=dict(UP=0.04, FORE=0.09, BACK_K=0.2, CAP=0.0),
    # muscle forms (2026-12-03): smooth raised bellies (t = fraction of the bone
    # length from its head, theta deg, half-length t, half-width deg, height m)
    # and grooves between them (upper arm: along the painted seams)
    MUSCLE=dict(
        UA=[(0.56, 98, 0.17, 24, 0.006),       # biceps belly (front)
            (0.80, 35, 0.11, 18, 0.008),      # brachialis (outer, low, beside the biceps)
            (0.48, -30, 0.20, 20, 0.010),     # triceps lateral head (back-outer)
            (0.48, -128, 0.20, 20, 0.010),    # triceps long head (back-inner)
            (0.88, -66, 0.10, 16, -0.004)],   # flat triceps tendon inside the U
        FA=[(0.25, 25, 0.15, 20, 0.011),      # brachioradialis (outer-front, upper half)
            (0.33, -40, 0.18, 20, 0.008),     # extensors (back-outer)
            (0.30, 135, 0.17, 24, 0.009)],   # flexors (inner-front)
        FA_GROOVES=[([(0.12, -102), (0.55, -108), (0.85, -112)], 0.004, 0.006),  # ulna line
                    ([(0.15, 75), (0.45, 88), (0.75, 95)], 0.003, 0.006)],         # brachiorad. | flexors
        GROOVE_D=0.004, GROOVE_W=0.006, R0=0.06),
    # forearm + wrist (2026-12-03, reference front / side): fuller upper third with an
    # outer-side bulge, tapering to a narrower wrist; no painted lines on the forearm
    FA_SCALE=[(0.0, 1.0), (0.03, 1.02), (0.065, 1.05), (0.10, 1.03), (0.15, 0.95),
              (0.19, 0.87), (0.23, 0.85)],
    FA_LAT=[(0.0, 0.0), (0.03, 0.03), (0.07, 0.05), (0.12, 0.02), (0.16, 0.0)],
    DROP_FORE_INK=True,
    # wrist cuff: smooth rounded red band, ~2.8 cm tall, dark edge lines
    CUFF=dict(H0=0.198, H1=0.226, SAMPLE_H=(0.198, 0.205, 0.212), CLEAR=0.0015,
              BULGE=0.004, ROUND=0.35, THICK=0.004, COLS=48,
              ROWS=(0.0, 0.08, 0.2, 0.35, 0.5, 0.65, 0.8, 0.92, 1.0), INK_T=(0.1, 0.9)),
    CAP=dict(TH_OFF=22.0, H0=-0.036, H1=0.066, W=0.0275, BASE=0.044, TOP=0.077, TILT=0.004,
             SQ=3.0, DOME=2.5, UNDER=0.006, SEGS=40, RINGS=8, INK_RHO=0.975),
)

SHELLS = ("UpperArm_Shell", "Forearm_Shell")

def smoothstep(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)

def wrap(d):
    return (d + 180.0) % 360.0 - 180.0

def interp(table, x):
    if x <= table[0][0]:
        return table[0][1]
    for (x0, y0), (x1, y1) in zip(table[:-1], table[1:]):
        if x <= x1:
            return y0 + (y1 - y0) * (x - x0) / (x1 - x0)
    return table[-1][1]

def ua_hmap(p, Lu, h):
    """Upper arm height from the source length UA_SRC_LEN to the bone's current
    length Lu: unchanged above UA_KEEP_H (under the deltoid), squeezed below."""
    k0, L0 = p["UA_KEEP_H"], p["UA_SRC_LEN"]
    if h <= k0:
        return h
    return k0 + (h - k0) * (Lu - k0) / (L0 - k0)


def _seg_dist(h, th, pts, r0):
    """Distance on the surface (h, theta*r0) from (h, th) to a polyline of
    (h, theta deg) points."""
    best = 1e9
    x, y = h, th * r0
    for (h0, t0), (h1, t1) in zip(pts[:-1], pts[1:]):
        ax, ay = h0, math.radians(t0) * r0
        bx, by = h1, math.radians(t1) * r0
        # keep the angle continuous with the segment
        while y - ay > math.pi * r0:
            y -= 2 * math.pi * r0
        while ay - y > math.pi * r0:
            y += 2 * math.pi * r0
        dx, dy = bx - ax, by - ay
        L2 = dx * dx + dy * dy
        t = 0.0 if L2 < 1e-12 else max(0.0, min(1.0, ((x - ax) * dx + (y - ay) * dy) / L2))
        px, py = ax + dx * t, ay + dy * t
        best = min(best, math.hypot(x - px, y - py))
    return best


def muscle(p, which, side, L, Lu, h, th):
    """Radius offset for the muscle forms: bellies (raised, smooth Gaussian
    masses) and the grooves between them (along the painted seams on the upper
    arm, plain grooves on the forearm). Tables in P["MUSCLE"]."""
    m = p.get("MUSCLE")
    if not m:
        return 0.0
    if which == "ua":
        fade = 1.0 - smoothstep(L - 0.03, L - 0.012, h)
    else:
        fade = smoothstep(0.012, 0.03, h) * (1.0 - smoothstep(0.18, 0.2, h))
    if fade <= 0.0:
        return 0.0
    d = 0.0
    td = math.degrees(th)
    for t0, a0, ht, wt, amp in m["UA" if which == "ua" else "FA"]:
        dh = (h - t0 * L) / (ht * L)
        da = wrap(td - a0) / wt
        q = dh * dh + da * da
        if q < 9.0:
            d += amp * math.exp(-q)
    r0 = m.get("R0", 0.06)
    if which == "ua":
        grooves = [([(ua_hmap(p, Lu, hh), t) for hh, t in p[k]], m["GROOVE_D"], m["GROOVE_W"])
                   for k in ("SEAM_LAT", "SEAM_MED", "SEAM_TRI") if p.get(k)]
    else:
        grooves = [([(t0 * L, a) for t0, a in g], dep, w) for g, dep, w in m.get("FA_GROOVES", [])]
    for pts, dep, w in grooves:
        s = _seg_dist(h, th, pts, r0)
        if s < 3 * w:
            d -= dep * math.exp(-(s / w) ** 2)
    return d * fade


def fa_scale(p, h, th):
    """Forearm radius factor at h (forearm bone, from the elbow) and theta:
    FA_SCALE all round, plus FA_LAT on the outer side (brachioradialis bulge in
    the upper third, reference front view)."""
    lat = interp(p["FA_LAT"], h) * max(0.0, math.cos(th)) ** 1.5 if p.get("FA_LAT") else 0.0
    return interp(p["FA_SCALE"], h) + lat

class Frame:
    def __init__(self, S, a):
        self.S, self.a = S, a.normalized()
        v = V(0, -1, 0)
        v = (v - self.a * self.a.dot(v)).normalized()
        u = v.cross(self.a).normalized()
        if u.x * (1 if S.x > 0 else -1) < 0:
            u = -u
        self.u, self.v = u, v

    def d(self, th):
        return self.u * math.cos(th) + self.v * math.sin(th)

    def cyl(self, p):
        d = p - self.S
        h = d.dot(self.a)
        q = d - self.a * h
        return h, math.atan2(q.dot(self.v), q.dot(self.u)), q.length

    def pt(self, h, th, r):
        return self.S + self.a * h + self.d(th) * r

def bone_frame(side, bone):
    rig = bpy.data.objects["Mannequin_Rig"]
    b = rig.data.bones[f"{bone}.{side}"]
    S = rig.matrix_world @ b.head_local
    E = rig.matrix_world @ b.tail_local
    return Frame(S, E - S), (E - S).length

def cr(p0, p1, p2, p3, t):
    t2, t3 = t * t, t * t * t
    return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
                  (3 * p1 - p0 - 3 * p2 + p3) * t3)

def periodic_cr(vals, x):
    """Catmull-Rom through periodic samples vals[k] at x = k (0..n)."""
    n = len(vals)
    i = int(math.floor(x)) % n
    t = x - math.floor(x)
    return cr(vals[(i - 1) % n], vals[i], vals[(i + 1) % n], vals[(i + 2) % n], t)

class Source:
    """The current shell: body surface (material 0) for radius casts, ring
    heights, ink islands (material 2)."""

    def __init__(self, ob, fr):
        me = ob.data
        mw = ob.matrix_world
        self.ws = [mw @ v.co for v in me.vertices]
        body = [f for f in me.polygons if f.material_index == 0]
        self.bvh = BVHTree.FromPolygons(self.ws, [tuple(f.vertices) for f in body])
        self.fr = fr
        bv = sorted({i for f in body for i in f.vertices}, key=lambda i: fr.cyl(self.ws[i])[0])
        rings = []                                   # [h_mean, count]
        for i in bv:
            h = fr.cyl(self.ws[i])[0]
            if rings and abs(h - rings[-1][0]) < 0.0012:
                c = rings[-1][1]
                rings[-1] = [(rings[-1][0] * c + h) / (c + 1), c + 1]
            else:
                rings.append([h, 1])
        self.rings = rings
        self.walls = [h for h, c in rings if c >= 12]
        self.h_min, self.h_max = rings[0][0], rings[-1][0]
        # ink islands: faces with material 2, kept as (verts, faces)
        self.ink_faces = [tuple(f.vertices) for f in me.polygons if f.material_index == 2]

    def cast(self, h, th, fallback=None):
        d = self.fr.d(th)
        o = self.fr.S + self.fr.a * h
        hit = self.bvh.ray_cast(o + d * 0.3, -d)
        if hit[0] is None:
            return fallback
        return 0.3 - hit[3]

    def ring_r(self, h, n_out, n_cast=16, th0=math.radians(1.0), fallback=None):
        """n_out radii round the ring at h, Catmull-Rom through n_cast casts."""
        rs = [self.cast(h, th0 + 2 * math.pi * k / n_cast) for k in range(n_cast)]
        if any(r is None for r in rs):
            good = [r for r in rs if r is not None]
            fb = fallback if fallback is not None else (min(good) if good else 0.02)
            rs = [r if r is not None else fb for r in rs]
        out = []
        for j in range(n_out):
            th = 2 * math.pi * j / n_out
            out.append(periodic_cr(rs, (th - th0) / (2 * math.pi) * n_cast))
        return out

class Surface:
    """New smooth radius field r(h, column) from the wall rings."""

    def __init__(self, src, cols):
        self.src, self.cols = src, cols
        self.hs = src.walls
        self.R = [src.ring_r(h, cols) for h in self.hs]

    def r(self, h, j):
        hs = self.hs
        if h <= hs[0]:
            return self.R[0][j]
        if h >= hs[-1]:
            return self.R[-1][j]
        for i in range(len(hs) - 1):
            if h <= hs[i + 1]:
                t = (h - hs[i]) / (hs[i + 1] - hs[i])
                return self.R[i][j] * (1 - t) + self.R[i + 1][j] * t

    def scale_by(self, fn):
        """Multiply every ring radius by fn(h, theta)."""
        n = self.cols
        for h, row in zip(self.hs, self.R):
            for j in range(n):
                row[j] *= fn(h, 2 * math.pi * j / n)

    def scale_front(self, k):
        """Bicep: scale the front's excess radius over the back at the mirrored
        angle (theta -> -theta) by k, so the bulge shrinks and the outer / inner
        sides (where front and back match) stay put."""
        n = self.cols
        for row in self.R:
            old = list(row)
            for j in range(1, n // 2):                # 0 < theta < 180: front half
                ex = old[j] - old[(n - j) % n]
                if ex > 0:
                    row[j] = old[j] - (1.0 - k) * ex

    def r_cr(self, h, j):
        """Catmull-Rom across the rings (smooth along the arm; linear made
        creases at every source ring once the rows got denser)."""
        hs = self.hs
        if h <= hs[0]:
            return self.R[0][j]
        if h >= hs[-1]:
            return self.R[-1][j]
        i = 0
        while h > hs[i + 1]:
            i += 1
        t = (h - hs[i]) / (hs[i + 1] - hs[i])
        g = lambda k: self.R[min(max(k, 0), len(hs) - 1)][j]
        return cr(g(i - 1), g(i), g(i + 1), g(i + 2), t)

    def r_th(self, h, th):
        x = (th % (2 * math.pi)) / (2 * math.pi) * self.cols
        j = int(math.floor(x)) % self.cols
        t = x - math.floor(x)
        return self.r(h, j) * (1 - t) + self.r(h, (j + 1) % self.cols) * t

def rim_h(p, which, th_e):
    d = math.degrees(th_e)
    h = -p["UA_RIM"] + p["UA_SLANT"] * math.sin(th_e)
    if which == "fa":
        h += p["GAP"]
        x = abs(wrap(d - p["NOTCH_C"]))
        h += p["NOTCH_D"] * (1.0 - smoothstep(p["NOTCH_FLAT"], p["NOTCH_SIDE"], x))
    return h

def solve_rim(p, which, fr, rf, j, th, ef, h_guess):
    """h on shell column j where the point meets the rim (elbow frame ef);
    rf(h, j) is the shell radius."""
    h = h_guess
    for _ in range(12):
        q = fr.pt(h, th, rf(h, j))
        he, the, _r = ef.cyl(q)
        err = he - rim_h(p, which, the)
        h -= err / max(0.3, fr.a.dot(ef.a))
        if abs(err) < 1e-6:
            break
    return h

def build_shell(p, side, which, M):
    name = f"{SHELLS[0] if which == 'ua' else SHELLS[1]}.{side}"
    ob = bpy.data.objects[name]
    # always resample from the original (pre-run) mesh, so re-runs do not drift
    src_me = source_mesh(ob)
    fu, Lu = bone_frame(side, "upperarm")
    ff, _Lf = bone_frame(side, "forearm")
    fr = fu if which == "ua" else ff
    J = fu.S + fu.a * Lu
    ef = Frame(J, fu.a + ff.a)
    tmp_me = None
    if which == "ua" and abs(ua_hmap(p, Lu, p["UA_SRC_LEN"]) - p["UA_SRC_LEN"]) > 1e-6:
        # shortened upper arm (shorten_upperarm_live): squeeze the source below
        # UA_KEEP_H (the deltoid region stays as it is) onto the new bone length
        tmp_me = src_me.copy()
        mw, inv = ob.matrix_world, ob.matrix_world.inverted()
        for v in tmp_me.vertices:
            w = mw @ v.co
            h = (w - fu.S).dot(fu.a)
            v.co = inv @ (w + fu.a * (ua_hmap(p, Lu, h) - h))
        src_me = tmp_me
    if src_me is not ob.data:
        tmp = bpy.data.objects.new("_arm_src", src_me)
        tmp.matrix_world = ob.matrix_world
        ob_src = tmp
    else:
        ob_src, tmp = ob, None
    try:
        src = Source(ob_src, fr)
        ws, ink_faces = src.ws, src.ink_faces
    finally:
        if tmp is not None:
            bpy.data.objects.remove(tmp)
        if tmp_me is not None:
            bpy.data.meshes.remove(tmp_me)
    n = p["COLS"]
    ths = [2 * math.pi * j / n for j in range(n)]
    surf = Surface(src, n)
    if which == "ua" and p.get("BICEP", 1.0) != 1.0:
        surf.scale_front(p["BICEP"])
    if which == "fa" and p.get("FA_SCALE"):
        surf.scale_by(lambda h, th: fa_scale(p, h, th))

    # radius field: smooth (Catmull-Rom) between the source rings + muscle forms
    L_bone = Lu if which == "ua" else _Lf

    def R(h, j):
        return surf.r_cr(h, j) + muscle(p, which, side, L_bone, Lu, h, ths[j])

    step = p.get("ROW_STEP", 0.006)
    rows = []            # list of (list of n points) ; mat for faces below this row
    rim, lip = [], []
    if which == "ua":
        top = fr.pt(src.h_min, 0.0, 0.0)
        dome = [h for h, c in src.rings if c < 12 and src.h_min + 1e-4 < h < src.walls[0]]
        for h in dome:
            rr = src.ring_r(h, n, fallback=0.02)
            rows.append([fr.pt(h, ths[j], rr[j]) for j in range(n)])
        H0 = src.walls[0]
        hr = [solve_rim(p, "ua", fr, R, j, ths[j], ef, Lu - 0.005) for j in range(n)]
        B = max(4, int(math.ceil((Lu - H0) / step)))
        for k in range(0, B + 1):
            rows.append([fr.pt(H0 + (hr[j] - H0) * k / B, ths[j],
                               R(H0 + (hr[j] - H0) * k / B, j)) for j in range(n)])
        rim = rows[-1]
        lip = [fr.pt(hr[j], ths[j], R(hr[j], j) - p["LIP"]) for j in range(n)]
        end = fr.pt(sum(hr) / n, 0.0, 0.0)
    else:
        hr = [solve_rim(p, "fa", fr, R, j, ths[j], ef, 0.0) for j in range(n)]
        H1 = src.walls[-1]
        B = max(4, int(math.ceil(H1 / step)))
        for k in range(0, B + 1):
            rows.append([fr.pt(hr[j] + (H1 - hr[j]) * k / B, ths[j],
                               R(hr[j] + (H1 - hr[j]) * k / B, j)) for j in range(n)])
        rim = rows[0]
        lip = [fr.pt(hr[j], ths[j], R(hr[j], j) - p["LIP"]) for j in range(n)]
        dome = [h for h, c in src.rings if c < 12 and src.walls[-1] < h < src.h_max - 1e-4]
        last = surf.R[-1]
        for h in dome:
            rr = src.ring_r(h, n, fallback=min(last) * 0.6)
            if p.get("FA_SCALE"):
                rr = [rr[j] * fa_scale(p, h, ths[j]) for j in range(n)]
            rows.append([fr.pt(h, ths[j], rr[j]) for j in range(n)])
        top = fr.pt(sum(hr) / n, 0.0, 0.0)       # red cap pole (elbow end)
        end = fr.pt(src.h_max, 0.0, 0.0)         # wrist pole

    bm = bmesh.new()
    vrows = [[bm.verts.new(q) for q in row] for row in rows]
    vlip = [bm.verts.new(q) for q in lip]
    red = []
    white = []
    for r0, r1 in zip(vrows[:-1], vrows[1:]):
        for j in range(n):
            jj = (j + 1) % n
            white.append(bm.faces.new((r0[j], r0[jj], r1[jj], r1[j])))
    if which == "ua":
        vtop = bm.verts.new(top)
        for j in range(n):
            white.append(bm.faces.new((vtop, vrows[0][(j + 1) % n], vrows[0][j])))
        vrim = vrows[-1]
        for j in range(n):
            jj = (j + 1) % n
            red.append(bm.faces.new((vrim[j], vrim[jj], vlip[jj], vlip[j])))
        vend = bm.verts.new(end)
        for j in range(n):
            red.append(bm.faces.new((vlip[j], vlip[(j + 1) % n], vend)))
    else:
        vtop = bm.verts.new(top)
        for j in range(n):
            red.append(bm.faces.new((vtop, vlip[(j + 1) % n], vlip[j])))
        vrim = vrows[0]
        for j in range(n):
            jj = (j + 1) % n
            red.append(bm.faces.new((vlip[j], vlip[jj], vrim[jj], vrim[j])))
        vend = bm.verts.new(end)
        for j in range(n):
            white.append(bm.faces.new((vrows[-1][j], vrows[-1][(j + 1) % n], vend)))
    for f in red:
        f.material_index = 1
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    probe = vrows[len(vrows) // 2][0].link_faces[0]
    if probe.normal.dot(fr.u) < 0:
        for f in bm.faces:
            f.normal_flip()
        bm.normal_update()
    body = len(bm.verts)

    # kept ink islands, moved with the surface change (old chord -> new surface)
    surf_bvh = BVHTree.FromBMesh(bm)
    keep = []
    for f in ink_faces:
        keep.append(f)
    if which == "ua" and p.get("DROP_FRONT_INK"):
        keep = drop_islands(keep, ws, fr, lambda th: 0.0 < math.degrees(th) < 120.0)
    if which == "ua" and p.get("DROP_BACK_INK"):      # old single back line -> triceps U
        keep = drop_islands(keep, ws, fr, lambda th: -150.0 < math.degrees(th) < -30.0)
    if which == "fa" and p.get("DROP_FORE_INK"):      # reference forearm has no seams
        keep = []
    used = sorted({i for f in keep for i in f})
    remap = {}
    for i in used:
        q = ws[i]
        h, th, r = fr.cyl(q)
        r_old = src.cast(h, th, fallback=None)
        loc = surf_bvh.ray_cast(fr.pt(h, th, 0.3), -fr.d(th))[0]
        if r_old is not None and loc is not None:
            r_new = fr.cyl(loc)[2]
            q = fr.pt(h, th, r + (r_new - r_old))
        remap[i] = bm.verts.new(q)
    for f in keep:
        try:
            nf = bm.faces.new([remap[i] for i in f])
            nf.material_index = 2
        except ValueError:
            pass

    # painted line round the rim on the white side (the rim turns in, so the hull
    # outline does not draw it; reference: dark edge on both sides of the ring)
    if p.get("RIM_INK"):
        off = p["RIM_INK"] * (-1 if which == "ua" else 1)
        guide = []
        for j in range(0, n, 1):
            h = hr[j] + off
            loc = surf_bvh.ray_cast(fr.pt(h, ths[j], 0.3), -fr.d(ths[j]))[0]
            if loc is not None:
                guide.append(loc)
        guide += guide[:2]
        M["surface_bead"](bm, surf_bvh, guide, slot=2, step=M["LOD_INK_STEP"],
                          tol=M["LOD_INK_TOL"])
    # new seams (upper arm): painted beads cast onto the new surface
    if which == "ua":
        for key in ("SEAM_LAT", "SEAM_MED", "SEAM_TRI"):
            pts = [(ua_hmap(p, Lu, h), t) for h, t in (p.get(key) or [])]
            if not pts:
                continue
            guide = []
            for (h0, t0), (h1, t1) in zip(pts[:-1], pts[1:]):
                for k in range(4):
                    f = k / 4
                    th = math.radians(t0 + (t1 - t0) * f)
                    h = h0 + (h1 - h0) * f
                    loc = surf_bvh.ray_cast(fr.pt(h, th, 0.3), -fr.d(th))[0]
                    if loc is not None:
                        guide.append(loc)
            h, t = pts[-1]
            loc = surf_bvh.ray_cast(fr.pt(h, math.radians(t), 0.3), -fr.d(math.radians(t)))[0]
            if loc is not None:
                guide.append(loc)
            M["surface_bead"](bm, surf_bvh, guide, slot=2, step=M["LOD_INK_STEP"],
                              tol=M["LOD_INK_TOL"])
    bm.normal_update()
    return ob, bm, body

def drop_islands(faces, ws, fr, drop_th):
    """Remove ink islands (connected by shared verts) whose centroid angle
    satisfies drop_th."""
    parent = {}

    def find(x):
        while parent.setdefault(x, x) != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x
    for f in faces:
        for i in f[1:]:
            parent[find(i)] = find(f[0])
    groups = {}
    for f in faces:
        groups.setdefault(find(f[0]), []).append(f)
    out = []
    for fs in groups.values():
        vs = {i for f in fs for i in f}
        c = sum((ws[i] for i in vs), Vector()) / len(vs)
        if not drop_th(fr.cyl(c)[1]):
            out += fs
    return out

def base_of(name):
    """Mesh name without this script's suffixes (_arm, _prevarm)."""
    for sfx in ("_arm", "_prevarm"):
        if name.endswith(sfx):
            name = name[:-len(sfx)]
    return name

def source_mesh(ob):
    """The mesh from before the first run (kept as <base>_prevarm), else the current one."""
    return bpy.data.meshes.get(base_of(ob.data.name) + "_prevarm") or ob.data

def install(ob, bm, body, bone, mat_from=None):
    inv = ob.matrix_world.inverted()
    for x in bm.verts:
        x.co = inv @ x.co
    old = ob.data
    base = base_of(old.name)
    if old.name == base + "_arm":
        old.name = base + "_arm_old"                 # free the name for the rebuild
    me = bpy.data.meshes.new(base + "_arm")
    bm.to_mesh(me)
    bm.free()
    for m in old.materials:
        me.materials.append(m)
    me.shade_smooth()
    if bpy.data.meshes.get(base + "_prevarm") is None:
        old.name = base + "_prevarm"
        old.use_fake_user = True
    ob.data = me
    if old.users == 0 and not old.use_fake_user:
        bpy.data.meshes.remove(old)
    ob.vertex_groups.clear()
    ob.vertex_groups.new(name=bone).add(list(range(len(me.vertices))), 1.0, "REPLACE")
    ob.vertex_groups.new(name="outline_hull").add(list(range(body)), 1.0, "REPLACE")
    return {"verts": len(me.vertices), "faces": len(me.polygons)}

def shrink_hinge(p, side):
    ob = bpy.data.objects[f"Elbow_Hinge.{side}"]
    me = ob.data
    base = base_of(me.name)
    orig = bpy.data.meshes.get(base + "_prevarm")
    if orig is None:
        orig = me.copy()
        orig.name = base + "_prevarm"
        orig.use_fake_user = True
        me.name = base + "_arm"
    fr, _ = bone_frame(side, "forearm")
    mw, inv = ob.matrix_world, ob.matrix_world.inverted()
    co = []
    for v in orig.vertices:
        w = mw @ v.co
        h, th, r = fr.cyl(w)
        if r > 0.04 and r > p["HINGE_R"]:
            w = fr.pt(h, th, p["HINGE_R"])           # outer wall only (end rings stay)
        co.extend(inv @ w)
    me.vertices.foreach_set("co", co)
    me.update()
    return me.name

def build_cap(p, side, M):
    """Elbow cap (Elbow_Pad, forearm bone): a cushion-shaped dome on the back of
    the elbow, rounded-rectangle outline (superellipse CAP_SQ), oval in side view
    (reference back / side views). Closed underneath, inside the forearm; painted
    line just above where it leaves the forearm."""
    c = p["CAP"]
    fr, _ = bone_frame(side, "forearm")
    th0 = math.radians(-90.0 + c.get("TH_OFF", 0.0))
    hc = 0.5 * (c["H0"] + c["H1"])
    hh = 0.5 * (c["H1"] - c["H0"])
    q, dp = c["SQ"], c["DOME"]

    def outline(phi):                              # superellipse boundary, (s, t)
        cs, sn = math.cos(phi), math.sin(phi)
        k = (abs(cs) ** q + abs(sn) ** q) ** (-1.0 / q)
        return cs * k, sn * k

    def point(rho, phi, rbase=None):
        s, t = outline(phi)
        s, t = s * rho, t * rho
        f = max(0.0, 1.0 - rho ** dp) ** (1.0 / dp)
        if rbase is None:
            # bulge peaks a little toward the top (reference side view: rounder above)
            r = c["BASE"] + (c["TOP"] - c["BASE"]) * f + c.get("TILT", 0.0) * (-s) * f
        else:
            r = rbase
        # straight-sided in the back view: x across the back, base on the cylinder
        # of radius BASE, the dome height added straight out (normal = back)
        h = hc + s * hh
        x = t * c["W"]
        nrm = fr.d(th0)
        tang = fr.d(th0 + math.pi / 2)
        base = math.sqrt(max(1e-8, c["BASE"] ** 2 - x * x))
        return fr.S + fr.a * h + tang * x + nrm * (base + (r - c["BASE"]))

    na, nr = c["SEGS"], c["RINGS"]
    phis = [2 * math.pi * i / na for i in range(na)]
    rhos = [((k + 1) / nr) ** 0.8 for k in range(nr)]
    rhos[-1] = 1.0
    bm = bmesh.new()
    pole = bm.verts.new(point(0.0, 0.0))
    rings = [[bm.verts.new(point(rh, ph)) for ph in phis] for rh in rhos]
    under = [bm.verts.new(point(0.85, ph, c["BASE"] - c["UNDER"])) for ph in phis]
    upole = bm.verts.new(fr.pt(hc, th0, c["BASE"] - c["UNDER"]))
    for i in range(na):
        j = (i + 1) % na
        bm.faces.new((pole, rings[0][i], rings[0][j]))
        for a, b in zip(rings[:-1], rings[1:]):
            bm.faces.new((a[i], b[i], b[j], a[j]))
        bm.faces.new((rings[-1][i], under[i], under[j], rings[-1][j]))
        bm.faces.new((under[j], under[i], upole))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    if pole.link_faces[0].normal.dot(-fr.v) < 0:      # outside faces the back
        for f in bm.faces:
            f.normal_flip()
        bm.normal_update()
    body = len(bm.verts)
    if c.get("INK_RHO"):
        bvh = BVHTree.FromBMesh(bm)
        guide = [point(c["INK_RHO"], ph) for ph in phis]
        guide += guide[:2]
        M["surface_bead"](bm, bvh, guide, slot=2, step=M["LOD_INK_STEP"], tol=M["LOD_INK_TOL"])
    ob = bpy.data.objects[f"Elbow_Pad.{side}"]
    return ob, bm, body

def build_cuff(p, side, M):
    """Wrist cuff (Wrist_Cuff, forearm bone): a smooth rounded red band round
    the end of the forearm (reference: thin rounded cuff, dark edges), instead of
    the tall notched block. Follows the forearm's wrist section (cast on the
    rebuilt Forearm_Shell), CLEAR off it, bulging BULGE at mid height."""
    c = p["CUFF"]
    fr, _ = bone_frame(side, "forearm")
    fa = bpy.data.objects[f"Forearm_Shell.{side}"]
    me = fa.data
    vs = [fa.matrix_world @ v.co for v in me.vertices]
    bvh_fa = BVHTree.FromPolygons(vs, [tuple(f.vertices) for f in me.polygons
                                       if f.material_index == 0])
    n = c["COLS"]
    ths = [2 * math.pi * j / n for j in range(n)]

    def r_wrist(th):
        d = fr.d(th)
        best = 0.0
        for h in c["SAMPLE_H"]:                      # widest forearm section the cuff covers
            hit = bvh_fa.ray_cast(fr.pt(h, th, 0.3), -d)
            if hit[0] is not None:
                best = max(best, 0.3 - hit[3])
        return best or 0.03

    rb = [r_wrist(th) + c["CLEAR"] for th in ths]
    ts = c["ROWS"]
    outer = []
    for t in ts:
        h = c["H0"] + (c["H1"] - c["H0"]) * t
        prof = math.sin(math.pi * t) ** c["ROUND"]
        outer.append([fr.pt(h, ths[j], rb[j] + c["BULGE"] * prof) for j in range(n)])
    lip0 = [fr.pt(c["H0"], ths[j], rb[j] - c["THICK"]) for j in range(n)]
    lip1 = [fr.pt(c["H1"], ths[j], rb[j] - c["THICK"]) for j in range(n)]
    rings = [lip0] + outer + [lip1]
    bm = bmesh.new()
    vr = [[bm.verts.new(q) for q in ring] for ring in rings]
    loop = vr + [vr[0]]                               # closed: inner wall lip1 -> lip0
    for a, b in zip(loop[:-1], loop[1:]):
        for j in range(n):
            jj = (j + 1) % n
            f = bm.faces.new((a[j], a[jj], b[jj], b[j]))
            f.material_index = 1
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    mid = vr[1 + len(outer) // 2][0]
    if mid.link_faces[0].normal.dot(fr.u) < 0:
        for f in bm.faces:
            f.normal_flip()
        bm.normal_update()
    body = len(bm.verts)
    if c.get("INK_T"):
        out_faces = [f for f in bm.faces if all(v in set(sum(vr[1:-1], [])) for v in f.verts)]
        bm.verts.index_update()
        bvh = BVHTree.FromPolygons([v.co for v in bm.verts],
                                   [tuple(v.index for v in f.verts) for f in out_faces])
        for t in c["INK_T"]:
            h = c["H0"] + (c["H1"] - c["H0"]) * t
            guide = []
            for j in range(n):
                hit = bvh.ray_cast(fr.pt(h, ths[j], 0.3), -fr.d(ths[j]))[0]
                if hit is not None:
                    guide.append(hit)
            guide += guide[:2]
            M["surface_bead"](bm, bvh, guide, slot=2, step=M["LOD_INK_STEP"],
                              tol=M["LOD_INK_TOL"])
    return bpy.data.objects[f"Wrist_Cuff.{side}"], bm, body

# ---------------------------------------------------------------------------
# Elbow bend: the shells were rigid on their bones, so on a bend the forearm's
# top swung straight into the upper arm. Skin-style weights near the joint: the
# forearm's share f(h_e) rises smoothly from 0 (BEND_UP above the joint, upper arm
# rigid above that) to 1 (BEND_FORE below it), measured along the elbow frame's
# axis. Most of the give is in the forearm's top, so the upper arm keeps its shape
# (and barely follows forearm twist).
# ---------------------------------------------------------------------------
BEND_PARTS = ("UpperArm_Shell", "Forearm_Shell", "Elbow_Hinge", "Elbow_Pad")

def elbow_frame(side):
    fu, Lu = bone_frame(side, "upperarm")
    ff, _ = bone_frame(side, "forearm")
    return Frame(fu.S + fu.a * Lu, fu.a + ff.a)

def fore_share(p, h_e, part="", th_e=math.pi / 2):
    """Forearm share at elbow-frame height h_e and angle th_e (+90 = front, the
    crook). The blend is widest at the crook (where the parts would collide)
    and BACK_K times as wide at the back, so the back of the forearm stays rigid
    and the ring simply opens there (under the elbow cap) instead of bulging."""
    b = p["BEND"]
    k = b.get("BACK_K", 1.0) + (1.0 - b.get("BACK_K", 1.0)) * 0.5 * (1.0 + math.sin(th_e))
    f = smoothstep(-b["UP"] * k, b["FORE"] * k, h_e)
    if part == "Elbow_Pad":
        f = 1.0 - (1.0 - f) * b.get("CAP", 1.0)
    return f

def set_bend_weights(p, side):
    ef = elbow_frame(side)
    up, fo = f"upperarm.{side}", f"forearm.{side}"
    out = {}
    for part in BEND_PARTS:
        ob = bpy.data.objects.get(f"{part}.{side}")
        if ob is None:
            continue
        gu = ob.vertex_groups.get(up) or ob.vertex_groups.new(name=up)
        gf = ob.vertex_groups.get(fo) or ob.vertex_groups.new(name=fo)
        mw = ob.matrix_world
        n_mix = 0
        for v in ob.data.vertices:
            h_e, th_e, _r = ef.cyl(mw @ v.co)
            f = fore_share(p, h_e, part, th_e) if p.get("BEND") else (0.0 if part == "UpperArm_Shell" else 1.0)
            gf.add([v.index], f, "REPLACE")
            gu.add([v.index], 1.0 - f, "REPLACE")
            n_mix += 0.0 < f < 1.0
        out[ob.name] = n_mix
    return out

def deformed(ob, rig):
    """World positions of ob's vertices under the rig's current pose (linear
    blend of its bone vertex groups; the shells use only the arm bones)."""
    mats = {}
    aw, ai = rig.matrix_world, rig.matrix_world.inverted()
    for g in ob.vertex_groups:
        pb = rig.pose.bones.get(g.name)
        if pb is not None:
            mats[g.index] = aw @ pb.matrix @ pb.bone.matrix_local.inverted() @ ai
    mw = ob.matrix_world
    out = []
    for v in ob.data.vertices:
        w = mw @ v.co
        acc, tw = Vector((0, 0, 0)), 0.0
        for g in v.groups:
            m = mats.get(g.group)
            if m is not None and g.weight > 0:
                acc += (m @ w) * g.weight
                tw += g.weight
        out.append(acc / tw if tw > 0 else w)
    return out

def clip_depth(side, tol=0.001):
    """With the current pose: how far forearm-side parts (forearm shell, cap)
    sit inside the upper arm shell (closed mesh), and vice versa. Returns
    {pair: (count of verts deeper than tol, max depth in mm)}."""
    rig = bpy.data.objects["Mannequin_Rig"]
    ua = bpy.data.objects[f"UpperArm_Shell.{side}"]
    fa = bpy.data.objects[f"Forearm_Shell.{side}"]
    cap = bpy.data.objects.get(f"Elbow_Pad.{side}")

    def solid(ob):
        pts = deformed(ob, rig)
        faces = [tuple(f.vertices) for f in ob.data.polygons if f.material_index != 2]
        used = {i for f in faces for i in f}
        return pts, BVHTree.FromPolygons(pts, faces), used

    res = {}
    U = solid(ua)
    F = solid(fa)
    pairs = [("forearm_in_upper", F, U), ("upper_in_forearm", U, F)]
    if cap is not None:
        C = solid(cap)
        pairs.append(("cap_in_upper", C, U))
    for name, (pts, _b, used), (_p, bvh, _u) in pairs:
        n, dmax = 0, 0.0
        for i in used:
            q = pts[i]
            loc, nrm, _f, dist = bvh.find_nearest(q, 0.1)
            if loc is not None and (q - loc).dot(nrm) < 0 and dist > tol:
                # confirm with a ray parity test (nearest-normal is unreliable at rims)
                hits, o, d = 0, q.copy(), Vector((0.137, 0.271, 0.953)).normalized()
                for _ in range(20):
                    h = bvh.ray_cast(o, d)
                    if h[0] is None:
                        break
                    hits += 1
                    o = h[0] + d * 1e-5
                if hits % 2 == 1:
                    n += 1
                    dmax = max(dmax, dist)
        res[name] = (n, round(dmax * 1000, 1))
    return res

def run(M, **over):
    p = dict(P)
    p.update(over)
    ctx = bpy.context
    if ctx.mode != "OBJECT":
        raise RuntimeError("switch to Object Mode first (mode: %s)" % ctx.mode)
    out = {}
    for side in ("L", "R"):
        for which, bone in (("ua", "upperarm"), ("fa", "forearm")):
            ob, bm, body = build_shell(p, side, which, M)
            out[ob.name] = install(ob, bm, body, f"{bone}.{side}")
        out[f"Elbow_Hinge.{side}"] = shrink_hinge(p, side)
        if p.get("CAP"):
            ob, bm, body = build_cap(p, side, M)
            out[ob.name] = install(ob, bm, body, f"forearm.{side}")
        if p.get("CUFF"):
            ob, bm, body = build_cuff(p, side, M)
            out[ob.name] = install(ob, bm, body, f"forearm.{side}")
        out[f"bend_mixed.{side}"] = set_bend_weights(p, side)
    return out

def revert():
    names = [f"{s}.{x}" for s in SHELLS + ("Elbow_Hinge", "Elbow_Pad", "Wrist_Cuff") for x in "LR"]
    done = []
    for n in names:
        ob = bpy.data.objects.get(n)
        if ob is None:
            continue
        prev = bpy.data.meshes.get(base_of(ob.data.name) + "_prevarm")
        if prev is None or prev is ob.data:
            continue
        if n.startswith("Elbow_Hinge"):
            co = [0.0] * (len(prev.vertices) * 3)
            prev.vertices.foreach_get("co", co)
            ob.data.vertices.foreach_set("co", co)
            ob.data.update()
            side = n[-1]                       # rigid on the forearm again
            g = ob.vertex_groups.get(f"upperarm.{side}")
            if g is not None:
                ob.vertex_groups.remove(g)
            ob.vertex_groups[f"forearm.{side}"].add(list(range(len(ob.data.vertices))), 1.0, "REPLACE")
        else:
            cur = ob.data
            ob.data = prev        # weights live on the mesh; group order is unchanged
            if cur.users == 0 and not cur.use_fake_user:
                bpy.data.meshes.remove(cur)
        done.append(n)
    return done
