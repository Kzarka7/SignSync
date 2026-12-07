# Arm recreation blend

**What was asked**
- Make a new blank Blender file and recreate the 4-view reference arm (white shells, red joints, hollow shoulder cap, segmented fingers).

**What changed**
- New file: `Mannequin Design Blender/Arm_Recreation.blend` (started from an empty scene; `1.blend` untouched).
- New script: `Mannequin Design Blender/build_arm_recreation.py`, which rebuilds the whole arm (collection `Arm`, 36 meshes under `Arm_Root`). It can be re-run from inside Blender.
- New helper: `Mannequin Design Blender/set_view.py`, which sets the viewport to front/back/side/persp with solid + wireframe + outline.
- Parts: Shoulder_Cap (Solidify shell, red interior, inner-side arm-hole), Shoulder_Ball, UpperArm_Shell (muscle creases), Elbow_Hinge, Elbow_Pad, Forearm_Shell (scooped inner elbow), Wrist_Cuff, Hand_Plate, Knuckle_* and Finger_* for 4 fingers and the thumb.
- Materials: `Shell_White` and `Joint_Red`. Added a camera, 3 area lights, a dark world and Eevee at 1080x1440.
- Checked with viewport screenshots in all 4 views plus a test render.

**Decisions and caveats**
- The reference views don't agree with each other (the hand shows the palm face-on in both the front and side views). I turned the hand about 45° as a compromise.
- Arm-hole opening faces the inner side (+X). The red interior shows at the lower right in the front view.
- Blender's quad view can't show front/back/side/persp, so I didn't set one up.
- No rig or bones. Parts are parented to an empty only.

**Not done / open**
- Small sculpt details from the reference (the vent slot on the back of the upper arm, the rim around the elbow pad).
- Rigging, or merging into the main mannequin in `1.blend`.

Related: [[Project Home]]
