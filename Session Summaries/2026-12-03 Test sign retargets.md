# Test sign retargets

**What was asked**
- Continue the retarget work after AGAIN: run the remaining test signs (one-handed, contact on body, large movement, letters).

**What changed**
- Picked the sample per sign with the most frames where the pose and the hands are detected (scratch script, not kept):
  - one-handed: `YES-5b468acb…` (43 frames, one hand)
  - contact on body: `MOTHER-9323aaea…` (105 frames, one hand)
  - large movement: `FAMILY-93265ca6…` (both hands in 42 of 44 frames)
  - handshape: `THREE-dd236eb0…` (one hand in 94 of 97 frames)
- `blender/retarget_landmarks.py`:
  - One-handed signs: a side whose hand is detected in under 20% of frames (`IDLE_HAND_FRAC`) hangs in the relaxed pose (new `relax_side()`). Its stray detections are dropped. Its pose wrist is usually off-frame (visibility 0.04 on MOTHER), so it isn't followed.
  - Raises an error if neither hand is detected often enough.
  - Fixed the stale warm-start comment.
- New `blender/render_retarget.py`: `render_stills(label, frames, out_dir)` and `render_video(label, out_dir)`. Workbench, temporary ortho camera; front view shows the ghost, 3q/side views hide it. Restores the scene camera and render settings.
- Baked into `Mannequin Design Blender/2.blend` (not saved): `sign_MOTHER`, `sign_YES`, `sign_FAMILY`, `sign_THREE`, next to `sign_AGAIN`. Bake times: MOTHER 34 s, YES 8 s, FAMILY 96 s, THREE 32 s.
- Renders: `blender/renders/retarget/{MOTHER,YES,FAMILY,THREE}_{front,3q,side}_0001-*.mp4`.

**Results (from the bake stats and the stills)**
- MOTHER and YES: the idle arm hangs relaxed, the active arm and handshape match the ghost, and nothing goes into the body.
- MOTHER: the open hand stops about 10 cm in front of the chin (side view). Hand-to-face contact isn't handled.
- FAMILY: the F handshapes and the outward circle match the ghost. Hand contact over 20 frames: mean 3.5 cm between bone axes, max 6.2 cm at onset. Shoulder-joint overlap up to 4.2 cm (10 vertices over 1 cm, inner armpit).
- THREE: the handshape is right (thumb, index and middle out). Overlaps at the start of the sign (frames 13–19): body 6.4 mm, armpit 5.2 cm, 16 vertices over 1 cm.

**Decisions and caveats**
- There are no A–Z letter samples in `SignSync Dataset/samples`, so THREE stands in for the handshape test.
- The 3q/side renders were not reviewed frame by frame. Only stills at 3 frames per sign (front and side) were checked.

**Not done / open**
- Hand-to-face/body contact (for example MOTHER at the chin). The pose data has only the nose as a face point.
- THREE lead-in armpit overlap. The recognizer round-trip check and the GLB export check.

**Follow-up: closer resting arms**
- Asked: move the arm rest position a bit closer to the body.
- Measured armpit overlap of the relaxed pose by angle: 35° 0, 30° 1.0 cm, 28° 1.4 cm (2 inner vertices), 24° 2.3 cm, 18° 3.5 cm. No hand or forearm hits the thighs at any of these angles.
- Set `RELAX_ABDUCT_DEG = 28` (was 35°) and `RELAX_FOREARM_X = 0.10` (was 0.22) in `retarget_landmarks.py`. Checked with front stills: the armpit overlap isn't visible.
- Re-baked all five signs (AGAIN, MOTHER, YES, FAMILY, THREE) and re-rendered every `{front,3q,side}` MP4 in `renders/retarget/`.
- Per-sign stats were re-read for AGAIN and FAMILY only; they show nothing new.
- Then asked to bring the forearm closer too. Measured the gap between the hands/forearms and the thighs by slant: 0.10 7.1 cm, 0 4.7 cm, -0.05 3.5 cm, -0.10 2.25 cm (nothing inside). Set `RELAX_FOREARM_X = -0.10` (hangs slightly inward). Re-baked all five signs and re-rendered every MP4. Body penetration is unchanged: AGAIN 4 mm at frame 67, THREE 6.4 mm at frame 13, FAMILY 2.1 mm.
- Then asked (2026-12-04) to bring the elbow and forearm closer again. New relaxed pose:
  - Upper arm 24° out, elbow leaned slightly forward (`RELAX_UPPER_Y = -0.12`). The lean eases the armpit: 2.0 cm on 7 inner vertices, against 2.3 cm without it.
  - Forearm `-0.15`.
  - Hand tilted out (`RELAX_HAND_X = 0.25`): at the old 0.1 the fingers went 1 cm into the thighs. They now clear by 1.7 cm.
- Checked with front and side stills. Re-baked all five signs and re-rendered every MP4. Frame 1 of every `sign_*` action matches the new relaxed pose. The relaxed frames have no body penetration (MOTHER and YES: 0).
- Then asked to straighten the elbow (screenshot showed a clearly bent rest elbow). Set `RELAX_FOREARM_X = 0.30` and `RELAX_HAND_X = 0.35`: the elbow is bent 8.6° (0.40 gave 4.8° but flared the hands further out). No body penetration; armpit still 2.0 cm on 7 vertices. The hands now hang a bit farther from the thighs, because the arm is a nearly straight line at 24°.
- Re-baked all five signs and re-rendered every MP4. Frame 1 of every `sign_*` action matches the new pose. The Blender MCP timed out on the client side during these calls, but every queued bake and render still finished (files written 00:37–00:59).

Related: [[Project Home]], [[2026-12-03 AGAIN retarget test]]
