"""De roostergenerator, gebouwd op Google OR-Tools CP-SAT.

Werkwijze:
1. Gegevens valideren en de haalbaarheidscheck draaien.
2. Een model bouwen met harde regels (nooit dubbel geboekt, beschikbaarheid,
   passend lokaal, alle uren geplaatst, clusters tegelijk, vastgezette lessen)
   en zachte regels als strafpunten (springuren, spreiding, wensen).
3. Oplossen binnen de tijdslimiet. Een grote school gaat in stappen: eerst alleen
   de tijdstippen (een veel kleiner model), dan de lokalen bij die tijdstippen,
   en daarna met dat rooster als startpunt alles samen verder verbeteren. De
   tijdstippen worden verbeterd door te zoeken in buurten: telkens een paar
   klassen losmaken en opnieuw puzzelen terwijl de rest blijft staan.
4. Als er geen rooster bestaat: het model opnieuw bouwen met "schakelaars" op
   de regels die een roostermaker kan versoepelen, en CP-SAT vragen welke
   kleine set daarvan samen botst. Die set wordt in gewone taal teruggegeven.
"""

from __future__ import annotations

import os
import random
import threading
import time
from collections import defaultdict
from dataclasses import dataclass, field

from ortools.sat.python import cp_model

from .feasibility import (
    TEACHER_GAP_LIMIT,
    banned_text,
    block_starts,
    block_word,
    can_switch_campus_after,
    check_feasibility,
    consecutive_windows,
    day_groups,
    free_half_days_wanted,
    full_day_ends,
    half_days,
    heavy_spread_limit,
    in_moment,
    in_week,
    lesson_banned,
    lesson_campus,
    loose_units,
    lunch_periods,
    moment_label,
    moment_of,
    morning_periods,
    next_day_applies,
    open_slots,
    periods_text,
    preferred_room,
    room_closed,
    same_period_floor,
    subjects_text,
    suitable_rooms,
    titular_lessons,
    uses_campuses,
    validate_references,
    week_count,
    weeks_of,
)
from .models import Issue, Lesson, Placement, Problem, RuleCheck, Score, Solution, Status
from .scoring import score_of

SlotKey = tuple[int, int]


class Progress:
    """Voortgang van een lopende berekening, voor wie ze van buitenaf volgt of wil stoppen."""

    def __init__(self) -> None:
        self.best_penalty: int | None = None
        self.solutions = 0
        self._stop = threading.Event()
        self._solver: cp_model.CpSolver | None = None

    @property
    def stopped(self) -> bool:
        return self._stop.is_set()

    def stop(self) -> None:
        """Stopt het zoeken; het beste rooster tot nu toe wordt het resultaat."""
        self._stop.set()
        if self._solver is not None:
            self._solver.StopSearch()


class _Watcher(cp_model.CpSolverSolutionCallback):
    """Houdt bij elke betere oplossing de voortgang bij, en wanneer die kwam."""

    def __init__(self, progress: Progress) -> None:
        super().__init__()
        self._progress = progress
        self._own_best: int | None = None
        self.last_better: float | None = None

    def on_solution_callback(self) -> None:
        # Zoekers melden soms een slechter rooster dan het beste tot nu toe, en bij het zoeken
        # in buurten komt het beste rooster elke ronde eerst zelf terug: dat tellen we niet.
        penalty = int(self.ObjectiveValue())
        if self._own_best is None or penalty < self._own_best:
            self._own_best = penalty
            self.last_better = _work_seconds()
        best = self._progress.best_penalty
        if best is None or penalty < best:
            self._progress.solutions += 1
            self._progress.best_penalty = penalty
        if self._progress.stopped:
            self.StopSearch()


def _single_day_var(model: cp_model.CpModel, busy: list, prefix: str) -> list[cp_model.IntVar]:
    """Een dag met precies één lesuur: 1 als er op een lesuur les is en op geen enkel ander.

    Per lesuur één ongelijkheid (les hier min de lessen elders) geeft de solver een sterkere
    ondergrens dan één telling voor de hele dag, zodat hij sneller bewijst dat een rooster het beste is."""
    open_slots = [b for b in busy if not isinstance(b, int)]
    if not open_slots:
        return []
    single = model.NewBoolVar(f"{prefix}_s")
    total = sum(open_slots)
    for b in open_slots:
        model.Add(single >= 2 * b - total)
    return [single]


@dataclass
class _Built:
    model: cp_model.CpModel
    x: dict[tuple[str, SlotKey], cp_model.IntVar]
    y: dict[tuple[str, SlotKey, str], cp_model.IntVar]
    class_gaps: list[cp_model.IntVar] = field(default_factory=list)
    class_late_starts: list[cp_model.IntVar] = field(default_factory=list)
    teacher_gaps: list[cp_model.IntVar] = field(default_factory=list)
    spread: list[cp_model.IntVar] = field(default_factory=list)
    spread_heavy: list[cp_model.IntVar] = field(default_factory=list)
    wish_terms: list[tuple[cp_model.IntVar, int]] = field(default_factory=list)
    # Per lesuur van een les met een eigen lokaal: (x, y in dat lokaal). x=1 en y=0 is een gemiste keer.
    room_terms: list[tuple[cp_model.IntVar, cp_model.IntVar]] = field(default_factory=list)
    # Per leerkracht en dag: het aantal campussen waar die dag les is, min één.
    campus_trips: list[cp_model.IntVar] = field(default_factory=list)
    # x-variabelen van het vorige rooster: 0 betekent dat dat lesuur verschoven is.
    kept: list[cp_model.IntVar] = field(default_factory=list)
    # x-variabelen van lesuren buiten het deel van de dag dat de les liefst heeft.
    moment_misses: list[cp_model.IntVar] = field(default_factory=list)
    # Per leerkracht en dag: 1 als die dag maar één lesuur heeft.
    single_days: list[cp_model.IntVar] = field(default_factory=list)
    # Per les en paar dagen na elkaar: 1 als de les op beide dagen staat.
    next_days: list[cp_model.IntVar] = field(default_factory=list)
    # Per klas, week en dag: 1 als de dag niet begint met een les van de klastitularis (zie Weights.titular_first).
    titular_misses: list[cp_model.IntVar] = field(default_factory=list)
    # Per les: hoeveel lesuren meer dan nodig het vak in de week gebruikt (zie Weights.lesson_same_period).
    period_changes: list[cp_model.IntVar] = field(default_factory=list)
    # Per leerkracht en week: hoeveel vrije halve dagen er ontbreken (zie Teacher.free_half_days).
    half_days_missing: list[cp_model.IntVar] = field(default_factory=list)
    # Per leerkracht en week: springuren boven TEACHER_GAP_LIMIT (zie Weights.teacher_many_gaps).
    many_gaps: list[cp_model.IntVar] = field(default_factory=list)
    # Schakelaar -> uitleg, alleen gevuld bij het zoeken naar botsende regels.
    switches: dict[int, Issue] = field(default_factory=dict)
    switch_vars: dict[int, cp_model.IntVar] = field(default_factory=dict)
    # (les, eerste lesuur) -> 1 als daar een blokuur van die les begint.
    blocks: dict[tuple[str, SlotKey], cp_model.IntVar] = field(default_factory=dict)


def _gap_vars(
    model: cp_model.CpModel, busy: list, prefix: str, late_starts: list | None = None, lunch: set[int] | None = None
) -> list[cp_model.IntVar]:
    """Springuren op één dag: lesuren zonder les met zowel ervoor als erna een les.

    Met `late_starts` worden ook de lege lesuren vóór de eerste les van de dag
    geteld (een klas die pas het 4de uur begint). `lunch` zijn de plaatsen van een
    verspringende middagpauze: één leeg lesuur daarvan is de pauze, geen springuur.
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
    in_lunch = []
    for p in range(1, n - 1):
        g = model.NewBoolVar(f"{prefix}_g{p}")
        model.Add(g >= before[p] + after[p] - busy[p] - 1)
        (in_lunch if lunch and p in lunch else gaps).append(g)
    if in_lunch:
        # Alle lege lesuren van de middagpauze op één na tellen.
        extra = model.NewIntVar(0, len(in_lunch), f"{prefix}_gl")
        model.Add(extra >= sum(in_lunch) - 1)
        gaps.append(extra)
    if late_starts is not None:
        for p in range(n - 1):
            late = model.NewBoolVar(f"{prefix}_l{p}")
            model.Add(late >= after[p] - busy[p] - before[p])
            late_starts.append(late)
    return gaps


def _one_per_week(model: cp_model.CpModel, entries: list[tuple[str | None, cp_model.IntVar]], weeks: tuple) -> None:
    """Hoogstens één van deze lessen tegelijk. Een A-les en een B-les botsen niet met
    elkaar: de regel geldt per week."""
    if len(entries) < 2:
        return
    if all(week is None for week, _ in entries):
        model.AddAtMostOne(v for _, v in entries)
        return
    for w in weeks:
        active = [v for week, v in entries if week is None or week == w]
        if len(active) > 1:
            model.AddAtMostOne(active)


def _label(problem: Problem, lesson: Lesson) -> str:
    names = {c.id: c.name for c in problem.classes}
    return f"{lesson.subject} ({', '.join(names.get(c, c) for c in lesson.class_ids)})"


def _build(problem: Problem, with_switches: bool = False, rooms_too: bool = True) -> _Built:
    """Bouwt het model. Met `rooms_too=False` alleen de tijdstippen: lokalen worden
    dan geteld per groep (nooit meer lessen tegelijk dan er passende lokalen zijn)
    in plaats van één voor één toegewezen. Dat model is veel kleiner en dient als
    eerste stap voor grote scholen."""
    model = cp_model.CpModel()
    grid = problem.grid
    n_days, n_periods = len(grid.days), len(grid.periods)
    slots = sorted(open_slots(problem))
    teachers = {t.id: t for t in problem.teachers}
    morning = morning_periods(problem)
    starts_by_size = {size: sorted(block_starts(problem, size)) for size in {lesson.block_size for lesson in problem.lessons}}
    # Eén gewone week, of een A- en een B-week zodra een les maar om de twee weken valt.
    weeks = weeks_of(problem)
    week_of = {lesson.id: lesson.week for lesson in problem.lessons}

    def own_weeks(lessons: list[Lesson]) -> tuple[tuple, int]:
        """De weken waarin deze lessen er anders uitzien, en hoe vaak elke week telt.
        Zonder A- of B-les zijn beide weken gelijk: dan volstaat één week die dubbel telt."""
        if any(lesson.week for lesson in lessons):
            return weeks, 1
        return weeks[:1], len(weeks)

    x: dict[tuple[str, SlotKey], cp_model.IntVar] = {}
    y: dict[tuple[str, SlotKey, str], cp_model.IntVar] = {}
    built = _Built(model=model, x=x, y=y)
    # (les, dag) -> 1 als er die dag een blokuur van die les staat.
    block_on_day: dict[tuple[str, int], cp_model.LinearExpr] = {}
    pair_on_day: dict[tuple[str, int], cp_model.IntVar] = {}
    # Alleen zonder lokalen: welke lessen precies deze verzameling lokalen kunnen gebruiken.
    room_sets: dict[frozenset[str], list[Lesson]] = defaultdict(list)
    suitable: dict[str, list[str]] = {}

    def switch(issue: Issue):
        """Een schakelaar voor een versoepelbare regel (of None als we niet zoeken)."""
        if not with_switches:
            return None
        lit = model.NewBoolVar(f"sw_{len(built.switches)}")
        built.switches[lit.Index()] = issue
        built.switch_vars[lit.Index()] = lit
        model.AddAssumption(lit)
        return lit

    def add(constraint, lit) -> None:
        c = model.Add(constraint)
        if lit is not None:
            c.OnlyEnforceIf(lit)

    room_by_id = {r.id: r for r in problem.rooms}
    room_lits: dict[str, object] = {}

    def room_switch(room):
        """Eén schakelaar per lokaal voor "elke week op deze lesuren niet beschikbaar"."""
        if room.id not in room_lits:
            room_lits[room.id] = switch(Issue(
                code="regel_lokaal_dicht",
                message=f"{room.name} is niet beschikbaar op {len(room.unavailable)} lesuren",
                refs=[room.id],
            ))
        return room_lits[room.id]

    # Variabelen: x = les staat in dit slot, y = les staat in dit slot in dit lokaal.
    for lesson in problem.lessons:
        rooms = suitable_rooms(problem, lesson)
        suitable[lesson.id] = rooms
        if not rooms_too:
            room_sets[frozenset(rooms)].append(lesson)
        for s in slots:
            v = model.NewBoolVar(f"x_{lesson.id}_{s[0]}_{s[1]}")
            x[(lesson.id, s)] = v
            if not rooms_too:
                if not rooms:
                    model.Add(v == 0)
                continue
            room_vars = []
            for r in rooms:
                rv = model.NewBoolVar(f"y_{lesson.id}_{s[0]}_{s[1]}_{r}")
                y[(lesson.id, s, r)] = rv
                room_vars.append(rv)
                if room_closed(room_by_id[r], s):
                    add(rv == 0, room_switch(room_by_id[r]))  # het lokaal is dan elke week niet beschikbaar
            # Precies één lokaal als de les er staat, geen als ze er niet staat.
            model.Add(sum(room_vars) == v)

        # Alle uren van de lesopdracht worden geplaatst.
        model.Add(sum(x[(lesson.id, s)] for s in slots) == lesson.hours)

        # Nooit op deze lesuren (op elke dag) of deze dagen, bv. LO niet meteen na de middag.
        if lesson.not_periods or lesson.not_days:
            lit = switch(Issue(code="regel_niet_op", message=f"{_label(problem, lesson)}: niet op {banned_text(problem, lesson)}", refs=[lesson.id]))
            inside = [x[(lesson.id, s)] for s in slots if lesson_banned(lesson, s)]
            if inside:
                add(sum(inside) == 0, lit)

        # Voormiddag of namiddag: hard ("enkel") of als voorkeur.
        part, strict = moment_of(lesson)
        if part is not None:
            outside = [x[(lesson.id, s)] for s in slots if not in_moment(problem, lesson, s[1], morning)]
            if strict:
                lit = switch(Issue(code="regel_moment", message=f"{_label(problem, lesson)}: {moment_label(lesson)}", refs=[lesson.id]))
                if outside:
                    add(sum(outside) == 0, lit)
            else:
                built.moment_misses += outside * week_count(problem, lesson)

        # Max. uren per dag voor deze les (hard).
        if lesson.max_per_day is not None:
            lit = switch(Issue(code="regel_max_per_dag", message=f"{_label(problem, lesson)}: max. {lesson.max_per_day} uur per dag", refs=[lesson.id]))
            for d in range(n_days):
                day_slots = [s for s in slots if s[0] == d]
                add(sum(x[(lesson.id, s)] for s in day_slots) <= lesson.max_per_day, lit)

        # Blokken: twee (blokuur), drie of vier lesuren na elkaar, zelfde dag, zelfde lokaal, niet over de middag.
        if lesson.double_periods:
            n = lesson.double_periods
            lit = switch(Issue(code="regel_blokuur", message=f"{_label(problem, lesson)}: {n} {block_word(lesson)}{', telkens twee op dezelfde dag' if lesson.blocks_same_day and n >= 2 else ''}", refs=[lesson.id]))
            block_vars: dict[SlotKey, cp_model.IntVar] = {}
            for s in starts_by_size[lesson.block_size]:
                run = [(s[0], s[1] + i) for i in range(lesson.block_size)]
                b = model.NewBoolVar(f"b_{lesson.id}_{s[0]}_{s[1]}")
                for part in run:
                    model.AddImplication(b, x[(lesson.id, part)])
                for part in run[1:] if rooms_too else ():
                    for r in rooms:
                        model.Add(y[(lesson.id, s, r)] == y[(lesson.id, part, r)]).OnlyEnforceIf(b)
                block_vars[s] = b
                built.blocks[(lesson.id, s)] = b
            if block_vars:
                add(sum(block_vars.values()) == n, lit)
            else:
                add(x[(lesson.id, slots[0])] >= 2, lit)  # nergens plaats voor een blokuur
            for d in range(n_days):
                on_day = [b for s, b in block_vars.items() if s[0] == d]
                if not on_day:
                    continue
                block_on_day[(lesson.id, d)] = sum(on_day)
                if lesson.blocks_same_day:
                    # Per twee op dezelfde dag (bv. voormiddag en namiddag), zonder dat ze elkaar overlappen.
                    pair = model.NewBoolVar(f"bp_{lesson.id}_{d}")
                    add(sum(on_day) == 2 * pair, lit)
                    model.Add(2 * pair <= sum(on_day))  # ook bij een versoepelde regel telt een paar pas met twee blokken
                    pair_on_day[(lesson.id, d)] = pair
                    for p in {s[1] + i for s in block_vars if s[0] == d for i in range(lesson.block_size)}:
                        covering = [b for s, b in block_vars.items() if s[0] == d and s[1] <= p < s[1] + lesson.block_size]
                        if len(covering) > 1:
                            model.Add(sum(covering) <= 1)
                else:
                    model.Add(sum(on_day) <= 1)

    # Campussen: wie op twee campussen les heeft, kan niet van de ene naar de andere
    # tussen twee lesuren die op elkaar volgen (hard), en een leerkracht geeft liefst
    # op één campus per dag les (zacht).
    campus_of = {lesson.id: lesson_campus(problem, lesson) for lesson in problem.lessons} if uses_campuses(problem) else {}
    slot_set = set(slots)
    tight = [
        (s, (s[0], s[1] + 1))
        for s in slots
        if (s[0], s[1] + 1) in slot_set and not can_switch_campus_after(problem, s[1])
    ]

    def campus_rules(active: list[Lesson], issue: Issue, tag: str, repeat: int, lits: list, count_trips: bool) -> None:
        by_campus: dict[str, list[Lesson]] = defaultdict(list)
        for lesson in active:
            campus = campus_of.get(lesson.id)
            if campus:
                by_campus[campus].append(lesson)
        if len(by_campus) < 2:
            return
        # Hoogstens één les tegelijk per leerkracht of klas, dus dit is 0 of 1.
        at = [{s: sum(x[(lesson.id, s)] for lesson in members) for s in slots} for members in by_campus.values()]
        if not lits:
            lits.append(switch(issue))
        for a, b in tight:
            for i, here in enumerate(at):
                for j, there in enumerate(at):
                    if i != j:
                        add(here[a] + there[b] <= 1, lits[0])
        if not count_trips:
            return
        for d in range(n_days):
            present = []
            for i, here in enumerate(at):
                on_campus = model.NewBoolVar(f"cp_{tag}_{d}_{i}")
                for s in slots:
                    if s[0] == d:
                        model.Add(on_campus >= here[s])
                present.append(on_campus)
            trips = model.NewIntVar(0, len(present) - 1, f"ct_{tag}_{d}")
            model.Add(trips >= sum(present) - 1)
            built.campus_trips += [trips] * repeat

    # Leerkracht niet beschikbaar (hard) + nooit twee lessen tegelijk.
    by_teacher: dict[str, list[Lesson]] = defaultdict(list)
    for lesson in problem.lessons:
        for tid in lesson.teacher_ids:
            by_teacher[tid].append(lesson)

    # Per leerkracht en per klas: (bezet per slot, hoe vaak die week telt, naam voor variabelen).
    teacher_busy: dict[str, list[tuple[dict[SlotKey, cp_model.IntVar], int, str]]] = {}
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
        day_lit = days_lit = None
        if teacher.max_periods_per_day is not None:
            day_lit = switch(Issue(code="regel_leerkracht_max_per_dag", message=f"{teacher.name}: max. {teacher.max_periods_per_day} lesuren per dag", refs=[tid]))
        least = teacher.min_periods_per_day if (teacher.min_periods_per_day or 0) > 1 else None
        least_lit = (
            switch(Issue(code="regel_leerkracht_min_per_dag", message=f"{teacher.name}: minstens {least} lesuren op een lesdag", refs=[tid]))
            if least
            else None
        )
        run_lit = None
        most = teacher.max_consecutive
        windows = consecutive_windows(problem, most + 1) if most is not None else []
        if windows:
            run_lit = switch(Issue(code="regel_leerkracht_na_elkaar", message=f"{teacher.name}: hoogstens {most} {'lesuur' if most == 1 else 'lesuren'} na elkaar", refs=[tid]))
        max_days = teacher.max_days_per_week
        if max_days is not None and max_days < n_days:
            days_lit = switch(Issue(code="regel_leerkracht_max_dagen", message=f"{teacher.name}: les op hoogstens {max_days} {'dag' if max_days == 1 else 'dagen'}", refs=[tid]))
        else:
            max_days = None
        teacher_weeks, repeat = own_weeks(lessons)
        teacher_busy[tid] = []
        campus_lits: list = []
        campus_issue = Issue(code="regel_campus", message=f"{teacher.name}: geen tijd om van campus te wisselen tussen twee lesuren na elkaar", refs=[tid])
        for week in teacher_weeks:
            tag = f"{tid}_{week}" if week else tid
            active = [lesson for lesson in lessons if in_week(lesson, week)]
            campus_rules(active, campus_issue, tag, repeat, campus_lits, count_trips=True)
            busy = {}
            for s in slots:
                b = model.NewBoolVar(f"tb_{tag}_{s[0]}_{s[1]}")
                model.Add(sum(x[(lesson.id, s)] for lesson in active) == b)
                busy[s] = b
            teacher_busy[tid].append((busy, repeat, tag))
            if teacher.max_periods_per_day is not None:
                for d in range(n_days):
                    add(sum(busy[s] for s in slots if s[0] == d) <= teacher.max_periods_per_day, day_lit)
            if least:
                for d in range(n_days):
                    day = [busy[s] for s in slots if s[0] == d]
                    if not day:
                        continue
                    teaches = model.NewBoolVar(f"tl_{tag}_{d}")
                    for b in day:
                        model.AddImplication(b, teaches)
                    add(sum(day) >= least * teaches, least_lit)
            for window in windows:
                parts = [busy[s] for s in window if s in busy]
                if len(parts) > most:
                    add(sum(parts) <= most, run_lit)
            if max_days is not None:
                used = []
                for d in range(n_days):
                    u = model.NewBoolVar(f"td_{tag}_{d}")
                    for s in slots:
                        if s[0] == d:
                            model.AddImplication(busy[s], u)
                    used.append(u)
                add(sum(used) <= max_days, days_lit)
            for w in teacher.wishes:
                if w.slot.key() in busy:
                    built.wish_terms.append((busy[w.slot.key()], w.weight * repeat))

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
    class_busy: dict[str, list[tuple[dict[SlotKey, cp_model.IntVar], int, str]]] = {}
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
        lit = None
        if cls.max_periods_per_day is not None:
            lit = switch(Issue(code="regel_klas_max_per_dag", message=f"Klas {cls.name}: max. {cls.max_periods_per_day} lesuren per dag", refs=[cls.id]))
        away = {sl.key() for sl in cls.unavailable} & set(slots)
        if away:
            away_lit = switch(Issue(code="regel_klas_afwezig", message=f"Klas {cls.name} is niet op school op {len(away)} lesuren", refs=[cls.id]))
            for s in away:
                for lesson in reps:
                    add(x[(lesson.id, s)] == 0, away_lit)
        ends = full_day_ends(problem, cls)
        ends_lit = (
            switch(Issue(code="regel_hele_dag", message=f"Klas {cls.name} blijft elke dag tot het laatste lesuur (busvervoer)", refs=[cls.id]))
            if ends
            else None
        )
        class_weeks, repeat = own_weeks(reps)
        class_busy[cls.id] = []
        campus_lits: list = []
        campus_issue = Issue(code="regel_campus", message=f"Klas {cls.name}: geen tijd om van campus te wisselen tussen twee lesuren na elkaar", refs=[cls.id])
        for week in class_weeks:
            tag = f"{cls.id}_{week}" if week else cls.id
            active = [lesson for lesson in reps if in_week(lesson, week)]
            campus_rules(active, campus_issue, f"k_{tag}", repeat, campus_lits, count_trips=False)
            busy = {}
            for s in slots:
                b = model.NewBoolVar(f"cb_{tag}_{s[0]}_{s[1]}")
                model.Add(sum(x[(lesson.id, s)] for lesson in active) == b)
                busy[s] = b
            class_busy[cls.id].append((busy, repeat, tag))
            if ends:
                for s in ends:
                    add(busy[s] == 1, ends_lit)
            for w in cls.wishes:
                if w.slot.key() in busy:
                    built.wish_terms.append((busy[w.slot.key()], w.weight * repeat))
            if cls.max_periods_per_day is not None:
                for d in range(n_days):
                    add(sum(busy[s] for s in slots if s[0] == d) <= cls.max_periods_per_day, lit)

    # Verspringende middagpauze: elke klas en leerkracht houdt elke dag minstens één lesuur van het venster vrij.
    lunch_window = lunch_periods(problem)
    if lunch_window:
        window_text = periods_text(lunch_window)
        groups = (
            [(class_busy.get(c.id, []), f"Klas {c.name}", c.id) for c in problem.classes]
            + [(teacher_busy.get(t.id, []), t.name, t.id) for t in problem.teachers]
        )
        for entries, label, ref in groups:
            lunch_lit = None
            for busy, _repeat, _tag in entries:
                for d in range(n_days):
                    parts = [busy[(d, p)] for p in lunch_window if (d, p) in busy]
                    if len(parts) < len(lunch_window):
                        continue  # een lesuur van het venster is dicht: daar is de pauze
                    if lunch_lit is None:
                        lunch_lit = switch(Issue(code="regel_middagpauze", message=f"{label} krijgt elke dag een middagpauze in {window_text}", refs=[ref]))
                    add(sum(parts) <= len(lunch_window) - 1, lunch_lit)

    # De dag begint liefst bij de klastitularis: per lesdag 1 als het eerste lesuur van de klas geen les van
    # de titularis is. miss >= bezet(s) - titularis(s) - bezet vóór s, voor elk lesuur s van de dag.
    if problem.weights.titular_first > 0:
        for cls in problem.classes:
            entries = class_busy.get(cls.id, [])
            class_weeks, _ = own_weeks([lesson for lesson in problem.lessons if cls.id in lesson.class_ids])
            if len(entries) != len(class_weeks):
                continue
            for week, (busy, repeat, tag) in zip(class_weeks, entries):
                own = titular_lessons(problem, cls, week)
                if not own:
                    continue
                for d in range(n_days):
                    day = sorted(s for s in busy if s[0] == d)
                    if not day:
                        continue
                    miss = model.NewBoolVar(f"tit_{tag}_{d}")
                    for i, s in enumerate(day):
                        here = [x[(lesson.id, s)] for lesson in own if (lesson.id, s) in x]
                        model.Add(miss >= busy[s] - sum(here) - sum(busy[t] for t in day[:i]))
                    built.titular_misses += [miss] * repeat

    # Aparte dag: lessen van een klas in dezelfde groep (bv. LO en zwemmen) nooit op dezelfde dag.
    day_on: dict[tuple[str, int], cp_model.IntVar] = {}
    for cls in problem.classes:
        for members in day_groups(problem, cls).values():
            lit = switch(Issue(code="regel_aparte_dag", message=f"Klas {cls.name}: {subjects_text(members)} op een aparte dag", refs=[m.id for m in members]))
            for m in members:
                for d in range(n_days):
                    day_x = [x[(m.id, s)] for s in slots if s[0] == d]
                    if day_x and (m.id, d) not in day_on:
                        on = model.NewBoolVar(f"ad_{m.id}_{d}")
                        for v in day_x:
                            model.AddImplication(v, on)
                        day_on[(m.id, d)] = on
            group_weeks, _ = own_weeks(members)
            for week in group_weeks:
                active = [m for m in members if in_week(m, week)]
                for d in range(n_days):
                    terms = [day_on[(m.id, d)] for m in active if (m.id, d) in day_on]
                    if len(terms) > 1:
                        add(sum(terms) <= 1, lit)

    # Lokalen: nooit twee lessen tegelijk (in dezelfde week).
    by_room_slot: dict[tuple[str, SlotKey], list] = defaultdict(list)
    for (lid, s, r), v in y.items():
        by_room_slot[(r, s)].append((week_of[lid], v))
    for entries in by_room_slot.values():
        _one_per_week(model, entries, weeks)
    # Zonder lokalen: per groep lokalen nooit meer lessen tegelijk dan er lokalen zijn.
    # Een cluster telt hier elke les apart: elke groep heeft een eigen lokaal nodig.
    groups = set(room_sets)
    if not rooms_too:
        # Ook per soort lokaal: vangt groepen op die elkaar maar half overlappen.
        by_type: dict[str, set[str]] = defaultdict(set)
        for room in problem.rooms:
            by_type[room.type].add(room.id)
        groups |= {frozenset(ids) for ids in by_type.values()}
    for group in groups:
        users = [lesson for other, lessons in room_sets.items() if other <= group for lesson in lessons]
        for week in own_weeks(users)[0]:
            active = [lesson for lesson in users if in_week(lesson, week)]
            for s in slots:
                # Lokalen die elke week op dit lesuur dicht zijn, tellen niet mee.
                free = sum(1 for r in group if not room_closed(room_by_id[r], s))
                if len(active) > free:
                    model.Add(sum(x[(lesson.id, s)] for lesson in active) <= free)

    # Vastgezette lessen.
    for pin in problem.pins:
        key = (pin.lesson_id, pin.slot.key())
        if key not in x:
            continue
        pinned = next((_label(problem, lesson) for lesson in problem.lessons if lesson.id == pin.lesson_id), pin.lesson_id)
        lit = switch(Issue(
            code="regel_vastgezet",
            message=f"{pinned} staat vast op {grid.days[pin.slot.day].lower()}, lesuur {pin.slot.period + 1}",
            refs=[pin.lesson_id],
            slot=pin.slot,
        ))
        add(x[key] == 1, lit)
        if pin.room_id:
            rkey = (pin.lesson_id, pin.slot.key(), pin.room_id)
            if rkey in y:
                add(y[rkey] == 1, lit)
            elif not rooms_too and pin.room_id in suitable.get(pin.lesson_id, ()):
                pass  # het lokaal wordt in de tweede stap toegewezen
            else:
                add(x[key] == 0, lit)  # lokaal past niet: maakt de vastzetting onmogelijk

    # Zachte regels.
    def day_busy(busy: dict[SlotKey, cp_model.IntVar], d: int) -> list:
        # Gesloten slots tellen als "geen les" en breken een dag dus niet op.
        return [busy.get((d, p), 0) for p in range(n_periods)]

    # Een week die dubbel telt (A en B zijn gelijk) komt twee keer in de som.
    # Lesuren waarop een klas niet op school is, vallen weg: ze maken geen springuur
    # en een klas die na haar stage begint, begint niet "later".
    class_away = {cls.id: {sl.key() for sl in cls.unavailable} for cls in problem.classes}
    for cid, per_week in class_busy.items():
        for busy, repeat, tag in per_week:
            for d in range(n_days):
                late: list[cp_model.IntVar] = []
                kept = [p for p in range(n_periods) if (d, p) not in class_away.get(cid, ())]
                day = [day_busy(busy, d)[p] for p in kept]
                lunch = {i for i, p in enumerate(kept) if p in lunch_window}
                built.class_gaps += _gap_vars(model, day, f"cg_{tag}_{d}", late, lunch) * repeat
                built.class_late_starts += late * repeat
    for per_week in teacher_busy.values():
        for busy, repeat, tag in per_week:
            week_gaps = []
            for d in range(n_days):
                week_gaps += _gap_vars(model, day_busy(busy, d), f"tg_{tag}_{d}", None, set(lunch_window))
                built.single_days += _single_day_var(model, day_busy(busy, d), f"td_{tag}_{d}") * repeat
            built.teacher_gaps += week_gaps * repeat
            if problem.weights.teacher_many_gaps > 0 and len(week_gaps) > TEACHER_GAP_LIMIT:
                many = model.NewIntVar(0, n_days * n_periods, f"tm_{tag}")
                model.Add(many >= sum(week_gaps) - TEACHER_GAP_LIMIT)
                built.many_gaps += [many] * repeat

    # Vrije halve dagen: per halve dag 1 als de leerkracht er geen les heeft; wat ontbreekt telt.
    halves = half_days(problem)
    for tid, per_week in teacher_busy.items():
        wanted = free_half_days_wanted(problem, teachers[tid])
        if not wanted:
            continue
        for busy, repeat, tag in per_week:
            frees = []
            for i, half in enumerate(halves):
                free = model.NewBoolVar(f"hf_{tag}_{i}")
                for s in half:
                    model.Add(free + busy[s] <= 1)
                frees.append(free)
            missing = model.NewIntVar(0, wanted, f"hm_{tag}")
            model.Add(missing >= wanted - sum(frees))
            built.half_days_missing += [missing] * repeat

    # Spreiding: per les liefst max. één uur per dag (als er genoeg dagen zijn).
    # Een blokuur telt als één keer: op een blokuurdag zijn twee uren dus in orde.
    # Drie keer of meer op één dag weegt extra zwaar (als twee per dag kan volstaan).
    for lesson in problem.lessons:
        units = loose_units(lesson)
        for d in range(n_days):
            day_slots = [s for s in slots if s[0] == d]
            on_day = sum(x[(lesson.id, s)] for s in day_slots)
            # Een blok telt als één keer: het neemt al zijn lesuren op één na voor zijn rekening.
            block = (lesson.block_size - 1) * block_on_day.get((lesson.id, d), 0) + pair_on_day.get((lesson.id, d), 0)
            if units <= n_days and len(day_slots) >= 2:
                excess = model.NewIntVar(0, len(day_slots), f"sp_{lesson.id}_{d}")
                model.Add(excess >= on_day - 1 - block)
                built.spread += [excess] * week_count(problem, lesson)
            if units <= heavy_spread_limit(problem) and len(day_slots) >= 3:
                heavy = model.NewIntVar(0, len(day_slots), f"sh_{lesson.id}_{d}")
                model.Add(heavy >= on_day - 2 - block)
                built.spread_heavy += [heavy] * week_count(problem, lesson)

    # Een les van 2 of 3 keer per week staat liefst niet op twee dagen na elkaar (maandag en dinsdag),
    # zodat er een dag tussen zit om te verwerken. Vrijdag en maandag tellen niet als na elkaar.
    if problem.weights.lesson_next_day > 0:
        for lesson in problem.lessons:
            if not next_day_applies(problem, lesson):
                continue
            present: list[cp_model.IntVar | None] = []
            for d in range(n_days):
                day_x = [x[(lesson.id, s)] for s in slots if s[0] == d]
                if not day_x:
                    present.append(None)
                    continue
                on = model.NewBoolVar(f"nd_on_{lesson.id}_{d}")
                for v in day_x:
                    model.AddImplication(v, on)
                present.append(on)
            for d in range(n_days - 1):
                a, b = present[d], present[d + 1]
                if a is None or b is None:
                    continue
                both = model.NewBoolVar(f"nd_{lesson.id}_{d}")
                model.Add(both >= a + b - 1)
                built.next_days += [both] * week_count(problem, lesson)

    # Een vak liefst elke dag op hetzelfde lesuur: elk lesuur van de dag dat het vak in de week gebruikt,
    # boven het minimum (1, of de lengte van een blok), telt.
    if problem.weights.lesson_same_period > 0:
        for lesson in problem.lessons:
            floor = same_period_floor(lesson)
            if floor is None:
                continue
            used = []
            for p in range(len(problem.grid.periods)):
                at_p = [x[(lesson.id, s)] for s in slots if s[1] == p]
                if not at_p:
                    continue
                u = model.NewBoolVar(f"sp_{lesson.id}_{p}")
                for v in at_p:
                    model.AddImplication(v, u)
                used.append(u)
            extra = model.NewIntVar(0, max(0, len(used) - floor), f"spx_{lesson.id}")
            model.Add(extra >= sum(used) - floor)
            built.period_changes += [extra] * week_count(problem, lesson)

    # Eigen lokaal: een les staat liefst in het lokaal van haar leerkracht of klas.
    for lesson in problem.lessons:
        home = preferred_room(problem, lesson) if rooms_too else None
        if home is None:
            continue
        for s in slots:
            built.room_terms += [(x[(lesson.id, s)], y[(lesson.id, s, home)])] * week_count(problem, lesson)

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
        + w.spread_heavy * sum(built.spread_heavy)
        + w.wish * sum(v * weight for v, weight in built.wish_terms)
        + w.home_room * sum(xv - yv for xv, yv in built.room_terms)
        + w.campus_trip * sum(built.campus_trips)
        + w.stability * sum(1 - v for v in built.kept)
        + w.lesson_moment * sum(built.moment_misses)
        + w.teacher_single_day * sum(built.single_days)
        + w.lesson_next_day * sum(built.next_days)
        + w.lesson_same_period * sum(built.period_changes)
        + w.titular_first * sum(built.titular_misses)
        + w.teacher_free_half_day * sum(built.half_days_missing)
        + w.teacher_many_gaps * sum(built.many_gaps)
    )
    return built


# Hoogstens zoveel regels worden één voor één nagekeken; bij meer zou het te lang duren.
MAX_RULES_CHECKED = 24


def _explain_infeasible(problem: Problem, time_limit: float) -> list[Issue]:
    """Zoekt welke versoepelbare regels niet samen kunnen.

    Eerst een groep regels die samen onmogelijk zijn, dan die groep zo klein mogelijk
    maken (een regel die er niet toe doet, valt weg), en ten slotte per regel nakijken of
    er een rooster bestaat als je alleen die regel loslaat.
    """
    deadline = time.monotonic() + time_limit
    built = _build(problem, with_switches=True)
    if not built.switches:
        return [Issue(code="geen_rooster", message="Er bestaat geen rooster dat aan alle harde regels voldoet. Controleer de lesopdrachten, klassen en lokalen.")]

    def check(assumed: list[int], seconds: float, workers: int) -> tuple[int, list[int]]:
        """Bestaat er een rooster als alleen deze regels gelden? Geeft ook de botsende regels terug."""
        built.model.ClearAssumptions()
        built.model.AddAssumptions([built.switch_vars[i] for i in assumed])
        solver = cp_model.CpSolver()
        solver.parameters.max_time_in_seconds = max(seconds, 0.2)
        solver.parameters.num_workers = workers
        # Eén rooster volstaat als bewijs; het hoeft niet het beste te zijn.
        solver.parameters.stop_after_first_solution = True
        status = solver.Solve(built.model)
        clash = [i for i in solver.SufficientAssumptionsForInfeasibility() if i in built.switches] if status == cp_model.INFEASIBLE and workers == 1 else []
        return status, clash

    everything = list(built.switches)
    # Eén rekenkern: alleen dan zegt de solver welke regels botsen.
    status, core = check(everything, time_limit, 1)
    if status != cp_model.INFEASIBLE:
        return [Issue(code="geen_rooster", message="Er bestaat geen rooster dat aan alle harde regels voldoet.")]
    if not core:
        return [Issue(code="geen_rooster", message="Er bestaat geen rooster, ook niet als je beschikbaarheden en maxima versoepelt. Kijk naar het aantal uren per klas en per lokaal.")]

    def left() -> float:
        return deadline - time.monotonic()

    # De groep verkleinen: valt een regel weg en blijft het onmogelijk, dan hoort die er niet bij.
    core = list(dict.fromkeys(core))
    if len(core) <= MAX_RULES_CHECKED:
        for rule in list(core):
            if left() <= 0 or len(core) == 1:
                break
            if rule not in core:
                continue
            rest = [i for i in core if i != rule]
            status, smaller = check(rest, left() / max(1, len(core)), 1)
            if status == cp_model.INFEASIBLE:
                core = [i for i in rest if i in smaller] or rest

    # Per regel: lukt het als je alleen die loslaat?
    enough: dict[int, bool | None] = dict.fromkeys(core)
    if len(core) <= MAX_RULES_CHECKED:
        for n, rule in enumerate(core):
            if left() <= 0:
                break
            status, _ = check([i for i in everything if i != rule], left() / (len(core) - n), _threads())
            if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
                enough[rule] = True
            elif status == cp_model.INFEASIBLE:
                enough[rule] = False

    rules = [
        RuleCheck(code=built.switches[i].code, message=built.switches[i].message, refs=built.switches[i].refs, slot=built.switches[i].slot, enough=enough[i])
        for i in core
    ]
    listed = "; ".join(r.message for r in rules)
    helps = [r.message for r in rules if r.enough]
    if len(rules) == 1:
        advice = "Versoepel deze regel om een rooster te krijgen." if helps else "Ook zonder deze regel lukt het nog niet: versoepel ze en bereken opnieuw om te zien wat er nog botst."
        message = f"Deze regel maakt een rooster onmogelijk: {listed}. {advice}"
    elif len(helps) == len(rules):
        message = f"Deze regels kunnen niet samen: {listed}. Versoepel er één om een rooster te krijgen."
    elif helps:
        message = f"Deze regels kunnen niet samen: {listed}. Een rooster lukt als je deze versoepelt: {' of '.join(helps)}."
    elif all(r.enough is False for r in rules):
        message = f"Deze regels kunnen niet samen: {listed}. Eén regel versoepelen volstaat niet, want er botst nog meer. Versoepel er één en bereken opnieuw om te zien wat er dan nog botst."
    else:
        message = f"Deze regels kunnen niet samen: {listed}. Versoepel er één en bereken opnieuw."
    return [Issue(code="botsende_regels", message=message, refs=[ref for r in rules for ref in r.refs], rules=rules)]


# Vanaf zoveel lokaalvariabelen (les x lesuur x passend lokaal) rekent de solver in
# stappen: eerst de tijdstippen, dan de lokalen, dan alles samen verder verbeteren.
STAGED_FROM = 20_000
# Deel van de rekentijd voor de eerste stap (alleen tijdstippen).
TIMES_SHARE = 0.8


def _threads() -> int:
    """Hoeveel zoekdraden CP-SAT tegelijk gebruikt: standaard 8.

    Op een kleine machine (een halve processor, weinig geheugen) zet je ROOSTR_SOLVER_THREADS lager:
    elke draad houdt een eigen kopie van het model bij.
    """
    try:
        threads = int(os.environ.get("ROOSTR_SOLVER_THREADS", "8"))
    except ValueError:
        threads = 8
    return max(1, min(32, threads))


def _new_solver(seconds: float) -> cp_model.CpSolver:
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = max(seconds, 0.1)
    solver.parameters.num_workers = _threads()
    return solver


# Stoppen als het rooster niet meer beter wordt: na minstens STALL_MIN_S seconden zonder beter
# rooster, en minstens de helft van de tijd die het tot het laatste betere rooster duurde.
# Sommige zachte regels (een dag met één lesuur) maken het bewijs dat een rooster het beste is
# bijna onmogelijk; zonder deze stop rekent de solver dan altijd de volle tijd voor niets.
# De tijd is rekenwerk (processortijd per zoekdraad), geen kloktijd: op een trage of drukke
# machine wacht de stop dus langer, zodat ze daar geen betere roosters afsnijdt.
STALL_MIN_S = 8.0
# Hoeveel van de rekentijd het eerste rooster zonder de trage regels hoogstens mag duren.
FIRST_SHARE = 0.5
STALL_SHARE = 0.5


def _work_seconds() -> float:
    return time.process_time() / _threads()


def _stalled(started: float, last_better: float | None, now: float, minimum: float = STALL_MIN_S) -> bool:
    if last_better is None:
        return False
    return now - last_better >= max(minimum, STALL_SHARE * (last_better - started))


def _run(solver: cp_model.CpSolver, model: cp_model.CpModel, progress: Progress | None, stall: bool = False, stall_min: float = STALL_MIN_S):
    """Lost op en houdt de voortgang bij. Stoppen van buitenaf werkt tijdens het zoeken.

    Met `stall` stopt het zoeken ook zodra er een tijd geen beter rooster meer komt."""
    if progress is not None and progress.stopped:
        return cp_model.UNKNOWN
    if progress is None and not stall:
        return solver.Solve(model)
    watcher = _Watcher(progress if progress is not None else Progress())
    done = threading.Event()

    def guard() -> None:
        started = _work_seconds()
        while not done.wait(0.25):
            if _stalled(started, watcher.last_better, _work_seconds(), stall_min):
                solver.StopSearch()
                return

    if progress is not None:
        progress._solver = solver
    guard_thread = threading.Thread(target=guard, daemon=True) if stall else None
    if guard_thread is not None:
        guard_thread.start()
    try:
        return solver.Solve(model, watcher)
    finally:
        done.set()
        if guard_thread is not None:
            guard_thread.join()
        if progress is not None:
            progress._solver = None


def _read(problem: Problem, built: _Built, solver: cp_model.CpSolver) -> tuple[list[Placement], Score, dict[int, int]]:
    """Het rooster, de score en de waarde van elke x- en y-variabele uit een opgelost model.

    De score wordt nageteld op het rooster zelf (scoring.py): de hulpvariabelen van
    het model staan in een niet-bewezen-beste oplossing soms te hoog."""
    placements = [
        Placement(lesson_id=lid, day=s[0], period=s[1], room_id=r)
        for (lid, s, r), v in built.y.items()
        if solver.Value(v)
    ]
    placements.sort(key=lambda p: (p.day, p.period, p.lesson_id))
    values = {v.Index(): solver.Value(v) for v in list(built.x.values()) + list(built.y.values())}
    return placements, score_of(problem, placements), values


def _assign_rooms(
    problem: Problem, placed: list[tuple[str, SlotKey]], blocks: set[tuple[str, SlotKey]], seconds: float
) -> dict[tuple[str, SlotKey], str] | None:
    """Kiest lokalen bij vaste tijdstippen: elk lesuur een passend lokaal, nooit twee
    lessen in hetzelfde lokaal, een blokuur in één lokaal, vastgezette lokalen
    blijven, en zo vaak mogelijk het eigen lokaal. None als dat niet lukt."""
    model = cp_model.CpModel()
    lessons = {lesson.id: lesson for lesson in problem.lessons}
    y: dict[tuple[str, SlotKey, str], cp_model.IntVar] = {}
    by_room_slot: dict[tuple[str, SlotKey], list] = defaultdict(list)
    misses = []
    suitable = {lid: suitable_rooms(problem, lessons[lid]) for lid in {lid for lid, _ in placed}}
    homes = {lid: preferred_room(problem, lessons[lid]) for lid in suitable}
    room_by_id = {r.id: r for r in problem.rooms}
    for lid, s in placed:
        options = []
        for r in suitable[lid]:
            v = model.NewBoolVar(f"y_{lid}_{s[0]}_{s[1]}_{r}")
            y[(lid, s, r)] = v
            by_room_slot[(r, s)].append((lessons[lid].week, v))
            options.append(v)
            if room_closed(room_by_id[r], s):
                model.Add(v == 0)
        model.AddExactlyOne(options)
        if homes[lid] is not None:
            misses.append(week_count(problem, lessons[lid]) * (1 - y[(lid, s, homes[lid])]))
    for entries in by_room_slot.values():
        _one_per_week(model, entries, weeks_of(problem))
    for lid, s in blocks:
        for i in range(1, lessons[lid].block_size):
            nxt = (s[0], s[1] + i)
            for r in suitable[lid]:
                model.Add(y[(lid, s, r)] == y[(lid, nxt, r)])
    for pin in problem.pins:
        key = (pin.lesson_id, pin.slot.key(), pin.room_id)
        if pin.room_id and key in y:
            model.Add(y[key] == 1)
    # Het vorige rooster als startpunt: zo blijven lessen ook in hun lokaal staan.
    for p in problem.previous:
        if (p.lesson_id, (p.day, p.period), p.room_id) in y:
            model.AddHint(y[(p.lesson_id, (p.day, p.period), p.room_id)], 1)
    model.Minimize(sum(misses))
    solver = _new_solver(seconds)
    if solver.Solve(model) not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return None
    return {(lid, s): r for (lid, s, r), v in y.items() if solver.Value(v)}


# Zoeken in buurten: zoveel seconden per ronde, en na zoveel rondes zonder winst een grotere buurt.
ROUND_S = 2.0
STALE_ROUNDS = 6
MAX_FREE_CLASSES = 6


def _improve_times(
    problem: Problem, times: _Built, values: list[int], penalty: int, deadline: float, progress: Progress | None
) -> list[int]:
    """Verbetert een rooster (de waarde van elke variabele van het model met alleen
    tijdstippen) door te zoeken in buurten: een paar klassen losmaken, al de rest laten
    staan, en dat stuk opnieuw puzzelen. Zo'n klein stuk is in een paar seconden zo goed
    als opgelost, waar het hele model voor een grote school minuten nodig heeft.

    De buurten wisselen af: een paar willekeurige klassen, en de klassen van een
    leerkracht met veel springuren. Lessen in een cluster komen samen los."""
    lessons = {lesson.id: lesson for lesson in problem.lessons}
    of_lesson: dict[str, list[tuple[SlotKey, int]]] = defaultdict(list)
    for (lid, slot), v in times.x.items():
        of_lesson[lid].append((slot, v.Index()))
    by_class: dict[str, set[str]] = defaultdict(set)
    by_teacher: dict[str, set[str]] = defaultdict(set)
    by_cluster: dict[str, set[str]] = defaultdict(set)
    for lesson in problem.lessons:
        for c in lesson.class_ids:
            by_class[c].add(lesson.id)
        for t in lesson.teacher_ids:
            by_teacher[t].add(lesson.id)
        if lesson.cluster:
            by_cluster[lesson.cluster].add(lesson.id)
    class_ids, teacher_ids = sorted(by_class), sorted(by_teacher)
    if len(class_ids) < 3:
        return values
    all_x = [index for entries in of_lesson.values() for _, index in entries]
    n_vars = len(times.model.Proto().variables)
    # Een vaste volgorde van buurten: dezelfde school geeft dezelfde reeks.
    rng = random.Random(len(problem.lessons))

    def gaps_per_teacher() -> dict[str, int]:
        taught: dict[tuple[str, int], set[int]] = defaultdict(set)
        for lid, entries in of_lesson.items():
            for (day, period), index in entries:
                if values[index]:
                    for t in lessons[lid].teacher_ids:
                        taught[(t, day)].add(period)
        gaps: dict[str, int] = defaultdict(int)
        for (t, _), periods in taught.items():
            gaps[t] += max(periods) - min(periods) + 1 - len(periods)
        return gaps

    size, stale, rounds = 3, 0, 0
    while time.monotonic() < deadline - 0.3 and not (progress is not None and progress.stopped):
        rounds += 1
        free: set[str] = set()
        if rounds % 2 or not teacher_ids:
            chosen = rng.sample(class_ids, min(len(class_ids) - 1, rng.randint(2, size)))
        else:
            gaps = gaps_per_teacher()
            teacher = rng.choices(teacher_ids, weights=[gaps[t] + 0.2 for t in teacher_ids])[0]
            theirs = sorted({c for lid in by_teacher[teacher] for c in lessons[lid].class_ids})
            chosen = rng.sample(theirs, min(len(theirs), size + 1))
            # Heeft de leerkracht meer klassen dan er loskomen, dan kunnen de lessen in de
            # andere klassen toch naar een vrij uur van die klas.
            free |= by_teacher[teacher]
        free |= {lid for c in chosen for lid in by_class[c]}
        free |= {other for lid in list(free) if lessons[lid].cluster for other in by_cluster[lessons[lid].cluster]}
        loose = {index for lid in free for _, index in of_lesson[lid]}

        model = times.model.Clone()
        proto = model.Proto()
        for index in all_x:
            if index not in loose:
                domain = proto.variables[index].domain
                domain[0] = domain[1] = values[index]
        model.ClearHints()
        proto.solution_hint.vars.extend(range(n_vars))
        proto.solution_hint.values.extend(values)
        solver = _new_solver(min(ROUND_S, deadline - time.monotonic()))
        status = _run(solver, model, progress)
        if status in (cp_model.OPTIMAL, cp_model.FEASIBLE) and round(solver.ObjectiveValue()) < penalty:
            penalty = round(solver.ObjectiveValue())
            values = list(solver.ResponseProto().solution)
            stale = 0
        else:
            stale += 1
            if stale % STALE_ROUNDS == 0:
                size = min(size + 1, MAX_FREE_CLASSES)
    return values


def _is_large(problem: Problem) -> bool:
    slots = len(open_slots(problem))
    return sum(len(suitable_rooms(problem, lesson)) for lesson in problem.lessons) * slots > STAGED_FROM


def cpu_used(cpu_seconds: float, wall_seconds: float) -> float | None:
    """Hoeveel processors een berekening gemiddeld kreeg; None als ze te kort duurde om te meten."""
    if wall_seconds < 1.0:
        return None
    return round(max(cpu_seconds, 0.0) / wall_seconds, 2)


def solve(problem: Problem, progress: Progress | None = None) -> Solution:
    start = time.monotonic()
    cpu_start = time.process_time()
    limit = problem.time_limit_s

    def left() -> float:
        return limit - (time.monotonic() - start)

    def done(status: Status, **fields) -> Solution:
        wall = time.monotonic() - start
        return Solution(status=status, wall_time_s=wall, cpu_used=cpu_used(time.process_time() - cpu_start, wall), **fields)

    invalid = validate_references(problem)
    if invalid:
        return done(Status.INVALID, issues=invalid)

    issues = check_feasibility(problem)
    if issues:
        return done(Status.INFEASIBLE, issues=issues)

    built = _build(problem)
    best: tuple[list[Placement], Score, dict[int, int]] | None = None
    status = cp_model.UNKNOWN

    # Grote school: eerst alleen de tijdstippen zoeken (een veel kleiner model), dan
    # bij die tijdstippen de lokalen kiezen. Dat geeft snel een goed, volledig rooster.
    if _is_large(problem):
        times = _build(problem, rooms_too=False)
        solver = _new_solver(limit * TIMES_SHARE)
        # Het eerste rooster dat past volstaat hier: verbeteren gaat sneller in buurten.
        solver.parameters.stop_after_first_solution = True
        status = _run(solver, times.model, progress)
        if status == cp_model.INFEASIBLE:
            # Zonder lokalen al onmogelijk, dus met lokalen zeker.
            return done(Status.INFEASIBLE, issues=_explain_infeasible(problem, max(1.0, left())))
        if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            values = list(solver.ResponseProto().solution)
            if status == cp_model.FEASIBLE:
                values = _improve_times(problem, times, values, round(solver.ObjectiveValue()), start + limit * TIMES_SHARE, progress)
            placed = [key for key, v in times.x.items() if values[v.Index()]]
            blocks = {key for key, v in times.blocks.items() if values[v.Index()]}
            # De lokalen mogen even duren, ook als de rekentijd bijna om is: zonder
            # lokalen is er geen rooster om terug te geven.
            rooms = _assign_rooms(problem, placed, blocks, max(10.0, min(30.0, left())))
            built.model.ClearHints()
            if rooms is not None:
                placements = sorted(
                    (Placement(lesson_id=lid, day=s[0], period=s[1], room_id=r) for (lid, s), r in rooms.items()),
                    key=lambda p: (p.day, p.period, p.lesson_id),
                )
                values = {v.Index(): 0 for v in list(built.x.values()) + list(built.y.values())}
                for (lid, s), r in rooms.items():
                    values[built.x[(lid, s)].Index()] = 1
                    values[built.y[(lid, s, r)].Index()] = 1
                best = (placements, score_of(problem, placements), values)
                if progress is not None:
                    progress.best_penalty = best[1].penalty
                # Verder zoeken vanaf dit rooster, nu met tijdstippen en lokalen samen.
                for v in list(built.x.values()) + list(built.y.values()):
                    built.model.AddHint(v, values[v.Index()])
            else:
                # Lukt het niet met deze tijdstippen (zeldzaam: lokalen die elkaar op een
                # bijzondere manier overlappen), dan blijven de tijdstippen een startpunt.
                on = set(placed)
                for key, v in built.x.items():
                    built.model.AddHint(v, int(key in on))
        status = cp_model.UNKNOWN

    elif problem.weights.lesson_next_day > 0 and any(next_day_applies(problem, lesson) for lesson in problem.lessons):
        # "Een vak op twee dagen na elkaar" maakt het zoeken veel trager. Daarom eerst een rooster zonder
        # die regel (dat gaat snel), en dan van daaruit verder met de regel erbij.
        first = problem.model_copy(update={"weights": problem.weights.model_copy(update={"lesson_next_day": 0})})
        easy = _build(first)
        solver = _new_solver(max(1.0, left() * FIRST_SHARE))
        # Een eerste rooster hoeft niet het beste te zijn: daarna zoekt de solver toch verder.
        status = _run(solver, easy.model, progress, stall=True, stall_min=STALL_MIN_S / 2)
        if status == cp_model.INFEASIBLE:
            return done(Status.INFEASIBLE, issues=_explain_infeasible(problem, max(1.0, left())))
        if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            placements, _, _ = _read(first, easy, solver)
            for key, v in built.x.items():
                built.model.AddHint(v, solver.Value(easy.x[key]))
            for key, v in built.y.items():
                built.model.AddHint(v, solver.Value(easy.y[key]))
            best = (placements, score_of(problem, placements), {})
            if progress is not None:
                progress.best_penalty = best[1].penalty
        status = cp_model.UNKNOWN

    stopped = progress is not None and progress.stopped
    if not (best and (stopped or left() < 1.0)):
        solver = _new_solver(left() if best else max(left(), limit * (1 - TIMES_SHARE)))
        # Stoppen als het niet meer beter wordt, behalve bij grote scholen: daar loopt dit na het
        # zoeken in buurten en is elke seconde voor alles samen welkom.
        status = _run(solver, built.model, progress, stall=not _is_large(problem))
        if status == cp_model.INFEASIBLE:
            return done(Status.INFEASIBLE, issues=_explain_infeasible(problem, max(1.0, left())))
        if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            found = _read(problem, built, solver)
            if best is None or found[1].penalty <= best[1].penalty:
                best = found

    if best is None:
        if progress is not None and progress.stopped:
            issue = Issue(code="gestopt", message="De berekening is gestopt voor er een rooster gevonden was.")
        else:
            issue = Issue(code="tijd_op", message=f"Binnen {limit:g} seconden is geen rooster gevonden. Probeer een langere rekentijd.")
        return done(Status.UNKNOWN, issues=[issue])

    return done(
        Status.OPTIMAL if status == cp_model.OPTIMAL else Status.FEASIBLE,
        placements=best[0],
        score=best[1],
    )
