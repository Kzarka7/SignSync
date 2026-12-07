# Sort new sign batches

**What was asked**
Check the 4 Drive ZIPs in `SignSync Dataset/raw/` against the 26 new signs, then move their extracted batches into `raw/processed-samples/` by sign.

**What changed**
- The 26 new signs come from the Collector labels in `Frontend/src/services/dataset/signLabelSearch.ts` (113 → 139 labels).
- The ZIPs cover 24 of the 26 signs. SIGN and NUMBER are missing.
- Moved 47 batch ZIPs from the extracted `DIRECTIONS-…` and `drive-download-…` folders into `processed-samples/<CATEGORY>/<SIGN>/`. No filename clashed with an existing file.
- BOY had 1 batch ZIP plus 20 loose take JSONs. The JSONs went to `PEOPLE AND FAMILY/BOY/BOY-loose-20-samples/`.
- Batch ZIPs per sign now:
  - 4: KNOW, DONT_KNOW, HARD_OF_HEARING
  - 2: BOY (plus the loose folder)
  - 1: SIGN, NUMBER
  - 3: every other new sign

- Later, the 20 loose BOY JSONs were zipped as `signsync-dataset-boy-20x-2026-11-30_17-45-39-samples.zip` (20 entries checked) and the loose folder was removed. BOY now has 3 batch ZIPs.
- The timestamp is the takes' `exportedAt` (09:45:39Z) in UTC+8, the same offset the existing ZIP names use.

**Decisions and caveats**
- The original 4 Drive ZIPs in `raw/` are unchanged. The extracted folders are now empty.
- The loose BOY JSONs were not zipped into the usual batch format.

- 2026-12-02: the user added 2 SIGN batches (11-30_00-19-12, 11-30_19-02-29) and 2 NUMBER batches (11-30_01-30-07, 12-02_02-10-23). Checked: each has 20 JSONs, all labeled correctly. All 26 new signs now have at least 3 batches.

**Not done / open**
- Delete the empty extracted folders, if wanted.
