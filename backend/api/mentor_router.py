"""Mentorship session routes: start session, multi-turn follow-up chat, history list, fetch, delete."""

from __future__ import annotations

import uuid
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status
from psycopg.types.json import Jsonb

from backend.core.security import get_current_user
from backend.db.connection import get_db_connection
from backend.schemas.mentor import (
    FollowUpRequest,
    FollowUpResponse,
    MessageItem,
    SessionDetailResponse,
    SessionSummary,
    StartSessionRequest,
)
from backend.services.llm_mentor import (
    format_guidance_as_text,
    generate_follow_up_reply,
    generate_initial_guidance,
)

router = APIRouter(prefix="/api/sessions", tags=["Mentorship Sessions"])


def _derive_title(doubt: str) -> str:
    """Create a concise single-line session title from the opening doubt."""
    single_line = " ".join(doubt.split())
    if len(single_line) <= 78:
        return single_line
    return single_line[:75].rstrip() + "..."


def _to_message_item(row: dict[str, Any]) -> MessageItem:
    """Serialize a messages DB row into MessageItem."""
    return MessageItem(
        id=int(row["id"]),
        session_id=str(row["session_id"]),
        role=row["role"],
        kind=row["kind"],
        content=row["content"],
        structured_data=row.get("structured_data"),
        created_at=row["created_at"],
    )


@router.post("", response_model=SessionDetailResponse, status_code=status.HTTP_201_CREATED)
def create_session(
    payload: StartSessionRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
) -> SessionDetailResponse:
    """Create a new doubt session, generate the 4-part Groq roadmap, and persist both messages."""
    # Generate LLM output before opening DB write transaction so we don't hold locks during network I/O.
    guidance = generate_initial_guidance(
        student_name=current_user["full_name"],
        student_age=current_user.get("age"),
        stage=payload.stage,
        doubt=payload.doubt,
        goal_context=payload.goal_context,
    )
    guidance_dict = guidance.model_dump()
    guidance_text = format_guidance_as_text(guidance)

    session_id = str(uuid.uuid4())
    title = _derive_title(payload.doubt)

    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO sessions (id, user_id, title, stage, student_age, initial_doubt, goal_context)
                VALUES (%s, %s, %s, %s, %s, %s, %s)
                RETURNING id, title, stage, student_age, initial_doubt, goal_context, created_at, updated_at
                """,
                (
                    session_id,
                    current_user["id"],
                    title,
                    payload.stage,
                    current_user.get("age"),
                    payload.doubt,
                    payload.goal_context,
                ),
            )
            session_row = cur.fetchone()

            cur.execute(
                """
                INSERT INTO messages (session_id, role, kind, content, structured_data)
                VALUES (%s, 'user', 'initial_doubt', %s, NULL)
                RETURNING id, session_id, role, kind, content, structured_data, created_at
                """,
                (session_id, payload.doubt),
            )
            user_msg = cur.fetchone()

            cur.execute(
                """
                INSERT INTO messages (session_id, role, kind, content, structured_data)
                VALUES (%s, 'assistant', 'initial_guidance', %s, %s)
                RETURNING id, session_id, role, kind, content, structured_data, created_at
                """,
                (session_id, guidance_text, Jsonb(guidance_dict)),
            )
            assistant_msg = cur.fetchone()

    return SessionDetailResponse(
        id=str(session_row["id"]),
        title=session_row["title"],
        stage=session_row["stage"],
        student_age=session_row.get("student_age"),
        initial_doubt=session_row["initial_doubt"],
        goal_context=session_row.get("goal_context"),
        created_at=session_row["created_at"],
        updated_at=session_row["updated_at"],
        messages=[_to_message_item(user_msg), _to_message_item(assistant_msg)],
    )


@router.get("", response_model=list[SessionSummary])
def list_sessions(current_user: dict[str, Any] = Depends(get_current_user)) -> list[SessionSummary]:
    """Return only the authenticated user's mentorship sessions ordered newest first."""
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT
                    s.id,
                    s.title,
                    s.stage,
                    s.student_age,
                    s.initial_doubt,
                    s.created_at,
                    s.updated_at,
                    COUNT(m.id)::INT AS message_count
                FROM sessions s
                LEFT JOIN messages m ON m.session_id = s.id
                WHERE s.user_id = %s
                GROUP BY s.id
                ORDER BY s.updated_at DESC
                """,
                (current_user["id"],),
            )
            rows = cur.fetchall()

    return [
        SessionSummary(
            id=str(row["id"]),
            title=row["title"],
            stage=row["stage"],
            student_age=row.get("student_age"),
            initial_doubt=row["initial_doubt"],
            message_count=int(row["message_count"]),
            created_at=row["created_at"],
            updated_at=row["updated_at"],
        )
        for row in rows
    ]


@router.get("/{session_id}", response_model=SessionDetailResponse)
def get_session(
    session_id: UUID,
    current_user: dict[str, Any] = Depends(get_current_user),
) -> SessionDetailResponse:
    """Fetch a single session and its full chronological message thread (owner-scoped)."""
    sid = str(session_id)
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, title, stage, student_age, initial_doubt, goal_context, created_at, updated_at
                FROM sessions
                WHERE id = %s AND user_id = %s
                """,
                (sid, current_user["id"]),
            )
            session_row = cur.fetchone()
            if not session_row:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Session not found.",
                )

            cur.execute(
                """
                SELECT id, session_id, role, kind, content, structured_data, created_at
                FROM messages
                WHERE session_id = %s
                ORDER BY created_at ASC, id ASC
                """,
                (sid,),
            )
            message_rows = cur.fetchall()

    return SessionDetailResponse(
        id=str(session_row["id"]),
        title=session_row["title"],
        stage=session_row["stage"],
        student_age=session_row.get("student_age"),
        initial_doubt=session_row["initial_doubt"],
        goal_context=session_row.get("goal_context"),
        created_at=session_row["created_at"],
        updated_at=session_row["updated_at"],
        messages=[_to_message_item(row) for row in message_rows],
    )


@router.post("/{session_id}/message", response_model=FollowUpResponse)
def send_follow_up_message(
    session_id: UUID,
    payload: FollowUpRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
) -> FollowUpResponse:
    """Append a clickable High-ROI question or custom follow-up and persist the mentor's reply."""
    sid = str(session_id)

    # First read: verify ownership and gather recent thread context.
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, stage, student_age, initial_doubt, goal_context
                FROM sessions
                WHERE id = %s AND user_id = %s
                """,
                (sid, current_user["id"]),
            )
            session_row = cur.fetchone()
            if not session_row:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Session not found.",
                )

            cur.execute(
                """
                SELECT role, content
                FROM messages
                WHERE session_id = %s
                ORDER BY created_at ASC, id ASC
                """,
                (sid,),
            )
            history_rows = cur.fetchall()

    # Run Groq inference outside the database transaction.
    reply = generate_follow_up_reply(
        student_name=current_user["full_name"],
        student_age=session_row.get("student_age") or current_user.get("age"),
        stage=session_row["stage"],
        initial_doubt=session_row["initial_doubt"],
        goal_context=session_row.get("goal_context"),
        history_messages=history_rows,
        follow_up_message=payload.message,
        is_roi_question=payload.kind == "roi_question",
    )
    reply_dict = reply.model_dump()

    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO messages (session_id, role, kind, content, structured_data)
                VALUES (%s, 'user', %s, %s, NULL)
                RETURNING id, session_id, role, kind, content, structured_data, created_at
                """,
                (sid, payload.kind, payload.message),
            )
            user_msg = cur.fetchone()

            cur.execute(
                """
                INSERT INTO messages (session_id, role, kind, content, structured_data)
                VALUES (%s, 'assistant', 'assistant_reply', %s, %s)
                RETURNING id, session_id, role, kind, content, structured_data, created_at
                """,
                (sid, reply.answer, Jsonb(reply_dict)),
            )
            assistant_msg = cur.fetchone()

            cur.execute(
                "UPDATE sessions SET updated_at = NOW() WHERE id = %s AND user_id = %s",
                (sid, current_user["id"]),
            )

    return FollowUpResponse(
        session_id=sid,
        user_message=_to_message_item(user_msg),
        assistant_message=_to_message_item(assistant_msg),
    )


@router.delete("/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_session(
    session_id: UUID,
    current_user: dict[str, Any] = Depends(get_current_user),
) -> Response:
    """Delete a mentorship session strictly owned by the authenticated user."""
    sid = str(session_id)
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                DELETE FROM sessions
                WHERE id = %s AND user_id = %s
                RETURNING id
                """,
                (sid, current_user["id"]),
            )
            deleted = cur.fetchone()

    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Session not found.",
        )

    return Response(status_code=status.HTTP_204_NO_CONTENT)
