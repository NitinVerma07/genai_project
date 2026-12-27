"""Centralized environment configuration loaded from backend/engine/.env."""

from __future__ import annotations

import logging
import os
import secrets
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

logger = logging.getLogger(__name__)

# Resolve paths relative to this file so uvicorn works from any cwd inside genai_project.
BASE_DIR: Path = Path(__file__).resolve().parent.parent.parent
BACKEND_DIR: Path = BASE_DIR / "backend"
FRONTEND_DIR: Path = BASE_DIR / "frontend"
ENV_FILE: Path = BACKEND_DIR / "engine" / ".env"

# Load backend/engine/.env without overwriting already-exported OS env vars.
if ENV_FILE.exists():
    load_dotenv(dotenv_path=ENV_FILE, override=False)
else:
    logger.warning(
        "Environment file not found at %s. Falling back to process environment variables.",
        ENV_FILE,
    )


def _parse_origins(raw: str) -> list[str]:
    """Parse a comma-separated CORS origin list into a clean list of strings."""
    origins = [item.strip().rstrip("/") for item in raw.split(",") if item.strip()]
    return origins or ["http://127.0.0.1:8000", "http://localhost:8000"]


def _resolve_jwt_secret() -> str:
    """Return JWT_SECRET from env, or generate a temporary per-process secret for local dev."""
    secret = os.getenv("JWT_SECRET", "").strip()
    if secret and len(secret) >= 16:
        return secret

    logger.warning(
        "JWT_SECRET is missing or shorter than 16 characters in %s. "
        "Using an ephemeral secret for this process — tokens will reset on server restart.",
        ENV_FILE,
    )
    return secrets.token_urlsafe(48)


@dataclass(frozen=True)
class Settings:
    """Immutable runtime settings for the FastAPI application."""

    database_url: str = field(default_factory=lambda: os.getenv("DATABASE_URL", "").strip())
    groq_api_key: str = field(default_factory=lambda: os.getenv("GROQ_API_KEY", "").strip())
    groq_model: str = "openai/gpt-oss-20b"
    groq_temperature: float = 0.3

    jwt_secret: str = field(default_factory=_resolve_jwt_secret)
    jwt_algorithm: str = field(default_factory=lambda: os.getenv("JWT_ALGORITHM", "HS256").strip() or "HS256")
    jwt_expire_hours: int = field(default_factory=lambda: int(os.getenv("JWT_EXPIRE_HOURS", "168")))
    guest_jwt_expire_hours: int = field(default_factory=lambda: int(os.getenv("GUEST_JWT_EXPIRE_HOURS", "6")))

    google_client_id: str = field(default_factory=lambda: os.getenv("GOOGLE_CLIENT_ID", "").strip())

    cors_origins: list[str] = field(
        default_factory=lambda: _parse_origins(
            os.getenv("CORS_ORIGINS", "http://127.0.0.1:8000,http://localhost:8000")
        )
    )


settings = Settings()
