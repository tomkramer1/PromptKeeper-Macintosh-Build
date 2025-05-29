# backend/utils/versioning.py

from sqlalchemy.orm import Session
from .. import models

def get_next_version(db: Session, user: str, content: str, parent_id: int = None):
    latest = (
        db.query(models.Prompt)
        .filter(models.Prompt.user == user)
        .order_by(models.Prompt.version.desc())
        .first()
    )
    return (latest.version + 1) if latest else 1
