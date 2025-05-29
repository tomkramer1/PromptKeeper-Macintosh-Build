# backend/schemas.py

from pydantic import BaseModel
from typing import Optional
from datetime import datetime

class PromptBase(BaseModel):
    user: str
    title: str
    content: str

class PromptCreate(PromptBase):
    pass

class Prompt(PromptBase):
    id: int
    version: int
    parent_id: Optional[int]
    created_at: datetime

    model_config = {
        "from_attributes": True
    }


