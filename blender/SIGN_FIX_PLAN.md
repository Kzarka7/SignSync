# Sign fix plan (per sign)

How each annotated sign in [SIGN_FIXES.md](SIGN_FIXES.md) gets fixed, and what comes next for the avatar.
Written 2026-12-08, extended 2026-12-22. Order and done-checks, no time estimates.

- **Stages 1–7 are done** (tooling, handshapes, contacts, motion, full re-bake, A–Z). Their design is in
  "How it is built", their results in "Status", the per-sign targets in "Per sign".
- **Stages 8–14 below are the current plan. Plan only: none of them has started.**

## Current plan: stages 8–14 (2026-12-22)

Based on all the Blender avatar sessions, the approval list, and a read-only measurement of the saved
scene and the repaired candidate on 2026-12-22. It also takes over avatar tasks 7–13 of
[[2026-12-21 Quality Sweep Plan]].

### Where things stand

| Item | State |
|---|---|
| Clips | 139 (113 signs + A–Z), exported 2026-12-14 and playing on Learn and Live |
| Owner approval | **6 of 139 ticked** (FIVE, FOUR, THREE, STAY, STUDENT, WAVE_GREETING). The fixes from the owner's 2026-12-08 notes have never been reviewed as a set |
| YESTERDAY, NOT_FINE, AGAIN | Repaired in a candidate file, waiting for owner review. Not in the main scene or the app |
| Idle breathing between replies | Merged (`05cdea4`), not yet watched on Live |
| Files | Neither `signsync_mannequin_stage7.blend` nor the backups file is in git, so the finished rig has no versioned copy |

### Findings that change the order

1. **Several shipped signs have a sudden elbow jump, and the worst-signs list ranks them too low.** The elbow
   moves about 30 cm in one frame in HELP, HARD_OF_HEARING and MONEY. This is the kind of fault the owner reported
   on CORRECT, FRIEND, SAD and SLOW. Those four got the `elbow_smooth` operator on 2026-12-09; no other sign has it.
   The jumps were already in the stage 7 metrics, but the stage 7 summary didn't call them out.
2. **Why the ranking missed them:** `QUALITY_SWEEP_WORST.md` gives one point per exceeded limit, whatever the size.
   An elbow peak of 358 scores the same as 19. HELP scored 4 and HARD_OF_HEARING 3, so neither made the top 10.
3. **The three repaired signs can't be rebuilt yet.** Their last corrections were keyed straight into the
   candidate by `refine3.py`. A re-bake from `sign_overrides.json` would lose them.
4. **The repair fixed contact and fingers, but not all of the motion** (limits: wrist 15, elbow 18 mm/frame²;
   jerk 29.4 mm/frame³):

   | Sign | Wrist accel, shipped → candidate | Elbow accel | Wrist jerk |
   |---|---|---|---|
   | YESTERDAY | 27.4 → 17.6 | 50.6 → 26.3 | 51.9 → 18.4 |
   | NOT_FINE | 22.8 → 20.2 | 10.9 → 17.5 | 20.9 → **36.5 (worse)** |
   | AGAIN | 24.9 → 22.6 | 16.8 → 12.5 | 29.4 → 30.3 |

5. **Numbers and some letters hold too long.** Without lead-in/out, NINE lasts 5.0 s, EIGHT 4.7, FIVE 4.3 and
   TWO 4.1, against a median of 2.2 s for signs. B lasts 3.8 s and L 3.6; most letters last 1.5 s. Live signs
   numbers above ten digit by digit, so "room 204" and spelled names drag.
6. **Nobody has checked that the signs are understood.** The metrics find jitter and overlap, not a wrong sign.
   The recognizer check proposed on 2026-12-03 and a signer check were never run.

### Rules for every stage

- Global rules 1–8 in `SIGN_FIXES.md` apply: front and side, tucked fingers never through the hand, no facial features.
- The six approved signs stay as they are unless the owner says otherwise.
- Work headless on a **copy** of the scene. Bring finished actions into the main file by name, keeping a backup
  action (`_pre11_sign_*`, then `_pre12_…`). First check whether the owner's open Blender has that file loaded or edited.
- Every fix lives in `sign_overrides.json` or a script, never only in keyframes.
- Each fix is compared with the shipped version on **all** measures. If one gets worse, say so in the review list.
- One stage per prompt; ask before starting the next.

### Stage 8: Protect the work and fix the ranking

1. **Back up:** put dated copies of the main and backups `.blend` files in a folder outside the repo that the owner
   picks. Record size, SHA-256 and clip count here.
2. **Commit** the small new text files (worst list, metrics CSV, candidate scripts and JSON). Add an ignore rule for
   `blender/renders/review_*/**/*.blend*` first: each candidate scene is 26 MB and git doesn't ignore it now.
3. **Move the candidate tools into `blender/`:** the surface-crossing check (`check.py`, `seams.py`) becomes
   `surface_check.py` for any sign list. `refine3.py` becomes a `nudge` operator (small eased wrist move, hand
   orientation kept) in `sign_edit.py`.
4. **Add a jump measure** to `motion_metrics.py`: the largest one-frame elbow and wrist step, with its frame and
   whether it falls in the lead-in, the sign or the lead-out.
5. **Re-rank by severity:** score = sum of (value ÷ limit) over the exceeded limits, each capped at 10. Any elbow accel
   above 60 goes to the top group regardless of score.
6. **Add one release check,** `release_check.py`, that compares a candidate with the shipped version and lists what
   got better, what got worse and what is over a limit.

*Done when:* the backups open with 139 `sign_*` actions; re-baking the three candidates from overrides alone matches the
candidate file within 1 mm at the wrist and passes the surface check; HELP, HARD_OF_HEARING and MONEY lead the new list.

### Stage 9: Remove the sudden jumps

**Group 1, elbow jumps.** Peaks are from the saved scene; the limit is 18.

| Sign | Elbow accel | Frames | Where | Note |
|---|---:|---|---|---|
| HELP | 358 (L), 62 (R) | 22–23; 117–119 | lead-in and lead-out | L elbow moves 34 cm in one frame |
| HARD_OF_HEARING | 310 (R) | 23–25 | lead-in | 30 cm in one frame. It measured 17 on 2026-12-07, so a later edit brought it back |
| MONEY | 305 (L), 64 (R) | 29–30, 107; 52 | leads; sign | 33 cm in one frame |
| THANK_YOU | 107 (L), 63 (R) | 116–118 | lead-out | |
| WAIT | 69 (R) | 34–35 | start of the sign | the wrist jumps too |
| FAST | 69 (R) | 9–10, 135 | lead-in and lead-out | |
| HAPPY | 68 (R) | 29–36 | lead-in | R arm is the mirrored one |
| YESTERDAY | 26 (candidate) | 78–82 | sign | only the elbow part is left |

Per sign:
1. Bake once with each override operator switched off in turn, to find the one that causes the jump. First suspects: `offset` and `hold`,
   which move the arm after the lead's elbow path was planned. This is a hypothesis, not yet tested.
2. Fix the cause if it is shared code, and then re-check every sign that uses that operator.
3. Otherwise add `elbow_smooth` with `hang: 0.5`, as on CORRECT. It turns the elbow without moving the hand.
4. Watch the lead-in and lead-out from the front and the side. Learn plays the whole clip, so they are visible there.

**Group 2, wrist jumps** (limit 15). `elbow_smooth` can't fix these, because the hand itself jumps:

| Sign | Wrist accel | First thing to try |
|---|---:|---|
| MONEY R | 141 at frame 52 | longer `ease` and a slower release between the two bumps |
| WAIT R | 68 at 34–35 | ease the hand toward the shoulder earlier; `tap` pulls it there in one step |
| SUNDAY R | 61 at 146 | blend `regular_circle` out over more frames at the end |
| NAME L 46, CANT L 45, SCHOOL L 43, CORRECT R 40, LEARN R 39 | | ease the landing over 8–12 frames, as on SLOW |
| MOTHER 34, EAT 34, IX-2pl 32, HAPPY R 30 | | check on video first; a crisp tap may be correct |

**Group 3, wrist twist** (limit 12°/frame): GOOD_EVENING 103, KNOW 35, DAY 27. Check first whether GOOD_EVENING's
value is real or an angle wrap in the metric, like the finger metric bug fixed on 2026-12-07.

*Done when:* no sign has an elbow or wrist step that reads as a jump on video; elbow accel ≤ 18, or the owner accepts the
exception; wrist accel ≤ 15 except on deliberate taps, each listed by name; contact and finger numbers are no worse.

### Stage 10: Remaining contact and finger faults

Work in this order and skip any sign whose video already looks right.

| Fault | Signs | Approach |
|---|---|---|
| Touch misses its spot | WAIT (62–75 mm), PLEASE and KNOW (9–10), LEARN (6–9) | Use what worked on NOT_FINE (64 mm → under 1 mm): turn the hand with `aim` and `palm` so the touching part can reach, then `to_spot`. This overturns the stage 7 conclusion that the rig can't reach these spots |
| Hand through body or arm | DEAF (18 mm, frames 59–61), DAY (36 mm in the other arm), MONEY (24), AGAIN (18, shipped version) | DEAF: bow the chin-to-ear path outward around the cheek. Others: `no_pass` two-way, then the surface check |
| Loose fingers inside the palm | GIRL (26 mm), UNDERSTAND (7), GRANDFATHER (7), WHO (7), HEARING (6), BOY (6), FAST (3) | Give each phase a held handshape from the library instead of the take's fingers |
| Handshape changes too fast | GRANDFATHER, WHO, WITHOUT, GOOD_MORNING | Longer blend between the two shapes |

FOUR, STAY, STUDENT and THREE also show finger overlap, but they are approved. Leave them.

*Done when:* touches ≤ 5 mm; body ≤ 4 mm; no visible surface crossing on any whole frame, plus half-frames around
contacts (the 2026-12-22 check used whole frames only); fingers ≤ 1 mm in the palm, or listed as accepted.

### Stage 11: Owner review in small batches

133 clips have no tick. Reviewing them one file at a time hasn't happened, so make it quicker:

1. Build one video per batch of about 10 signs: front and side, name on screen, each sign at normal speed and then at half speed.
2. Put the owner's 2026-12-08 note beside each sign, with one line on what changed.
3. The owner answers **OK** or **what is wrong** per sign. Copy the words as given into `APPROVAL_LIST.md`.
4. Fix the rejected signs before the next batch, so the same mistake isn't repeated.

| Batch | Signs |
|---|---|
| 1 | YESTERDAY, NOT_FINE, AGAIN (ready now) |
| 2 | The stage 9 signs |
| 3 | The stage 10 signs |
| 4 | The other keyframed or re-formed signs: DAY, WHEN, SAD, FRIEND, SLOW, CORRECT, and the *(confirm)* signs NO, UP, MAYBE, WRONG, GOOD_AFTERNOON |
| 5 | The 12 pronouns |
| 6 | A–Z, two batches. Look closely at R, G, Q, J, O and X |
| 7+ | Everything else, no-flag signs last |

*Done when:* every clip is ticked, or has a written reason it isn't.

### Stage 12: Pace and joins

1. **Shorten long holds** with the existing `trim` operator. Check first that the handshape is really still in the
   part that is cut. Suggested targets for the owner to judge on MARIA, JUAN and "room 204": about 0.7–0.9 s per still
   letter and 1.0–1.5 s per number. Keep the full movement of J and Z.
2. FIVE, FOUR and THREE are approved, so trimming them needs the owner's yes, even though the shape doesn't change.
3. **Watch the joins at 0.5×:** `IX-1 SICK`, `THANK_YOU HELP`, `GOOD_MORNING TEACHER`, `TWO FRIEND`, MARIA, JUAN, SSS and the
   10-sign sentence. The timing logic passed on 2026-12-22; how it looks was not checked.
4. If a join snaps, lengthen the fade only for joins with a large pose difference (0.2 → at most 0.35 s) in
   `avatarSequence.ts`. That is App lane work with a test.
5. Double letters must show two separate beats.

*Done when:* the owner says the names and the room number read clearly at 1×, and no join snaps at 0.5×.

### Stage 13: Check that the signs are understood

1. **Recognizer check (screening):** turn each avatar clip into the landmark format, run it through joint v3, and list
   the top 3 guesses per sign. A miss means "look at this clip", not "this clip is wrong". The clips come from
   dataset recordings the model may have trained on, so report it as a consistency check, never as accuracy.
2. **People check:** at least two FSL signers, ideally Deaf, watch the clips without names in shuffled order and write what they see,
   then rate how clear and natural each one is (1–5). Start with the signs used in the demo sentences.
3. Fix the signs that people misread first, whatever their metrics say.

*Done when:* every sign has a recognizer result, the demo signs have signer results, and misread signs are back in stage 10 or 11.

### Stage 14: Release each approved batch

Run this after every approved batch; don't wait for all 139.

1. Bring the approved actions into the main `.blend` and run `release_check.py`.
2. Run `export_glb.py`. Skeleton, mesh and rest pose must be unchanged, and only the approved clips may differ.
3. App lane, in a worktree: `npm run avatar:sync -- --dry-run`, then the sync, `npm test` and the build.
4. Commit the overrides, scripts, GLB, `clips.json` and synced app files so they can be rolled back together.
5. Watch the changed signs on Learn, then one sentence and one spelled name on Live with the owner's camera, including the breathing
   between replies.
6. Update `APPROVAL_LIST.md`, "Status" below, and the lane row in Project Home.

### Order

Stage 8 → owner reviews batch 1 → stage 9 → release → stage 10 → release → stage 11 batches with a release after each → stage 12.
Stage 13's recognizer check can run any time after stage 9; the people check comes after the demo signs are approved.
**If time runs short: stages 8 and 9, batch 1 and one release matter most.** They remove the most visible faults.

### Questions for the owner

1. **Batch 1:** are YESTERDAY, NOT_FINE and AGAIN right? In YESTERDAY the thumb taps the upper chest just inside the
   shoulder, not the shoulder itself. Videos: `renders/review_2026-12-22/v3/final/`.
2. **Signing hand:** MOTHER, YES and RIGHT are signed with the left hand, while FATHER and most one-handed signs use the right.
   Keep them, or make them right-handed? RIGHT has only left-handed recordings, so it would need mirroring. This is separate from the 2026-12-08 rule about hand roles in the notes.
3. **Finger form:** should the fingers be together in BOY and HEARING? The AGAIN candidate now uses a slightly bent flat hand.
4. **IX-3** points across the chest to the signer's left. Is that right for "he/she"?
5. **Numbers:** may the approved FIVE, FOUR and THREE be shortened?

### Left out on purpose

- **New body shape or rig:** changing bones or proportions means re-baking every sign, and the sync blocks it.
- **Facial expressions:** the mannequin has no face by design. State it as a limit in the paper.
- **Armpit overlap:** hidden behind the arm. Revisit only if the owner sees it.
- **Rewriting the retarget pipeline:** the open faults are per-sign, or in operators added since stage 3.

## Decisions (owner, 2026-12-08)

1. **Left/right** in the notes = the avatar's own hands, but the notes are applied **by role**: the
   moving hand and the stationary base hand keep the sides they have in the current bake. No sign swaps
   hands. (WEEK and HELP describe the roles with the sides reversed from the bake; the roles win.)
2. **SAD** uses GOOD_AFTERNOON's second-gesture form: flat hand, fingers together, slightly bent at the
   knuckles, palm toward the face.
3. **FAST, THANK_YOU, WHEN, CORRECT, DAY** are keyframed from the notes (no new takes), reusing the old
   take's timing and signing space where it helps.
4. **HAPPY, PERSON:** the avatar's right arm is fixed by mirroring the left arm's motion onto it.

## 1. How it is built

Before stage 1, `bake_sample()` in `retarget_landmarks.py` runs: load take → `smooth_targets` (wrist targets,
elbow swivel) → `precompute_hands` (`_hq` hand orientation, `_fq` finger rotations per frame) →
`face_track` → `lead_frames` → contact/collision solve rounds → `land_contacts` / `settle_collisions` →
fade → pose + key. Everything comes from the take. The plan adds an **override layer** with fixed hook
points, so a sign without an override bakes exactly as now.

### 1.1 New files

| File | What it holds |
|---|---|
| `blender/sign_overrides.json` | One entry per sign: phases, handshape per side/phase, orientation offsets, location offsets, named contacts, motion operators, or `"authored": {...}` keyframes. Signs absent = unchanged. |
| `blender/handshapes.py` | Handshape library: each preset is per-joint curl/spread angles for the 15 finger bones + thumb, defined once for `.R` and mirrored for `.L`; "touch" presets solved so the two fingertips meet (small IK on the thumb chain against the fingertip surface). |
| `blender/body_spots.py` | Named spots on the avatar, stored relative to their bone (head, neck, chest, clavicle) so they follow the body: forehead centre, temple L/R (45° side of the forehead), eye line (height only, no eye), ear L/R, nose, mouth, chin tip, under the chin, jaw side L/R, lower cheek L/R, shoulder top L/R, chest centre, stomach-chest midpoint. Measured from the mesh with ray casts, no new geometry. Hand points: each fingertip, thumb tip and pad, palm centre, back of hand, pinky edge, index side, wrist. |
| `blender/sign_edit.py` | The operators below, and `find_phases(label)`: splits a take into gestures at handshape-change and stop frames, so overrides can say "phase 2" instead of frame numbers. |
| `blender/review_render.py` | Front + side MP4 per sign and a new approval sheet with front, side and hand close-up per sign (global rule 1). |

### 1.2 Hook points in `bake_sample`

1. **After `precompute_hands`:** handshape overrides replace `_fq` for the given side/phase and are held
   constant (blend 3–5 frames at phase edges); orientation offsets multiply `_hq` (bone-local, before
   `limit_wrist`). Applied in every frame, the lead frames included, so a shape can't "open" at the end
   (TOMORROW).
2. **After `smooth_targets`:** location and motion operators edit the per-frame wrist targets and
   elbow hints: offsets, time warps, repeats, alternation, mirroring, arcs, holds. Collision and contact
   still run after this, so an edit can't push a hand into the body.
3. **Contact solve:** named contacts (`hand point → body spot` or `hand point → other hand point`)
   replace the nearest-landmark pair for that sign: target gap, which hand moves, hold after contact,
   and a one-sided "stay above" constraint. The current face contact stays for signs without one.
4. **After the final pose, before keying:** the finger collision clamp (1.3) and small additive
   effects that must not be smoothed away (CANT wobble, taps).
5. **Authored signs:** `"authored"` builds the same frame list a take would give (wrist position in
   body-spot coordinates, palm orientation, handshape per key) and sends it through the normal IK,
   collision, lead-in/out and keying. Keyframed signs then start/end in the same rest pose and chain
   like the others.

### 1.3 Finger collision (global rule 2)

- Each finger segment is a capsule (radius from the mesh); the palm is a box/convex hull of the hand
  pieces. Per frame, a tucked finger is curled until its tip rests on the palm surface, never inside
  (curl clamped per joint, distal joints first). Fingers in a "together" group are spread-adjusted so
  neighbouring capsules touch but don't overlap.
- Presets are designed to rest on the palm already; the clamp is the safety net for blends and takes.
- New metric `finger_penetration_mm` (max finger-into-palm / finger-into-finger depth on the skinned
  mesh) and `held_shape_drift_deg` (max finger joint change inside a held phase) in `motion_metrics.py`
  and the approval list.

### 1.4 Operators (`sign_edit.py`)

| Operator | Effect |
|---|---|
| `hold(side, phase)` | Base hand frozen at its mean pose of that phase (stationary hand). |
| `offset(side, dx, dy, dz, phase)` | Move the signing location (body frame), eased in/out. |
| `to_spot(point, spot, gap)` | Offset so a hand point meets a body spot, kept as a smooth offset so the motion's shape stays. |
| `tap(point, spot, n, depth)` | n touch-release cycles toward a spot (release 2–3 cm). |
| `repeat(phase, n)` / `cycles(n)` | Set the number of circles or repeats: cut or extend whole cycles at the cycle seams. |
| `scale(phase, k, about)` | Bigger or smaller motion around its centre (circles, back-and-forth). |
| `timewarp(phase, k)` | Faster or slower phase (min-jerk easing, total length adjusted). |
| `alternate(n, amp, axis)` | Two hands oscillate half a cycle apart (MAYBE, WHICH, COMMUNICATION). |
| `mirror_arm(from, to)` | Copy one arm's wrist targets, elbow swivel and hand orientation mirrored across the body midplane. |
| `arc(plane, from_spot, to_spot)` | Replace a path by a smooth arc (WELCOME in side view). |
| `wobble(side, amp, cycles)` | Damped oscillation after an impact frame (CANT). |
| `roll(side, deg, phase)` / `limit_roll(after_frame)` | Palm rotation offset / hold orientation after a frame (GIRL). |
| `clean_lead(in/out)` | Lead path whose distance to rest/sign changes monotonically: no overshoot or hesitation. |
| `smooth(side, phase, k)` | Extra smoothing of a jittery phase (DRINK). |
| `regular_circle(phase)` | Fit each loop to a constant-speed circle with the mean radius (SUNDAY). |

### 1.5 Handshape library (presets)

All for `.R`, mirrored for `.L`. "Tucked" = curled onto the palm with no gaps.

| Preset | Shape | Used by |
|---|---|---|
| `FIST_S` | four tucked, thumb across the middle phalanges | CAN, SATURDAY, SORRY, TODAY, YES, HOW |
| `FIST_A` | four tucked, thumb along the index side | WRONG, WITH (thumb slightly tucked), WITHOUT g1 |
| `THUMBS_UP` ("LIKE") | four tucked, thumb straight up | GOOD_AFTERNOON/EVENING/MORNING g1, HELP, WHICH, TEN |
| `POINT` | index straight, three tucked, thumb over middle/ring | ONE, COME, NEED, SIGN, GO, DEAF, FRIEND, WEEK, CORRECT, DAY, CANT, DONT_UNDERSTAND (own index curl kept), WHAT |
| `POINT_HOOK` | as POINT, index curled (X) | FAST |
| `INDEX_THUMB` | index on top of the thumb, both pointing forward, three tucked | THURSDAY, TUESDAY |
| `D_UP` | index up, thumb tip touching middle/ring/pinky | DOWN |
| `U` | index + middle straight and touching, ring/pinky tucked, thumb over them | NAME, HARD_OF_HEARING (closed) |
| `V` | index + middle apart, thumb in front of ring/pinky | TWO, HARD_OF_HEARING (open) |
| `R_CROSS` | index + middle straight and crossed, thumb over ring/pinky | RIGHT |
| `F` | thumb + index tips touching, three fingers straight together | FAMILY, FRIDAY, NINE |
| `TOUCH_6/7/8` | thumb tip on pinky / ring / middle tip, others straight | SIX, WEDNESDAY / SEVEN / EIGHT |
| `M_THUMB` | fist, thumb tip in the gap between ring and pinky | MONDAY |
| `FLAT_B` | four straight together, thumb against the index side | HELLO, SCHOOL, SLOW, STOP, WHERE, MAYBE, WANT (open), TEACHER g2, WEEK base, HELP base, AGAIN base, WHY g1, THANK_YOU |
| `BENT_B_SLIGHT` | FLAT_B bent ~25° at the knuckles | SAD |
| `BENT_B_90` | four straight, bent 90° at the knuckles, all equal | HAVE, WAIT (thumb ~perpendicular), TIRED |
| `OPEN_5_SOFT` | fingers straight with 5–10 mm gaps, thumb further out | FATHER, FINE, MOTHER, NOT_FINE g2, PARENTS |
| `O_FLAT` (EAT form) | all four fingertips on the thumb tip | EAT, LEARN end, WHO g2, WHEN g2, MONEY moving, NUMBER |
| `O_OVAL` | thumb and fingers touching in an oval O | GOOD_EVENING g2 |
| `CUP_C` | fingers together, curled as if holding a cup | DRINK |
| `MID_BENT` | middle finger bent forward, others straight | SICK |
| `CLAW_UP` | from FLAT_B toward closing, palm kept up | WANT (end) |
| `THREE` (copied from the baked THREE) | as approved | WATER |

### 1.6 As built (stages 3–6)

Hooks in `bake_sample` (all `ctx` keys in `sign_edit.py`'s docstring): `take` (landmark frames:
time edits), `targets` (wrist targets / elbow hints), `hands` (hand orientation, handshape, and
`place`, which can pose a frame), `leads`, `corrections` (after the bake's own contact/collision
passes; `collider` and `pose` given), `pose`. After the `corrections` ops: `settle_spots` (elbow-only
collider push for an upper arm in the torso, then a forward push for hands in the body, touch frames
excepted) and the touch measurements.

| Op | Hook | Does |
|---|---|---|
| `place` | hands | whole-sign placement (hand point or two-hand midpoint to a spot, axes mask) before the leads and the collision solve |
| `to_spot` | corrections | `pin` (point stays on the spot in a window) or `shift`; windows: phase, `when: near` (closest stretch), `when: face` |
| `tap` | corrections | n touch-release cycles on a spot |
| `aim` / `palm` / `roll` / `hold_orient` | hands | fingers toward a world direction (`level`), palm/back/thumb edge toward a direction, local roll (`osc` for twisting), hold orientation |
| `offset`, `hold`, `smooth`, `scale`, `alternate`, `mirror_arm`, `regular_circle` | targets | move / freeze (base hand) / smooth / scale / alternate or mirrored oscillation / copy an arm mirrored / even circles |
| `contact`, `above`, `no_pass`, `wobble` | corrections | hand point onto the other hand's point (`stay`, `n` taps, sliding `other_to`), stay above / in front, never through the other hand, damped reaction |
| `timewarp`, `trim`, `cycles`, `mirror_take` | take | speed up/slow a phase, cut the take, keep n circles, make a one-handed take two-handed |
| `shape_seq`, `mirror_orient` | hands | shape sequence over a phase, hand orientation mirrored from the other hand |
| `elbow_smooth` (2026-12-09) | corrections (last) | elbow turned about the shoulder-wrist line (hands don't move): `hang` = elbow hangs in the lead-in/out and turns out to the sign's elbow only near the sign; then elbow-accel spikes > 12 mm/f² smoothed |
| `lead_bulge`, `lead_relax` (2026-12-09) | leads / corrections | lead path forward / hands apart / elbow hint out; fade the bake's own wrist corrections inside a lead (FRIEND's armpit shift flung both arms out) |
| `no_hand_contact` (2026-12-09) | take | no 2D hand-to-hand contact pull from the take (SAD crossed its forearms) |

Opt-in options added the same day (other signs bake as before): `no_pass` `two_way` (both hands' skins; deep "inside" readings > 3.5 cm ignored, they were far vertices behind a face normal), `dir`, `rounds`, `max`, `sigma`, `after_settle` (rerun after the spot settle); `hold` `axes`.

No pass-through beats an exact touch: on touch frames a hand still inside the body (> 3 mm) or the
other hand (> 1.5 mm) moves out along the spot normal, forward, or their mix (smallest move), and the
remaining gap is what the touch log reports.

`body_spots.py`: forehead, temple L/R, eye line, eye L/R (positions only), ear L/R, nose, cheek L/R
(lower cheek), mouth, jaw L/R, chin, under_chin, shoulder L/R (top), shoulder_front L/R, chest,
stomach_chest, and `@front` (the body surface straight behind the hand). Hand points: `<finger>_tip`,
`<finger>_pad`, fingertips, finger_pads, palm, back, knuckles, index_side, pinky_side, wrist.
New shapes (`handshapes.json`, 27 now): THUMBS_UP, FIST_A, INDEX_THUMB (thumb flat along the straight
index: a thumb under the index can't get past the tucked middle finger), CUP_C, BENT_B_SLIGHT,
POINT_HOOK, M_THUMB, CLAW_UP; sheets `renders/handshapes/library_stage3_R.png`, `library_stage3b_R.png`.

Tooling: `fix_jobs.py` (bake with `_pre3_`/`_pre7_` backup, review video, finger and hand-gap
reports, `frame_sheet`; queue driven by `run_next`, since Blender's timer only fires when the window
gets events), `ov_tool.py` (merge entries into `sign_overrides.json`), `approval_list.py` (rebuild the
measured columns of `APPROVAL_LIST.md`, Notes/OK kept).

## Status

- **Stage 1 done (2026-12-08).** `sign_overrides.json` (empty) + loader and six hooks in
  `retarget_landmarks.bake_sample` (`overrides=`, `action_name=` for test bakes; actions now store
  `lead` and `override`); `sign_edit.py` (operator registry with `noop`, `find_phases`,
  `action_phases`, `phase_drift`); `motion_metrics.finger_penetration` / `finger_report` /
  `finger_table` / `ensure_lead`; `retarget_landmarks.lead_counts`; `review_render.py`;
  approval sheets with a side tile. Identity check: YES, CANT, FATHER re-baked with no entry and
  with a `noop` entry: 0.0 difference on every key (21,920 / 14,720 / 22,400 keys). Baseline:
  `renders/retarget/approval/FINGER_METRICS.md`: 146 of 154 active hands have a finger inside the
  palm > 1 mm, 111 a finger inside another finger, 137 a held shape drifting > 10 deg. The approved
  signs read 13–17 mm too (mostly the tucked thumb or middle finger in the palm block), so stage 2
  must fix them without a visible change. Phases and drift use the bend of the fastest finger joint
  (twist about a round segment doesn't show; a mean over 15 joints missed ONE's index straightening).
- Not done in stage 1: a full 113-sign identity re-bake (3 signs checked); review videos rendered
  only for CAN. 5 plural pronouns' source samples (IX-1pl, IX-2pl, IX-3pl, POSS-1pl, POSS-3pl) have moved since their bake, so their lead
  lengths are unknown (drift measured over the whole action) until they are re-baked.

- **Stage 2 done (2026-12-08).** `handshapes.py` (finger FK and penetration in hand space, the
  clamp, shape builder + solver, `preview_sheet`) and `handshapes.json` (19 shapes: FIST_S, POINT, V,
  U, R_CROSS, D_UP, F, TOUCH_6/7/8, FLAT_B, BENT_B_90, OPEN_5_SOFT, O_FLAT, O_OVAL, MID_BENT, NO_OPEN,
  NO_CLOSED, THREE; sheet `renders/handshapes/library_R.png`). Operators `handshape` (hold a shape,
  per side/phase, `keep` fingers from the take) and `handshape_blend` (two shapes mixed by a
  fingertip distance in the take: NO, TEACHER); lead-in/out fingers re-blended with the thumb out of
  step (`stagger_leads`). Global finger clamp in every bake (`retarget_landmarks.FINGER_CLAMP`).
  28 group A signs baked from `sign_overrides.json` (old actions kept as `_pre2_sign_<NAME>`): finger
  in palm / in finger <= 1 mm on all, held shapes still (drift 0) except the intended blends (NO,
  TEACHER) and HAVE's kept thumb (5–9 deg); finger-accel spikes > 30 went 3 -> 0; body <= 1.9 mm.
  Findings on the way: tucked fingers can't bend 90 deg at the knuckle on this mesh (the palm block is
  thick there), so fists are solved per finger onto the palm surface; the thumb only reaches across
  the fingers with opposition (a twist about its own axis), now a shape parameter; the clamp is capped
  at 15 deg per joint (`CLAMP_MAX_CHANGE`): the approved FOUR/STUDENT thumbs need ~37-41 deg to clear
  the palm block and then read as a different sign, so those keep part of their hidden overlap
  (approved signs checked before/after: no visible change). GO's hand-rotation mirror, CANT's wobble,
  NUMBER's and SICK's contacts are later stages.

- **Stages 3–6 built and baked (2026-12-08), owner review pending.** 95 entries in
  `sign_overrides.json` (all of groups B–E plus CANT/GO/NUMBER/SICK); old actions kept as
  `_pre3_sign_<NAME>`. Last measured (in the open Blender file): body penetration ≤ 4 mm on all but
  DEAF (18 mm, 3 transition frames); touches ≤ 5 mm on most; off: KNOW 8–16, LEARN 6–9, EAT 9 (gap
  1 cm on purpose), WAIT 62+, NOT_FINE 64+, YESTERDAY up to 20 (this rig can't fold the hand onto its
  own shoulder front / under the chin without the arm entering the body; no pass-through wins).
  Hand-to-hand overlaps > 1 mm (before the final `no_pass` pass): CORRECT 20, WEEK 15, SLOW 8.5,
  SCHOOL/MONEY 6, NAME 5.5, HELP/DAY/THANK_YOU 4.5–4.8. Stage 6 signs are built on their old takes'
  timing (approximate; owner approval is the done-check).
- **Stage 7 done (2026-12-09), owner review pending.** All 113 `sign_*` actions re-baked headless in
  three parts (0 errors; status `renders/stage7/bake_status_all.json`), plurals from the re-picked
  takes; backups: `_pre7_sign_*` for the 18 signs that had no `_pre2_`/`_pre3_` copy. Then
  `renders/stage7/metrics.json`, `FINGER_METRICS.md`, the 12 approval sheets, `APPROVAL_LIST.md`
  (measured columns; Notes/OK kept), GLB `export/signsync_avatar.glb` (8.7 MB, 113 animations),
  front | side videos for the 95 changed signs (`renders/review/`), actions imported into the open
  Blender file. Done-checks (`renders/stage7/done_checks.json`):
  - Body ≤ 4 mm on all but DEAF (18.1 mm, frames 59–61, unchanged).
  - Touches ≤ 5 mm (median) except, unchanged: WAIT 62–75, NOT_FINE 64–75, YESTERDAY up to 19.6,
    KNOW 8–16, LEARN 5.7–9, EAT 8.8–14.4 (1 cm gap on purpose); new: PLEASE palm→chest 7.0. DEAF's chin
    touch has median 1 mm, its 78 mm max is the exit frame toward the ear.
  - Hand overlap > 1 mm, earlier → now: CORRECT 20 → 7.6, WEEK 15 → 2.7, SLOW 8.5 → 8.0, SCHOOL 6 →
    4.6, MONEY 6 → 6.5, NAME 5.5 → 2.7, HELP 3.8, DAY 3.3, THANK_YOU 1.9; not in the earlier list:
    FRIEND 9.9, SAD 7.9, GOOD 6.7, COMMUNICATION 4.4, HOW 3.2, AGAIN 2.3, NUMBER 1.6, FAMILY 1.4,
    WITH 1.3, BAD/ROOM/STOP 1.2.
  - Fingers: the 28 stage 2 signs still ≤ 1 mm palm/finger, drift only in the intended blends (NO,
    TEACHER). Signs whose fingers come from the take keep their take's overlap (clamp capped at
    15°): e.g. GIRL 26 mm, IX-1pl 18.7, IX-2 15, FOUR 11.2 (approved, unchanged).
- **Stage 7 follow-up (2026-12-09): CORRECT, FRIEND, SAD, SLOW re-baked** for the owner's "hand
  overlaps + elbow suddenly bending out" (stage 7 versions kept as `_pre8_sign_*`). Causes found:
  lead-in/out elbows kept the sign's sideways swivel while the hand dropped (CORRECT: both elbows to
  shoulder height, 265 mm/f²); FRIEND's tucked lead-out elbows triggered the armpit rule, which shoved
  both arms 20-34 cm out; SAD's take hand-contact pull crossed the forearms; SLOW's no-pass push
  (a bogus 88 mm "overlap" from a far vertex) and the hard landing. Results (hand overlap two-way /
  peak elbow accel L,R mm/f²), stage 7 → now: CORRECT 7.6 → 0.8 / 265,21 → 13,19 (touch -0.7..7 mm);
  FRIEND 9.9 → 0.8 / 7,59 → 16,13; SAD 7.9 → 0.2 / 9,13 → 16,16 (no crossing); SLOW 8.0 → 0.8 /
  9,28.5 → 19,21 (touch -0.5..9.7 mm). Body ≤ 2.9 mm on all four. Flags left: elbow 19-21 on CORRECT R
  and SLOW (threshold 18; smooth, in the lead-out/landing), armpit 20-28 verts (FRIEND/SLOW as
  before, SAD 19 → 22). SLOW's right elbow rides high during the slide (steady, no jump).
  `FINGER_METRICS.md` not regenerated for these four (handshapes unchanged).
- **2026-12-14: A–Z, pronouns, fingers together** (session note `2026-12-14 Alphabet letters and
  pronoun check`). Everything below is in the open .blend (saved), the GLB / clips.json (139 clips),
  `APPROVAL_LIST.md` (sheets 01–11 re-rendered, 13_A-M / 14_N-Z new), `FINGER_METRICS.md` (all 139).
  - **Letters A–Z:** one take per letter (`blender/clips/alphabet/`, `batch_picks` rule), one handshape
    override each; 7 new presets E, K, L, N_THUMB, T_THUMB, PINKY_I, Y. 22/26 without flags.
  - **Pronouns:** IX `POINT` (IX-1 new `POINT_IN`, index into the chest), POSS `FLAT_B`, POSS-1pl new
    take `2fecaa55` (no impossible twist). Old: `_pre9_sign_*`.
  - **Fingers together:** `together_spec`'s "open while anything overlaps" loop ran its full 30 steps
    on the rig's own ring/pinky knuckle overlap, so FLAT_B, U, bent-B, CUP_C and F had their fingers
    15–23 mm apart. New `close_fingers` (solve: knuckle yaw + sideways bend of segments 2/3, 0.8 mm
    target, no overlap) → ~1–6.5 mm. 10 presets rebuilt; 35 signs using them re-baked; together shapes
    added to GOOD, BAD, PLEASE, KNOW, WELCOME, DONT_KNOW, ROOM, HAPPY, PERSON, SUNDAY, TIRED
    (BENT_B_90, as planned above), COMMUNICATION (CUP_C), GOOD_AFTERNOON/MORNING g2 (BENT_B_SLIGHT),
    and the base hand of STOP, MONEY, LEARN. `no_pass` two-way + 3 rounds on GOOD, DAY, SCHOOL, NAME,
    ROOM, BAD (hand overlap GOOD 6.7 → 1.9, SCHOOL 4.6 → 2.1, NAME 2.7 → 1.9). Old: `_pre10_sign_*`.
  - **Worse, to review:** NAME L wrist accel 23 → 46 (touch-down, eased), HAPPY wrist/elbow 20/51 →
    30/68, KNOW wrist twist 29 → 35°/f, PLEASE chest touch 7 → 10 mm. Not changed (form unsure):
    BOY, HEARING, AGAIN's moving hand.

- **2026-12-22: measured and planned.** All 139 actions re-measured; YESTERDAY, NOT_FINE and AGAIN repaired in a
  candidate file ([[2026-12-22 Avatar verification]]), not shipped. Stages 8–14 added at the top.

## 2. Order of work (stages 1–7, done)

Each stage ends with: front + side review render, the approval-list metrics, and the regression check
(signs with no override give identical keys).

1. **Tooling:** `review_render.py` (front + side), the two new metrics, `find_phases`, the override loader
   with a no-op entry. *Done when:* a full re-bake with an empty override file matches the current
   actions key for key, and the new sheets show front + side.
2. **Handshapes + finger collision** (library, clamp, hook 1) and the **handshape-only signs**
   (§3 group A). *Done when:* `finger_penetration_mm` ≤ 1 and `held_shape_drift_deg` ≤ 3 on those
   signs, and the clamp alone changes no approved sign visibly.
3. **Body spots + placement/orientation** (hooks 2–3: `to_spot`, `offset`, `roll`), group B.
   *Done when:* every touch is within 5 mm of its spot with no body penetration > 4 mm.
4. **Hand-to-hand contacts** (named pairs, stay-above, hold, no pass-through), group C.
   *Done when:* other-hand penetration 0 on every frame, touches within 5 mm.
5. **Motion operators**, group D. *Done when:* counts and amplitudes match the notes, and no new
   motion flag.
6. **Keyframed signs**, group E. *Done when:* the owner approves front + side.
7. **Global pass + export:** re-bake all 113 with the clamp on, regenerate `APPROVAL_LIST.md` and the
   sheets, re-export `export/signsync_avatar.glb`. The owner ticks OK per sign.

## 3. Per sign

Fields: **Roles** (two-handed: which hand moves), **Shape**, **Place/orient**, **Motion**, **Contact**,
**Check** (what the review must show, besides the global checks). "Take" = keep as baked.
g1/g2 = first/second gesture (from `find_phases`). Items marked *(confirm)* are my reading of the
note, to be checked on the first render.

### Group A: handshape-led (motion kept)

- **CAN:** both `FIST_S`, held for the whole sign incl. leads. *Check:* no finger moves.
- **CANT** (also D): roles from the take (base index still, moving index strikes it). Both `POINT`. Base `hold`;
  `wobble` on the base index/hand at the strike frame: ~1 cm / 4°, 2 damped cycles over ~0.3 s.
  *Check:* fingers stay tucked; wobble visible but small.
- **COME:** `POINT` both, index fully straight in every frame (clamp the index curl to 0 near the chest).
- **DOWN:** `D_UP`, index stays up; motion take.
- **EIGHT / SEVEN / SIX:** `TOUCH_8` / `TOUCH_7` / `TOUCH_6`, tip contact solved, no pass-through.
- **NINE:** `F`, three fingers together with no gaps.
- **ONE / NEED / SIGN:** `POINT`, tighter tuck (SIGN both hands).
- **NO:** clean presets per phase: open (index + middle with thumb apart) → closed (index + middle tips on
  the thumb); motion take. *(confirm)* that this is the NO shape you want.
- **GO:** both `POINT`; the right hand's finger rotation becomes the mirror of the left's. Motion take.
- **HOW:** both `FIST_S` (thumbs as in the take), held; the take's rolling kept.
- **RIGHT:** `R_CROSS` (index over middle, straight), thumb over ring/pinky.
- **SATURDAY:** `FIST_S` with the thumb over the four tucked fingers.
- **SORRY:** `FIST_S` tight on the chest; motion take.
- **TODAY:** both `FIST_S`, identical on both hands.
- **TWO:** `V`, thumb across the front of ring/pinky.
- **UP:** tighter tuck of the take's shape (no gaps). *(confirm)* the take's shape is index up.
- **YES:** `FIST_S`, tighter.
- **WHAT:** `POINT`, thumb over the three tucked fingers.
- **WATER:** the approved THREE shape, copied; motion take.
- **TEACHER:** g2 `FLAT_B` straight on both hands; g1 take.
- **NUMBER:** both `O_FLAT` formed before the hands meet; fingertip groups touch, no pass-through.
- **SICK:** both `MID_BENT` (middle bent further), others straight. Middle tip `to_spot`: upper hand on the
  forehead, lower hand on the chest.
- **HAVE:** both `BENT_B_90`, fingertips toward the chest, four fingers equal; thumb take.
- **PARENTS:** `OPEN_5_SOFT` (as FATHER/MOTHER); motion take; thumb contacts as the take (forehead → chin).

### Group B: placement / orientation / body contact

- **BOY:** `offset` down so the hand sits at the eye line (height only); motion take.
- **DEAF:** `POINT`. Index tip `to_spot` chin, then the ear on the same side; the path between bows out
  around the cheek. *Check:* touches ≤ 5 mm; no pass through the head.
- **DONT_KNOW:** four fingertips `to_spot` the temple on the hand's side, gap ≤ 5 mm; motion take.
- **DONT_UNDERSTAND:** `POINT` with the take's index curl; index tip `to_spot` the temple (not the
  front of the forehead).
- **FRIEND:** `POINT` tighter; whole sign `offset` to the chest centre in front.
- **GIRL:** `limit_roll` from the head-contact frame on: no extra roll that shows the palm.
- **GOOD_AFTERNOON:** g1 `THUMBS_UP`, hand held out in front at chest height instead of raised
  *(confirm)*; the transition and g2 take.
- **GOOD_MORNING:** g1 as GOOD_AFTERNOON; g2 take.
- **GOOD_EVENING:** g1 as GOOD_AFTERNOON; g2 transition as GOOD_AFTERNOON's, ending in `O_OVAL` facing the
  front (`roll`).
- **HEARING:** `to_spot` the ear only (hand next to and level with the ear); shape and motion take.
- **HELLO:** `FLAT_B` (thumb tucked); `roll` ~20° so less palm shows; `timewarp` the salute so the hand
  reaches the forehead then flicks out quicker (~0.6× that phase).
- **KNOW:** fingers `tap` the forehead twice; shape and motion take.
- **PLEASE:** palm centre `to_spot` the chest, gap ~3 mm, never inside.
- **STOP:** base hand (palm up) `FLAT_B`, straight, palm exactly up (`roll`); chop hand take.
- **TEN:** `THUMBS_UP` pitched so the fist faces the front, not up; motion take.
- **THURSDAY:** `INDEX_THUMB` (thumb visible in front, index on top, no overlap); `roll` so the palm
  faces sideways; g2 rotated to read straight up from the front.
- **TUESDAY:** `INDEX_THUMB`, palm sideways (barely visible), other fingers closed.
- **TIRED:** `BENT_B_90` on the chest, `roll` so all fingers show from the front.
- **TOMORROW:** `FIST_A` with the thumb out; thumb tip `to_spot` the lower cheek on that side; shape held
  through the lead-out (index no longer opens at the end).
- **UNDERSTAND:** `roll` so the back of the hand faces the camera; motion take.
- **WHY:** g1 `FLAT_B` palm toward the face, its side touching the jaw side (`to_spot`, no pass into the
  head); `roll` more so the back of the hand faces front; g2 take.
- **WITH:** both `FIST_A` (thumb visible, slightly tucked), palms facing each other sideways, knuckle
  sides touching (contact pair).
- **WITHOUT:** g1 as WITH; g2 transition take, held ~8 frames longer and `roll`ed ~20° downward.
- **DRINK:** `CUP_C`; `roll` so the cup opening faces the mouth spot and the mouth area stays visible from
  the front; `smooth` the sign phase (wobble).
- **WAIT** (also D): `BENT_B_90`, four fingers equal, thumb ~perpendicular; hand `offset` above the
  shoulder on its side; thumb `tap`s the shoulder top (count from the take; 2 if unclear).
- **YESTERDAY** (also D): after the head touch `roll` ~30° further down; hand `offset` to the shoulder;
  thumb `tap`s the shoulder twice.

### Group C: hand to hand (no pass-through)

- **AGAIN:** contact pair = moving right hand fingertips → left palm centre (not the wrist). Left hand:
  `FLAT_B`, wrist straight with the forearm, `roll` palm up so the camera barely sees it; `hold` it.
  *Check:* side view shows fingertips landing on the palm.
- **BAD:** roles as baked (moving hand passes the standby hand). Hand-hand collision on; `timewarp` the
  flip ~0.5× so the palm snaps to the front.
- **GOOD:** hand-hand collision against the stationary hand; motion take.
- **HELP:** base = flat palm-up hand (`FLAT_B`, `hold`); moving = `THUMBS_UP` with the fist facing front;
  one bump down onto the base palm, then both stay.
- **MONEY:** base `hold` at its first form (no drift); moving `O_FLAT`, fingertips bump the base palm
  (count from the take).
- **NAME:** both `U` (index + middle touching). Base `hold`; moving hand comes down like CANT but stops
  on the base fingers and stays (contact hold, no pass).
- **ROOM:** right (dominant) hand kept in front of the left; hand-hand collision; opening phase made
  symmetric (`mirror_arm` of one hand's early phase onto the other) so both close together.
- **SCHOOL:** both `FLAT_B`; base palm up `hold`, top palm down claps onto it (count from the take),
  surfaces touch, no pass-through.
- **SLOW:** base `FLAT_B` palm down (`hold`, flatter); moving `FLAT_B` slides from the base fingertips to
  the wrist/forearm (contact path along the back of the base hand), no pass-through.
- **WEEK:** base `FLAT_B` palm up (`hold`); moving `POINT` palm down, always above the base (stay-above
  constraint); `smooth` the moving arm's elbow and forearm twist (no extra twisting/bending).
- **FAMILY:** both `F` held start to end (thumb-index touching, three fingers together); end pose: both
  hands straight, pinky sides touching (contact pair).

### Group D: motion changes

- **COMMUNICATION:** shape take. `alternate` along the forward axis: one hand near the chin while the other
  is in front, then swap; amplitude ~12–15 cm, cycles from the take.
- **EAT:** `O_FLAT`; small `tap` toward the mouth spot, 2–3 times, ~3 cm.
- **FATHER:** `OPEN_5_SOFT` (straight, no broken thumb); thumb tip `tap`s the forehead centre (touch and
  release forward, 2 taps).
- **FINE:** as FATHER, at the take's spot (chest).
- **MOTHER:** `OPEN_5_SOFT` (fingers 5–10 mm apart, thumb further); thumb `tap`s the chin 2 times.
- **NOT_FINE:** g1 thumb tip `to_spot` under the chin; transition take; g2 as FINE with wider spread.
- **FRIDAY:** `F`; `cycles(3)` circles (2–3); motion otherwise take.
- **WEDNESDAY:** `TOUCH_6` (thumb-pinky, no pass); `cycles(3)`.
- **MONDAY:** `M_THUMB` (no pass-through); `scale` the circle ~1.7× around its centre.
- **SUNDAY:** `regular_circle` (constant speed, mean radius).
- **GRANDFATHER / GRANDMOTHER:** trim the take after the sign's last stroke where the hand slows and
  turns back, then `clean_lead(out)` (distance to rest falls monotonically). Smooth the sign phase.
- **LEFT:** `clean_lead(in)`: smooth rest-to-sign path, no overshoot, elbow eased.
- **HARD_OF_HEARING:** `clean_lead(in)` with the wrist never above the first sign frame (one swift rise);
  `offset` the sign ~1 cm down at the chest; shape `V`→`U` "cut" (close) at each end: point left, cut,
  point right, cut.
- **HAPPY:** `mirror_arm(L → R)` (fix decided on the right arm); right hand `offset` ~4 cm to its side;
  small `roll` of both palms upward on each upstroke ("breathing fresh air"), ~10°; no hand overlap.
- **PERSON:** `mirror_arm(L → R)`; rotate the paths so both hands sign straight in front (symmetric about
  the midplane).
- **LEARN:** moving hand `OPEN_5`→ quick grab → `O_FLAT`; fingertips `to_spot` the forehead.
- **MAYBE:** both `FLAT_B` palms up, fingertips forward and slightly up *(confirm)*; `alternate` up/down
  ~8 cm.
- **WHICH:** both `THUMBS_UP` (fingers closed, thumb up); `alternate` up/down.
- **WHERE:** both `FLAT_B` palms up; `offset` to the stomach-chest midpoint; side-to-side mirrored
  oscillation (cycles from the take, ~6–8 cm).
- **WRONG:** `FIST_A` (thumb on the side), placed under the chin facing down; motion = wrist twist
  side to side only (±20°), no travel *(confirm)*.
- **WELCOME:** `arc` in the side view: half-circle from the chin out and down to the stomach-chest midpoint.
- **SAD:** both `BENT_B_SLIGHT` at mouth height; each hand rolls ~10° outward (mirrored), then both move
  ~10 cm down.
- **WANT:** both start `FLAT_B` palms up and open, then close toward `CLAW_UP` keeping the palms up.
- **WHO:** g1 take; transition smoothed (min-jerk, longer blend); g2 `O_FLAT`.

### Group E: keyframed (no take)

Authored per hook 5, with keys at body spots; right hand dominant; timing from the old take's length.

- **CORRECT:** both `POINT`. Base (left) index points to the avatar's right at chest height, `hold`. Dominant
  (right) index points to the avatar's left, comes down and bumps onto the top of the base hand, and stays on top.
- **DAY:** base (left) forearm across the chest, horizontal (or up to 45°), hand closed but slightly open,
  `hold`. Dominant (right) `POINT` starts pointing up with the elbow above the base hand, then swings down
  until it points to the avatar's left, lying along the base forearm.
- **FAST:** right `POINT_HOOK` in front of the chest; wrist rocks forward and back 3 times (2–3).
- **THANK_YOU (two-hand):** both `FLAT_B`, fingertips near the chin/mouth, palms toward the face; both move
  out and down to palms up in front of the chest.
- **WHEN:** g1 kept from the take's opening; g2 `O_FLAT` *(confirm the g1 part on the render)*.

### Unchanged

FIVE, FOUR, THREE, STAY, STUDENT, WAVE_GREETING (approved) and IX-1/2/3, POSS-1/2/3 (no notes). They are
re-baked only in stage 7 with the finger clamp, and must come out visually unchanged.

## 4. Readings to confirm on the first renders (still open, see stage 11 batch 4)

GOOD_AFTERNOON g1 "point in front" (hand forward, not raised), NO's open/closed shapes, UP's base shape,
MAYBE's finger direction, WRONG's motion (twist only), WHEN's first gesture, tap and circle counts where
the note gives a range (FATHER 2, MOTHER 2, FRIDAY/WEDNESDAY 3, FAST 3).
