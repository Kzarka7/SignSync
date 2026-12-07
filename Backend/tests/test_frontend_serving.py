"""PC deployment: the backend serves the built frontend (app/frontend.py).

Run from Backend/:  ..\\.venv-gru\\Scripts\\python -m unittest tests.test_frontend_serving
"""

import tempfile
import unittest
from pathlib import Path

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.frontend import mount_frontend


class FrontendServingTests(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        dist = Path(self.folder.name)
        (dist / "index.html").write_text("<!doctype html><title>SignSync</title>", encoding="utf-8")
        (dist / "assets").mkdir()
        (dist / "assets" / "app.js").write_text("console.log(1)", encoding="utf-8")
        (dist / "vision").mkdir()
        (dist / "vision" / "runtime.wasm").write_bytes(b"\0asm")
        app = FastAPI()

        @app.get("/api/ping")
        def ping():
            return {"ok": True}

        mount_frontend(app, str(dist))
        self.client = TestClient(app)

    def tearDown(self):
        self.folder.cleanup()

    def test_api_routes_win_over_the_app(self):
        self.assertEqual(self.client.get("/api/ping").json(), {"ok": True})

    def test_app_routes_fall_back_to_index(self):
        for path in ["/", "/live", "/summary/abc-123", "/privacy"]:
            response = self.client.get(path)
            self.assertEqual(response.status_code, 200, path)
            self.assertIn("<title>SignSync</title>", response.text)
            self.assertEqual(response.headers["cache-control"], "no-cache")

    def test_assets_have_working_content_types(self):
        self.assertTrue(self.client.get("/assets/app.js").headers["content-type"].startswith("text/javascript"))
        self.assertEqual(self.client.get("/vision/runtime.wasm").headers["content-type"], "application/wasm")

    def test_missing_build_is_a_clear_error(self):
        with tempfile.TemporaryDirectory() as empty:
            with self.assertRaises(RuntimeError) as error:
                mount_frontend(FastAPI(), empty)
            self.assertIn("npm run build", str(error.exception))


if __name__ == "__main__":
    unittest.main()
