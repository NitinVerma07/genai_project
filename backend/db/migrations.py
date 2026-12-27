"""Idempotent PostgreSQL schema migrations for users, sessions, and messages."""

from __future__ import annotations

import logging

from backend.db.connection import get_db_connection

logger = logging.getLogger(__name__)


MIGRATION_STATEMENTS: tuple[str, ...] = (
    # 1. Users table supporting local accounts, temporary guest trials, and Google OAuth.
    """
    CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY,
        username VARCHAR(64) UNIQUE,
        email VARCHAR(255) UNIQUE,
        password_hash TEXT,
        google_sub VARCHAR(255) UNIQUE,
        full_name VARCHAR(120) NOT NULL,
        age SMALLINT CHECK (age IS NULL OR (age BETWEEN 10 AND 80)),
        auth_provider VARCHAR(20) NOT NULL DEFAULT 'local'
            CHECK (auth_provider IN ('local', 'guest', 'google')),
        is_guest BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    """,
    # Safe column additions if upgrading an earlier version of the users table.
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS email VARCHAR(255);",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub VARCHAR(255);",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_provider VARCHAR(20) NOT NULL DEFAULT 'local';",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS is_guest BOOLEAN NOT NULL DEFAULT FALSE;",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();",
    # 2. Mentorship sessions strictly scoped to a single owner (user_id).
    """
    CREATE TABLE IF NOT EXISTS sessions (
        id UUID PRIMARY KEY,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title VARCHAR(180) NOT NULL,
        stage VARCHAR(64) NOT NULL,
        student_age SMALLINT,
        initial_doubt TEXT NOT NULL,
        goal_context TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    """,
    "ALTER TABLE sessions ADD COLUMN IF NOT EXISTS student_age SMALLINT;",
    "ALTER TABLE sessions ADD COLUMN IF NOT EXISTS goal_context TEXT;",
    "ALTER TABLE sessions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();",
    # 3. Conversation messages belonging to a session (cascades on session delete).
    """
    CREATE TABLE IF NOT EXISTS messages (
        id BIGSERIAL PRIMARY KEY,
        session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
        role VARCHAR(16) NOT NULL CHECK (role IN ('user', 'assistant')),
        kind VARCHAR(24) NOT NULL DEFAULT 'follow_up'
            CHECK (kind IN ('initial_doubt', 'initial_guidance', 'roi_question', 'follow_up', 'assistant_reply')),
        content TEXT NOT NULL,
        structured_data JSONB,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    """,
    "ALTER TABLE messages ADD COLUMN IF NOT EXISTS kind VARCHAR(24) NOT NULL DEFAULT 'follow_up';",
    "ALTER TABLE messages ADD COLUMN IF NOT EXISTS structured_data JSONB;",
    # Query indexes for History listing and chronological thread loading.
    "CREATE INDEX IF NOT EXISTS idx_sessions_user_updated ON sessions (user_id, updated_at DESC);",
    "CREATE INDEX IF NOT EXISTS idx_messages_session_created ON messages (session_id, created_at ASC, id ASC);",
)


def run_migrations() -> None:
    """Execute all idempotent DDL statements inside a single transaction."""
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            for statement in MIGRATION_STATEMENTS:
                cur.execute(statement)
    logger.info("Database migrations verified successfully.")
