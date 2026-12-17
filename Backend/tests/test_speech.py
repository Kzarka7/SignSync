"""Offline speech-to-text route (app/speech.py), with a stand-in Whisper model.

Run from Backend/:  .venv\\Scripts\\python -m unittest tests.test_speech
faster-whisper itself is optional and not needed for these tests.
"""

import asyncio
import unittest
from types import SimpleNamespace
from unittest import mock

from fastapi import HTTPException

from app import speech
from app.routers import speech as speech_router


class FakeModel:
    def __init__(self):
        self.calls = []

    def transcribe(self, audio, **options):
        self.calls.append(options)
        return iter([SimpleNamespace(text=" Good morning.", avg_logprob=-0.1),
                     SimpleNamespace(text=" How can I help you? ", avg_logprob=-0.3)]), None


class FakeRequest:
    def __init__(self, body: bytes):
        self._body = body

    async def body(self):
        return self._body


class SpeechTests(unittest.TestCase):
    def tearDown(self):
        speech._model = None

    def test_filipino_uses_tagalog_and_joins_segments(self):
        model = FakeModel()
        speech._model = model
        result = speech.transcribe(b"audio", "fil")
        self.assertEqual(result.text, "Good morning. How can I help you?")
        self.assertEqual(model.calls[0]["language"], "tl")
        self.assertTrue(model.calls[0]["vad_filter"], "silence must not become invented words")
        self.assertAlmostEqual(result.confidence, 81.9, places=1)
        self.assertEqual(model.calls[0]["beam_size"], 1, "partial passes stay fast")

    def test_final_pass_uses_beam_search(self):
        model = FakeModel()
        speech._model = model
        speech.transcribe(b"audio", "en", final=True)
        self.assertEqual(model.calls[0]["beam_size"], 5)

    def test_route_returns_text_and_rejects_empty_audio(self):
        speech._model = FakeModel()
        body = asyncio.run(speech_router.transcribe(FakeRequest(b"audio"), language="en"))
        self.assertEqual(body["text"], "Good morning. How can I help you?")
        with self.assertRaises(HTTPException) as empty:
            asyncio.run(speech_router.transcribe(FakeRequest(b""), language="en"))
        self.assertEqual(empty.exception.status_code, 400)

    def test_missing_engine_is_reported_not_raised(self):
        with mock.patch.object(speech, "_engine_installed", return_value=False):
            status = speech.status()
            self.assertFalse(status["available"])
            self.assertIn("not installed", status["reason"])
            with self.assertRaises(HTTPException) as unavailable:
                asyncio.run(speech_router.transcribe(FakeRequest(b"audio"), language="en"))
            self.assertEqual(unavailable.exception.status_code, 503)

    def test_no_segments_means_no_confidence(self):
        self.assertIsNone(speech.confidence_from([]))


if __name__ == "__main__":
    unittest.main()
