from fastapi import APIRouter

from app import db
from app.backup import BACKUP_KEEP_DAYS, list_backups

# "Delete my data" (Frontend: Privacy page). Covers everything this server
# keeps about users: saved conversation sessions, sign corrections and the
# database backups. Landmarks sent over /ws/translate are used for
# recognition and not stored.
router = APIRouter(prefix="/data", tags=["privacy"])


@router.get("")
def stored_data():
    return {**db.count_records(), "backups": len(list_backups()), "backupKeepDays": BACKUP_KEEP_DAYS}


@router.delete("")
def delete_stored_data():
    return {"deleted": db.delete_all_user_data()}
