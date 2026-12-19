"""De score van een rooster, rechtstreeks nageteld op de geplaatste lessen.

De solver telt strafpunten met hulpvariabelen die alleen in een bewezen beste
rooster exact zijn. Stopt het zoeken eerder, dan kunnen die te hoog staan. Daarom
rekent deze module de score na op het rooster zelf, met dezelfde regels als het
model in solve.py en als de webapp (web/src/lib/schedule-check.ts).
"""

from __future__ import annotations

from collections import Counter, defaultdict

from .feasibility import (
    TEACHER_GAP_LIMIT,
    free_half_days_wanted,
    half_days,
    heavy_spread_limit,
    in_moment,
    in_week,
    loose_units,
    lunch_periods,
    moment_of,
    morning_periods,
    next_day_applies,
    open_slots,
    preferred_room,
    same_period_floor,
    titular_lessons,
    uses_campuses,
    week_count,
    weeks_of,
)
from .models import Lesson, Placement, Problem, Score


def _gaps_of_day(busy: list[bool], lunch: set[int] = frozenset()) -> tuple[int, int]:
    """Springuren en lege lesuren vóór de eerste les op één dag. Eén leeg lesuur van een verspringende
    middagpauze (`lunch`, plaatsen in `busy`) is de pauze en telt niet als springuur."""
    if True not in busy:
        return 0, 0
    first = busy.index(True)
    last = len(busy) - 1 - busy[::-1].index(True)
    empty = [p for p in range(first + 1, last) if not busy[p]]
    return len(empty) - (1 if any(p in lunch for p in empty) else 0), first


def _block_days(problem: Problem, lesson: Lesson, placed: list[Placement]) -> list[int]:
    """Dagen waarop de les als blok staat: twee (of drie, vier) lesuren na elkaar, zelfde lokaal, niet over de middag."""
    by_day: dict[int, dict[int, str]] = defaultdict(dict)
    for p in placed:
        by_day[p.day][p.period] = p.room_id
    lunch = problem.grid.lunch_after
    size = lesson.block_size
    return [
        day
        for day, periods in by_day.items()
        if any(
            all(periods.get(period + i) == room for i in range(1, size)) and all(period + i != lunch for i in range(size - 1))
            for period, room in periods.items()
        )
    ]


def _pair_days(problem: Problem, lesson: Lesson, placed: list[Placement]) -> list[int]:
    """Dagen met twee blokken van deze les die elkaar niet overlappen (een reeks in één lokaal, niet over de middag)."""
    by_day: dict[int, dict[int, str]] = defaultdict(dict)
    for p in placed:
        by_day[p.day][p.period] = p.room_id
    lunch = problem.grid.lunch_after
    size = lesson.block_size
    days = []
    for day, periods in by_day.items():
        blocks, period = 0, min(periods) if periods else 0
        last = max(periods) if periods else -1
        while period <= last:
            room = periods.get(period)
            if room is not None and all(periods.get(period + i) == room for i in range(1, size)) and all(period + i != lunch for i in range(size - 1)):
                blocks += 1
                period += size
            else:
                period += 1
        if blocks >= 2:
            days.append(day)
    return days


def _block_savings(problem: Problem, lesson: Lesson, placed: list[Placement]) -> dict[int, int]:
    """Per dag hoeveel lesuren de blokken als "één keer" laten tellen (blokken per twee: een paar telt als één keer)."""
    size = lesson.block_size
    if lesson.blocks_same_day:
        days = _pair_days(problem, lesson, placed)[: lesson.double_periods // 2]
        return {day: 2 * (size - 1) + 1 for day in days}
    return {day: size - 1 for day in _block_days(problem, lesson, placed)}


def _spread(problem: Problem, lesson: Lesson, placed: list[Placement]) -> int:
    """Keren te veel op één dag; een blok telt als één keer."""
    if loose_units(lesson) > len(problem.grid.days):
        return 0
    per_day = Counter(p.day for p in placed)
    excess = sum(max(0, n - 1) for n in per_day.values())
    if lesson.blocks_same_day:
        return max(0, excess - sum(_block_savings(problem, lesson, placed).values()))
    counted = min(lesson.double_periods, len(_block_days(problem, lesson, placed)))
    return max(0, excess - (lesson.block_size - 1) * counted)


def _spread_heavy(problem: Problem, lesson: Lesson, placed: list[Placement]) -> int:
    """Lesuren die het derde of een later uur van deze les op één dag zijn; een blok telt als één keer."""
    if loose_units(lesson) > heavy_spread_limit(problem):
        return 0
    per_day = Counter(p.day for p in placed)
    heavy = sum(max(0, n - 2) for n in per_day.values())
    if lesson.blocks_same_day:
        saving = _block_savings(problem, lesson, placed)
        return heavy - sum(max(0, per_day[day] - 2) - max(0, per_day[day] - 2 - save) for day, save in saving.items())
    # Een blok telt het liefst op de dag waar het de meeste derde uren wegwerkt.
    size = lesson.block_size
    saved = sorted(
        (max(0, per_day[day] - 2) - max(0, per_day[day] - 1 - size) for day in _block_days(problem, lesson, placed)),
        reverse=True,
    )
    return heavy - sum(saved[: lesson.double_periods])


def score_of(problem: Problem, placements: list[Placement]) -> Score:
    grid = problem.grid
    n_days, n_periods = len(grid.days), len(grid.periods)
    window = set(lunch_periods(problem))
    slots = open_slots(problem)
    lessons = {lesson.id: lesson for lesson in problem.lessons}
    # In een rooster met A- en B-weken tellen springuren, late starts en wensen per week,
    # en telt een les van elke week dubbel voor spreiding en eigen lokaal: de score gaat
    # dan over de twee weken samen.
    weeks = weeks_of(problem)
    by_lesson: dict[str, list[Placement]] = defaultdict(list)
    campus_of_room = {room.id: room.campus for room in problem.rooms if room.campus}
    # (leerkracht, week, dag) -> de campussen waar die dag les is.
    teacher_campuses: dict[tuple[str, str | None, int], set[str]] = defaultdict(set)
    teacher_busy: dict[tuple[str, str | None], set[tuple[int, int]]] = defaultdict(set)
    class_busy: dict[tuple[str, str | None], set[tuple[int, int]]] = defaultdict(set)
    for p in placements:
        lesson = lessons.get(p.lesson_id)
        if lesson is None or (p.day, p.period) not in slots:
            continue
        by_lesson[lesson.id].append(p)
        for week in weeks:
            if not in_week(lesson, week):
                continue
            for tid in lesson.teacher_ids:
                teacher_busy[(tid, week)].add((p.day, p.period))
                if p.room_id in campus_of_room:
                    teacher_campuses[(tid, week, p.day)].add(campus_of_room[p.room_id])
            for cid in lesson.class_ids:
                class_busy[(cid, week)].add((p.day, p.period))

    def days_of(busy: set[tuple[int, int]], away: set[tuple[int, int]] = frozenset()) -> list[tuple[int, int]]:
        # Lesuren waarop een klas niet op school is, vallen weg (zie solve.py).
        days = []
        for d in range(n_days):
            kept = [p for p in range(n_periods) if (d, p) not in away]
            days.append(_gaps_of_day([(d, p) in busy for p in kept], {i for i, p in enumerate(kept) if p in window}))
        return days

    class_gaps = class_late = teacher_gaps = 0
    for cls in problem.classes:
        away = {s.key() for s in cls.unavailable}
        for week in weeks:
            for gaps, late in days_of(class_busy[(cls.id, week)], away):
                class_gaps += gaps
                class_late += late
    wishes_broken = wish_penalty = single_days = many_gaps = 0
    for teacher in problem.teachers:
        for week in weeks:
            busy = teacher_busy[(teacher.id, week)]
            week_gaps = sum(gaps for gaps, _ in days_of(busy))
            teacher_gaps += week_gaps
            # Alleen geteld als de school het laat meetellen (zoals in solve.py).
            if problem.weights.teacher_many_gaps > 0:
                many_gaps += max(0, week_gaps - TEACHER_GAP_LIMIT)
            # Een dag waarop de leerkracht voor maar één lesuur naar school komt.
            single_days += sum(1 for d in range(n_days) if sum(1 for p in range(n_periods) if (d, p) in busy) == 1)
            for wish in teacher.wishes:
                if wish.slot.key() in busy:
                    wishes_broken += 1
                    wish_penalty += wish.weight
    # Een klas die op een lesuur liever geen les heeft (zelfde gewicht als een wens van een leerkracht).
    for cls in problem.classes:
        for week in weeks:
            busy = class_busy[(cls.id, week)]
            for wish in cls.wishes:
                if wish.slot.key() in busy:
                    wishes_broken += 1
                    wish_penalty += wish.weight

    spread = sum(week_count(problem, lesson) * _spread(problem, lesson, by_lesson[lesson.id]) for lesson in problem.lessons)

    spread_heavy = sum(week_count(problem, lesson) * _spread_heavy(problem, lesson, by_lesson[lesson.id]) for lesson in problem.lessons)

    # Vrije halve dagen die een leerkracht vroeg en niet krijgt (per week).
    halves = half_days(problem)
    free_half_days_missing = 0
    for teacher in problem.teachers:
        wanted = free_half_days_wanted(problem, teacher)
        if not wanted:
            continue
        for week in weeks:
            busy = teacher_busy[(teacher.id, week)]
            free = sum(1 for half in halves if not any(s in busy for s in half))
            free_half_days_missing += max(0, wanted - free)

    # Een les van 2 of 3 keer per week op twee dagen na elkaar (vrijdag en maandag tellen niet).
    next_days = 0
    for lesson in problem.lessons:
        if next_day_applies(problem, lesson):
            on = {p.day for p in by_lesson[lesson.id]}
            next_days += week_count(problem, lesson) * sum(1 for d in on if d + 1 in on)

    # Een vak liefst elke dag op hetzelfde lesuur: lesuren boven het minimum. Alleen als de school de regel
    # laat meetellen (standaard niet), anders zou het cijfer overal opduiken zonder dat iemand erom vroeg.
    period_changes = 0
    for lesson in problem.lessons if problem.weights.lesson_same_period > 0 else []:
        floor = same_period_floor(lesson)
        if floor is not None and by_lesson[lesson.id]:
            used = {p.period for p in by_lesson[lesson.id]}
            period_changes += week_count(problem, lesson) * max(0, len(used) - floor)

    # De dag begint liefst bij de klastitularis (alleen als de school de regel laat meetellen).
    titular_misses = 0
    for cls in problem.classes if problem.weights.titular_first > 0 else []:
        for week in weeks:
            own = {lesson.id for lesson in titular_lessons(problem, cls, week)}
            if not own:
                continue
            busy = class_busy[(cls.id, week)]
            for d in range(n_days):
                periods = sorted(p for (day, p) in busy if day == d)
                if not periods:
                    continue
                first = periods[0]
                if not any(p.lesson_id in own and p.day == d and p.period == first for lid in own for p in by_lesson[lid]):
                    titular_misses += 1

    room_misses = 0
    for lesson in problem.lessons:
        home = preferred_room(problem, lesson)
        if home is not None:
            room_misses += week_count(problem, lesson) * sum(1 for p in by_lesson[lesson.id] if p.room_id != home)

    # Verplaatsingen: elke extra campus waar een leerkracht op één dag les geeft.
    campus_trips = sum(len(campuses) - 1 for campuses in teacher_campuses.values()) if uses_campuses(problem) else 0

    # Lesuren buiten het deel van de dag dat een les liefst heeft (alleen voorkeuren; "enkel" is hard).
    morning = morning_periods(problem)
    moment_misses = 0
    for lesson in problem.lessons:
        part, strict = moment_of(lesson)
        if part is not None and not strict:
            moment_misses += week_count(problem, lesson) * sum(
                1 for p in by_lesson[lesson.id] if not in_moment(problem, lesson, p.period, morning)
            )

    now = {(p.lesson_id, p.day, p.period) for p in placements}
    before = {(p.lesson_id, p.day, p.period) for p in problem.previous if p.lesson_id in lessons and (p.day, p.period) in slots}
    changes = len(before - now)

    w = problem.weights
    return Score(
        penalty=(
            w.class_gap * class_gaps
            + w.class_late_start * class_late
            + w.teacher_gap * teacher_gaps
            + w.spread * spread
            + w.spread_heavy * spread_heavy
            + w.wish * wish_penalty
            + w.home_room * room_misses
            + w.campus_trip * campus_trips
            + w.stability * changes
            + w.lesson_moment * moment_misses
            + w.teacher_single_day * single_days
            + w.lesson_next_day * next_days
            + w.lesson_same_period * period_changes
            + w.titular_first * titular_misses
            + w.teacher_free_half_day * free_half_days_missing
            + w.teacher_many_gaps * many_gaps
        ),
        class_gaps=class_gaps,
        class_late_starts=class_late,
        teacher_gaps=teacher_gaps,
        spread=spread,
        spread_heavy=spread_heavy,
        wishes_broken=wishes_broken,
        room_misses=room_misses,
        campus_trips=campus_trips,
        moment_misses=moment_misses,
        single_days=single_days,
        next_days=next_days,
        period_changes=period_changes,
        titular_misses=titular_misses,
        free_half_days_missing=free_half_days_missing,
        many_gaps=many_gaps,
        changes=changes,
    )
