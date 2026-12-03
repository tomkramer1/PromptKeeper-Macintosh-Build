# backend/utils/versioning.py
from sqlalchemy import func
import sys
import os
sys.path.append(os.path.dirname(os.path.dirname(__file__)))
import models

def get_next_version(db, content: str, parent_id: int | None = None) -> int:
    """
    Calculate the next version number.

    • If `parent_id` is given → all children of that parent share one
      version sequence.
    • Else → we version by exact content match (same behaviour as before,
      just without a per-user scope).
    """
    q = db.query(func.max(models.Prompt.version).label("maxv"))
    if parent_id:
        q = q.filter(models.Prompt.parent_id == parent_id)
    else:
        q = q.filter(models.Prompt.content == content)

    current = q.scalar() or 0
    return current + 1
