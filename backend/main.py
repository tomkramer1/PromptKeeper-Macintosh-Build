# backend/main.py
"""
PromptKeeper API entry‑point.

• API routes at /login, /signup, /prompts, …
• React build assets served from /assets/
• index.html on GET /
"""

import os
from pathlib import Path
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordBearer
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from backend.database import Base, engine, SessionLocal
from backend import models                     # ← make sure Prompt table is known
from backend.auth import routes as auth_routes
from backend.routers import prompts, upload

app = FastAPI()

# now SQLAlchemy knows all tables
Base.metadata.create_all(bind=engine)

# ── CORS ─────────────────────────────────────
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

# ── static bundle ────────────────────────────
STATIC_DIR = Path(__file__).resolve().parent.parent / "static"
if STATIC_DIR.is_dir():
    app.mount("/assets", StaticFiles(directory=STATIC_DIR / "assets"), name="assets")

    @app.get("/")
    def spa_index():
        return FileResponse(STATIC_DIR / "index.html")

# ── auth helper ──────────────────────────────
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="login")

# ── routers ──────────────────────────────────
app.include_router(auth_routes.router)
app.include_router(prompts.router)
app.include_router(upload.router)

# ── DB dependency ────────────────────────────
def get_db():
    db: Session = SessionLocal()
    try:
        yield db
    finally:
        db.close()

@app.get("/ping")
def ping():
    return {"msg": "pong"}
