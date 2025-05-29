# backend/crud.py

from sqlalchemy.orm import Session
from . import models, schemas
from .utils.versioning import get_next_version

def create_prompt(db: Session, prompt: schemas.PromptCreate, parent_id: int = None):
    version = get_next_version(db, prompt.user, prompt.content, parent_id)
    db_prompt = models.Prompt(
        user=prompt.user,
        content=prompt.content,
        version=version,
        parent_id=parent_id
    )
    db.add(db_prompt)
    db.commit()
    db.refresh(db_prompt)
    return db_prompt

def get_prompts(db: Session, skip=0, limit=100):
    return db.query(models.Prompt).offset(skip).limit(limit).all()

def search_prompts(db: Session, text=None, user=None, version=None, start_date=None, end_date=None):
    query = db.query(models.Prompt)
    if text:
        query = query.filter(models.Prompt.content.contains(text))
    if user:
        query = query.filter(models.Prompt.user == user)
    if version:
        query = query.filter(models.Prompt.version == version)
    if start_date:
        query = query.filter(models.Prompt.created_at >= start_date)
    if end_date:
        query = query.filter(models.Prompt.created_at <= end_date)
    return query.all()
