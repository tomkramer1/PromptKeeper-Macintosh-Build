# backend/database.py
import os
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker
from appdirs import user_data_dir

# Load environment variables first
load_dotenv()

# ---------------------------------------------------------------------------
# 1. Resolve where the SQLite file should live on this machine
# ---------------------------------------------------------------------------
APP_NAME = "promptkeeper-desktop"
APP_AUTHOR = "PromptKeeper"

# Get the appropriate data directory for this OS
data_dir = Path(user_data_dir(APP_NAME, APP_AUTHOR))
# Ensure the directory exists
data_dir.mkdir(parents=True, exist_ok=True)

# Full path to the database file
db_path = data_dir / "promptkeeper.db"

# ---------------------------------------------------------------------------
# 2. Build the SQLite URL correctly for absolute paths
#    Use 4 slashes for absolute paths on Unix-like systems (macOS/Linux)
# ---------------------------------------------------------------------------
default_sqlite_url = f"sqlite:///{db_path.as_posix()}"

# ---------------------------------------------------------------------------
# 3. FORCE use our calculated path - ignore problematic DATABASE_URL
# ---------------------------------------------------------------------------
env_database_url = os.getenv("DATABASE_URL", "")

# Check if DATABASE_URL contains the problematic format and ignore it
if env_database_url and ("file:" in env_database_url or "%20" in env_database_url or "cache=shared" in env_database_url):
    print(f"⚠️  Ignoring problematic DATABASE_URL: {env_database_url}")
    SQLALCHEMY_DATABASE_URL = default_sqlite_url
else:
    # Use environment variable only if it's properly formatted
    SQLALCHEMY_DATABASE_URL = env_database_url if env_database_url else default_sqlite_url

# ---------------------------------------------------------------------------
# 4. Create SQLAlchemy engine and session factory
# ---------------------------------------------------------------------------
engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    connect_args={"check_same_thread": False} if "sqlite" in SQLALCHEMY_DATABASE_URL else {},
    echo=False  # Set to True for SQL debugging
)

SessionLocal = sessionmaker(
    bind=engine,
    autocommit=False,
    autoflush=False
)

Base = declarative_base()

# ---------------------------------------------------------------------------
# 5. Database dependency for FastAPI
# ---------------------------------------------------------------------------
def get_db():
    """
    FastAPI dependency that provides a database session.
    Automatically handles session cleanup.
    """
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

# ---------------------------------------------------------------------------
# 6. Initialize database tables
# ---------------------------------------------------------------------------
def init_db():
    """
    Create all database tables.
    Call this once when the application starts.
    """
    try:
        Base.metadata.create_all(bind=engine)
        print(f"✅ Database initialized successfully at: {db_path}")
    except Exception as e:
        print(f"❌ Database initialization failed: {e}")
        raise

# Print database URL for debugging (without sensitive info if using external DB)
if "sqlite" in SQLALCHEMY_DATABASE_URL:
    print(f"🗄️  SQLite Database: {db_path}")
else:
    print(f"🗄️  Database URL: {SQLALCHEMY_DATABASE_URL.split('@')[0]}@[REDACTED]")

print(f"📁 Data directory: {data_dir}")
print(f"💾 Database file exists: {db_path.exists()}")
print(f"✏️  Directory writable: {os.access(data_dir, os.W_OK)}")