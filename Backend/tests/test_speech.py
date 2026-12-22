"""Offline speech-to-text route (app/speech.py), with a stand-in Whisper model.

Run from Backend/:  .venv\\Scripts\\python -m unittest tests.test_speech
faster-whisper itself is optional and not needed for these tests.
"""

import asyncio
import tempfile
import unittest
from pathlib import Path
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
        speech._models.clear()
        speech._missing.clear()
        speech._device = None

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
        self.assertEqual(body["model"], speech.settings.whisper_model, "saved messages record which model read them")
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


    def test_final_pass_uses_small_when_downloaded_else_the_live_model(self):
        tried = []

        def fake_model(name, **options):
            tried.append(name)
            if name == "small":
                raise OSError("not downloaded")
            return FakeModel()

        fake_module = SimpleNamespace(WhisperModel=fake_model)
        with mock.patch.dict("sys.modules", {"faster_whisper": fake_module}), \
                mock.patch.object(speech.settings, "whisper_device", "cpu"):
            body = speech.status()
            self.assertEqual((body["model"], body["final_model"]), ("base", "base"))
            speech._model = None
            speech._models.clear()
            speech._missing.clear()
            tried.clear()
            fake_module.WhisperModel = lambda name, **options: (tried.append(name), FakeModel())[1]
            self.assertEqual(speech.status()["final_model"], "small")
            self.assertEqual(speech.transcribe(b"audio", "en", final=True).model, "small")
            self.assertEqual(speech.transcribe(b"audio", "en").model, "base")
        self.assertEqual(tried, ["base", "small"])

    # Plan E1: a model loads on the GPU without cuBLAS, and only fails when it runs.
    def test_gpu_is_only_reported_after_a_test_transcription_works(self):
        class NoCublas(FakeModel):
            def transcribe(self, audio, **options):
                def segments():
                    raise RuntimeError("Library cublas64_12.dll is not found or cannot be loaded")
                    yield
                return segments(), None

        for gpu_model, expected in ((FakeModel, "cuda"), (NoCublas, "cpu")):
            with self.subTest(expected=expected):
                self.tearDown()
                fake = SimpleNamespace(WhisperModel=lambda name, device, **options:
                                       gpu_model() if device == "cuda" else FakeModel())
                with mock.patch.dict("sys.modules", {"faster_whisper": fake}), \
                        mock.patch.object(speech.settings, "whisper_device", "cuda"):
                    with (self.assertLogs(speech.log, "WARNING") if expected == "cpu" else self.assertNoLogs(speech.log)):
                        body = speech.status()
                    self.assertEqual((body["available"], body["device"]), (True, expected))
                    self.assertEqual(speech.transcribe(b"audio", "en").text, "Good morning. How can I help you?")

    # Plan E2: the vocabulary hint.
    def test_english_prompt_has_the_quick_phrases_then_the_sign_words(self):
        prompt = speech.vocabulary_prompt("en", ["thank you", "Teacher", "teacher", "  school  "])
        self.assertIn("Please wait a moment.", prompt)
        self.assertTrue(prompt.endswith("thank you, Teacher, school."), "words last, duplicates and spaces dropped")

    def test_filipino_prompt_has_only_the_words(self):
        self.assertEqual(speech.vocabulary_prompt("fil", ["salamat", "guro"]), "salamat, guro.")

    def test_prompt_is_capped_and_keeps_the_end(self):
        prompt = speech.vocabulary_prompt("fil", [f"word{i}" for i in range(400)])
        self.assertLessEqual(len(prompt), speech.MAX_HINT_CHARS)
        self.assertTrue(prompt.endswith("word399."))

    def test_hint_can_be_turned_off(self):
        with mock.patch.object(speech.settings, "whisper_vocabulary_hint", False):
            self.assertIsNone(speech.vocabulary_prompt("en", ["yes"]))

    def test_transcribe_passes_the_prompt_to_whisper(self):
        model = FakeModel()
        speech._model = model
        with mock.patch.object(speech.settings, "whisper_model", "small"):
            asyncio.run(speech_router.transcribe(FakeRequest(b"audio"), language="fil", final=False, hint="salamat, guro"))
            self.assertEqual(model.calls[0]["initial_prompt"], "salamat, guro.")
            speech.transcribe(b"audio", "fil")
            self.assertIsNone(model.calls[1]["initial_prompt"], "no words, no English phrases: no prompt")

    # Plan E1/E2 (owner, 2026-12-21): A2 showed the hint hurts base in English, helps small.
    def test_hint_is_skipped_for_tiny_and_base_models(self):
        for name in ("base", "base.en", "tiny", "C:/models/faster-whisper-base", "models\\base.en\\"):
            self.assertFalse(speech.hint_helps(name), name)
        for name in (None, "", "small", "medium", "large-v3", "C:/models/faster-whisper-small"):
            self.assertTrue(speech.hint_helps(name), name)
        self.assertIsNone(speech.vocabulary_prompt("fil", ["salamat"], "base"))
        self.assertEqual(speech.vocabulary_prompt("fil", ["salamat"], "small"), "salamat.")

    def test_transcribe_with_base_sends_no_prompt(self):
        model = FakeModel()
        speech._model = model
        with mock.patch.object(speech.settings, "whisper_model", "base"):
            speech.transcribe(b"audio", "fil", words=["salamat"])
        self.assertIsNone(model.calls[0]["initial_prompt"])


class CudaDllTests(unittest.TestCase):
    """Plan E1: the pip NVIDIA library folders go on the DLL search path once, before ctranslate2 loads."""

    def setUp(self):
        self.saved = (speech._cuda_dirs, list(speech._dll_handles))
        speech._cuda_dirs = None
        self.root = tempfile.TemporaryDirectory()
        nvidia = Path(self.root.name) / "nvidia"
        for package, dll in (("cublas", "cublas64_12.dll"), ("cudnn", "cudnn64_9.dll"), ("nccl", None)):
            folder = nvidia / package / "bin"
            folder.mkdir(parents=True)
            if dll:
                (folder / dll).write_bytes(b"")
        (nvidia / "cuda_runtime").mkdir()  # no bin folder: skipped

    def tearDown(self):
        speech._cuda_dirs, speech._dll_handles[:] = self.saved
        self.root.cleanup()

    def test_folders_are_added_once_and_put_first_on_path(self):
        added = mock.Mock(side_effect=lambda folder: f"handle:{folder}")
        with mock.patch.object(speech, "_IS_WINDOWS", True), \
                mock.patch.object(speech.os, "add_dll_directory", added, create=True), \
                mock.patch.dict(speech.os.environ, {"PATH": "C:\\Windows"}):
            folders = speech._add_cuda_dlls([self.root.name, "C:/no/such/site-packages"])
            names = [Path(f).parent.name for f in folders]
            self.assertEqual(names, ["cublas", "cudnn"], "only nvidia/*/bin folders that hold a DLL")
            self.assertEqual(speech.os.environ["PATH"].split(speech.os.pathsep), [*folders, "C:\\Windows"])
            self.assertEqual(speech._add_cuda_dlls([self.root.name]), folders)
            self.assertEqual(added.call_count, 2, "a second call adds nothing")
            self.assertEqual(speech.os.environ["PATH"].count(folders[0]), 1)
        self.assertEqual(speech._dll_handles[-2:], [f"handle:{f}" for f in folders], "handles kept open")

    def test_nothing_is_added_off_windows(self):
        added = mock.Mock()
        with mock.patch.object(speech, "_IS_WINDOWS", False), \
                mock.patch.object(speech.os, "add_dll_directory", added, create=True):
            self.assertEqual(speech._add_cuda_dlls([self.root.name]), [])
        added.assert_not_called()

    def test_cuda_check_reports_devices_types_and_folders(self):
        fake = SimpleNamespace(get_cuda_device_count=lambda: 1,
                               get_supported_compute_types=lambda device: {"float32", "int8", "int8_float32"})
        with mock.patch.object(speech, "_IS_WINDOWS", False), \
                mock.patch.dict("sys.modules", {"ctranslate2": fake}), \
                mock.patch.object(speech.settings, "whisper_compute_type", "int8"):
            check = speech.cuda_check()
        self.assertEqual(check["cuda_devices"], 1)
        self.assertEqual(check["cuda_compute_types"], ["float32", "int8", "int8_float32"])
        self.assertTrue(check["compute_type_ok"])
        self.assertEqual(check["dll_folders"], [])
        self.assertIsNone(check["error"])


if __name__ == "__main__":
    unittest.main()
