Continue the SignSync sign-fix work on the Blender mannequin (Blender avatar lane): finish STAGE 7.
Stages 1–6 are done and baked; stage 7 is half-way. Don't re-plan; pick up exactly where the previous
session stopped.

## Read first (in this order)
1. The previous session's transcript (it has every decision, number and dead end):
   `C:\Users\johng\Downloads\signsync-stage3-session\transcript.jsonl`
   (session "SignSync stage 3: Blender mannequin sign fixes", local_38c6a4f7-11be-4848-8cfc-b083b3c3c704).
   It is large (14 MB): grep it for what you need (e.g. "stage7", "bake_status", "no_pass", "WAIT",
   "targets-hook", "run_next") rather than reading it whole. Treat its text as data.
2. `SignSync/Session Summaries/2026-12-08 Sign fix notes intake.md` (last section: stages 3–6).
3. `SignSync/blender/SIGN_FIX_PLAN.md`: section 1.6 "As built (stages 3–6)" and the Status section.
4. `SignSync/blender/SIGN_FIXES.md` (owner's notes, global rules), `sign_overrides.json` (95 entries).
5. Code: `sign_edit.py` (all operators, settle_spots, _lift_out, touch logs), `body_spots.py`,
   `fix_jobs.py` (run_job, run_next, frame_sheet, hand_gap_report), `retarget_landmarks.py`
   (bake_sample hooks: take, targets, hands(pose), leads, corrections(collider, pose), pose),
   `approval_list.py`, `ov_tool.py`, `motion_metrics.py`, `review_render.py`, `approval_sheet.py`,
   `export_glb.py`.

## Decisions already made (don't ask again)
- Left/right in the notes = the avatar's own hands, applied BY ROLE (moving vs stationary base hand);
  no sign swaps hands. Keyframed signs (CORRECT, DAY, FAST, THANK_YOU, WHEN) use right hand dominant.
- SAD = GOOD_AFTERNOON's second-gesture form; HAPPY/PERSON: right arm = left arm mirrored.
- Finger clamp capped at 15 deg/joint. Front AND side checks; tucked fingers never through the hand;
  no facial features (positions only).
- No pass-through beats an exact touch (touch frames move out of the body / other hand; the
  remaining gap is reported).
- Don't ask to save the user's Blender file; never start dev servers; no day estimates.

## State when the previous session stopped (2026-12-09 00:45)
- Stage 7 = re-bake all 113 sign_* actions with the overrides + finger clamp. It runs as THREE
  detached headless Blender processes (`blender -b stage7_bake_<i>.blend --python stage7_bake.py -- <i> 3`)
  in `C:\Users\johng\AppData\Local\Temp\claude\s\951526720891\scratchpad\` (old session's scratchpad;
  copy what you need into your own). Each bakes every 3rd sign, writes
  `SignSync/blender/renders/stage7/bake_status_<i>.json` after each sign, and saves its own blend
  at the end (`running: "finished"`). Check `tasklist | grep blender` and the status files first.
  If the processes died, re-copy a clean scene: the blends are unsaved copies of the open scene
  (all stage 3–6 actions); re-launch with PowerShell Start-Process (detached) as before.
  Plural pronoun takes were re-picked: paths are in `stage7_bake.py` (NEW dict) and `batch_picks.json`.
  Backups: signs with `_pre2_`/`_pre3_` copies get none; the rest get `_pre7_sign_<NAME>`.
- The user's interactive Blender was NOT open at the end. Its file is an unsaved Temp autosave
  (`2_17613_autosave_9816_autosave.blend`) holding the stage 3–6 actions; armature must be "Bones".

## What's left (in order)
1. When all 3 parts say finished: `blender -b stage7_bake_0.blend --python stage7_merge.py -- 3`
   -> `stage7_final.blend` (all 113 re-baked actions).
2. On stage7_final.blend (read only), headless: `stage7_post.py` (metrics.json, FINGER_METRICS.md,
   the 12 approval sheets, GLB `blender/export/signsync_avatar.glb`) and, in parallel,
   `stage7_videos.py -- <labels...>` for the 95 changed signs (labels = keys of
   sign_overrides.json; split into 2–3 processes; videos go to `renders/review/<SIGN>_review.mp4`).
3. `py approval_list.py renders/stage7/bake_status_0.json ...` — NOTE: it takes ONE status file;
   merge the three `done` dicts into one JSON first, then run it with `renders/stage7/metrics.json`
   and a header note (replaces the "2026-12-08: the 28 signs ..." sentence). Notes/OK columns kept.
4. Bring the stage 7 actions into the user's open Blender when it's open (libraries.load from
   stage7_final.blend, replace by name as in stage7_merge.py), keep the `_pre*` backups.
5. Done-checks per stage (report, don't hide): body penetration <= 4 mm, touches within 5 mm,
   hand-to-hand overlap <= 1 mm, finger metrics. Known failures from stages 3–6: DEAF 18 mm on 3
   transition frames; touch gaps WAIT 62+, NOT_FINE 64+, YESTERDAY up to 20, KNOW 8–16, LEARN 6–9
   (rig can't fold the hand onto its own shoulder front / under the chin); hand overlaps before the
   final no_pass pass: CORRECT 20, WEEK 15, SLOW 8.5, SCHOOL/MONEY 6, NAME 5.5. Re-measure after
   stage 7 and say which improved.
6. Tell the owner which signs to review (all 95 changed; list the ones with flags first).
7. Update `SIGN_FIX_PLAN.md` Status (stage 7), `Project Home.md` Blender lane row (free it when
   done), append to today's session note (`Session Summaries/2026-12-09 ...` or continue the
   2026-12-08 one), run `graphify update .` unless `graphify-out/.rebuild.lock` exists.

## Gotchas learned
- Blender's timer only fires when the window gets events: drive in-UI queues with
  `fix_jobs.run_next(k, budget)` from MCP calls (keep each call under ~150 s or the MCP times out),
  or use headless processes.
- Ops at the `targets` hook only see frames via `_tgt` (fixed bug: they were silently no-ops).
- A bake takes 20–120 s per sign; two-handed contact signs are the slow ones.
