# backend/models.py
"""
Shared ORM models for PromptKeeper.

* Uses the single `Base` from backend.database.
* Classic Column / relationship API — no SQLAlchemy‑2 `Mapped[]`.
* `__allow_unmapped__ = True` silences legacy‑annotation warnings.
"""

from datetime import datetime
from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import relationship

from database import Base


# ─── User ─────────────────────────────────────────────────────────
class User(Base):
    __tablename__ = "users"
    __allow_unmapped__ = True     # ignore non‑Mapped annotations

    id = Column(Integer, primary_key=True, autoincrement=True)
    username = Column(String(50), unique=True, nullable=False)
    hashed_password = Column("password", String(128), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    # one‑to‑many Prompts; *no* type hint → avoids MappedAnnotationError
    prompts = relationship(
        "Prompt",
        back_populates="author",
        cascade="all, delete-orphan",
    )


# ─── Prompt ───────────────────────────────────────────────────────
class Prompt(Base):
    __tablename__ = "prompts"
    __allow_unmapped__ = True

    id = Column(Integer, primary_key=True, autoincrement=True)
    title = Column(String, nullable=False)
    content = Column(Text, nullable=False)
    version = Column(Integer, default=1, nullable=False)

    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    author = relationship("User", back_populates="prompts")

    parent_id = Column(Integer, ForeignKey("prompts.id"), nullable=True)

    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    tags = Column(JSON, default=lambda: [], nullable=False)  # JSON falls back to TEXT in SQLite
    is_favorite = Column(Boolean, default=False, nullable=False)

    def __repr__(self):
        return f"<Prompt {self.id} v{self.version} '{self.title[:15]}...'>"
