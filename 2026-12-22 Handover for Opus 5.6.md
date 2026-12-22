# Handover for Opus 5.6 (2026-12-22)

From now on the owner works with **Claude Opus 5.6**. This note covers where SignSync stands, how the work is organized, and what the new model should improve and fix. Opus 5.5 wrote it from the repository, the vault notes and git on 2026-12-22. Check every claim against the files before you act on it.

## Your mandate from the owner

> Improve everything in our workflow and system to produce better quality output, and fix every problem you can find.

Read this together with the owner's standing preferences in **How the owner works**. The most important is **one plan step per prompt, then ask before continuing**. "Improve everything" does not replace that rule. Build a ranked list of findings, show it to the owner, then fix one item at a time.

## Project folders

| Folder | What it is | In git? |
|---|---|---|
| [Softwares/](../) | Workspace root: root `CLAUDE.md`, `AGENTS.md`, `.mcp.json`, root `graphify-out/` | No |
| [SignSync/](./) | App repository and Obsidian vault (this note). Integration branch **`NF`** | Yes |
| [SignSync/Frontend/](Frontend/) | React + TypeScript app (Live, Recognition Lab, History, Settings, avatar player) | Yes |
| [SignSync/Backend/](Backend/) | FastAPI API, Live WebSocket, sign models, Whisper speech (`speech.py`) | Yes |
| [SignSync/scripts/](scripts/) | Repository scripts (Python unittest) | Yes |
| [SignSync/blender/](blender/) | Mannequin avatar: `signsync_mannequin_stage7.blend`, bake/override scripts, `SIGN_FIXES.md`, `SIGN_FIX_PLAN.md`, `APPROVAL_LIST.md`, `export/` GLB + `clips.json` | Yes (recent changes uncommitted) |
| [SignSync/docs/](docs/) | `paper-figures/` for the capstone paper | Yes |
| [SignSync/Recognition Tests/](<Recognition Tests/>) | Test-run outputs, including `2026-12-21 test run/` | Partly untracked |
| [SignSync/Session Summaries/](<Session Summaries/>) | Write-only per-session log (see CLAUDE.md) | Partly untracked |
| [SignSync Dataset/](<../SignSync Dataset/>) | Second Obsidian vault: `raw/`, `samples/`, `processed/`, `manifests/`, `experiments/`, `models/candidates/`, `documentation/` | **No** |
| [Mannequin Design Blender/](<../Mannequin Design Blender/>) | Earlier mannequin design files | No |
| [Live recognition reseult/](<../Live recognition reseult/>) | Older Live recognition exports | No |

Key notes: [[Project Home]] (lanes table and work notes), [[README]], [[DEPLOYMENT]], [[CHANGELOG]], [[Graph Index]], [[2026-12-17 Live Function Improvement Plan]], [[2026-12-17 Sign Recognition Improvement Plan]], [[2026-12-21 Quality Sweep Plan]], [[2026-12-21 Camera Check Sheet]], [[2026-12-22 Avatar verification]], [[2026-12-22 System verification]]. In the dataset vault, start with its `README.md` and `Dataset Guide.md`.

Instruction files to read first: [root CLAUDE.md](../CLAUDE.md), [SignSync/CLAUDE.md](CLAUDE.md), [AGENTS.md](AGENTS.md), [root AGENTS.md](../AGENTS.md). Saved memory is in `C:\Users\johng\.claude\projects\C--Users-johng-Documents-Softwares\memory\`.

## What SignSync is

SignSync is a Filipino Sign Language (FSL) conversation assistant for a capstone project. It runs as a **web app on a PC**, not a PWA.
- **Live**: camera → MediaPipe landmarks → **joint v3** sign model (100 signs + 12 IX/POSS pronouns + A–Z) → English/Filipino sentences in the conversation. Staff reply by voice (browser speech by default, offline Whisper optional), typing or quick phrases. Replies become queued sign clips on the 3D mannequin avatar. Sessions save to History.
- **Recognition Lab** (Developer mode only): model comparison, replays, diagnostics and exports.
- **Avatar**: Blender-baked GLB with 139 clips (113 signs + A–Z). Number words become digits. Words with no sign are fingerspelled.
- **Paper scope**: 100 signs + A–Z + 12 pronouns + avatar.

## Current state (verified 2026-12-22)

- **Git**: the main checkout `SignSync/` is on **`app/live-filipino-negation-check`**, not `NF`. HEAD `05cdea4` (avatar idle breathing). Uncommitted edits: `Frontend/src/services/nlp/morphology.ts`, `Frontend/tests/signGlosses.test.cjs`, `CHANGELOG.md`, `Project Home.md`, and one session summary. That work belongs to an active App code session. Don't commit or discard it without the owner.
- **Tests (last recorded green)**: 763 frontend tests + build on `05cdea4`. The backend had 147 OK at `0475abb`.
- **Models**: joint v3 All is live. Joint v2 and v4/v4b candidates failed their gates and stay out of Live. See the dataset vault `experiments/*/REPORT.md`.
- **Avatar**: three revised clips (YESTERDAY, NOT_FINE, AGAIN; candidate v3 in `blender/renders/review_2026-12-22/v3/final/`) are waiting for owner review **before export**. Production GLB unchanged.
- **Graph**: `Softwares/graphify-out/.rebuild.lock` exists, so another session is rebuilding or a stale lock remains. Hooks report the graph as stale.

## Open work (from the plans)

**Live plan, remaining steps (all need the owner's hardware or people):**
1. Verify Live at the desk (Camera Check Sheet Part 1, re-record A1 R4/R5).
2. Outdoor and deployment PC performance (C1/C2/C5, Whisper on GPU, A2 small vs medium).
3. Fluent Filipino review of the D5 drafts (11 sign→sentence, 10 speech→sign).
4. Continuous recognition, phase 3.1 of the Recognition plan, on the new R4/R5 exports.
5. Long-session reliability check (Quality Sweep task 19).

**Quality sweep not started:** task 16 (left-handed mirrored replay check) and task 19 (long session). Avatar tasks 7–13 were handed to the avatar lane. The Task 21/22 cleanup lists wait for the owner.

**Avatar:** owner review of the three v3 clips, then export and sync into the app. Owner review of the 95 changed signs and the A–Z sheets is still listed as pending in `APPROVAL_LIST.md`. 10 finger acceleration spikes (HOW, WANT, GO, …) were noted earlier.

## Problems found while writing this (start here)

Ranked. Each item needs the owner's yes before any change that deletes, merges or commits.

1. **Main checkout not on `NF`.** The VS Code dev servers serve `SignSync/`, so the app the owner sees runs a feature branch plus uncommitted edits. Find which session owns `app/live-filipino-negation-check`, finish or stash its work, merge it, and return the main checkout to `NF`.
2. **About 60 git worktrees** (`SignSync/.claude/worktrees/*` and `Softwares/.wt-live-*`), mostly merged already. The 2026-12-21 sweep estimated about 4.5 GB for 47 of them. Show the owner the Quality Sweep Task 22 list for removal. The owner runs it or approves it.
3. **Stale branches:** `claude/compare-landmarks-100-b4318c` is not merged into `NF`. `main` lags far behind `NF`. Ask whether to merge, archive or delete them.
4. **Many plan notes are untracked** in git (2026-12-08 … 2026-12-22 plans, sheets, test runs, session summaries). Ask whether vault notes belong in the repository. If they do, commit them in one docs commit.
5. **Clutter in the workspace root:** `build2.log`, `wt-build.log`, `wt-test.log`, `tmp-p2test.log`, `scratch-d6.txt`, `t1.cjs`, `t2.cjs`. List them for the owner to delete. Don't delete them yourself.
6. **graphify lock** at `Softwares/graphify-out/.rebuild.lock`. Check whether a rebuild is running. If none is, report the stale lock to the owner, then run `graphify update .`.
7. **The Project Home lanes table is unreadable.** The App code and Blender cells hold weeks of run-on history. Propose moving that history into `CHANGELOG.md` and the session summaries, and keep one current line per lane.
8. **`2026-12-22 System verification.md` is a two-line stub.** Its session should fill it with results, or this note should say what was checked.
9. **Avatar export pipeline:** `blender/` changes and the last exports are uncommitted. After owner review, commit the `blender/` state together with the export so the GLB in the app matches a commit.
10. **Workflow quality ideas to propose (one at a time):** one script that runs all four test suites (frontend, `tsc -b`, backend pytest, scripts unittest) and writes a dated report; a pre-merge checklist in `AGENTS.md`; a regular worktree clean-up step after each merge; and one fixed "current state" section in Project Home replacing ad-hoc status cells.

## How the work is organized (rules to keep)

- **Lanes:** App code (worktree branch → merge into `NF` after tests pass), Dataset/training (new folder per run, never edit another run, long jobs in the background with a log), Blender (one session at a time, headless bakes where possible), Paper/docs (`.docx` read-only unless asked). Record your lane in [[Project Home]] when you start and when you finish.
- **Session layers:** at most three levels (grandparent → parent → child). Context hand-off = sibling.
- **Context check:** at the start of every turn, check context usage. At 30% or more, ask "Create new session?" before answering.
- **Dev servers:** never start them. The owner runs them in VS Code.
- **graphify first** for code questions (`graphify query/explain/path/section`). Run `graphify update .` after code changes unless the lock exists.
- **Session summary:** write one note to `Session Summaries/YYYY-MM-DD <topic>.md` after any session that changed files.

## How the owner works (saved preferences)

- **Ask before the next step:** do one plan step per prompt, then ask whether to proceed.
- **No day or duration estimates** in plans. Give the order and done-checks.
- **UI work** uses three skills together: impeccable + ui-ux-pro-max + emil-design-eng.
- **Live page hands-off** during UI/UX phases. Suggest changes only after all phases.
- **Mannequin:** no facial features (planar head only). Sign fixes need front + side checks, and tucked fingers must never pass through the hand (`blender/SIGN_FIXES.md`). Don't ask to save `1.blend`.
- **Dataset:** never extract unused raw takes into `samples/`. Participants: P1 owner, P2 Joem, P3 Almari, P4 = 105-sign reference video.
- **Deployment:** web on a PC, responsive for PC screens.
- **Approvals:** merges, deletions, commits of other lanes' work, and sending anything outside need the owner's yes.

## Suggested first session for Opus 5.6

1. Read this note, both `CLAUDE.md` files, [[Project Home]] and the memory folder.
2. Run `git status`, `git worktree list` and `git branch --no-merged NF` in `SignSync/`, then check that problems 1–6 still hold.
3. Run the four test suites on `NF` (in a worktree, without touching the main checkout) and save the outputs under `Recognition Tests/`.
4. Show the owner the ranked findings and ask which item to fix first.
