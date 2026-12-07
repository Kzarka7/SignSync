# Alphabet Motion E v2 improvement plan

**What was asked**
- Analyse the camera diagnostics `signsync-camera-diagnostics-2026-12-06T14-39-44-172Z.json` (model `lab-alphabet-motion-e-v2`) and plan how to stop motion letters (J, Z) from being over-recognised.

**What changed**
- No project files changed. Read-only analysis with the Backend venv Python (scripts in the session scratchpad).
- Read `SignSync Dataset/models/candidates/alphabet_26_motion_e_v1/sign_motion_cues_v1_alphabet26_livecrop_v2_all_clips_seed42/` (metadata, threshold_calibration, training_source/core_crop.py, data_alpha.py).

**Decisions and caveats**
- Run was A→Z (80 s, 313 windows, 30 accepted). Fingerspelled output was `ABCDEFGHIJKLMNO J PQ L U Z RSTUVWXYZ`, so 4 extra letters were inserted: J (O→P), L (Q drift), U, Z (in the Q→R gap).
- Non-final windows often predict J/Z when the hand is moving into a letter (G start J 0.98, O start J 0.84, L start Z 0.53, Y→Z).
- Offline out-of-fold results show J and Z are clean: J 120/120, Z 119/120, nothing predicted as J, and only A→Z ×3. So the problem is training clips not matching live input, not J and Z being confused with each other.
- Cause: no background/transition class (`idlePolicy`), and the static letters are 40-frame holds with the entry and exit cropped out by `core_crop`. In training, J and Z were the only labels with hand travel, so the model learned "motion means J/Z".

**Plan proposed (not started)**
1. A transition/negative class built from synthetic letter-to-letter splices and the live diagnostics.
2. Static-letter augmentation that adds entry and exit travel.
3. Features that tie motion to handshape, such as the J pinky hook and the Z index zigzag shape.
4. A rule-based check in the app for J/Z before accepting them, plus a per-letter threshold.
5. Collect P3 J and P2 Z clips. Evaluate on an A→Z replay (insertions/deletions).

**Not done / open**
- No retraining or code change yet. Awaiting the user's go-ahead. Related: [[2026-12-06 ALPHABETS image cleanup]]

## Phase 1 started: Motion E v3 (same day)
**What was asked:** start Phase 1, then add v3 as a Lab mode for live testing.

**What changed**
- New experiment `SignSync Dataset/experiments/alphabet_26_motion_e_v3/` (v2 untouched):
  - `transitions.py`: synthetic same-person letter→letter moves.
  - `views.py`: background crops.
  - `data_alpha.load_background`: 153 REST/IDLE clips.
  - `run_folds.py`, `summarize.py`, `train_final.py`, `compare_v2.py`, and `analysis/` replay copies.
- 27th output `IDLE_MOVEMENT` (non-emitting), plus 2 entry and 1 exit movement views per letter clip.
- Fold 0 (P1 held out): full 0.977 (v2 0.963), entry 0.92, idle 0.94, idle→J/Z 0.
- Lab mode `lab-alphabet-motion-e-v3` added in these files:
  - `Backend/app/sign_motion_e74_recognition.py` (`SignMotionAlphabetV3Recognizer`)
  - `Backend/app/recognition.py`
  - `Backend/app/ws/translate.py`
  - `Backend/tests/test_diagnostic_recognition.py`
  - `Frontend/src/pages/RecognitionLabPage.tsx` (`isFingerspellingMode`)
  - `Frontend/src/services/landmarks/recognitionDiagnostics.ts`
  - `Frontend/src/types/message.ts`
- Tests: backend 35/35 (run with `.venv-gru`, since the Backend `.venv` lacks numpy), `tsc -b` clean, frontend 403/403.

**Not done / open**
- Folds 1–2, summary and final training were still running in the background. The mode can't load until `models/candidates/alphabet_26_motion_e_v3/sign_motion_cues_v1_alphabet26_transitions_v3_all_clips_seed42` exists.
- The v2-vs-v3 comparison and the replay of the 14:39 trace are pending.

## v3 trained and loadable (same day)
**What changed**
- Folds: P1 0.977, P2 0.935, P3 0.925 (pooled 0.946; gates pass). Final model saved to `models/candidates/alphabet_26_motion_e_v3/sign_motion_cues_v1_alphabet26_transitions_v3_all_clips_seed42`.
- Threshold fix: plain macro-F1 calibration picked 0.0, which the backend refuses. `summarize.py` now takes the highest threshold within 0.005 F1 of the best, which gives **0.75**. The artifact metadata and checksums were patched (no retrain). The backend loads the `lab-alphabet-motion-e-v3` mode.
- Same held-out transition windows (`compare_v2.py`):
  - v2 emits a letter on 1481/1866 idle windows (189 J/Z); v3 on 57 (6 J/Z).
  - False J/Z after a move: v2 373, v3 1.
- Replay of the 14:39 trace (`analysis/replay_v2.json`, `replay_v3.json`):
  - Model only: v2 `ZABCDEFGHIJKLMNOJPQLZRURSTUVWXYZ` → v3 `AACDEFGHIJKLMNOPQURURLRSTUVWXYZ`. No false J/Z.
  - With the app's fingerspelling path: v3 `ABCDEFGHIJKLMNOPQUURURUURLRSTUVWXYZ`. B is now right; the R/U retry stretch (38–58 s) is noisier than v2.

**Not done / open**
- Live test by the owner (needs a backend restart).
- R/U, B→F (P3) and V→U are still the main confusions.

## R/U confusion fix (same day)
**What was asked:** fix the R/U confusion next.

**What changed**
- Finding: the landmarks show R's crossing clearly. In the trace, the R attempts measured −0.06 to −0.27 and U +0.06. Most of the remaining "U" errors were really V (spread fingers, +0.21 to +0.33).
- New `Backend/app/fingerspelling_handshape.py`: an R/U/V crossing tiebreak over the last 600 ms, used only by `SignMotionAlphabetV3Recognizer.predict`. Rule: above 0.20 → V; below −0.05 → R; above 0.08 → U; otherwise the model decides. The result records a `handshapeRule` field.
- Held-out windows the model called R/U/V: P1 109→120/120, P2 99→113/116, P3 119→119. Leave-one-person-out thresholds give 119, 112, 119 (`experiments/alphabet_26_motion_e_v3/ru_rule_eval.py`).
- Trace replay on the app fingerspelling path: v3 `…QUURURUURLR…` → `…QRRVRLR…`. U and V elsewhere stay correct.
- Unit test added. Backend 36/36 pass.
- `experiments/alphabet_26_motion_e_v3/REPORT.md` written.

**Not done / open**
- Live test (needs a backend restart).
- The V at 52.6 s came right after a tracking dropout.
- B→F (P3) and A→S remain.

## B→F confusion fix (same day)
**What was asked:** fix the B→F confusion next.

**What changed**
- Finding: almost every B→F error comes from Almari's (P3) B batch: v3 read 38/40 of her windows as F. Her B thumb sits loose, near F's thumb position. Two measurements separate B from F cleanly: thumb-tip↔index-tip (B ≥ 0.69, F ≤ 0.33) and index extension (B ≥ 1.73, F ≤ 1.50).
- `Backend/app/fingerspelling_handshape.py`: added `bf_shape`/`decide_bf` and a shared `_recent_joints`. When the top label is B or F: both measures above 0.5 / 1.6 → B, both below → F, otherwise the model decides. The v3 recognizer's `predict` now applies both rules; `handshapeRule.measure` replaces `crossing`.
- Held out: P1 74→80/80, P2 77→78/79, P3 42→80/80. Leave-one-person-out gives the same result (`experiments/alphabet_26_motion_e_v3/bf_rule_eval.py`).
- Unit test added (fixed one wrong "mixed" case in my own test). Backend 37/37 pass. Trace replay unchanged (`ABCDEFGHIJKLMNOPQRRVRLRSTUVWXYZ`). REPORT.md updated.

**Not done / open**
- Live test (backend restart needed).
- Remaining confusions: A→S, M→N, K/P.

## "Fix all confusion" (same day)
**What was asked:** fix all the remaining confusions.

**What changed**
- `Backend/app/fingerspelling_handshape.py`: `PAIR_RULES` for A/S and N/M (`thumb_across`: thumb tip along the index-PIP→pinky-PIP row) and K/P (`index_down`: index direction), plus `family_of`. The v3 recognizer uses `family_of` for the score of a swapped label.
- Leave-one-person-out results:
  - A/S: P2 62→78
  - N/M: P1 73→76, P2 74→76
  - K/P: P3 56→57 (61 with the shipped thresholds)
- All rules together on held-out windows: pooled 0.947 → **0.978** (P1 0.995, P2 0.974, P3 0.965). 98 windows fixed, 0 broken. Script: `experiments/alphabet_26_motion_e_v3/pair_rule_eval.py`.
- Tests: pair-rule test added; an old test example (A as an "unruled" letter) switched to Y. Backend 38/38 pass. Trace replay unchanged. REPORT.md updated.

**Decisions and caveats**
- Letters the model calls IDLE_MOVEMENT (~45 held-out windows) were left alone. A steadiness override recovered at most 4 but created 8–14 idle→letter errors out of 1,866.

**Not done / open**
- Live test (backend restart).
- Left over: M→I 4, M→N 4, P→K 4, U→R 3, and a few singles.

## v3 on the Live page, v2 removed (same day)
**What was asked:** use v3 on the live page; remove v2 from the Recognition Lab and keep only the earliest alphabet model and v3.

**What changed**
- `Frontend/src/services/landmarks/liveRecognitionPolicy.ts`: added `LIVE_FINGERSPELLING_MODEL = 'lab-alphabet-motion-e-v3'` and its label.
- `Frontend/src/hooks/useContinuousLiveRecognition.ts`: Live Conversation fingerspelling now uses v3 (it was `lab-alphabet`), with `fingerspelling: true` and the live motion profile, the same as the Lab. `settleConfirmedHold` is dropped.
- `LiveConversationPage.tsx`: the header shows "Alphabet A–Z v3" in Fingerspelling mode.
- `RecognitionLabPage.tsx`: the alphabet options are now "Alphabet A–Z" (earliest, `lab-alphabet`) and v3. The v2 option and constant are gone.
- v2 removed from `message.ts`, `recognitionDiagnostics.ts`, `Backend/app/recognition.py`, `ws/translate.py` and the tests. `SignMotionAlphabetV2Recognizer` was deleted and v3 now extends `SignMotionE74Recognizer` directly. The v2 model files on disk are kept.
- The v3 replay predictor now uses the backend mode.
- Tests: backend `test_diagnostic_recognition` OK; `tsc -b` clean; frontend 403/403 (live fingerspelling test now expects v3).

**Not done / open**
- Not checked in the browser: neither dev server was running (nothing on 5173 or 8000). The backend needs a restart to pick up the changes.
