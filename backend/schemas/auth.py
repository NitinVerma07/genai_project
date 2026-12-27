"""Pydantic schemas for authentication requests and responses."""

from __future__ import annotations

import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

USERNAME_PATTERN = re.compile(r"^[a-zA-Z0-9_.-]{3,32}$")


class RegisterRequest(BaseModel):
    """Mode B registration payload (persisted in PostgreSQL with bcrypt hash)."""

    username: str = Field(..., min_length=3, max_length=32)
    password: str = Field(..., min_length=6, max_length=72)
    name: str = Field(..., min_length=2, max_length=120)
    age: int = Field(..., ge=10, le=80)

    @field_validator("username")
    @classmethod
    def validate_username(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if not USERNAME_PATTERN.match(cleaned):
            raise ValueError("Username must be 3-32 characters (letters, numbers, _, ., -).")
        return cleaned

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        cleaned = " ".join(value.split())
        if len(cleaned) < 2:
            raise ValueError("Please enter your name.")
        return cleaned

    @field_validator("password")
    @classmethod
    def validate_password_bytes(cls, value: str) -> str:
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must be 72 UTF-8 bytes or fewer.")
        return value


class LoginRequest(BaseModel):
    """Mode B login payload."""

    username: str = Field(..., min_length=3, max_length=32)
    password: str = Field(..., min_length=1, max_length=72)

    @field_validator("username")
    @classmethod
    def normalize_username(cls, value: str) -> str:
        return value.strip().lower()


class GuestRequest(BaseModel):
    """Mode A quick guest trial payload (JWT stored in sessionStorage only)."""

    name: str = Field(..., min_length=2, max_length=120)
    age: int = Field(..., ge=10, le=80)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        cleaned = " ".join(value.split())
        if len(cleaned) < 2:
            raise ValueError("Please enter your name.")
        return cleaned


class GoogleAuthRequest(BaseModel):
    """Mode C Google Identity Services credential payload."""

    credential: str = Field(..., min_length=20, description="Google ID token JWT from GIS")
    age: int | None = Field(default=None, ge=10, le=80)


class UserProfile(BaseModel):
    """Public user profile returned to the frontend (never exposes password_hash)."""

    id: str
    username: str | None = None
    email: str | None = None
    full_name: str
    age: int | None = None
    auth_provider: Literal["local", "guest", "google"]
    is_guest: bool
    created_at: datetime


class AuthResponse(BaseModel):
    """Unified response for register, login, guest, and Google sign-in."""

    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int
    storage_mode: Literal["local", "session"]
    user: UserProfile


class AuthConfigResponse(BaseModel):
    """Non-secret authentication capabilities exposed to the frontend."""

    google_enabled: bool
    google_client_id: str | None = None
