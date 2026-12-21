from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    dataset_root: str | None = None
    # SQLite file for History and sign corrections (SIGNSYNC_DB_PATH).
    # Default: Backend/data/signsync.sqlite3 - see app/db.py.
    db_path: str | None = None
    # Database backups (SIGNSYNC_BACKUP_DIR). Default: a "backups" folder
    # next to the database - see app/backup.py. SIGNSYNC_AUTO_BACKUP=false
    # turns off the daily backup at start-up.
    backup_dir: str | None = None
    auto_backup: bool = True
    # Load this sign model in the background at start-up, so the first Live sign doesn't wait for it
    # (SIGNSYNC_WARMUP_MODEL; empty = off). Must match LIVE_JOINT_MODEL in liveRecognitionPolicy.ts.
    warmup_model: str = "lab-joint-v3-all"
    # Matches VITE_API_BASE_URL / VITE_WS_URL in the frontend's .env.example.
    cors_origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]

    # PC deployment (scripts/start-signsync.ps1): serve the built frontend
    # (Frontend/dist) from this server, so the app is one process at one URL.
    serve_frontend: bool = False
    frontend_dist: str | None = None

    # Offline speech-to-text (app/speech.py): faster-whisper model name or folder, its precision on the CPU, and
    # where downloaded models live (default: the Hugging Face cache). See scripts/install-offline-speech.ps1.
    # Live words while talking (fast) and the final pass when the mic stops (accurate; "auto" = small if downloaded).
    whisper_model: str = "base"
    whisper_final_model: str = "auto"
    # "auto" uses an NVIDIA GPU (CUDA) when CTranslate2 finds one, else the CPU; or "cpu" / "cuda".
    whisper_device: str = "auto"
    whisper_compute_type: str = "int8"
    whisper_dir: str | None = None
    # Plan E2: give Whisper the sign words and quick phrases as a prompt, so it prefers words SignSync can sign.
    # Set SIGNSYNC_WHISPER_VOCABULARY_HINT=false to compare without it (A2).
    whisper_vocabulary_hint: bool = True

    class Config:
        env_file = ".env"
        env_prefix = "SIGNSYNC_"


settings = Settings()
