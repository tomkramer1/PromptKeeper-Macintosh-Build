# backend/crud.py

from fastapi import HTTPException
from typing import List, Optional
from .utils.versioning import get_next_version
from datetime import datetime
from sqlalchemy.orm import Session
from . import models, schemas
from sqlalchemy import func

# backend/crud.py
def _normalise_tags(raw: Optional[schemas.TagsType]) -> Optional[str]:
    """
    Accept either  • None
                   • "tag1, tag2"
                   • ["tag1", "tag2"]
    ➜ return a *comma-separated* string with at most 5 trimmed, unique tags
    """
    if raw is None:
        return None

    # convert to list[str] first
    if isinstance(raw, str):
        pieces: List[str] = [t.strip() for t in raw.split(",")]
    elif isinstance(raw, list):
        pieces = [t.strip() for t in raw]
    else:                       # should never happen – Pydantic already validated
        pieces = []

    # remove empties, dedupe, keep max-5
    cleaned = []
    for tag in pieces:
        if tag and tag.lower() not in [t.lower() for t in cleaned]:
            cleaned.append(tag)
        if len(cleaned) == 5:
            break

    return ",".join(cleaned) if cleaned else None


def create_prompt(db: Session, prompt: schemas.PromptCreate) -> models.Prompt:
    """
    Insert a new Prompt row.
    • `get_next_version` now takes (db, content, parent_id)
    • `tags` may be str | list | None — always stored as comma-string
    """
    version = get_next_version(db, prompt.content, getattr(prompt, "parent_id", None))

    db_prompt = models.Prompt(
        title     = prompt.title,
        content   = prompt.content,
        version   = version,
        parent_id = getattr(prompt, "parent_id", None),
        tags      = _normalise_tags(prompt.tags),   # <- NEW helper
    )

    db.add(db_prompt)
    db.commit()
    db.refresh(db_prompt)
    return db_prompt
def get_prompts(db: Session, skip=0, limit=100):
    rows = (
        db.query(models.Prompt)
          .order_by(models.Prompt.created_at.desc())
          .offset(skip)
          .limit(limit)
          .all()
    )

    # --- NEW: coerce legacy list → comma-string --------------------
    for r in rows:
        if isinstance(r.tags, list):
            r.tags = ", ".join(r.tags)          # or "" for empty list
    # ----------------------------------------------------------------
    return rows





def search_prompts(                       # ← NEW -- add tag(s) params
    db: Session,
    text: Optional[str] = None,
    user: Optional[str] = None,
    version: Optional[int] = None,
    start_date: Optional[datetime] = None,
    end_date: Optional[datetime] = None,
    title: Optional[str] = None,
    tag: Optional[str] = None,            # single tag search
    tags: Optional[List[str]] = None,     # OR multiple tags
):
    """
    Return all prompts matching the supplied criteria.
    Tag support works for either:

      • a simple *comma-separated string* column called `tags`
      • or a proper many-to-many `Prompt.tags` relationship
        (Tag model with .name attribute)

    Adapt the tag-filter block to your actual schema as needed.
    """
    query = db.query(models.Prompt)

    # ───────── textual / scalar filters ───────────────────────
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

    # ───────── tag filters ────────────────────────────────────
    #
    # **Scenario A – simple CSV / ARRAY column**
    # ----------------------------------------------------------
    if tag:
        query = query.filter(func.lower(models.Prompt.tags)
                             .like(f"%{tag.lower()}%"))
    if tags:
        for t in tags:
            query = query.filter(func.lower(models.Prompt.tags)
                                 .like(f"%{t.lower()}%"))

    # **Scenario B – many-to-many relationship**
    # (uncomment this block and delete the Scenario A code
    #  if you use a Tag association table.)
    # ----------------------------------------------------------
    # if tag or tags:
    #     tag_list = [tag] if tag else tags
    #     query = (query
    #              .join(models.Prompt.tags)             # relationship
    #              .filter(models.Tag.name.in_(tag_list))
    #              .group_by(models.Prompt.id))

    # ───────── done ───────────────────────────────────────────
    return query.all()
def get_all_prompts(db: Session):
    return db.query(models.Prompt).order_by(models.Prompt.created_at.desc()).all()

# ─────────────────────────────────────────────────────────────
def update_prompt(
    db: Session,
    prompt_id: int,
    upd: schemas.PromptUpdate,
) -> models.Prompt:
    """
    Patch-style update:
      • any field absent in the payload stays untouched
      • version auto-increments only if title or content changed
    """
    row: models.Prompt | None = db.get(models.Prompt, prompt_id)
    if row is None:
        raise HTTPException(404, "Prompt not found")

    # ------------------------------------------------------------------
    # Apply only the fields the client actually sent
    # ------------------------------------------------------------------
    changed_major_fields = False
    for field, value in upd.dict(exclude_unset=True).items():
        if field in {"title", "content"} and getattr(row, field) != value:
            changed_major_fields = True
        setattr(row, field, value)

    # bump version if user really edited title and/or content
    if changed_major_fields:
        row.version += 1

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

