# backend/routers/prompts.py

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from .. import crud, schemas
from ..database import SessionLocal, Base, engine
from typing import List
from datetime import datetime
from backend.utils.export_csv import write_prompts_to_csv



import os
from backend.auth.auth_utils import get_current_user
from backend.auth.models import User

Base.metadata.create_all(bind=engine)
router = APIRouter()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

@router.post("/prompts/", response_model=schemas.Prompt)
def create_prompt(prompt: schemas.PromptCreate, db: Session = Depends(get_db)):
    return crud.create_prompt(db=db, prompt=prompt)

@router.get("/prompts/", response_model=List[schemas.Prompt])
def get_prompts(skip: int = 0, limit: int = 100, db: Session = Depends(get_db)):
    return crud.get_prompts(db=db, skip=skip, limit=limit)

@router.get("/prompts/search/", response_model=List[schemas.Prompt])
def search_prompts(
    text: str = None,
    user: str = None,
    version: int = None,
    title: str = None,
    start_date: datetime = None,
    end_date: datetime = None,
    db: Session = Depends(get_db)
):
    return crud.search_prompts(db, text, user, version, start_date, end_date, title)

@router.get("/prompts/", response_model=List[schemas.Prompt])
def get_prompts(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    only_mine: bool = False
):
    if only_mine:
        return crud.get_prompts_by_user(db, current_user.id)
    return crud.get_all_prompts(db)

from fastapi.responses import FileResponse
from backend.auth.auth_utils import get_current_user
from backend.auth.models import User

@router.get("/export/")
def export_csv(db: Session = Depends(get_db)):
    prompts = crud.get_all_prompts(db)  # Export all prompts, public access

    if not prompts:
        raise HTTPException(status_code=404, detail="No prompts to export.")

    file_path = write_prompts_to_csv(prompts)
    return FileResponse(
        file_path,
        media_type='text/csv',
        filename='prompts_export.csv'
    )


