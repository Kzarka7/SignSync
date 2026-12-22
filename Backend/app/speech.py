"""Offline speech-to-text on this computer (owner 2026-12-17, plan step 2).

The Live microphone normally uses the browser's speech recognition. When the owner turns on Whisper (Settings >
Speech output), or there is no internet, the browser records the audio and sends it here, and a local Whisper model
(faster-whisper) turns it into text. Nothing leaves the PC.

Two models (owner 2026-12-17, option A): a fast one for the live words while the person talks, and a more
accurate one for the final pass when the mic stops, which is the text that gets sent. On a laptop CPU "small" is
about real time (6 s per 5 s of speech), too slow for live updates but fine for one final read. With an NVIDIA GPU
(CUDA) both run several times faster.

faster-whisper is optional: without it (or without the model files) `status()` says why. Models load on first use
and stay loaded.

GPU on Windows (plan E1, deployment PC with a GTX 1050 Ti): the ctranslate2 wheel lacks NVIDIA's cuBLAS 12.
`scripts/install-offline-speech.ps1 -Cuda` pip-installs it into `<site-packages>/nvidia/*/bin`, and `_add_cuda_dlls`
puts that folder on the DLL search path before ctranslate2 loads, so no CUDA Toolkit install is needed.
`cuda_check()` reports what was found. cuBLAS is only opened by the first transcription, so `_open` runs a short one
on the GPU (`_try_gpu`) and falls back to the CPU if it fails; `status()` saying cuda means that worked.
"""

from __future__ import annotations

import io
import logging
import math
import os
import sys
import threading
from dataclasses import dataclass
from pathlib import Path

from app.core.config import settings

log = logging.getLogger(__name__)

# Microphone language (speechOutputSettings.inputLanguage) -> Whisper language code. Filipino is Tagalog ("tl").
WHISPER_LANGUAGES = {"en": "en", "fil": "tl"}

# whisper_final_model "auto": the most accurate of these that is downloaded, else the live model.
AUTO_FINAL_MODELS = ("small",)

_lock = threading.Lock()
_models: dict[str, object] = {}
_missing: set[str] = set()
_device: str | None = None
# Kept for tests and older callers: the live model once loaded.
_model = None


@dataclass
class Transcript:
    text: str
    language: str
    # 0-100, from the segments' average log probability; None when Whisper gave no segments.
    confidence: float | None
    # The Whisper model that read this audio ("base", "small"), so saved Live messages record it (plan F3).
    model: str | None = None


# Plan E1: NVIDIA DLL folders from the pip wheels (nvidia-cublas-cu12), added once per process.
_IS_WINDOWS = os.name == "nt"
_dll_lock = threading.Lock()
_dll_handles: list = []  # os.add_dll_directory handles: a folder leaves the search path when its handle closes
_cuda_dirs: list[str] | None = None
# The libraries CTranslate2 4.9 loads for Whisper on the GPU (cuBLAS 12; its Windows build no longer uses cuDNN).
CUDA_DLLS = ("cublas64_12.dll", "cublasLt64_12.dll")


def _nvidia_dll_dirs(roots: list[str] | None = None) -> list[str]:
    """Every `<root>/nvidia/*/bin` folder holding a DLL, for each site-packages folder on sys.path (or `roots`)."""
    found, seen = [], set()
    for root in roots if roots is not None else sys.path:
        base = Path(root or ".") / "nvidia"
        if not base.is_dir():
            continue
        for folder in sorted(base.glob("*/bin")):
            key = os.path.normcase(str(folder.resolve()))
            if key not in seen and folder.is_dir() and any(folder.glob("*.dll")):
                seen.add(key)
                found.append(str(folder.resolve()))
    return found


def _add_cuda_dlls(roots: list[str] | None = None) -> list[str]:
    """On Windows, put the pip NVIDIA DLL folders on the search path (os.add_dll_directory and the front of PATH)
    before ctranslate2 loads. Runs once per process; later calls return the folders added the first time."""
    global _cuda_dirs
    with _dll_lock:
        if _cuda_dirs is not None:
            return _cuda_dirs
        if not _IS_WINDOWS:
            _cuda_dirs = []
            return _cuda_dirs
        folders = _nvidia_dll_dirs(roots)
        for folder in folders:
            try:
                _dll_handles.append(os.add_dll_directory(folder))
            except OSError as error:
                log.warning("Could not add %s to the DLL search path (%s).", folder, error)
        # PATH too: CTranslate2 and cuBLAS open their libraries (cublas64_12, cublasLt64_12) by plain name.
        path = os.environ.get("PATH", "").split(os.pathsep)
        on_path = {os.path.normcase(p) for p in path if p}
        new = [f for f in folders if os.path.normcase(f) not in on_path]
        if new:
            os.environ["PATH"] = os.pathsep.join(new + path)
        if folders:
            log.info("NVIDIA libraries for Whisper: %s", ", ".join(folders))
        _cuda_dirs = folders
        return _cuda_dirs


def cuda_check() -> dict:
    """What the GPU path sees (install script, DEPLOYMENT.md): CUDA devices, the compute types CTranslate2 offers on
    them, whether the configured one is among them, which NVIDIA DLLs load, and the folders added for them."""
    folders = _add_cuda_dlls()
    result = {"cuda_devices": 0, "cuda_compute_types": [], "compute_type": settings.whisper_compute_type,
              "compute_type_ok": False, "dll_folders": folders, "dlls": {}, "error": None}
    try:
        import ctranslate2

        result["cuda_devices"] = ctranslate2.get_cuda_device_count()
        if result["cuda_devices"]:
            result["cuda_compute_types"] = sorted(ctranslate2.get_supported_compute_types("cuda"))
    except Exception as error:  # no ctranslate2, no driver
        result["error"] = str(error)
    if _IS_WINDOWS:
        import ctypes

        for name in CUDA_DLLS:
            try:
                ctypes.WinDLL(name)
                result["dlls"][name] = True
            except OSError:
                result["dlls"][name] = False
    result["compute_type_ok"] = settings.whisper_compute_type in result["cuda_compute_types"]
    return result


def _engine_installed() -> bool:
    _add_cuda_dlls()
    try:
        import faster_whisper  # noqa: F401
    except ImportError:
        return False
    return True


def _pick_device() -> str:
    """'cuda' when settings ask for it, or 'auto' and CTranslate2 sees an NVIDIA GPU; otherwise 'cpu'."""
    _add_cuda_dlls()
    if settings.whisper_device != "auto":
        return settings.whisper_device
    try:
        import ctranslate2

        return "cuda" if ctranslate2.get_cuda_device_count() > 0 else "cpu"
    except Exception:
        return "cpu"


def _try_gpu(model) -> None:
    """One second of silence through the whole model. Loading works without cuBLAS or on a chip the build does not
    cover; only running it shows that, and then every reply would fail. Raises what the GPU raised."""
    import numpy as np

    segments, _info = model.transcribe(np.zeros(16000, dtype=np.float32), language="en", beam_size=1,
                                       vad_filter=False, condition_on_previous_text=False)
    list(segments)  # transcribe() is lazy: the model runs when the segments are read


def _open(name: str):
    """One Whisper model, loaded once (caller holds _lock). Raises with a readable reason if it is missing."""
    global _device
    if name in _models:
        return _models[name]
    _add_cuda_dlls()
    from faster_whisper import WhisperModel

    device = _device or _pick_device()
    options = dict(compute_type=settings.whisper_compute_type, download_root=settings.whisper_dir,
                   # Offline: only model files already on disk (scripts/install-offline-speech.ps1 downloads them).
                   local_files_only=True)
    try:
        model = WhisperModel(name, device=device, **options)
        if device == "cuda":
            _try_gpu(model)
    except Exception as error:
        if device != "cuda":
            raise
        # GPU found but its CUDA libraries are missing or too old, or its memory is full: the CPU still works.
        log.warning("Whisper could not use the GPU (%s); using the CPU.", error)
        device = "cpu"
        model = WhisperModel(name, device=device, **options)
    _device = device
    _models[name] = model
    return model


def _final_name() -> str:
    if settings.whisper_final_model != "auto":
        return settings.whisper_final_model
    for name in AUTO_FINAL_MODELS:
        if name in _models:
            return name
        if name in _missing:
            continue
        try:
            _open(name)
            return name
        except Exception:
            _missing.add(name)
    return settings.whisper_model


def _load(final: bool = False):
    """The live model, or the final-pass model. Raises RuntimeError with a readable reason."""
    global _model
    with _lock:
        if not _models and _model is not None:  # a stand-in set directly (tests)
            return _model
        if not _engine_installed():
            raise RuntimeError("faster-whisper is not installed on the SignSync server.")
        try:
            live = _open(settings.whisper_model)
        except Exception as error:  # missing files, bad path
            raise RuntimeError(
                f"The Whisper model '{settings.whisper_model}' is not on this computer yet ({error}).") from error
        _model = live
        if not final:
            return live
        try:
            return _open(_final_name())
        except Exception:
            return live


def status() -> dict:
    if not _engine_installed() and _model is None:
        return {"available": False, "model": settings.whisper_model,
                "reason": "faster-whisper is not installed on the SignSync server."}
    try:
        _load(final=True)
    except RuntimeError as error:
        return {"available": False, "model": settings.whisper_model, "reason": str(error)}
    with _lock:
        final = _final_name() if _models else settings.whisper_model
    return {"available": True, "model": settings.whisper_model, "final_model": final,
            "device": _device or "cpu", "loaded": True}


def confidence_from(avg_logprobs: list[float]) -> float | None:
    if not avg_logprobs:
        return None
    mean = sum(avg_logprobs) / len(avg_logprobs)
    return round(max(0.0, min(1.0, math.exp(mean))) * 100, 1)


# Plan E2: Whisper reads at most about 224 prompt tokens and keeps the end; this keeps the prompt well inside that.
MAX_HINT_CHARS = 700


# Plan E1/E2 (owner, 2026-12-21): the hint only for models that use it well. On the A2 set (40 clips) it lowered
# Whisper small's error rate (English 10.3 -> 9.4%, Filipino 43.7 -> 42.1%) but raised base's in English
# (16.2 -> 23.9%): the small models copy prompt words into the text. Judged by model size, not by speaker.
HINT_SKIPPED_MODELS = ("tiny", "base")


def hint_helps(model_name: str | None) -> bool:
    """False for tiny/base models (by name or folder name, ".en" variants included); True otherwise or unknown."""
    if not model_name:
        return True
    name = model_name.replace("\\", "/").rstrip("/").rsplit("/", 1)[-1].lower()
    name = name.removeprefix("faster-whisper-").removesuffix(".en")
    return name not in HINT_SKIPPED_MODELS


def vocabulary_prompt(language: str, words: list[str], model_name: str | None = None) -> str | None:
    """The initial prompt that nudges Whisper toward words SignSync can sign.

    `words` are the sign words in the microphone language, sent by the browser (it holds the English and Filipino
    lexicon, signWords.ts). English adds the quick phrases. The words go last, since Whisper keeps the end of a long
    prompt. None when the hint is off, the model is one it does not help (hint_helps), or there is nothing to say.
    """
    if not settings.whisper_vocabulary_hint or not hint_helps(model_name):
        return None
    seen: set[str] = set()
    clean = []
    for word in words:
        word = " ".join(word.split())[:40]
        if word and word.lower() not in seen:
            seen.add(word.lower())
            clean.append(word)
    parts = []
    if language == "en":
        from app.data.phrases import PHRASES
        parts.append(" ".join(p.text.rstrip(".?!") + "." for p in PHRASES))
    if clean:
        parts.append(", ".join(clean) + ".")
    prompt = " ".join(parts)
    return prompt[-MAX_HINT_CHARS:].lstrip(" ,.") if prompt else None


def transcribe(audio: bytes, language: str, final: bool = False, words: list[str] | None = None) -> Transcript:
    """Audio as the browser recorded it (webm/opus or wav); faster-whisper decodes it with PyAV.

    Partial passes (while the person talks) use the live model with greedy decoding to keep up; the final pass,
    when the mic stops, uses the final model with beam search, and is the text that gets sent.
    """
    model = _load(final=final)
    code = WHISPER_LANGUAGES.get(language, "en")
    segments, _info = model.transcribe(
        io.BytesIO(audio),
        language=code,
        # Silence and room noise make Whisper invent words ("Thank you."); the built-in voice detector drops them.
        vad_filter=True,
        beam_size=5 if final else 1,
        condition_on_previous_text=False,
        initial_prompt=vocabulary_prompt(language, words or [], _name_of(model)),
    )
    parts, logprobs = [], []
    for segment in segments:
        parts.append(segment.text.strip())
        logprobs.append(segment.avg_logprob)
    return Transcript(text=" ".join(p for p in parts if p), language=language, confidence=confidence_from(logprobs),
                      model=_name_of(model))


def _name_of(model) -> str:
    """The name a loaded model was opened under; a stand-in set directly (tests) counts as the live model."""
    with _lock:
        return next((name for name, loaded in _models.items() if loaded is model), settings.whisper_model)
