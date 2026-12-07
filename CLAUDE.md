## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. When the answer is under a Markdown heading, `graphify section "<heading>"` prints that section's text, so the .md need not be opened. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.

## Session summaries (Obsidian)

Write-only log of what each chat did, for the user to browse in Obsidian. Do not read these notes at the start of a session or to gather context; each chat has its own context.

- At the end of a session in which files were changed or commands run, write one note to `Session Summaries/YYYY-MM-DD <short topic>.md` in this vault (the SignSync Obsidian vault). Skip pure Q&A sessions.
- Same-day, same-topic continuation: append to that day's note instead of creating a new one.
- Note format: a `# <topic>` heading, then **What was asked**, **What changed** (files, commands, outputs, with paths), **Decisions and caveats**, **Not done / open**. Keep it under about 40 lines and report only what was actually done and verified.
- Link related vault notes with `[[wikilinks]]` when one clearly applies (for example `[[Project Home]]`).
- Do not put secrets, tokens or personal data in a note.

## Working in parallel (several sessions)

Several sessions may run at once. Each takes one lane and stays in it. The lanes and who has them are listed under **Current lanes** in `SignSync/Project Home.md`; add or update your lane's line when you start and when you finish.

- **App code** (`SignSync/Backend`, `SignSync/Frontend`, `SignSync/scripts`): start the session in the `SignSync/` folder with a worktree, so it gets its own branch. Commit on that branch and merge into `NF` when it's done and the tests pass. The VS Code dev servers serve the main `SignSync/` folder, so a worktree's changes show up in the app only after the merge; check them with tests before that.
- **Dataset / training** (`SignSync Dataset/`, not in git): put each run in its own new folder under `experiments/` and `models/candidates/`; never edit another session's run folder. Start long training or evaluation as a background job that writes a log, and keep working while it runs.
- **Blender avatar** (`SignSync/blender/`, the Blender MCP): only one session uses Blender at a time. If Project Home says another session has Blender, don't call the Blender tools. Run long batch bakes headless (`blender -b ... --python ...`) as a background job where possible, so the open Blender stays free.
- **Paper / docs** (Word files, `SignSync/docs/`): read-only on the .docx files unless asked; figures go in `SignSync/docs/paper-figures/`.
- Don't edit files that belong to another lane. If a task needs another lane's files, say so instead of editing them.
- Graph: if `graphify-out/.rebuild.lock` exists, another session is rebuilding; skip `graphify update .` and say so in the session note.
