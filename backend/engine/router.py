import os
import json
from fastapi import APIRouter, HTTPException
from groq import Groq

from .database import get_db_connection
from .schemas import AnalyzeRequest

router = APIRouter(prefix="/api")
client = Groq(api_key=os.getenv("GROQ_API_KEY"))
 
@router.post("/analyze")
async def analyze_text(payload: AnalyzeRequest):
    if not payload.text.strip():
        raise HTTPException(status_code=400, detail="Text cannot be empty")

    response = client.chat.completions.create(
        model="openai/gpt-oss-20b",
        response_format={"type": "json_object"},
        messages=[
            {
                "role": "system",
                "content": (
                    "You are a blunt, ultra-precise Indian academic & career mentor. "
                    "Keep every point under 18 words—zero fluff. Return ONLY valid JSON with exact keys: "
                    "\"reality_check\" (string, 2 short sentences on current stage & Indian job/exam reality), "
                    "\"questions_to_ask\" (array of 3 high-ROI questions the student doesn't know to ask yet), "
                    "\"action_plan\" (array of 3 concrete immediate actions), "
                    "\"backup_paths\" (array of 2 realistic fallback options for this stage)."
                ),
            },
            # <-- UPDATED: Pass student stage + query instead of summarize prompt
            {
                "role": "user",
                "content": f"Student Stage: {payload.stage}\nStudent Query/Details: {payload.text}",
            },
        ],
    )
    summary_text = response.choices[0].message.content
    structured = json.loads(summary_text)  # <-- ADDED: Parse JSON string into Python dict

    tagged_input = f"[{payload.stage}] {payload.text}"  # <-- MOVED ABOVE cur.execute()

    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO history (input_text, summary) VALUES (%s, %s) RETURNING id;",
                (tagged_input, summary_text),  # <-- UPDATED: Save tagged_input
            )
            new_id = cur.fetchone()["id"]
        conn.commit()

    return {"success": True, "id": new_id, "summary": summary_text, "guidance": structured}  # <-- UPDATED

@router.get("/history")
async def get_history():
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, input_text, summary, created_at FROM history ORDER BY id DESC LIMIT 10;"
            )
            rows = cur.fetchall()
    return {"success": True, "history": rows}
