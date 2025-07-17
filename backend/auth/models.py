# backend/auth/models.py
"""
Re‑exports the shared User model; no new classes here.
"""

from backend.models import User  # noqa: F401

__all__ = ["User"]
