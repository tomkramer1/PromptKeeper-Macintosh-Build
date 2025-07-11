# backend/auth/schemas.py
from datetime import datetime
from pydantic import BaseModel, constr
from typing import Optional

class UserBase(BaseModel):
    username: constr(strip_whitespace=True, min_length=3, max_length=50)

class UserCreate(UserBase):
    password: constr(min_length=6)

class UserLogin(UserBase):
    password: constr(min_length=6)

class User(UserBase):
    id: int
    created_at: datetime
    model_config = {"from_attributes": True}
# backend/schemas.py



class PromptBase(BaseModel):
    title: str
    content: str
    version: int = 1            # client _may_ send a custom version

class PromptCreate(PromptBase):
    user: Optional[str] = None      # <- NEW (nullable, so front-end can omit)
    parent_id: Optional[int] = None # <- NEW

    # backend/schemas.py
    class PromptUpdate(BaseModel):
        """Fields a user is allowed to change."""
        title: str
        content: str


