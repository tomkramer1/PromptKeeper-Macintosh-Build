# backend/models.py
from datetime import datetime
from typing import List, Optional

from sqlalchemy import Column, DateTime, ForeignKey, Integer, String, Text, JSON
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

# ── SQLAlchemy base ───────────────────────────────────────────────
class Base(DeclarativeBase):  # type: ignore[valid-type]
    pass


# ── User table ───────────────────────────────────────────────────
class User(Base):
    __tablename__ = "users"

    id:   Mapped[int]  = mapped_column(Integer, primary_key=True, autoincrement=True)
    username: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    password: Mapped[str] = mapped_column(String(128), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.utcnow, nullable=False
    )

    # 🔑 add missing back-reference so SQLAlchemy is happy
    prompts: Mapped[List["Prompt"]] = relationship(
        back_populates="author",
        cascade="all, delete-orphan",
    )


# ── Prompt table ─────────────────────────────────────────────────
class Prompt(Base):
    __tablename__ = "prompts"

    id:   Mapped[int]  = mapped_column(Integer, primary_key=True, autoincrement=True)
    title:   Mapped[str] = mapped_column(String, nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)

    # foreign-key to users  (optional → nullable)
    user_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.id"), nullable=True
    )
    author: Mapped[Optional[User]] = relationship(back_populates="prompts")

    # parent/child relationship (for versions / forks, optional)
    parent_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("prompts.id"), nullable=True
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.utcnow, nullable=False
    )

    # ✅ TAGS  — store as JSON (falls back to TEXT on SQLite)
    tags: Mapped[List[str]] = mapped_column(
        JSON,          # ← **no ARRAY**, JSON serialises to TEXT in SQLite
        default=list,
        nullable=False,
    )

    # convenience helper (not strictly needed)
    def __repr__(self) -> str:
        return f"<Prompt {self.id} v{self.version} '{self.title[:15]}...'>"
