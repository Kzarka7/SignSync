from fastapi import APIRouter, HTTPException, Query, Response

from app import db
from app.models.history import SavedSession

# Completed Live Conversation sessions (History). The frontend keeps a local
# copy and syncs it here - see Frontend/src/services/historySync.ts.
router = APIRouter(prefix="/sessions", tags=["sessions"])


@router.get("", response_model=list[SavedSession])
def list_sessions(limit: int | None = Query(default=None, ge=1, le=1000)):
    return db.list_sessions(limit)


@router.get("/{session_id}", response_model=SavedSession)
def get_session(session_id: str):
    session = db.get_session(session_id)
    if session is None:
        raise HTTPException(status_code=404, detail="Session not found")
    return session


@router.put("/{session_id}", response_model=SavedSession)
def save_session(session_id: str, session: SavedSession):
    if session.id != session_id:
        raise HTTPException(status_code=400, detail="Session id in the URL and body differ")
    payload = session.model_dump()
    if not db.upsert_session(payload):
        # 410: this session was deleted (maybe from another browser); the
        # frontend drops its old local copy instead of retrying.
        raise HTTPException(status_code=410, detail="Session was deleted")
    return payload


@router.delete("/{session_id}", status_code=204)
def delete_session(session_id: str):
    # Idempotent: deleting a session the server never had is not an error,
    # so an offline delete can be replayed safely.
    db.delete_session(session_id)
    return Response(status_code=204)


@router.delete("", status_code=204)
def clear_sessions():
    db.clear_sessions()
    return Response(status_code=204)
