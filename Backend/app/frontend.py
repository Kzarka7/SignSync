"""Serve the built frontend (Frontend/dist) from the backend for PC deployment.

Turned on by SIGNSYNC_SERVE_FRONTEND=1 (scripts/start-signsync.ps1 sets it).
Unknown paths such as /live or /summary/abc return index.html so the React
router can handle them. API, WebSocket and /health routes are registered
first, so they are never shadowed.
"""

from __future__ import annotations

import mimetypes
from pathlib import Path

from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.staticfiles import StaticFiles

DEFAULT_DIST = Path(__file__).resolve().parents[2] / "Frontend" / "dist"

# Windows can map these from the registry to text/plain, which breaks module
# scripts and WebAssembly streaming (MediaPipe).
for extension, kind in {".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
                        ".wasm": "application/wasm", ".json": "application/json",
                        ".task": "application/octet-stream", ".glb": "model/gltf-binary"}.items():
    mimetypes.add_type(kind, extension)


class SinglePageApp(StaticFiles):
    async def get_response(self, path, scope):
        try:
            response = await super().get_response(path, scope)
        except StarletteHTTPException as error:
            if error.status_code != 404:
                raise
            return await self._index(scope)
        if response.status_code == 404:
            return await self._index(scope)
        if path in ("", ".", "index.html"):
            response.headers["Cache-Control"] = "no-cache"
        return response

    async def _index(self, scope):
        response = await super().get_response("index.html", scope)
        response.headers["Cache-Control"] = "no-cache"
        return response


def frontend_dist(configured: str | None) -> Path:
    return Path(configured) if configured else DEFAULT_DIST


def mount_frontend(app, configured_dist: str | None) -> Path:
    dist = frontend_dist(configured_dist)
    if not (dist / "index.html").is_file():
        raise RuntimeError(f"SIGNSYNC_SERVE_FRONTEND is on but {dist / 'index.html'} is missing. "
                           "Build it first: cd Frontend; npm run build (start-signsync.ps1 does this).")
    app.mount("/", SinglePageApp(directory=dist, html=True), name="frontend")
    return dist
