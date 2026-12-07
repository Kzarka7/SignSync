# UE mannequin import cleanup

**What was asked**
- Which Sketchfab format to download for "UE Mannequin (Retopology)" → FBX (original, rigged).
- Inspect the imported model in Blender, list improvements, then do the quick cleanups.

**What changed** (live Blender 5.3 scene, via Blender MCP)
- `Bones` armature: unlinked action `Take 001` (still in file, fake user), cleared all pose bones to rest, object transform 0/0/1.
- `UE_Mannequin` mesh: applied rot X 90° / scale 0.01 → now 0/0/1, still parented to `Bones` with Armature modifier.
- Deleted 14 unweighted leaf bones (`Bip001 Footsteps` + all `…Nub`): 65 → 51 bones.
- Verified: rest-pose vertex positions unchanged (max diff 3.6e-7 m over 5,934 verts); bending L forearm still deforms 1,209 verts; no orphan vertex groups. Height 1.82 m, feet at Z=0.

**Decisions and caveats**
- Rig is a 3ds Max Biped (`Bip001`); bones point along ±Y, not along limbs.
- File not saved by Claude.

**Follow-up: full rig setup** (same scene)
- Orientation: every bone's tail now points to its main child (hand → middle finger base); leaf bones continue their parent's direction (head points up, toes forward). Chains connected. Thighs reparented spine → pelvis.
- Rolls: body and limbs Z forward (elbow and knee flex = +X); feet Z up; hand and fingers Z toward the palm, so +X curls the fingers. L/R rolls mirror-symmetric (checked).
- Renamed to `pelvis, spine, chest, neck, head`, `clavicle/upper_arm/forearm/hand/thigh/calf/foot/toe.L/.R`, `thumb|index|middle|ring|pinky_01–03.L/.R`. Vertex groups were renamed with them. Grep found no code using `Bip001`.
- Added `forearm_twist.L/.R` (lower half of the forearm, Copy Rotation of the hand's Y, YZX order, local space, 50% influence) and moved the wrist-end forearm weight onto them (100 verts per side).
- Turned on pose X-Mirror. Armature now has 53 bones.
- Verified: rest mesh unchanged (max 5.1e-7 m); a 90° hand twist gives a 45° twist bone; mirrored poses match exactly; elbow and finger bend directions are correct; screenshot looks clean.

**Not done / open**
- No upper-arm twist bones. No IK controls (signing is mostly FK).
- Twist weights are an automatic falloff, so a manual weight-paint pass may still help at extreme wrist rotations.

**Follow-up: pose test**
- Posed the rig and rendered with Workbench from a temporary camera (deleted afterwards; scene render settings restored): relaxed, hands at chest (open), wave, point, thumbs-up, plus hand close-ups. Renders are in the session scratchpad only.
- Body and arm poses look clean. In close-ups, the bent finger joints show small sharp slivers: each finger segment is weighted 100% to one bone.
- The rig was reset to the rest pose and the viewport restored. No keyframes were made.

**Follow-up: finger fix**
- Cause: the fingers are separate mesh pieces per hand (3 segments + 2 joint balls per finger, and a palm), but their weights were shifted one bone and split between the hand and the middle bone.
- Fix: each of the 26 pieces per hand is now weighted 100% to one bone. Segments go to their own bone, joint balls to the bone starting at them (offset 1–7 mm), and the palm to `hand`. L and R came out identical.
- Verified with close-up renders: fist and thumbs-up are clean. In the pointing pose the joint-ball edge shows a little at a bent knuckle, by design.

Related: [[Project Home]]
