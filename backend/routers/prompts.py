# backend/routers/prompts.py
from datetime import datetime
from typing import List, Optional

import csv, textwrap
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

import sys
import os
sys.path.append(os.path.dirname(os.path.dirname(__file__)))

import crud, models, schemas
from database import Base, SessionLocal, engine
from utils.export_csv import write_prompts_to_csv

#Base.metadata.create_all(bind=engine)
router = APIRouter(prefix="/prompts", tags=["prompts"])


# ────── helpers ───────────────────────────────────────────────
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# ────── CRUD routes ──────────────────────────────────────────
@router.post("", response_model=schemas.Prompt)
def create_prompt(prompt: schemas.PromptCreate, db: Session = Depends(get_db)):
    return crud.create_prompt(db, prompt)


@router.get("", response_model=List[schemas.Prompt])
def list_prompts(
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db),
):
    # **no manual re-marshalling** – let Pydantic handle it
    return crud.get_prompts(db, skip=skip, limit=limit)


@router.get("/search", response_model=List[schemas.Prompt])
def search_prompts(
    text: Optional[str] = None,
    user: Optional[str] = None,
    version: Optional[int] = None,
    title: Optional[str] = None,
    start_date: Optional[datetime] = None,
    end_date: Optional[datetime] = None,
    db: Session = Depends(get_db),
):
    return crud.search_prompts(db, text, user, version, start_date, end_date, title)


# ────── CSV export ───────────────────────────────────────────
@router.get("/export")
def export_csv(db: Session = Depends(get_db)):
    prompts = crud.get_all_prompts(db)
    if not prompts:
        raise HTTPException(404, "No prompts to export")
    file_path = write_prompts_to_csv(prompts)
    return FileResponse(file_path, media_type="text/csv", filename="prompts_export.csv")


# ────── CSV import ───────────────────────────────────────────
@router.post("/import", status_code=201)
async def import_csv(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    if not file.filename.lower().endswith(".csv"):
        raise HTTPException(400, "Please upload a .csv file")

    content = (await file.read()).decode()
    reader = csv.DictReader(content.splitlines())
    created = 0

    for row in reader:
        # Required columns ↓
        title = row.get("title") or textwrap.shorten(row.get("content", ""), 30, "…")
        content_txt = row.get("content") or row.get("Prompt")
        if not content_txt:
            continue  # bad row

        # Parse tags properly
        tags_str = row.get("tags") or ""
        tags = [t.strip() for t in tags_str.split(",")] if tags_str else []
        tags = [t for t in tags if t]  # Remove empty strings

        db.add(
            models.Prompt(
                title=title,
                content=content_txt,
                version=int(row.get("version") or 1),
                parent_id=int(row["parent_id"]) if row.get("parent_id") else None,
                tags=tags
            )
        )
        created += 1

    db.commit()
    return {"imported": created}

# ────── EDIT / DELETE ────────────────────────────────────────
@router.put("/{prompt_id}", response_model=schemas.Prompt)
def edit_prompt(
    prompt_id: int,
    payload: schemas.PromptUpdate,
    db: Session = Depends(get_db),
):
    return crud.update_prompt(db, prompt_id, payload)


@router.delete("/{prompt_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_prompt(prompt_id: int, db: Session = Depends(get_db)):
    if not crud.delete_prompt(db, prompt_id):
        raise HTTPException(404, "Prompt not found")

