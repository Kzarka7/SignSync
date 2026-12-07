# AGAIN retarget test

**What was asked**
- Read SignSync and plan how to test the mannequin before app integration; then build the first test, retargeting the sign AGAIN.

**What changed**
- Findings: `AvatarPanel.tsx` / `avatarRenderService.ts` are placeholders (gloss-sequence contract, mock service, fixed 2.5 s playback). No 3D library in Frontend. `SignSync Dataset/samples/` holds 8,443 samples across 115 signs, with per-frame raw MediaPipe hands (21 points) and 9 upper-body pose points.
- New `blender/retarget_landmarks.py`: `bake_sample(path)` loads a sample, assigns hands by nearest pose wrist, fills gaps, smooths (5 frames), and bakes action `sign_<LABEL>` on `Bones`. Arms are aimed with depth rebuilt from segment length (z used only for sign). Wrist orientation comes from the palm frame, fingers are aimed with X-only hinges on _02/_03, and there's a 12-frame relaxed lead-in and lead-out. It also builds an orange "ghost" skeleton of the source landmarks (Geometry Nodes tubes).
- Baked AGAIN from `AGAIN-76e3648b…json` (again-22.mp4, 88 frames, both hands in every frame) into `sign_AGAIN` (112 frames, 30 fps) in `Mannequin Design Blender/2.blend` (not saved).
- Render: `blender/renders/retarget/AGAIN_retarget_test_0001-0112.mp4` (front view, avatar + ghost). Ran `graphify update .`.

**Decisions and caveats**
- Data check on this clip: video not mirrored (left shoulder on image right). Raw `leftHand`/`rightHand` labels were swapped relative to the pose, so they're matched by wrist distance instead.
- The source mp4 isn't on disk (only processed zips), so the ghost skeleton is the reference.
- Result: the arm path, timing, and the right-hand handshape (fingers dropping onto the left palm) match the ghost. **Contact is lost**: the right fingertips stop about 15 cm short of the left palm, because only directions are copied and the avatar's proportions differ.

**Follow-up: contact fix** (`blender/retarget_landmarks.py`)
- Hand targets: the signer's arm chain is scaled by body size (shoulder width) and hung from the avatar's shoulder, then solved with analytic two-bone arm IK (elbow toward the signer's elbow). Body scale was chosen over arm scale so the hand keeps its location relative to the body (arm scale put the frame-57 hand at the chin instead of beside the head). No target was out of reach on this clip (max 0.88 of reach).
- Contact: frames where the hands overlap in 2D get a weight (full at <0.15 of hand size, off at >0.6, smoothed over 5 frames). The closest landmark pair is pulled to 2 cm apart by moving both wrists half each (3 iterations). Corrections are smoothed over time, then a second pass poses and keys.
- Result on AGAIN (35 contact frames): fingertip-to-palm gap 13.4 cm on average with IK only → **2.4 cm** with contact (max 5.0 cm at onset). The cause was depth, not proportions: each arm's depth is rebuilt separately.
- Bug fixed: setting `pb.matrix` leaked scale/shear into pose-bone scale, which was never reset and compounded (left `thumb_03` reached 1,849× scale). That was the "spike" thumb and a 40 m mesh. Fix: `_reset_pose()` each frame plus `set_world_rot()` forcing location 0 / scale 1. Verified: every bone at scale 1 on every 6th frame, mesh 1.82 m.
- Renders replaced: `blender/renders/retarget/AGAIN_contact_front_0001-0112.mp4` and `AGAIN_contact_3q_0001-0112.mp4`.

**Follow-up: body collision** (`BodyCollider` in `retarget_landmarks.py`)
- Measured first, on the real deformed mesh: upper arms 5–6.5 cm into the torso sides, forearms 2–4 cm, right hand and thumb about 2 cm (frames 70–78), and relaxed-pose fingertips 2 cm into the thighs.
- Static BVH of the body pieces (pelvis/spine/chest/neck/head/clavicle/legs) built once from the rest mesh. Arm vertices are skinned directly from the pose-bone matrices (no mesh evaluation). Hand and lower-forearm hits push the wrist target along the surface normal; elbow-half upper-arm and upper-forearm hits swing the elbow (pole). Hand vs other arm uses a per-iteration BVH and pushes both wrists apart. Clearance is 4 mm. Each frame: contact + collision, then collision-only; after time smoothing, pass 2 re-resolves collisions before keying. The relaxed pose was re-aimed (arms slightly out and forward).
- Decision: the armpit/shoulder-joint part of the upper arm (first 55% from the shoulder) is excluded. A rigid jointed mannequin overlaps the chest there in cross-body poses, the swivel can't fix it, and coupling it to the wrist pushed the hands apart (contact went to 16.7 cm).
- Verified on the real Armature-deformed mesh, all 112 frames: hands, fingers, thumbs, forearms and the elbow half of the upper arms are never inside the body. Only the shoulder-joint part overlaps (max 6.1 cm, frame 85). Hand contact: surface gap 4–5 mm on most contact frames (1 cm at frames 69–72, 3.3 cm at onset), and the right hand never enters the left. Bake time about 36 s.
- Renders: `blender/renders/retarget/AGAIN_collision_{front,3q,side}_0001-0112.mp4` (older contact renders removed).

**Follow-up: wobble + shoulder overlap**
- Wobble cause (measured): the raw wrist targets were already jittery (accel 7.8 mm/frame² mean, 60 max), because rebuilding depth from 2D segment length amplifies landmark noise. Unsmoothed per-frame collision fixes added pops.
- Wobble fix: Gaussian landmark smoothing (σ 1.5), Gaussian smoothing of the reconstructed wrist targets / elbow hints (σ 2), Gaussian smoothing of the corrections (σ 2, peak-preserving for swivel/protraction), and 2 re-solve + re-smooth rounds with no unsmoothed final step. Warm-starting each frame from the previous one was tried and measured worse here (WARM_DECAY = 0).
- `CONTACT_GAP` raised from 2 to 3.5 cm: bone axes of touching hands are about 3.5 cm apart (finger + palm thickness), so 2 cm pulled the hands into each other and fought the collision.
- Shoulder: measured which movement clears the armpit. The outward elbow swivel around the shoulder-wrist line works; clavicle protraction only helps cross-body reaches and made other cases worse. Implemented: explicit swivel correction (cap 20°; at 45–60° the elbow lifted into a "chicken wing" for a few vertices) plus protraction for cross-body reach only (cap 12°; 26° folded collar faces, since this mesh's clavicle weights reach the sternum). Relaxed pose re-aimed to about 35° arm abduction (the torso is wide: 3.7 cm armpit overlap at 17°, 0 at 35°). The clavicle is now keyed.
- Result: wrist accel R 7.8→2.8 mean / 34→6.9 max, L 4.5→1.3 / 17→4.0; elbow R 6.3→2.3 / 30→10. Hands, fingers, forearms and elbows never inside the body (real-mesh check) or the other arm (4 mm on one frame). Hands touch with a 0.1–1.4 cm surface gap, never inside. Armpit: deepest 4.5 cm but at most 9 vertices over 1 cm (was 6 cm, 54 vertices), on the inner armpit, not visible in the front/3q/side renders. Bake time about 2.5 min.
- Renders: `blender/renders/retarget/AGAIN_{front,3q,side}_0001-0112.mp4`.

**Not done / open**
- A few inner-armpit vertices still overlap the torso in cross-body and arm-hanging poses (hidden). A full fix would need a softer shoulder (weights/deform) on this mesh.
- Hand-to-body contact (chin, chest) isn't handled yet; only the nose is available from the pose points.
- 2D overlap can't tell a hand passing in front of the other from a touch, so contact may be over-applied on other signs.
- Run the other four test signs (one-handed, contact-on-body, large movement, letters).
- Recognizer round-trip check, GLB export check.

Related: [[Project Home]], [[2026-12-03 UE mannequin import cleanup]]
