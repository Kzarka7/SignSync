# Research paper methodology review

**What was asked**
Read the capstone paper draft (`Downloads/Research Paper.docx`), compare it with the real SignSync system, and say what to revise, especially Chapter 3 (Methodology).

**What changed**
- No project files changed. Paper text was extracted to the session scratchpad for reading.
- Checked: SignSync README, Backend README, Dataset README, `experiments/samples_43_signs_motion_v1/REPORT.md`, motion E model `metadata.json` / `labels.json`, `liveRecognitionPolicy.ts`, `recognitionSettings.ts`, `visionRuntime.ts`, `speechRecognitionService.ts`, `avatarRenderService.ts`, Frontend `package.json`, Backend requirements.

**Main mismatches found in the draft**
- Says classification runs in the browser and is hosted on Vercel; really the browser extracts MediaPipe hand + pose landmarks and sends them over WebSocket to a FastAPI + TensorFlow backend.
- Says 30-frame window, 70/15/15 split, rest/idle class; really 40-step × 205-feature input, bidirectional GRU, grouped 4-fold held-out-signer/batch evaluation, 43 outputs with IDLE decided by a no-hands rule.
- Says speech synthesis and avatar playback work; no `speechSynthesis` in the code, and the avatar render service is a stub.
- Says FSL users recorded the data; P1–P3 are the researchers and P4 is the FSL-105 reference clips (needs citation).

**Decisions and caveats**
- Recommendations given in chat only; nothing written into the .docx.

**Not done / open**
- Source of `source-transactional` clips not identified.
- Team still has to fill participant counts, dates, location, test device.

**Follow-up: page references**
- Opened a copy of the .docx read-only through Word COM (49 pages) and recorded the page of each paragraph (scratchpad `pages.txt`). Rewrote the correction list with page numbers (Word's page X of 49, counted from the title page).

**Follow-up: page-by-page walkthrough**
- Started going through the paper top to bottom. Part 1 covers the front matter and Chapter 1 (pp. 1–13), with replacement wording given in chat. Wording about speech output and the avatar waits on the team's decision whether to build them before the defense.

**Follow-up: target scope**
- Owner: the paper should present 100 signs + A–Z alphabet + 12 pronouns (IX/POSS) + avatar signing, all due next week. Checked the latest notes: 100-sign training was on fold 3 of 4 (`experiments/samples_100_signs_motion_e_v1/logs/folds_v1.log`), the alphabet model reports 98.41% test accuracy, and the IX/POSS samples are in `samples/`. The Blender arm and mannequin have no rig yet.
- Rewrote the Chapter 1 fixes for the target scope in chat.

**Follow-up: offline deployment**
- Checked what needs the internet: MediaPipe WASM and models already load from `Frontend/public/vision/0.10.35` (local). Remaining online pieces: Web Speech API recognition (audio goes to the browser vendor) and Google Fonts in `Frontend/index.html`. The backend does not serve the built frontend yet.
- Recommended a single-laptop localhost deployment (FastAPI serves `dist/` + WebSocket + models, launcher opens Chrome) with offline speech recognition on the backend (Vosk or faster-whisper). Nothing implemented.

**Follow-up: offline deployment question**
- Checked what needs the internet. MediaPipe WASM and `.task` models are self-hosted (`Frontend/public/vision/0.10.35`), and the backend models are local files. Only Google Fonts (`Frontend/index.html`) and the Web Speech API (speech-to-text) need a connection. No live offline test was run.
- Recommended a single-laptop local deployment (FastAPI serves the built frontend at localhost), self-hosted fonts, and an offline speech-to-text engine. Nothing implemented.

**Follow-up: system definition from project files**
- Owner: final app has 5 pages (no Dataset Collector or Recognition Lab), conversation types will be removed, deployment is localhost only, and sign-to-speech will use the speaker. The paper must be revised from project files, not from the draft.
- Wrote revised architecture, deployment, storage plan (SQLite in the backend) and data/training text in chat. Facts used: 100-sign plan (3,806 + 2,142 + 1,621 clips, 153 REST/IDLE for evaluation only), alphabet report (98.41%, 10,090 samples), IX/POSS samples (60 per sign × 12).
- Open: 100-sign fold 3 still training; alphabet image source and pronoun model results not documented.

**Follow-up: Chapter 1 revision list (final scope)**
- Wrote a page-referenced Chapter 1 revision list in chat for the final system: 100 signs + A–Z + 12 pronouns, captions spoken aloud, 3D avatar, 5 pages, no conversation types, offline localhost, SQLite history.

Related: [[Project Home]]
