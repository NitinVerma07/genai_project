"""Authentication helpers: bcrypt password hashing, PyJWT tokens, and FastAPI dependency."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import UUID

import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from backend.core.config import settings
from backend.db.connection import get_db_connection

# auto_error=False lets us return consistent JSON 401 errors instead of FastAPI defaults.
bearer_scheme = HTTPBearer(auto_error=False)


def hash_password(plain_password: str) -> str:
    """Hash a UTF-8 password using bcrypt with a fresh random salt."""
    password_bytes = plain_password.encode("utf-8")
    if len(password_bytes) > 72:
        raise ValueError("Password exceeds bcrypt's 72-byte UTF-8 limit.")
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(password_bytes, salt).decode("utf-8")


def verify_password(plain_password: str, password_hash: str | None) -> bool:
    """Safely verify a plaintext password against a stored bcrypt hash."""
    if not password_hash:
        return False
    password_bytes = plain_password.encode("utf-8")
    if len(password_bytes) > 72:
        return False
    try:
        return bcrypt.checkpw(password_bytes, password_hash.encode("utf-8"))
    except ValueError:
        # Malformed hash in database should fail closed, never raise 500.
        return False


def create_access_token(
    *,
    user_id: str | UUID,
    auth_provider: str,
    is_guest: bool = False,
) -> tuple[str, int]:
    """Create a signed JWT and return `(token, expires_in_seconds)`."""
    now = datetime.now(timezone.utc)
    hours = settings.guest_jwt_expire_hours if is_guest else settings.jwt_expire_hours
    expires_at = now + timedelta(hours=hours)

    payload: dict[str, Any] = {
        "sub": str(user_id),
        "provider": auth_provider,
        "is_guest": is_guest,
        "iat": int(now.timestamp()),
        "exp": int(expires_at.timestamp()),
    }
    token = jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)
    return token, hours * 3600


def decode_access_token(token: str) -> dict[str, Any]:
    """Decode and validate a JWT access token, raising 401 on expiry or tampering."""
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=[settings.jwt_algorithm],
            options={"require": ["sub", "exp", "iat"]},
        )
        return payload
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Your session has expired. Please sign in again.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc
    except jwt.InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict[str, Any]:
    """FastAPI dependency that resolves the authenticated user row from PostgreSQL."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    payload = decode_access_token(credentials.credentials)
    raw_user_id = payload.get("sub")
    try:
        user_id = str(UUID(str(raw_user_id)))
    except (ValueError, TypeError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Malformed user identifier in token.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, username, email, full_name, age, auth_provider, is_guest, created_at
                FROM users
                WHERE id = %s
                """,
                (user_id,),
            )
            user = cur.fetchone()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Account no longer exists. Please sign in again.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user["id"] = str(user["id"])
    return user
