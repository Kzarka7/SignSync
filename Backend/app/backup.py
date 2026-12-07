"""Backups of the SignSync database (History and sign corrections).

Backups are complete copies made with SQLite's online backup API, so they are
consistent even while the server is running. They go to Backend/data/backups
(SIGNSYNC_BACKUP_DIR to move them) and are kept for BACKUP_KEEP_DAYS days;
the newest one is always kept.

When backups are made:
- when the backend starts, if the newest backup is older than a day;
- before a schema migration (app/db.py);
- before a restore (a copy of what is being replaced);
- by hand:  python -m app.backup create     (run from Backend/)

Restore (stop SignSync first):
    python -m app.backup list
    python -m app.backup restore <file name from the list>

"Delete my data" (DELETE /api/data) also deletes every backup.
"""

from __future__ import annotations

import argparse
import sqlite3
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

from app.core.config import settings

BACKUP_KEEP_DAYS = 14
PREFIX = "signsync-"


def backup_dir() -> Path:
    if settings.backup_dir:
        return Path(settings.backup_dir)
    from app.db import db_path
    return db_path().parent / "backups"


def list_backups() -> list[Path]:
    """Newest first."""
    folder = backup_dir()
    if not folder.is_dir():
        return []
    return sorted(folder.glob(f"{PREFIX}*.sqlite3"), key=lambda p: p.stat().st_mtime, reverse=True)


def _target(reason: str) -> Path:
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    safe = "".join(ch for ch in reason if ch.isalnum() or ch in "-_")[:40]
    folder = backup_dir()
    folder.mkdir(parents=True, exist_ok=True)
    return folder / f"{PREFIX}{stamp}{'-' + safe if safe else ''}.sqlite3"


def _copy(source: sqlite3.Connection, target: Path) -> None:
    copy = sqlite3.connect(target)
    try:
        source.backup(copy)
    finally:
        copy.close()


def backup_connection(source: sqlite3.Connection, reason: str = "manual") -> Path:
    target = _target(reason)
    _copy(source, target)
    prune()
    return target


def create_backup(reason: str = "manual") -> Path | None:
    """Back up the database file. None when there is no database yet."""
    from app.db import db_path
    path = db_path()
    if not path.is_file():
        return None
    source = sqlite3.connect(path)
    try:
        return backup_connection(source, reason)
    finally:
        source.close()


def backup_if_due(max_age: timedelta = timedelta(days=1)) -> Path | None:
    newest = next(iter(list_backups()), None)
    if newest is not None:
        age = datetime.now(timezone.utc) - datetime.fromtimestamp(newest.stat().st_mtime, timezone.utc)
        if age < max_age:
            return None
    return create_backup("daily")


def prune(keep_days: int = BACKUP_KEEP_DAYS) -> int:
    """Delete backups older than keep_days, always keeping the newest one."""
    cutoff = datetime.now(timezone.utc) - timedelta(days=keep_days)
    removed = 0
    for old in list_backups()[1:]:
        if datetime.fromtimestamp(old.stat().st_mtime, timezone.utc) < cutoff:
            old.unlink(missing_ok=True)
            removed += 1
    return removed


def delete_backups() -> int:
    removed = 0
    for backup in list_backups():
        backup.unlink(missing_ok=True)
        removed += 1
    return removed


def restore_backup(name: str) -> Path:
    """Replace the database with a backup (by file name or path). The current
    database is backed up first, so a restore can be undone."""
    from app import db
    candidate = Path(name)
    source = candidate if candidate.is_file() else backup_dir() / candidate.name
    if not source.is_file():
        raise FileNotFoundError(f"No backup named {name}. Run: python -m app.backup list")
    origin = sqlite3.connect(source)
    try:
        if origin.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
            raise ValueError(f"{source.name} is damaged; choose another backup.")
        create_backup("before-restore")
        target = db.db_path()
        target.parent.mkdir(parents=True, exist_ok=True)
        _copy(origin, target)
    finally:
        origin.close()
    db._initialized.discard(str(target))  # re-check the schema version on next use
    return target


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.backup", description="Back up or restore the SignSync database.")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("create", help="make a backup now")
    commands.add_parser("list", help="list backups, newest first")
    restore = commands.add_parser("restore", help="replace the database with a backup (stop SignSync first)")
    restore.add_argument("name", help="backup file name from 'list'")
    args = parser.parse_args(argv)

    if args.command == "create":
        made = create_backup("manual")
        print(f"Backup saved: {made}" if made else "No database yet; nothing to back up.")
    elif args.command == "list":
        backups = list_backups()
        if not backups:
            print(f"No backups in {backup_dir()}")
        for backup in backups:
            when = datetime.fromtimestamp(backup.stat().st_mtime).strftime("%Y-%m-%d %H:%M")
            print(f"{when}  {backup.stat().st_size // 1024:>6} KB  {backup.name}")
    elif args.command == "restore":
        try:
            restored = restore_backup(args.name)
        except (FileNotFoundError, ValueError) as error:
            print(error, file=sys.stderr)
            return 1
        print(f"Restored {args.name} into {restored}. The replaced database was backed up first.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
