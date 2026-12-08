# Live test run (Phase 5, Stage 1)

A Developer-mode page that measures Live recognition end to end, for the baseline and for every later change (the joint model, pronouns, auto mode). See [[Project Home]].

**Open it:** Settings → Developer mode on → sidebar **Live test run** (`/live-test`).

## What it does

The signer follows a script, one prompt at a time. Recognition runs through the same hook, models and settings as Live Conversation, and every caption is scored against what was asked.

| Script | Items | Mode |
|---|---|---|
| 100 signs | each Live sign once, shuffled (seed saved with the run) | Signs |
| Alphabet A–Z and names | 26 letters (shuffled), then ANA, JUAN, MARIA, PEDRO, LUZ, ROSA | Fingerspelling |
| Short sentences | 13 two-to-three-sign sentences, plus PARENTS and GRANDPARENTS (composed signs) | Signs |
| Not signing | four 20-second stretches of ordinary movement; every caption is a false one | Signs |

Pronouns are not in a script yet, because Live doesn't recognize them (Stage 3).

## Controls

- **Enter:** next item.
- **R:** redo (clears the item, for a false start).
- **S:** skip (the signer doesn't know the sign; the item is left out of the scores).
- **Pause**, and **Finish now** (the items not reached are left out of the scores).
- **Auto-advance** (on by default): moves on 0.9 s after the captions are exactly right.
- Space and Esc start and stop recognition, as in Live.

## Scores

| Score | What it measures |
|---|---|
| **Exactly right** | the item's captions were exactly what was asked |
| **First caption right** | for single signs and letters, the first caption was the right one |
| **Error rate** | (wrong + missed + extra) ÷ signs asked, as in word error rate |
| **Time to caption** | from the prompt to the caption that completed the item, so it includes the signer reading and signing; median and 90th percentile |
| **False captions per minute** | captions during the "Not signing" script |

The results page also shows the most common mix-ups and a table of every item. **Compare with an earlier run** lists the change in each score, and which signs became right or wrong. The earlier run can be a saved run or a JSON file from another PC.

Each run saves:
- the model name, the recognition settings (Settings → Recognition), the app version and the shuffle seed;
- the signer code (use P-codes, not names) and notes.

The browser keeps the newest 50 runs. **Download JSON/CSV to keep a run**: browser storage isn't a backup.

## Recording the baseline

1. Settings → Recognition: leave the defaults, or note what you changed.
2. Same room, lighting and camera position for every run you plan to compare.
3. Run all four scripts with the current models: 100 Signs v1 and Alphabet A–Z v3. Download each run as JSON and CSV.
4. P1–P3 are in the training data, so their results look better than reality. For the paper, add at least one signer who isn't, and report the two groups separately.
