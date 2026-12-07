# Hand-to-face contact

**What was asked**
- Add hand-to-face contact to the retarget (MOTHER's hand stopped about 10 cm in front of the chin).

**What changed** (`blender/retarget_landmarks.py`)
- `BodyCollider.face` (BVH of the `head` pieces) and `.nose` (front-most head point: 0, -0.13, 1.683).
- `face_gap(s)`: ray-casts each hand point straight back (+Y) onto the head. A hit means the hand overlaps the face in the front view, and the distance is how far in front of it the hand is.
- `face_surface_dist(s)`: closest skinned hand vertex to the head.
- `face_track()`: contact when the hand overlaps the head for at least 6 frames (`FACE_MIN_RUN`), within 15 cm (`FACE_MAX_GAP`), and the run gets within 5 cm (`FACE_RUN_MIN_GAP`) somewhere. Smoothed weight.
- `pull_to_face()`: puts the touching point at the signer's offset from the nose (scaled by shoulder width), then moves the hand straight back until it touches. It stops when any part of the hand is within 1 cm (`FACE_TOUCH`), so it doesn't fight the collision push. Runs inside `solve_frame` before collision.
- Idle arms (one-handed signs) are now skipped by the collision push (`collider.skip`). The new 2 cm resting-armpit overlap had kept the solver at 10 iterations every frame: YES went from 14 s back from 110 s.
- New stats in `bake_sample`: `face_contact_frames`, `face_surface_gap_m`.

**Results**
- MOTHER: 77 contact frames. The thumb now lands at chin height (z 1.60, was 1.70, at the nose). Hand-surface-to-face gap: mean 1.7 cm, max 3.4 cm. No penetration. The front view matches the ghost; from the side the edge of the hand rests on the jaw. Bake 140–180 s (was 34 s).
- YES, THREE, AGAIN: 0 face frames, other stats unchanged.
- FAMILY: 7 face frames at the start, where the fingertips are in front of the mouth/chin in 2D and already 0–5 cm from the face in depth. They now touch the chin briefly. A first version (head + neck, no run check) gave 29 false frames.
- Re-rendered `renders/retarget/{MOTHER,FAMILY}_{front,3q,side}_*.mp4`. 2.blend not saved.

**Decisions and caveats**
- Chest contact isn't handled: hands in front of the chest are usually in neutral signing space, and one camera can't tell a touch from a hover.
- Face contact can only be confirmed when the depth reconstruction already brings the hand within 5 cm. A sign whose depth comes out much further away gets no contact.

**Not done / open**
- Chest contact, and a sign touching the forehead or cheek (FATHER?) to test the nose-relative placement elsewhere.
- GLB export check, batch bake of the 100 signs.

**Follow-up: FATHER test, and FAMILY must not touch the chin**
- FATHER (`FATHER-402ad4cb…`, 92 frames, one hand): first it got no contact. The thumb is held at the forehead, 0.3 shoulder widths above the nose, and the shoulder-hung arm put the avatar's thumb above its head, so the overlap test missed.
- `face_spot()` / `face_gap(s, f, info)`: the overlap test now uses the signer's offset from the nose (scaled), the same spot the hand is placed at, instead of where the arm puts the hand.
- FAMILY false contact (frames 8–14) = exactly the frames where the two hands touch each other. Rule: no face contact while hand-to-hand contact weight ≥ 0.5.
- FAMILY's fingertips still came within 0.3–1.6 cm of the chin from the depth reconstruction alone. New `FACE_HOVER = 0.05`: a hand that isn't in face contact is pushed forward to stay at least 5 cm from the face. FAMILY now 4.1–5 cm; its hand contact also improved (mean 3.3 cm, max 4.6 cm; was 3.5 / 6.2).
- AGAIN then got 8 false frames: its right hand crosses in front of the face (6–9 landmarks over it) on the way up. New `FACE_MAX_SPEED = 0.03` shoulder widths/frame (AGAIN 0.06–0.09; MOTHER/FATHER < 0.016). AGAIN now 0 face frames, closest 4 cm, body overlap 4.2 mm as before.
- `pull_to_face` now runs after hand-to-hand contact (which can move hands toward the face).
- Results: FATHER: 92 frames of contact, thumb on the forehead, surface gap mean 0.8 cm / max 1.4 cm, no penetration, bake 30–65 s. MOTHER: 52 frames (53–104), mean 1.7 / max 3.4 cm. FAMILY, AGAIN, YES, THREE: 0 face frames.
- Re-rendered every MP4 in `renders/retarget/` (now also `FATHER_{front,3q,side}_0001-0116.mp4`). 2.blend not saved.

**Follow-up: retarget from the user's own clips**
- Clips: `Downloads/again-34.mp4` (2560×1440, 30 fps), `MOTHER-7.webm`, `FATHER-16.webm` (1280×720, variable ~24 fps).
- New `blender/extract_clip_landmarks.py`: MediaPipe pose + hand landmarks per frame (same models/settings as `.tmp/extract_one_landmarks.py`, frames scaled to 640 px) into sample JSON, written to `blender/clips/` (not `SignSync Dataset/samples`). Frame times come from the container (the WebM files report a bogus 1000 fps). Runs with `py -3.12` + the vendored `.tmp/vision-check` models; numpy/mediapipe deps were installed into the session scratchpad only.
- Extracted: AGAIN 70 frames (both hands in 67), MOTHER 59 and FATHER 59 (one hand in all).
- Fix: face placement is now scaled by face size (nose height above the shoulders, median), not shoulder width. In MOTHER-7 the signer's nose is 0.74 shoulder widths above the shoulders vs 0.53 on the avatar, so the chin landed below the avatar's chin.
- Fix: FATHER-16 got no contact because the depth estimate put the hand 16–19 cm in front of the forehead. A still overlap of 15+ frames (`FACE_HOLD_FRAMES`) now counts as a touch whatever the depth; `FACE_MAX_GAP` is 0.30.
- Results (checked against frames from the clips): MOTHER: thumb at the chin, 41 contact frames, mean gap 0.8 cm. FATHER: thumb on the forehead, 43 frames, mean 1.2 cm, no penetration. AGAIN: right fingers drop onto the left palm, 22 hand-contact frames, mean 4.6 cm between bone axes, 0 face frames, body overlap 7 mm on frames 15–18.
- New `render_retarget.render_sequence(labels, out)`: chains `sign_*` actions as NLA strips with the sign name shown, front view, avatar only. Output: `renders/retarget/AGAIN_MOTHER_FATHER_front_0001-0314.mp4` (10.5 s). The `sign_AGAIN/MOTHER/FATHER` actions in 2.blend are now from these clips (not saved).

**Follow-up: more natural arms (AGAIN looked bent)**
- Compared AGAIN-34 with the clip at 6 frames (front + 3q). Two causes found:
  - Wrist: the forearm comes from the pose landmarks, the hand from the hand landmarks; they disagreed by 50–85° and the wrist took it all (palm-up left hand hung fingers-down). New `limit_wrist()`: hand bend away from the forearm capped at 40° (`WRIST_MAX_BEND`), twist (palm direction) kept.
  - Elbow: with the elbow tucked like the signer's, this mannequin's wide torso swallows the upper arm (6.4 cm, upper arm invisible from the front). The old fix swung only the elbow out (22 cm, 20°) with the hand fixed, so the forearm angled inward. Now, on the arm's own side, the whole arm moves out (elbow hint + half that shift on the wrist, `ARM_SHIFT_GAIN` 2.5, `ARM_SHIFT_WRIST` 0.5), keeping the forearm direction. Cross-body reaches keep the old swivel + protraction. Small hidden overlaps are allowed: `UPPER_ARM_TOLERANCE` 1.5 cm, `JOINT_TOLERANCE` 3 cm.
  - Tried and reverted: rebuilding hand depth from bone lengths (made the left wrist worse; MediaPipe's hand z was fine there).
- AGAIN-34 now: no body penetration (was 7–22 mm), armpit 4.9 cm / 13 vertices (was 6 cm / 20), hand contact mean 5.0 cm between bone axes (was 4.6–4.9). The left hand sits ~5–10 cm further out than on the signer. MOTHER: 41 face frames, mean 0.9 cm, 3 mm penetration. FATHER: 43 frames, mean 1.2 cm, none.
- Re-rendered `renders/retarget/AGAIN_MOTHER_FATHER_front_0001-0314.mp4`. Other signs (YES, THREE, FAMILY) not re-baked with these changes. 2.blend not saved.

**Follow-up: smoother hands**
- Close-ups mid-sign showed the "sharp" look is the mesh, not the motion: the palm is a low-poly block (flat faces), and finger segment ends stick out as sharp corners at bent knuckles.
- New `blender/smooth_hands.py` (`smooth_hands(level=2)`, undo with `remove_smooth_hands()`): vertex group `hand_smooth` (2,112 hand-piece vertices) + Geometry Nodes modifier `HandSmooth` after the Armature modifier that subdivides only the hands (Catmull-Clark, level 2) and shades them smooth. Base mesh not edited; scripts unaffected. Evaluated mesh 5,518 → 33,062 faces.
- The open file is Blender's autosave (`AppData/Local/Temp/2_17612_autosave.blend`), not `2.blend`; all six `sign_*` actions are in it. `Bones` was hidden there (why the Action Editor showed "New"): unhidden. Removed 9 leftover `_label_*` actions from `render_sequence`, which now deletes them itself.
- Re-rendered `renders/retarget/AGAIN_MOTHER_FATHER_front_0001-0314.mp4` (renders take longer now).
- 2026-12-05, viewport playback fell to 1.6 fps. Measured per-frame evaluation: 914 ms with `HandSmooth`, 3 ms without it (ghost and second viewport negligible). The Subdivision Surface node rebuilds its topology every frame: 870 ms at level 2, 823 at level 1, ~100 ms even with the imported corner data stripped and Limit Surface off.
- Fix in `smooth_hands.py`: the hands lose the imported `custom_normal` / `colorSet0` / `sharp_edge` data and are shaded smooth everywhere; the Catmull-Clark subdivision runs only in renders (Is Viewport → Switch). Viewport now 20 ms/frame (5,518 faces); render close-up checked, still rounded.

Related: [[Project Home]], [[2026-12-03 Test sign retargets]], [[2026-12-03 AGAIN retarget test]]
