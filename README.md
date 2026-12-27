# Stage-Aware Student Mentor AI

A full-stack, multi-turn GenAI mentorship platform built with **FastAPI**, **Neon Cloud PostgreSQL**, **Groq LLM (`openai/gpt-oss-20b` JSON Mode)**, and **Vanilla HTML/CSS/JS**. Designed to deliver structured, stage-specific career and academic roadmaps for students from Class 9–10 through Final Year Engineering.

---

## Key Features

- **Stage-Aware Structured Mentorship:** Dynamically adapts prompts and guidance across academic stages (*Class 9–10, Class 11–12, Dropper, 1st–Final Year*) into a deterministic 4-part JSON response:
  1. Reality Check & Core Diagnosis
  2. High-ROI Focus Areas
  3. Immediate Action Plan
  4. Safe Backup Paths
- **Interactive Multi-Turn Follow-Up Chat:** Clickable High-ROI follow-up pills and a persistent session chat bar that maintains conversation context without blowing up token latency.
- **3-Mode Identity & Access Management (IAM):**
  - **Quick Guest Trial:** Zero-friction single-session trial backed by `sessionStorage`.
  - **Account Authentication:** Secure registration & login using `bcrypt` password hashing and stateless JWT tokens (`localStorage`).
  - **Google Sign-In:** OAuth 2.0 ID token integration with graceful fallback when `GOOGLE_CLIENT_ID` is unconfigured.
- **Persistent Session History:** User-scoped session retrieval (`WHERE user_id = %s`) with one-click **Continue Chat**, **Copy Guidance**, and parameterized **Delete** operations.
- **Motivational Grit Spotlights:** Curated landing-page sidebars (Dr. A.P.J. Abdul Kalam & Dr. B.R. Ambedkar) and an in-workspace rotating spotlight (Capt. Vikram Batra, Major Sandeep Unnikrishnan, Sunil Chhetri).

---

## Architecture & Directory Structure

```text
genai_project/
├── backend/
│   ├── api/                 # REST route controllers (auth_router.py, mentor_router.py)
│   ├── core/                # Environment config & JWT/bcrypt security utilities
│   ├── db/                  # Neon PostgreSQL connection pool & idempotent schema migrations
│   ├── schemas/             # Pydantic request/response validation models
│   ├── services/            # Groq SDK integration, prompt engineering & JSON parsing
│   └── main.py              # FastAPI app entrypoint, CORS & static asset mounting
├── frontend/
│   ├── assets/              # Static branding & icons
│   ├── css/                 # Modular stylesheets (base.css, landing.css, workspace.css)
│   ├── js/                  # Modular client logic (api.js, auth.js, ui.js, personalities.js, main.js)
│   └── index.html           # Single-page workspace & landing gate
├── requirements.txt
└── .gitignore
```

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Backend Framework** | Python 3, FastAPI, Uvicorn, Pydantic |
| **Database** | Neon Cloud PostgreSQL (`psycopg` with `dict_row`) |
| **LLM Inference** | Groq Cloud API (`openai/gpt-oss-20b`, structured JSON output) |
| **Authentication** | `bcrypt`, PyJWT (`HS256`), Google Identity Services |
| **Frontend** | Semantic HTML5, Modular CSS3, Vanilla ES6+ JavaScript |

---

## Local Setup & Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com
   cd genai_project
   ```

2. **Create & activate a virtual environment**
   ```bash
   python -m venv env
   # Windows PowerShell:
   .\env\Scripts\Activate.ps1
   # Linux/macOS:
   source env/bin/activate
   ```

3. **Install dependencies**
   ```bash
   pip install -r requirements.txt
   ```

4. **Configure environment variables**
   Create a `.env` file inside `backend/engine/.env`:
   ```env
   DATABASE_URL=postgresql://<user>:<password>@<neon-host>/<dbname>?sslmode=require
   GROQ_API_KEY=gsk_your_groq_api_key
   JWT_SECRET=your_super_secret_jwt_signing_key
   GOOGLE_CLIENT_ID=your_optional_google_oauth_client_id
   ```

5. **Run the application**
   ```bash
   uvicorn backend.main:app --reload
   ```
   Open `http://127.0.0.1:8000` in your browser (or `http://127.0.0` for interactive Swagger API documentation).

---

## Security & Engineering Highlights

- **SQL Injection Prevention:** 100% parameterized queries (`%s` placeholders) across all PostgreSQL operations.
- **Idempotent Startup Migrations:** Automatic schema verification (`CREATE TABLE IF NOT EXISTS`) on server boot for zero-downtime cloud deployments.
- **Graceful Degradation:** Optional third-party integrations (Google OAuth) dynamically expose configuration status via `/api/auth/config` so the UI never crashes when keys are omitted.
