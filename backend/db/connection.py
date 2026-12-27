"""PostgreSQL connection helper using psycopg v3 with dict_row."""

from __future__ import annotations

from collections.abc import Generator
from contextlib import contextmanager
from typing import Any

import psycopg
from fastapi import HTTPException, status
from psycopg.rows import dict_row

from backend.core.config import ENV_FILE, settings


@contextmanager
def get_db_connection() -> Generator[psycopg.Connection[dict[str, Any]], None, None]:
    """Yield a Neon PostgreSQL connection configured with dict_row and automatic commit/rollback.

    Neon serverless pools drop idle SSL connections aggressively, so opening a scoped
    connection per request with `connect_timeout=10` avoids stale socket failures.
    """
    if not settings.database_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"DATABASE_URL is not configured. Add it to {ENV_FILE} and restart the server.",
        )

    try:
        conn = psycopg.connect(
            settings.database_url,
            row_factory=dict_row,
            connect_timeout=10,
        )
    except psycopg.Error as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Could not connect to PostgreSQL database: {exc.__class__.__name__}",
        ) from exc

    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
