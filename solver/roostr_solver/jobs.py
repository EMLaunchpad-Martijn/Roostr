"""Berekeningen op de achtergrond: starten, volgen en stoppen.

Een grote school rekent minuten in plaats van seconden. De webapp start dan een
taak, vraagt om de paar seconden hoe ver het staat (beste rooster tot nu toe) en
kan de taak stoppen om met dat beste rooster verder te werken.

De taken leven in het geheugen van deze dienst. Dat volstaat zolang er één
rekendienst draait; een taak die niemand meer opvraagt, verdwijnt vanzelf.
"""

from __future__ import annotations

import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from typing import Literal

from pydantic import BaseModel

from .models import Issue, Problem, Solution, Status
from .solve import Progress, solve

State = Literal["wacht", "bezig", "klaar"]


class JobStatus(BaseModel):
    id: str
    state: State
    # Seconden sinds het rekenen begon (0 zolang de taak wacht).
    elapsed_s: float = 0.0
    time_limit_s: float
    # Strafpunten van het beste rooster tot nu toe, als er al een is.
    best_penalty: int | None = None
    solutions: int = 0
    solution: Solution | None = None


@dataclass
class _Job:
    id: str
    problem: Problem
    progress: Progress = field(default_factory=Progress)
    created: float = field(default_factory=time.monotonic)
    started: float | None = None
    finished: float | None = None
    touched: float = field(default_factory=time.monotonic)
    solution: Solution | None = None

    def status(self) -> JobStatus:
        now = time.monotonic()
        state: State = "klaar" if self.solution is not None else "bezig" if self.started is not None else "wacht"
        elapsed = 0.0 if self.started is None else (self.finished or now) - self.started
        return JobStatus(
            id=self.id,
            state=state,
            elapsed_s=round(elapsed, 1),
            time_limit_s=self.problem.time_limit_s,
            best_penalty=self.progress.best_penalty,
            solutions=self.progress.solutions,
            solution=self.solution,
        )


class Busy(Exception):
    """Er wachten al te veel berekeningen."""


class JobStore:
    def __init__(self, workers: int = 2, max_waiting: int = 8, keep_s: float = 900.0) -> None:
        self._pool = ThreadPoolExecutor(max_workers=workers, thread_name_prefix="roostr-job")
        self._jobs: dict[str, _Job] = {}
        self._lock = threading.Lock()
        self._max_waiting = max_waiting
        self._keep_s = keep_s

    def _sweep(self) -> None:
        """Ruimt op: klare taken na een tijd, en lopende taken waar niemand meer naar vraagt."""
        now = time.monotonic()
        for job in list(self._jobs.values()):
            idle = now - job.touched
            if job.solution is not None and idle > self._keep_s:
                del self._jobs[job.id]
            elif job.solution is None and idle > 60:
                job.progress.stop()  # de browser is weg; de rekentijd komt vrij

    def start(self, problem: Problem) -> JobStatus:
        with self._lock:
            self._sweep()
            waiting = sum(1 for j in self._jobs.values() if j.started is None and j.solution is None)
            if waiting >= self._max_waiting:
                raise Busy()
            job = _Job(id=uuid.uuid4().hex, problem=problem)
            self._jobs[job.id] = job
        self._pool.submit(self._run, job)
        return job.status()

    def _run(self, job: _Job) -> None:
        job.started = time.monotonic()
        try:
            solution = solve(job.problem, job.progress)
        except Exception:  # noqa: BLE001 - een taak mag de dienst nooit laten vastlopen
            solution = Solution(
                status=Status.UNKNOWN,
                issues=[Issue(code="rekenfout", message="De berekening is mislukt door een fout in de rekendienst.")],
            )
        job.finished = time.monotonic()
        job.solution = solution

    def get(self, job_id: str) -> JobStatus | None:
        with self._lock:
            job = self._jobs.get(job_id)
            if job is None:
                return None
            job.touched = time.monotonic()
            self._sweep()
            return job.status()

    def stop(self, job_id: str) -> JobStatus | None:
        with self._lock:
            job = self._jobs.get(job_id)
            if job is None:
                return None
            job.touched = time.monotonic()
            job.progress.stop()
            return job.status()
