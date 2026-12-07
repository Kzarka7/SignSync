"""SQLite storage for conversation history and sign corrections.

Uses the standard-library sqlite3 module (no ORM, nothing extra to install).
Each record is kept whole as JSON next to the few columns used for sorting,
so the frontend's SavedSession / SignCorrection shapes can grow without a
migration. The database file defaults to Backend/data/signsync.sqlite3;
set SIGNSYNC_DB_PATH to move it (tests use a temporary file).
"""

from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from threading import Lock
from typing import Any, Iterator

from app.core.config import settings

DEFAULT_DB_PATH = Path(__file__).resolve().parents[1] / "data" / "signsync.sqlite3"

_SCHEMA = """
CREATE TABLE IF NOT EXISTS history_sessions (
    id TEXT PRIMARY KEY,
    started_at TEXT NOT NULL,
    ended_at TEXT NOT NULL,
    payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS history_sessions_started ON history_sessions (started_at);
CREATE TABLE IF NOT EXISTS sign_corrections (
    message_id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    corrected_at TEXT NOT NULL,
    payload TEXT NOT NULL
);
"""

_lock = Lock()
_initialized: set[str] = set()


def db_path() -> Path:
    return Path(settings.db_path) if settings.db_path else DEFAULT_DB_PATH


@contextmanager
def connect() -> Iterator[sqlite3.Connection]:
    path = db_path()
    with _lock:
        path.parent.mkdir(parents=True, exist_ok=True)
        connection = sqlite3.connect(path)
        try:
            if str(path) not in _initialized:
                connection.executescript(_SCHEMA)
                _initialized.add(str(path))
            yield connection
            connection.commit()
        finally:
            connection.close()


# --- conversation history -------------------------------------------------

def list_sessions(limit: int | None = None) -> list[dict[str, Any]]:
    query = "SELECT payload FROM history_sessions ORDER BY started_at DESC"
    params: tuple[Any, ...] = ()
    if limit is not None:
        query += " LIMIT ?"
        params = (limit,)
    with connect() as db:
        return [json.loads(row[0]) for row in db.execute(query, params)]


def get_session(session_id: str) -> dict[str, Any] | None:
    with connect() as db:
        row = db.execute("SELECT payload FROM history_sessions WHERE id = ?", (session_id,)).fetchone()
    return json.loads(row[0]) if row else None


def upsert_session(session: dict[str, Any]) -> None:
    with connect() as db:
        db.execute(
            "INSERT INTO history_sessions (id, started_at, ended_at, payload) VALUES (?, ?, ?, ?) "
            "ON CONFLICT(id) DO UPDATE SET started_at = excluded.started_at, "
            "ended_at = excluded.ended_at, payload = excluded.payload",
            (session["id"], session["startedAt"], session["endedAt"], json.dumps(session)),
        )


def delete_session(session_id: str) -> bool:
    with connect() as db:
        return db.execute("DELETE FROM history_sessions WHERE id = ?", (session_id,)).rowcount > 0


def clear_sessions() -> int:
    with connect() as db:
        return db.execute("DELETE FROM history_sessions").rowcount


# --- sign corrections ------------------------------------------------------

def list_corrections() -> list[dict[str, Any]]:
    with connect() as db:
        rows = db.execute("SELECT payload FROM sign_corrections ORDER BY corrected_at ASC")
        return [json.loads(row[0]) for row in rows]


def upsert_correction(correction: dict[str, Any]) -> None:
    with connect() as db:
        db.execute(
            "INSERT INTO sign_corrections (message_id, session_id, corrected_at, payload) VALUES (?, ?, ?, ?) "
            "ON CONFLICT(message_id) DO UPDATE SET session_id = excluded.session_id, "
            "corrected_at = excluded.corrected_at, payload = excluded.payload",
            (correction["messageId"], correction["sessionId"], correction["correctedAt"], json.dumps(correction)),
        )


def delete_correction(message_id: str) -> bool:
    with connect() as db:
        return db.execute("DELETE FROM sign_corrections WHERE message_id = ?", (message_id,)).rowcount > 0


def clear_corrections() -> int:
    with connect() as db:
        return db.execute("DELETE FROM sign_corrections").rowcount


# --- privacy: everything at once -------------------------------------------

def count_records() -> dict[str, int]:
    with connect() as db:
        sessions = db.execute("SELECT COUNT(*) FROM history_sessions").fetchone()[0]
        corrections = db.execute("SELECT COUNT(*) FROM sign_corrections").fetchone()[0]
    return {"sessions": sessions, "corrections": corrections}


def delete_all_user_data() -> dict[str, int]:
    """Delete every saved session and correction, then VACUUM so the deleted
    rows are not left behind in the database file's free pages."""
    with connect() as db:
        removed = {
            "sessions": db.execute("DELETE FROM history_sessions").rowcount,
            "corrections": db.execute("DELETE FROM sign_corrections").rowcount,
        }
        db.commit()
        db.execute("VACUUM")
    return removed
