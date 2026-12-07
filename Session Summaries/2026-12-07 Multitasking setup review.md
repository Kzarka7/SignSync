# Multitasking setup review

**What was asked**
Read the notes and the system, and say what to change so several pieces of work can run at the same time.

**What changed**
- No project files changed (this note only). Read-only review of `Project Home.md`, `AGENTS.md`, `CLAUDE.md`, README, recent Session Summaries, `.claude/settings.json` (root and SignSync), `.claude/launch.json`, `.mcp.json`, `sync-graph-obsidian.ps1`, git state and the app's Code settings.

**Findings**
- One git checkout for all code work: 14 uncommitted files on `NF` (alphabet v3 + sign-to-speech), 3 old stashes, 2 prunable worktrees (`.codex/worktrees/4461`, a Temp collector worktree).
- Sessions open at `Softwares/` (not a git repo), so the app can't give them their own worktree. `SignSync/` is the repo.
- Blender is one instance behind one MCP connection; full re-bakes take 60–170 min and block it. The bake work runs in an unsaved autosave/recovered file.
- `SignSync Dataset/` is not under git. New experiments already go in their own folders, which keeps runs apart.
- Every session runs `graphify update .` and the Stop hook re-exports to both vaults (up to ~168 s). `graphify-out/.rebuild.lock` dated 2026-12-07 17:00. There is also a second `SignSync/graphify-out/`. Graph load failed once on 12-05.
- Several notes end with "needs a backend restart", so the VS Code backend may not run with `--reload`.
- `AGENTS.md` (both vaults) still points at the old OneDrive paths.

**Recommendations given in chat**
Work lanes (app code, dataset/training, Blender avatar, paper/docs) with one owner each; commit or park the current `NF` changes first; open code sessions in `SignSync/` with worktrees; one Blender session at a time and headless bakes; long training as background jobs; one place that runs graph updates; a lanes board in Project Home.

**Not done / open**
- None of the setup is done yet; waiting for the owner's go-ahead.

Related: [[Project Home]]

## Setup done (same day)
**What was asked:** set up the recommended commit, worktree cleanup, rules and lanes board.

**What changed**
- Tests before committing: backend `test_diagnostic_recognition` 37/37 OK (`.venv-gru`), `tsc -b` clean, frontend 403/403.
- Commits on `NF` (pushed to origin/NF, `8ab1108..e806606`): `41c0e39` alphabet v3 + sign-to-speech; `6cbcb5a` Blender retarget scripts, avatar GLB (11 MB), approval list, paper figures; `cd38717` session summaries + Graph Report. Working tree clean.
- `.gitignore`: ignores `blender/renders/**/*.png` and `*.mp4` (about 130 MB, regenerable). `APPROVAL_LIST.md` is tracked.
- `git worktree prune`: removed the 2 stale worktree records.
- "Working in parallel" section added to `Softwares/CLAUDE.md` and `SignSync/CLAUDE.md` (lanes, worktrees for app code, one Blender session, background jobs, graph lock).
- [[Project Home]]: new **Current lanes** table.
- `AGENTS.md` (both vaults): OneDrive paths changed to `C:/Users/johng/Documents/Softwares/...`.

**Not done / open**
- 3 old stashes on `NF`/`testing` left alone.
- VS Code backend `--reload` not checked (VS Code config is outside these folders).
- Sidebar groups and taskbar flashing not set.

## Sidebar sections and taskbar flashing (same day)
- Code tab sidebar: created sections App code, Dataset & training, Blender avatar, Paper & docs, Setup & admin; filed the 41 existing sessions by topic (7 / 13 / 12 / 4 / 5).
- Setting "Draw attention on notifications" turned on (taskbar button flashes when a session needs you or finishes while the app is in the background).
