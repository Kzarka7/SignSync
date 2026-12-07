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
| Settings and Learn progress | the browser's local storage only |
| Camera video and microphone audio | not stored by SignSync |

**Back up:** stop SignSync and copy `Backend/data/signsync.sqlite3`.

**Delete:** use **Settings → Privacy and your data** in the app. It also shows which outside services are used (browser speech recognition, Google Fonts).

## Update to a new version

1. Stop SignSync.
2. Run `git pull` on the release branch, or copy the new folder over the old one. Keep `Backend/data/`.
3. Run `npm ci` in `Frontend` if `package-lock.json` changed, and `pip install -r Backend\requirements-live.txt` if the requirements changed.
4. Run `npm start -- -Build`, or `.\scripts\start-signsync.ps1 -Build`.

## Checks after installing

- `http://127.0.0.1:8000/health` returns `{"status":"ok"}`.
- **Session Setup → camera check** passes, and **Live** recognizes a few signs.
- **Settings → Privacy and your data** shows "On the SignSync server" with counts, not "Server not reachable".
