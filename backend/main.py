# backend/main.py
"""
PromptKeeper API entry‑point.
Serves FastAPI routes *and* the built React bundle when it exists,
so you can run locally without the frontend build and run in Docker/Fly
after `npm run build`.
"""

import os
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordBearer
from fastapi.staticfiles import StaticFiles
from sqlalchemy.orm import Session

from backend.database import Base, engine, SessionLocal
from backend.auth import routes as auth_routes
from backend.routers import prompts, upload

# ─────────────────────────────────────────────
app = FastAPI()

# DB tables
Base.metadata.create_all(bind=engine)

# CORS – allow localhost dev ports and the Fly URL (set via env var)
FRONTEND_ORIGIN = os.getenv("FRONTEND_ORIGIN", "http://localhost:5173")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://localhost:5174",
        FRONTEND_ORIGIN,
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve React build if present
STATIC_DIR = Path(__file__).resolve().parent.parent / "static"
if STATIC_DIR.is_dir():
    app.mount(
        "/",
        StaticFiles(directory=STATIC_DIR, html=True),
        name="static",
    )

# OAuth2 helper for Swagger “Authorize” button
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="login")

# Routers
app.include_router(auth_routes.router)
app.include_router(prompts.router)
app.include_router(upload.router)

# Dependency for DB sessions
def get_db():
    db: Session = SessionLocal()
    try:
        yield db
    finally:
        db.close()

# Health‑check
@app.get("/ping")
def ping():
    return {"msg": "pong"}
