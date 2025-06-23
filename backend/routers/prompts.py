# backend/routers/prompts.py
from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from .. import crud, schemas
from ..database import SessionLocal, Base, engine
from ..utils.export_csv import write_prompts_to_csv
from ..crud import delete_prompt

# ─── optional auth ───────────────────────────────────────────
# from backend.auth.auth_utils import get_current_user
# from backend.auth.models import User
# ─────────────────────────────────────────────────────────────

Base.metadata.create_all(bind=engine)

router = APIRouter(prefix="/prompts", tags=["prompts"])


# ────────────────────────── helpers ──────────────────────────
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# ────────────────────────── CREATE ───────────────────────────
@router.post("",  response_model=schemas.Prompt)   #  /prompts
@router.post("/", response_model=schemas.Prompt)   #  /prompts/
def create_prompt(
    prompt: schemas.PromptCreate,
    db: Session = Depends(get_db)
):
    return crud.create_prompt(db, prompt)


# ────────────────────────── READ (list) ──────────────────────
@router.get("",  response_model=List[schemas.Prompt])   #  /prompts
@router.get("/", response_model=List[schemas.Prompt])   #  /prompts/
def list_prompts(
    skip: int = 0,
    limit: int = 100,
    only_mine: bool = False,
    db: Session = Depends(get_db),
    # current_user: User = Depends(get_current_user)     # uncomment for auth
):
    if only_mine:
        # return crud.get_prompts_by_user(db, current_user.id)
        raise HTTPException(401, "Auth not yet wired")   # placeholder
    return crud.get_prompts(db, skip=skip, limit=limit)


# ────────────────────────── SEARCH ───────────────────────────
@router.get("/search", response_model=List[schemas.Prompt])
def search_prompts(
    text: Optional[str]        = None,
    user: Optional[str]        = None,
    version: Optional[int]     = None,
    title: Optional[str]       = None,
    start_date: Optional[datetime] = None,
    end_date:   Optional[datetime] = None,
    db: Session = Depends(get_db),
):
    return crud.search_prompts(db, text, user, version, start_date, end_date, title)


# ────────────────────────── EXPORT CSV ───────────────────────
@router.get("/export")
def export_csv(db: Session = Depends(get_db)):
    prompts = crud.get_all_prompts(db)
    if not prompts:
        raise HTTPException(404, detail="No prompts to export")

    file_path = write_prompts_to_csv(prompts)
    return FileResponse(
        file_path,
        media_type="text/csv",
        filename="prompts_export.csv",
    )


# ────────────────────────── DELETE ───────────────────────────
@router.delete("/{prompt_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_prompt(
    prompt_id: int,
    db: Session = Depends(get_db),
    # current_user: User = Depends(get_current_user)  # uncomment for auth
):
    ok = delete_prompt(db, prompt_id)  # , owner=current_user.username)
    if not ok:
        raise HTTPException(404, detail="Prompt not found")
