"""Offline speech-to-text on this computer (owner 2026-12-17, plan step 2).

The Live microphone normally uses the browser's speech recognition. When there is no internet, or the owner
chooses "On this computer", the browser records the audio and sends it here, and a local Whisper model
(faster-whisper) turns it into text. Nothing leaves the PC.

faster-whisper is optional: without it (or without the model files) `status()` says why, and the frontend
falls back to the browser. The model loads on first use and stays loaded.
"""

from __future__ import annotations

import io
import math
import threading
from dataclasses import dataclass

from app.core.config import settings

# Microphone language (speechOutputSettings.inputLanguage) -> Whisper language code. Filipino is Tagalog ("tl").
WHISPER_LANGUAGES = {"en": "en", "fil": "tl"}

_lock = threading.Lock()
_model = None
_load_error: str | None = None


@dataclass
class Transcript:
    text: str
    language: str
    # 0-100, from the segments' average log probability; None when Whisper gave no segments.
    confidence: float | None


def _engine_installed() -> bool:
    try:
        import faster_whisper  # noqa: F401
    except ImportError:
        return False
    return True


def _load():
    """The Whisper model, loaded once. Raises RuntimeError with a readable reason."""
    global _model, _load_error
    with _lock:
        if _model is not None:
            return _model
        if not _engine_installed():
            raise RuntimeError("faster-whisper is not installed on the SignSync server.")
        from faster_whisper import WhisperModel

        try:
            _model = WhisperModel(
                settings.whisper_model,
                device="cpu",
                compute_type=settings.whisper_compute_type,
                download_root=settings.whisper_dir,
                # Offline: only use model files already on disk (scripts/install-offline-speech.ps1 downloads them).
                local_files_only=True,
            )
        except Exception as error:  # missing files, bad path
            _load_error = f"The Whisper model '{settings.whisper_model}' is not on this computer yet ({error})."
            raise RuntimeError(_load_error) from error
        _load_error = None
        return _model


def status() -> dict:
    if not _engine_installed():
        return {"available": False, "model": settings.whisper_model,
                "reason": "faster-whisper is not installed on the SignSync server."}
    if _model is not None:
        return {"available": True, "model": settings.whisper_model, "loaded": True}
    try:
        _load()
    except RuntimeError as error:
        return {"available": False, "model": settings.whisper_model, "reason": str(error)}
    return {"available": True, "model": settings.whisper_model, "loaded": True}


def confidence_from(avg_logprobs: list[float]) -> float | None:
    if not avg_logprobs:
        return None
    mean = sum(avg_logprobs) / len(avg_logprobs)
    return round(max(0.0, min(1.0, math.exp(mean))) * 100, 1)


def transcribe(audio: bytes, language: str, final: bool = False) -> Transcript:
    """Audio as the browser recorded it (webm/opus or wav); faster-whisper decodes it with PyAV.

    Partial passes (while the person talks) use greedy decoding to keep up; the final pass, when the mic stops,
    uses beam search, which is slower but more accurate, and is the text that gets sent.
    """
    model = _load()
    code = WHISPER_LANGUAGES.get(language, "en")
    segments, _info = model.transcribe(
        io.BytesIO(audio),
        language=code,
        # Silence and room noise make Whisper invent words ("Thank you."); the built-in voice detector drops them.
        vad_filter=True,
        beam_size=5 if final else 1,
        condition_on_previous_text=False,
    )
    parts, logprobs = [], []
    for segment in segments:
        parts.append(segment.text.strip())
        logprobs.append(segment.avg_logprob)
    return Transcript(text=" ".join(p for p in parts if p), language=language, confidence=confidence_from(logprobs))
