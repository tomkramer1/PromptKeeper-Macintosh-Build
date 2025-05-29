# backend/models.py

from sqlalchemy import Column, Integer, String, Text, ForeignKey, DateTime
from sqlalchemy.sql import func
from .database import Base
from sqlalchemy import ForeignKey

# backend/models.py

class Prompt(Base):
    __tablename__ = "prompts"


    user_id = Column(Integer, ForeignKey("users.id"))
    id = Column(Integer, primary_key=True, index=True)
    user = Column(String, index=True)
    title = Column(String, index=True)  # <-- NEW LINE
    content = Column(Text)
    version = Column(Integer)
    parent_id = Column(Integer, ForeignKey('prompts.id'), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

