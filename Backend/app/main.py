import logging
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
    yield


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
