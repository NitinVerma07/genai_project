"""Pydantic schemas for mentorship sessions, structured guidance, and follow-up chat."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator

ALLOWED_STAGES: tuple[str, ...] = (
    "Class 9-10",
    "Class 11-12",
    "Dropper (JEE/NEET/Competitive)",
    "1st Year Tier-2/3 CSE",
    "2nd Year Tier-2/3 CSE",
    "Final Year Tier-2/3 CSE",
)


class GuidanceSchema(BaseModel):
    """Structured 4-part roadmap returned by Groq for every new doubt session."""

    reality_check: str = Field(..., min_length=10)
    high_roi_questions: list[str] = Field(..., min_length=3, max_length=6)
    immediate_action_plan: list[str] = Field(..., min_length=3, max_length=7)
    safe_backup_paths: list[str] = Field(..., min_length=2, max_length=5)


class FollowUpReplySchema(BaseModel):
    """Structured sharp reply returned by Groq for follow-up / High-ROI chip clicks."""

    answer: str = Field(..., min_length=10)
    sharp_takeaway: str = Field(default="")
    suggested_next_questions: list[str] = Field(default_factory=list, max_length=3)


class StartSessionRequest(BaseModel):
    """Request body for POST /api/sessions."""

    stage: str = Field(..., min_length=3, max_length=64)
    doubt: str = Field(..., min_length=10, max_length=2000)
    goal_context: str | None = Field(default=None, max_length=500)

    @field_validator("stage")
    @classmethod
    def validate_stage(cls, value: str) -> str:
        cleaned = value.strip()
        if cleaned not in ALLOWED_STAGES:
            raise ValueError(f"Unsupported stage. Choose one of: {', '.join(ALLOWED_STAGES)}")
        return cleaned

    @field_validator("doubt")
    @classmethod
    def clean_doubt(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 10:
            raise ValueError("Please describe your doubt in at least 10 characters.")
        return cleaned

    @field_validator("goal_context")
    @classmethod
    def clean_goal_context(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class FollowUpRequest(BaseModel):
    """Request body for POST /api/sessions/{session_id}/message."""

    message: str = Field(..., min_length=3, max_length=1500)
    kind: Literal["roi_question", "follow_up"] = "follow_up"

    @field_validator("message")
    @classmethod
    def clean_message(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise ValueError("Follow-up message is too short.")
        return cleaned


class MessageItem(BaseModel):
    """Serialized conversation message."""

    id: int
    session_id: str
    role: Literal["user", "assistant"]
    kind: Literal["initial_doubt", "initial_guidance", "roi_question", "follow_up", "assistant_reply"]
    content: str
    structured_data: dict[str, Any] | None = None
    created_at: datetime


class SessionSummary(BaseModel):
    """Compact session card returned in GET /api/sessions for #historyView."""

    id: str
    title: str
    stage: str
    student_age: int | None = None
    initial_doubt: str
    message_count: int
    created_at: datetime
    updated_at: datetime


class SessionDetailResponse(BaseModel):
    """Full session metadata and ordered message thread."""

    id: str
    title: str
    stage: str
    student_age: int | None = None
    initial_doubt: str
    goal_context: str | None = None
    created_at: datetime
    updated_at: datetime
    messages: list[MessageItem]


class FollowUpResponse(BaseModel):
    """Response returned when appending a user follow-up + mentor reply."""

    session_id: str
    user_message: MessageItem
    assistant_message: MessageItem
