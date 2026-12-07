from fastapi import APIRouter

from app import db

# "Delete my data" (Frontend: Privacy page). Covers everything this server
# keeps about users: saved conversation sessions and sign corrections.
# Landmarks sent over /ws/translate are used for recognition and not stored.
router = APIRouter(prefix="/data", tags=["privacy"])


@router.get("")
def stored_data():
    return db.count_records()


@router.delete("")
def delete_stored_data():
    return {"deleted": db.delete_all_user_data()}
