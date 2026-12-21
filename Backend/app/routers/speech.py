from fastapi import APIRouter, HTTPException, Query, Request
from starlette.concurrency import run_in_threadpool

import logging

from app import speech

logger = logging.getLogger("signsync.speech")
router = APIRouter(prefix="/speech", tags=["speech"])

# A Live reply is a few seconds; this caps a stuck recorder (about 2 minutes of opus audio).
MAX_AUDIO_BYTES = 4 * 1024 * 1024


# Whether offline speech-to-text works on this computer (frontend: localSpeechRecognition.ts).
@router.get("/status")
def get_status():
    return speech.status()


# The request body is the recorded audio itself (webm/opus from MediaRecorder), not a form upload.
@router.post("/transcribe")
async def transcribe(request: Request, language: str = Query("en", pattern="^(en|fil)$"), final: bool = Query(False),
                     hint: str = Query("", max_length=4000)):
    # Plan E2: the sign words for this language, comma separated (speechEngine.ts).
    # (A direct call without the argument gets the Query default object, not a string: no words.)
    words = [word for word in hint.split(",") if word.strip()] if isinstance(hint, str) else []
    audio = await request.body()
    if not audio:
        raise HTTPException(status_code=400, detail="No audio.")
    if len(audio) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="Audio too long.")
    try:
        result = await run_in_threadpool(speech.transcribe, audio, language, final, words)
    except RuntimeError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    except ValueError as error:
        # PyAV's InvalidDataError (a ValueError): the body is not audio it can decode
        logger.warning("Transcription input was not readable audio: %s", error)
        raise HTTPException(status_code=400, detail="Could not read the audio. Record the reply again.") from error
    return {"text": result.text, "language": result.language, "confidence": result.confidence, "model": result.model}
