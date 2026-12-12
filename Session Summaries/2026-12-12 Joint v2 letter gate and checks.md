# Joint v2 letter gate and checks

**What was asked**
From the Dataset session (the owner chose "Letter hold gate + checks"), based on `SignSync Dataset/experiments/signs112_alphabet26_motion_e_v2/LIVE_DIAGNOSIS.md`. All three items are for the joint v2 Lab modes only; Live is unchanged. Follows [[2026-12-10 Joint v2 Lab modes]].
1. A letter hold gate in All mode.
2. Port the 100-sign path's motion checks.
3. No second sign from the same segment while the hand withdraws.

**What changed**
- `Frontend/src/services/landmarks/jointV2Gates.ts` (new):
  - `applyLetterHoldGate`: a letter label (J and Z exempt) needs a steady end hold, using the steady-number rule unchanged (`holdMotion` over `steadyMs` 300, `steadyTravel` .07). If the hand is moving at the end, the best sign replaces the letter, at the sign's own score. If the hold can't be measured, the result is `awaiting_steady_letter`. If the hand is held still with a sign on top and a letter at ≥ `pairMinScore`, the letter is taken. Numbers are untouched.
  - `withdrawalDrop` / `isWithdrawing`: the wrist ends ≥ .15 below its highest point (the segmenter's withdrawal-evidence drop).
  - `jointV2SessionOptions`: the single place the Lab sets joint options.
- `recognitionDiagnostics.ts`: options `letterHoldGate` and `noReemitWhileWithdrawing`. Rows record `letterHold` and `withdrawalDrop`; the reason is `withdrawal_reemit_suppressed`. The report records `letterHoldSettings` and `withdrawalSettings`.
- `RecognitionLabPage.tsx`: uses `jointV2SessionOptions`. The All note now asks the signer to hold each letter still.
- `message.ts`: `familyBest` added to the prediction type.
- Backend `joint_v2_recognition.py`: All mode returns `familyBest`, the best sign and the best letter, each with its own score.
- Tests:
  - `Frontend/tests/jointV2Gates.test.cjs` (11): held L → L; moving L → LEFT; J/Z exempt; unmeasured hold → wait; the ported FIVE/WAVE_GREETING check in a session; the no-re-emit rule with a sideways control and the 100-sign control.
  - Backend test for `familyBest`.
  - `recognitionLabComparison.test.cjs` now loads `jointV2Gates`.
- Results: backend 99 OK plus 8 joint v2 tests with the real model, frontend 518/518, tsc OK.

**Offline replay** (owner's 12-10 All runs; real `createDiagnosticSession` + real joint v2 recognizer; the "before" replay reproduced the logged transcript exactly)
- Sign runs:
  - Fixed: L×4 → LEFT (LEFT 1→2 of 5, no L), M → MONDAY (5/5).
  - Removed wrong outputs: B (FOUR), R (RIGHT), SUNDAY (SAD), SIGN (GO), plus a GO and a HOW repeat.
  - Lost correct follow-ons: HELP after WHICH, MAYBE after WHERE, ONE after WHAT.
- Letter runs: DOWN removed, but 8 of 130 correct letters lost (B, C, I, Q, T, W×3). Their holds never gave two steady windows.
- Not fixed: R→UP, S→SATURDAY, H→THURSDAY, W→SIX. The model puts < .1 on the letter there.

**Decisions and caveats**
- Item 2 was already in place for joint Signs/All: all 10 runs had `signMotionSettings` profile `motion-e`, and every FIVE/WAVE_GREETING row had `signMotion`. That FIVE was emitted during POSS-2/3 because the open hand passed the steady-hold rule.
- On the LEFT-type windows the model gives the best sign only .000–.013. "Signs mode gets them right" holds for the argmax only. A swapped sign keeps its own score, so it is rarely accepted.
- A variant that blocked instead of swapping gave identical transcripts.

**Not done / open**
- Owner choice: keep the gate as is (8/130 letters lost), loosen it (e.g. one steady window), or move to the router or a joint v3 retrain (LIVE_DIAGNOSIS fix 3).
- The withdrawal rule misses NEED→IX-2 and FIVE→POSS-3, where the hand is held still.
- Not tried live with a camera.
