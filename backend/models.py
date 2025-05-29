# backend/models.py

from sqlalchemy import Column, Integer, String, Text, ForeignKey, DateTime
from sqlalchemy.sql import func
from .database import Base

class Prompt(Base):
    __tablename__ = "prompts"

    id = Column(Integer, primary_key=True, index=True)
    user = Column(String, index=True)
    content = Column(Text)
    version = Column(Integer)
    parent_id = Column(Integer, ForeignKey('prompts.id'), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
