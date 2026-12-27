"""Isolated Groq LLM service for stage-aware mentorship roadmaps and follow-up chat.

All LLM calls preserve:
  - model="openai/gpt-oss-20b"
  - temperature=0.3
  - response_format={"type": "json_object"}
"""

from __future__ import annotations

import json
import logging
import re
from typing import Any

from fastapi import HTTPException, status
from groq import Groq
from pydantic import ValidationError

from backend.core.config import ENV_FILE, settings
from backend.schemas.mentor import FollowUpReplySchema, GuidanceSchema

logger = logging.getLogger(__name__)

_client: Groq | None = None

STAGE_PLAYBOOK: dict[str, str] = {
    "Class 9-10": (
        "Focus on concept depth (NCERT fundamentals), study discipline, habit building, "
        "exploring strengths calmly before stream selection (PCM/PCB/Commerce/Humanities), "
        "avoiding toxic coaching panic."
    ),
    "Class 11-12": (
        "Balance board exams (CBSE/ICSE/State) with competitive exams (JEE/NEET/CUET/CLAT). "
        "Flag backlog traps, mock-test analysis cadence, and realistic college-tier outcomes."
    ),
    "Dropper (JEE/NEET/Competitive)": (
        "Brutally honest time-budgeting, error-log revision over endless new resources, "
        "burnout/isolation management, hard checkpoint dates, and dignified backup exams."
    ),
    "1st Year Tier-2/3 CSE": (
        "CGPA floor (>8.0), core C/C++/Python + problem solving habits, Git/Linux basics, "
        "escaping tutorial hell, peer-group upgrade, early exploration of systems/web/AI."
    ),
    "2nd Year Tier-2/3 CSE": (
        "Structured DSA consistency (not random grinding), 2 real deployed projects with users/tests, "
        "CS fundamentals (OS, DBMS, CN, OOPS), hackathon/open-source proof-of-work, summer internship prep."
    ),
    "Final Year Tier-2/3 CSE": (
        "Placement survival & upside strategy: campus mass-recruiter floor vs off-campus product pipeline, "
        "resume impact metrics, mock interviews, cold outreach, backup offers, and post-grad options (GATE/MS)."
    ),
}

INITIAL_SYSTEM_PROMPT = """You are a sharp, empathetic, zero-fluff senior mentor for Indian students.
You understand Indian academic reality: board exams, JEE/NEET/CUET/GATE, dropper burnout, Tier-2/3 CSE campus placement bottlenecks, family pressure, and financial constraints.

Rules:
1. Be honest and stage-calibrated — never give generic motivational fluff or false guarantees.
2. Address the student directly as a calm, blunt older sibling/staff-engineer mentor.
3. Return STRICT JSON only matching this exact schema:
{
  "reality_check": "2-4 blunt, grounded sentences diagnosing the real bottleneck right now.",
  "high_roi_questions": [
    "4 to 5 crisp, specific follow-up questions the student SHOULD be asking next (written in first-person as clickable student prompts, e.g. 'How do I clear my Class 11 backlog in 45 days without wrecking boards?')."
  ],
  "immediate_action_plan": [
    "4 to 6 concrete, time-boxed steps the student can execute starting today."
  ],
  "safe_backup_paths": [
    "3 to 4 dignified, realistic Plan B options in India if Plan A misses."
  ]
}
"""

FOLLOW_UP_SYSTEM_PROMPT = """You are the same sharp, blunt, grounded mentor continuing a live thread with an Indian student.
Respond to the student's follow-up question directly using the conversation context.

Rules:
1. No generic filler, no repeating the entire initial roadmap, no toxic hustle-culture slogans.
2. Give concrete numbers, trade-offs, exact weekly targets, or specific decision rules tailored to their stage.
3. Keep the answer punchy and readable (short paragraphs or plain bullet lines with '- '). Do NOT use markdown headers.
4. Return STRICT JSON only matching this exact schema:
{
  "answer": "Sharp, blunt, actionable mentor answer (120-260 words max).",
  "sharp_takeaway": "One crisp 1-sentence reality check to remember.",
  "suggested_next_questions": [
    "Up to 2 optional crisp follow-up questions written in first-person."
  ]
}
"""


def _get_groq_client() -> Groq:
    """Lazily initialize the Groq SDK client so startup succeeds even before .env is filled."""
    global _client
    if not settings.groq_api_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"GROQ_API_KEY is not configured. Add it to {ENV_FILE} and restart the server.",
        )
    if _client is None:
        _client = Groq(api_key=settings.groq_api_key)
    return _client


def _extract_json_object(raw_content: str) -> dict[str, Any]:
    """Parse JSON safely, stripping stray markdown fences if a model wraps output."""
    cleaned = raw_content.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    data = json.loads(cleaned)
    if not isinstance(data, dict):
        raise ValueError("LLM response was valid JSON but not an object.")
    return data


def _normalize_string_list(value: Any, min_items: int, max_items: int) -> list[str]:
    """Ensure list fields from the LLM contain clean non-empty strings."""
    if isinstance(value, str):
        items = [line.lstrip("-*0123456789. ").strip() for line in value.splitlines()]
    elif isinstance(value, list):
        items = [str(item).strip() for item in value]
    else:
        items = []

    items = [item for item in items if item]
    return items[:max_items] if len(items) >= min_items else items


def format_guidance_as_text(guidance: GuidanceSchema) -> str:
    """Render structured 4-part guidance into plain text for DB archival and copy-to-clipboard."""
    sections = [
        "1. Reality Check",
        guidance.reality_check,
        "",
        "2. High-ROI Questions You Should Ask",
        *[f"- {q}" for q in guidance.high_roi_questions],
        "",
        "3. Immediate Action Plan",
        *[f"{idx}. {step}" for idx, step in enumerate(guidance.immediate_action_plan, start=1)],
        "",
        "4. Safe Backup Paths",
        *[f"- {path}" for path in guidance.safe_backup_paths],
    ]
    return "\n".join(sections)


def generate_initial_guidance(
    *,
    student_name: str,
    student_age: int | None,
    stage: str,
    doubt: str,
    goal_context: str | None = None,
) -> GuidanceSchema:
    """Call Groq to generate the initial structured 4-part mentorship roadmap."""
    client = _get_groq_client()
    playbook = STAGE_PLAYBOOK.get(stage, "Tailor advice carefully to the Indian student context.")
    age_text = f"{student_age} years old" if student_age is not None else "age not specified"

    user_prompt = (
        f"Student Profile:\n"
        f"- Name: {student_name}\n"
        f"- Age: {age_text}\n"
        f"- Academic Stage: {stage}\n"
        f"- Stage Coaching Lens: {playbook}\n"
        f"- Extra Goal/Constraint: {goal_context or 'None provided'}\n\n"
        f"Student's Doubt:\n{doubt}\n\n"
        f"Produce the 4-part JSON mentorship roadmap now."
    )

    try:
        completion = client.chat.completions.create(
            model=settings.groq_model,
            temperature=settings.groq_temperature,
            response_format={"type": "json_object"},
            messages=[
                {"role": "system", "content": INITIAL_SYSTEM_PROMPT},
                {"role": "user", "content": user_prompt},
            ],
        )
        raw_content = completion.choices[0].message.content or "{}"
        parsed = _extract_json_object(raw_content)

        normalized = {
            "reality_check": str(parsed.get("reality_check", "")).strip(),
            "high_roi_questions": _normalize_string_list(parsed.get("high_roi_questions"), 1, 5),
            "immediate_action_plan": _normalize_string_list(parsed.get("immediate_action_plan"), 1, 6),
            "safe_backup_paths": _normalize_string_list(parsed.get("safe_backup_paths"), 1, 4),
        }
        return GuidanceSchema.model_validate(normalized)
    except (json.JSONDecodeError, ValidationError, ValueError) as exc:
        logger.warning("Groq initial guidance validation failed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Mentor AI returned an unexpected response format. Please retry your doubt.",
        ) from exc
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Groq API call failed during initial guidance: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not reach the Mentor AI service right now. Please try again shortly.",
        ) from exc


def generate_follow_up_reply(
    *,
    student_name: str,
    student_age: int | None,
    stage: str,
    initial_doubt: str,
    goal_context: str | None,
    history_messages: list[dict[str, Any]],
    follow_up_message: str,
    is_roi_question: bool,
) -> FollowUpReplySchema:
    """Call Groq for a sharp, blunt follow-up answer within the existing mentorship session."""
    client = _get_groq_client()
    playbook = STAGE_PLAYBOOK.get(stage, "Tailor advice carefully to the Indian student context.")
    age_text = f"{student_age} years old" if student_age is not None else "age not specified"

    llm_messages: list[dict[str, str]] = [
        {"role": "system", "content": FOLLOW_UP_SYSTEM_PROMPT},
        {
            "role": "system",
            "content": (
                f"Session Context — Student: {student_name} ({age_text}) | Stage: {stage} | "
                f"Stage Lens: {playbook} | Extra Context: {goal_context or 'None'} | "
                f"Original Doubt: {initial_doubt}"
            ),
        },
    ]

    # Cap prior turns to keep latency low while preserving recent thread coherence.
    for msg in history_messages[-10:]:
        role = "assistant" if msg["role"] == "assistant" else "user"
        content = str(msg.get("content", "")).strip()
        if content:
            llm_messages.append({"role": role, "content": content[:2200]})

    label = "High-ROI question clicked by student" if is_roi_question else "Student follow-up"
    llm_messages.append(
        {
            "role": "user",
            "content": f"{label}: {follow_up_message}\n\nRespond with the required JSON object.",
        }
    )

    try:
        completion = client.chat.completions.create(
            model=settings.groq_model,
            temperature=settings.groq_temperature,
            response_format={"type": "json_object"},
            messages=llm_messages,
        )
        raw_content = completion.choices[0].message.content or "{}"
        parsed = _extract_json_object(raw_content)

        normalized = {
            "answer": str(parsed.get("answer", "")).strip(),
            "sharp_takeaway": str(parsed.get("sharp_takeaway", "")).strip(),
            "suggested_next_questions": _normalize_string_list(
                parsed.get("suggested_next_questions"), 0, 2
            ),
        }
        return FollowUpReplySchema.model_validate(normalized)
    except (json.JSONDecodeError, ValidationError, ValueError) as exc:
        logger.warning("Groq follow-up validation failed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Mentor AI returned an unexpected reply format. Please try again.",
        ) from exc
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Groq API call failed during follow-up: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not reach the Mentor AI service right now. Please try again shortly.",
        ) from exc
