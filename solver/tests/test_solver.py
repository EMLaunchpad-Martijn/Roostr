import json
from collections import Counter, defaultdict
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from roostr_solver.api import app
from roostr_solver.models import Problem, Slot, Solution, Status
from roostr_solver.solve import solve

DEMO = Path(__file__).resolve().parents[2] / "web" / "src" / "data" / "demo-school.json"


def demo() -> Problem:
    p = Problem.model_validate(json.loads(DEMO.read_text(encoding="utf-8")))
    p.time_limit_s = 20
    return p


def tiny(**overrides) -> Problem:
    """Twee dagen van drie lesuren, één klas, twee leerkrachten, twee lokalen."""
    data = {
        "grid": {"days": ["Ma", "Di"], "periods": ["1", "2", "3"]},
        "teachers": [{"id": "an", "name": "An"}, {"id": "bert", "name": "Bert"}],
        "classes": [{"id": "1a", "name": "1A", "size": 20}],
        "rooms": [
            {"id": "k1", "name": "K1", "type": "klas", "capacity": 25},
            {"id": "lab", "name": "Labo", "type": "labo", "capacity": 25},
        ],
        "lessons": [
            {"id": "wis", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 3},
            {"id": "nw", "subject": "Natuurwetenschappen", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 2, "room_type": "labo"},
        ],
        "time_limit_s": 5,
    }
    data.update(overrides)
    return Problem.model_validate(data)


def assert_valid(problem: Problem, solution: Solution) -> None:
    """Onafhankelijke controle van alle harde regels op een gevonden rooster."""
    assert solution.status in (Status.OPTIMAL, Status.FEASIBLE), solution.issues
    lessons = {lesson.id: lesson for lesson in problem.lessons}
    rooms = {r.id: r for r in problem.rooms}
    teachers = {t.id: t for t in problem.teachers}
    closed = {s.key() for s in problem.grid.closed}

    hours = Counter(p.lesson_id for p in solution.placements)
    for lesson in problem.lessons:
        assert hours[lesson.id] == lesson.hours, f"{lesson.id}: {hours[lesson.id]} van {lesson.hours} uur geplaatst"

    teacher_slots, room_slots = Counter(), Counter()
    class_slots: dict[tuple, set] = defaultdict(set)
    per_day = Counter()
    by_lesson_slot = defaultdict(set)
    for p in solution.placements:
        lesson = lessons[p.lesson_id]
        slot = (p.day, p.period)
        assert slot not in closed
        room = rooms[p.room_id]
        assert room.type == lesson.room_type
        for tid in lesson.teacher_ids:
            teacher_slots[(tid, slot)] += 1
            assert slot not in {s.key() for s in teachers[tid].unavailable}
        room_slots[(p.room_id, slot)] += 1
        for cid in lesson.class_ids:
            # Een cluster telt één keer: we bewaren de cluster-naam of de les-id.
            class_slots[(cid, slot)].add(lesson.cluster or lesson.id)
        per_day[(lesson.id, p.day)] += 1
        by_lesson_slot[lesson.id].add(slot)

    assert max(teacher_slots.values()) == 1
    assert max(room_slots.values()) == 1
    assert all(len(v) == 1 for v in class_slots.values())
    for (lid, _), n in per_day.items():
        if lessons[lid].max_per_day:
            assert n <= lessons[lid].max_per_day
    clusters = defaultdict(list)
    for lesson in problem.lessons:
        if lesson.cluster:
            clusters[lesson.cluster].append(lesson.id)
    for members in clusters.values():
        assert len({frozenset(by_lesson_slot[m]) for m in members}) == 1


def test_tiny_school_gets_valid_timetable():
    p = tiny()
    s = solve(p)
    assert_valid(p, s)
    assert s.score is not None and s.score.class_gaps == 0


def test_demo_school_gets_valid_timetable():
    p = demo()
    s = solve(p)
    assert_valid(p, s)


def test_teacher_unavailability_is_respected():
    p = tiny(teachers=[
        {"id": "an", "name": "An", "unavailable": [{"day": 0, "period": 0}, {"day": 0, "period": 1}]},
        {"id": "bert", "name": "Bert"},
    ])
    s = solve(p)
    assert_valid(p, s)


def test_pinned_lesson_stays_put():
    p = tiny(pins=[{"lesson_id": "nw", "slot": {"day": 1, "period": 2}, "room_id": "lab"}])
    s = solve(p)
    assert_valid(p, s)
    assert any(pl.lesson_id == "nw" and (pl.day, pl.period) == (1, 2) for pl in s.placements)


def test_too_many_hours_for_class_is_explained():
    p = tiny()
    p.lessons[0].hours = 6  # 6 + 2 = 8 uur in een week van 6 slots
    s = solve(p)
    assert s.status == Status.INFEASIBLE
    assert any(i.code == "klas_te_veel_uren" and "1A" in i.message for i in s.issues)


def test_missing_room_type_is_explained():
    p = tiny()
    p.lessons[1].room_type = "sport"
    s = solve(p)
    assert s.status == Status.INFEASIBLE
    assert any(i.code == "geen_lokaal" for i in s.issues)


def test_unknown_reference_is_invalid():
    p = tiny()
    p.lessons[0].teacher_ids = ["niemand"]
    s = solve(p)
    assert s.status == Status.INVALID
    assert s.issues[0].code == "onbekende_leerkracht"


def test_conflicting_rules_are_named():
    # Elke telling klopt apart, maar samen niet: An en Bert kunnen allebei
    # alleen maandag (3 lesuren), en samen hebben ze 4 uur les in 1A.
    tuesday = [{"day": 1, "period": i} for i in range(3)]
    p = tiny(teachers=[
        {"id": "an", "name": "An", "unavailable": tuesday},
        {"id": "bert", "name": "Bert", "unavailable": tuesday},
    ])
    p.lessons[0].hours = 2
    s = solve(p)
    assert s.status == Status.INFEASIBLE
    assert s.issues[0].code == "botsende_regels"
    assert "An" in s.issues[0].message and "Bert" in s.issues[0].message


def test_gaps_are_avoided_when_possible():
    # Eén klas, 2 uur op een dag van 3: de lessen moeten aansluiten.
    p = tiny(grid={"days": ["Ma"], "periods": ["1", "2", "3"]})
    p.lessons = [p.lessons[0]]
    p.lessons[0].hours = 2
    s = solve(p)
    assert_valid(p, s)
    periods = sorted(pl.period for pl in s.placements)
    assert periods[1] - periods[0] == 1


def test_wish_is_respected_when_free():
    p = tiny(teachers=[
        {"id": "an", "name": "An", "wishes": [{"slot": {"day": 0, "period": 0}, "weight": 5}]},
        {"id": "bert", "name": "Bert"},
    ])
    s = solve(p)
    assert_valid(p, s)
    assert s.score.wishes_broken == 0


@pytest.fixture
def client():
    return TestClient(app)


def test_api_health(client):
    assert client.get("/health").json() == {"status": "ok"}


def test_api_solve_and_check(client):
    body = tiny().model_dump(mode="json")
    r = client.post("/solve", json=body)
    assert r.status_code == 200
    assert r.json()["status"] in ("optimaal", "goed")
    assert client.post("/check", json=body).json() == []


def test_class_day_starts_at_first_period_when_possible():
    # 2 uur op een dag van 3: niet beginnen met een leeg 1ste uur.
    p = tiny(grid={"days": ["Ma"], "periods": ["1", "2", "3"]})
    p.lessons = [p.lessons[0]]
    p.lessons[0].hours = 2
    s = solve(p)
    assert_valid(p, s)
    assert sorted(pl.period for pl in s.placements) == [0, 1]
    assert s.score.class_late_starts == 0


def test_demo_school_has_no_gaps_or_late_starts():
    s = solve(demo())
    assert s.score.class_gaps == 0
    assert s.score.class_late_starts == 0


def blocks_of(problem: Problem, solution: Solution, lesson_id: str) -> int:
    """Telt de dagen waarop de les twee lesuren na elkaar in hetzelfde lokaal staat."""
    by_day = defaultdict(dict)
    for p in solution.placements:
        if p.lesson_id == lesson_id:
            by_day[p.day][p.period] = p.room_id
    lunch = problem.grid.lunch_after
    return sum(
        1
        for periods in by_day.values()
        if any(p + 1 in periods and periods[p] == periods[p + 1] and p != lunch for p in periods)
    )


def test_double_period_is_scheduled_as_block():
    p = tiny(lessons=[
        {"id": "wis", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 3},
        {"id": "nw", "subject": "Natuurwetenschappen", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 2, "room_type": "labo", "double_periods": 1},
    ])
    s = solve(p)
    assert_valid(p, s)
    assert blocks_of(p, s, "nw") == 1
    assert s.score is not None and s.score.spread <= 1  # het blokuur zelf kost geen strafpunt


def test_double_period_never_spans_lunch():
    grid = {"days": ["Ma"], "periods": ["1", "2", "3", "4"], "lunch_after": 1}
    lessons = [{"id": "lo", "subject": "LO", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 2, "double_periods": 1}]
    # An kan alleen het 2de en 3de uur: precies over de middag, dus geen blokuur mogelijk.
    teachers = [{"id": "an", "name": "An", "unavailable": [{"day": 0, "period": 0}, {"day": 0, "period": 3}]}, {"id": "bert", "name": "Bert"}]
    s = solve(tiny(grid=grid, lessons=lessons, teachers=teachers))
    assert s.status == Status.INFEASIBLE
    assert s.issues[0].code == "blokuur_past_niet"
    # Met het 1ste uur erbij lukt het wel, en dan vóór de middag.
    teachers[0]["unavailable"] = [{"day": 0, "period": 3}]
    p = tiny(grid=grid, lessons=lessons, teachers=teachers)
    s = solve(p)
    assert_valid(p, s)
    assert sorted(pl.period for pl in s.placements) == [0, 1]


def test_too_many_double_periods_is_explained():
    s = solve(tiny(lessons=[
        {"id": "wis", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 3, "double_periods": 2},
    ]))
    assert s.status == Status.INFEASIBLE
    assert s.issues[0].code == "blokuren_te_veel"


def test_class_max_periods_per_day():
    p = tiny(
        grid={"days": ["Ma", "Di", "Wo"], "periods": ["1", "2", "3"]},
        classes=[{"id": "1a", "name": "1A", "size": 20, "max_periods_per_day": 2}],
    )
    s = solve(p)
    assert_valid(p, s)
    per_day = Counter(pl.day for pl in s.placements)
    assert max(per_day.values()) <= 2

    too_strict = tiny(classes=[{"id": "1a", "name": "1A", "size": 20, "max_periods_per_day": 2}])
    s = solve(too_strict)  # 5 lesuren in 2 dagen van max. 2
    assert s.status == Status.INFEASIBLE
    assert s.issues[0].code == "klas_max_per_dag"


def test_recalculating_keeps_previous_timetable_where_possible():
    p = demo()
    first = solve(p)
    assert_valid(p, first)

    # Zonder wijziging in de gegevens blijft alles staan.
    same = demo()
    same.previous = first.placements
    again = solve(same)
    assert_valid(same, again)
    assert again.score is not None and again.score.changes == 0

    # Eén leerkracht valt een lesuur weg: alleen het nodige verschuift.
    changed = demo()
    victim = first.placements[0]
    lesson = next(lesson for lesson in changed.lessons if lesson.id == victim.lesson_id)
    teacher = next(t for t in changed.teachers if t.id == lesson.teacher_ids[0])
    teacher.unavailable.append(Slot(day=victim.day, period=victim.period))
    changed.previous = first.placements
    moved = solve(changed)
    assert_valid(changed, moved)
    assert moved.score is not None and 1 <= moved.score.changes <= 12
    before = {(pl.lesson_id, pl.day, pl.period) for pl in first.placements}
    after = {(pl.lesson_id, pl.day, pl.period) for pl in moved.placements}
    assert len(before - after) == moved.score.changes
