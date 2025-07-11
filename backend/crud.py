# backend/crud.py


from . import models, schemas
from .utils.versioning import get_next_version
from datetime import datetime
from sqlalchemy.orm import Session
from . import models

def create_prompt(db: Session, prompt: schemas.PromptCreate):
    user = getattr(prompt, "user", None)          # accept missing attr
    parent_id = getattr(prompt, "parent_id", None)

    version = get_next_version(db, user, prompt.content, parent_id)

    db_prompt = models.Prompt(
        title      = prompt.title,
        content    = prompt.content,
        version    = version,
        user       = user,
        parent_id  = parent_id,
    )
    db.add(db_prompt)
    db.commit()
    db.refresh(db_prompt)
    return db_prompt

def get_prompts(db: Session, skip=0, limit=100):
    return db.query(models.Prompt).offset(skip).limit(limit).all()





def search_prompts(
    db: Session,
    text: str = None,
    user: str = None,
    version: int = None,
    start_date: datetime = None,
    end_date: datetime = None,
    title: str = None
):
    query = db.query(models.Prompt)

    if text:
        query = query.filter(models.Prompt.content.contains(text))
    if user:
        query = query.filter(models.Prompt.user == user)
    if version:
        query = query.filter(models.Prompt.version == version)
    if title:
        query = query.filter(models.Prompt.title.contains(title))
    if start_date:
        query = query.filter(models.Prompt.created_at >= start_date)
    if end_date:
        query = query.filter(models.Prompt.created_at <= end_date)

    return query.all()
def get_all_prompts(db: Session):
    return db.query(models.Prompt).order_by(models.Prompt.created_at.desc()).all()

# ─────────────────────────────────────────────────────────────
def update_prompt(db: Session, prompt_id: int, upd: schemas.PromptUpdate) -> models.Prompt:
    row: models.Prompt | None = db.get(models.Prompt, prompt_id)
    if not row:
        raise HTTPException(404, "Prompt not found")

    row.title    = upd.title
    row.content  = upd.content
    row.version += 1            # auto-increment
    db.commit()
    db.refresh(row)
    return row



def get_prompts_by_user(db: Session, user_id: int):
    return db.query(models.Prompt).filter(models.Prompt.user_id == user_id).order_by(models.Prompt.created_at.desc()).all()
def delete_prompt(db: Session, prompt_id: int, owner: str | None = None) -> bool:
    """
    Delete a prompt by id.
    If owner is passed, only delete if prompt.user == owner.
    Returns True if something was deleted.
    """
    q = db.query(models.Prompt).filter(models.Prompt.id == prompt_id)
    if owner:
        q = q.filter(models.Prompt.user == owner)
    deleted = q.delete()
    db.commit()
    return bool(deleted)

