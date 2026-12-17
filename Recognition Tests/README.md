# Recognition tests: how to score a recording

Part of [[2026-12-17 Sign Recognition Improvement Plan]]. This works without Claude.

## 1. Record
Follow [[Recognition Tests/test-list-v1]]. Save the Lab exports in `Downloads/Recognition Tests/<date>/`.

## 2. Write a manifest (what you meant to sign)
Copy `Frontend/scripts/recognition-tests/baseline-2026-12.json` and change the groups. Each group is one or more exports and what was signed in them:

```json
{ "root": "C:/Users/johng/Downloads/Recognition Tests/2026-12-18",
  "groups": [
    { "name": "Run B with pauses", "signer": "P1", "kind": "sentences", "style": "pauses",
      "intended": "GOOD_MORNING HOW CAN IX-1 HELP IX-2 | IX-1 NEED HELP",
      "files": ["B signsync-camera-diagnostics-2026-12-18T10-00-00-000Z.json"] },
    { "name": "Run A single signs", "signer": "P1", "kind": "drill",
      "intended": { "list": ["KNOW", "SICK", "THANK_YOU"], "repeat": 3 },
      "files": ["A signsync-camera-diagnostics-2026-12-18T09-50-00-000Z.json"] } ] }
```

- **`intended`:** signs separated by spaces, sentences by `|`. A drill is `{ "list": [...], "repeat": n }`; `"letters"`, `"ixposs"` and `"signs"` are the full lists.
- **`style`:** `"pauses"` or `"fluent"`. Sentences are reported separately for each.
- **`signer`:** P1 (you), P2 Joem, P3 Almari or P4 reference. It picks the held-out model for the new-signer board.

## 3. Score
From `SignSync/Frontend` (the dev servers can stay as they are; this doesn't use them):

```powershell
node --max-old-space-size=12288 scripts\scoreRecognition.cjs scripts\recognition-tests\<manifest>.json --markdown result.md
```

- **Settings:** the defaults (90% / 50 ms). Use `--settings export` for each recording's own settings, or e.g. `--settings 85/150` for another.
- **Faster re-runs:** add `--cache score-cache.json`.
- **Time:** about 10–20 minutes for the full baseline on this laptop (CPU).

## 4. Read the two boards
- **deployed:** the model Live runs. It has seen your clips in training, so this is how the demo looks *for you*.
- **heldout:** the same recipe trained **without** the signer. This is the closest we have to a new user. A change is good only if this board doesn't get worse.
- **Rows:**
  - **correct:** signs read right, out of signs meant.
  - **wrong / missed / extra:** what went wrong.
  - **sign error rate:** (wrong + missed + extra) / signs meant, for sentences with pauses and for fluent sentences.
  - **Top confusions:** meant → read, with counts.

## Shortcuts
- **Manifest for runs A–D:** copy `Frontend/scripts/recognition-tests/test-list-v1-template.json`, set `root` to the day's folder and fill in each run's `files` in recording order.
- **Saved readings:** `--cache "C:/Users/johng/Documents/Softwares/SignSync Dataset/experiments/recognition_scoring/score-cache.json"` already holds the baseline recordings, so re-scoring them takes about 2 minutes.
- **Try a rule switched off:** `--options '{"poss3Check":false}'` (others: `letterHoldGate`, `poss1Check`, `handshapeChecks`).
- **Confusion list:** `node scripts/recognition-tests/buildConfusionPairs.cjs <report.json> src/services/nlp/confusablePairs.ts "../Recognition Tests/confusion-pairs.json"` (the report is the scorer's `--out` file). It lists every pair misread 4+ times and whether the sentence decoder knows it; add the missing ones to `confusablePairs.ts`.
- **Earlier results:** `Recognition Tests/results/`.

## Other tools
- **`scripts/replayCameraDiagnostics.cjs`:** one export, with window-by-window detail (`--dump`) and `--variant` to try options. Add `--local` to run without the dev server.
- **`scripts/reportHandPresence.cjs`:** how often the hand is lost at forehead, chest and low height.
