# backend/auth/auth_utils.py
import os
from datetime import datetime, timedelta
from typing      import Generator

from dotenv   import load_dotenv
from fastapi   import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose      import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy.orm  import Session

from backend.database      import SessionLocal
from backend.auth.models   import User


# ────────────────────────── CONFIG ──────────────────────────
load_dotenv()                                           # .env → env vars
SECRET_KEY = os.getenv("SECRET_KEY", "fallback-key")    # <— ONE source of truth
ALGORITHM  = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 30

pwd_ctx = CryptContext(schemes=["bcrypt"], deprecated="auto")

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/login")  # matches /routes.py


# ────────────────────────── PASSWORDS ───────────────────────
def verify_password(plain: str, hashed: str) -> bool:
    """Return True if *plain* matches *hashed*."""
    return pwd_ctx.verify(plain, hashed)


def get_password_hash(password: str) -> str:
    """Hash a plaintext password for storage."""
    return pwd_ctx.hash(password)


# ────────────────────────── TOKENS ──────────────────────────
def create_access_token(data: dict,
                        expires_delta: timedelta | None = None) -> str:
    """Create a JWT (access token)."""
    to_encode = data.copy()
    expire = datetime.utcnow() + (expires_delta or
                                  timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES))
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)


# ────────────────────────── DB DEPENDENCY ───────────────────
def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# ────────────────────────── CURRENT USER ────────────────────
def get_current_user(token: str = Depends(oauth2_scheme),
                     db: Session = Depends(get_db)) -> User:
    """FastAPI dependency: return the User tied to the Bearer token."""
    cred_exc = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )

    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        username: str | None = payload.get("sub")
        if username is None:
            raise cred_exc
    except JWTError:
        raise cred_exc

    user = db.query(User).filter(User.username == username).first()
    if user is None:
        raise cred_exc
    return user
