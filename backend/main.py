# backend/main.py

from fastapi import FastAPI, Depends
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from backend.routers import prompts, upload
from backend.utils.export_csv import write_prompts_to_csv
from backend.database import SessionLocal
from backend.crud import get_prompts
from backend.auth import routes as auth_routes
from fastapi.middleware.cors import CORSMiddleware
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordBearer

# ✅ Define the FastAPI app BEFORE you use it!
app = FastAPI()
app.include_router(auth_routes.router)
app.include_router(prompts.router)
app.include_router(upload.router)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:5174"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


app = FastAPI()

# Optional: If using OAuth2PasswordBearer you can auto-doc token
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="login")

# CORS for frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5174"],  # 👈 Your React port
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
