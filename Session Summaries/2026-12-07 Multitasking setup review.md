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
