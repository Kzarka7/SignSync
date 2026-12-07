# Glitch sign fixes

**What was asked**
- Read-only catch-up on the sign-retarget work, then: fix the glitch signs (HARD_OF_HEARING, NUMBER, POSS-2, PERSON, WITH, HAPPY, FRIEND, WHERE) with better takes.

**What changed**
- Found: the ~490 mm/frame² elbow spikes were not in the take data. They sat in the generated lead-in (frames 13–19) or lead-out (WITH, WHERE). The elbow swivel is measured from the fixed `ELBOW_REF` (down, a little forward); when the shoulder–wrist line points along it (a rising hand passes within ~5°), the reference flips 180° in one frame and the elbow with it (HARD_OF_HEARING: 42 cm in one frame, before any collision push). NUMBER and HAPPY also hit it inside the sign: the 50% natural-elbow mix flipped sides.
- `blender/retarget_landmarks.py`:
  - `SWIVEL_SAFE_DEG = 20`, `SWIVEL_NAT_MIN_DEG = 20`, `_ref_angle()`.
  - `_lead_elbows()` (called at the end of `lead_frames`): when the lead path comes within 20° of `ELBOW_REF`, the start elbow is carried along the wrist path (rotation-minimising frame) and the remaining turn eased in. Otherwise the old eased swivel is kept (carrying it everywhere made BOY worse: 18 → 32).
  - `_carried_elbows()` (used by `smooth_targets` when a sign's wrist path comes within 20°): elbow angle measured/smoothed in a carried frame; the natural-elbow angle is taken only where its frame is defined, interpolated/held elsewhere (a fading mix swung 46% → 3% → 25% in 4 frames on HAPPY).
  - Scan of all 113 signs: only 22 reach the zone; the other 91 give identical results, so they were not re-baked.
- Re-baked the 22 (`batch_bake.start_batch`, 22 min, 0 errors): CORRECT, DAY, FINE, GOOD, HAPPY, HARD_OF_HEARING, HELP, LEARN, MAYBE, MONEY, NAME, NUMBER, PERSON, POSS-2, SIGN, STOP, TODAY, WATER, WEEK, WHERE, WITH, WITHOUT.
  - Elbow accel peaks: HARD_OF_HEARING 489 → 17, NUMBER 489 → 16, POSS-2 490 → 31, PERSON 473 → 12, WHERE 296 → 31, WITH 205 → 13, HAPPY 179/183 → 20/12, DAY 80 → 8, STOP 78 → 12, WEEK 74 → 15, SIGN 70 → 11. HAPPY L wrist twist 35 → 8°/frame, its impossible-twist frames 29 → 0. Contact counts unchanged, body penetration ≤ 2 mm.
- FRIEND: new take `FRIEND-3e3ec0eb` (screened 14 takes on the pipeline without baking, baked 3). Wrist twist 41/51 → 20/12°/frame, same ~170° flip, 56 hand-contact frames (gap 3.5 cm). Checked with 6 front stills. `batch_picks.json` updated (with a note).
- `APPROVAL_LIST.md`: 23 rows regenerated (Notes/OK kept). 53 signs without flags (was 49); elbow-accel flags 21 → 7 signs (all ≤ 31). Sheets 01–11 re-rendered (12 unchanged).
- `blender/export/signsync_avatar.glb` re-exported (113 animations, 11.1 MB). Ran `graphify update .`.

**Decisions and caveats**
- POSS-2 kept its take: every right-hand take has 37–89 "impossible twist" frames, so the palm-out shape sits past `TWIST_RANGE` on this arm, not a take problem. Its 89 face-contact frames (8 cm mean gap) come from the source: fingertips at chin height under the nose, like WATER.
- FRIEND's remaining twist flag is the sign's own hand flip.
- Blender closed once mid-session (quit.blend written); reopened via Recover Last Session (`2_17613_autosave.blend`). Nothing saved.

**Not done / open**
- Remaining mild elbow flags: POSS-2, WHERE (31), WITHOUT (23), LEFT (21), HAPPY (20), YESTERDAY (19), IX-3 (18).
- Per-sign review of the sheets; recognizer round-trip; A–Z and pronouns.

## Follow-up: remaining elbow flags (same day)

**What was asked**: fix the remaining elbow flags; start the full re-bake.

**What changed**
- `blender/retarget_landmarks.py` `lead_frames`: leads whose planned elbow accelerates over `LEAD_ELBOW_ACC` (12 mm/f²) are stretched up to `LEAD_MAX_FRAMES` (36); `_lead_elbows` keeps the smoother of eased vs carried elbows; `_match_elbow_velocity` matches the sign's elbow velocity at the join. First full re-bake made POSS-2 (31 → 255), HAPPY (20 → 39), NUMBER (16 → 33) worse: the planned elbow already arrives moving, and the full sign velocity was added on top. Fixed: only the difference is added.
- POSS-2: new take `POSS-2-a5af3d6c` (`batch_picks.json`, with note). The old take's wrist started ~11 cm inside the chest; the collision pass pushed the folded arm 20 cm and the IK pole flipped (45 cm elbow jump in one frame). Screened all 60 takes for body depth, baked 3, checked front/side stills (flat hand palm out at the shoulder). Impossible-twist frames 89 → 11, the false 89 face-contact frames gone.
- Second full re-bake (113, 0 errors, 75 min). Elbow-accel flags 7 signs → 1 (HAPPY L 19); worst peak 31 → 19 (WHERE 31 → 11, WITHOUT 23 → 9, LEFT 21 → 14, IX-3 18 → 10, YESTERDAY 19 → 13). No sign newly over a threshold except GRANDMOTHER body penetration 4.3 → 8 mm (3 frames where the lead-in reaches the chin). Contact counts unchanged.
- `APPROVAL_LIST.md`: all 113 rows regenerated (Notes/OK kept); 57 signs without flags (was 53). Ran `graphify update .`.

**Decisions and caveats**
- Tried and dropped: velocity matching over the last 10 frames only (no better); aiming the lead at each end frame's collision-solved position (wrist accel 200+).

**Not done / open**
- (Done later: after the user left Edit Mode, all 12 sheets re-rendered and `export/signsync_avatar.glb` re-exported, 113 animations, 11.2 MB. Play didn't work for the user because `sign_CORRECT` had been assigned to the mesh, not Bones: reassigned to Bones.)
- (HAPPY / GRANDMOTHER: fixed in the follow-up below.)

## Follow-up: HAPPY and GRANDMOTHER (same day)

**What was asked**: fix HAPPY (L elbow 19) and GRANDMOTHER (8 mm body penetration) too.

**What changed**
- GRANDMOTHER: the dip was in the lead-in (frames 31–33 of a 36-frame lead), the fingertip rising through the chin up to 4 cm; the settle pass moves a wrist at most 3 cm per round. `retarget_landmarks.py`: `SETTLE_EXTRA = 2`, extra settle rounds after relink while a round still moves something (no change on clean signs).
- HAPPY: IK elbow came out 1.6x the planned lead elbow (the old limit assumed 1.33x). `LEAD_ELBOW_ACC` 0.012 → 0.008 (longer leads where the elbow swings hard).
- Third full re-bake (113, 0 errors). Elbow flags 1 → 0 (HAPPY L 19 → 13); body > 4 mm: none (GRANDMOTHER 8 → 0). Contacts unchanged. 58 signs without flags.
- New flag: WHERE L wrist accel 11 → 16 (lead-out, from a 23 cm collision correction fading out; its take sits deep in the body like old POSS-2).
- GOOD_EVENING / IX-2pl finger accel rose (42 → 54, 32 → 40) — a metric artifact: `motion_metrics` measures the fingertip angle as a rotation-vector length, which folds at 180° (150 → 178 → 152 instead of → 208); the motion is smooth.
- `APPROVAL_LIST.md` (113 rows, Notes/OK kept), all 12 sheets, `export/signsync_avatar.glb` (113 animations, 11.3 MB). Bones active with `sign_CORRECT`. Ran `graphify update .`; Blender lane in `Project Home.md` claimed, then freed.

**Not done / open**
- WHERE: screen takes for one that starts outside the body (as for POSS-2).
- Finger-accel metric: unwrap the angle through 180° (quaternion sign continuity); would change many finger flags.

Related: [[Project Home]], [[2026-12-06 GLB export and number signs batch]], [[2026-12-05 Natural sign motion]]

## Follow-up: lighter hands (same day)

**What was asked**: reduce the hand detail (viewport lag) to the body's density, with smooth shading.

**What changed**
- Checked first that the body part of the live mesh matched `UE_Mannequin_coarse` exactly (no user edits lost by a rebuild).
- `smooth_hands.round_fingers(level=0)` (was level 2): rounded fingertips and capped segment ends kept, no subdivision, hands smooth-shaded. Mesh 38,189 → 5,991 vertices (hands 34,360 → 2,162). Every vertex still weighted; only the Armature modifier on the mesh.
- Old mesh kept in the .blend as `Mesh_hands_subd2_backup` (fake user). `smooth_hands.py` docstring updated.
- Checked with a 6-sign close-up sheet (STOP, THREE, HELLO, TIRED, CAN, FIVE): smooth, closed, no gaps at bends; slight faceting on the palm like the body.
- Re-rendered the 12 approval sheets; re-exported `export/signsync_avatar.glb` (113 animations, 11.3 → 8.6 MB). Bakes unaffected (the collider uses the coarse mesh). Ran `graphify update .` (removed a stale lock left by an interrupted run of mine; its process was gone).

**Not done / open**
- Viewport speed not measured on the user's device. The .blend is still the unsaved autosave copy.
