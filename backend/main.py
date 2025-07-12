# backend/main.py

from fastapi import FastAPI, Depends
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from backend.database import Base, engine
# 🧠 Internal imports
from backend.routers import prompts, upload
from backend.auth import routes as auth_routes
from backend.utils.export_csv import write_prompts_to_csv
from backend.database import SessionLocal
from backend.crud import get_prompts
from backend import models            # Prompt model
from backend.auth import models as auth_models  # User model
from backend.routers import prompts, upload


# 🔥 Initialize app once
app = FastAPI()

Base.metadata.create_all(bind=engine)
# 🔌 Middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:5174"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 🧾 OAuth2 (for docs auth headers)
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="login")

# 📡 Register routers
app.include_router(auth_routes.router)
app.include_router(prompts.router)
app.include_router(upload.router)

# 🛠️ DB session dependency
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

# ✅ Quick test route for Swagger
@app.get("/ping")
def ping():
    return {"msg": "pong"}
