import os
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
        messages=[
            {"role": "user", "content": f"Summarize this in 3 crisp bullet points:\n\n{payload.text}"}
        ],
    )
    summary_text = response.choices[0].message.content

    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO history (input_text, summary) VALUES (%s, %s) RETURNING id;",
                (payload.text, summary_text),
            )
            new_id = cur.fetchone()["id"]
        conn.commit()

    return {"success": True, "id": new_id, "summary": summary_text}


@router.get("/history")
async def get_history():
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, input_text, summary, created_at FROM history ORDER BY id DESC LIMIT 10;"
            )
            rows = cur.fetchall()
    return {"success": True, "history": rows}
