"""History and sign-correction storage and routes, against a temporary SQLite file.

Run from Backend/:  .venv\\Scripts\\python -m unittest tests.test_history_api
The route functions are called directly (no HTTP client needed).
"""

import tempfile
import unittest
from pathlib import Path

from fastapi import HTTPException
from pydantic import ValidationError

from app import db
from app.core.config import settings
from app.main import app
from app.models.history import SavedSession, SignCorrection
from app.routers import corrections as corrections_router
from app.routers import privacy as privacy_router
from app.routers import sessions as sessions_router


def session(session_id: str, started: str, **extra) -> dict:
    return {
        "id": session_id, "sessionName": f"Session {session_id}", "conversationType": "medical",
        "startedAt": started, "endedAt": started.replace("T10", "T11"), "durationSeconds": 60,
        "messages": [{"id": "m1", "sessionId": session_id, "source": "sign", "text": "HELLO",
                      "timestamp": started, "confidence": 91.5, "correctedFrom": "HELP"}],
        "phrasesUsed": ["Thank you"], "avgConfidence": 91.5, **extra,
    }


def correction(message_id: str, corrected_at: str = "2026-12-07T10:00:05Z") -> dict:
    return {"messageId": message_id, "sessionId": "s1", "predictedLabel": "MOTHER", "correctedLabel": "FATHER",
            "confidence": 81.0, "model": "lab-signs100-motion-e-v1", "recognizedAt": "2026-12-07T10:00:00Z",
            "correctedAt": corrected_at}


class TemporaryDatabase(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.previous = settings.db_path
        settings.db_path = str(Path(self.folder.name) / "test.sqlite3")

    def tearDown(self):
        settings.db_path = self.previous
        self.folder.cleanup()


class HistoryStoreTests(TemporaryDatabase):
    def test_upsert_list_newest_first_and_limit(self):
        db.upsert_session(session("a", "2026-12-05T10:00:00Z"))
        db.upsert_session(session("b", "2026-12-07T10:00:00Z"))
        db.upsert_session(session("a", "2026-12-06T10:00:00Z", sessionName="Renamed"))
        self.assertEqual([s["id"] for s in db.list_sessions()], ["b", "a"])
        self.assertEqual(db.get_session("a")["sessionName"], "Renamed")
        self.assertEqual([s["id"] for s in db.list_sessions(1)], ["b"])

    def test_unknown_message_fields_survive_a_round_trip(self):
        db.upsert_session(session("a", "2026-12-05T10:00:00Z"))
        self.assertEqual(db.get_session("a")["messages"][0]["correctedFrom"], "HELP")

    def test_delete_and_clear(self):
        db.upsert_session(session("a", "2026-12-05T10:00:00Z"))
        db.upsert_session(session("b", "2026-12-06T10:00:00Z"))
        self.assertTrue(db.delete_session("a"))
        self.assertFalse(db.delete_session("a"))
        self.assertEqual(db.clear_sessions(), 1)
        self.assertEqual(db.list_sessions(), [])

    def test_corrections_one_per_message(self):
        db.upsert_correction(correction("m1"))
        db.upsert_correction(correction("m2", "2026-12-07T10:00:09Z"))
        db.upsert_correction({**correction("m1", "2026-12-07T10:00:10Z"), "correctedLabel": "PARENTS"})
        saved = db.list_corrections()
        self.assertEqual([(c["messageId"], c["correctedLabel"]) for c in saved], [("m2", "FATHER"), ("m1", "PARENTS")])
        self.assertTrue(db.delete_correction("m2"))
        self.assertEqual(db.clear_corrections(), 1)


class HistoryRouteTests(TemporaryDatabase):
    def test_session_routes(self):
        body = SavedSession(**session("a", "2026-12-05T10:00:00Z"))
        sessions_router.save_session("a", body)
        self.assertEqual(sessions_router.get_session("a")["id"], "a")
        self.assertEqual(len(sessions_router.list_sessions(None)), 1)
        with self.assertRaises(HTTPException) as mismatch:
            sessions_router.save_session("other", body)
        self.assertEqual(mismatch.exception.status_code, 400)
        self.assertEqual(sessions_router.delete_session("a").status_code, 204)
        self.assertEqual(sessions_router.delete_session("a").status_code, 204)  # idempotent
        with self.assertRaises(HTTPException) as missing:
            sessions_router.get_session("a")
        self.assertEqual(missing.exception.status_code, 404)

    def test_correction_routes(self):
        corrections_router.save_correction("m1", SignCorrection(**correction("m1")))
        self.assertEqual(len(corrections_router.list_corrections()), 1)
        with self.assertRaises(HTTPException):
            corrections_router.save_correction("m2", SignCorrection(**correction("m1")))
        self.assertEqual(corrections_router.clear_corrections().status_code, 204)
        self.assertEqual(corrections_router.list_corrections(), [])

    def test_delete_my_data_removes_sessions_and_corrections(self):
        db.upsert_session(session("a", "2026-12-05T10:00:00Z"))
        db.upsert_session(session("b", "2026-12-06T10:00:00Z"))
        db.upsert_correction(correction("m1"))
        stored = privacy_router.stored_data()
        self.assertEqual((stored["sessions"], stored["corrections"]), (2, 1))
        deleted = privacy_router.delete_stored_data()["deleted"]
        self.assertEqual((deleted["sessions"], deleted["corrections"]), (2, 1))
        stored = privacy_router.stored_data()
        self.assertEqual((stored["sessions"], stored["corrections"], stored["backups"]), (0, 0, 0))

    def test_deleted_text_does_not_stay_in_the_database_file(self):
        db.upsert_session(session("a", "2026-12-05T10:00:00Z", sessionName="UNIQUE-PRIVATE-MARKER"))
        db.delete_all_user_data()
        self.assertNotIn(b"UNIQUE-PRIVATE-MARKER", Path(settings.db_path).read_bytes())

    def test_invalid_bodies_are_rejected(self):
        with self.assertRaises(ValidationError):
            SavedSession(**{**session("a", "2026-12-05T10:00:00Z"), "conversationType": "party"})
        with self.assertRaises(ValidationError):
            SavedSession(**{**session("a", "2026-12-05T10:00:00Z"), "durationSeconds": -1})
        with self.assertRaises(ValidationError):
            SignCorrection(**{k: v for k, v in correction("m1").items() if k != "correctedLabel"})


class AppRoutesTests(unittest.TestCase):
    def test_expected_routes_are_mounted_and_old_mocks_are_gone(self):
        paths = {(getattr(route, "path", ""), method) for route in app.routes for method in getattr(route, "methods", None) or {"WS"}}
        for expected in [("/api/sessions", "GET"), ("/api/sessions/{session_id}", "PUT"), ("/api/sessions/{session_id}", "DELETE"),
                         ("/api/corrections", "GET"), ("/api/corrections/{message_id}", "PUT"), ("/api/phrases", "GET"),
                         ("/api/device/status", "GET"), ("/api/data", "GET"), ("/api/data", "DELETE"),
                         ("/health", "GET"), ("/ws/translate", "WS")]:
            self.assertIn(expected, paths)
        self.assertNotIn(("/api/settings", "GET"), paths)
        self.assertNotIn(("/api/sessions/{session_id}/messages", "GET"), paths)


if __name__ == "__main__":
    unittest.main()
