# Natural sign motion

**What was asked**
- Make the retargeted signing look human: no twisting, twitching, wobble or back-and-forth, hands landing where they should. Landmarks only say where the hand goes; the motion should be shaped by a model of human motion.

**What changed**
- New `blender/motion_metrics.py` (`metrics(action)`, `compare([...])`): wrist accel/jerk, depth reversals, hand angular accel, wrist twist range/speed, elbow accel, swivel speed, finger accel.
- `blender/retarget_landmarks.py`:
  - Timestamps regularised + resampled to an even 30 fps (`resample`); WebM clips had frames 6–109 ms apart.
  - Clip trimmed to the first..last frame where every active hand is detected; the arm chain ends at the hand model's wrist (the pose wrist jumped).
  - Speed-dependent smoothing (`asmooth`, `qsmooth`, `speed_sigmas`) of wrist targets, hand orientation and finger rotations; depth smoothed 2×; edge-preserving (linear extrapolation) at clip ends.
  - Elbow as a swivel angle, smoothed and mixed 50% with a natural elbow (20° out).
  - Hand orientation/handshape precomputed per frame (`precompute_hands`); bad detections repaired (`fix_outliers`, `twist_outliers`: impossible twist, spikes, short runs after a >40°/frame jump).
  - Soft wrist limit (25° knee → 50°), 60% of the twist shown on the `forearm_twist` bone (now keyed).
  - Signing-space limits: forward depth eased past 24 cm toward 40 cm; reach eased past 85% toward 95% of arm length; height above the shoulders scaled by face size.
  - Generated lead-in/out (`lead_frames`): 16–30 frames by distance, quintic path carrying the clip's velocity, forward arc, lift-then-inward, elbow tuck, swivel eased, hand turned relative to the forearm, handshape forming early; relaxed pose solved by IK with zero wrist twist.
  - Final passes: `land_contacts` (hands touch, stop at the surfaces), `settle_collisions` (body-only on contact frames), `relink_lead_hands`, corrections faded to the rest pose at both ends.
- `blender/render_retarget.py`: `render_stills(..., pct, action)`, `contact_sheet()`.
- Re-baked all six actions (AGAIN, MOTHER, FATHER from clips; YES, THREE, FAMILY from dataset samples) in the autosave file (not saved). Ran `graphify update .`.
- Renders: `blender/renders/retarget/SIX_SIGNS_front_*.mp4`, `SIX_SIGNS_side_*.mp4`.

**Results (before → after, worst side)**
- Wrist accel max mm/frame²: AGAIN 41 → 10, MOTHER 44 → 11, FATHER 55 → 7, YES 49 → 5, THREE 29 → 15, FAMILY 41 → 15.
- Elbow swivel speed max: 19–29 → 7–11 °/frame; elbow accel max 8–40 → 9–11 (MOTHER 22 at the chin release).
- THREE wrist twist: ±180° flip (135°/frame) → 0..62° (7°/frame). Rest pose wrist twist 56° → 0.
- Hand contact (bone axes, touching ≈ 3.5 cm): AGAIN 5.0 → 3.6 cm mean, FAMILY 3.4 cm. Face: MOTHER 1.1 cm, FATHER 1.2 cm mean. Penetration ≤ 4 mm.

**Decisions and caveats**
- YES (dataset sample) keeps the fist at nose height with the elbow out: that is what the signer does in that clip.
- Bakes now take 1–4 min; the MCP call times out but Blender finishes.
- Checked with front/side stills (6 frames per sign), not frame by frame in the videos.

**Not done / open**
- GLB export check, batch bake of the 100 signs, recognizer round-trip.

Related: [[Project Home]], [[2026-12-04 Hand-to-face contact]], [[2026-12-03 Test sign retargets]]

**Follow-up: rounded fingers**
- Asked: fingertips and finger edges looked sharp. Close-ups: each fingertip piece ended in a slanted 2 mm point, and every finger segment was an open 8-sided tube (thin rims, hollow inside visible).
- New `smooth_hands.round_fingers(level=2)`: domes the 10 fingertips (`_round_tip`), closes all 50 open tube ends with domed caps (`_cap_holes`), bakes Catmull-Clark level 2 of the hand pieces into the mesh (temporary GN modifier applied), removes the per-frame `HandSmooth` modifier. Original mesh kept as `UE_Mannequin_coarse` (fake user); `restore_coarse_hands()` reverts.
- Fix: `_hand_group` now ignores the `hand_smooth` group itself (cap centres copied it and were left out).
- `retarget_landmarks.BodyCollider` reads `UE_Mannequin_coarse` when present: YES re-bake gives identical metrics; bakes ~3x faster (21 s vs 70 s) without the per-frame modifier.
- Mesh 5,941 → 38,189 verts; evaluation 2.3 ms/frame (was 914 ms with per-frame subdivision, 20 ms shading-only). Hands now smooth in viewport, render and any GLB export.
- Re-rendered `renders/retarget/SIX_SIGNS_front_0001-0827.mp4` (side video still shows the old hands). Not saved.
