# backend/routers/prompts.py

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from .. import crud, schemas
from ..database import SessionLocal, Base, engine
from typing import List
from datetime import datetime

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
def search_prompts(text: str = None, user: str = None, version: int = None, start_date: datetime = None, end_date: datetime = None, db: Session = Depends(get_db)):
    return crud.search_prompts(db, text, user, version, start_date, end_date)
