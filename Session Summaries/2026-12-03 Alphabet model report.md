# Alphabet A–Z model report

**What was asked**
- Write down the report for the Alphabet A–Z model and how it was trained. The owner finds it weak at recognizing letters live.
- No updates and no training.

**What changed**
- Nothing was changed. Read-only review of:
  - `SignSync Dataset/models/current/alphabet_26_j460_v2/alphabet_26_j460_v2_seed43/` (REPORT.md, metadata.json, train_alphabet.py, epochs.csv)
  - `processed/image-datasets/alphabet-v2-j460/` (manifests, replacement_receipt.json)
  - `SignSync/Backend/app/alphabet_recognition.py`
  - `SignSync/scripts/ALPHABET_CONTINUITY.md`
  - archived v3/v4 candidate reports in `models/archive/`
- The report was given in chat.

**Findings**
- The live model is `lab-alphabet-j460-v2-seed43`.
  - 24 static letters come from 9,180 single still images imported as `alphabet-v1`. The signer, session and mirroring of these images are unknown.
  - J has 460 webcam sequences and Z has 450.
  - Architecture: GRU 64, Dense 32, 26 outputs.
- Reported test accuracy is 98.4%, but it comes from a random 60/15/25 split. Related images can fall on both sides of the split, and there is no unseen-signer test and no background class.
- Two later candidates were trained on 2026-11-11 and archived, not deployed:
  - v3 replaced B, E, F, L, U, V, W and X images with webcam videos.
  - v4 also replaced M and added E and X clips.

**Not done / open**
- No live alphabet diagnostics were provided, so the per-letter live errors are unknown.
- Nothing was retrained or updated, as the owner asked.
