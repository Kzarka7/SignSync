"""Schema versions, deletion records and backups (app/db.py, app/backup.py).

Run from Backend/:  ..\\.venv-gru\\Scripts\\python -m unittest tests.test_database_care
"""

import os
import sqlite3
import tempfile
import time
import unittest
from pathlib import Path

from fastapi import HTTPException

from app import backup, db
from app.core.config import settings
from app.models.history import SavedSession, SignCorrection
from app.routers import corrections as corrections_router
from app.routers import privacy as privacy_router
from app.routers import sessions as sessions_router
try:  # unittest discover -s tests imports modules by bare name
    from test_history_api import correction, session
except ImportError:
    from tests.test_history_api import correction, session


class TemporaryDatabase(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.previous = (settings.db_path, settings.backup_dir)
        self.path = Path(self.folder.name) / "test.sqlite3"
        settings.db_path = str(self.path)
        settings.backup_dir = None
        db._initialized.discard(str(self.path))

    def tearDown(self):
        settings.db_path, settings.backup_dir = self.previous
        db._initialized.discard(str(self.path))
        self.folder.cleanup()


class SchemaVersionTests(TemporaryDatabase):
    def test_new_database_gets_the_latest_version_and_no_backup(self):
        db.count_records()
        with sqlite3.connect(self.path) as raw:
            self.assertEqual(db.schema_version(raw), db.SCHEMA_VERSION)
        raw.close()
        self.assertEqual(backup.list_backups(), [])

    def test_unversioned_phase1_file_is_backed_up_then_upgraded_keeping_data(self):
        raw = sqlite3.connect(self.path)
        raw.executescript(db.MIGRATIONS[0])
        raw.execute("INSERT INTO history_sessions VALUES ('old', '2026-12-01T10:00:00Z', '2026-12-01T11:00:00Z', ?)",
                    ('{"id": "old"}',))
        raw.commit()
        raw.close()
        self.assertEqual([s["id"] for s in db.list_sessions()], ["old"])
        raw = sqlite3.connect(self.path)
        self.assertEqual(db.schema_version(raw), db.SCHEMA_VERSION)
        self.assertEqual(raw.execute("SELECT COUNT(*) FROM deleted_records").fetchone()[0], 0)
        raw.close()
        backups = backup.list_backups()
        self.assertEqual(len(backups), 1)
        self.assertIn(f"before-v{db.SCHEMA_VERSION}", backups[0].name)

    def test_a_file_from_a_newer_signsync_is_refused_not_damaged(self):
        raw = sqlite3.connect(self.path)
        raw.execute(f"PRAGMA user_version = {db.SCHEMA_VERSION + 1}")
        raw.close()
        with self.assertRaises(db.NewerSchemaError):
            db.count_records()


class DeletionRecordTests(TemporaryDatabase):
    def test_a_deleted_session_cannot_be_uploaded_again_from_another_browser(self):
        body = SavedSession(**session("a", "2026-12-05T10:00:00Z"))
        sessions_router.save_session("a", body)
        sessions_router.delete_session("a")
        with self.assertRaises(HTTPException) as gone:
            sessions_router.save_session("a", body)
        self.assertEqual(gone.exception.status_code, 410)
        self.assertEqual(db.list_sessions(), [])

    def test_clear_and_delete_my_data_also_block_old_copies(self):
        db.upsert_session(session("a", "2026-12-05T10:00:00Z"))
        db.clear_sessions()
        self.assertFalse(db.upsert_session(session("a", "2026-12-05T10:00:00Z")))
        db.upsert_session(session("b", "2026-12-06T10:00:00Z"))
        db.upsert_correction(correction("m1"))
        db.delete_all_user_data()
        self.assertFalse(db.upsert_session(session("b", "2026-12-06T10:00:00Z")))
        self.assertFalse(db.upsert_correction(correction("m1")))

    def test_a_correction_made_again_after_removal_is_kept(self):
        corrections_router.save_correction("m1", SignCorrection(**correction("m1", "2020-01-01T00:00:00Z")))
        corrections_router.delete_correction("m1")
        with self.assertRaises(HTTPException) as gone:
            corrections_router.save_correction("m1", SignCorrection(**correction("m1", "2020-01-01T00:00:00Z")))
        self.assertEqual(gone.exception.status_code, 410)
        redone = correction("m1", "2099-01-01T00:00:00.000Z")
        corrections_router.save_correction("m1", SignCorrection(**redone))
        self.assertEqual(db.list_corrections()[0]["correctedAt"], redone["correctedAt"])
        # The newer save lifted the deletion record.
        with sqlite3.connect(self.path) as raw:
            self.assertEqual(raw.execute("SELECT COUNT(*) FROM deleted_records").fetchone()[0], 0)
        raw.close()

    def test_deletion_records_hold_no_content(self):
        db.upsert_session(session("a", "2026-12-05T10:00:00Z", sessionName="PRIVATE-NAME"))
        db.delete_all_user_data()
        with sqlite3.connect(self.path) as raw:
            columns = [row[1] for row in raw.execute("PRAGMA table_info(deleted_records)")]
        raw.close()
        self.assertEqual(columns, ["kind", "id", "deleted_at"])
        self.assertNotIn(b"PRIVATE-NAME", self.path.read_bytes())


class BackupTests(TemporaryDatabase):
    def test_backup_list_and_restore_round_trip(self):
        db.upsert_session(session("a", "2026-12-05T10:00:00Z"))
        made = backup.create_backup("manual")
        db.upsert_session(session("b", "2026-12-06T10:00:00Z"))
        self.assertEqual(len(db.list_sessions()), 2)
        backup.restore_backup(made.name)
        self.assertEqual([s["id"] for s in db.list_sessions()], ["a"])
        names = [p.name for p in backup.list_backups()]
        self.assertTrue(any("before-restore" in name for name in names))

    def test_restore_refuses_a_missing_or_damaged_file(self):
        db.count_records()
        with self.assertRaises(FileNotFoundError):
            backup.restore_backup("signsync-nope.sqlite3")
        broken = backup.backup_dir() / "signsync-broken.sqlite3"
        broken.parent.mkdir(parents=True, exist_ok=True)
        broken.write_bytes(b"SQLite format 3\0" + b"\xff" * 4000)
        with self.assertRaises((ValueError, sqlite3.DatabaseError)):
            backup.restore_backup(broken.name)

    def test_daily_backup_only_when_due_and_old_ones_pruned(self):
        self.assertIsNone(backup.backup_if_due())  # no database yet
        db.count_records()
        first = backup.backup_if_due()
        self.assertIsNotNone(first)
        self.assertIsNone(backup.backup_if_due())  # one already today
        old = time.time() - (backup.BACKUP_KEEP_DAYS + 2) * 86400
        os.utime(first, (old, old))
        second = backup.backup_if_due()
        self.assertIsNotNone(second)
        self.assertEqual(backup.list_backups(), [second])  # the expired one was pruned

    def test_delete_my_data_removes_backups_too(self):
        db.upsert_session(session("a", "2026-12-05T10:00:00Z", sessionName="IN-A-BACKUP"))
        backup.create_backup("manual")
        self.assertEqual(privacy_router.stored_data()["backups"], 1)
        deleted = privacy_router.delete_stored_data()["deleted"]
        self.assertEqual(deleted["backups"], 1)
        self.assertEqual(backup.list_backups(), [])

    def test_the_server_makes_the_daily_backup_when_it_starts(self):
        from fastapi.testclient import TestClient
        from app.main import app
        db.upsert_session(session("a", "2026-12-05T10:00:00Z"))
        self.assertEqual(backup.list_backups(), [])
        with TestClient(app) as client:
            self.assertEqual(client.get("/health").status_code, 200)
        self.assertEqual(len(backup.list_backups()), 1)
        self.assertIn("daily", backup.list_backups()[0].name)

    def test_command_line(self):
        db.count_records()
        self.assertEqual(backup.main(["create"]), 0)
        self.assertEqual(backup.main(["list"]), 0)
        self.assertEqual(backup.main(["restore", "signsync-missing.sqlite3"]), 1)


if __name__ == "__main__":
    unittest.main()
