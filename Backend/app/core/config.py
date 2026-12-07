from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    dataset_root: str | None = None
    # SQLite file for History and sign corrections (SIGNSYNC_DB_PATH).
    # Default: Backend/data/signsync.sqlite3 - see app/db.py.
    db_path: str | None = None
    # Matches VITE_API_BASE_URL / VITE_WS_URL in the frontend's .env.example.
    cors_origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]

    # PC deployment (scripts/start-signsync.ps1): serve the built frontend
    # (Frontend/dist) from this server, so the app is one process at one URL.
    serve_frontend: bool = False
    frontend_dist: str | None = None

    class Config:
        env_file = ".env"
        env_prefix = "SIGNSYNC_"


settings = Settings()
