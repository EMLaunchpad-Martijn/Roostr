"""De roostergenerator, gebouwd op Google OR-Tools CP-SAT.

Werkwijze:
1. Gegevens valideren en de haalbaarheidscheck draaien.
2. Een model bouwen met harde regels (nooit dubbel geboekt, beschikbaarheid,
   passend lokaal, alle uren geplaatst, clusters tegelijk, vastgezette lessen)
   en zachte regels als strafpunten (springuren, spreiding, wensen).
3. Oplossen binnen de tijdslimiet.
4. Als er geen rooster bestaat: het model opnieuw bouwen met "schakelaars" op
   de regels die een roostermaker kan versoepelen, en CP-SAT vragen welke
   kleine set daarvan samen botst. Die set wordt in gewone taal teruggegeven.
"""

from __future__ import annotations

import time
from collections import defaultdict
from dataclasses import dataclass, field

from ortools.sat.python import cp_model

from .feasibility import block_starts, check_feasibility, open_slots, suitable_rooms, validate_references
from .models import Issue, Lesson, Placement, Problem, Score, Solution, Status

SlotKey = tuple[int, int]


@dataclass
class _Built:
    model: cp_model.CpModel
    x: dict[tuple[str, SlotKey], cp_model.IntVar]
    y: dict[tuple[str, SlotKey, str], cp_model.IntVar]
    class_gaps: list[cp_model.IntVar] = field(default_factory=list)
    class_late_starts: list[cp_model.IntVar] = field(default_factory=list)
    teacher_gaps: list[cp_model.IntVar] = field(default_factory=list)
    spread: list[cp_model.IntVar] = field(default_factory=list)
    wish_terms: list[tuple[cp_model.IntVar, int]] = field(default_factory=list)
    # x-variabelen van het vorige rooster: 0 betekent dat dat lesuur verschoven is.
    kept: list[cp_model.IntVar] = field(default_factory=list)
    # Schakelaar -> uitleg, alleen gevuld bij het zoeken naar botsende regels.
    switches: dict[int, Issue] = field(default_factory=dict)


def _gap_vars(
    model: cp_model.CpModel, busy: list, prefix: str, late_starts: list | None = None
) -> list[cp_model.IntVar]:
    """Springuren op één dag: lesuren zonder les met zowel ervoor als erna een les.

    Met `late_starts` worden ook de lege lesuren vóór de eerste les van de dag
    geteld (een klas die pas het 4de uur begint).
    """
    n = len(busy)
    if n < 2:
        return []
    before = [model.NewBoolVar(f"{prefix}_b{p}") for p in range(n)]
    after = [model.NewBoolVar(f"{prefix}_a{p}") for p in range(n)]
    model.Add(before[0] == 0)
    model.Add(after[n - 1] == 0)
    for p in range(1, n):
        model.AddMaxEquality(before[p], [before[p - 1], busy[p - 1]])
    for p in range(n - 2, -1, -1):
        model.AddMaxEquality(after[p], [after[p + 1], busy[p + 1]])
    gaps = []
    for p in range(1, n - 1):
        g = model.NewBoolVar(f"{prefix}_g{p}")
        model.Add(g >= before[p] + after[p] - busy[p] - 1)
        gaps.append(g)
    if late_starts is not None:
        for p in range(n - 1):
            late = model.NewBoolVar(f"{prefix}_l{p}")
            model.Add(late >= after[p] - busy[p] - before[p])
            late_starts.append(late)
    return gaps


def _label(problem: Problem, lesson: Lesson) -> str:
    names = {c.id: c.name for c in problem.classes}
    return f"{lesson.subject} ({', '.join(names.get(c, c) for c in lesson.class_ids)})"


def _build(problem: Problem, with_switches: bool = False) -> _Built:
    model = cp_model.CpModel()
    grid = problem.grid
    n_days, n_periods = len(grid.days), len(grid.periods)
    slots = sorted(open_slots(problem))
    teachers = {t.id: t for t in problem.teachers}
    starts = sorted(block_starts(problem))

    x: dict[tuple[str, SlotKey], cp_model.IntVar] = {}
    y: dict[tuple[str, SlotKey, str], cp_model.IntVar] = {}
    built = _Built(model=model, x=x, y=y)
    # (les, dag) -> 1 als er die dag een blokuur van die les staat.
    block_on_day: dict[tuple[str, int], cp_model.LinearExpr] = {}

    def switch(issue: Issue):
        """Een schakelaar voor een versoepelbare regel (of None als we niet zoeken)."""
        if not with_switches:
            return None
        lit = model.NewBoolVar(f"sw_{len(built.switches)}")
        built.switches[lit.Index()] = issue
        model.AddAssumption(lit)
        return lit

    def add(constraint, lit) -> None:
        c = model.Add(constraint)
        if lit is not None:
            c.OnlyEnforceIf(lit)

    # Variabelen: x = les staat in dit slot, y = les staat in dit slot in dit lokaal.
    for lesson in problem.lessons:
        rooms = suitable_rooms(problem, lesson)
        for s in slots:
            v = model.NewBoolVar(f"x_{lesson.id}_{s[0]}_{s[1]}")
            x[(lesson.id, s)] = v
            room_vars = []
            for r in rooms:
                rv = model.NewBoolVar(f"y_{lesson.id}_{s[0]}_{s[1]}_{r}")
                y[(lesson.id, s, r)] = rv
                room_vars.append(rv)
            # Precies één lokaal als de les er staat, geen als ze er niet staat.
            model.Add(sum(room_vars) == v)

        # Alle uren van de lesopdracht worden geplaatst.
        model.Add(sum(x[(lesson.id, s)] for s in slots) == lesson.hours)

        # Max. uren per dag voor deze les (hard).
        if lesson.max_per_day is not None:
            lit = switch(Issue(code="regel_max_per_dag", message=f"{_label(problem, lesson)}: max. {lesson.max_per_day} uur per dag", refs=[lesson.id]))
            for d in range(n_days):
                day_slots = [s for s in slots if s[0] == d]
                add(sum(x[(lesson.id, s)] for s in day_slots) <= lesson.max_per_day, lit)

        # Blokuren: twee lesuren na elkaar, zelfde dag, zelfde lokaal, niet over de middag.
        if lesson.double_periods:
            n = lesson.double_periods
            lit = switch(Issue(code="regel_blokuur", message=f"{_label(problem, lesson)}: {n} {'blokuur' if n == 1 else 'blokuren'}", refs=[lesson.id]))
            block_vars: dict[SlotKey, cp_model.IntVar] = {}
            for s in starts:
                nxt = (s[0], s[1] + 1)
                b = model.NewBoolVar(f"b_{lesson.id}_{s[0]}_{s[1]}")
                model.AddImplication(b, x[(lesson.id, s)])
                model.AddImplication(b, x[(lesson.id, nxt)])
                for r in rooms:
                    model.Add(y[(lesson.id, s, r)] == y[(lesson.id, nxt, r)]).OnlyEnforceIf(b)
                block_vars[s] = b
            if block_vars:
                add(sum(block_vars.values()) == n, lit)
            else:
                add(x[(lesson.id, slots[0])] >= 2, lit)  # nergens plaats voor een blokuur
            for d in range(n_days):
                on_day = [b for s, b in block_vars.items() if s[0] == d]
                if on_day:
                    model.Add(sum(on_day) <= 1)
                    block_on_day[(lesson.id, d)] = sum(on_day)

    # Leerkracht niet beschikbaar (hard) + nooit twee lessen tegelijk.
    by_teacher: dict[str, list[Lesson]] = defaultdict(list)
    for lesson in problem.lessons:
        for tid in lesson.teacher_ids:
            by_teacher[tid].append(lesson)

    teacher_busy: dict[str, dict[SlotKey, cp_model.IntVar]] = {}
    for tid, lessons in by_teacher.items():
        teacher = teachers.get(tid)
        if teacher is None:
            continue
        unavailable = {s.key() for s in teacher.unavailable} & set(slots)
        if unavailable:
            lit = switch(Issue(code="regel_beschikbaarheid", message=f"{teacher.name} is niet beschikbaar op {len(unavailable)} lesuren", refs=[tid]))
            for s in unavailable:
                for lesson in lessons:
                    add(x[(lesson.id, s)] == 0, lit)
        busy = {}
        for s in slots:
            b = model.NewBoolVar(f"tb_{tid}_{s[0]}_{s[1]}")
            model.Add(sum(x[(lesson.id, s)] for lesson in lessons) == b)
            busy[s] = b
        teacher_busy[tid] = busy
        if teacher.max_periods_per_day is not None:
            lit = switch(Issue(code="regel_leerkracht_max_per_dag", message=f"{teacher.name}: max. {teacher.max_periods_per_day} lesuren per dag", refs=[tid]))
            for d in range(n_days):
                add(sum(busy[s] for s in slots if s[0] == d) <= teacher.max_periods_per_day, lit)
        for w in teacher.wishes:
            if w.slot.key() in busy:
                built.wish_terms.append((busy[w.slot.key()], w.weight))

    # Clusters: lessen in dezelfde cluster staan altijd tegelijk.
    clusters: dict[str, list[Lesson]] = defaultdict(list)
    for lesson in problem.lessons:
        if lesson.cluster:
            clusters[lesson.cluster].append(lesson)
    for members in clusters.values():
        first = members[0]
        for other in members[1:]:
            for s in slots:
                model.Add(x[(other.id, s)] == x[(first.id, s)])

    # Klassen: nooit twee lessen tegelijk. Een cluster telt één keer.
    class_busy: dict[str, dict[SlotKey, cp_model.IntVar]] = {}
    for cls in problem.classes:
        reps: list[Lesson] = []
        seen: set[str] = set()
        for lesson in problem.lessons:
            if cls.id not in lesson.class_ids:
                continue
            if lesson.cluster:
                if lesson.cluster in seen:
                    continue
                seen.add(lesson.cluster)
            reps.append(lesson)
        if not reps:
            continue
        busy = {}
        for s in slots:
            b = model.NewBoolVar(f"cb_{cls.id}_{s[0]}_{s[1]}")
            model.Add(sum(x[(lesson.id, s)] for lesson in reps) == b)
            busy[s] = b
        class_busy[cls.id] = busy
        if cls.max_periods_per_day is not None:
            lit = switch(Issue(code="regel_klas_max_per_dag", message=f"Klas {cls.name}: max. {cls.max_periods_per_day} lesuren per dag", refs=[cls.id]))
            for d in range(n_days):
                add(sum(busy[s] for s in slots if s[0] == d) <= cls.max_periods_per_day, lit)

    # Lokalen: nooit twee lessen tegelijk.
    by_room_slot: dict[tuple[str, SlotKey], list] = defaultdict(list)
    for (_, s, r), v in y.items():
        by_room_slot[(r, s)].append(v)
    for vars_ in by_room_slot.values():
        if len(vars_) > 1:
            model.AddAtMostOne(vars_)

    # Vastgezette lessen.
    for pin in problem.pins:
        key = (pin.lesson_id, pin.slot.key())
        if key not in x:
            continue
        lit = switch(Issue(code="regel_vastgezet", message=f"Vastgezette les {pin.lesson_id} op {grid.days[pin.slot.day]} {grid.periods[pin.slot.period]}", refs=[pin.lesson_id]))
        add(x[key] == 1, lit)
        if pin.room_id:
            rkey = (pin.lesson_id, pin.slot.key(), pin.room_id)
            if rkey in y:
                add(y[rkey] == 1, lit)
            else:
                add(x[key] == 0, lit)  # lokaal past niet: maakt de vastzetting onmogelijk

    # Zachte regels.
    def day_busy(busy: dict[SlotKey, cp_model.IntVar], d: int) -> list:
        # Gesloten slots tellen als "geen les" en breken een dag dus niet op.
        return [busy.get((d, p), 0) for p in range(n_periods)]

    for cid, busy in class_busy.items():
        for d in range(n_days):
            built.class_gaps += _gap_vars(model, day_busy(busy, d), f"cg_{cid}_{d}", built.class_late_starts)
    for tid, busy in teacher_busy.items():
        for d in range(n_days):
            built.teacher_gaps += _gap_vars(model, day_busy(busy, d), f"tg_{tid}_{d}")

    # Spreiding: per les liefst max. één uur per dag (als er genoeg dagen zijn).
    # Een blokuur telt als één keer: op een blokuurdag zijn twee uren dus in orde.
    for lesson in problem.lessons:
        if lesson.hours - lesson.double_periods > n_days:
            continue
        for d in range(n_days):
            day_slots = [s for s in slots if s[0] == d]
            if len(day_slots) < 2:
                continue
            excess = model.NewIntVar(0, len(day_slots), f"sp_{lesson.id}_{d}")
            model.Add(excess >= sum(x[(lesson.id, s)] for s in day_slots) - 1 - block_on_day.get((lesson.id, d), 0))
            built.spread.append(excess)

    # Zo weinig mogelijk wijzigen tegenover het vorige rooster.
    previous = {(p.lesson_id, (p.day, p.period)): p.room_id for p in problem.previous}
    for (lid, s), room in previous.items():
        if (lid, s) not in x:
            continue
        model.AddHint(x[(lid, s)], 1)
        if (lid, s, room) in y:
            model.AddHint(y[(lid, s, room)], 1)
        built.kept.append(x[(lid, s)])

    w = problem.weights
    model.Minimize(
        w.class_gap * sum(built.class_gaps)
        + w.class_late_start * sum(built.class_late_starts)
        + w.teacher_gap * sum(built.teacher_gaps)
        + w.spread * sum(built.spread)
        + w.wish * sum(v * weight for v, weight in built.wish_terms)
        + w.stability * sum(1 - v for v in built.kept)
    )
    return built


def _explain_infeasible(problem: Problem, time_limit: float) -> list[Issue]:
    built = _build(problem, with_switches=True)
    if not built.switches:
        return [Issue(code="geen_rooster", message="Er bestaat geen rooster dat aan alle harde regels voldoet. Controleer de lesopdrachten, klassen en lokalen.")]
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = time_limit
    solver.parameters.num_workers = 1  # nodig om de botsende regels te vinden
    status = solver.Solve(built.model)
    if status != cp_model.INFEASIBLE:
        return [Issue(code="geen_rooster", message="Er bestaat geen rooster dat aan alle harde regels voldoet.")]
    core = solver.SufficientAssumptionsForInfeasibility()
    rules = [built.switches[i] for i in core if i in built.switches]
    if not rules:
        return [Issue(code="geen_rooster", message="Er bestaat geen rooster, ook niet als je beschikbaarheden en maxima versoepelt. Kijk naar het aantal uren per klas en per lokaal.")]
    listed = "; ".join(r.message for r in rules)
    refs = [ref for r in rules for ref in r.refs]
    return [Issue(
        code="botsende_regels",
        message=f"Deze regels kunnen niet samen: {listed}. Versoepel er één om een rooster te krijgen.",
        refs=refs,
    )]


def solve(problem: Problem) -> Solution:
    start = time.monotonic()

    invalid = validate_references(problem)
    if invalid:
        return Solution(status=Status.INVALID, issues=invalid, wall_time_s=time.monotonic() - start)

    issues = check_feasibility(problem)
    if issues:
        return Solution(status=Status.INFEASIBLE, issues=issues, wall_time_s=time.monotonic() - start)

    built = _build(problem)
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = problem.time_limit_s
    solver.parameters.num_workers = 8
    status = solver.Solve(built.model)

    if status == cp_model.INFEASIBLE:
        remaining = max(1.0, problem.time_limit_s - (time.monotonic() - start))
        return Solution(
            status=Status.INFEASIBLE,
            issues=_explain_infeasible(problem, remaining),
            wall_time_s=time.monotonic() - start,
        )
    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return Solution(
            status=Status.UNKNOWN,
            issues=[Issue(code="tijd_op", message=f"Binnen {problem.time_limit_s:g} seconden is geen rooster gevonden. Probeer een langere rekentijd.")],
            wall_time_s=time.monotonic() - start,
        )

    placements = [
        Placement(lesson_id=lid, day=s[0], period=s[1], room_id=r)
        for (lid, s, r), v in built.y.items()
        if solver.Value(v)
    ]
    placements.sort(key=lambda p: (p.day, p.period, p.lesson_id))
    score = Score(
        penalty=int(solver.ObjectiveValue()),
        class_gaps=sum(solver.Value(v) for v in built.class_gaps),
        class_late_starts=sum(solver.Value(v) for v in built.class_late_starts),
        teacher_gaps=sum(solver.Value(v) for v in built.teacher_gaps),
        spread=sum(solver.Value(v) for v in built.spread),
        wishes_broken=sum(1 for v, _ in built.wish_terms if solver.Value(v)),
        changes=sum(1 for v in built.kept if not solver.Value(v)),
    )
    return Solution(
        status=Status.OPTIMAL if status == cp_model.OPTIMAL else Status.FEASIBLE,
        placements=placements,
        score=score,
        wall_time_s=time.monotonic() - start,
    )
