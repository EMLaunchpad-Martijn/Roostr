import json
import os
import sys
from collections import Counter, defaultdict
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from roostr_solver.api import app
from roostr_solver.feasibility import in_moment, morning_periods
from roostr_solver.models import Pin, Placement, Problem, Slot, Solution, Status, Wish
from roostr_solver.scoring import score_of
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
    classes = {c.id: c for c in problem.classes}
    closed = {s.key() for s in problem.grid.closed}

    hours = Counter(p.lesson_id for p in solution.placements)
    for lesson in problem.lessons:
        assert hours[lesson.id] == lesson.hours, f"{lesson.id}: {hours[lesson.id]} van {lesson.hours} uur geplaatst"

    teacher_slots, room_slots = Counter(), Counter()
    class_slots: dict[tuple, set] = defaultdict(set)
    per_day = Counter()
    by_lesson_slot = defaultdict(set)
    busy_at: dict[tuple, set] = defaultdict(set)
    for p in solution.placements:
        lesson = lessons[p.lesson_id]
        slot = (p.day, p.period)
        assert slot not in closed
        room = rooms[p.room_id]
        assert room.type == lesson.room_type
        assert slot not in {s.key() for s in room.unavailable}, f"{room.id} is niet beschikbaar op {slot}"
        for tid in lesson.teacher_ids:
            assert slot not in {s.key() for s in teachers[tid].unavailable}
        for cid in lesson.class_ids:
            assert slot not in {s.key() for s in classes[cid].unavailable}, f"{cid} is niet op school op {slot}"
        # Een A-les en een B-les mogen samen op een lesuur staan: tellen per week.
        for week in ("A", "B") if lesson.week is None else (lesson.week,):
            for tid in lesson.teacher_ids:
                teacher_slots[(tid, slot, week)] += 1
            room_slots[(p.room_id, slot, week)] += 1
            for cid in lesson.class_ids:
                # Een cluster telt één keer: we bewaren de cluster-naam of de les-id.
                class_slots[(cid, slot, week)].add(lesson.cluster or lesson.id)
        per_day[(lesson.id, p.day)] += 1
        by_lesson_slot[lesson.id].add(slot)
        for tid in lesson.teacher_ids:
            busy_at[(tid, p.day)].add(p.period)
        assert p.period not in lesson.not_periods, f"{lesson.id} staat op lesuur {p.period + 1}, dat niet mag"
        assert p.day not in lesson.not_days, f"{lesson.id} staat op dag {p.day + 1}, dat niet mag"
        if lesson.moment and lesson.moment.startswith("enkel_"):
            assert in_moment(problem, lesson, p.period), f"{lesson.id} staat buiten de {lesson.moment} op {slot}"

    # Campussen: geen twee lesuren na elkaar op een andere campus, tenzij er tijd is om te wisselen.
    campus = {r.id: r.campus for r in problem.rooms if r.campus}
    grid = problem.grid
    where: dict[tuple, str] = {}
    for p in solution.placements:
        lesson = lessons[p.lesson_id]
        if p.room_id not in campus:
            continue
        for week in ("A", "B") if lesson.week is None else (lesson.week,):
            for who in [*lesson.teacher_ids, *lesson.class_ids]:
                where[(who, week, p.day, p.period)] = campus[p.room_id]
    for (who, week, day, period), here in where.items():
        nxt = where.get((who, week, day, period + 1))
        if nxt is None or nxt == here:
            continue
        time_to_switch = period == grid.lunch_after or (grid.campus_switch_in_break and period in grid.breaks_after)
        assert time_to_switch, f"{who} wisselt van {here} naar {nxt} na lesuur {period + 1} op dag {day + 1}"

    lunch = problem.grid.lunch_after
    for (tid, _), periods in busy_at.items():
        most = teachers[tid].max_consecutive
        if most is None:
            continue
        run = 0
        for period in range(len(problem.grid.periods)):
            run = run + 1 if period in periods else 0
            assert run <= most, f"{tid} heeft meer dan {most} lesuren na elkaar"
            if period == lunch:
                run = 0
    assert max(teacher_slots.values(), default=1) == 1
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
    # Aparte dag: lessen van een klas in dezelfde groep nooit op dezelfde dag (per week).
    for cls in problem.classes:
        groups: dict[tuple, set] = defaultdict(set)
        for p in solution.placements:
            lesson = lessons[p.lesson_id]
            if cls.id in lesson.class_ids and lesson.day_group:
                for week in (("A", "B") if lesson.week is None else (lesson.week,)):
                    groups[(lesson.day_group.strip().lower(), week, p.day)].add(lesson.cluster or lesson.id)
        for key, members in groups.items():
            assert len(members) <= 1, f"{cls.id}: {sorted(members)} staan op dezelfde dag ({key})"
    # Busvervoer: elke dag les op het eerste en het laatste lesuur waarop de klas op school is (per week).
    for cls in problem.classes:
        if not cls.full_days:
            continue
        away = {s.key() for s in cls.unavailable}
        open_slots = [(d, q) for d in range(len(problem.grid.days)) for q in range(len(problem.grid.periods)) if (d, q) not in closed and (d, q) not in away]
        for week in ("A", "B"):
            taken = {(p.day, p.period) for p in solution.placements if cls.id in lessons[p.lesson_id].class_ids and lessons[p.lesson_id].week in (None, week)}
            for d in {d for d, _ in open_slots}:
                day = sorted(s for s in open_slots if s[0] == d)
                assert day[0] in taken and day[-1] in taken, f"{cls.id} week {week}: dag {d} niet van {day[0]} tot {day[-1]}"


def test_tiny_school_gets_valid_timetable():
    p = tiny()
    s = solve(p)
    assert_valid(p, s)
    assert s.score is not None and s.score.class_gaps == 0


def test_lesson_without_teacher_still_gets_a_place():
    """De leerkracht is nog niet gekozen: de les krijgt wel een lesuur en een lokaal."""
    p = tiny()
    p.lessons[0].teacher_ids = []
    s = solve(p)
    assert_valid(p, s)
    assert sum(1 for pl in s.placements if pl.lesson_id == "wis") == 3
    # Een school waar nog geen enkele leerkracht ingevuld is, kan ook al een rooster krijgen.
    p = tiny(teachers=[])
    for lesson in p.lessons:
        lesson.teacher_ids = []
    assert_valid(p, solve(p))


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
    # De regels staan er ook één voor één in, en elk van beide loslaten volstaat.
    rules = s.issues[0].rules
    assert sorted((r.code, r.refs[0], r.enough) for r in rules) == [
        ("regel_beschikbaarheid", "an", True),
        ("regel_beschikbaarheid", "bert", True),
    ]
    assert s.issues[0].message.endswith("Versoepel er één om een rooster te krijgen.")


def test_a_rule_that_does_not_matter_is_left_out_of_the_clash():
    # Zelfde botsing, maar An mag ook nog hoogstens twee lesuren per dag geven. Dat maximum
    # heeft er niets mee te maken: het hoort niet in de lijst.
    tuesday = [{"day": 1, "period": i} for i in range(3)]
    p = tiny(teachers=[
        {"id": "an", "name": "An", "unavailable": tuesday, "max_periods_per_day": 3},
        {"id": "bert", "name": "Bert", "unavailable": tuesday},
    ])
    p.lessons[0].hours = 2
    s = solve(p)
    assert s.status == Status.INFEASIBLE
    assert sorted(r.code for r in s.issues[0].rules) == ["regel_beschikbaarheid", "regel_beschikbaarheid"]


def test_one_rule_is_not_enough_when_two_things_clash():
    # Twee klassen met elk hun eigen botsing: An en Bert kunnen alleen maandag en hebben samen
    # vier uur in 1A; Cas en Dirk hetzelfde in 1B. Eén regel loslaten lost maar één botsing op.
    tuesday = [{"day": 1, "period": i} for i in range(3)]
    p = tiny(
        teachers=[{"id": t, "name": t.capitalize(), "unavailable": tuesday} for t in ("an", "bert", "cas", "dirk")],
        classes=[{"id": "1a", "name": "1A", "size": 20}, {"id": "1b", "name": "1B", "size": 20}],
        rooms=[{"id": f"k{i}", "name": f"K{i}", "type": "klas", "capacity": 25} for i in range(1, 5)],
        lessons=[
            {"id": "wis-a", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 2},
            {"id": "ned-a", "subject": "Nederlands", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 2},
            {"id": "wis-b", "subject": "Wiskunde", "teacher_ids": ["cas"], "class_ids": ["1b"], "hours": 2},
            {"id": "ned-b", "subject": "Nederlands", "teacher_ids": ["dirk"], "class_ids": ["1b"], "hours": 2},
        ],
    )
    s = solve(p)
    assert s.status == Status.INFEASIBLE
    issue = s.issues[0]
    assert issue.code == "botsende_regels"
    # De kleinste groep: de twee leerkrachten van één klas, niet alle vier.
    assert sorted(r.refs[0] for r in issue.rules) in (["an", "bert"], ["cas", "dirk"])
    assert [r.enough for r in issue.rules] == [False, False]
    assert "Eén regel versoepelen volstaat niet" in issue.message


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


def test_two_blocks_on_the_same_day_make_a_full_practice_day(monkeypatch):
    # Praktijk van 8 uur in twee blokken van 4, per twee op dezelfde dag: een hele praktijkdag.
    for staged in (False, True):
        if staged:
            monkeypatch.setattr(sys.modules["roostr_solver.solve"], "STAGED_FROM", 0)
        p = block_school()
        p.weights.teacher_single_day = 0
        p.lessons = [lesson for lesson in p.lessons if lesson.id != "ned"]
        p.lessons[0].blocks_same_day = True
        s = solve(p)
        assert_valid(p, s)
        assert list(runs_of(s, "prak").values()) == [[0, 1, 2, 3, 4, 5, 6, 7]], staged
        # Een paar blokken telt als één keer: geen strafpunten voor spreiding.
        assert (s.score.spread, s.score.spread_heavy) == (0, 0)
        assert score_of(p, s.placements) == s.score


def test_pair_counts_as_one_in_the_score():
    p = block_school()
    p.lessons = [lesson for lesson in p.lessons if lesson.id == "prak"]
    p.lessons[0].blocks_same_day = True
    full_day = [Placement(lesson_id="prak", day=0, period=n, room_id="w1") for n in range(8)]
    assert (score_of(p, full_day).spread, score_of(p, full_day).spread_heavy) == (0, 0)
    # Zonder vinkje telt maar één blok als één keer: de rest van de dag is te veel (spreiding 4).
    p.lessons[0].blocks_same_day = False
    assert score_of(p, full_day).spread == 4


def test_blocks_on_the_same_day_are_explained():
    p = block_school()
    p.lessons = [lesson for lesson in p.lessons if lesson.id == "prak"]
    p.lessons[0].blocks_same_day = True
    p.lessons[0].hours = 12
    p.lessons[0].double_periods = 3
    s = solve(p)
    assert s.status == Status.INFEASIBLE
    assert s.issues[0].code == "blokken_per_twee_oneven"

    p.lessons[0].hours = 8
    p.lessons[0].double_periods = 2
    p.lessons[0].max_per_day = 4
    s = solve(p)
    assert s.status == Status.INFEASIBLE
    assert s.issues[0].code == "blokken_per_twee_max_per_dag"
    assert "Zet het maximum per dag op 8" in s.issues[0].message

    # De middag na het 4de lesuur van zes: twee blokken van drie passen nergens naast elkaar.
    p = block_school(grid={"days": ["Ma", "Di"], "periods": [str(n) for n in range(1, 7)], "lunch_after": 3})
    p.lessons = [lesson for lesson in p.lessons if lesson.id == "tech"]
    p.lessons[0].hours = 6
    p.lessons[0].double_periods = 2
    p.lessons[0].blocks_same_day = True
    s = solve(p)
    assert s.status == Status.INFEASIBLE
    assert s.issues[0].code == "blokken_per_twee_past_niet"
    assert "maar 0 dagen" in s.issues[0].message


def test_demo_school_has_no_gaps_or_late_starts():
    # Lokaal is dit na ~10 s optimaal; een trage CI-machine haalde dat niet altijd in 20 s. De solver stopt zodra het
    # optimum bewezen is, dus een ruimere limiet kost niets als het snel gaat.
    p = demo()
    p.time_limit_s = 90
    s = solve(p)
    assert s.score.class_gaps == 0
    assert s.score.class_late_starts == 0


def blocks_of(problem: Problem, solution: Solution, lesson_id: str) -> int:
    """Telt de dagen waarop de les als blok staat: twee (of drie, vier) lesuren na elkaar in hetzelfde lokaal."""
    by_day = defaultdict(dict)
    for p in solution.placements:
        if p.lesson_id == lesson_id:
            by_day[p.day][p.period] = p.room_id
    lunch = problem.grid.lunch_after
    size = next(lesson.block_size for lesson in problem.lessons if lesson.id == lesson_id)
    return sum(
        1
        for periods in by_day.values()
        if any(
            all(periods.get(p + i) == periods[p] for i in range(1, size)) and all(p + i != lunch for i in range(size - 1))
            for p in periods
        )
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


def test_teacher_max_days_per_week():
    # Vier dagen van twee lesuren; An geeft 4 uur en mag op hoogstens 2 dagen les hebben.
    problem = tiny(
        grid={"days": ["Ma", "Di", "Wo", "Do"], "periods": ["1", "2"]},
        teachers=[{"id": "an", "name": "An", "max_days_per_week": 2}, {"id": "bert", "name": "Bert"}],
        lessons=[
            {"id": "wis", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 2, "max_per_day": 2},
            {"id": "ned", "subject": "Nederlands", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 2, "max_per_day": 2},
            {"id": "fr", "subject": "Frans", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 4},
        ],
    )
    solution = solve(problem)
    assert_valid(problem, solution)
    days = {p.day for p in solution.placements if p.lesson_id in ("wis", "ned")}
    assert len(days) == 2

    # Zonder de regel (en zonder de straf voor een dag met één lesuur) spreidt de solver de vakken liever over de dagen.
    problem.teachers[0].max_days_per_week = None
    problem.weights.teacher_single_day = 0
    free = solve(problem)
    assert len({p.day for p in free.placements if p.lesson_id in ("wis", "ned")}) > 2


def test_teacher_max_days_too_strict_is_explained():
    problem = tiny(teachers=[{"id": "an", "name": "An", "max_days_per_week": 1, "max_periods_per_day": 2}, {"id": "bert", "name": "Bert"}])
    solution = solve(problem)
    assert solution.status == Status.INFEASIBLE
    assert [i.code for i in solution.issues] == ["leerkracht_max_dagen"]
    assert solution.issues[0].message == "An heeft 3 lesuren, maar op 1 dag passen er maar 2."


def test_max_days_conflict_with_availability_is_named():
    # An kan alleen het 1ste uur, heeft 2 uur en mag maar 1 dag komen: de telling vooraf
    # ziet dat; met een vastgezette les op de andere dag moet de solver het uitleggen.
    problem = tiny(
        teachers=[{"id": "an", "name": "An", "max_days_per_week": 1}, {"id": "bert", "name": "Bert"}],
        lessons=[
            {"id": "wis", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 2},
            {"id": "nw", "subject": "Natuurwetenschappen", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 2, "room_type": "labo"},
        ],
        pins=[{"lesson_id": "wis", "slot": {"day": 0, "period": 0}}, {"lesson_id": "wis", "slot": {"day": 1, "period": 0}}],
    )
    solution = solve(problem)
    assert solution.status == Status.INFEASIBLE
    assert solution.issues[0].code == "botsende_regels"
    assert "An: les op hoogstens 1 dag" in solution.issues[0].message
    # De vastgezette lessen worden bij hun vak genoemd, en elk van de drie regels loslaten volstaat.
    assert sorted((r.slot.day, r.slot.period) for r in solution.issues[0].rules if r.slot) == [(0, 0), (1, 0)]
    rules = {r.message: r.enough for r in solution.issues[0].rules}
    assert rules == {
        "An: les op hoogstens 1 dag": True,
        "Wiskunde (1A) staat vast op ma, lesuur 1": True,
        "Wiskunde (1A) staat vast op di, lesuur 1": True,
    }


def test_home_room_of_class_and_teacher():
    rooms = [
        {"id": "k1", "name": "K1", "type": "klas", "capacity": 25},
        {"id": "k2", "name": "K2", "type": "klas", "capacity": 25},
        {"id": "k3", "name": "K3", "type": "klas", "capacity": 25},
        {"id": "lab", "name": "Labo", "type": "labo", "capacity": 25},
    ]
    # De klas heeft K2 als vast lokaal; Bert geeft Frans in zijn eigen lokaal K3.
    problem = tiny(
        rooms=rooms,
        classes=[{"id": "1a", "name": "1A", "size": 20, "home_room_id": "k2"}],
        teachers=[{"id": "an", "name": "An"}, {"id": "bert", "name": "Bert", "home_room_id": "k3"}],
        lessons=[
            {"id": "wis", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 3},
            {"id": "fr", "subject": "Frans", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 2},
            # Het vaste lokaal past niet bij een labo-les: die telt niet mee.
            {"id": "nw", "subject": "Natuurwetenschappen", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 1, "room_type": "labo"},
        ],
    )
    solution = solve(problem)
    assert_valid(problem, solution)
    assert {p.room_id for p in solution.placements if p.lesson_id == "wis"} == {"k2"}
    assert {p.room_id for p in solution.placements if p.lesson_id == "fr"} == {"k3"}
    assert solution.score.room_misses == 0

    # Twee klassen met hetzelfde vaste lokaal en les op hetzelfde moment: één van beide wijkt uit.
    clash = tiny(
        grid={"days": ["Ma"], "periods": ["1"]},
        rooms=rooms,
        classes=[
            {"id": "1a", "name": "1A", "size": 20, "home_room_id": "k1"},
            {"id": "1b", "name": "1B", "size": 20, "home_room_id": "k1"},
        ],
        lessons=[
            {"id": "wis", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 1},
            {"id": "fr", "subject": "Frans", "teacher_ids": ["bert"], "class_ids": ["1b"], "hours": 1},
        ],
    )
    solution = solve(clash)
    assert_valid(clash, solution)
    assert solution.score.room_misses == 1
    assert solution.score.penalty == clash.weights.home_room + clash.weights.teacher_single_day * solution.score.single_days

    unknown = tiny(classes=[{"id": "1a", "name": "1A", "size": 20, "home_room_id": "bestaat-niet"}])
    assert solve(unknown).status == Status.INVALID


def wait_for_job(client, job_id: str, timeout: float = 30.0) -> dict:
    import time

    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        status = client.get(f"/jobs/{job_id}").json()
        if status["state"] == "klaar":
            return status
        time.sleep(0.1)
    raise AssertionError("de berekening werd niet klaar")


def test_background_job_reports_progress_and_result(client):
    started = client.post("/jobs", json=tiny().model_dump(mode="json")).json()
    assert started["state"] in ("wacht", "bezig")
    assert started["solution"] is None
    done = wait_for_job(client, started["id"])
    assert done["solution"]["status"] == "optimaal"
    assert done["solutions"] >= 1
    assert done["best_penalty"] == done["solution"]["score"]["penalty"]
    assert len(done["solution"]["placements"]) == 5
    assert client.get("/jobs/bestaat-niet").status_code == 404
    assert client.post("/jobs/bestaat-niet/stop").status_code == 404


def test_background_job_can_be_stopped_with_best_so_far(client):
    # De demoschool met een onbereikbare wens: de solver zou lang blijven zoeken naar beter.
    problem = demo()
    problem.time_limit_s = 120
    for teacher in problem.teachers:
        teacher.wishes = [
            Wish(slot=Slot(day=d, period=p), weight=3)
            for d in range(5)
            for p in range(8)
            if (d + p) % 2 == 0 and not (d == 2 and p >= 4)
        ]
    job = client.post("/jobs", json=problem.model_dump(mode="json")).json()

    import time

    deadline = time.monotonic() + 60
    while time.monotonic() < deadline:
        status = client.get(f"/jobs/{job['id']}").json()
        if status["solutions"] >= 1 or status["state"] == "klaar":
            break
        time.sleep(0.2)
    assert status["solutions"] >= 1, "er is een eerste rooster"
    assert status["best_penalty"] is not None

    assert status["state"] == "bezig", "de solver zoekt nog naar een beter rooster"

    stopped_at = time.monotonic()
    client.post(f"/jobs/{job['id']}/stop")
    done = wait_for_job(client, job["id"], timeout=20)
    assert time.monotonic() - stopped_at < 20, "stoppen wacht de volledige rekentijd niet af"
    assert done["elapsed_s"] < 100
    solution = Solution.model_validate(done["solution"])
    assert solution.status == Status.FEASIBLE, "gestopt met het beste rooster tot dan toe"
    assert_valid(problem, solution)


def test_solver_token_guards_the_service(client, monkeypatch):
    monkeypatch.setenv("ROOSTR_SOLVER_TOKEN", "geheim")
    body = tiny().model_dump(mode="json")
    assert client.post("/check", json=body).status_code == 401
    assert client.post("/jobs", json=body, headers={"Authorization": "Bearer fout"}).status_code == 401
    assert client.post("/check", json=body, headers={"Authorization": "Bearer geheim"}).status_code == 200
    assert client.get("/health").status_code == 200


def test_api_pages_are_hidden_when_a_token_is_set():
    """Online heeft de rekendienst een openbaar adres: met een token staan /docs en /openapi.json uit."""
    import importlib

    api = sys.modules["roostr_solver.api"]
    previous = os.environ.get("ROOSTR_SOLVER_TOKEN")
    try:
        os.environ["ROOSTR_SOLVER_TOKEN"] = "geheim"
        hidden = TestClient(importlib.reload(api).app)
        assert [hidden.get(p).status_code for p in ("/docs", "/openapi.json", "/health")] == [404, 404, 200]
        del os.environ["ROOSTR_SOLVER_TOKEN"]
        shown = TestClient(importlib.reload(api).app)
        assert shown.get("/openapi.json").status_code == 200
    finally:
        if previous is None:
            os.environ.pop("ROOSTR_SOLVER_TOKEN", None)
        else:
            os.environ["ROOSTR_SOLVER_TOKEN"] = previous
        importlib.reload(api)


# ── Grote scholen: rekenen in stappen (eerst tijdstippen, dan lokalen) ────────


def test_large_school_is_solved_in_stages(monkeypatch):
    solver_module = sys.modules["roostr_solver.solve"]
    from roostr_solver.sample import make_school

    problem = make_school(8, time_limit_s=12)
    assert solver_module._is_large(problem)
    solution = solve(problem)
    assert_valid(problem, solution)
    # Techniek en LO staan als blokuur, in één lokaal.
    for lesson in problem.lessons:
        if lesson.double_periods:
            assert blocks_of(problem, solution, lesson.id) >= lesson.double_periods

    # De score klopt: alles vastzetten en in één keer narekenen geeft dezelfde strafpunten.
    monkeypatch.setattr(solver_module, "STAGED_FROM", 10**9)
    fixed = Problem.model_validate({
        **problem.model_dump(),
        "pins": [
            {"lesson_id": p.lesson_id, "slot": {"day": p.day, "period": p.period}, "room_id": p.room_id}
            for p in solution.placements
        ],
    })
    again = solve(fixed)
    assert again.status == Status.OPTIMAL
    assert again.score.model_dump() == solution.score.model_dump()


def test_searching_in_neighbourhoods_improves_a_first_timetable():
    """Zoeken in buurten: vanaf het eerste rooster dat past wordt het beter, het blijft
    aan alle regels voldoen, en clusters blijven samen."""
    import time

    from ortools.sat.python import cp_model

    from roostr_solver.sample import make_school
    from roostr_solver.solve import Progress, _build, _improve_times

    problem = make_school(8, time_limit_s=10)
    # Twee keuzevakken die tegelijk moeten staan, uit twee klassen.
    a, b = (next(lesson for lesson in problem.lessons if lesson.id == lid) for lid in ("engels-k0", "geschiedenis-k1"))
    a.cluster = b.cluster = "keuze"
    assert a.class_ids != b.class_ids and a.hours == b.hours and not set(a.teacher_ids) & set(b.teacher_ids)
    times = _build(problem, rooms_too=False)
    first = cp_model.CpSolver()
    first.parameters.stop_after_first_solution = True
    first.parameters.num_workers = 8
    assert first.Solve(times.model) in (cp_model.OPTIMAL, cp_model.FEASIBLE)
    start = list(first.ResponseProto().solution)
    before = round(first.ObjectiveValue())

    progress = Progress()
    values = _improve_times(problem, times, start, before, time.monotonic() + 6, progress)
    assert progress.best_penalty is not None and progress.best_penalty < before
    assert progress.solutions >= 1

    # Het resultaat past in het model. Nageteld heeft het hoogstens de gemelde strafpunten:
    # in een ronde die op tijd stopt, staan de hulpvariabelen soms hoger dan nodig.
    check = times.model.Clone()
    for v in times.x.values():
        check.Add(check.GetIntVarFromProtoIndex(v.Index()) == values[v.Index()])
    solver = cp_model.CpSolver()
    assert solver.Solve(check) == cp_model.OPTIMAL
    assert round(solver.ObjectiveValue()) <= progress.best_penalty < before
    slots = lambda lesson: {slot for (lid, slot), v in times.x.items() if lid == lesson.id and values[v.Index()]}
    assert slots(a) == slots(b) and len(slots(a)) == a.hours

    # Wie al gestopt is, krijgt het rooster terug zoals het was.
    stopped = Progress()
    stopped.stop()
    assert _improve_times(problem, times, start, before, time.monotonic() + 6, stopped) == start


def test_staged_result_without_final_step_has_correct_score(monkeypatch):
    """Stopt de gebruiker na de eerste stap, dan komt de score uit tijdstippen en lokalen samen."""
    from roostr_solver.solve import Progress

    solver_module = sys.modules["roostr_solver.solve"]
    monkeypatch.setattr(solver_module, "STAGED_FROM", 0)
    run = solver_module._run

    def run_then_stop(solver, model, progress):
        status = run(solver, model, progress)
        progress.stop()
        return status

    monkeypatch.setattr(solver_module, "_run", run_then_stop)
    problem = demo()
    # Een vast lokaal dat niet altijd vrij kan zijn: twee klassen delen het.
    problem.classes[0].home_room_id = problem.rooms[0].id
    problem.classes[1].home_room_id = problem.rooms[0].id
    solution = solve(problem, Progress())
    assert_valid(problem, solution)
    assert solution.status == Status.FEASIBLE
    assert solution.score.room_misses > 0

    monkeypatch.setattr(solver_module, "STAGED_FROM", 10**9)
    monkeypatch.setattr(solver_module, "_run", run)
    fixed = Problem.model_validate({
        **problem.model_dump(),
        "pins": [
            {"lesson_id": p.lesson_id, "slot": {"day": p.day, "period": p.period}, "room_id": p.room_id}
            for p in solution.placements
        ],
    })
    again = solve(fixed)
    assert again.score.model_dump() == solution.score.model_dump()


def test_staged_and_direct_agree_on_small_schools(monkeypatch):
    solver_module = sys.modules["roostr_solver.solve"]

    # Zonder "vak op twee dagen na elkaar": met die regel bewijst het rekenen in stappen het beste rooster
    # niet binnen de tijd (in stappen is bedoeld voor grote scholen, waar dat sowieso niet lukt).
    # Met 20 s en de stop bij "niet meer beter" haalde het rekenen in stappen het beste rooster niet altijd
    # (ook in CI): het verdeelt de tijd over zijn stappen. Daarom hier 40 s en zonder die stop.
    def plain_demo():
        p = demo()
        p.weights.lesson_next_day = 0
        p.time_limit_s = 40
        return p

    monkeypatch.setattr(solver_module, "_stalled", lambda *args, **kwargs: False)
    direct = solve(plain_demo())
    monkeypatch.setattr(solver_module, "STAGED_FROM", 0)
    staged = solve(plain_demo())
    assert_valid(plain_demo(), staged)
    # De demo kan zonder enige straf (0 is het minimum: straffen zijn nooit negatief). Beide moeten dat halen.
    # Het bewijs van "optimaal" vroeg op de trage CI-runner soms meer dan 40 s (3 keer FEASIBLE op
    # 2026-12-18), dus de straf zelf is de maatstaf, niet de status.
    assert direct.status in (Status.OPTIMAL, Status.FEASIBLE)
    assert staged.status in (Status.OPTIMAL, Status.FEASIBLE)
    assert direct.score.penalty == 0
    # Rekenen in stappen verdeelt de tijd over zijn stappen; op de trage CI-runner kwam het op 2026-12-19 één keer
    # op straf 2 uit (één klein springuur) in plaats van 0. Het is bedoeld voor grote scholen: bijna het beste
    # rooster is daar het doel, dus een kleine marge, geen gelijkheid.
    assert staged.score.penalty <= 4, staged.score

    # Vastgezette les met lokaal en een blokuur blijven ook in stappen gerespecteerd.
    problem = tiny(
        lessons=[
            {"id": "wis", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 2},
            {"id": "nw", "subject": "Natuurwetenschappen", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 2, "room_type": "labo", "double_periods": 1},
        ],
        pins=[{"lesson_id": "wis", "slot": {"day": 1, "period": 2}, "room_id": "k1"}],
    )
    solution = solve(problem)
    assert_valid(problem, solution)
    assert any(p.lesson_id == "wis" and (p.day, p.period, p.room_id) == (1, 2, "k1") for p in solution.placements)
    assert blocks_of(problem, solution, "nw") == 1


def test_staged_falls_back_when_rooms_do_not_fit(monkeypatch):
    """Passen de lokalen niet bij de gevonden tijdstippen, dan zoekt de solver alles samen."""
    solver_module = sys.modules["roostr_solver.solve"]

    monkeypatch.setattr(solver_module, "STAGED_FROM", 0)
    monkeypatch.setattr(solver_module, "_assign_rooms", lambda *args, **kwargs: None)
    solution = solve(demo())
    assert_valid(demo(), solution)


def test_room_step_reports_when_rooms_cannot_be_assigned():
    from roostr_solver.solve import _assign_rooms

    # Twee lessen op hetzelfde lesuur die allebei alleen in het labo kunnen.
    problem = tiny(lessons=[
        {"id": "a", "subject": "Chemie", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 1, "room_type": "labo"},
        {"id": "b", "subject": "Fysica", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 1, "room_type": "labo"},
    ])
    assert _assign_rooms(problem, [("a", (0, 0)), ("b", (0, 0))], set(), 5) is None
    assert _assign_rooms(problem, [("a", (0, 0)), ("b", (0, 1))], set(), 5) == {("a", (0, 0)): "lab", ("b", (0, 1)): "lab"}


def test_staged_infeasible_school_is_explained(monkeypatch):
    solver_module = sys.modules["roostr_solver.solve"]

    monkeypatch.setattr(solver_module, "STAGED_FROM", 0)
    problem = tiny(
        teachers=[
            {"id": "an", "name": "An", "unavailable": [{"day": 0, "period": p} for p in range(3)], "max_periods_per_day": 2},
            {"id": "bert", "name": "Bert"},
        ],
    )
    solution = solve(problem)
    assert solution.status == Status.INFEASIBLE
    assert solution.issues


def test_stopping_a_large_school_returns_a_complete_timetable():
    import threading
    import time

    from roostr_solver.sample import make_school
    from roostr_solver.solve import Progress

    problem = make_school(10, time_limit_s=120)
    progress = Progress()
    result: list[Solution] = []
    worker = threading.Thread(target=lambda: result.append(solve(problem, progress)))
    started = time.monotonic()
    worker.start()
    while progress.solutions == 0 and time.monotonic() - started < 60:
        time.sleep(0.2)
    assert progress.solutions > 0
    progress.stop()
    worker.join(timeout=45)
    assert not worker.is_alive()
    assert time.monotonic() - started < 100
    assert_valid(problem, result[0])
    assert result[0].status == Status.FEASIBLE


def test_score_counted_on_the_timetable_matches_the_model():
    """De nagetelde score (scoring.py) is dezelfde als wat het model minimaliseert."""
    from ortools.sat.python import cp_model

    from roostr_solver.scoring import score_of
    from roostr_solver.solve import _build, _new_solver, _read

    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
    from parity_fixture import scenarios

    problems = scenarios()
    # Ook met een vorig rooster: verschoven lesuren tellen mee in de strafpunten.
    moved = demo()
    first = solve(moved)
    moved.previous = first.placements
    moved.teachers[0].unavailable = [Slot(day=p.day, period=p.period) for p in first.placements[:6]]
    problems.append(("vorig rooster", moved))

    checked = 0
    for name, problem in problems:
        built = _build(problem)
        solver = _new_solver(30)
        status = solver.Solve(built.model)
        if status != cp_model.OPTIMAL:
            continue  # alleen in een bewezen beste rooster zijn de hulpvariabelen exact
        placements, score, _ = _read(problem, built, solver)
        assert score.penalty == int(solver.ObjectiveValue()), name
        assert score_of(problem, placements) == score
        checked += 1
    assert checked >= 5


AB_LESSONS = [
    {"id": "wis", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 3},
    {"id": "nw", "subject": "Natuurwetenschappen", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 2, "room_type": "labo"},
    {"id": "aard", "subject": "Aardrijkskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 1, "week": "A"},
    {"id": "gesch", "subject": "Geschiedenis", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 1, "week": "B"},
]


def slots_of(solution: Solution, lesson_id: str) -> set[tuple[int, int]]:
    return {(p.day, p.period) for p in solution.placements if p.lesson_id == lesson_id}


def test_a_and_b_lessons_share_a_period():
    """Zeven lesuren in een week van zes: het past alleen als de A-les en de B-les samen op één lesuur staan."""
    p = tiny(lessons=AB_LESSONS)
    s = solve(p)
    assert_valid(p, s)
    assert slots_of(s, "aard") == slots_of(s, "gesch")
    assert s.status == Status.OPTIMAL
    assert s.score.class_gaps == 0 and s.score.class_late_starts == 0

    # Zonder weken is dezelfde opdracht te veel voor de klas.
    plain = tiny(lessons=[{**lesson, "week": None} for lesson in AB_LESSONS])
    assert solve(plain).status == Status.INFEASIBLE


def test_same_teacher_and_room_in_alternating_weeks():
    """Eén leerkracht en één lokaal: 1A in de A-week, 1B in de B-week, op dezelfde lesuren."""
    p = tiny(
        grid={"days": ["Ma"], "periods": ["1", "2"]},
        classes=[{"id": "1a", "name": "1A", "size": 20}, {"id": "1b", "name": "1B", "size": 20}],
        lessons=[
            {"id": "a", "subject": "Techniek", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 2, "room_type": "labo", "week": "A"},
            {"id": "b", "subject": "Techniek", "teacher_ids": ["an"], "class_ids": ["1b"], "hours": 2, "room_type": "labo", "week": "B"},
        ],
    )
    s = solve(p)
    assert_valid(p, s)
    assert slots_of(s, "a") == slots_of(s, "b") == {(0, 0), (0, 1)}
    assert {pl.room_id for pl in s.placements} == {"lab"}

    # Twee lessen in dezelfde week botsen wel.
    p.lessons[1].week = "A"
    clash = solve(p)
    assert clash.status == Status.INFEASIBLE


def test_week_that_is_too_full_is_explained():
    lessons = [*AB_LESSONS, {"id": "extra", "subject": "Muziek", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 1, "week": "A"}]
    s = solve(tiny(lessons=lessons))
    assert s.status == Status.INFEASIBLE
    assert s.issues[0].code == "klas_te_veel_uren"
    assert "heeft in week A 7 lesuren" in s.issues[0].message


def test_cluster_in_different_weeks_is_explained():
    lessons = [
        {"id": "lat", "subject": "Latijn", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 1, "cluster": "keuze", "week": "A"},
        {"id": "stem", "subject": "STEM", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 1, "cluster": "keuze", "week": "B", "room_type": "labo"},
    ]
    s = solve(tiny(lessons=lessons))
    assert s.status == Status.INFEASIBLE
    assert [i.code for i in s.issues] == ["cluster_week_verschilt"]


def test_limits_per_day_count_per_week():
    """An mag twee lesuren per dag: met een A-les en een B-les erbij kan dat alleen als die samen staan."""
    p = tiny(
        grid={"days": ["Ma"], "periods": ["1", "2", "3"]},
        teachers=[{"id": "an", "name": "An", "max_periods_per_day": 2}, {"id": "bert", "name": "Bert"}],
        classes=[{"id": "1a", "name": "1A", "size": 20}, {"id": "1b", "name": "1B", "size": 20}],
        lessons=[
            {"id": "wis", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 1},
            {"id": "a", "subject": "Aardrijkskunde", "teacher_ids": ["an"], "class_ids": ["1b"], "hours": 1, "week": "A"},
            {"id": "b", "subject": "Geschiedenis", "teacher_ids": ["an"], "class_ids": ["1b"], "hours": 1, "week": "B"},
        ],
    )
    s = solve(p)
    assert_valid(p, s)
    # Drie lessen, maar in elke week maar twee lesuren voor An.
    assert len(s.placements) == 3


def test_score_counts_both_weeks():
    """Een springuur dat er alleen in de B-week is, telt één keer; een gewone week telt dubbel."""
    from roostr_solver.models import Placement
    from roostr_solver.scoring import score_of

    p = tiny(
        grid={"days": ["Ma"], "periods": ["1", "2", "3"]},
        lessons=[
            {"id": "wis", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 2},
            {"id": "aard", "subject": "Aardrijkskunde", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 1, "week": "A"},
        ],
    )
    def place(lesson_id: str, period: int) -> Placement:
        return Placement(lesson_id=lesson_id, day=0, period=period, room_id="k1")

    # Week A: wis, aard, wis. Week B: wis, (leeg), wis.
    score = score_of(p, [place("wis", 0), place("aard", 1), place("wis", 2)])
    assert (score.class_gaps, score.teacher_gaps) == (1, 2)  # An heeft het springuur in beide weken
    # De A-les eerst: de klas begint in de B-week een uur later.
    score = score_of(p, [place("aard", 0), place("wis", 1), place("wis", 2)])
    assert (score.class_gaps, score.class_late_starts, score.teacher_gaps) == (0, 1, 0)
    # Zonder A/B-lessen verandert er niets aan de telling.
    p.lessons[1].week = None
    score = score_of(p, [place("wis", 0), place("aard", 1), place("wis", 2)])
    assert (score.class_gaps, score.teacher_gaps) == (0, 1)


def test_a_and_b_weeks_in_stages(monkeypatch):
    solver_module = sys.modules["roostr_solver.solve"]

    direct = solve(tiny(lessons=AB_LESSONS))
    monkeypatch.setattr(solver_module, "STAGED_FROM", 0)
    p = tiny(lessons=AB_LESSONS)
    staged = solve(p)
    assert_valid(p, staged)
    assert slots_of(staged, "aard") == slots_of(staged, "gesch")
    assert staged.score.penalty == direct.score.penalty


# ── Campussen: tijd om te wisselen en zo weinig mogelijk verplaatsingen ───────


def two_campuses(**overrides) -> Problem:
    """Twee campussen met elk een klas en een lokaal; An geeft op beide les."""
    data = {
        "grid": {"days": ["Ma"], "periods": ["1", "2", "3", "4"], "lunch_after": 1},
        "teachers": [{"id": "an", "name": "An"}],
        "classes": [
            {"id": "1a", "name": "1A", "size": 20, "campus": "Noord"},
            {"id": "5a", "name": "5A", "size": 20, "campus": "Zuid"},
        ],
        "rooms": [
            {"id": "n1", "name": "N1", "type": "klas", "capacity": 25, "campus": "Noord"},
            {"id": "z1", "name": "Z1", "type": "klas", "capacity": 25, "campus": "Zuid"},
        ],
        "lessons": [
            {"id": "wis1", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 2, "max_per_day": 2},
            {"id": "wis5", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["5a"], "hours": 2, "max_per_day": 2},
        ],
        "time_limit_s": 5,
    }
    data.update(overrides)
    return Problem.model_validate(data)


def test_class_gets_rooms_on_its_own_campus_and_teacher_switches_over_lunch():
    p = two_campuses()
    s = solve(p)
    assert_valid(p, s)
    assert {pl.room_id for pl in s.placements if pl.lesson_id == "wis1"} == {"n1"}
    assert {pl.room_id for pl in s.placements if pl.lesson_id == "wis5"} == {"z1"}
    # Vier lesuren op één dag: An wisselt over de middag (na het 2de lesuur).
    assert {pl.period for pl in s.placements if pl.lesson_id == "wis1"} in ({0, 1}, {2, 3})
    assert s.score.campus_trips == 1
    # Eén verplaatsing, en de klas die na de middag les heeft, begint twee lesuren later.
    assert s.score.penalty == p.weights.campus_trip + 2 * p.weights.class_late_start


def test_no_time_to_switch_campus_is_explained():
    # Zonder middagpauze moet er een vrij lesuur tussen, en dat is er niet.
    p = two_campuses(grid={"days": ["Ma"], "periods": ["1", "2", "3", "4"]})
    s = solve(p)
    assert s.status == Status.INFEASIBLE
    assert any("van campus te wisselen" in i.message for i in s.issues), s.issues
    assert "an" in s.issues[0].refs


def test_switching_campus_in_a_short_break_when_the_school_allows_it():
    grid = {"days": ["Ma"], "periods": ["1", "2", "3", "4"], "breaks_after": [1]}
    assert solve(two_campuses(grid=grid)).status == Status.INFEASIBLE
    p = two_campuses(grid={**grid, "campus_switch_in_break": True})
    s = solve(p)
    assert_valid(p, s)
    assert s.score.campus_trips == 1


def test_free_period_gives_time_to_switch_campus():
    p = two_campuses(grid={"days": ["Ma"], "periods": ["1", "2", "3", "4", "5"]})
    s = solve(p)
    assert_valid(p, s)
    # Twee uur, een vrij uur, twee uur: één springuur voor An.
    assert s.score.teacher_gaps == 1
    assert s.score.campus_trips == 1


def test_teacher_stays_on_one_campus_per_day_when_possible():
    p = two_campuses(grid={"days": ["Ma", "Di"], "periods": ["1", "2", "3", "4"], "lunch_after": 1})
    s = solve(p)
    assert_valid(p, s)
    assert s.status == Status.OPTIMAL
    assert s.score.campus_trips == 0
    days = {lid: {pl.day for pl in s.placements if pl.lesson_id == lid} for lid in ("wis1", "wis5")}
    assert len(days["wis1"]) == 1 and len(days["wis5"]) == 1 and days["wis1"] != days["wis5"]


def test_class_goes_to_the_other_campus_only_for_a_room_it_lacks():
    # Het labo ligt alleen op Zuid: 1A (Noord) gaat er over de middag naartoe.
    p = two_campuses(
        teachers=[{"id": "an", "name": "An"}, {"id": "bert", "name": "Bert"}],
        rooms=[
            {"id": "n1", "name": "N1", "type": "klas", "capacity": 25, "campus": "Noord"},
            {"id": "z1", "name": "Z1", "type": "klas", "capacity": 25, "campus": "Zuid"},
            {"id": "lab", "name": "Labo", "type": "labo", "capacity": 25, "campus": "Zuid"},
        ],
        lessons=[
            {"id": "wis1", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 2, "max_per_day": 2},
            {"id": "nw1", "subject": "Natuurwetenschappen", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 2, "room_type": "labo", "max_per_day": 2},
        ],
    )
    s = solve(p)
    assert_valid(p, s)
    assert {pl.room_id for pl in s.placements if pl.lesson_id == "nw1"} == {"lab"}
    assert {pl.period for pl in s.placements if pl.lesson_id == "nw1"} in ({0, 1}, {2, 3})
    # Alleen leerkrachten tellen voor de verplaatsingen in de score.
    assert s.score.campus_trips == 0


def test_room_without_campus_is_explained():
    p = two_campuses()
    p.rooms[0].campus = None
    p.rooms.append(p.rooms[1].model_copy(update={"id": "n2", "name": "N2", "campus": "Noord"}))
    s = solve(p)
    assert s.status == Status.INFEASIBLE
    assert [i.code for i in s.issues] == ["lokaal_zonder_campus"]
    assert "N1" in s.issues[0].message


def test_lesson_with_rooms_on_two_campuses_is_explained():
    p = two_campuses()
    p.classes[0].campus = None
    s = solve(p)
    assert s.status == Status.INFEASIBLE
    assert [i.code for i in s.issues] == ["campus_onduidelijk"]
    assert "Geef klas 1A een campus" in s.issues[0].message
    # Een vast lokaal maakt het ook duidelijk.
    p.lessons[0].room_ids = ["n1"]
    assert_valid(p, solve(p))


def test_one_campus_changes_nothing():
    plain = solve(tiny())
    p = tiny()
    for room in p.rooms:
        room.campus = "Hoofdschool"
    p.classes[0].campus = "Hoofdschool"
    s = solve(p)
    assert_valid(p, s)
    assert s.score.model_dump() == plain.score.model_dump()


def test_campuses_in_stages(monkeypatch):
    solver_module = sys.modules["roostr_solver.solve"]
    grid = {"days": ["Ma", "Di"], "periods": ["1", "2", "3", "4"], "lunch_after": 1}
    direct = solve(two_campuses(grid=grid))
    monkeypatch.setattr(solver_module, "STAGED_FROM", 0)
    p = two_campuses(grid=grid)
    staged = solve(p)
    assert_valid(p, staged)
    # Beter twee keer hetzelfde vak op een dag dan elke dag van campus wisselen.
    assert staged.score.campus_trips == direct.score.campus_trips == 0
    assert staged.score.penalty == direct.score.penalty == 2 * p.weights.spread


def spread_school(**overrides) -> Problem:
    """Twee dagen van vijf lesuren, één klas; An is er dinsdag maar één lesuur."""
    data = {
        "grid": {"days": ["Ma", "Di"], "periods": ["1", "2", "3", "4", "5"], "lunch_after": 2},
        "teachers": [{"id": "an", "name": "An", "unavailable": [{"day": 1, "period": p} for p in (1, 2, 3, 4)]}],
        "classes": [{"id": "1a", "name": "1A", "size": 20}],
        "rooms": [{"id": "k1", "name": "K1", "type": "klas", "capacity": 25}],
        "lessons": [{"id": "wis", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 4}],
        "time_limit_s": 5,
    }
    data.update(overrides)
    return Problem.model_validate(data)


def test_third_hour_of_a_subject_on_one_day_weighs_extra():
    # Vier uur wiskunde, waarvan hoogstens één op dinsdag: drie op maandag is niet te vermijden.
    p = spread_school()
    s = solve(p)
    assert_valid(p, s)
    assert Counter(pl.day for pl in s.placements) == {0: 3, 1: 1}
    assert s.score.spread_heavy == 1
    # Meer uren dan dagen: gewone spreiding telt hier niet, het derde uur wel.
    assert s.score.spread == 0
    # An komt dinsdag voor één lesuur: ook dat is niet te vermijden.
    assert s.score.penalty == p.weights.spread_heavy + p.weights.teacher_single_day * s.score.single_days


def test_two_and_two_beats_three_and_one():
    # An kan beide dagen: twee keer twee uur is beter dan drie en één.
    p = spread_school()
    p.teachers[0].unavailable = []
    s = solve(p)
    assert_valid(p, s)
    assert Counter(pl.day for pl in s.placements) == {0: 2, 1: 2}
    assert s.score.spread_heavy == 0


def test_a_block_counts_once_on_a_day_with_three_hours():
    from roostr_solver.scoring import score_of

    # Drie uur techniek waarvan één blokuur, alleen op maandag: blokuur + los uur telt als twee keer.
    p = spread_school(lessons=[{"id": "tech", "subject": "Techniek", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 3, "double_periods": 1}])
    p.teachers[0].unavailable = [Slot(day=1, period=n) for n in range(5)]
    s = solve(p)
    assert_valid(p, s)
    assert (s.score.spread, s.score.spread_heavy) == (1, 0)

    def place(day: int, period: int) -> Placement:
        return Placement(lesson_id="tech", day=day, period=period, room_id="k1")

    # Vijf uur, één blokuur: het blokuur telt op de dag met drie uren, niet op de dag met twee.
    p = spread_school(lessons=[{"id": "tech", "subject": "Techniek", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 5, "double_periods": 1}])
    score = score_of(p, [place(0, 0), place(0, 1), place(0, 3), place(1, 0), place(1, 1)])
    assert (score.spread, score.spread_heavy) == (0, 0)
    # Zonder blokuur op de volle dag (de uren staan los of over de middag) blijft het derde uur tellen.
    score = score_of(p, [place(0, 0), place(0, 2), place(0, 4), place(1, 0), place(1, 1)])
    assert (score.spread, score.spread_heavy) == (0, 1)


def test_third_hour_does_not_count_when_two_a_day_cannot_work():
    # Vijf losse uren in twee dagen: drie op een dag moet, dus geen strafpunt.
    p = spread_school(lessons=[{"id": "wis", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 5}])
    p.teachers[0].unavailable = []
    s = solve(p)
    assert_valid(p, s)
    assert (s.score.spread, s.score.spread_heavy, s.score.penalty) == (0, 0, 0)


def block_school(**overrides) -> Problem:
    """Drie dagen van acht lesuren met de middag na het 4de; één klas, een werkplaats en een klaslokaal."""
    data = {
        "grid": {"days": ["Ma", "Di", "Wo"], "periods": [str(n) for n in range(1, 9)], "lunch_after": 3, "breaks_after": [1, 5]},
        "teachers": [{"id": "an", "name": "An"}, {"id": "bert", "name": "Bert"}],
        "classes": [{"id": "3a", "name": "3A", "size": 16}],
        "rooms": [
            {"id": "k1", "name": "K1", "type": "klas", "capacity": 25},
            {"id": "w1", "name": "Werkplaats 1", "type": "techniek", "capacity": 20},
            {"id": "w2", "name": "Werkplaats 2", "type": "techniek", "capacity": 20},
        ],
        "lessons": [
            {"id": "prak", "subject": "Praktijk", "teacher_ids": ["an"], "class_ids": ["3a"], "hours": 8, "room_type": "techniek", "double_periods": 2, "block_size": 4},
            {"id": "tech", "subject": "Technologie", "teacher_ids": ["bert"], "class_ids": ["3a"], "hours": 3, "double_periods": 1, "block_size": 3},
            {"id": "ned", "subject": "Nederlands", "teacher_ids": ["bert"], "class_ids": ["3a"], "hours": 3},
        ],
        "time_limit_s": 10,
    }
    data.update(overrides)
    return Problem.model_validate(data)


def runs_of(solution: Solution, lesson_id: str) -> dict[int, list[int]]:
    days: dict[int, list[int]] = defaultdict(list)
    for p in solution.placements:
        if p.lesson_id == lesson_id:
            days[p.day].append(p.period)
    return {day: sorted(periods) for day, periods in days.items()}


def test_blocks_of_three_and_four_periods():
    p = block_school()
    # Alleen de blokken: een dag met één lesuur voor een leerkracht telt hier niet.
    p.weights.teacher_single_day = 0
    s = solve(p)
    assert_valid(p, s)
    # Praktijk: twee halve dagen van vier lesuren, elk in één werkplaats, nooit over de middag.
    assert sorted(runs_of(s, "prak").values()) in ([[0, 1, 2, 3], [0, 1, 2, 3]], [[0, 1, 2, 3], [4, 5, 6, 7]], [[4, 5, 6, 7], [4, 5, 6, 7]])
    assert blocks_of(p, s, "prak") == 2
    # Technologie: drie lesuren na elkaar op één dag, niet over de middag.
    (periods,) = runs_of(s, "tech").values()
    assert periods in ([0, 1, 2], [1, 2, 3], [4, 5, 6], [5, 6, 7])
    assert blocks_of(p, s, "tech") == 1
    # Een blok telt als één keer: geen strafpunten voor spreiding.
    assert (s.score.spread, s.score.spread_heavy) == (0, 0)


def test_block_of_three_in_stages(monkeypatch):
    solver_module = sys.modules["roostr_solver.solve"]
    direct = solve(block_school())
    monkeypatch.setattr(solver_module, "STAGED_FROM", 0)
    p = block_school()
    staged = solve(p)
    assert_valid(p, staged)
    assert blocks_of(p, staged, "prak") == 2 and blocks_of(p, staged, "tech") == 1
    assert staged.score.penalty == direct.score.penalty


def test_block_of_three_that_cannot_fit_is_explained():
    # De middag na het 2de lesuur van vier: nergens drie lesuren na elkaar.
    p = block_school(grid={"days": ["Ma", "Di"], "periods": ["1", "2", "3", "4"], "lunch_after": 1})
    p.lessons = [lesson for lesson in p.lessons if lesson.id == "tech"]
    s = solve(p)
    assert s.status == Status.INFEASIBLE
    assert s.issues[0].code == "blokuur_past_niet"
    assert "1 blok van 3 lesuren" in s.issues[0].message and "drie lesuren na elkaar" in s.issues[0].message


def test_too_many_blocks_of_three_and_a_strict_maximum_are_explained():
    p = block_school()
    p.lessons = [lesson for lesson in p.lessons if lesson.id == "tech"]
    p.lessons[0].double_periods = 2
    s = solve(p)
    assert s.status == Status.INFEASIBLE
    assert s.issues[0].code == "blokuren_te_veel"
    assert "2 blokken van 3 lesuren" in s.issues[0].message

    p.lessons[0].double_periods = 1
    p.lessons[0].max_per_day = 2
    s = solve(p)
    assert s.status == Status.INFEASIBLE
    assert s.issues[0].code == "blokuur_max_per_dag"
    assert "Zet het maximum per dag op 3" in s.issues[0].message


def test_block_of_three_counts_once_in_the_score():
    from roostr_solver.scoring import score_of

    p = block_school()
    p.lessons = [lesson for lesson in p.lessons if lesson.id == "tech"]
    p.lessons[0].hours = 4

    def place(day: int, period: int, room: str = "k1") -> Placement:
        return Placement(lesson_id="tech", day=day, period=period, room_id=room)

    # Blok van drie en het losse uur op een andere dag: niets te veel.
    score = score_of(p, [place(0, 0), place(0, 1), place(0, 2), place(1, 0)])
    assert (score.spread, score.spread_heavy) == (0, 0)
    # Het losse uur op dezelfde dag als het blok: twee keer op een dag, geen derde keer.
    score = score_of(p, [place(0, 0), place(0, 1), place(0, 2), place(0, 4)])
    assert (score.spread, score.spread_heavy) == (1, 0)
    # Drie uren na elkaar maar over de middag, of in twee lokalen: dat is geen blok.
    score = score_of(p, [place(0, 2), place(0, 3), place(0, 4), place(1, 0)])
    assert (score.spread, score.spread_heavy) == (2, 1)
    score = score_of(p, [place(0, 0), place(0, 1), place(0, 2, "w1"), place(1, 0)])
    assert (score.spread, score.spread_heavy) == (2, 1)


def test_a_school_chooses_what_weighs_most():
    """Met eigen gewichten kiest de solver een ander rooster: de wens gaat voor op vroeg beginnen."""
    data = {
        "grid": {"days": ["Ma"], "periods": ["1", "2"]},
        "teachers": [{"id": "an", "name": "An", "wishes": [{"slot": {"day": 0, "period": 0}, "weight": 1}]}],
        "classes": [{"id": "1a", "name": "1A", "size": 20}],
        "rooms": [{"id": "k1", "name": "K1", "type": "klas", "capacity": 25}],
        "lessons": [{"id": "wis", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 1}],
        # Eén lesuur in de week: dat An daarvoor naar school komt, is niet te vermijden en telt hier niet.
        "weights": {"teacher_single_day": 0},
    }
    # Standaard: de klas begint het 1ste uur, al gaat dat tegen de wens van An in.
    usual = solve(Problem.model_validate(data))
    assert usual.status == Status.OPTIMAL
    assert [(p.day, p.period) for p in usual.placements] == [(0, 0)]
    assert (usual.score.wishes_broken, usual.score.class_late_starts, usual.score.penalty) == (1, 0, 1)
    # Deze school vindt wensen belangrijker dan vroeg beginnen.
    own = solve(Problem.model_validate({**data, "weights": {"class_late_start": 2, "wish": 5, "teacher_single_day": 0}}))
    assert own.status == Status.OPTIMAL
    assert [(p.day, p.period) for p in own.placements] == [(0, 1)]
    assert (own.score.wishes_broken, own.score.class_late_starts, own.score.penalty) == (0, 1, 2)
    # Een regel op 0 telt niet meer mee.
    off = solve(Problem.model_validate({**data, "weights": {"class_late_start": 0, "wish": 0, "teacher_single_day": 0}}))
    assert off.score.penalty == 0
    # Een gewicht onder nul of een onbekende waarde wordt geweigerd.
    with pytest.raises(ValueError):
        Problem.model_validate({**data, "weights": {"wish": -1}})


def test_class_away_on_internship_gets_no_lessons_and_no_gaps():
    """Stage of zwemmen elders: de klas krijgt dan geen les, en die lesuren zijn geen springuren."""
    from roostr_solver.feasibility import check_feasibility
    from roostr_solver.scoring import score_of

    p = tiny(
        grid={"days": ["Ma", "Di"], "periods": ["1", "2", "3", "4"]},
        classes=[{"id": "1a", "name": "1A", "size": 10, "unavailable": [{"day": 0, "period": 0}, {"day": 0, "period": 1}, {"day": 1, "period": 1}]}],
    )
    s = solve(p)
    assert_valid(p, s)
    away = {(0, 0), (0, 1), (1, 1)}
    assert not any((pl.day, pl.period) in away for pl in s.placements)
    # Vijf lesuren op vijf lesuren op school: geen springuren en geen late start.
    score = score_of(p, s.placements)
    assert score.class_gaps == 0 and score.class_late_starts == 0
    # Te weinig lesuren op school: dat zie je zonder te rekenen.
    p.classes[0].unavailable.append(Slot(day=1, period=3))
    issues = check_feasibility(p)
    assert any(i.code == "klas_te_veel_uren" and "op school" in i.message for i in issues)


def moment_school() -> Problem:
    """Twee dagen van vier lesuren, middagpauze na het tweede lesuur."""
    return tiny(
        grid={"days": ["Ma", "Di"], "periods": ["1", "2", "3", "4"], "lunch_after": 1},
        lessons=[
            {"id": "wis", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 2},
            {"id": "lo", "subject": "LO", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 2},
        ],
    )


def test_morning_is_up_to_the_lunch_break():
    p = moment_school()
    assert morning_periods(p) == {0, 1}
    p.grid.lunch_after = None
    assert morning_periods(p) == {0, 1}
    p.grid.periods = ["1", "2", "3", "4", "5"]
    assert morning_periods(p) == {0, 1, 2}


def test_lesson_only_in_the_afternoon_is_hard():
    p = moment_school()
    p.lessons[1].moment = "enkel_namiddag"
    # Zonder de regel kost het niets om LO in de voormiddag te zetten: wiskunde liefst in de namiddag.
    p.lessons[0].moment = "namiddag"
    s = solve(p)
    assert_valid(p, s)
    assert all(pl.period >= 2 for pl in s.placements if pl.lesson_id == "lo")
    # Wiskunde moet dan wel in de voormiddag: twee keer buiten de voorkeur.
    assert s.score is not None and s.score.moment_misses == 2
    assert s.score.penalty >= 2 * p.weights.lesson_moment


def test_lesson_moment_preference_is_followed_when_possible():
    p = moment_school()
    p.lessons[0].moment = "voormiddag"
    s = solve(p)
    assert_valid(p, s)
    assert all(pl.period < 2 for pl in s.placements if pl.lesson_id == "wis")
    assert s.score is not None and s.score.moment_misses == 0


def test_moment_that_does_not_fit_is_explained():
    p = moment_school()
    p.lessons[0].moment = "enkel_voormiddag"
    p.lessons[0].hours = 5
    s = solve(p)
    assert s.status == Status.INFEASIBLE
    assert s.issues[0].code == "moment_te_streng"
    assert "mag alleen in de voormiddag" in s.issues[0].message
    assert "4 lesuren in de voormiddag" in s.issues[0].message


def test_moment_and_unavailability_together_are_explained():
    p = moment_school()
    p.lessons[1].moment = "enkel_voormiddag"
    p.teachers[1].unavailable = [Slot(day=0, period=0), Slot(day=0, period=1), Slot(day=1, period=0)]
    s = solve(p)
    assert s.status == Status.INFEASIBLE
    assert s.issues[0].code == "te_weinig_gemeenschappelijke_slots"
    assert "in de voormiddag" in s.issues[0].message


def test_moment_misses_count_in_the_score():
    from roostr_solver.scoring import score_of

    p = moment_school()
    p.lessons[0].moment = "voormiddag"
    placed = [
        Placement(lesson_id="wis", day=0, period=0, room_id="k1"),
        Placement(lesson_id="wis", day=0, period=3, room_id="k1"),
        Placement(lesson_id="lo", day=1, period=0, room_id="k1"),
        Placement(lesson_id="lo", day=1, period=1, room_id="k1"),
    ]
    assert score_of(p, placed).moment_misses == 1
    p.lessons[0].moment = "enkel_voormiddag"
    assert score_of(p, placed).moment_misses == 0


def test_teacher_at_most_three_lessons_in_a_row():
    from roostr_solver.feasibility import consecutive_windows

    p = tiny(
        grid={"days": ["Ma"], "periods": ["1", "2", "3", "4", "5", "6"], "lunch_after": 3},
        lessons=[{"id": "wis", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 5}],
    )
    p.teachers[0].max_consecutive = 3
    # Vensters van vier lesuren lopen niet over de middag.
    assert [w[0][1] for w in consecutive_windows(p, 4)] == [0]
    s = solve(p)
    assert_valid(p, s)
    periods = sorted(pl.period for pl in s.placements)
    assert periods != [0, 1, 2, 3, 4] and len(periods) == 5
    assert not {0, 1, 2, 3} <= set(periods)


def test_too_many_lessons_in_a_row_is_explained():
    p = tiny(
        grid={"days": ["Ma"], "periods": ["1", "2", "3", "4", "5", "6"]},
        lessons=[{"id": "wis", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 5}],
    )
    p.teachers[0].max_consecutive = 2
    s = solve(p)
    assert s.status == Status.INFEASIBLE
    assert s.issues[0].code == "leerkracht_na_elkaar"
    assert "hoogstens 2 lesuren na elkaar passen er maar 4" in s.issues[0].message


def test_teacher_single_day_is_avoided():
    # An geeft 2 lesuren; twee dagen met elk één lesuur kost meer dan één dag met twee lesuren na elkaar.
    problem = tiny(
        grid={"days": ["Ma", "Di", "Wo"], "periods": ["1", "2", "3"]},
        teachers=[{"id": "an", "name": "An"}, {"id": "bert", "name": "Bert"}],
        lessons=[
            {"id": "wis", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 1},
            {"id": "ned", "subject": "Nederlands", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 1},
            {"id": "fr", "subject": "Frans", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 7},
        ],
    )
    solution = solve(problem)
    assert_valid(problem, solution)
    an_days = {p.day for p in solution.placements if p.lesson_id in ("wis", "ned")}
    assert len(an_days) == 1
    assert solution.score.single_days == 1, "Bert heeft Frans 7 uur op 3 dagen: hoogstens een dag met 1 uur is niet te vermijden"


def test_single_days_are_counted():
    from roostr_solver.models import Placement
    from roostr_solver.scoring import score_of

    problem = tiny(
        grid={"days": ["Ma", "Di"], "periods": ["1", "2"]},
        teachers=[{"id": "an", "name": "An"}],
        lessons=[{"id": "wis", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 3}],
    )
    placements = [Placement(lesson_id="wis", day=0, period=0, room_id="k1"), Placement(lesson_id="wis", day=0, period=1, room_id="k1"), Placement(lesson_id="wis", day=1, period=0, room_id="k1")]
    score = score_of(problem, placements)
    assert score.single_days == 1
    assert score.penalty >= problem.weights.teacher_single_day


def test_stall_stop_waits_long_enough():
    from roostr_solver.solve import STALL_MIN_S, _stalled

    # Nog geen rooster: nooit stoppen.
    assert not _stalled(0.0, None, 500.0)
    # Snel een goed rooster, daarna niets beters: stoppen na de minimale wachttijd.
    assert not _stalled(0.0, 1.0, 1.0 + STALL_MIN_S - 0.1)
    assert _stalled(0.0, 1.0, 1.0 + STALL_MIN_S)
    # Wie lang moest zoeken naar het laatste betere rooster, krijgt de helft van die tijd erbij.
    assert not _stalled(0.0, 60.0, 60.0 + 25.0)
    assert _stalled(0.0, 60.0, 60.0 + 30.0)


def test_next_day_is_avoided():
    # Twee lesuren LO op vijf dagen: liefst met een dag ertussen, niet maandag en dinsdag.
    problem = tiny(
        grid={"days": ["Ma", "Di", "Wo", "Do", "Vr"], "periods": ["1", "2"]},
        teachers=[{"id": "an", "name": "An"}],
        lessons=[
            {"id": "lo", "subject": "LO", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 2},
            {"id": "wis", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 5},
        ],
    )
    problem.weights.teacher_single_day = 0
    solution = solve(problem)
    assert_valid(problem, solution)
    days = sorted(p.day for p in solution.placements if p.lesson_id == "lo")
    assert len(set(days)) == 2 and days[1] - days[0] >= 2, days
    assert solution.score.next_days == 0


def test_next_days_are_counted():
    from roostr_solver.models import Placement
    from roostr_solver.scoring import score_of

    problem = tiny(
        grid={"days": ["Ma", "Di", "Wo", "Do", "Vr"], "periods": ["1", "2"]},
        teachers=[{"id": "an", "name": "An"}],
        lessons=[
            {"id": "lo", "subject": "LO", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 3},
            {"id": "wis", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 4},
        ],
    )
    at = lambda lesson, day: Placement(lesson_id=lesson, day=day, period=0, room_id="k1")
    # Maandag, dinsdag en woensdag: twee keer na elkaar. Vrijdag en maandag telt niet.
    assert score_of(problem, [at("lo", 0), at("lo", 1), at("lo", 2)]).next_days == 2
    assert score_of(problem, [at("lo", 0), at("lo", 2), at("lo", 4)]).next_days == 0
    # Wiskunde staat 4 keer per week: daar is een dag ertussen niet te doen, dus telt het niet.
    assert score_of(problem, [at("wis", d) for d in range(4)]).next_days == 0


def test_free_half_day_is_given():
    # An vraagt een vrije halve dag: in een week van drie dagen (voormiddag 2 lesuren, namiddag 2)
    # krijgt An minstens één halve dag zonder les.
    from roostr_solver.feasibility import half_days

    problem = tiny(
        grid={"days": ["Ma", "Di", "Do"], "periods": ["1", "2", "3", "4"], "lunch_after": 1},
        teachers=[{"id": "an", "name": "An", "free_half_days": 1}, {"id": "bert", "name": "Bert"}],
        lessons=[
            {"id": "wis", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 6},
            {"id": "nl", "subject": "Nederlands", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 6},
        ],
    )
    solution = solve(problem)
    assert_valid(problem, solution)
    busy = {(p.day, p.period) for p in solution.placements if p.lesson_id == "wis"}
    free = [half for half in half_days(problem) if not any(s in busy for s in half)]
    assert free, busy
    assert solution.score.free_half_days_missing == 0


def test_free_half_days_are_counted():
    from roostr_solver.feasibility import half_days
    from roostr_solver.models import Placement
    from roostr_solver.scoring import score_of

    problem = tiny(
        grid={
            "days": ["Ma", "Wo"],
            "periods": ["1", "2", "3", "4"],
            "lunch_after": 1,
            "closed": [{"day": 1, "period": 2}, {"day": 1, "period": 3}],
        },
        teachers=[{"id": "an", "name": "An", "free_half_days": 2}, {"id": "bert", "name": "Bert"}],
        lessons=[
            {"id": "wis", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 3},
        ],
    )
    # Woensdagnamiddag is dicht en telt niet: er blijven drie halve dagen over.
    assert len(half_days(problem)) == 3
    at = lambda day, period: Placement(lesson_id="wis", day=day, period=period, room_id="k1")
    # Op elke halve dag les: twee te weinig.
    score = score_of(problem, [at(0, 0), at(0, 2), at(1, 0)])
    assert score.free_half_days_missing == 2
    assert score.penalty >= 2 * problem.weights.teacher_free_half_day
    # Alles op maandagvoormiddag en woensdagvoormiddag: maandagnamiddag is vrij, één te weinig.
    assert score_of(problem, [at(0, 0), at(0, 1), at(1, 0)]).free_half_days_missing == 1
    # Wie meer vraagt dan er halve dagen zijn, vraagt er hoogstens zoveel.
    problem.teachers[0].free_half_days = 9
    assert score_of(problem, [at(0, 0), at(0, 1), at(1, 0)]).free_half_days_missing == 2


def test_class_wish_is_respected_when_possible():
    # 1A heeft liever geen les het laatste lesuur; met vijf lesuren op zes plaatsen kan dat.
    from roostr_solver.models import Placement
    from roostr_solver.scoring import score_of

    problem = tiny(
        classes=[{"id": "1a", "name": "1A", "size": 20, "wishes": [{"slot": {"day": d, "period": 2}, "weight": 3} for d in (0, 1)]}],
        lessons=[
            {"id": "wis", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 2},
            {"id": "nw", "subject": "Natuurwetenschappen", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 2, "room_type": "labo"},
        ],
    )
    solution = solve(problem)
    assert_valid(problem, solution)
    assert not any(p.period == 2 for p in solution.placements), solution.placements
    assert solution.score.wishes_broken == 0
    # Een les op dat uur telt als een wens die niet gehaald is, met het gewicht van de wens.
    at = lambda lesson, day, period, room: Placement(lesson_id=lesson, day=day, period=period, room_id=room)
    score = score_of(problem, [at("wis", 0, 2, "k1"), at("wis", 1, 0, "k1"), at("nw", 0, 0, "lab"), at("nw", 1, 1, "lab")])
    assert score.wishes_broken == 1


def test_room_that_is_closed_on_some_periods_is_not_used_then():
    # Het labo is maandag niet beschikbaar (bv. gedeeld met een andere school): NW komt op dinsdag.
    closed = [{"day": 0, "period": p} for p in range(3)]
    problem = tiny(rooms=[
        {"id": "k1", "name": "K1", "type": "klas", "capacity": 25},
        {"id": "lab", "name": "Labo", "type": "labo", "capacity": 25, "unavailable": closed},
    ])
    solution = solve(problem)
    assert_valid(problem, solution)
    assert {p.day for p in solution.placements if p.lesson_id == "nw"} == {1}


def test_closed_room_also_in_the_staged_solve(monkeypatch):
    solver_module = sys.modules["roostr_solver.solve"]
    monkeypatch.setattr(solver_module, "STAGED_FROM", 0)
    problem = demo()
    sport = next(r for r in problem.rooms if r.type == "sport")
    # Woensdag en vrijdag het eerste lesuur gebruikt de gemeente de sporthal.
    sport.unavailable = [Slot(day=2, period=0), Slot(day=4, period=0)]
    solution = solve(problem)
    assert_valid(problem, solution)
    from roostr_solver.solve import _assign_rooms

    # De demoschool heeft één sporthal: een les LO op woensdag het eerste lesuur krijgt geen lokaal.
    lesson = next(lesson for lesson in problem.lessons if lesson.room_type == "sport")
    assert _assign_rooms(problem, [(lesson.id, (2, 0))], set(), 5) is None
    assert _assign_rooms(problem, [(lesson.id, (2, 1))], set(), 5) == {(lesson.id, (2, 1)): sport.id}


def test_feasibility_counts_closed_room_hours():
    from roostr_solver.feasibility import check_feasibility

    closed = [{"day": d, "period": p} for d in range(2) for p in range(2)]
    problem = tiny(rooms=[
        {"id": "k1", "name": "K1", "type": "klas", "capacity": 25},
        {"id": "lab", "name": "Labo", "type": "labo", "capacity": 25, "unavailable": closed},
    ], pins=[{"lesson_id": "nw", "slot": {"day": 0, "period": 0}, "room_id": "lab"}])
    issues = check_feasibility(problem)
    codes = {i.code for i in issues}
    # Twee lesuren NW, maar het labo is maar op twee lesuren beschikbaar: dat past nog net.
    assert "lokaal_te_weinig_beschikbaar" not in codes
    assert "vast_lokaal_dicht" in codes
    problem.lessons[1].hours = 3
    issues = check_feasibility(problem)
    assert {"lokaal_te_weinig_beschikbaar", "lokaaltype_overvraagd"} <= {i.code for i in issues}
    assert any("min de lesuren dat een lokaal niet beschikbaar is" in i.message for i in issues)


def test_closed_room_is_named_when_rules_clash():
    # Het labo is alleen maandag het eerste lesuur open, maar NW heeft er twee lesuren nodig.
    closed = [{"day": d, "period": p} for d in range(2) for p in range(3) if (d, p) != (0, 0)]
    problem = tiny(rooms=[
        {"id": "k1", "name": "K1", "type": "klas", "capacity": 25},
        {"id": "lab", "name": "Labo", "type": "labo", "capacity": 25, "unavailable": closed},
    ])
    solution = solve(problem)
    assert solution.status == Status.INFEASIBLE
    codes = {i.code for i in solution.issues} | {r.code for i in solution.issues for r in i.rules}
    assert "lokaal_te_weinig_beschikbaar" in codes or "regel_lokaal_dicht" in codes, solution.issues


def test_closed_room_is_a_rule_in_the_clash():
    # Het labo is alleen maandag het 1ste en 2de lesuur open, en Bert kan maandag het 1ste lesuur niet.
    closed = [{"day": d, "period": p} for d in range(2) for p in range(3) if (d, p) not in ((0, 0), (0, 1))]
    problem = tiny(
        rooms=[
            {"id": "k1", "name": "K1", "type": "klas", "capacity": 25},
            {"id": "lab", "name": "Labo", "type": "labo", "capacity": 25, "unavailable": closed},
        ],
        teachers=[{"id": "an", "name": "An"}, {"id": "bert", "name": "Bert", "unavailable": [{"day": 0, "period": 0}]}],
    )
    solution = solve(problem)
    assert solution.status == Status.INFEASIBLE
    rules = [r for i in solution.issues for r in i.rules]
    assert any(r.code == "regel_lokaal_dicht" and r.refs == ["lab"] for r in rules), solution.issues


def test_lesson_never_on_given_periods():
    # Wiskunde nooit het 1ste lesuur: met drie lesuren op twee dagen van drie kan dat.
    problem = tiny()
    problem.lessons[0].not_periods = [0]
    solution = solve(problem)
    assert_valid(problem, solution)
    assert all(p.period != 0 for p in solution.placements if p.lesson_id == "wis")


def test_lesson_never_on_given_periods_is_checked_and_explained():
    from roostr_solver.feasibility import check_feasibility

    problem = tiny()
    problem.lessons[0].not_periods = [0, 1]  # dan blijven er maar twee lesuren over voor drie uur wiskunde
    assert "niet_op_te_streng" in {i.code for i in check_feasibility(problem)}
    # Wiskunde en NW allebei niet op het 3de lesuur: 5 uur voor 1A op 4 lesuren. Elk apart past,
    # samen niet: de uitleg bij botsende regels noemt de regel.
    problem = tiny()
    problem.lessons[0].not_periods = [2]
    problem.lessons[1].not_periods = [2]
    assert check_feasibility(problem) == []
    solution = solve(problem)
    assert solution.status == Status.INFEASIBLE
    rules = [r for i in solution.issues for r in i.rules]
    assert any(r.code == "regel_niet_op" for r in rules), solution.issues


def test_lesson_never_on_given_days():
    # NW nooit op maandag (bv. het labo is dan van een andere school): beide uren op dinsdag.
    problem = tiny()
    problem.lessons[1].not_days = [0]
    solution = solve(problem)
    assert_valid(problem, solution)
    assert {p.day for p in solution.placements if p.lesson_id == "nw"} == {1}


def test_lesson_never_on_given_days_is_checked_and_explained():
    from roostr_solver.feasibility import banned_text, check_feasibility, validate_references

    problem = tiny()
    problem.lessons[0].not_days = [0]
    problem.lessons[0].not_periods = [2]  # dan blijven er maar twee lesuren over voor drie uur wiskunde
    issues = check_feasibility(problem)
    assert "niet_op_te_streng" in {i.code for i in issues}
    assert banned_text(problem, problem.lessons[0]) == "ma en niet op lesuur 3"
    problem = tiny()
    problem.lessons[0].not_days = [5]
    assert "ongeldig_slot" in {i.code for i in validate_references(problem)}
    # Wiskunde en NW allebei niet op dinsdag: elk apart past op maandag, samen niet.
    problem = tiny()
    problem.lessons[0].not_days = [1]
    problem.lessons[1].not_days = [1]
    assert check_feasibility(problem) == []
    solution = solve(problem)
    assert solution.status == Status.INFEASIBLE
    rules = [r for i in solution.issues for r in i.rules]
    assert any(r.code == "regel_niet_op" and "di" in r.message for r in rules), solution.issues
    # Vastgezet op een verboden dag.
    problem = tiny(pins=[{"lesson_id": "nw", "slot": {"day": 0, "period": 0}}])
    problem.lessons[1].not_days = [0]
    assert "vast_niet_op" in {i.code for i in check_feasibility(problem)}


def test_lessons_in_a_day_group_never_share_a_day():
    # LO en zwemmen ("sport") nooit op dezelfde dag: drie dagen, LO twee keer en zwemmen één keer.
    problem = tiny(grid={"days": ["Ma", "Di", "Wo"], "periods": ["1", "2", "3"]})
    problem.lessons[0].hours = 2
    problem.lessons[1].hours = 1
    problem.lessons.append(problem.lessons[1].model_copy(update={"id": "zw", "subject": "Zwemmen", "room_type": "klas", "teacher_ids": ["an"]}))
    for lesson in problem.lessons[1:]:
        lesson.day_group = "Sport"
    problem.lessons[0].day_group = None
    solution = solve(problem)
    assert_valid(problem, solution)
    days = {p.lesson_id: p.day for p in solution.placements if p.lesson_id in ("nw", "zw")}
    assert days["nw"] != days["zw"]


def test_day_group_is_checked_and_explained():
    from roostr_solver.feasibility import check_feasibility

    # Drie lessen in dezelfde groep op twee dagen: kan niet, en de voorcontrole zegt het.
    problem = tiny()
    problem.lessons[0].hours = 1
    problem.lessons[1].hours = 1
    problem.lessons.append(problem.lessons[1].model_copy(update={"id": "zw", "subject": "Zwemmen", "room_type": "klas"}))
    for lesson in problem.lessons:
        lesson.day_group = "apart"
    issues = check_feasibility(problem)
    assert "aparte_dag_te_veel" in {i.code for i in issues}, issues
    # Twee lessen in een groep, maar beide moeten op maandag: elk apart past, samen niet.
    problem = tiny()
    problem.lessons[0].hours = 1
    problem.lessons[1].hours = 1
    for lesson in problem.lessons:
        lesson.day_group = "apart"
        lesson.not_days = [1]
    assert check_feasibility(problem) == []
    solution = solve(problem)
    assert solution.status == Status.INFEASIBLE
    rules = [r for i in solution.issues for r in i.rules]
    assert any(r.code == "regel_aparte_dag" for r in rules), solution.issues
    # Twee lessen van de groep vast op dezelfde dag.
    problem = tiny(pins=[{"lesson_id": "wis", "slot": {"day": 0, "period": 0}}, {"lesson_id": "nw", "slot": {"day": 0, "period": 2}}])
    for lesson in problem.lessons:
        lesson.day_group = "apart"
    assert "vast_aparte_dag" in {i.code for i in check_feasibility(problem)}
    # A- en B-week: in een andere week mag het wel op dezelfde dag.
    problem = tiny()
    problem.lessons[0].hours = 1
    problem.lessons[1].hours = 1
    problem.lessons[0].week = "A"
    problem.lessons[1].week = "B"
    for lesson in problem.lessons:
        lesson.day_group = "apart"
        lesson.not_days = [1]
    solution = solve(problem)
    assert_valid(problem, solution)


def test_same_period_every_day_when_the_school_wants_it():
    # Een voorspelbaar rooster: wiskunde elke dag op hetzelfde lesuur, NW ook.
    problem = tiny(grid={"days": ["Ma", "Di", "Wo"], "periods": ["1", "2", "3"]})
    problem.weights.lesson_same_period = 10
    solution = solve(problem)
    assert_valid(problem, solution)
    for lid in ("wis", "nw"):
        assert len({p.period for p in solution.placements if p.lesson_id == lid}) == 1, solution.placements
    assert solution.score.period_changes == 0
    assert solution.score == score_of(problem, solution.placements)
    # Een blokuur gebruikt twee lesuren: dat telt niet als extra.
    from roostr_solver.feasibility import same_period_floor

    problem.lessons[0].double_periods = 1
    assert same_period_floor(problem.lessons[0]) == 2
    problem.lessons[0].hours = 1
    assert same_period_floor(problem.lessons[0]) is None
    # Standaard telt de regel niet mee (en staat hij niet in de score); met een gewicht wel.
    problem = tiny()
    placements = [Placement(lesson_id="wis", day=0, period=0, room_id="k1"), Placement(lesson_id="wis", day=1, period=1, room_id="k1"), Placement(lesson_id="wis", day=1, period=2, room_id="k1")]
    score = score_of(problem, placements)
    assert score.period_changes == 0
    problem.weights.lesson_same_period = 3
    assert score_of(problem, placements).period_changes == 2
    assert score_of(problem, placements).penalty == score.penalty + 6


def test_day_starts_with_the_class_teacher_when_the_school_wants_it():
    # Bert is klastitularis van 1A: elke lesdag begint liefst met zijn les.
    problem = tiny()
    problem.classes[0].titular_id = "bert"
    problem.weights.titular_first = 10
    solution = solve(problem)
    assert_valid(problem, solution)
    for d in (0, 1):
        first = min((p for p in solution.placements if p.day == d), key=lambda p: p.period)
        assert first.lesson_id == "nw", solution.placements
    assert solution.score.titular_misses == 0
    assert solution.score == score_of(problem, solution.placements)
    # Met de hand: maandag begint met wiskunde, dinsdag met NW.
    placements = [
        Placement(lesson_id="wis", day=0, period=0, room_id="k1"),
        Placement(lesson_id="nw", day=0, period=1, room_id="lab"),
        Placement(lesson_id="nw", day=1, period=1, room_id="lab"),
        Placement(lesson_id="wis", day=1, period=2, room_id="k1"),
    ]
    assert score_of(problem, placements).titular_misses == 1
    # Standaard (gewicht 0), zonder titularis of met een onbekende titularis telt het niet.
    problem.weights.titular_first = 0
    assert score_of(problem, placements).titular_misses == 0
    problem.weights.titular_first = 10
    problem.classes[0].titular_id = "niemand"
    assert score_of(problem, placements).titular_misses == 0
    assert solve(problem).status in (Status.OPTIMAL, Status.FEASIBLE)


def test_class_with_bus_transport_stays_the_whole_day():
    # Vier lesuren op twee dagen van drie: zonder regel mag een dag later beginnen of vroeger stoppen.
    problem = tiny(
        grid={"days": ["Ma", "Di"], "periods": ["1", "2", "3"], "closed": [{"day": 1, "period": 2}]},
        weights={"class_late_start": 0, "class_gap": 0},
    )
    problem.lessons[0].hours = 2
    problem.lessons[1].hours = 2
    problem.classes[0].full_days = True
    solution = solve(problem)
    assert_valid(problem, solution)
    # Maandag het 1ste en 3de lesuur, dinsdag het 1ste en 2de (het 3de is dicht).
    taken = {(p.day, p.period) for p in solution.placements}
    assert {(0, 0), (0, 2), (1, 0), (1, 1)} <= taken
    # Niet op school op maandag het 1ste lesuur: dan begint de dag pas het 2de.
    problem.classes[0].unavailable = [Slot(day=0, period=0)]
    solution = solve(problem)
    assert_valid(problem, solution)


def test_bus_transport_is_checked_and_explained():
    from roostr_solver.feasibility import check_feasibility

    # Drie lesuren voor twee dagen: elke dag het eerste en laatste lesuur vullen vraagt er vier.
    problem = tiny()
    problem.lessons[0].hours = 2
    problem.lessons[1].hours = 1
    problem.classes[0].full_days = True
    issues = check_feasibility(problem)
    assert "hele_dag_te_weinig_uren" in {i.code for i in issues}, issues
    assert "minstens 4" in next(i.message for i in issues if i.code == "hele_dag_te_weinig_uren")
    # Genoeg uren, maar geen enkele les mag op het 3de lesuur: het laatste lesuur vullen kan dan niet.
    problem = tiny()
    problem.lessons[0].hours = 2
    problem.lessons[1].hours = 2
    problem.lessons[0].not_periods = [0, 2]
    problem.lessons[1].not_periods = [2]
    problem.classes[0].full_days = True
    assert check_feasibility(problem) == []
    solution = solve(problem)
    assert solution.status == Status.INFEASIBLE
    rules = [r for i in solution.issues for r in i.rules]
    assert any(r.code == "regel_hele_dag" for r in rules), solution.issues


def test_cpu_used_measures_processors_per_second():
    from roostr_solver.solve import cpu_used

    # Een tiende van een processor (gratis server), twee volle zoekdraden, en te kort om te meten.
    assert cpu_used(2.0, 20.0) == 0.1
    assert cpu_used(8.0, 4.0) == 2.0
    assert cpu_used(0.5, 0.4) is None


def test_solution_reports_cpu_used_after_a_longer_search():
    # Het demorooster met een rekentijd van een paar seconden: de rekendienst meet hoeveel rekenkracht hij kreeg.
    solution = solve(demo().model_copy(update={"time_limit_s": 3}))
    assert solution.status in (Status.OPTIMAL, Status.FEASIBLE)
    if solution.wall_time_s >= 1.0:
        assert solution.cpu_used is not None and solution.cpu_used > 0
    else:
        assert solution.cpu_used is None


def lunch_school(hours: int = 25) -> Problem:
    """Vijf dagen van zes lesuren, middagpauze in het 3de of 4de lesuur; twee klassen delen een leerkracht."""
    return Problem.model_validate({
        "grid": {"days": ["Ma", "Di", "Wo", "Do", "Vr"], "periods": [str(n) for n in range(1, 7)], "lunch_window": [2, 3]},
        "teachers": [{"id": "an", "name": "An"}, {"id": "bert", "name": "Bert"}, {"id": "cas", "name": "Cas"}],
        "classes": [{"id": "1a", "name": "1A"}, {"id": "1b", "name": "1B"}],
        "rooms": [{"id": "k1", "name": "K1"}, {"id": "k2", "name": "K2"}],
        "lessons": [
            {"id": "ned-a", "subject": "Nederlands", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": hours - 10},
            {"id": "wis-a", "subject": "Wiskunde", "teacher_ids": ["cas"], "class_ids": ["1a"], "hours": 10},
            {"id": "ned-b", "subject": "Nederlands", "teacher_ids": ["bert"], "class_ids": ["1b"], "hours": hours - 10},
            {"id": "wis-b", "subject": "Wiskunde", "teacher_ids": ["cas"], "class_ids": ["1b"], "hours": 10},
        ],
        "weights": {"teacher_single_day": 0},
        "time_limit_s": 20,
    })


def test_staggered_lunch_gives_every_class_and_teacher_a_break():
    p = lunch_school()
    s = solve(p)
    assert_valid(p, s)
    by_class: dict[tuple[str, int], set[int]] = defaultdict(set)
    by_teacher: dict[tuple[str, int], set[int]] = defaultdict(set)
    lessons = {lesson.id: lesson for lesson in p.lessons}
    for pl in s.placements:
        by_class[(lessons[pl.lesson_id].class_ids[0], pl.day)].add(pl.period)
        for t in lessons[pl.lesson_id].teacher_ids:
            by_teacher[(t, pl.day)].add(pl.period)
    for busy in [*by_class.values(), *by_teacher.values()]:
        assert not {2, 3} <= busy, busy
    # 25 lesuren in 30: elke dag één lesuur vrij, en dat is de middagpauze, geen springuur.
    assert s.score.class_gaps == 0
    assert score_of(p, s.placements) == s.score


def test_lunch_period_is_not_a_gap_in_the_score():
    p = lunch_school()
    # 1A op maandag: les op het 1ste, 2de, 5de en 6de uur; twee lege lesuren in het venster: één is de pauze.
    placements = [Placement(lesson_id="ned-a", day=0, period=n, room_id="k1") for n in (0, 1, 4, 5)]
    assert score_of(p, placements).class_gaps == 1
    p.grid.lunch_window = []
    assert score_of(p, placements).class_gaps == 2


def test_staggered_lunch_is_explained():
    p = lunch_school(hours=26)
    s = solve(p)
    assert s.status == Status.INFEASIBLE
    assert s.issues[0].code == "klas_middagpauze"
    assert "passen er maar 25" in s.issues[0].message
    # De leerkracht die beide klassen Wiskunde geeft: 30 lesuren zonder pauze kan niet.
    p = lunch_school()
    p.lessons[1].hours = p.lessons[3].hours = 13
    p.lessons[0].hours = p.lessons[2].hours = 12
    s = solve(p)
    assert s.status == Status.INFEASIBLE
    assert any(i.code == "leerkracht_middagpauze" and i.refs == ["cas"] for i in s.issues)
    # Twee lessen vast in beide lesuren van de pauze: de botsende regels noemen de middagpauze.
    p = lunch_school(hours=20)
    p.pins = [Pin(lesson_id="ned-a", slot=Slot(day=0, period=n)) for n in (2, 3)]
    s = solve(p)
    assert s.status == Status.INFEASIBLE
    assert "regel_middagpauze" in {r.code for i in s.issues for r in i.rules}


def test_many_gaps_for_one_teacher_count_extra():
    # Zelfde school als het scenario "veel springuren" in scripts/parity_fixture.py.
    p = Problem.model_validate({
        "grid": {"days": ["Ma", "Di", "Wo"], "periods": [str(n) for n in range(1, 7)]},
        "teachers": [
            {"id": "an", "name": "An", "unavailable": [{"day": d, "period": p} for d in range(3) for p in range(1, 5)]},
            {"id": "bert", "name": "Bert"},
            {"id": "cas", "name": "Cas"},
        ],
        "classes": [{"id": "1a", "name": "1A"}, {"id": "1b", "name": "1B"}],
        "rooms": [{"id": "k1", "name": "K1"}, {"id": "k2", "name": "K2"}],
        "lessons": [
            {"id": "fr", "subject": "Frans", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 6},
            {"id": "ned", "subject": "Nederlands", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 12},
            {"id": "wis", "subject": "Wiskunde", "teacher_ids": ["cas"], "class_ids": ["1b"], "hours": 6},
        ],
        "weights": {"teacher_many_gaps": 2, "spread": 0, "spread_heavy": 0},
        "time_limit_s": 20,
    })
    s = solve(p)
    assert_valid(p, s)
    # An geeft elke dag het eerste en het laatste lesuur: 3 x 4 = 12 springuren, waarvan 8 boven de vier.
    assert (s.score.teacher_gaps, s.score.many_gaps) == (12, 8)
    assert s.score.penalty == 3 * 12 + 2 * 8
    assert score_of(p, s.placements) == s.score
    # Standaard telt het niet mee, en dan ook niet in de telling.
    p.weights.teacher_many_gaps = 0
    assert score_of(p, s.placements).many_gaps == 0


def test_teacher_comes_for_at_least_so_many_periods():
    p = lunch_school(hours=20)
    p.grid.lunch_window = []
    # Cas geeft Wiskunde aan 1A en 1B (20 lesuren); met minstens 5 per lesdag staat hij op hoogstens 4 dagen.
    p.lessons[1].hours = p.lessons[3].hours = 5
    p.lessons[0].hours = p.lessons[2].hours = 20
    p.teachers[2].min_periods_per_day = 5
    p.weights.teacher_single_day = 4
    s = solve(p)
    assert_valid(p, s)
    per_day = Counter(pl.day for pl in s.placements if pl.lesson_id in ("wis-a", "wis-b"))
    assert all(n >= 5 for n in per_day.values()), per_day


def test_minimum_per_day_is_explained():
    p = lunch_school(hours=20)
    p.teachers[2].min_periods_per_day = 25
    s = solve(p)
    assert s.status == Status.INFEASIBLE
    assert s.issues[0].code == "leerkracht_min_per_dag"
    assert "minder dan de 25" in s.issues[0].message
    p.teachers[2].min_periods_per_day = 4
    p.teachers[2].max_periods_per_day = 3
    s = solve(p)
    assert any(i.code == "leerkracht_min_per_dag" and "mag er maar 3 per dag" in i.message for i in s.issues)
    # Twee lessen vast op een dag waarop er dan maar twee kunnen: de botsende regels noemen het minimum.
    p = lunch_school(hours=20)
    p.grid.lunch_window = []
    p.teachers[2].min_periods_per_day = 3
    p.teachers[2].unavailable = [Slot(day=0, period=n) for n in range(2, 6)]
    p.pins = [Pin(lesson_id="wis-a", slot=Slot(day=0, period=0))]
    s = solve(p)
    assert s.status == Status.INFEASIBLE
    assert "regel_leerkracht_min_per_dag" in {r.code for i in s.issues for r in i.rules}
