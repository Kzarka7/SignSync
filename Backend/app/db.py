"""SQLite storage for conversation history and sign corrections.

Uses the standard-library sqlite3 module (no ORM, nothing extra to install).
Each record is kept whole as JSON next to the few columns used for sorting,
so the frontend's SavedSession / SignCorrection shapes can grow without a
migration. The database file defaults to Backend/data/signsync.sqlite3;
set SIGNSYNC_DB_PATH to move it (tests use a temporary file).

Schema changes go in MIGRATIONS; the file's PRAGMA user_version records how
many have run. An existing file is backed up (app/backup.py) before one runs.

Deletions leave a small record (kind, id, time; no content) in
deleted_records, so a browser that still has a deleted session cannot upload
it again: save_* refuse a record that is not newer than its deletion.
"""

from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from threading import Lock
from typing import Any, Iterator

from app.core.config import settings

DEFAULT_DB_PATH = Path(__file__).resolve().parents[1] / "data" / "signsync.sqlite3"

# Applied in order; never edit one that has shipped, add a new one instead.
MIGRATIONS: list[str] = [
    # 1: History and sign corrections (Phase 1). IF NOT EXISTS: files made
    # before versioning already have these tables at user_version 0.
    """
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
    """,
    # 2: deletion records, so deleted items are not uploaded again.
    """
    CREATE TABLE IF NOT EXISTS deleted_records (
        kind TEXT NOT NULL,
        id TEXT NOT NULL,
        deleted_at TEXT NOT NULL,
        PRIMARY KEY (kind, id)
    );
    """,
]
SCHEMA_VERSION = len(MIGRATIONS)

SESSION = "session"
CORRECTION = "correction"

_lock = Lock()
_initialized: set[str] = set()


class NewerSchemaError(RuntimeError):
    pass


def db_path() -> Path:
    return Path(settings.db_path) if settings.db_path else DEFAULT_DB_PATH


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _instant(value: str) -> datetime:
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def schema_version(connection: sqlite3.Connection) -> int:
    return connection.execute("PRAGMA user_version").fetchone()[0]


def _has_user_tables(connection: sqlite3.Connection) -> bool:
    return connection.execute("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table'").fetchone()[0] > 0


def _migrate(connection: sqlite3.Connection, path: Path) -> None:
    current = schema_version(connection)
    if current > SCHEMA_VERSION:
        raise NewerSchemaError(
            f"{path} uses database version {current}, but this SignSync knows only up to {SCHEMA_VERSION}. "
            "Update SignSync, or restore a backup made by this version.")
    if current == SCHEMA_VERSION:
        return
    if _has_user_tables(connection):
        from app.backup import backup_connection
        backup_connection(connection, reason=f"before-v{SCHEMA_VERSION}")
    for version in range(current + 1, SCHEMA_VERSION + 1):
        connection.executescript(f"BEGIN;\n{MIGRATIONS[version - 1]}\nPRAGMA user_version = {version};\nCOMMIT;")


@contextmanager
def connect() -> Iterator[sqlite3.Connection]:
    path = db_path()
    with _lock:
        path.parent.mkdir(parents=True, exist_ok=True)
        connection = sqlite3.connect(path)
        try:
            if str(path) not in _initialized:
                _migrate(connection, path)
                _initialized.add(str(path))
            yield connection
            connection.commit()
        finally:
            connection.close()


# --- deletion records --------------------------------------------------------

def _mark_deleted(db: sqlite3.Connection, kind: str, ids: list[str]) -> None:
    now = _now()
    db.executemany(
        "INSERT INTO deleted_records (kind, id, deleted_at) VALUES (?, ?, ?) "
        "ON CONFLICT(kind, id) DO UPDATE SET deleted_at = excluded.deleted_at",
        [(kind, record_id, now) for record_id in ids],
    )


def _deleted_after(db: sqlite3.Connection, kind: str, record_id: str, changed_at: str) -> bool:
    """True when the record was deleted at or after `changed_at`: an old copy."""
    row = db.execute("SELECT deleted_at FROM deleted_records WHERE kind = ? AND id = ?", (kind, record_id)).fetchone()
    if row is None:
        return False
    try:
        return _instant(changed_at) <= _instant(row[0])
    except ValueError:
        return True  # unreadable time on a deleted id: keep it deleted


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


def upsert_session(session: dict[str, Any]) -> bool:
    """Save a session. False (nothing saved) if it was deleted after this copy was made."""
    with connect() as db:
        if _deleted_after(db, SESSION, session["id"], session["endedAt"]):
            return False
        db.execute("DELETE FROM deleted_records WHERE kind = ? AND id = ?", (SESSION, session["id"]))
        db.execute(
            "INSERT INTO history_sessions (id, started_at, ended_at, payload) VALUES (?, ?, ?, ?) "
            "ON CONFLICT(id) DO UPDATE SET started_at = excluded.started_at, "
            "ended_at = excluded.ended_at, payload = excluded.payload",
            (session["id"], session["startedAt"], session["endedAt"], json.dumps(session)),
        )
    return True


def delete_session(session_id: str) -> bool:
    with connect() as db:
        _mark_deleted(db, SESSION, [session_id])
        return db.execute("DELETE FROM history_sessions WHERE id = ?", (session_id,)).rowcount > 0


def clear_sessions() -> int:
    with connect() as db:
        _mark_deleted(db, SESSION, [row[0] for row in db.execute("SELECT id FROM history_sessions")])
        return db.execute("DELETE FROM history_sessions").rowcount


# --- sign corrections ------------------------------------------------------

def list_corrections() -> list[dict[str, Any]]:
    with connect() as db:
        rows = db.execute("SELECT payload FROM sign_corrections ORDER BY corrected_at ASC")
        return [json.loads(row[0]) for row in rows]


def upsert_correction(correction: dict[str, Any]) -> bool:
    """Save a correction. A correction made again after it was removed is newer, so it is kept."""
    with connect() as db:
        if _deleted_after(db, CORRECTION, correction["messageId"], correction["correctedAt"]):
            return False
        db.execute("DELETE FROM deleted_records WHERE kind = ? AND id = ?", (CORRECTION, correction["messageId"]))
        db.execute(
            "INSERT INTO sign_corrections (message_id, session_id, corrected_at, payload) VALUES (?, ?, ?, ?) "
            "ON CONFLICT(message_id) DO UPDATE SET session_id = excluded.session_id, "
            "corrected_at = excluded.corrected_at, payload = excluded.payload",
            (correction["messageId"], correction["sessionId"], correction["correctedAt"], json.dumps(correction)),
        )
    return True


def delete_correction(message_id: str) -> bool:
    with connect() as db:
        _mark_deleted(db, CORRECTION, [message_id])
        return db.execute("DELETE FROM sign_corrections WHERE message_id = ?", (message_id,)).rowcount > 0


def clear_corrections() -> int:
    with connect() as db:
        _mark_deleted(db, CORRECTION, [row[0] for row in db.execute("SELECT message_id FROM sign_corrections")])
        return db.execute("DELETE FROM sign_corrections").rowcount


# --- privacy: everything at once -------------------------------------------

def count_records() -> dict[str, int]:
    with connect() as db:
        sessions = db.execute("SELECT COUNT(*) FROM history_sessions").fetchone()[0]
        corrections = db.execute("SELECT COUNT(*) FROM sign_corrections").fetchone()[0]
    return {"sessions": sessions, "corrections": corrections}


def delete_all_user_data() -> dict[str, int]:
    """Delete every saved session and correction and every backup, then
    VACUUM so the deleted rows are not left in the file's free pages.
    Deletion records (ids and times only) are kept so other browsers cannot
    upload the deleted items again."""
    with connect() as db:
        _mark_deleted(db, SESSION, [row[0] for row in db.execute("SELECT id FROM history_sessions")])
        _mark_deleted(db, CORRECTION, [row[0] for row in db.execute("SELECT message_id FROM sign_corrections")])
        removed = {
            "sessions": db.execute("DELETE FROM history_sessions").rowcount,
            "corrections": db.execute("DELETE FROM sign_corrections").rowcount,
        }
        db.commit()
        db.execute("VACUUM")
    from app.backup import delete_backups
    removed["backups"] = delete_backups()
    return removed
