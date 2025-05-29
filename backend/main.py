# backend/main.py

from fastapi import FastAPI, Depends
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from backend.routers import prompts, upload
from backend.utils.export_csv import write_prompts_to_csv
from backend.database import SessionLocal
from backend.crud import get_prompts

app = FastAPI()
app.include_router(prompts.router)
app.include_router(upload.router)

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

@app.get("/export/")
def export_csv(db: Session = Depends(get_db)):
    prompts = get_prompts(db)
    file_path = write_prompts_to_csv(prompts)
    return FileResponse(file_path, media_type='text/csv', filename='prompts_export.csv')
