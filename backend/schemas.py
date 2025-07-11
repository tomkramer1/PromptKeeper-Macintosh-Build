# backend/schemas.py
from datetime import datetime
from typing import Optional
from pydantic import BaseModel, constr

# ────────────  User  ────────────
class UserCreate(BaseModel):
    username: constr(strip_whitespace=True, min_length=3, max_length=50)
    password: constr(min_length=6)

class UserLogin(UserCreate):
    pass

class User(BaseModel):
    id: int
    username: str
    created_at: datetime
    model_config = {"from_attributes": True}

# ────────────  Prompt  ────────────
class PromptBase(BaseModel):
    title: str
    content: str
    version: int = 1

class PromptCreate(PromptBase):
    pass

class Prompt(PromptBase):
    id: int
    user: Optional[str] = None       # ← NULL allowed
    parent_id: Optional[int] = None  # ← NULL allowed
    created_at: datetime
    model_config = {"from_attributes": True}

class PromptUpdate(BaseModel):
    title: str
    content: str
