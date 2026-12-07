# New 26 Signs Intake

**What was asked**
Check that each of the 26 new signs has at least 3–4 batches of 20 takes, process and prepare them, then write a training plan without training.

**What changed**
- Audited 79 ZIPs in `SignSync Dataset/raw/processed-samples/*/<SIGN>/`: 1,621 takes, 0 malformed, 0 duplicates. Every sign has ≥3 batches (camera webm, live webcam, mp4 upload). DONT_KNOW, KNOW and HARD_OF_HEARING have a 4th `.MOV` batch.
- Extracted 1,621 JSONs into 26 new `samples/<SIGN>/` folders, byte-verified.
- Refreshed `manifests/training-samples.csv` with `generate_manifests.py`: 1,619 rows approved and 2 pending (tracking gaps). Backups are in `manifests/backups/20261202T0829…`.
- Prepared `experiments/samples_26_signs_new_v1/`: `intake.json` and `cache/features_cues_v1_full.npz` (1619×40×205, recipe E).
- Wrote `TRAINING_PLAN.md` there. Records are in `documentation/new-26-signs-intake-20261202/`. Work note: `documentation/2026-12-02 New 26 Signs Intake.md`, linked from `Dataset Guide.md`.

**Decisions and caveats**
- New rows are approved with notes (no signer recorded, FSL review pending), following the TUESDAY/THURSDAY intake.
- LEFT and RIGHT use opposite dominant hand slots, so recipe E mirroring folds them together. The plan adds a side flag channel.
- The LEARN batches differ strongly in the base hand.

**Not done / open**
- No training and no app change.
- The owner needs to say who signed the live-webcam and mp4 batches (this sets the folds) and review the 2 pending takes.

Related: [[Project Home]]

## Follow-up: samples/ vs raw/ check (read-only)
- Compared all 8,443 `samples/` JSONs with the JSON members of 411 ZIPs in `raw/`. 7,728 match byte-for-byte, including all 26 new signs.
- 715 samples have no raw source, all for number signs ONE–NINE (~80 each; TEN matches). They were made 10-23 to 11-02. Raw has re-exports dated 11-08/09 with new IDs and different landmarks; only 101 of the 715 match one of them.
- Raw takes not in samples: the alphabet letters (J, Z, E, M, X, B, F, L, U, V, W; these are not part of samples/), the 9 number re-exports, and extra unused ZIPs for HELLO, YES, NO, THANK_YOU, WELCOME, PLEASE and WAIT.
- Nothing was changed. Report CSVs are in the session scratchpad.

## Follow-up: 100-sign plan
- Owner: the raw leftovers are intentional replacements, so nothing will be added to samples/.
- Wrote `SignSync Dataset/experiments/samples_100_signs_motion_e_v1/TRAINING_PLAN.md` (102 outputs, hybrid folds, arms A0/A1 with the side flag, fixed gates). Not trained.
- Recorded the owner's signer mapping for the 26 new signs (webm P1, live P2, mp4 P3, MOV P4) in the manifest and intake.json. The 100-sign plan now uses person folds.
- Owner approved the 2 pending takes; intake and features now have 1,621 clips.

## Follow-up 2026-12-03: 100-sign training run
- Owner: train the same way as v4, with no REST/IDLE outputs (idle = no hands present, decided in the app).
- Wrote `SignSync Dataset/experiments/samples_100_signs_motion_e_v1/` scripts (data100, run_folds, summarize, train_final, live_compare). Ran 4 person folds (16,726 s) and the final model.
- Offline: 43 signs 0.869, 31 signs 0.764, new 26 0.891 (all pass). Live replay 325/429, gate 327, v4 329: **does not pass**. Idle with hands visible accepted 86/153 (v4 9). Threshold 0.67.
- Model: `SignSync Dataset/models/candidates/samples_100_signs_motion_e_v1/sign_motion_cues_v1_100_livecrop_v1_all_clips_seed42`. Not deployed. REPORT.md written; work note [[2026-12-02 100 Signs Motion E v1 Training]].

## Follow-up 2026-12-03: 100 Signs v1 added to the Lab
- Owner asked to add the 100-sign model to the Lab as "100 Signs v1" for live testing (it missed its live gate, 325/429).
- Backend: `SignMotion100V1Recognizer` in `Backend/app/sign_motion_e74_recognition.py` (100 labels, no REST/IDLE, threshold 0.67 from metadata); mode `lab-signs100-motion-e-v1` in `app/recognition.py` and `app/ws/translate.py`; test added in `Backend/tests/test_diagnostic_recognition.py` (33 pass, run with `.venv-gru`). Real checkpoint loads (checksums OK).
- Frontend: Lab option "100 Signs v1" in `RecognitionLabPage.tsx` (motion evidence + live motion profile as v4), `message.ts`, `recognitionDiagnostics.ts` (composing models), `composedSigns.ts` (GRANDPARENTS also for this mode); test in `tests/composedSigns.test.cjs`. 387 frontend tests pass, `tsc -b` clean.
- Not done: not tried in the running app (dev servers were not running); backend must be restarted to load the new mode.

## Follow-up 2026-12-03: Lab model list trimmed
- Owner asked to keep only the latest 74-sign and 32-sign v5 options. `Frontend/src/pages/RecognitionLabPage.tsx` LAB_MODES now lists "32 Signs v5" (lab-signs32-standalone-v5) and "74 Signs v4" (lab-signs74-motion-e-v4); hidden: 32 standalone v3/v4/v5-motion and 74 combined v3, motion E v1, v2, v2 fusion (backend modes and code kept).
- `tsc -b` clean, 387 frontend tests pass; dropdown checked in the running Lab at localhost:5173/recognition-lab.

## Follow-up 2026-12-03: sign groups and mistakes in the Dataset Guide
- Appended "100 Signs v1: sign groups and mistakes" to `SignSync Dataset/Dataset Guide.md`: the 20 / 23 / 31 / 26 groups (alphabetical) with, per sign, held-out-person correct/clips and what it was mistaken for (full clips, seed 42, from `experiments/samples_100_signs_motion_e_v1/results/v1/`). Total 6,008/7,121 correct.
- The 20/23 split of the 43 Similar Signs (numbers + time vs the rest) was inferred, not found in a record.

## Follow-up 2026-12-03: owner live test of 100 Signs v1
- Read 7 Lab camera diagnostics (`Downloads/signsync-camera-diagnostics-2026-12-03T08-56…09-27*.json`, mode `lab-signs100-motion-e-v1`, ~5 min each) and lined up the emitted transcript against the owner's signing order (all 100 signs, 5 takes each; LEFT, FRIDAY, WATER, STUDENT apparently 6).
- About 482 of 504 takes read correctly (GRANDFATHER→GRANDMOTHER pair merged into GRANDPARENTS by the Lab composition, counted as correct). 86 of 100 signs had no mistakes.
- Misses: PERSON 2/5 (SUNDAY×2, STUDENT), WEDNESDAY 3/5 (SIX×2), GOOD_EVENING 3/5 (YESTERDAY, GOOD_AFTERNOON), MAYBE 3/5 (GOOD, TODAY), STUDENT 4/6 (GOOD_MORNING, SAD), one each: HELP→STOP, WHAT→DEAF, FRIDAY→HELLO, AGAIN→TIRED, TEACHER→PERSON, WATER→FINE, GIRL→YESTERDAY, GO→NUMBER, HAVE→WHICH, LEARN→SLOW, STOP→GOOD. Ignored per owner: NEED, YES, WHERE, WHERE between TOMORROW and GOOD_MORNING.
- Caveat: the owner (P1) is in the training data, so this is not a held-out-person result. Alignment was by order only (no per-take markers); a stray read beside a sign is counted as that sign's miss. Nothing saved outside this note.

## Follow-up 2026-12-03: 100 Signs v1 on Live Conversation
- Added the owner live test section to `SignSync Dataset/experiments/samples_100_signs_motion_e_v1/REPORT.md`.
- Owner asked to replace the live page model with 100 Signs v1.
  - New `LIVE_CONVERSATION_MODEL = 'lab-signs100-motion-e-v1'` and `LIVE_CONVERSATION_LABEL` ('100 Signs') in `Frontend/src/services/landmarks/liveRecognitionPolicy.ts`.
  - `useContinuousLiveRecognition.ts` uses it, with the same motion-e profile and static motion check.
  - The `LiveConversationPage.tsx` label "43 Similar Signs" was changed to "100 Signs".
  - `tests/continuousLiveRecognition.test.cjs` now expects the new mode.
  - `LIVE_SIGNS_MODEL` (the Lab baseline, 43 Similar Signs motion E) and the backend default are unchanged.
- Checks:
  - `tsc -b` is clean and all 387 frontend tests pass.
  - The running dev server (localhost:5173) serves the new constant and label.
  - Live signing on the page was not tried: the browser pane can't use the camera.
- Work note [[2026-12-02 100 Signs Motion E v1 Training]] updated. `graphify update .` was run.
