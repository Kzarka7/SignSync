# ALPHABETS image cleanup

**What was asked**: Find letters in `SignSync Dataset/raw/processed-samples/ALPHABETS/` with only images, then remove all images and list what remains.

**What changed**
- Sent 9,450 .png/.jpg images to the Recycle Bin (recount: 0 left).
- Letters with JSON zips: B, E, F, J, L, M, U, V, W, X, Z (E and X also have a `combined/` 100x zip).
- Now empty: G, H, I, K, N, O, P, Q, R, S, T, Y. No folder at all for A, C, D.

**Decisions and caveats**: Used the Recycle Bin, not permanent delete, so the images can be restored.

**Not done / open**: Empty letters need JSON samples.

## Follow-up: trimming E, X, M, Z
- The 60x sets are 20 per source: WEBM (P1), WIN_ mp4 (P3), and 2560x1440 `<L>-#.mp4` (signer not in the mapping).
- E and X: removed the 40x and `combined/` 100x zips. Rebuilt a 60x zip with the best 20 per source from all unique samples. Every 2560 sample was kept because there were only 20 (E has 1 Review, X has 3).
- M: kept the best 20 of 100 (all P1 WEBM). Z: kept the best 20 of 450 (all P3 WIN_).
- Score used: Review penalty, then missing/no-hand frames, longest gap, and distance from the median duration. Old zips went to the Recycle Bin.
- J: 2 sources. 215 x 2560x1440 `J- (n).mp4` (signer not mapped) and 245 x WEBM (P1).
- J: kept the best 20 per participant (20 of the 245 WEBM clips from P1, 20 of the 215 2560x1440 MP4 clips from the other signer). Result: j-40x zip. Old zips went to the Recycle Bin.

## Follow-up: merging ALPHABETS NEW
- Copied all 51 zips from `raw/ALPHABETS NEW/` into the matching `processed-samples/ALPHABETS/<L>/` folders as separate zips, not merged into one (the nested K/K zip went to K/). The source folder is unchanged.
- J: the old j-40x zip was replaced by j-20x-2026-12-06_15-07-43, which has only the other signer's 20 MP4 samples. Your 20 WEBM samples were dropped in favour of the 2 new live J batches. The old zip went to the Recycle Bin.
- The participant for each live 20x batch is unknown (no filename in the JSON).
- Deleted `raw/ALPHABETS NEW/` (sent to the Recycle Bin) after checking that all 51 zips were byte-identical in processed-samples.
- Split each letter's 60x zip (B,E,F,L,U,V,W,X) into 3 x 20 by source: p1-webm, p3-win, mp4 (2560x1440, signer not confirmed). The 60x zips went to the Recycle Bin.
- The owner confirmed the 2560x1440 MP4 signer is P2 (Joem). Renamed the 9 mp4 zips (B,E,F,J,L,U,V,W,X) to `-p2-samples.zip`.

## Follow-up: preparing the alphabet for retraining (not trained)
- Added the missing tags: M's imported zip is now `-p1-webm`, Z's is `-p3-win`.
- New script `SignSync/scripts/prepare_alphabet_v5_collector.py`. Its output is `SignSync Dataset/processed/image-datasets/alphabet-v5-collector-60/`: static-24, temporal-jz and `frozen/` from prepare-only.
- 1,560 samples, split 936/234/390 (12/3/5 per batch zip). Signers: P1 180, P2 180, P3 180, unknown live 1,020. All checks passed.
- Work note: `SignSync Dataset/documentation/2026-12-06 Alphabet v5 Collector 60 Preparation.md`, linked from Dataset Guide.
- Not an unseen-signer split. Training is not started.

## Follow-up: alphabet set up the 100-signs way (not trained)
- Tagged the 51 live zips with their signer, as the owner confirmed: 12-05 17–18h P1, 12-05 19–20h P2 (except J 20:49 and Z 20:52, which are P1), 12-06 P3.
- New experiment `SignSync Dataset/experiments/alphabet_26_motion_e_v1/`: Recipe E, 3 person folds, 26 outputs. The dry run passed.
- TRAINING_PLAN.md fixes the gates: held-out ≥ 0.85, worst person ≥ 0.75. The full run has not started.

## Follow-up: alphabet Recipe E trained
- 3 person folds plus a final model, about 33 min for the folds. Held-out full 0.946 (P1 0.979, P2 0.933, P3 0.927). Both gates pass.
- Final model is in `SignSync Dataset/models/candidates/alphabet_26_motion_e_v1/`, threshold 0.64. Report: `experiments/alphabet_26_motion_e_v1/REPORT.md`.
- Open: P3's H batch (12-06 13:16) is all predicted as I and needs a visual check. Not deployed, and the app is unchanged.

## Follow-up: alphabet v2 retrain
- Almari's H batch went to the Recycle Bin. The new H upload is tagged p3. J MP4 is now p3 and Z WIN_ is now p2, per the owner.
- v2 held-out 0.945 (P1 0.963, P2 0.919, P3 0.952). Gates pass. H, J and Z are 20/20 for every person. Threshold 0.74.
- Model: `models/candidates/alphabet_26_motion_e_v1/…_v2_…`. Not deployed. REPORT has a v2 section.

## Follow-up: alphabet v2 added to the Lab
- Backend: `SignMotionAlphabetV2Recognizer` (sign_motion_e74_recognition.py), plus routing in recognition.py and ws/translate.py, and a unit test. All 34 tests in test_diagnostic_recognition pass.
- Frontend: mode type (message.ts), continuous segmentation (recognitionDiagnostics.ts), and a Lab option using the fingerspelling view (RecognitionLabPage.tsx, `isAlphabetMode`). tsc is clean.
- Verified: the checkpoint loads through the backend router (threshold 0.74), 77/78 sample clips predict correctly, and the Lab dropdown shows "Alphabet A–Z v2 (motion E)" with the fingerspelling panel.
- Not tested live with the camera. Live Conversation and the old alphabet mode are unchanged.

## Follow-up: alphabet live recognition fix (Lab mode `lab-alphabet-motion-e-v2` only)
- From the owner's camera trace: letters needed a hand shake to re-arm (generic rules wait for wrist travel and close the segment on a hold), and switches between letters were read as J/Z.
- New `Frontend/src/services/landmarks/fingerspelling.ts` and `fingerspellingTemplates.ts`. Added `holdSegments` to `gestureSegmentation.ts` and the `fingerspelling` option to `recognitionDiagnostics.ts`, and enabled it in `RecognitionLabPage.tsx`. 3 new tests; all 403 frontend tests pass.
- Replay harness: `SignSync Dataset/experiments/alphabet_26_motion_e_v1/analysis/`. Before `ZABCDEFGHIJKLMNOJPQLZRURSTUVWXYZ`, after `AFCDEFGHIJKLMNOPQUURRRSTUVWXYZ`: no false J/Z, and F/W/S are 1.3–2.6 s faster.
- Open: B→F and R→U are model confusions. Not yet re-tested live on camera.
