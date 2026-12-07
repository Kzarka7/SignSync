# Blender mannequin build script

**What was asked**
- Options for the 26 new signs while new samples are pending; user chose to start mannequin work.
- Check the Blender MCP connection, then write a self-contained bpy script that builds, toon-shades and rigs the white/red armored mannequin from the user's turnaround reference.

**What changed**
- New: `SignSync/blender/build_mannequin.py` (Blender 4.x; tested in Blender 5.3.0, EEVEE).
  - 96 faceted mesh parts in `Mannequin/Mannequin_Mesh`, origins at joints; 1.80 m, A-pose, palms inward.
  - Materials: `Mat_Armor_White` #E6E8EC, `Mat_Joints_Red` #B8252A (Diffuse > Shader to RGB > constant ColorRamp > Emission), `Mat_Outline_Black` #141416 via inverted-hull Solidify (flip normals, material offset 1, backface culling).
  - `Mannequin_Rig`: 52 bones (spine, neck, head, clavicles, arms, 3-bone fingers + thumb, legs, feet, toes). Each part has a 100% single-bone vertex group + Armature modifier (rigid, glTF-friendly).
  - Sets view transform to Standard, adds sun `Mannequin_Key`. Re-runnable (removes only its own collection/materials).
- Ran it in the open (unsaved) Blender scene; hid the default Cube (viewport + render), did not delete it.
- Fixed a bug where parenting zeroed part locations.
- Verified with front / 3/4 / back renders and a pose test (arm, elbow, finger, knee, head) - parts move rigidly.

**Decisions and caveats**
- Head is a planar shell + angled faceplate panel only - no facial features ([[mannequin-no-facial-features]]).
- Approximation of the reference: no sculpted ab/pec grooves or panel seam lines; bone rolls left at 0 (finger curl axes not yet tuned for animation).

**Update - ink lines + smoother pieces**
- Explained the all-black viewport: Solid mode draws the outline hull; use Material Preview / Rendered.
- `build_mannequin.py`: 16 sides per section, smooth shading with sharp edges above 35 deg; `freestyle_edge` seam marks (sternum, pec underline, six-pack grid, spine/back plates, head seams); new Line Art object `Mannequin_InkLines` (crease + edge marks + intersections, back-face culling to ignore hulls); camera fallback; neck collar tucked inside back plate; stale view-layer guard on re-run.
- Verified with front / 3/4 / back renders in Blender 5.3.
- Caveat: Line Art occlusion is computed from the scene camera - correct in camera view and renders. Blender 4.0-4.2 legacy GP path untested.

**Update - proportions + head**
- Head: narrower oval cranium, faceplate tapering brow-to-chin, side-panel seam rectangles (seams only, not ears), crown seams.
- Narrower waist (V-taper), thicker neck with red trapezius slope, bigger hand plate and fingers, taller boots with instep seam and longer toe cap.
- Added `Mannequin_Ground` plane with toon `Mat_Ground` (outside Mannequin_Mesh, so not in Line Art or exports).
- Verified with front / 3/4 / side / back / head close-up renders.

**Update - torso anatomy**
- Added outlined plates: `Pec_Plate`, `Lat_Plate`, `Scapula_Plate`, `Glute_Plate` (L/R) and 6 pillow-shaped red `Ab_Block_*` (replaced six-pack seam lines). Now 110 parts.
- Limb bulges: bicep peak, outer forearm, quad sweep + quad seam line; fixed calf bulge direction (limb section +v is forward).
- Verified with front / 3/4 / side / back / torso close-up renders.

**Update - rig tuning**
- Bone rolls set with `align_roll` so +X is the natural bend on both sides (spine/neck forward, shoulder/hip swing forward, elbow flex, wrist + fingers curl to palm; knees use -X).
- All pose bones Euler XYZ; finger/thumb Limit Rotation constraints (curl -15..100 deg, thumb 70; spread only at base joints; no twist) with locked axes.
- Bone collections: Body, Arms, Fingers, Legs.
- Verified: fist (L) + point (R) + elbow flex renders; L/R fingertip positions mirror exactly. Pose reset to A-pose afterwards.

**Update (2026-11-30) - leftover items from the 6-step plan**
- Bevel modifier (angle-limited, 4 mm, 2 segments) before Armature + Outline.
- Red `Neck_Tendon` ridges; slimmer forearm; larger kneecaps; red `Hip_Band` at thigh tops; relaxed finger fan (`FINGER_SPREAD`); head radii ~5% smaller.
- Ground shadow: diagnosed that shadowed ground still reads ~0.43 (sky/bounce) vs cutoff 0.30, so the shadow was invisible. Ground ramp now EASE 0.55 -> 0.90, darker shadow tone, sun moved to the figure's left (Z 75 deg) with 8 deg soft angle. Shadow now visible and soft.
- Now 114 parts. Verified with front / 3/4 / upper-body renders.

**Update (2026-11-30) - code "sculpted" pass**
- Loft builder: `sq` superellipse squareness and `lobes` (localized muscle bulges by t + angle, with automatic ring resampling and mark remapping); `limb_angles(side)` helper.
- Applied: squarer chest (2.5), abdomen (2.4), pelvis (2.6), lats (2.4), deltoid caps (2.8); lobes for bicep, triceps, deltoid insertion, brachioradialis, flexors, vastus lateralis/medialis, rectus, hamstrings, two gastrocnemius heads, tibialis. Pecs moved forward after the squarer chest buried them.
- Verified with front / 3/4 / side / back renders.

**Next plan (agreed focus: mannequin only; user decides when to start signs)**
1. Load the user's turnaround images into Blender behind the model, scaled to 1.80 m, and match joints and widths to the outline.
2. User decides: A) Blender Human Base Meshes (CC0, download needs approval), split into white/red panels on our rig; or B) hand-sculpt on the current pieces.
3. Polish: angular faceplate with brow ridge, segmented hand plates, red elbow/armpit pads, boot sole and toe cap.
4. Open question: does the app show Blender-rendered videos or the 3D model in real time? Line Art and hull outlines don't carry over to real time as-is.

**Update (2026-11-30) - step 1: matched to the turnaround**
- Cropped front/side/back from the user's turnaround into `SignSync/blender/reference/` (+ `reference.json`, 468 px/m).
- New `SignSync/blender/compare_reference.py`: ortho renders at reference scale, silhouette masks, per-5 cm width table, overlay + side-by-side PNGs, IoU-based alignment; adds ortho-only image references in a `Mannequin_Reference` collection.
- Silhouette overlap (IoU): front 0.69 -> 0.86, side 0.72 -> 0.84, back -> 0.87.
- Changes from the measurements: arms closer to the body with hands ~6 cm higher, narrower shoulders and smaller deltoids, head ~20% wider and 4.5 cm forward, deeper/wider midsection, slimmer thighs moved forward, wider stance, slimmer shins with stronger calves, longer/wider boots. Backup of the pre-step-1 script was put in the session scratchpad (temporary).

**Update (2026-11-30) - step 3: face, midriff, kneecaps**
- Face: flat slab visor replaced by a diamond-section helmet mask (brow lip, center ridge seam, angled cheek planes, pointed chin). Still no facial features.
- Midriff: loft builder gained two-color parts (`mat2` + `mat_fn`, ink marks on color boundaries, per-object outline offset) and `sides`/`resample` pass-through. Abdomen front is white; new raised `Midriff_Oval` red plate gives a smooth oval; ab blocks moved onto it. Tried oblique overlay plates (buried in the curved belly) and per-face coloring (stair-stepped edge) first; a wider oval flickers, so it stays ~0.19 m.
- Diamond `Kneecap` plates; stronger thigh taper to the knee.
- IoU after step 3: front 0.865, side 0.839, back 0.869.

**Update (2026-11-30) - viewport ink lines + polish**
- `build_mannequin.py`: Line Art modifier `show_viewport = False`, `show_render = True` (no doubled lines when orbiting; still in renders). Confirmed in a viewport screenshot.
- `part()`/`blob()` gained `outline=` (per-part hull thickness via `outline_thickness`) and `ink=` (per-object Line Art usage).
- Hands: `Hand_Plate` is now two-color (white palm, red back, sq 2.6); white `Hand_Back_Plate` + four `Hand_Seg_<finger>` metacarpal plates leave red gaps. Fingers/knuckles/hand plates use thinner outlines (3.5-6 mm).
- Red `Elbow_Pad` in the elbow crook (forearm bone) and `Armpit_Pad` in the armpit hollow (spine_02, so raising the arm shows more red).
- Boots: rounded heel, closed rounded toe cap with a single lip, `Boot_Sole` (foot bone) + `Toe_Sole` (toe bone) flat slabs; soles use intersection-only Line Art (the crease override had no visible effect).
- Now 133 parts. IoU: front 0.866, side 0.839, back 0.868 (was 0.865 / 0.839 / 0.869).
- Verified with front / 3/4 / side renders and hand, elbow, armpit, boot close-ups.

**Update (2026-11-30) - head/neck, red midriff, painted ink lines**
- User feedback: side view looked like a gorilla with "text neck"; abs read as a vest; wanted the reference's lines head to toe (visible in the viewport).
- Head: domed skull (8 rings, back curves in above the brow), face front near-vertical, chin lowered to ~1.58 m, smaller brow lip. Neck more upright, fuller trapezius behind, tendons pulled back; pec plates lowered and tilted back at the top.
- `Abdomen_Core` now all red (no white front frame), so the midriff wraps abs -> sides -> lower back.
- New painted ink strips (`add_ink_ribbon`, `INK_WIDTH` 4.5 mm): black quads over every marked edge, inside each part's mesh, so lines show in viewport, renders and glTF. Outline hull skips them via an `outline_hull` vertex group. Line Art no longer draws edge marks (still creases + intersections in renders).
- More seams via `limb_col()`: deltoid heads, bicep/triceps grooves, forearm, thigh (quad split, outer, inner, hamstring), shin and calf split, lat/flank/collarbone lines, lower back, back of neck.
- `compare_reference.py`: masks are closed (2 px) so thin black lines no longer count as holes; reports `iou` (closed) and `iou_raw` (old metric).
- Shapes only (old metric, lines off): front 0.867, side 0.851, back 0.868 (start of day 0.865 / 0.839 / 0.869). Closed metric: 0.875 / 0.866 / 0.878, identical with or without lines.
- Verified with front / 3/4 / side / back / head-side renders and viewport screenshots. Renders copied to `SignSync/blender/renders/`.

**Update (2026-11-30) - head rebuild**
- User feedback: pointy thing on the forehead, seams wrong/disconnected, ears too large, jaw not sharp.
- `Head_Shell` + `Head_Faceplate` replaced by one mesh from `build_head()`: cross-sections measured on the head close-ups (`HEAD_SKULL`, `HEAD_FACE_*` tables) - oval cranium, shield mask with cheek-line creases and a flat chin plate, sharp jaw edge from ear to chin. Small `Head_Ear` plates (painted rim).
- Seams via `paint_surface_lines()`: guide points cast from front/side/back views onto the head and joined into one connected network (brow line, shield edge, chin plate, crown strips over the top and down the back, back cross seam, temple line to the ear, crown-to-ear seam).
- Ink lines are now low beads (`add_ink_bead`, 2.2 mm high) so they stay visible edge-on. Head and ears use Line Art `OCCLUSION_ONLY` (INTERSECTION_ONLY let hidden lines show through the face).
- IoU (closed / raw): front 0.878 / 0.863, side 0.866 / 0.844, back 0.882 / 0.868. Verified with head front/side/back/3/4 renders and a viewport screenshot.
- Mistake + fix: a copy command overwrote `reference/front.png`, `side.png`, `back.png` with head close-ups. Rebuilt them from the user's turnaround (top-aligned crops, sizes from `reference.json`); a re-run of compare reproduces the pre-overwrite scores exactly (all six values).

**Update (2026-11-30) - face profile zigzag + masculine jaw**
- User feedback: side view should zigzag from brow to chin; jaw should run chin -> jaw corner -> ear, not straight to the ear.
- `HEAD_FACE_Y`: brow point (1.712) -> recessed eye plane ~1.3 cm back (1.683) -> straight mask front -> chamfered chin. Mask corner lowered to 1.672 (shield edge + temple line updated).
- `jaw_y()`: jawline chin -> jaw corner (`HEAD_JAW_CORNER` 1.6225, y -0.048), then vertical ramus up to the ear; jaw widest at the corner. Jaw edge column inked (the neck hides the outline there).
- Head outline 5 mm (8 mm filled the brow notch). Neck top slimmed (0.045-0.052 half-width) and tendons moved in so the jaw overhangs the neck.
- IoU (closed / raw): front 0.878 / 0.861, side 0.863 / 0.841, back 0.881 / 0.867 (side -0.002 from the slimmer neck top).
- Verified with jaw close-ups (side, 3/4), head and full-figure renders, and a viewport screenshot. `reference/` crops untouched this time.

**Update (2026-11-30) - front head shape (no egg)**
- User feedback: front view looked like an egg (pointed dome, rounded bulge under the ears).
- Measured the front outline of the reference head vs the model (normalized width per height). Dome widened high up (`HEAD_SKULL` rows 1.762-1.797); lower face per `HEAD_WIDTH_X`: steps in under the ear, near-straight sides to the jaw corner, then tapers to the chin. Bottom skull rings narrowed so no ledge forms under the ear; ears raised 4 mm.
- Normalized front widths now within ~0.02-0.05 of the reference at every height. IoU (closed / raw): front 0.877 / 0.861, side 0.863 / 0.841, back 0.881 / 0.867.
- Verified with head front/side/back/3/4 and jaw close-up renders.

**Update (2026-11-30) - head follows the user's helmet wireframes**
- User supplied 5 helmet wireframes (front, back, side, top, 3/4) and asked to follow them completely.
- Measured silhouettes from the images (chin 1.583 -> crown 1.80 scale). `HEAD_SKULL` refit (~1 cm shorter at the back, flatter top); skull section now widest 55% back from the face with a fuller back half (`HEAD_SKULL_WIDEST`, `HEAD_BACK_SQ`). Face plate slopes smoothly back from the brow; brow corners x 0.0405, mask corner (0.050 @ 1.673), chin corner (0.020 @ 1.598). Jaw: `HEAD_JAW_Y` table, corner at 1.618.
- Seam layout = wireframe panels: two top-panel seams (~+-5 cm) from brow corners over the top and down the back, crown band ear -> over the top -> ear, back cross seam (1.716), temple seams, face plate edge, chin plate + its side lines. New guide kinds: "T" (cast from above), "S" with explicit side, "B" absolute x.
- Ears: boxy 4.8 x 6.1 cm plates with a beveled outer face (two painted rims).
- IoU vs turnaround (closed / raw): front 0.877 / 0.860, side 0.860 / 0.838, back 0.880 / 0.866 (side -0.003 from the shorter skull).
- Verified with front / side / back / top / 3/4 renders matching the wireframe views. Backup of the pre-change script in the session scratchpad (temporary).

**Update (2026-11-30) - ears**
- User feedback: ears barely visible; rotate a bit, move outward, reshape after comparing the two side views.
- Traced the wireframe side-view ear: trapezoid (flat top, near-vertical front, back edge leaning forward, bottom sloping down to the front along the jaw), smaller rounded-quad face, bevel widest at the lower front. New `build_ear()` (`EAR_OUTER`, `EAR_FACE`, `rounded_outline()` with corner fillets): base ring in the skull, rim, beveled face; rim and face edge inked as closed loops.
- Outer face at x 0.081 (was ~0.075), tilted top-out ~8 deg (`EAR_TILT`) and turned ~5 deg toward the back (`EAR_YAW`). Crown band and temple seam end points moved onto the new ear edges.
- IoU (closed / raw): front 0.878 / 0.861, side 0.860 / 0.838, back 0.881 / 0.867.
- Verified with ear close-up, front / side / back / 3/4 head and full-figure renders.

**Update (2026-11-30) - ear inner square removed, neck yoke from wireframe**
- Ears: only the outer rim is inked now (inner face loop removed); the beveled face stays.
- User supplied a 4-view wireframe of the red neck piece. `Neck_Collar` + `Neck_Tendon` replaced by one `Neck_Yoke` shell (`build_yoke()`, `YOKE_*` tables): tilted-top neck tube (hidden in the head) with tendon creases converging to a notch, shoulder wings tucked under the deltoids with open hollow ends, V bib (prow-shaped in plan, center crease, chevron line), rounded back cape. 7 mm shell thickness; silhouettes measured from the wireframe image.
- Yoke is weighted neck -> spine_02 by height (new `weights=` option on `add_mesh`); pose test (neck/head turn, arm raise) deforms cleanly.
- Chest plate top lowered/tucked inside the yoke (old collarbone seam dropped); scapula plates moved 1 cm back onto the cape. Front reads as red neck + trapezius wedges; back shows red between the scapula plates.
- `paint_surface_lines` split: new `surface_bead()` helper.
- IoU (closed / raw): front 0.878 / 0.863, side 0.863 / 0.840, back 0.882 / 0.868. Renders: `SignSync/blender/renders/neck_yoke_*.png`, `ear_outer_rim_only.png`. Script backup in the session scratchpad (temporary).
- Caveat: the wireframe views disagree slightly (front view hides the cape the back view shows), so the back view's cape width was used; the bib and chevron are mostly under the chest/pec plates on the full figure.

**Update (2026-11-30) - neck lean, gaps, lower head**
- User feedback (circled): ragged neck rim under the back of the skull, gap between the jaw and the neck; neck looked too long.
- Head + ears + head joint lowered 3 cm (`HEAD_DROP`; head tables stay in design space around `HEAD_DESIGN`). Figure is now ~1.77 m tall.
- Neck tube leans ~19 deg toward the chin (`YOKE_TUBE` center y -0.006 -> -0.048); top rim refit inside the head (1.582 under the chin, 1.631 at the sides via `YOKE_TOP_SIDE`, 1.640 in the skull). Skull now overhangs the neck cleanly; the throat meets the jaw underside. Tendon / back crease guides moved to the new heights.
- `Neck_Yoke` uses Line Art `OCCLUSION_ONLY` (crease scratches on the mantle in renders); its painted seams remain.
- Pose test (neck bend/turn, head tilt back) clean. IoU (closed / raw) drops as expected from the lower head: front 0.870 / 0.855, side 0.848 / 0.826, back 0.876 / 0.861. Renders: `SignSync/blender/renders/neck_lean_*.png`.

**Update (2026-11-30) - throat, neck sides, back of neck (vs. user's reference renders)**
- User feedback: throat a straight slanted line far from the chin; hump where the back of the neck meets the trapezius; neck sides should drop from the jaw corners before the trapezius (reference front view).
- `YOKE_TUBE` is now (z, front y, back y, half width): throat attaches ~1 cm behind the chin and curves in (steep under the jaw, near vertical at the base); back of the neck vertical under the skull, then out into the upper back (S profile, `YOKE_BACK_Y`).
- Trapezius lowered beside the neck (`YOKE_RIDGE_Z`: 1.556 at x 0.055 -> 1.507 at the tip, ~23 deg) and raised behind the neck so the back has no hump; shoulder corner radii now grow from the center line. Footprint (tube meets mantle) solved iteratively; back flare table removed.
- Pose test (bend forward + turn, tilt back, side bend) clean. IoU (closed / raw): front 0.866 / 0.851, side 0.846 / 0.825, back 0.873 / 0.859. Renders: `SignSync/blender/renders/neck_throat_*.png`.

**Update (2026-11-30) - straighter back of neck, neck + head back, muscle lines**
- Back of the neck is now a near-straight ~22 deg line from under the skull into the upper back (`YOKE_BACK_Y` + tube back y).
- Head and the top of the neck moved 1.5 cm back (`HEAD_BACK`; `yoke_neck_shift()` ramps the shift in over z 1.49 -> 1.56 so the bib / chest attachment stays put).
- New painted muscle lines on the neck: sternocleidomastoid (under the ear -> notch, `YOKE_SCM`), trapezius front edge (back of the skull -> side of the neck -> along the shoulder top, `YOKE_TRAP` / `YOKE_TRAP_TOP`), back-of-neck groove; tendons kept. Old back creases removed. Neck lines are now cast from outside the neck (nearest-point snapping put parts of one line on the inside of the shell).
- Pose test clean. IoU (closed / raw): front 0.866 / 0.851, side 0.843 / 0.822, back 0.873 / 0.859. Renders: `SignSync/blender/renders/neck_muscles_*.png`.

**Update (2026-11-30) - back of neck follows the user's traced line**
- User drew the reference back-of-neck line: it starts under the skull in front of the helmet's back edge, drops near vertical, then curves back concavely. Ours was a straight diagonal.
- `YOKE_BACK_Y` + tube back y (`YOKE_TUBE`) rewritten: back of neck ~1.8 cm in front of the helmet's back edge at the skull, vertical for ~4 cm (z 1.626 -> 1.585), then a concave sweep into the upper back by z ~1.49.
- Pose test clean. IoU (closed / raw): front 0.866 / 0.851, side 0.840 / 0.819, back 0.873 / 0.859. Renders: `SignSync/blender/renders/neck_back_*.png`.
- Follow-up: vertical section lengthened ~0.75 cm (curve into the back starts at z ~1.578 instead of 1.585; tube back moved to match). Pose test clean; side IoU 0.839 / 0.818 (front, back unchanged). `neck_back_side.png` re-rendered.

**Update (2026-11-30) - smooth head, ears, neck**
- User showed Solid-mode screenshots: streaks/fins on the back of the neck, slits at the side of the head, ear with an inner shape. Cause: neck ink beads snapping to the inside of the thin shell (fins), wrinkles where the tube meets the mantle, hard steps on the head (brow -> skull rings, face plate corners); the black outline hulls show in Solid mode with backface culling off and exaggerate them.
- New `cc_smooth()` (one Catmull-Clark level via a temporary Subdivision Surface modifier). Head: smoothed with the face plate edge (crease 0.9) and jaw edge (1.0) kept crisp; jaw ink now a snapped bead. Ears: smoothed into rounded plates, rim bead snapped on. Neck yoke: 4 Laplacian relax passes + Catmull-Clark on the outer skin, ink BVH from the outer skin only, then `bmesh.ops.solidify` for the 7 mm shell; sharp angle 60 deg.
- Verified in Workbench (Solid look, with and without hulls) and toon renders; pose test clean. IoU (closed / raw): front 0.866 / 0.851, side 0.838 / 0.817, back 0.873 / 0.858. Renders: `SignSync/blender/renders/smooth_*.png`.

**Update (2026-11-30) - chest, abs and back from the user's torso references**
- User supplied front / back torso references (saved as `SignSync/blender/reference/chest_front.png`, `chest_back.png`); boundaries traced from them (red / white masks per row, zoomed crops).
- `build_mannequin.py`: `Chest_Plate`, `Abdomen_Core`, `Midriff_Oval`, `Ab_Block_*`, `Pec_Plate`, `Lat_Plate`, `Scapula_Plate`, `Armpit_Pad` replaced by two meshes:
  - `Torso_Core` (red, `build_torso_core()`): `TORSO` section table (monotone cubic `smooth_interp`), waist -> ribcage flare, top rows roll in under the yoke; six-pack relief (`ab_relief`) with painted linea alba, rectus edges, tendon lines, navel; lower back spine + erector lines.
  - `Torso_Plate` (white, `build_torso_plate()`): grid between `PLATE_BOT` / `PLATE_TOP` edges by plan angle, 9 mm above the core, 7 mm wall. Front: V notch, pecs (`PEC_UNDER` fold, `plate_relief`), sternum + pec underline seams, ribcage flanks framing an arched red abdomen. Back: tongue under the neck, diagonal top edge, armpit U cut (red strap), raised shoulder-blade panels (`SCAP_LOOP`), spine seam, diagonal seams to a pointed red lower-back arch.
  - Both weighted pelvis -> spine_01 -> spine_02 by height (`torso_weights`), so they bend together.
- Yoke: bib / cape bottoms raised (`YOKE_BIB_Z`, `YOKE_CAPE_Z`, lower `YOKE_BACK_Y` rows) so they stay inside the core; chevron + prow seams removed (under the plate). Module docstring updated (~1.77 m, ear plates). Now 117 parts.
- Verified: toon front / back / side / 3/4 renders, side-by-side with the references, Workbench Solid check (no fins), pose test (bend forward / back, side bend + twist) clean. IoU (closed / raw): front 0.866 / 0.852, side 0.834 / 0.815, back 0.873 / 0.858 (side -0.004: shallower belly without the raised ab blocks, partly recovered by deepening the waist). Renders: `SignSync/blender/renders/chest_*.png`. Ran `graphify update .`.
- Caveat: our arms hug the torso (turnaround), so the reference's red strap between the back plate and arm only shows in 3/4 views.
- Follow-up: back tongue made pointed like the reference. `PLATE_TOP` back center now rises to an apex at 1.539 (sides from 1.483 at 165 deg); where the neck piece is outside the core, the plate is pushed out to ride `TONGUE_GAP` (8 mm) over it (smooth max against a BVH of the built `Neck_Yoke`). `TORSO_COLS` 144 -> 216 for the narrow point; spine seam starts at the apex. Neck tilt back / bend forward / turn clean. IoU (closed / raw): front 0.866 / 0.852, side 0.835 / 0.815, back 0.873 / 0.857. Renders: `chest_tongue_back.png`, `chest_tongue_b34.png` (+ refreshed `chest_*.png`).

**Update (2026-11-30) - shoulders (deltoids)**
- Compared the reference shoulders (crops of `chest_front.png` / `chest_back.png`) with ours: ours was a squared drum blob with a band.
- `build_mannequin.py`: `Deltoid_Cap` blob replaced by `build_deltoid()` (`Deltoid.L/.R`, upperarm bone, rigid). Arm-frame surface: dome over the joint (`DELT_R` 0.073, `DELT_TOP` 0.064) tapering down the arm, slightly squared sections, front / side / rear head bulges (`DELT_HEADS`), lower edge by angle (`DELT_BOT`) coming to a V at the insertion on the outside (h 0.125) and rising toward the armpit. Kept 8 mm clear of the upper arm + red socket (ray casts, smooth max), relaxed + one Catmull-Clark level, 6 mm shell.
- Ink: painted head seams (front/side, rear/side) converging on the V, painted rim along the lower edge (front -> outside -> back); Line Art `OCCLUSION_ONLY` (rim creases drew doubled lines). Hull grows from the outer skin only.
- Fixed along the way: jagged black bits at the front/back armpit edge (cap followed the faceted arm shell; fixed by the relax + smoothing).
- First size was ~1 cm wider / higher than the turnaround (front 0.860, back 0.867); shrunk. Final IoU (closed / raw): front 0.867 / 0.853, side 0.835 / 0.814, back 0.874 / 0.859 (all at or above before).
- Pose test: arms raised sideways 70 deg and forward 70 deg - cap follows the arm, red armpit shows under it. Renders: `SignSync/blender/renders/deltoid_*.png`. Ran `graphify update .`.
- Caveat: the cap is rigid on the upper arm, so on big raises its top dips into the trapezius (no clavicle blend yet).

**Update (2026-11-30) - fewer vertices on head, neck, shoulders (same look)**
- Method: 10 fixed close-up renders (head + shoulder, 5 angles each) before and after, per-pixel diff (renders are deterministic: rebuild vs rebuild = 0%).
- `build_mannequin.py`: `bevel_body_only()` marks the same edges the angle-limited Bevel picked but only on the body, so ink beads are no longer bevelled (`finish_parts` bevels by weight when `bevel_by_weight` is set); ink bead spacing `LOD_INK_STEP` 3 -> 5 mm (head, neck, deltoids; ears unchanged); `YOKE_COLS` (16,14,18) -> (11,9,12), rows 10/14 -> 7/10; `DELT_COLS` 72 -> 40, rows 16/24 -> 10/14.
- Vertices (mesh / evaluated with modifiers): head 5,706 / 17,312 -> 4,810 / 9,920; each ear 734 / 3,188 -> 734 / 2,464; neck 20,652 / 49,036 -> 10,172 / 22,392; each deltoid 24,558 / 53,544 -> 8,646 / 17,996.
- Diff: 0.4-1.3% of pixels per shot, all 1 px outline shifts (~1 mm). A further step (yoke (9,7,10), deltoid 32 cols) shrank the deltoid outline ~2 px, so it was not kept. IoU unchanged (front 0.868 / 0.853, side 0.835 / 0.814, back 0.875 / 0.859). Neck tilt + arm raise pose and Solid-mode check clean. Diff strips: `renders/lod_diff_*.png`. Script backup in the session scratchpad (temporary).
- Seen in Solid mode (pre-existing, from the torso core): a small ledge on the red upper back beside the shoulder where the core's top edge pokes out of the neck piece.

**Update (2026-11-30) - second vertex pass on head, ears, neck, shoulders**
- `build_mannequin.py`: `simplify_polyline()` (Douglas-Peucker) + `surface_bead(..., tol=)`: ink lines sampled every 3 mm, kept only where the path bends > 0.25 mm (`LOD_INK_TOL`) or the normal turns > ~8 deg; used on head, jaw, ears, neck, deltoids. `trim_inner_shell()` deletes the hidden inner wall of the deltoid shells except a 2 cm band along the open lower edge (`LOD_INNER_KEEP`). `finish_parts` can take a per-vertex `hull_weight` attribute (`set_hull_verts`, currently unused).
- Tried and dropped: trimming the neck piece's inner wall. Its outline is the dark stroke where the deltoid meets the trapezius (it pokes out through the red torso surface); trimming removed it even with a 7 cm band, and an outline on the trimmed band drew a thin second line down the neck. Ink tolerance 0.5 mm gave no further saving (the normal check limits it).
- Vertices (mesh / evaluated), original -> pass 1 -> now: head 5,706/17,312 -> 4,810/9,920 -> 4,358/9,016; ear 734/3,188 -> 734/2,464 -> 550/2,096; neck 20,652/49,036 -> 10,172/22,392 -> 9,724/21,496; deltoid 24,558/53,544 -> 8,646/17,996 -> 5,437/12,118.
- Check vs pass 1 (same 10 shots): head <= 0.03% of pixels, shoulders <= 0.27% (1 px line edges); Solid mode <= 0.31% (ink line edges). IoU unchanged (0.868 / 0.835 / 0.875 closed). Arms-raised + neck-tilt pose matches. Strips: `renders/lod2_diff_*.png`. Ran `graphify update .`.

**Not done / open**
- Wireframe seams are modelled grooves with bevels; ours are painted ink beads on one mesh (no real panel gaps). Face plate not inset.
- In the viewport, seams where plates intersect (pec, ab blocks) still have no line; only renders get those (Line Art).
- Step 2 (base mesh vs hand sculpt) and the renders-vs-real-time app question are still undecided.
- Silhouette gains are modest; a true sculpted look still needs hand sculpting or a base mesh.
- No IK controls (FK only). The scene in `Mannequin Design Blender/1.blend` was rebuilt but not re-saved.
- Animating the 26 new signs; tuning bone rolls for finger/wrist posing.

**Update (2026-11-30) - sharp shoulders in the live scene**
- What was asked: sharper shoulder like the reference, deltoid joined properly to the upper arm and to the neck piece.
- Found: the open scene (`Mannequin Design Blender/1.blend`) has moved past `build_mannequin.py`: `_lo` meshes, rebuilt arms (old ones in hidden `Arm_Old_L/R`), no `Shoulder_Socket` / hand back plates. User chose to work in the live scene, not the script.
- Backup first: `Mannequin Design Blender/1_backup_before_shoulder.blend`.
- New `SignSync/blender/reshape_deltoids_live.py` (run inside Blender: `run(M)` with M = runpy globals of build_mannequin.py; `revert()` restores the previous meshes, kept as `Deltoid.L_prev` / `.R_prev` with fake users). It swaps new mesh data into the existing `Deltoid.L/.R` objects (modifiers, parenting and the upperarm bone kept):
  - flat top sloping ~11 deg down from the trapezius to a sharp outer corner, convex outer wall;
  - lower part narrows onto the upper arm (3.5 mm step) down to a V on the outside, with a painted seam along the lower edge;
  - near-vertical inner wall at x 0.138 just inside the trapezius wing tip, inner top edge painted where it meets the red;
  - red inner band at the open edge; ~1,300 verts each (was 607). Bevel set to weight mode on these two (keeps the corner crisp).
- Verified: before/after renders (front, 3/4, side, back, joint close-ups), Workbench Solid check, poses (arms raised 70 deg sideways and forward, neck tilt). Saved file's defaults rebuild the installed meshes with 0% pixel difference. Renders: `SignSync/blender/renders/shoulder_*.png`. Ran `graphify update .`.
- Caveats: `Arm_Old_L/R` are hidden in the viewport but still render (F12), and their old deltoid seams show through. My check renders hid them temporarily. The scene is not saved to `1.blend` yet. The build script does not contain this or the earlier live-scene work.

**Update (2026-12-02) - shoulder top arc, softer corner (live scene)**
- What was asked: user's cyan overlay: the shoulder top looked flat; it should arc up slightly from the neck and the outer corner should be less sharp, on both shoulders.
- Backup first: `Mannequin Design Blender/1_backup_before_shoulder_arc.blend`. Deltoid.L had been hand-edited (about 97 extra verts along the inner top edge); a copy is kept as the mesh `Deltoid.L_useredit` (fake user), and the user said not to mind it.
- `SignSync/blender/reshape_deltoids_live.py`: `z_top` has a `DOME` arc (10 mm, zero at the neck-side edge and at the outer corner, so the neck joint is unchanged); `SLOPE_X` 0.2 -> 0.12; outer corner fillet `RC_OUT` 2 -> 15 mm sampled with `FILLET_SEG` 5; `CAP_ROWS` 6. These are now the defaults; `run(M)` rebuilds the installed meshes with 0% pixel difference. 1,425 verts per deltoid. Also fixed: re-runs no longer pile up `_prev.NNN` meshes (24 leftover meshes from earlier runs removed; `Deltoid.L/.R_prev` originals kept for `revert()`).
- Verified: front torso, close-ups, side, back, Solid mode, arms raised 70 deg sideways and forward. Renders: `SignSync/blender/renders/shoulder_arc_*.png`. Ran `graphify update .`.
- Not done: the scene is not saved to `1.blend` after this change.

**Update (2026-12-02) - shoulder-to-neck "<", gap to the chest plate, more top bend**
- What was asked: user's drawing on the reference: the shoulder's inner edge makes a "<" where it meets the trapezius, then a curved line with a gap runs down between the shoulder and the chest plate; a bit more bend on the shoulder tops.
- Finding: that curved line is the chest plate's outer edge (front view x 0.156 at its top corner, z 1.48 -> 0.192 at mid-chest); ours had the deltoid poking out in front of the plate's side, so the two surfaces just crossed with no line. The trapezius in the reference reaches out to the shoulder's top corner (~x 0.18); ours stopped at 0.147.
- `SignSync/blender/reshape_deltoids_live.py` (new defaults, `run(M)` rebuilds the scene pixel-identically):
  - `stretch_yoke()`: the live `Neck_Yoke` wings moved 3.5 cm out and 5 mm down at the tips (ramping in from |x| 0.09). The untouched mesh is kept as `Neck_Yoke_lo_orig`; `revert()` restores it along with the deltoids.
  - Deltoid inner edge slants from the top corner (x 0.176) down to the "<" at the chest plate's top corner (x 0.150, z 1.478) (`WALL_SLANT`, `CLAMP_WALL`); the top rolls down inside that edge (`ROLL_IN`).
  - `plate_silhouette()` measures the plate's front edge; the deltoid's front-inner surface is rolled back behind it with a 4 mm gap (`GAP_X`, `RAMP_X`), so the plate edge draws the curved line.
  - Painted line along the deltoid's visible inner edge, from the "<" to the top corner (`SIL_Z`); the old inner-rim line is off.
  - More bend: `DOME` 10 -> 14 mm. `COLS` 48 -> 64 (about 1,880 verts per deltoid).
- Verified: front torso, close-ups of the joint (front, 3/4), back, back 3/4, Solid mode, arms raised 70 deg sideways and forward, neck tilt. Renders: `SignSync/blender/renders/shoulder_neck_gap_*.png`. Backup before this round: `Mannequin Design Blender/1_backup_before_shoulder_arc.blend`. Ran `graphify update .`.
- Not done: scene not saved to `1.blend`. Below about z 1.43 the upper arm hides the rest of the plate edge, so the gap line stops there, short of the armpit.

**Update (2026-12-02) - deeper armpit cut on the chest plate (live scene)**
- What was asked: (1) raise the hands without changing anything: posed `upperarm.L/.R` 80 deg sideways (pose only; still set). (2) Cut more of the torso plate's side so more red shows; keep the plate joined front to back.
- Found: the live `Torso_Plate` is the script's plate with redundant vertices removed (every remaining vertex lies on the script's output), so it was regenerated instead of cutting faces.
- New `SignSync/blender/recut_torso_plate_live.py`: runs `build_torso_plate()` from build_mannequin.py with `PLATE_TOP_CUT` and swaps the mesh into the existing object (modifiers kept, including the user's Smooth by Angle; vertex groups rebuilt in the same order). The armpit U now starts under the outer edge of the pec (57 deg) and drops to 1.293 at the side (was 1.377); both sides (mirrored). Previous mesh kept as `Torso_Plate_prev` for `revert()`. Backup: `Mannequin Design Blender/1_backup_before_side_cut.blend`.
- Verified: plate's white surface is one connected piece, with an ~11 cm band at the narrowest. Renders: arms down (front, side, 3/4, back 3/4, low 3/4) and arms up. Side effect kept on purpose: the plate edge beside the shoulder moved in, so the shoulder gap now shows a thin red strip. `run()` default rebuilds the installed plate pixel-identically. Renders: `SignSync/blender/renders/side_cut_*.png`. Ran `graphify update .`.
- Caveats: with the arms down the upper arm still hides most of the side; the extra red shows mainly from back 3/4 / low angles and when the arms lift. The plate has 22,000 vertices again (was 17,334 after the user's reduction). The user was in Edit Mode on Torso_Plate; restored. Scene not saved to `1.blend`.

**Update (2026-12-02) - arms down; shoulder flush to the chest plate**
- Arms put back to rest pose (pose only).
- User asked to connect the shoulder's inner side to the torso more (torso side cut to be revisited later). Cause of the red strip / gap: the deltoids were fitted to the chest plate edge before the plate's armpit cut moved that edge inward.
- `reshape_deltoids_live.py`: default `GAP_X` 0.004 -> 0.0; re-ran `run(M)` (re-measures the new plate edge). Shoulder now meets the plate edge with only the outline between; defaults rebuild pixel-identically. Arms raised sideways / forward clean. Render: `SignSync/blender/renders/shoulder_flush_cmp.png` (top before, bottom after). Edit Mode on Deltoid.R restored. Ran `graphify update .`.
- Open: thin red line between the upper arm and the torso side below the shoulder (from the side cut); scene not saved to `1.blend`.

**Update (2026-12-02) - shoulder tucked under the chest plate edge (live scene)**
- What was asked: user's circle on the shoulder/chest-plate joint: close the gap where the red torso showed between the deltoid's inner edge and the plate.
- Found: two causes. (1) The deltoid's inner wall was held outside x 0.150, but after the armpit cut the plate's top corner is at x 0.1455, leaving a ~6 mm wedge. (2) Behind the plate edge the deltoid was pushed back to a fixed y -0.012, about 2 mm behind the red core, so the core showed through at z 1.43-1.47.
- Backup first: `Mannequin Design Blender/1_backup_before_shoulder_tuck.blend`.
- `SignSync/blender/reshape_deltoids_live.py` (new defaults): `X_WALL` 0.150 -> 0.138 and `WALL_SLANT` 0.026 -> 0.038 (top corner stays at 0.176); new `CORE_MARGIN` 3 mm + `CORE_BAND` 2 cm: within 2 cm of the plate edge, the pushed-back deltoid stops 3 mm in front of `Torso_Core` (ray cast) instead of the fixed depth. Re-ran `run(M)`; defaults rebuild the trial pixel-identically. Removed 42 orphaned rebuild meshes; installed meshes are `Deltoid.L/.R_shoulder` (~1,920 verts).
- Verified: red pixels near the joint 80 -> 0 (3/4 high view) and 16 -> 2 (front close-up); viewport in the user's view shows no red on either side. Changed pixels: front close-ups 0.7-0.9%, front torso 0.25%.
- Trade-off: wider core bands (2.5-3.5 cm) closed the gap too but pushed white bits through the trapezius on a 70 deg forward raise; 2 cm leaves one tiny sliver there. On a 70 deg sideways raise the front of the armpit shows small white/red fragments, a bit more than before. Both are pose-only artifacts of the rigid deltoid.
- Renders: `SignSync/blender/renders/shoulder_tuck_*.png` (before/final, old vs new poses). Mode, selection, pose and camera restored. Ran `graphify update .`.
- Not done: scene not saved to `1.blend`.

**Update (2026-12-02) - plate notch beside the shoulder, red strip back (live scene)**
- What was asked: after the tuck, the chest plate's top corner no longer touched the red (the tucked deltoid sat between them); reconnect it, and cut a small part of the plate's outer edge (user's circle beside the shoulder) so some red shows.
- Backup: `Mannequin Design Blender/1_backup_before_plate_notch.blend`. The user was in Edit Mode on Deltoid.R; its mesh copied to `Deltoid.R_before_notch` (fake user); pre-notch plate kept as `Torso_Plate_before_notch` (`Torso_Plate_prev` still the original for revert()).
- `recut_torso_plate_live.py`: `PLATE_TOP_CUT` notch at 54-83 deg (up to 3.2 cm lower); plate's front-view edge moves 4-7 mm in at z 1.40-1.48. Mesh now `Torso_Plate_notch` (22,000 verts).
- `reshape_deltoids_live.py`: defaults `GAP_X` 0 -> 0.006, `CORE_MARGIN` off (option kept): the deltoid sits behind the red core up to 6 mm outside the plate edge, so a red strip runs from the trapezius down between plate and shoulder. 1,873 verts per deltoid.
- Verified: both scripts' defaults rebuild the trial pixel-identically; renders in the user's view, front torso, arms raised 70 deg sideways and forward (+ neck tilt): no white bits through the trapezius any more, side raise like before the tuck. Viewport screenshot shows the strip. Renders: `SignSync/blender/renders/plate_notch_*.png`. Ran `graphify update .`.
- Caveats: Edit Mode on Deltoid.R restored, but the user's vertex selection was lost (new mesh). Scene not saved to `1.blend`.

**Update (2026-12-02) - shoulder cavity filled, tucked part follows the torso (live scene)**
- What was asked: user showed the deltoid from below (isolated): a hollow pocket at the front-inner side; it should connect to the red torso.
- Found: behind the plate edge the deltoid's front-inner part was pushed straight back to a fixed y -0.012 (~4 cm), leaving an empty pocket between it and `Torso_Core` (hidden by the plate in the full figure, visible from below).
- Backup: `Mannequin Design Blender/1_backup_before_cavity.blend`.
- `reshape_deltoids_live.py` (new defaults): pushed part hugs the core 3 mm inside it (`CORE_MARGIN` -0.003, `CORE_BAND` 1.0; optional `CORE_ZTOP`). That alone made a white piece poke through the trapezius on a 70 deg forward raise (rigid arm weights), so the hidden part is now weighted to `spine_02` (`BODY_W` 1.0, fading out over `BODY_RAMP` 1 cm inside -> 6 mm outside the plate edge); `install()` writes `upperarm` / `spine_02` vertex groups. Tried a z fade (no help) and narrower / wider ramps (white bits or red outline marks in the armpit on side raises).
- Verified: from below the rim now runs into the core (no red-band sliver / pocket); the red strip by the plate stays; static views change 0.2-0.5% of pixels; forward raise + neck tilt clean (cleaner than before); defaults rebuild the chosen trial pixel-identically. Renders: `SignSync/blender/renders/cavity_*.png`. Ran `graphify update .`.
- Caveats: 70 deg sideways raise shows a small white flap with red bits in the armpit (about the size of the earlier marks). User's Edit Mode (multi-object) and selection restored; Deltoid vertex selection reset by the new mesh. Scene not saved to `1.blend`.

**Update (2026-12-02) - shoulder slit / cavity removed (live scene)**
- What was asked: user's isolated view of the deltoid still showed a cavity: a slit in the front-inner face running up from the rim.
- Found: the push behind the plate edge changed by 3-5 cm between neighbouring columns (~1.3 cm apart), folding the shell over itself; the core-hugging target (previous round) also followed the core's curve and creased the surface.
- Backup: `Mannequin Design Blender/1_backup_before_fill.blend`; Deltoid.R mesh copied to `Deltoid.R_before_fill` (fake user).
- `reshape_deltoids_live.py` (new defaults): `PUSH_SMOOTH` 20 relaxes the push offsets over the grid; `PUSH_KEEP` "gap" holds the full push only in the red strip beside the plate edge; `CORE_MARGIN` back to off (fixed `Y_HIDE` depth, smooth target). Spine weights (`BODY_W`) kept. Tried: smoothing with the full push held everywhere (crease left), no hold (smooth, but the red strip filled in), core hug + hold (crease).
- Verified: isolated top and below views have no slit; red strip visible in the front torso and the user's view; forward raise + neck tilt and sideways raise show only small line marks; defaults rebuild the chosen trial pixel-identically. Changed pixels vs before: 0.9% front torso, ~4% in the joint close-ups. Renders: `SignSync/blender/renders/fill_*.png`. Ran `graphify update .`.
- User state restored (Object Mode, Light active/selected). Scene not saved to `1.blend`.

**Update (2026-12-02) - shoulder tucked by shape, no fold (live scene)**
- What was asked: user's view under the deltoid (their duplicate `Deltoid.R.001`) still showed a sudden bend / V cavity on the inner side.
- State found: Blender had `1_backup_before_fill.blend` open (not `1.blend`), so the previous round's smoothed push was not in the scene; the deltoids were the core-hug version.
- Backup: `Mannequin Design Blender/1_backup_before_smooth_inner.blend`.
- `reshape_deltoids_live.py`: new `TUCK` table (radius scale by plan angle: 1.0 at 50 deg, 0.8 at 90, 0.72 at 125, 0.9 at 160, 1.0 at 180) applied in `pt()`, so the front-inner columns move in as a whole; `GAP_X` default -> None (per-vertex push off, so no spine weights). Inner band offset divides out the scale.
- Verified: from below the rim is a smooth ring (no V); red strip beside the plate visible in the user's view; arms raised 70 deg forward (+ neck tilt) and sideways clean, no armpit bits; defaults rebuild the chosen trial pixel-identically. Changed pixels vs before: 1.4% front torso, ~5% joint close-ups. Renders: `SignSync/blender/renders/tuck_*.png`. Ran `graphify update .`.
- Caveats: the shoulder now runs into the red core along the strip, so that edge has no black outline (the `JUNCTION` line only drew the top part plus a stray dash, so it stays off). The user's `Deltoid.R.001` duplicate still has the old mesh. Changes are in the open backup file, not `1.blend`.

**Update (2026-12-02) - shoulder closer to the torso, thin red line (live scene)**
- What was asked: move the shoulder a bit closer to the torso so only a small red gap shows; shoulder only, no torso changes.
- Backup: `Mannequin Design Blender/1_backup_before_tuck_less.blend` (open file is still `1_backup_before_fill.blend`).
- `reshape_deltoids_live.py`: `TUCK` 0.8 / 0.72 / 0.9 -> 0.85 / 0.79 / 0.92 (at 90 / 125 / 160 deg). Red strip in the user's view went from ~15-23 px to ~2-7 px wide at the shoulder (tried 0.87 / 0.82 / 0.93 and 0.9 / 0.86 / 0.95: gap closed in places). Only `Deltoid.L/.R` rebuilt; plate and core untouched.
- Verified: defaults rebuild the chosen trial pixel-identically; underside still a smooth ring; arms raised 70 deg forward (+ neck tilt) and sideways clean. Changed pixels: 0.44% front torso, 2.3% 3/4 close-up. Renders: `SignSync/blender/renders/tuck_less_*.png`. Ran `graphify update .`.
- Not done: nothing saved to `1.blend`.

**Update (2026-12-02) - even shoulder-to-plate gap (live scene)**
- What was asked: the red gap between the shoulder and the chest plate was wide at the top, narrow in the middle, wide at the bottom; make it even and ~2 mm smaller. Shoulder only.
- Backup: `Mannequin Design Blender/1_backup_before_even_gap.blend` (open file still `1_backup_before_fill.blend`).
- Measured in an ortho shot along the user's view (`gap_R`): red strip per image row, ray cast for what borders it and its world z. Before: 11.5 mm (z 1.467) -> 2.9 mm (1.43) -> 10.1 mm (1.408).
- `reshape_deltoids_live.py`: new `TUCK_H` (world z, factor on the `TUCK` pull-in), applied in `pt()` via `s_at()`; inner band uses the same scale. Fitted in two passes (secant from factor 1.0 / 0.8, then one correction) to a 4.5 mm target: now 4.0-5.1 mm along the shoulder from z 1.414 to 1.475, one 2.7 mm spot at 1.411.
- Verified: defaults rebuild the fitted trial pixel-identically; underside still a smooth ring; arms raised 70 deg forward (+ neck tilt) and sideways clean. Changed pixels: 0.75% front torso, 3-4% joint close-ups. Renders: `SignSync/blender/renders/even_gap_*.png`. Ran `graphify update .`.
- Not changed: below the shoulder (z < 1.405) the strip borders the upper arm and stays ~10 mm (not the shoulder). Nothing saved to `1.blend`.

**Update (2026-12-02) - shoulder side view like the reference (live scene)**
- What was asked: in side view the shoulder's lower edge was a straight V and the cap a box; match the reference model (rounded cap, soft curved lower edge).
- Backup: `Mannequin Design Blender/1_backup_before_side_shape.blend` (open file still `1_backup_before_fill.blend`).
- `reshape_deltoids_live.py` (new defaults): `BOT_SIGNED` smooth periodic lower-edge curve by signed angle (Catmull-Rom; lowest slightly to the front, front end lower than the back, soft U); `CURVE_Y` 2 -> 4 (domed top front-to-back); `RC_FB` 0.03 (rounder top corners at front/back via `rc_of()`); `BULGE` 0.014 -> 0.02. `TUCK_H` refitted (the bigger bulge had closed the gap): red gap to the plate 4.0-5.1 mm along the shoulder, one ~2.5 mm spot at z 1.41.
- Verified: side views L/R; defaults rebuild the fitted trial pixel-identically; underside still a smooth ring; arms 70 deg forward (+ neck tilt) and sideways. Renders: `SignSync/blender/renders/side_shape_*.png`. Ran `graphify update .`.
- Caveats: forward raise shows a small white chip at the front-inner edge against the trapezius. The head sits lower than in the previous round's renders; that changed before this round started (not from this script). Nothing saved to `1.blend`.

**Update (2026-12-02) - red recess behind the shoulder (live scene)**
- What was asked: user's circle on the shoulder's back edge (side view): it sat white-on-white against the back plate; the reference has a dark red recess between deltoid and back.
- Backup: `Mannequin Design Blender/1_backup_before_back_gap.blend` (open file still `1_backup_before_fill.blend`).
- `reshape_deltoids_live.py`: `tuck_s()` now also pulls in the back side (`TUCK_BACK`, by |angle|: 0.86 at 90, 0.78 at 125, 0.9 at 160) with its own height factor (`TUCK_H_BACK`: 1.6 at z 1.39 -> 0.6 at 1.48, so more toward the bottom); `s_at()` picks `TUCK_H` / `TUCK_H_BACK` by side. Front unchanged (97 px of 360k differ in the front gap shot).
- Verified: side views show a red recess down the back edge of the shoulder; back 3/4 shows a red channel to the back plate (the reference's red strap); defaults rebuild the trial pixel-identically; arms 70 deg forward (+ neck tilt) and sideways fine. Renders: `SignSync/blender/renders/back_gap_*.png`. Ran `graphify update .`.
- Not fitted: the back gap was tuned visually (an image measurement in the back 3/4 view could not separate the strip from the trapezius red), so its width is not as even as the front. Nothing saved to `1.blend`.

**Update (2026-12-02) - shoulder lower rim visible on the inner side (live scene)**
- What was asked: the shoulder's lower edge / outline disappeared toward the inner side (front and back views); adjust the bottom so the outline shows.
- Found: the `TUCK` pull-in also shrank the lower rim on the inner side, so it sank inside the upper arm (no step, no outline), and the painted lower-edge line only ran -135..135 deg.
- Backup: `Mannequin Design Blender/1_backup_before_rim.blend` (open file still `1_backup_before_fill.blend`).
- `reshape_deltoids_live.py`: `RIM_CLEAR` 0.035: in the lowest 3.5 cm the tucked shell is held >= `GAP` (3.5 mm) off the upper arm; `EDGE_BOT` (-175, 175); the inner red band is now offset from the final shell points. Tried first: fading the tuck out near the rim (exposed the red inner band) and only extending the line (it stayed buried in the arm).
- Verified: front and back 3/4 views show the step and line reaching the red strip; front gap unchanged (4.0-5.1 mm, one 2.4 mm spot); side view unchanged; arms 70 deg forward (+ neck tilt) and sideways clean; defaults rebuild the trial pixel-identically. Renders: `SignSync/blender/renders/rim_*.png`. Ran `graphify update .`.
- Not done: nothing saved to `1.blend`.

**Update (2026-12-03) - elbow ring and bicep seams (live scene)**
- What was asked: user's side-view comparison circles: (1) a seam from under the shoulder down to the elbow, curving back at the bottom (reference bicep panel edge); (2) the elbow red band was a wide straight band, reference has a thin curved ring. Make the arm as close to the reference as possible.
- Backup: `Mannequin Design Blender/1_backup_before_arm.blend` (open file still `1_backup_before_fill.blend`).
- New `SignSync/blender/reshape_arm_live.py` (`run(M)` / `revert()`): resamples `UpperArm_Shell.L/.R` and `Forearm_Shell.L/.R` from their current surface (16 -> 48 columns, same shape) and rebuilds the elbow ends. In an elbow frame (bisector of the two bones): upper arm rim `-UA_RIM + UA_SLANT*sin(theta)` (lower at the front), forearm rim `GAP` 10 mm below it, plus a U notch at the crook (`NOTCH_*`, ~2.7 cm) where red shows (reference front view). Rims turn in (`LIP`, red) and close with red caps; painted lines along both rims (`RIM_INK`). `Elbow_Hinge` outer wall capped at r 0.045 so it sits recessed. Upper arm: old short front line dropped; new painted bicep seams `SEAM_LAT` (curves back to the middle of the ring) and `SEAM_MED` (inner side, front view); other ink lines kept and moved with the surface. Originals kept as `<mesh>_prevarm` (fake user).
- New `SignSync/blender/arm_shots.py`: fixed ortho close-ups of the right arm (side, front, back, front/back 3/4; custom views allowed), Line Art + Arm_Old hidden during renders and restored.
- Verified: before/after strips `SignSync/blender/renders/arm_elbow_*_cmp.png` (changed pixels 1-4%, only at the elbow and seams); arms raised 70 deg sideways and forward (+ neck tilt) clean; viewport shows the thin ring with outlines. Defaults rebuild the installed meshes. Ran `graphify update .`.
- Caveat: elbow bends (60 / 110 deg) push the forearm top into the upper arm, the same as before this change (rigid parts, no flex fix). Elbow_Pad (back) unchanged.
- Not done: triceps horseshoe panel and the larger rounded elbow cap seen in the reference back view; nothing saved to `1.blend`.

**Update (2026-12-03) - triceps panel, elbow cap, smaller bicep (live scene)**
- What was asked: add the reference's triceps panel and elbow cap, then reduce the bicep.
- Backup: `Mannequin Design Blender/1_backup_before_triceps.blend` (open file still `1_backup_before_fill.blend`).
- `SignSync/blender/reshape_arm_live.py` (new defaults; `run(M)` rebuilds the installed meshes):
  - `SEAM_TRI`: painted inverted-U triceps seam on the back of the upper arm (rounded-square top ~9 cm above the ring, ~6 cm wide, centred at -80 deg so it sits over the cap in the back view, legs down to the ring); old single back line dropped (`DROP_BACK_INK`).
  - `build_cap()` / `CAP`: `Elbow_Pad.L/.R` rebuilt as a cushion dome on the back of the elbow (forearm bone): ~10 cm tall from 3.6 cm above the joint, 5.5 cm wide with straight sides in the back view, ~2.8 cm proud, oval in side view, painted outline near its base.
  - `BICEP` 0.5: front bulge (excess over the back at the mirrored angle) halved; front contour in side view ~8-9 mm further back at mid upper arm; seams and kept ink follow the new surface.
  - Fixed: revert + run had stacked mesh-name suffixes (`_prevarm_arm`, `_prevarm_prevarm`); names cleaned and `base_of()` added; `revert()` now also restores `Elbow_Pad` and drops orphaned rebuilds.
- Verified: back view cap centred under the U with red ring showing beside it (like the reference); side view oval cap; front unchanged apart from the bicep; elbow bend 60 / 110 deg, arms raised 70 deg forward (+ neck tilt) and sideways. Changed pixels vs the previous round 1.1-2.2%. Renders: `SignSync/blender/renders/arm_triceps_*`. Ran `graphify update .`.
- Not done: elbow bends still push the forearm top into the upper arm (pre-existing, rigid parts); deltoids not refitted to the slimmer bicep (no visible gap at rest); nothing saved to `1.blend`.
- Saved: the scene (all shoulder, plate and arm work) is now saved as `Mannequin Design Blender/1.blend` and Blender has that file open; the previous 1.blend was copied to `1_previous_before_arm_save.blend` first.

**Update (2026-12-03) - elbow bend without clipping (live scene, 1.blend open)**
- What was asked: fix the forearm clipping into the upper arm on elbow bends.
- Backup: `Mannequin Design Blender/1_backup_before_elbow_bend.blend`.
- Cause: the shells were rigid on their bones; measured on the rigid arm, the forearm sat up to 15 / 26 / 47 mm inside the upper arm at 60 / 90 / 110 deg.
- `SignSync/blender/reshape_arm_live.py`: `BEND` defaults + `set_bend_weights()` (called by `run()`): skin weights near the joint on `UpperArm_Shell`, `Forearm_Shell` and `Elbow_Hinge` (forearm share blends from 4 cm above to 9 cm below the joint at the crook, `BACK_K` 0.2 of that at the back so the back stays rigid and the ring opens under the cap); `Elbow_Pad` stays rigid on the forearm (blended, it smeared). `clip_depth()` measures overlap in the current pose; `revert()` also makes the hinge rigid again.
- Verified: rest pose pixel-identical; overlap 0 at 60 deg, 5 mm at 90 deg, 25 mm at 110 deg (inside the crook, hidden); side, front 3/4 and back 3/4 renders at 60 / 90 / 110 / 140 deg; forearm twist 80 deg (upper arm barely shears). Renders: `SignSync/blender/renders/elbow_bend_*_cmp.png` (left rigid, right now). Ran `graphify update .`.
- Caveats: at 140 deg the forearm folds against the bicep (overlap hidden behind the forearm). Forearm twist turns the whole forearm and cap (rig: twist is on the forearm bone; pre-existing). Not saved to `1.blend` after this change.

**Update (2026-12-03) - forearm taper and wrist cuff (live scene, 1.blend open)**
- What was asked: improve the forearm and wrist to match the reference (user also asked not to be prompted about saving; [[mannequin-no-save-prompts]]).
- Backup: `Mannequin Design Blender/1_backup_before_forearm.blend`.
- Compared with the reference: its forearm is fuller in the upper third (bulge on the outer side) and tapers to a narrow wrist, with no seam lines; its wrist cuff is a thin rounded red band. Ours was a near-straight cone with a "+" and a cross line, and a tall boxy notched cuff.
- `SignSync/blender/reshape_arm_live.py` (new defaults; `run(M)` rebuilds them): `FA_SCALE` (radius x1.05 at the upper third -> x0.85 at the wrist) + `FA_LAT` (extra outer-side bulge up to +5%); `DROP_FORE_INK` drops the forearm's old painted lines; `build_cuff()` / `CUFF` rebuilds `Wrist_Cuff.L/.R` as a smooth rounded red band (h 0.198-0.226 on the forearm bone, 1.5 mm off the new wrist, 4 mm bulge) with painted lines along both edges. `revert()` also restores the cuff. Helpers `interp()`, `fa_scale()`, `Surface.scale_by()`.
- Verified: forearm side / front / back close-ups before vs after (`SignSync/blender/renders/forearm_*_cmp.png`); wrist flex / extension / side bend and elbow 90 deg (overlap 5 mm in the crook, as before). Ran `graphify update .`.
- Caveats: on wrist bends the hand's top slides inside the cuff (rigid hand plate). Not saved to `1.blend`.

**Update (2026-12-03) - shorter upper arm, centred elbow cap, muscle forms (live scene, 1.blend open)**
- What was asked: reduce the upper arm length; centre the object on the back of the arm (the elbow cap the user had selected); add real muscle forms (not just lines).
- Backup: `Mannequin Design Blender/1_backup_before_shorten.blend`.
- Reference measured (front view, figure 1.77 m): upper arm : forearm about 1.0 (ours 1.3). Upper arm bone 0.2858 -> 0.2508 m (3.5 cm); shoulder and deltoid unchanged, elbow / forearm / hand / fingers 3.5 cm higher.
- New `SignSync/blender/shorten_upperarm_live.py` (`run(total)`; amount stored on the scene as `upperarm_shorten`): moves the upperarm tail and the forearm subtree bones (Edit Mode, absolute targets assigned twice) and every mesh deformed by those bones, old hidden copies included. First attempt moved the bones twice (connected joints dragged the children); fixed by restoring exact bone positions from the backup armature + one shift (all moved bones exact, all others unchanged, finger bones match their meshes).
- `SignSync/blender/reshape_arm_live.py`: upper arm source squeezed below `UA_KEEP_H` 0.12 to the bone length (`UA_SRC_LEN`, `ua_hmap()`; seams follow); shells now resampled in dense rows (`ROW_STEP` 6 mm, Catmull-Rom between source rings, `Surface.r_cr()`); `muscle()` + `MUSCLE` table: raised bellies (biceps 6 mm, brachialis 8, triceps lateral / long heads 10, brachioradialis 11, extensors 8, flexors 9), inset triceps tendon inside the U, 4 mm grooves along the bicep / triceps seams and two forearm grooves (ulna line, brachioradialis | flexors). Elbow cap `TH_OFF` 22 deg toward the outside and triceps U centre -68 (straight back view: cap ~1 cm outside centre, as in the reference).
- Verified: defaults rebuild the trial pixel-identically; before/after `SignSync/blender/renders/arm_muscle_*_cmp.png`; viewport shows the muscle shapes in the shading; elbow 90 deg overlap 7 mm in the crook (was 5), 120 deg deeper (hidden); arm raises fine. Ran `graphify update .`.
- Caveats: in front-lit renders the toon shading shows the forms mainly at the outline; they read best in the viewport / side light. Not saved to `1.blend`.
