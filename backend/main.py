import os
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel
from dotenv import load_dotenv
from groq import Groq

load_dotenv()

app = FastAPI()

# Allows requests whether index.html is opened via FastAPI (:8000) OR Live Server (:5500)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

client = Groq(api_key=os.getenv("GROQ_API_KEY"))

# Anchors reliably to genai_project/frontend/index.html regardless of terminal directory
FRONTEND_PATH = Path(__file__).resolve().parent.parent / "frontend" / "index.html"

@app.get("/")
async def home():
    return FileResponse(FRONTEND_PATH)

class AnalyzeRequest(BaseModel):
    text: str

@app.post("/api/analyze")
async def analyze_text(payload: AnalyzeRequest):
    if not payload.text.strip():
        raise HTTPException(status_code=400, detail="Text cannot be empty")

    response = client.chat.completions.create(
        model="openai/gpt-oss-20b",
        messages=[
            {"role": "user", "content": f"Summarize this in 3 crisp bullet points:\n\n{payload.text}"}
        ]
    )
    return {"success": True, "summary": response.choices[0].message.content}
