# backend/schemas.py
from datetime import datetime
from typing import List, Optional, Union

from pydantic import BaseModel, ConfigDict

# ──────────────────────────────────────────────────────────────
TagsType = Union[str, List[str], None]          # "a,b"  |  ["a","b"] | None
# ──────────────────────────────────────────────────────────────


class PromptBase(BaseModel):
    """Fields clients may send in both create & update calls."""
    title:   str
    content: str
    tags:    TagsType = None                    # accept str • list • None
    is_favorite: bool = False


class PromptCreate(PromptBase):
    """POST /prompts payload (identical to PromptBase)."""
    pass


class PromptUpdate(BaseModel):
    """PUT /prompts/:id – everything optional."""
    title:   Optional[str] = None
    content: Optional[str] = None
    tags:    TagsType     = None
    is_favorite: Optional[bool] = None


class Prompt(PromptBase):
    """
    What the API returns → front-end.

    NB: FastAPI (Pydantic v2) needs `model_config =
    ConfigDict(from_attributes=True)` to read ORM objects.
    """
    id:         int
    version:    int
    parent_id:  Optional[int] = None
    created_at: datetime
    is_favorite: bool = False

    model_config = ConfigDict(from_attributes=True)
