import logging
import sys
import threading
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings

logging.basicConfig(level=logging.INFO)
from app.routers import sessions, corrections, phrases, device, privacy, speech
from app.ws import translate

logger = logging.getLogger("signsync")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Daily database backup at start-up (app/backup.py). A failed backup is
    # logged, never fatal: the app must still start.
    if settings.auto_backup:
        from app.backup import backup_if_due
        try:
            made = backup_if_due()
            if made:
                logger.info("Database backup saved: %s", made)
        except Exception:  # noqa: BLE001
            logger.exception("Database backup at start-up failed")
    start_model_warmup()
    yield


def _warm_up_sign_model(mode: str) -> None:
    # Same loader and lock as /ws/translate, so a Live connection made during the warm-up waits for this load
    # and gets the same model instead of loading a second copy.
    from app.recognition import get_diagnostic_recognizer
    started = time.perf_counter()
    try:
        get_diagnostic_recognizer(mode)
        logger.info("Sign model %s loaded in %.1f s (start-up warm-up)", mode, time.perf_counter() - started)
    except Exception:  # noqa: BLE001
        logger.exception("Sign model warm-up failed; it will load on first use")


def start_model_warmup() -> threading.Thread | None:
    """Load the Live sign model in the background at start-up (quality sweep 2026-12-21, task 20).

    Without it the first Live connection after a server start waited ~60 s for the model. Only in a process
    served by uvicorn (the dev server and scripts/start-signsync.ps1), so unit tests using TestClient never
    load the real model. SIGNSYNC_WARMUP_MODEL picks the model; empty turns the warm-up off.
    """
    mode = settings.warmup_model
    if not mode or "uvicorn" not in sys.modules:
        return None
    thread = threading.Thread(target=_warm_up_sign_model, args=(mode,), name="sign-model-warmup", daemon=True)
    thread.start()
    return thread


app = FastAPI(
    title="SignSync API",
    description="Backend for the SignSync FSL conversation assistant frontend.",
    version="0.3.2",
    lifespan=lifespan,
)

# Matches VITE_API_BASE_URL / VITE_WS_URL, which both point at
# http://localhost:5173 in dev - see .env.example in the frontend repo.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Every router here is mounted under /api, matching VITE_API_BASE_URL =
# http://localhost:8000/api in the frontend's client.ts.
app.include_router(sessions.router, prefix="/api")
app.include_router(corrections.router, prefix="/api")
app.include_router(phrases.router, prefix="/api")
app.include_router(device.router, prefix="/api")
app.include_router(privacy.router, prefix="/api")
app.include_router(speech.router, prefix="/api")

# Mounted at the root, not under /api, matching VITE_WS_URL =
# ws://localhost:8000/ws/translate.
app.include_router(translate.router)


@app.get("/health")
def health_check():
    return {"status": "ok"}


# PC deployment: the built app at "/" (last, so every route above wins).
if settings.serve_frontend:
    from app.frontend import mount_frontend

    mount_frontend(app, settings.frontend_dist)
