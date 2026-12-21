"""Quality sweep task 4: bad, empty or huge requests get a clean 4xx or an error message, never a 500 or a dead socket.

Run from Backend/:  ..\\.venv-gru\\Scripts\\python.exe -m unittest tests.test_robustness
Everything runs against a temporary SQLite file and fake recognizers / a fake Whisper model, so the owner's
database and the real models are never touched.
"""

import io
import json
import threading
import time
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app import speech
from app.main import app
try:  # discover -s tests puts tests/ on the path; -m unittest tests.test_robustness does not
    from test_history_api import TemporaryDatabase, correction, session
    from test_recognition import capture
except ImportError:
    from tests.test_history_api import TemporaryDatabase, correction, session
    from tests.test_recognition import capture


class HttpRobustnessTests(TemporaryDatabase):
    def setUp(self):
        super().setUp()
        # raise_server_exceptions=False: a crash shows up as a 500 response, the way the browser would see it.
        self.client = TestClient(app, raise_server_exceptions=False)
        self.client.__enter__()

    def tearDown(self):
        self.client.__exit__(None, None, None)
        super().tearDown()

    def assertClientError(self, response, *codes):
        self.assertIn(response.status_code, codes or range(400, 500), response.text[:300])

    def test_sessions_bad_bodies(self):
        url = "/api/sessions/s1"
        self.assertClientError(self.client.put(url), 422)  # no body
        self.assertClientError(self.client.put(url, content=b"not json", headers={"content-type": "application/json"}), 422)
        self.assertClientError(self.client.put(url, json=[]), 422)
        self.assertClientError(self.client.put(url, json={**session("s1", "2026-12-21T10:00:00Z"), "messages": "abc"}), 422)
        self.assertClientError(self.client.put(url, json={**session("s1", "2026-12-21T10:00:00Z"), "durationSeconds": -5}), 422)
        self.assertClientError(self.client.put(url, json={**session("s1", "2026-12-21T10:00:00Z"), "conversationType": "x"}), 422)
        self.assertClientError(self.client.put(url, json=session("other", "2026-12-21T10:00:00Z")), 400)
        long_id = "x" * 201
        self.assertClientError(self.client.put(f"/api/sessions/{long_id}", json=session(long_id, "2026-12-21T10:00:00Z")), 422)

    def test_sessions_unknown_ids_and_bad_queries(self):
        self.assertClientError(self.client.get("/api/sessions/nope"), 404)
        self.assertEqual(self.client.delete("/api/sessions/nope").status_code, 204)  # idempotent by design
        for query in ("0", "1001", "abc", "-1"):
            self.assertClientError(self.client.get(f"/api/sessions?limit={query}"), 422)
        self.assertEqual(self.client.get("/api/sessions/%E2%9C%93%20%2F..").status_code, 404)

    def test_large_sessions_are_stored_not_crashed(self):
        # A long real session is legitimate (a 45-minute Live session); 1 MB and 10 MB must not give a 500.
        for size in (1_000_000, 10_000_000):
            body = session(f"big{size}", "2026-12-21T10:00:00Z")
            body["messages"] = [{**body["messages"][0], "id": f"m{i}", "text": "x" * 1000} for i in range(size // 1100)]
            response = self.client.put(f"/api/sessions/big{size}", json=body)
            self.assertEqual(response.status_code, 200, response.text[:300])
            self.assertEqual(len(self.client.get(f"/api/sessions/big{size}").json()["messages"]), len(body["messages"]))

    def test_corrections_phrases_and_data(self):
        self.assertClientError(self.client.put("/api/corrections/m1", json={"messageId": "m1"}), 422)
        self.assertClientError(self.client.put("/api/corrections/m1", json=correction("m2")), 400)
        self.assertClientError(self.client.put("/api/corrections/m1", content=b"{", headers={"content-type": "application/json"}), 422)
        self.assertEqual(self.client.delete("/api/corrections/nope").status_code, 204)
        self.assertClientError(self.client.get("/api/phrases?category=bogus"), 422)
        self.assertEqual(self.client.get("/api/data").status_code, 200)  # read only; DELETE /api/data is never called here
        self.assertEqual(self.client.get("/api/device/status").status_code, 200)
        self.assertClientError(self.client.get("/api/does-not-exist"), 404)
        self.assertClientError(self.client.post("/api/sessions"), 405)


class FakeWhisper:
    """Decodes the audio with PyAV exactly as faster-whisper does, then returns no speech."""

    def transcribe(self, audio, **_):
        from faster_whisper.audio import decode_audio
        decode_audio(audio)
        return [], None


class SpeechRobustnessTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app, raise_server_exceptions=False)

    def post(self, body: bytes, query: str = ""):
        return self.client.post("/api/speech/transcribe" + query, content=body, headers={"content-type": "audio/webm"})

    def test_empty_huge_and_bad_parameters(self):
        self.assertEqual(self.post(b"").status_code, 400)
        self.assertEqual(self.post(b"\0" * (4 * 1024 * 1024 + 1)).status_code, 413)
        self.assertEqual(self.post(b"x", "?language=de").status_code, 422)
        self.assertEqual(self.post(b"x", "?final=maybe").status_code, 422)
        self.assertEqual(self.post(b"x", "?hint=" + "a" * 4001).status_code, 422)

    def test_non_audio_file_is_a_400_not_a_500(self):
        with patch.object(speech, "_load", return_value=FakeWhisper()):
            for body in (b"not audio at all", b"\x1aE\xdf\xa3" + b"\0" * 50, json.dumps({"a": 1}).encode()):
                response = self.post(body)
                self.assertEqual(response.status_code, 400, response.text[:300])
                self.assertIn("audio", response.json()["detail"].lower())

    def test_engine_missing_is_a_503(self):
        with patch.object(speech, "_load", side_effect=RuntimeError("faster-whisper is not installed on the SignSync server.")):
            response = self.post(b"x")
        self.assertEqual(response.status_code, 503)


class Recognizer:
    members = [("test",)]
    model_id = "fake"

    def __init__(self, delay: float = 0.0, fail: bool = False):
        self.delay, self.fail, self.calls = delay, fail, 0

    def predict(self, request):
        from app.recognition import validate_capture
        validate_capture(request)
        time.sleep(self.delay)
        if self.fail:
            raise RuntimeError("model blew up")
        self.calls += 1
        return {"requestId": request.requestId, "label": "HELLO"}


def bad_capture(**changes):
    payload = capture()
    payload.update(changes)
    return payload


class SocketRobustnessTests(unittest.TestCase):
    def open(self, recognizer, query=""):
        self.patch = patch("app.ws.translate.get_recognizer", return_value=recognizer)
        self.patch.start()
        self.addCleanup(self.patch.stop)
        client = TestClient(app)
        socket = client.websocket_connect("/ws/translate" + query)
        socket.__enter__()
        self.addCleanup(self.close, socket)
        self.assertEqual(socket.receive_json()["payload"]["state"], "loading")
        self.assertEqual(socket.receive_json()["payload"]["state"], "ready")
        return socket

    @staticmethod
    def close(socket):
        try:
            socket.__exit__(None, None, None)
        except Exception:
            pass

    def assertError(self, socket, contains=""):
        event = socket.receive_json()
        self.assertEqual(event["type"], "error", event)
        self.assertIn(contains, event["payload"]["message"])
        return event

    def assertStillWorks(self, socket, recognizer, request_id):
        before = recognizer.calls
        socket.send_json({"type": "sign", "payload": bad_capture(requestId=request_id)})
        self.assertEqual(socket.receive_json()["type"], "prediction")
        self.assertEqual(recognizer.calls, before + 1)

    def test_bad_messages_get_errors_and_the_socket_stays_usable(self):
        recognizer = Recognizer()
        socket = self.open(recognizer)
        frames = capture()["frames"]
        nan_frames = json.loads(json.dumps(frames))
        nan_frames[0]["features"][0] = float("nan")
        no_hands = json.loads(json.dumps(frames))
        for frame in no_hands:
            frame["features"][36] = frame["features"][100] = 0
        cases = [
            ("{", ""),  # malformed JSON
            ("null", "request object"),
            (json.dumps({"type": "nope"}), "Unknown recognition request"),
            (json.dumps({"type": "sign"}), "Malformed"),  # no payload
            (json.dumps({"type": "sign", "payload": bad_capture(frames=[])}), "Malformed"),
            (json.dumps({"type": "sign", "payload": bad_capture(frames=[{**f, "timestamp": i * 10} for i, f in enumerate(frames * 21)])}), "Malformed"),  # 252 > 240 frames
            (json.dumps({"type": "sign", "payload": bad_capture(requestId=5)}), "Malformed"),
            (json.dumps({"type": "sign", "payload": bad_capture(requestId={"a": 1})}), "Malformed"),
            (json.dumps({"type": "sign", "payload": bad_capture(featureOrder=["x"] * 164)}), "Feature schema"),
            (json.dumps({"type": "sign", "payload": bad_capture(frames=nan_frames)}), "Malformed"),
            ('{"type": "sign", "payload": ' + json.dumps(capture()).replace('"features": [0.0', '"features": [NaN', 1) + "}", "Malformed"),
            (json.dumps({"type": "sign", "payload": bad_capture(frames=no_hands)}), "hands visible"),
        ]
        for i, (text, contains) in enumerate(cases):
            with self.subTest(case=i):
                socket.send_text(text)
                self.assertError(socket, contains)
        socket.send_json({"type": "control", "action": "unknown"})  # ignored, no reply
        self.assertStillWorks(socket, recognizer, "after-bad-input")
        socket.__exit__(None, None, None)

    def test_binary_frame_gets_an_error_not_a_crash(self):
        recognizer = Recognizer()
        socket = self.open(recognizer)
        socket.send_bytes(b"\x00\x01binary")
        self.assertError(socket, "")
        self.assertStillWorks(socket, recognizer, "after-binary")
        socket.__exit__(None, None, None)

    def test_inference_failure_reports_and_continues(self):
        recognizer = Recognizer(fail=True)
        socket = self.open(recognizer)
        socket.send_json({"type": "sign", "payload": capture()})
        self.assertError(socket, "Recognition failed")
        recognizer.fail = False
        self.assertStillWorks(socket, recognizer, "after-failure")
        socket.__exit__(None, None, None)

    def test_oversized_message_closes_with_1009(self):
        # 10,000 frames is about 8 MB: closed as too big before it is parsed.
        socket = self.open(Recognizer())
        socket.send_json({"type": "sign", "payload": bad_capture(frames=capture()["frames"] * 834)})
        with self.assertRaises(WebSocketDisconnect) as closed:
            socket.receive_json()
        self.assertEqual(closed.exception.code, 1009)

    def test_unknown_model_and_bad_diagnostics_flag(self):
        client = TestClient(app)
        for query in ("?model=nope", "?model=v5&diagnostics=1", "?model=lab-joint-v3-all", "?diagnostics=yes"):
            with self.subTest(query=query), client.websocket_connect("/ws/translate" + query) as socket:
                self.assertEqual(socket.receive_json()["type"], "error")
                with self.assertRaises(WebSocketDisconnect) as closed:
                    socket.receive_json()
                self.assertEqual(closed.exception.code, 1008)

    def test_disconnect_mid_request_leaves_the_server_clean(self):
        from app.ws.manager import manager
        recognizer = Recognizer(delay=0.5)
        errors = []
        with patch("app.ws.translate.logger") as logger:
            socket = self.open(recognizer)
            socket.send_json({"type": "sign", "payload": capture()})
            time.sleep(0.1)
            socket.__exit__(None, None, None)  # the browser tab closes while the model is still working
            time.sleep(0.8)
            errors = [call for call in logger.exception.call_args_list]
        self.assertEqual(errors, [], "a closed tab is not an inference failure")
        self.assertEqual(manager.active, [])
        # A new connection afterwards still works.
        fresh = Recognizer()
        socket = self.open(fresh)
        self.assertStillWorks(socket, fresh, "fresh")
        socket.__exit__(None, None, None)


if __name__ == "__main__":
    unittest.main()
