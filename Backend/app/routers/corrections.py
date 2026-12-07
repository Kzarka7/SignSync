from fastapi import APIRouter, HTTPException, Response

from app import db
from app.models.history import SignCorrection

# Sign corrections from Live Conversation (one per recognized sign).
router = APIRouter(prefix="/corrections", tags=["corrections"])


@router.get("", response_model=list[SignCorrection])
def list_corrections():
    return db.list_corrections()


@router.put("/{message_id}", response_model=SignCorrection)
def save_correction(message_id: str, correction: SignCorrection):
    if correction.messageId != message_id:
        raise HTTPException(status_code=400, detail="Message id in the URL and body differ")
    payload = correction.model_dump()
    if not db.upsert_correction(payload):
        raise HTTPException(status_code=410, detail="Correction was deleted")
    return payload


@router.delete("/{message_id}", status_code=204)
def delete_correction(message_id: str):
    db.delete_correction(message_id)
    return Response(status_code=204)


@router.delete("", status_code=204)
def clear_corrections():
    db.clear_corrections()
    return Response(status_code=204)
