# backend/routers/upload.py

from fastapi import APIRouter, UploadFile, File, Depends
from sqlalchemy.orm import Session
from ..database import SessionLocal
from .. import crud, schemas

router = APIRouter()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

@router.post("/upload/")
def upload_prompt(file: UploadFile = File(...), user: str = "anonymous", db: Session = Depends(get_db)):
    contents = file.file.read().decode("utf-8")
    prompt_data = schemas.PromptCreate(user=user, content=contents)
    return crud.create_prompt(db=db, prompt=prompt_data)
