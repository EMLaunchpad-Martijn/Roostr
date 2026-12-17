"""Meet de rekendienst op een grotere, verzonnen school (zie roostr_solver/sample.py).

Toont hoe snel er een eerste rooster is en hoe de kwaliteit daarna stijgt.

Gebruik (na `pip install -e .`):
    python scripts/big_school.py                 # 20 klassen, 60 seconden
    python scripts/big_school.py 30 120          # 30 klassen, 120 seconden
    python scripts/big_school.py 12 --tsv        # lesopdrachten om te plakken in de webapp
"""

from __future__ import annotations

import sys
import threading
import time

from roostr_solver.feasibility import check_feasibility, validate_references
from roostr_solver.sample import as_tsv, make_school
from roostr_solver.solve import Progress, solve


def main() -> None:
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    classes = int(args[0]) if args else 20
    limit = float(args[1]) if len(args) > 1 else 60.0
    problem = make_school(classes, limit)
    if "--tsv" in sys.argv:
        print(as_tsv(problem))
        return

    hours = sum(lesson.hours for lesson in problem.lessons)
    print(f"{classes} klassen, {len(problem.teachers)} leerkrachten, {len(problem.rooms)} lokalen, "
          f"{len(problem.lessons)} lesopdrachten, {hours} lesuren per week")
    issues = validate_references(problem) or check_feasibility(problem)
    if issues:
        print("Problemen in de gegevens:")
        for issue in issues:
            print(" -", issue.message)
        return

    progress = Progress()
    started = time.monotonic()
    done = threading.Event()

    def report() -> None:
        last = None
        while not done.wait(1.0):
            if progress.best_penalty != last:
                last = progress.best_penalty
                print(f"  {time.monotonic() - started:6.1f}s  beste rooster: {last} strafpunten ({progress.solutions} gevonden)")

    watcher = threading.Thread(target=report, daemon=True)
    watcher.start()
    solution = solve(problem, progress)
    done.set()
    watcher.join()
    print(f"Na {time.monotonic() - started:.1f}s: {solution.status.value}")
    if solution.score:
        print("Score:", solution.score.model_dump())
    for issue in solution.issues:
        print(" -", issue.message)


if __name__ == "__main__":
    main()
