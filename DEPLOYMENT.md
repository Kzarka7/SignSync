# Running SignSync on a PC

SignSync runs on one Windows PC as a single program. The backend serves the built app, the API and the recognition socket from one address (`http://127.0.0.1:8000`). There's no installer: you start it from PowerShell. This is separate from development (`npm run dev`, ports 5173 and 8000). See [[README]] and [[Project Home]].

## What the PC needs

- Windows 10 or 11, a webcam, and a microphone if you want speech to text.
- **Microsoft Edge or Google Chrome.** Speech to text and the Filipino voices need one of these.
- **Python 3.12** with the live recognition packages. The project uses `.venv-gru` in the SignSync folder.
- **Node.js 20 or newer** to build the app (developed on Node 24).
- **The model files.** The backend loads the trained models from a `SignSync Dataset` folder next to the `SignSync` folder. To keep them somewhere else, set `SIGNSYNC_DATASET_ROOT`.

## First-time setup

From the SignSync folder:

```powershell
py -3.12 -m venv .venv-gru
.\.venv-gru\Scripts\python.exe -m pip install -r Backend\requirements-live.txt
cd Frontend; npm ci; cd ..
```

`Backend\.venv` alone is not enough for Live recognition: it lacks numpy and TensorFlow.

## Start and stop

```powershell
npm start
```

This runs `scripts/start-signsync.ps1`. It:

1. Builds the app into `Frontend/dist` if there is no build or a source file has changed. Pass `-Build` to force a rebuild.
2. Starts the backend on `http://127.0.0.1:8000` with the app, `/api`, `/ws/translate` and `/health` on that one port.
3. Opens the browser when the server answers. Pass `-NoBrowser` to skip this.

Press **Ctrl+C** in that window to stop SignSync.

- If port 8000 is busy, it's usually the dev backend. Stop it, or run `.\scripts\start-signsync.ps1 -Port 8100`.
- The camera only works on `127.0.0.1` or `localhost`. Browsers block cameras on plain `http://` addresses from other machines, so use the app on the PC that runs it.
- The first start takes longer while the recognition models load.

## Where the data is

| What | Where |
|---|---|
| History and sign corrections | `Backend/data/signsync.sqlite3` (set `SIGNSYNC_DB_PATH` to move it), plus a copy in the browser |
| Database backups | `Backend/data/backups/` (set `SIGNSYNC_BACKUP_DIR` to move them) |
| Settings and Learn progress | the browser's local storage only |
| Camera video and microphone audio | not stored by SignSync |

**Delete:** use **Settings → Privacy and your data** in the app. Deleting history there also deletes the backups. The page also lists the outside services SignSync uses (browser speech recognition, Google Fonts).

## Backups

SignSync backs up its database by itself:

- **At start-up**, once a day, when the newest backup is more than a day old. Set `SIGNSYNC_AUTO_BACKUP=false` to turn this off.
- **Before a database upgrade**, when a new version changes the tables.
- **Before a restore**, so a restore can be undone.

Each backup is a complete copy of the database, taken safely even while SignSync is running. Backups older than 14 days are deleted, but the newest one is always kept.

By hand, from the `Backend` folder:

```powershell
..\.venv-gru\Scripts\python.exe -m app.backup create
..\.venv-gru\Scripts\python.exe -m app.backup list
```

**Restore:** stop SignSync, then run `restore` with a file name from `list`:

```powershell
..\.venv-gru\Scripts\python.exe -m app.backup restore signsync-20261208-090000-000000-daily.sqlite3
```

Restore checks the backup for damage before using it, and saves the current database as a `before-restore` backup first. Browsers still holding sessions that the restore removed will upload them again on their next sync, unless those sessions were deleted.

For protection against a broken disk, also copy `Backend/data/backups/` to a USB drive or another computer now and then. Keep that copy as private as the PC: it holds conversation transcripts.

## Encryption

SignSync does not encrypt its files. The transcripts can hold medical or personal details, so turn on disk encryption on the PC. That protects the database and its backups if the PC or its disk is lost or stolen.

- **Windows 11 Home:** Settings → Privacy & security → **Device encryption** → On. This option only appears on PCs whose hardware supports it.
- **Windows 10/11 Pro or Education:** Control Panel → **BitLocker Drive Encryption** → Turn on BitLocker for the drive with the SignSync folder.
- Save the recovery key in the Microsoft account or print it, as Windows offers. Without it, the data can't be recovered if Windows asks for the key.
- Give every staff member their own Windows sign-in, and lock the PC (Win+L) when stepping away.

Encrypting the database file itself (for example with SQLCipher) was left out on purpose. It would need a key stored on the same PC, which adds little over disk encryption, and a lost key would make all history unreadable.

## Database versions

The database records its own version (`PRAGMA user_version`). When a new SignSync version changes the tables, it backs up the file first and then upgrades it. An older SignSync refuses to open a newer database rather than damaging it: update SignSync, or restore a backup made by that version.

When a session or correction is deleted, the server keeps a small deletion record: its id and the time, with no content. This stops a browser that still has the old copy from uploading it again; that browser drops its copy on its next sync instead.

## Update to a new version

1. Stop SignSync. A backup is made automatically when the new version starts, and before any database upgrade.
2. Run `git pull` on the release branch, or copy the new folder over the old one. Keep `Backend/data/`.
3. Run `npm ci` in `Frontend` if `package-lock.json` changed, and `pip install -r Backend\requirements-live.txt` if the requirements changed.
4. Run `npm start -- -Build`, or `.\scripts\start-signsync.ps1 -Build`.

## Checks after installing

- `http://127.0.0.1:8000/health` returns `{"status":"ok"}`.
- **Session Setup → camera check** passes, and **Live** recognizes a few signs.
- **Settings → Privacy and your data** shows "On the SignSync server" with counts, not "Server not reachable".

## Speed on the deployment PC

The deployment PC is an i5 10th gen laptop with a GTX 1050 Ti. Live needs the browser to run on that graphics card, not the Intel one. Plan step C5 in [[2026-12-17 Live Function Improvement Plan]].

**Set the browser to the GTX 1050 Ti once:** Windows Settings → System → Display → Graphics. Add Edge or Chrome, choose **High performance** (it names the NVIDIA card), and restart the browser.

**Measure, once plugged in and once on battery:**

1. Start SignSync. With Developer mode on, open Live settings and turn on **Diagnostic log**. Start Live and sign for about a minute: a few signs with pauses.
2. Press **Export diagnostics JSON**. The file is `signsync-camera-diagnostics-live-<time>.json`.
3. In `Frontend`, run the reports on the exports:
   - `node scripts/reportCameraPerformance.cjs <export or folder>`: processed fps, hand and pose model times (landmark time), slowest frame, battery, the GPU the browser uses, and the sign model request time.
   - `node --max-old-space-size=8192 scripts/reportSignDelay.cjs <export or folder>`: the delay from the end of a sign to the word.
4. Check that **GPU (browser)** names the GTX 1050 Ti and **Battery** says plugged in or battery as intended. If it names Intel UHD, the Graphics setting above did not take.
5. Copy the numbers into the table below.

The fps and end-of-sign targets come from the plan (C5, C7). The hand-model and request targets are proposals, to be confirmed against the first plugged-in run.

| Measure | Target | Plugged in | On battery |
|---|---|---|---|
| Camera fps (processed) | at least 25 | | |
| Hand model ms per frame (landmark time) | under 20 | | |
| Sign model request ms (median / slowest 10%) | under 150 / under 300 | | |
| End of sign → word ms (median) | under 600 | | |
| Whisper final pass ms | set with plan E1 | | |

Under about 15 fps for a few seconds, Live shows "Camera is slow: plug in the laptop or close other apps." (plan C6).

The Whisper final pass is not timed in the Live exports; it is measured with the A2 rerun in the next section (plan E1).

## Whisper on the GPU (deployment PC)

Whisper is the offline speech-to-text engine: Live uses it when Whisper is turned on in Settings or there is no internet. The browser engine stays the default (plan E1). On this laptop's CPU, Whisper small takes about 10 s per phrase. On the GTX 1050 Ti it should be several times faster, which is what decides whether `small` or `medium` reads the final pass. Plan step E1 in [[2026-12-17 Live Function Improvement Plan]], check 12 on [[2026-12-21 Camera Check Sheet]].

The backend already picks the GPU by itself (`SIGNSYNC_WHISPER_DEVICE=auto`) with `int8` precision, which the GTX 1050 Ti supports. What it lacks are two NVIDIA libraries: cuBLAS 12 and cuDNN 9. The install script adds them with pip, into the backend's Python. The CUDA Toolkit is not needed.

1. **Driver.** Install a current NVIDIA driver for the GTX 1050 Ti (GeForce Game Ready or Studio, from nvidia.com or GeForce Experience). It must support CUDA 12: in PowerShell, `nvidia-smi` shows **CUDA Version: 12.x** or higher in its top right corner.
2. **Libraries and models.** While online, from the SignSync folder:

   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\install-offline-speech.ps1 -Cuda -Model small
   ```

   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\install-offline-speech.ps1 -Cuda -Model medium
   ```

   The first run downloads about 1 GB of NVIDIA libraries plus the small model; the second adds the medium model (about 1.5 GB). Each run ends with a GPU check. It should show `"cuda_devices": 1`, `"compute_type_ok": true`, and every entry under `"dlls"` as `true`. The check alone, at any time, from the `Backend` folder:

   ```powershell
   ..\.venv-gru\Scripts\python.exe -c "import json; from app import speech; print(json.dumps(speech.cuda_check(), indent=2))"
   ```

   - `cuda_devices` 0: the driver is missing or too old (step 1).
   - A `dlls` entry `false`: run the script with `-Cuda` again.
3. **Restart the backend** (Ctrl+C, then `npm start`). Open `http://127.0.0.1:8000/api/speech/status`. It should show `"device": "cuda"`. If it shows `cpu`, the backend log has a line "Whisper could not use the GPU (…)" with the reason.
4. **A2 rerun.** Copy the A2 clips folder (`Downloads/Recognition Tests/2026-12-19/SPEECH/A2_ready`) to the PC, then from the `Backend` folder:

   ```powershell
   ..\.venv-gru\Scripts\python.exe -m scripts.score_speech_set --folder "<A2_ready folder>" --models small,medium --hint on --browser "<A2_ready folder>\browser.json" --out "<A2_ready folder>\a2_gpu.json"
   ```

   Each model prints `Whisper <model> loaded on cuda` first; `cpu` there means its times are CPU times. The table gives the error rate and the wait after speech per model and language. Put the final pass's median wait in the **Whisper final pass ms** row above.
5. **Try medium for the final pass.** If medium is clearly better and its wait is acceptable, start SignSync with it:

   ```powershell
   $env:SIGNSYNC_WHISPER_FINAL_MODEL = 'medium'; npm start
   ```

   Without the setting, the final pass uses small (the most accurate model the backend picks by itself), and the live words use base.

**If transcription fails on the GPU** (errors in Live's Whisper replies or the backend log), go back to the CPU, which works as before:

```powershell
$env:SIGNSYNC_WHISPER_DEVICE = 'cpu'; npm start
```

Not yet tried on the PC. This laptop has no NVIDIA card, so the GPU path is untested. It is also unconfirmed that CTranslate2's CUDA build covers the GTX 1050 Ti's older (Pascal) chip. Step 3, and the `cuda` line in step 4, are the real test.
