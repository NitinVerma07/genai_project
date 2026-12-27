"""FastAPI entry point for Stage-Aware Student Mentor AI."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles

from backend.api.auth_router import router as auth_router
from backend.api.mentor_router import router as mentor_router
from backend.core.config import ENV_FILE, FRONTEND_DIR, settings
from backend.db.migrations import run_migrations

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Run idempotent PostgreSQL migrations automatically on startup."""
    if settings.database_url:
        try:
            run_migrations()
        except Exception as exc:
            logger.error("Startup migration failed: %s", exc)
            raise
    else:
        logger.warning(
            "DATABASE_URL is not configured in %s. Migrations skipped until configured.",
            ENV_FILE,
        )
    yield


app = FastAPI(
    title="Stage-Aware Student Mentor AI",
    description="Modular FastAPI + Neon PostgreSQL + Groq mentorship platform for Indian students.",
    version="2.0.0",
    lifespan=lifespan,
)

# Restrict CORS to configured origins while supporting Bearer Authorization headers.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next) -> Response:
    """Attach baseline defensive HTTP security headers to all responses."""
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    return response


# Register API routers.
app.include_router(auth_router)
app.include_router(mentor_router)


@app.get("/api/health", tags=["Health"])
def health_check() -> dict[str, object]:
    """Lightweight startup verification endpoint."""
    return {
        "status": "ok",
        "database_configured": bool(settings.database_url),
        "groq_configured": bool(settings.groq_api_key),
        "google_auth_configured": bool(settings.google_client_id),
        "model": settings.groq_model,
    }


# Serve pure Vanilla HTML/CSS/JS frontend directly from FastAPI.
if FRONTEND_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(FRONTEND_DIR)), name="static")
else:
    logger.warning("Frontend directory not found at %s.", FRONTEND_DIR)


@app.get("/", include_in_schema=False)
def serve_index() -> FileResponse:
    """Serve the SPA entry page directly via FileResponse."""
    index_path = FRONTEND_DIR / "index.html"
    if not index_path.exists():
        raise HTTPException(status_code=404, detail="Frontend index.html not found.")
    return FileResponse(path=index_path)
