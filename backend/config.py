"""Application configuration, read from environment variables.

Local development: nothing is required; a SQLite file in instance/ is used unless DATABASE_URL is set.
Production (APP_ENV=production, or on Render): DATABASE_URL and SECRET_KEY are required.
"""
import os
import secrets
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FRONTEND_DIR = ROOT / "frontend"
DATA_DIR = ROOT / "data"
INSTANCE_DIR = ROOT / "instance"
MIGRATIONS_DIR = ROOT / "migrations"
# Not academy.db: that is the original database and must stay untouched.
LOCAL_DATABASE = INSTANCE_DIR / "academy-dev.db"


def is_production() -> bool:
    return os.environ.get("APP_ENV") == "production" or os.environ.get("RENDER") == "true"


def normalise_url(url: str) -> str:
    """Neon and Render give postgres:// URLs; SQLAlchemy needs the psycopg 3 driver named."""
    for prefix in ("postgresql://", "postgres://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url


def engine_options(url: str) -> dict:
    if not url.startswith("postgresql"):
        return {}
    # Neon suspends after a few idle minutes, so test connections before using them.
    # prepare_threshold=None keeps psycopg compatible with Neon's connection pooler.
    return {"pool_pre_ping": True, "pool_recycle": 280, "pool_size": 4, "max_overflow": 2,
            "connect_args": {"prepare_threshold": None, "connect_timeout": 15}}


def _local_secret_key() -> str:
    """Create a random key once and keep it in instance/ (local development only)."""
    key_file = INSTANCE_DIR / "secret_key"
    if not key_file.exists():
        INSTANCE_DIR.mkdir(parents=True, exist_ok=True)
        key_file.write_text(secrets.token_hex(32))
        key_file.chmod(0o600)
    return key_file.read_text().strip()


def load_config(overrides: dict | None = None) -> dict:
    overrides = overrides or {}
    production = is_production()
    url = overrides.get("SQLALCHEMY_DATABASE_URI") or os.environ.get("DATABASE_URL", "")
    secret = overrides.get("SECRET_KEY") or os.environ.get("SECRET_KEY", "")
    if production:
        missing = [name for name, value in (("DATABASE_URL", url), ("SECRET_KEY", secret)) if not value]
        if missing:
            raise RuntimeError(f"Set these environment variables: {', '.join(missing)}")
        if not normalise_url(url).startswith("postgresql"):
            raise RuntimeError("Production needs a PostgreSQL DATABASE_URL.")
    if not url:
        INSTANCE_DIR.mkdir(parents=True, exist_ok=True)
        url = f"sqlite:///{LOCAL_DATABASE.as_posix()}"
    url = normalise_url(url)
    config = {
        "PRODUCTION": production,
        "SQLALCHEMY_DATABASE_URI": url,
        "SQLALCHEMY_ENGINE_OPTIONS": engine_options(url),
        "SECRET_KEY": secret or _local_secret_key(),
        "LICHESS_TOKEN": os.environ.get("LICHESS_TOKEN", ""),
        "SESSION_COOKIE_HTTPONLY": True,
        "SESSION_COOKIE_SAMESITE": "Lax",
        "SESSION_COOKIE_SECURE": production or os.environ.get("SECURE_COOKIES") == "1",
        "PERMANENT_SESSION_LIFETIME": 60 * 60 * 24 * 365,
        "MAX_CONTENT_LENGTH": 64 * 1024,
    }
    config.update({k: v for k, v in overrides.items() if k != "SQLALCHEMY_DATABASE_URI"})
    return config
