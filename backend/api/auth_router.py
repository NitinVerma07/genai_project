"""Authentication routes: register, login, guest trial, Google OAuth, me, and public auth config."""

from __future__ import annotations

import logging
import uuid
from typing import Any

import psycopg
from fastapi import APIRouter, Depends, HTTPException, status
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token

from backend.core.config import settings
from backend.core.security import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from backend.db.connection import get_db_connection
from backend.schemas.auth import (
    AuthConfigResponse,
    AuthResponse,
    GoogleAuthRequest,
    GuestRequest,
    LoginRequest,
    RegisterRequest,
    UserProfile,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/auth", tags=["Authentication"])


def _to_user_profile(row: dict[str, Any]) -> UserProfile:
    """Map a database user row to the public UserProfile schema."""
    return UserProfile(
        id=str(row["id"]),
        username=row.get("username"),
        email=row.get("email"),
        full_name=row["full_name"],
        age=row.get("age"),
        auth_provider=row["auth_provider"],
        is_guest=bool(row["is_guest"]),
        created_at=row["created_at"],
    )


def _build_auth_response(row: dict[str, Any], storage_mode: str) -> AuthResponse:
    """Issue a signed JWT and construct the unified AuthResponse."""
    token, expires_in = create_access_token(
        user_id=row["id"],
        auth_provider=row["auth_provider"],
        is_guest=bool(row["is_guest"]),
    )
    return AuthResponse(
        access_token=token,
        expires_in=expires_in,
        storage_mode="session" if storage_mode == "session" else "local",
        user=_to_user_profile(row),
    )


@router.get("/config", response_model=AuthConfigResponse)
def get_auth_config() -> AuthConfigResponse:
    """Expose non-secret auth capabilities so the frontend can configure Google Sign-In."""
    client_id = settings.google_client_id or None
    return AuthConfigResponse(google_enabled=bool(client_id), google_client_id=client_id)


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register_user(payload: RegisterRequest) -> AuthResponse:
    """Register a persistent student account with a bcrypt-hashed password."""
    user_id = str(uuid.uuid4())
    password_hash = hash_password(payload.password)

    try:
        with get_db_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO users (id, username, password_hash, full_name, age, auth_provider, is_guest)
                    VALUES (%s, %s, %s, %s, %s, 'local', FALSE)
                    RETURNING id, username, email, full_name, age, auth_provider, is_guest, created_at
                    """,
                    (user_id, payload.username, password_hash, payload.name, payload.age),
                )
                user = cur.fetchone()
    except psycopg.errors.UniqueViolation as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="That username is already taken. Try another one or switch to Sign In.",
        ) from exc

    return _build_auth_response(user, storage_mode="local")


@router.post("/login", response_model=AuthResponse)
def login_user(payload: LoginRequest) -> AuthResponse:
    """Authenticate an existing local account using username and bcrypt password verification."""
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, username, email, password_hash, full_name, age, auth_provider, is_guest, created_at
                FROM users
                WHERE username = %s AND auth_provider = 'local'
                """,
                (payload.username,),
            )
            user = cur.fetchone()

    # Keep error message generic to avoid leaking whether a username exists.
    if not user or not verify_password(payload.password, user.get("password_hash")):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password.",
        )

    return _build_auth_response(user, storage_mode="local")


@router.post("/guest", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def create_guest_session(payload: GuestRequest) -> AuthResponse:
    """Create a temporary guest profile whose JWT lives only in sessionStorage."""
    user_id = str(uuid.uuid4())
    synthetic_username = f"guest_{uuid.uuid4().hex[:16]}"

    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO users (id, username, full_name, age, auth_provider, is_guest)
                VALUES (%s, %s, %s, %s, 'guest', TRUE)
                RETURNING id, username, email, full_name, age, auth_provider, is_guest, created_at
                """,
                (user_id, synthetic_username, payload.name, payload.age),
            )
            user = cur.fetchone()

    return _build_auth_response(user, storage_mode="session")


@router.post("/google", response_model=AuthResponse)
def google_sign_in(payload: GoogleAuthRequest) -> AuthResponse:
    """Verify a Google Identity Services ID token and sign in or create the student account."""
    if not settings.google_client_id:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Google Sign-In is not configured yet. Add GOOGLE_CLIENT_ID to "
                "backend/engine/.env and restart the server."
            ),
        )

    try:
        id_info = google_id_token.verify_oauth2_token(
            payload.credential,
            google_requests.Request(),
            settings.google_client_id,
        )
    except ValueError as exc:
        logger.warning("Invalid Google ID token rejected: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google token verification failed. Please try signing in again.",
        ) from exc

    if not id_info.get("email_verified"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Please use a Google account with a verified email address.",
        )

    google_sub = str(id_info["sub"])
    email = str(id_info.get("email", "")).strip().lower()
    full_name = str(id_info.get("name") or email.split("@")[0] or "Student").strip()[:120]

    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, username, email, full_name, age, auth_provider, is_guest, created_at
                FROM users
                WHERE google_sub = %s
                """,
                (google_sub,),
            )
            existing = cur.fetchone()

            if existing:
                # Optionally refresh age if the student supplied one on the Google tab.
                if payload.age is not None and existing.get("age") != payload.age:
                    cur.execute(
                        """
                        UPDATE users
                        SET age = %s, full_name = %s, updated_at = NOW()
                        WHERE id = %s
                        RETURNING id, username, email, full_name, age, auth_provider, is_guest, created_at
                        """,
                        (payload.age, full_name, existing["id"]),
                    )
                    existing = cur.fetchone()
                user = existing
            else:
                new_id = str(uuid.uuid4())
                synthetic_username = f"g_{uuid.uuid4().hex[:14]}"
                cur.execute(
                    """
                    INSERT INTO users (id, username, email, google_sub, full_name, age, auth_provider, is_guest)
                    VALUES (%s, %s, %s, %s, %s, %s, 'google', FALSE)
                    RETURNING id, username, email, full_name, age, auth_provider, is_guest, created_at
                    """,
                    (new_id, synthetic_username, email or None, google_sub, full_name, payload.age),
                )
                user = cur.fetchone()

    return _build_auth_response(user, storage_mode="local")


@router.get("/me", response_model=UserProfile)
def get_me(current_user: dict[str, Any] = Depends(get_current_user)) -> UserProfile:
    """Return the authenticated student's profile."""
    return _to_user_profile(current_user)
