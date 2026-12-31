"""HTTP-dienst rond de solver. Start lokaal met: uvicorn roostr_solver.api:app --reload"""

from __future__ import annotations

import hmac
import os

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware

from .feasibility import check_feasibility, validate_references
from .jobs import Busy, JobStatus, JobStore
from .models import Issue, Problem, Solution
from .solve import solve

# Met een token (online, met een openbaar adres) staan de automatische API-pagina's (/docs, /openapi.json) uit.
_public = not os.environ.get("ROOSTR_SOLVER_TOKEN")
app = FastAPI(
    title="Roostr solver",
    version="0.2.0",
    docs_url="/docs" if _public else None,
    redoc_url="/redoc" if _public else None,
    openapi_url="/openapi.json" if _public else None,
)

origins = [o for o in os.environ.get("ROOSTR_CORS_ORIGINS", "http://localhost:3000").split(",") if o]
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["*"], allow_headers=["*"])

jobs = JobStore(workers=int(os.environ.get("ROOSTR_SOLVER_WORKERS", "2")))


def guard(authorization: str | None = Header(default=None)) -> None:
    """Met ROOSTR_SOLVER_TOKEN ingesteld aanvaardt de dienst alleen verzoeken met dat token.

    De rekendienst hoort niet rechtstreeks aan het internet te hangen; dit is een
    tweede slot voor als ze toch bereikbaar is.
    """
    token = os.environ.get("ROOSTR_SOLVER_TOKEN")
    if token and not hmac.compare_digest(authorization or "", f"Bearer {token}"):
        raise HTTPException(status_code=401, detail="Geen toegang tot de rekendienst.")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/check", response_model=list[Issue], dependencies=[Depends(guard)])
def check(problem: Problem) -> list[Issue]:
    """Alleen de haalbaarheidscheck, zonder te puzzelen. Snel genoeg om live te tonen."""
    return validate_references(problem) or check_feasibility(problem)


@app.post("/solve", response_model=Solution, dependencies=[Depends(guard)])
async def solve_endpoint(problem: Problem) -> Solution:
    # De solver blokkeert; in een thread houdt de dienst andere verzoeken bereikbaar.
    return await run_in_threadpool(solve, problem)


@app.post("/jobs", response_model=JobStatus, dependencies=[Depends(guard)])
def start_job(problem: Problem) -> JobStatus:
    """Start een berekening op de achtergrond en geeft meteen haar nummer terug."""
    try:
        return jobs.start(problem)
    except Busy:
        raise HTTPException(status_code=429, detail="De rekendienst is druk bezet. Probeer het over een minuut opnieuw.") from None


def _found(status: JobStatus | None) -> JobStatus:
    if status is None:
        raise HTTPException(status_code=404, detail="Deze berekening bestaat niet (meer).")
    return status


@app.get("/jobs/{job_id}", response_model=JobStatus, dependencies=[Depends(guard)])
def job_status(job_id: str) -> JobStatus:
    return _found(jobs.get(job_id))


@app.post("/jobs/{job_id}/stop", response_model=JobStatus, dependencies=[Depends(guard)])
def stop_job(job_id: str) -> JobStatus:
    """Stopt het zoeken. Het beste rooster tot dan toe komt als resultaat in de status."""
    return _found(jobs.stop(job_id))
