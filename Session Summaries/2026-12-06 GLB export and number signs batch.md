# GLB export and number signs batch

**What was asked**
- Continue the sign-retarget work: re-render the side video, check a GLB export, then start the batch bake with static signs (numbers) first, with an approval list.

**What changed**
- Re-rendered `blender/renders/retarget/SIX_SIGNS_side_0001-0827.mp4` with the rounded hands (`render_sequence(..., view='side')`, 134 s). Checked with a MOTHER side still.
- New `blender/export_glb.py` (`export_glb(out, labels=None)`): Bones + UE_Mannequin, one glTF animation per `sign_*` action (temporary NLA tracks), 30 fps, slid to t = 0, no vertex colours. Restores selection/action/tracks.
  - `blender/export/signsync_avatar.glb`: 41,018 verts, 75,618 tris, 53 joints, 1 material + 21 KB PNG. With 6 signs it was 3.7 MB; with all 15 signs it is 4.3 MB.
  - Round-trip (6-sign file): re-imported in a background Blender (`blender -b`, scene at 30 fps). Skinned vertices match the live mesh within 0.002 mm on 5 frames of each sign, in both directions.
  - The first export started the clips at t = 0.033 s and carried 2 unused colour sets (4.2 MB). Both fixed.
- Sample picking (scratch script, not kept): for each sign, the longest take where the signer's right hand (by nearest pose wrist) is detected on every pose frame and the other hand never is.
- Baked `sign_ONE, TWO, FOUR, FIVE, SIX, SEVEN, EIGHT, NINE, TEN` (17–35 s each). Re-baked `sign_THREE` from `THREE-ce5c859f`: the old take `dd236eb0` was signed with the left hand.
- New `blender/approval_sheet.py` (`approval_sheet(labels, out)`): body view and hand close-up per sign at its middle frame, tiled.
- Approval list: `blender/renders/retarget/approval/numbers_ONE-TEN.{png,md}`.
- Ran `graphify update .`.

**Results**
- All ten numbers: 0 body penetration, no contact frames. The inner armpit overlaps 3.0–3.7 cm on 7–14 vertices (hidden, as before). Peak wrist accel 6.7–10.2 mm/frame², swivel ≤ 11.5°/frame.
- The handshapes read correctly on the sheet (V, three with thumb, four, five, 6–9 thumb-to-finger, TEN thumb-up fist).
- ONE: the other fingers are half curled. The source has the same (knuckles bent 34–61°, middle joints 104–129°).
- TEN: fast wrist twist (16°/frame) and finger accel (46). Not yet checked whether this is the sign's shake or jitter.

**Decisions and caveats**
- Hand side is consistent now: every number uses the avatar's right hand.
- `SIX_SIGNS_*` videos still show the old left-handed THREE.
- Autosave file open in Blender; nothing saved.

**Not done / open**
- User approval of the ten numbers; check TEN in motion.
- Next batches (the rest of the 100 signs), recognizer round-trip.

Related: [[Project Home]], [[2026-12-05 Natural sign motion]], [[2026-12-04 Hand-to-face contact]]

**Follow-up: all signs baked (except the alphabet)**
- Asked: bake every sign except A–Z, and leave only signs in the Action list. Remove the ghost if it isn't needed. Per-sign annotations come later.
- Cleanup in the open autosave file: removed the 49 `ghost_*` objects, the `ghost` collection, the `ghost_tubes` node group and 28 non-sign actions (ghost actions, imported `Take 001`). One ghost action had been picked for the Light in the Action editor; it had no slot bound, so the Light didn't move. The Action list now holds only `sign_*` (113).
- Picks: `blender/batch_picks.json` (98 signs). IDLE_MOVEMENT and REST are skipped (recognizer classes, not signs). Rule: only takes with the majority hand count (this fixed SATURDAY and WEEK, which first got one-handed takes), then most frames with the active hand(s) detected, preferring the signer's right hand. RIGHT only has a left-hand take.
- New `blender/batch_bake.py` (`start_batch(paths, status_file)` / `stop_batch()`): one bake per Blender timer tick, status written to a JSON after each sign. 98 bakes in 61 min (max 141 s), 0 errors.
- `approval_sheet.py` now writes the sign name on each body tile. Sheets: `blender/renders/retarget/approval/01_AGAIN-DEAF.png` … `12_WRONG-YESTERDAY.png`. List: `approval/APPROVAL_LIST.md` (per sign: take, hands, frames, contact, auto flags, Notes, OK). Removed the superseded `numbers_ONE-TEN.{png,md}`.
- Auto flags: 41 of 113 signs had none (first reported as 72, a misread count). 21 two-handed signs go into the body by more than 4 mm. The worst are PERSON 151 mm, WHERE 139, SIGN 122, DAY 70, HAPPY 65, CORRECT 44, HAVE 43. These also have high elbow accel and wrist twist (HAPPY: 29 impossible-twist frames).
- `blender/export/signsync_avatar.glb` re-exported with all 113 signs (11.1 MB). Ran `graphify update .`. Nothing saved.
- Not done: fixing the flagged two-handed signs (waiting for the user's per-sign notes); FAMILY, YES, AGAIN, MOTHER and FATHER have no stats in the list (baked earlier).

**Follow-up: flagged two-handed signs going into the body**
- Asked: fix the 21 flagged signs.
- Found (per-frame check on the baked actions): many readings were false. The inside test used the nearest body face's normal. This mannequin is made of open shell pieces, so a hand hanging beside the pelvis rim read 14–15 cm "inside" (WHERE, PERSON), and open finger tubes read 4–19 cm inside the other hand (CORRECT, HAVE, DAY). Real: HAPPY's hand 10 cm into the chest, DAY's cross-body upper arm 4–7 cm, SIGN's hand 4 cm.
- `blender/retarget_landmarks.py`:
  - `_ray_inside()`: an inside reading deeper than the 8 mm margin must be confirmed by 14 rays (most leave through a back face).
  - Hand / lower-forearm body hits are pushed out forward (`FORWARD`, ray to the front surface) instead of along the nearest normal. Deep inside, the nearest surface flipped between front, back and bottom each frame, and the smoothed fixes cancelled out.
  - Cross-body upper arm in the torso: new capped correction `fL`/`fR` (≤ 12 cm) shifts the hand forward and toward its own side (`upper_shift_dir`, `UPPER_OUT_SHARE`). Forward-only, added to the wrist offset, kept growing over the solver rounds and locked DAY's arm straight (elbow bend 2°).
  - `settle_collisions` runs again after `relink_lead_hands` (re-aimed lead hands dipped 5–10 mm into the chest at the sign join).
  - New stats `body_penetration_m` (upper arm: past its 1.5 cm allowance) and `other_arm_overlap_m` (non-contact frames only).
- Re-baked the 21 signs plus 6 clean controls (BOY, CAN, COME, DRINK, GOOD_MORNING, KNOW). Body penetration now 0 on all 27 (SIGN 0.6 mm). Wrist accel down on HAPPY (41 → 18), SIGN (28 → 11) and DAY right (25 → 8). Controls unchanged, except COME, which was fixed (6.9 mm → 0).
- DAY checked with front/3q/side stills: forearm across the chest, elbow bent.
- Re-rendered the affected approval sheets and regenerated `APPROVAL_LIST.md`: 0 body-penetration flags. SAD is flagged for a hand 15 mm inside the other arm off contact frames. 46 signs have no flags. GLB re-exported.
- Not done: WHERE's and PERSON's left elbow jolts (accel 450+, left wrist flips ±170°) come from the hand data, not collisions. The other ~86 signs keep their bakes from the old code; they had no body flags.

**Follow-up: re-bake of all signs with the new collision code, and its regressions**
- Asked: re-bake the other 86 signs with the new collision code.
- First re-bake of the 86 (0 errors) showed regressions caused by the new forward push:
  - Face contact got looser: EAT 3.2 → 4.6 cm, WHO 2.9 → 4.2, WATER 5.4 → 7.4.
  - NUMBER's wrist jolted: accel 12 → 29, from a 10–12 cm settle fix.
- Found by baking with one change switched off at a time; the ray vote and the second settle were not the cause.
  - The cross-body shift (`fL`/`fR`) treated hands at the mouth or meeting at the centre as cross-body. It now applies only past the midline (> 6 cm) and below the shoulders.
  - Forward exits now need: depth > 2 cm (`FWD_MIN_DEPTH`); the forward way out at most 2× the nearest one + 2 cm (`FWD_MAX_RATIO`, `FWD_SLACK`); and no face contact on that hand (`FWD_FACE_MAX`, via `f['_faceW']` and `_CUR_FRAME` set in `pose_frame`).
  - Tried and dropped: limiting forward exits to back/side-facing nearest surfaces. It fixed WATER but jolted BAD (9 → 18).
  - `SETTLE_MAX = 0.03`: the settle pass's wrist shift is capped per frame (it runs after smoothing, so bigger fixes jump).
  - `resolve_collisions` keeps the best step and stops after 3 steps without progress.
  - The head is excluded from forward exits (`FWD_SKIP_PREFIX`); `BodyCollider.fwd_log` is a debug hook.
- Final re-bake of all 113 signs with this code (0 errors, 169 min of bake time). Stats in the scratchpad `final_status.json`.
  - Body penetration > 4 mm: none. Hand inside the other arm > 15 mm: none (SAD fixed).
  - Face contact: none looser than before.
  - Motion vs the first bakes: 262 of 274 peak numbers about the same, 11 much better (HAPPY 41 → 17, PERSON 40 → 14, WHERE 35 → 21 and elbow 480 → 296, POSS-2 29 → 14, SIGN 28 → 10, DAY 25 → 8), 1 slightly worse (COMMUNICATION left elbow 13 → 17).
- `APPROVAL_LIST.md` now has stats for all 113 signs: 49 without flags, the rest motion flags only (finger accel 32, wrist twist 27, elbow accel 23, hidden armpit overlap 19, twist glitches 13). All 12 sheets re-rendered, GLB re-exported. Nothing saved.
