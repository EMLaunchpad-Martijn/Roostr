"""HTTP-dienst rond de solver. Start lokaal met: uvicorn roostr_solver.api:app --reload"""

from __future__ import annotations

import os

from fastapi import FastAPI
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware

from .feasibility import check_feasibility, validate_references
from .models import Issue, Problem, Solution
from .solve import solve

app = FastAPI(title="Roostr solver", version="0.1.0")

origins = [o for o in os.environ.get("ROOSTR_CORS_ORIGINS", "http://localhost:3000").split(",") if o]
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["*"], allow_headers=["*"])


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/check", response_model=list[Issue])
def check(problem: Problem) -> list[Issue]:
    """Alleen de haalbaarheidscheck, zonder te puzzelen. Snel genoeg om live te tonen."""
    return validate_references(problem) or check_feasibility(problem)


@app.post("/solve", response_model=Solution)
async def solve_endpoint(problem: Problem) -> Solution:
    # De solver blokkeert; in een thread houdt de dienst andere verzoeken bereikbaar.
    return await run_in_threadpool(solve, problem)
