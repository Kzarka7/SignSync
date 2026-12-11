# Joint v2 Lab modes

**What was asked**
Add a Recognition Lab mode for the joint v2 model (100 signs + 12 IX/POSS + A–Z, 138 outputs, `models/candidates/signs112_alphabet26_motion_e_v2/...joint_v2_all_clips_seed42`) with a Signs/Fingerspelling switch. Lab only: Live and its models unchanged. Started from the Dataset session that trained it.

**What changed**
- Branch `claude/lab-joint-v2-90154a` was reset onto `NF` first (it had been cut from `main`, which lacks the 100-sign models), then commit `c9af568`, fast-forwarded into `NF`.
- `Backend/app/joint_v2_recognition.py` (new): loads and checks the artifact (checksums, metadata, labels, label families, scalers, shapes). It checks that `scripts/sign_motion_cues_features.py` equals `training_source/features.py` byte for byte (line endings aside), and that `scripts/ix_poss_motion.py` equals `training_source/ix_poss_features.py` apart from the module docstring (only its first line differs). Features: E (205) + IX/POSS block (32, zeros when it can't be computed), as `joint_features.make('ec')`. No hand swap.
- Two modes share one loaded model: `lab-joint-v2-signs` scores outputs 0–111 and `lab-joint-v2-letters` scores 112–137. The other family is zeroed, not renormalised, the same as `summarize.py`. Threshold 0.69. The letters mode applies the Alphabet v3 handshape rules (`fingerspelling_handshape.resolve`).
- Registered in `Backend/app/recognition.py` and `Backend/app/ws/translate.py`. Added to the websocket routing test.
- Frontend: `message.ts` mode type; `RecognitionLabPage.tsx` adds two entries, "Joint v2 · Signs / · Fingerspelling (experimental, failed gates)", plus a warning note. The letters mode uses the fingerspelling path, and the signs mode uses the 100 Signs v1 path (motion profile, motion evidence). `recognitionDiagnostics.ts`: continuous sign transitions and PARENTS composing for the signs mode. `composedSigns.ts`: GRANDPARENTS for the signs mode.
- `Backend/tests/test_joint_v2_recognition.py` (new): unit tests for labels, masking and the zero block. Artifact tests (`SIGNSYNC_TEST_ARTIFACTS=1`): a POSS-2 training clip and a B letter clip have features identical to `training_source` `make('ec')`. POSS-2 reads as POSS-2 in Signs mode, B reads as B in Fingerspelling mode, and the top 3 stay inside the family.
- Tests (`.venv-gru`): backend 98 OK (5 skipped); the new artifact tests OK; frontend `npm test` 496/496; `tsc -b` OK. `graphify update .` run in the main checkout.
- [[Project Home]]: updated the App code lane row (lane released).
- Follow-up (owner, via the Dataset session: "yes, add the All mode"): a third mode, `lab-joint-v2-all`, with no family masking. The top label is taken over all 138 outputs, the threshold stays 0.69, and the handshape rules apply only when the top label is a letter. The Lab labels it "Joint v2 · All, unmasked" and its note gives the held-out cross-family errors: 7.8% of letters read as signs, 170/7841 signs read as letters. It uses the Signs path in the frontend. New unit test for the unmasked ranking and threshold; the artifact tests now also run All mode (POSS-2 → POSS-2, B → B). Backend 99 OK, joint v2 tests 8 OK, frontend 496/496, tsc OK.
- Gate wording fixed in code comments and the Lab note: the model **passed 4 of 7 offline gates and failed 3** (signs26, IX/POSS, letters by the model alone). Commit `c9af568` says "failed 4 of 7"; that is wrong, and history was not rewritten.

**Decisions and caveats**
- I used two modes instead of a switch inside one mode, because the Lab already branches per mode for fingerspelling.
- With `SIGNSYNC_TEST_ARTIFACTS=1`, the old v5/P4 artifact tests in `test_recognition.py` fail from a worktree: they look for the dataset at `REPO.parent`. This was already the case before this change.

**Not done / open**
- Not tried in the running app with a camera or video; the backend dev server must reload to pick up the new module.
- The Dataset lane row in [[Project Home]] still says "Lab wiring not started". I left it for that lane.
- `main` has collector-label commits that are not in `NF` (I did not merge them).
