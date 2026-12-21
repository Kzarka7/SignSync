# SignSync vault workflow

## Project locations

- System vault: `C:/Users/johng/Documents/Softwares/SignSync`
- Dataset vault: `C:/Users/johng/Documents/Softwares/SignSync Dataset`

## Before starting

Read the README and any notes relevant to the task. Use `Project Home.md`
for system work and `Dataset Guide.md` for dataset work. Read both sides
when the task affects both. Consult `scripts/SAMPLE_TRAINING.md` in the
system folder for dataset preparation and training.

## Record substantial work

Before making changes, create one work note for a substantial task, such
as importing a dataset batch, retraining, changing the active model, or
implementing NLP. Use a dated title. Record the goal, the relevant files
or versions, and how you plan to verify the work.

Keep dataset and retraining notes in the dataset vault. Keep app and NLP
notes in the system vault. For work that spans both, use one note in the
vault that owns the main task and link to it from both landing notes.

Reuse the same note when continuing the task in a later turn or chat.
Update it at meaningful milestones and when the task is finished or
handed off. Record what changed, what was verified, links to the results,
and any blocker or next action.

For retraining, record the baseline, candidate version, evaluation link,
and the decision about using the candidate in the app. If the active
model changes, record the previous model and how to restore it.

Link the work note from `Project Home.md` or `Dataset Guide.md` as
appropriate. Keep reusable setup and workflow details in the READMEs
and detailed training results in the run report.

## Conversation logs

Use `Conversation Log.md` when a past discussion is relevant or when the
user asks to capture a discussion. Quick questions and minor edits do
not need a work note. Keep credentials and secret values out of all notes
and logs. If a vault is unavailable, continue with the context you have
and tell the user which vault you could not access.

# Standing rules (copied from ../AGENTS.md)
Paths below are relative to C:/Users/johng/Documents/Softwares (the parent folder): `SignSync/...` means this repo.
Ported from CLAUDE.md and Claude Code memories on 2026-12-21. CLAUDE.md is still here for reference.

## graphify
This project has a knowledge graph at `graphify-out/`.
- When `graphify-out/graph.json` exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships, `graphify explain "<concept>"` for concepts, `graphify section "<heading>"` for Markdown sections.
- If `graphify-out/wiki/index.md` exists, use it for broad navigation.
- Read `graphify-out/GRAPH_REPORT.md` only for broad architecture review.
- After modifying code, run `graphify update .` (AST-only, free). If `graphify-out/.rebuild.lock` exists, skip it and say so.
- A large diff to `graphify-out/graph.json` is expected; don't flag it.

## Session summaries (Obsidian)
Write-only log; don't read these for context.
- At the end of a session that changed files or ran commands, write `SignSync/Session Summaries/YYYY-MM-DD <short topic>.md`. Same-day same-topic: append.
- Format: `# <topic>`, then **What was asked**, **What changed** (files, commands, outputs, paths), **Decisions and caveats**, **Not done / open**. Under ~40 lines, only what was done and verified. Use `[[wikilinks]]` like `[[Project Home]]` when one applies. No secrets or personal data.

## Dev servers
Never start the frontend or backend dev servers. The user runs them in VS Code. Use their localhost URLs; ask if one seems down.

## Lanes (parallel work)
Lanes and owners are under **Current lanes** in `SignSync/Project Home.md`; update your lane line when you start and finish. Don't edit another lane's files; say so instead.
- **App code** (`SignSync/Backend`, `SignSync/Frontend`, `SignSync/scripts`): work on a branch, commit there, merge into `NF` when done and tests pass. Dev servers serve the main `SignSync/` folder, so branch changes show only after merge; verify with tests first.
- **Dataset / training** (`SignSync Dataset/`, not in git): each run in its own new folder under `experiments/` and `models/candidates/`; never edit another run's folder. Run long training/eval in the background with a log.
- **Blender avatar** (`SignSync/blender/`, Blender MCP): one session at a time. Prefer headless batch bakes (`blender -b ... --python ...`).
- **Paper / docs** (Word files, `SignSync/docs/`): .docx read-only unless asked; figures go in `SignSync/docs/paper-figures/`.

## Standing rules (from the owner)
- **Mannequin: no facial features.** Never model eyes, nose, lips or ears. The head is only the planar shape (crown, forehead, temples, cheekbones, jaw, chin).
- **No save prompts** for `Mannequin Design Blender/1.blend`; keep iterating (still make a backup .blend copy before changing meshes).
- **Sign animation is active work** (since 2026-12-03). Avatar body: `Mannequin Design Blender/2.blend` (armature `Bones`, mesh `UE_Mannequin`), driven by `SignSync/blender/retarget_landmarks.py`. Proposing sign-motion next steps is fine.
- **Sign fix review rules:** check every sign from front AND side; tucked fingers stay curled the whole sign and never pass through the palm or each other; hands never pass through the other hand or the body (contact = surfaces touching); where a note says "don't change the motion", change only handshape or placement. Work list: `SignSync/blender/SIGN_FIXES.md` (+ Notes in `blender/renders/retarget/approval/APPROVAL_LIST.md`). Never mark a sign done without the side view.
- **Raw leftovers are intentional:** takes in `SignSync Dataset/raw/` missing from `samples/` are deliberate. Never extract them; `samples/` is authoritative.
- **UI work uses three skills:** for any SignSync UI/UX change, load and follow impeccable, ui-ux-pro-max and emil-design-eng before editing.
- **Live page hands-off:** don't edit `LiveConversationPage.tsx` or `components/live/*` during UI/UX phases; warn if a shared change would affect Live. Exceptions already made: Live uses joint v3 All only (rollback: `LIVE_MODEL_PROFILE = 'legacy'` in liveRecognitionPolicy.ts); app-wide features like the touch keyboard include Live.
- **Web on PC:** no PWA/installable work. Responsive for PC sizes first (1024x768, 1280/1366 incl. 125-150% scaling, 1920, 2560). Avatar in the web app stays a placeholder behind the render-service interface (real GLB player `blender/export/signsync_avatar.glb` deferred).
- **Developer mode** (Settings) hides Recognition Lab and Dataset Collector; remind the owner to turn it on for Lab work.

## Project facts
- **Capstone scope (paper):** 100 signs (motion E model, `experiments/samples_100_signs_motion_e_v1`), A-Z alphabet (`alphabet_26_j460_v2_seed43`), 12 pronouns (IX-1/2/3, POSS-1/2/3 + plurals), avatar signing (speech-to-sign). Write for this scope but flag what isn't done so the paper claims nothing that doesn't exist.
- **Signers:** P1 = owner, P2 = Joem, P3 = Almari, P4 = 105 FSL reference clips (every `.MOV`, batch `source-105-fsl-signs`). manifest `participant_0k` = Pk. Default source rule: WEBM = P1, `WIN_*.mp4` = P3, MOV = P4, but there are exceptions:
  - Alphabet: 2560x1440 `<L>-#.mp4` = P2, except the J `J- (n).mp4` batch = P3 and Z `WIN_` batch = P2.
  - Live alphabet: 2026-12-05 17-18h = P1; 19-20h = P2 (except J 20-49, Z 20-52 = P1); 2026-12-06 = P3. Tagged `-pN-live`.
  - 2026-11-27_00-0x live ZIPs = P2; 2026-11-26_23-xx TUESDAY/THURSDAY = P1; `capture-date-*` 43-sign batches = P3 except WEBM = P1.
  - IX/POSS plural re-records 2026-12-08: three batches in time order = P1, P2, P3.
  - The H upload `h-20x 2026-12-06_18-18-51` and the 2026-11 IX/POSS batches have no signer yet.
  - Ask about any batch not covered; never infer signers from filenames alone.
