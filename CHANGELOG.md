# Changelog

The version lives in `Frontend/package.json`. The sidebar and the API (`/docs`) show the same number. Each release gets a git tag `vX.Y.Z`.

## Unreleased

### Fixed
- **`npm run dev` stopped both servers when the backend reloaded.** uvicorn's reload on Windows sends Ctrl+C to the whole console, which also ended Vite; and it watched the whole SignSync folder, so an edit in `blender/` triggered it. The dev script now reloads with watchfiles, watching only `Backend/`. The release (`npm start`) is unchanged.

## 0.3.2 — 2026-12-08

### Added
- **Live test run** (Developer mode, `/live-test`, Phase 5 Stage 1): the signer follows a script (100 signs, A–Z and names, short sentences, not signing), and each Live caption is scored against what was asked. It reports exact-match rate, first-caption rate, error rate (substitutions + deletions + insertions), time to caption and false captions per minute, plus mix-ups. Runs can be compared and exported as JSON or CSV. See [[2026-12-08 Live Test Run]].

### Fixed
- **Live dropped composed signs.** FATHER then MOTHER showed only FATHER: PARENTS (and GRANDPARENTS) and the second sign were lost, because the composed sign replaces the previous entry rather than adding one. Live now shows PARENTS in place of FATHER, and speaks it if FATHER hadn't been spoken yet. "Try it" on PARENTS and GRANDPARENTS can now pass.

## 0.3.1 — 2026-12-08

Database care. The database stays SQLite, which suits one PC: nothing to install, and one file to back up.

### Added
- **Automatic backups** of the database: daily at start-up, before a database upgrade, and before a restore. Each is kept for 14 days. You can also make and restore backups by hand with `python -m app.backup create|list|restore` (see [DEPLOYMENT.md](DEPLOYMENT.md#backups)).
- **Database versions:** the file records its schema version, and upgrades run in order after a backup. An older SignSync refuses a newer database instead of damaging it.
- **Deletion records:** a deleted session or correction can no longer be uploaded again by another browser that still has it. The server answers 410 and that browser drops its copy. A correction made again later is still accepted.
- Encryption guidance for the PC (Windows device encryption or BitLocker) in [DEPLOYMENT.md](DEPLOYMENT.md#encryption).

### Changed
- **Delete my data** now also deletes the database backups. The Privacy page shows the backup count, says how long backups are kept, and states that SignSync relies on Windows disk encryption.

### Fixed
- History sync could re-upload a session deleted on the server while it was still in another browser.

## 0.3.0 — 2026-12-08

The first version meant to run on a PC for real users. The usability test with Deaf users and staff ([[2026-12-08 Usability Test Kit]]) is still to come.

### Added
- **Run on a PC:** `npm start` builds the app and runs it as one program at `http://127.0.0.1:8000`. The backend serves the page, the API and recognition together. See [DEPLOYMENT.md](DEPLOYMENT.md).
- **Privacy and your data** page (Settings → Privacy and your data, `/privacy`):
  - what is kept and where, with counts in the browser and on the server;
  - what is never kept (camera video, microphone audio);
  - which outside services are used (browser speech recognition, online voices, Google Fonts);
  - **Download my data** (JSON);
  - **Delete conversation history and corrections**, from the browser and the server's database file (`DELETE /api/data`);
  - **Reset settings and learning progress**.
- Speech to sign: spoken messages and quick phrases play as a sign sequence (placeholder cards; the 3D avatar comes later).
- **Learn signs** page with categories, search and "Try it" practice with the live models.
- **Session Setup camera check** (framing, hands, light, distance).
- Print or save a session transcript as PDF from Summary and History.
- Filipino interface (draft translation, waiting for review by a fluent speaker).
- History and sign corrections saved in SQLite on the server, with offline-safe sync from the browser.
- Sign corrections in Live: the pencil button on a recognized sign; the list is in Settings → Sign corrections.
- Developer mode, which hides the Recognition Lab and Dataset Collector unless it is on.
- Display settings: high contrast and large text.

### Changed
- **Accessibility:**
  - text colors darkened to meet WCAG AA contrast (4.5:1);
  - a "Skip to main content" link;
  - one main landmark and labelled navigation;
  - each page sets its browser tab title, and keyboard focus moves to the page content on navigation;
  - always-visible keyboard focus outlines;
  - "reduce motion" is respected;
  - the conversation is announced to screen readers as it arrives;
  - delete dialogs keep focus inside them and close with Escape.
- Spoken messages show the browser's measured speech confidence instead of fixed 98/97% scores.
- Live shows plain-language errors with **Try again**, and the recognition server's status.
- The dashboard uses real session data and phrases, with no sample data.
- Layout adapts to PC screens from 1024 px up: the sidebar collapses to icons below 1100 px.

### Known limitations
- The camera check, Try it, the stacked Live layout and the Live error messages have not been tried with a real camera yet.
- History sync assumed one browser: a session deleted on the server but still in another browser was uploaded again (fixed in 0.3.1).
- Sessions saved before this version keep the old fixed speech scores.
- The interface fonts load from Google Fonts when online; offline, the browser's default fonts are used.

## 0.2.1 and earlier

Recognition Lab, Dataset Collector, the live recognition models and the first Live Conversation flow. See the git history before `2764537`.
