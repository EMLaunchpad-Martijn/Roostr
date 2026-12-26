"""Haalbaarheidscheck: snelle tellingen vóór de solver start.

Elke melding is in gewone taal, zodat de roostermaker meteen ziet wat er
niet kan ("Klas 2B heeft 33 lesuren, maar de week telt 32 slots").
"""

from __future__ import annotations

from collections import defaultdict

from .models import Issue, Lesson, Problem, Room, SchoolClass, Teacher

WEEKS: tuple[str, str] = ("A", "B")


def weeks_of(problem: Problem) -> tuple[str | None, ...]:
    """De weken van het rooster: A en B zodra één les maar om de twee weken valt, anders één gewone week."""
    return WEEKS if any(lesson.week for lesson in problem.lessons) else (None,)


def in_week(lesson: Lesson, week: str | None) -> bool:
    return lesson.week is None or week is None or lesson.week == week


def week_count(problem: Problem, lesson: Lesson) -> int:
    """In hoeveel weken van het rooster de les valt: een les van elke week telt in een A/B-rooster dubbel."""
    return 1 if lesson.week else len(weeks_of(problem))


# Zoveel springuren per week mag een leerkracht hebben voor Weights.teacher_many_gaps meetelt (zelfde in schedule-check.ts).
TEACHER_GAP_LIMIT = 4


def heavy_spread_limit(problem: Problem) -> int:
    """Tot zoveel losse uren en blokuren kan een les met hoogstens twee keer per dag rond; daarboven telt "drie keer op een dag" niet."""
    return 2 * len(problem.grid.days)


def next_day_applies(problem: Problem, lesson: Lesson) -> bool:
    """Of "een vak op twee dagen na elkaar" telt voor deze les: alleen voor lessen die maar een paar keer
    per week staan (2 keer, of 3 keer bij vijf dagen) en dus makkelijk een dag ertussen krijgen."""
    n_days = len(problem.grid.days)
    return n_days >= 3 and 2 <= loose_units(lesson) <= (n_days + 1) // 2


def same_period_floor(lesson: Lesson) -> int | None:
    """Voor "een vak elke dag op hetzelfde lesuur": hoeveel verschillende lesuren een les minstens nodig heeft
    (1, of de lengte van een blok), of None als de regel niet telt (een les van één uur per week)."""
    if lesson.hours < 2:
        return None
    return lesson.block_size if lesson.double_periods > 0 else 1


def titular_lessons(problem: Problem, cls: SchoolClass, week: str | None) -> list[Lesson]:
    """De lessen van deze klas (in deze week) die de klastitularis geeft. Leeg als de klas geen titularis heeft,
    die niet bestaat of de klas die week geen les geeft: dan telt "de dag begint bij de titularis" niet."""
    tid = cls.titular_id
    if not tid or not any(t.id == tid for t in problem.teachers):
        return []
    return [lesson for lesson in problem.lessons if cls.id in lesson.class_ids and tid in lesson.teacher_ids and in_week(lesson, week)]


def full_day_ends(problem: Problem, cls: SchoolClass) -> list[tuple[int, int]]:
    """De lesuren die bezet moeten zijn voor een klas met busvervoer (`full_days`): per dag het eerste
    en het laatste lesuur waarop de klas op school is. Leeg zonder busvervoer."""
    if not cls.full_days:
        return []
    away = {s.key() for s in cls.unavailable}
    present = sorted(s for s in open_slots(problem) if s not in away)
    ends: list[tuple[int, int]] = []
    for d in sorted({d for d, _ in present}):
        day = [s for s in present if s[0] == d]
        ends += [day[0]] if len(day) == 1 else [day[0], day[-1]]
    return ends


def week_label(week: str | None) -> str:
    return f" in week {week}" if week else ""


def open_slots(problem: Problem) -> set[tuple[int, int]]:
    closed = {s.key() for s in problem.grid.closed}
    return {
        (d, p)
        for d in range(len(problem.grid.days))
        for p in range(len(problem.grid.periods))
        if (d, p) not in closed
    }


def lunch_periods(problem: Problem) -> list[int]:
    """Verspringende middagpauze: de lesuren waarin ze kan vallen (minstens twee, binnen de dagindeling), anders leeg."""
    n = len(problem.grid.periods)
    window = sorted({p for p in problem.grid.lunch_window if 0 <= p < n})
    return window if len(window) >= 2 else []


def lunch_loss(problem: Problem, free: set[tuple[int, int]]) -> int:
    """Hoeveel lesuren de verspringende middagpauze kost: één per dag waarop alle lesuren ervan open zijn."""
    window = lunch_periods(problem)
    if not window:
        return 0
    return sum(1 for d in range(len(problem.grid.days)) if all((d, p) in free for p in window))


def block_starts(problem: Problem, size: int = 2) -> set[tuple[int, int]]:
    """Slots waar een blok van `size` lesuren kan beginnen: al die lesuren zijn open,
    en de middagpauze valt er niet tussen."""
    slots = open_slots(problem)
    lunch = problem.grid.lunch_after
    return {
        (d, p)
        for (d, p) in slots
        if all((d, p + i) in slots for i in range(1, size)) and all(p + i != lunch for i in range(size - 1))
    }


def morning_periods(problem: Problem) -> set[int]:
    """De lesuren van de voormiddag: tot en met het lesuur vóór de middagpauze.
    Zonder middagpauze de eerste helft van de dag."""
    n = len(problem.grid.periods)
    last = problem.grid.lunch_after if problem.grid.lunch_after is not None else (n + 1) // 2 - 1
    return set(range(min(last + 1, n)))


def half_days(problem: Problem) -> list[list[tuple[int, int]]]:
    """De halve dagen (voormiddag en namiddag van elke dag) met hun open lesuren.
    Een halve dag waarop de school dicht is (bv. woensdagnamiddag), valt weg."""
    morning = morning_periods(problem)
    slots = open_slots(problem)
    out: list[list[tuple[int, int]]] = []
    for d in range(len(problem.grid.days)):
        for part in (True, False):
            half = [(d, p) for p in range(len(problem.grid.periods)) if (p in morning) == part and (d, p) in slots]
            if half:
                out.append(half)
    return out


def free_half_days_wanted(problem: Problem, teacher: Teacher) -> int:
    """Hoeveel vrije halve dagen een leerkracht vraagt, hoogstens zoveel als er zijn."""
    return min(teacher.free_half_days or 0, len(half_days(problem)))


def moment_of(lesson: Lesson) -> tuple[str | None, bool]:
    """('voormiddag' of 'namiddag', hard of niet) van een les."""
    if lesson.moment is None:
        return None, False
    strict = lesson.moment.startswith("enkel_")
    return lesson.moment.removeprefix("enkel_"), strict


def in_moment(problem: Problem, lesson: Lesson, period: int, morning: set[int] | None = None) -> bool:
    """Staat dit lesuur in het deel van de dag dat de les vraagt? Zonder moment altijd."""
    part, _ = moment_of(lesson)
    if part is None:
        return True
    morning = morning_periods(problem) if morning is None else morning
    return (period in morning) == (part == "voormiddag")


def periods_text(periods: list[int]) -> str:
    """[4, 5] -> "lesuur 5 en 6"."""
    nums = [str(p + 1) for p in sorted(set(periods))]
    if len(nums) == 1:
        return f"lesuur {nums[0]}"
    return "lesuur " + ", ".join(nums[:-1]) + " en " + nums[-1]


def lesson_banned(lesson: Lesson, slot: tuple[int, int]) -> bool:
    """Mag de les nooit op dit slot staan (niet op deze dag of niet op dit lesuur)?"""
    return slot[0] in lesson.not_days or slot[1] in lesson.not_periods


def days_text(problem: Problem, days: list[int]) -> str:
    """[0, 2] -> "maandag en woensdag" (kleine letters)."""
    names = [problem.grid.days[d].lower() if d < len(problem.grid.days) else f"dag {d + 1}" for d in sorted(set(days))]
    if len(names) == 1:
        return names[0]
    return ", ".join(names[:-1]) + " en " + names[-1]


def banned_text(problem: Problem, lesson: Lesson) -> str:
    """"maandag", "lesuur 5 en 6" of "woensdag en niet op lesuur 1" (na "niet op")."""
    parts = []
    if lesson.not_days:
        parts.append(days_text(problem, lesson.not_days))
    if lesson.not_periods:
        parts.append(periods_text(lesson.not_periods))
    return " en niet op ".join(parts)


def day_groups(problem: Problem, cls: SchoolClass) -> dict[str, list[Lesson]]:
    """Per naam bij "aparte dag" de lessen van deze klas (een cluster telt één keer)."""
    groups: dict[str, list[Lesson]] = defaultdict(list)
    seen: set[tuple[str, str]] = set()
    for lesson in problem.lessons:
        name = (lesson.day_group or "").strip().lower()
        if not name or cls.id not in lesson.class_ids:
            continue
        if lesson.cluster:
            if (name, lesson.cluster) in seen:
                continue
            seen.add((name, lesson.cluster))
        groups[name].append(lesson)
    return {name: members for name, members in groups.items() if len(members) > 1}


def subjects_text(lessons: list[Lesson]) -> str:
    names = list(dict.fromkeys(lesson.subject for lesson in lessons))
    return names[0] if len(names) == 1 else ", ".join(names[:-1]) + " en " + names[-1]


def moment_label(lesson: Lesson) -> str:
    part, strict = moment_of(lesson)
    return f"{'alleen in de' if strict else 'liefst in de'} {part}"


def consecutive_windows(problem: Problem, size: int) -> list[list[tuple[int, int]]]:
    """Alle reeksen van `size` lesuren na elkaar op een dag die niet over de middagpauze lopen."""
    lunch = problem.grid.lunch_after
    n = len(problem.grid.periods)
    return [
        [(d, p + i) for i in range(size)]
        for d in range(len(problem.grid.days))
        for p in range(n - size + 1)
        if all(p + i != lunch for i in range(size - 1))
    ]


def consecutive_cap(problem: Problem, free: set[tuple[int, int]], most: int) -> int:
    """Hoeveel lesuren er hoogstens passen in `free` met hoogstens `most` na elkaar."""
    lunch = problem.grid.lunch_after
    total = 0
    for d in range(len(problem.grid.days)):
        run = 0
        for p in range(len(problem.grid.periods)):
            if (d, p) in free:
                run += 1
            else:
                total += run - run // (most + 1)
                run = 0
            if p == lunch:
                total += run - run // (most + 1)
                run = 0
        total += run - run // (most + 1)
    return total


def loose_units(lesson: Lesson) -> int:
    """Hoe vaak de les in een week staat als elk blok als één keer telt (twee blokken op dezelfde dag: samen één keer)."""
    pairs = lesson.double_periods // 2 if lesson.blocks_same_day else 0
    return lesson.hours - lesson.double_periods * (lesson.block_size - 1) - pairs


def pair_starts(starts: set[tuple[int, int]], size: int, usable: set[tuple[int, int]] | None = None) -> set[int]:
    """Dagen waarop twee blokken van `size` lesuren naast elkaar passen zonder te overlappen."""
    by_day: dict[int, list[int]] = defaultdict(list)
    for d, p in starts:
        if usable is None or all((d, p + i) in usable for i in range(size)):
            by_day[d].append(p)
    return {d for d, ps in by_day.items() if max(ps) - min(ps) >= size}


def block_word(lesson: Lesson, n: int | None = None) -> str:
    """'blokuur', 'blokuren', 'blok van 3 lesuren' of 'blokken van 3 lesuren'."""
    n = lesson.double_periods if n is None else n
    if lesson.block_size == 2:
        return "blokuur" if n == 1 else "blokuren"
    return f"{'blok' if n == 1 else 'blokken'} van {lesson.block_size} lesuren"


def lesson_size(problem: Problem, lesson: Lesson) -> int:
    if lesson.size is not None:
        return lesson.size
    sizes = {c.id: c.size for c in problem.classes}
    return sum(sizes.get(cid, 0) for cid in lesson.class_ids)


def uses_campuses(problem: Problem) -> bool:
    """Heeft de school meer dan één campus? Dan telt de tijd om van campus te wisselen."""
    return len({r.campus for r in problem.rooms if r.campus}) > 1


def class_campus(problem: Problem, lesson: Lesson) -> str | None:
    """De campus van de klassen van deze les, als ze allemaal dezelfde hebben."""
    campuses = {c.campus or None for c in problem.classes if c.id in lesson.class_ids}
    if len(campuses) != 1:
        return None
    return next(iter(campuses))


def room_closed(room: Room, slot: tuple[int, int]) -> bool:
    """Is het lokaal elke week op dit lesuur niet beschikbaar?"""
    return any(s.day == slot[0] and s.period == slot[1] for s in room.unavailable)


def room_open_slots(problem: Problem, room: Room) -> int:
    """Op hoeveel open lesuren per week het lokaal te gebruiken is."""
    return sum(1 for s in open_slots(problem) if not room_closed(room, s))


def suitable_rooms(problem: Problem, lesson: Lesson) -> list[str]:
    """Lokalen waar de les kan staan: juiste soort, groot genoeg, en bij vaste lokalen
    alleen die. Heeft de klas een campus, dan alleen lokalen op die campus, tenzij daar
    geen passend lokaal is (een werkplaats die alleen op de andere campus bestaat)."""
    size = lesson_size(problem, lesson)
    allowed = set(lesson.room_ids) if lesson.room_ids else None
    rooms = [
        r
        for r in problem.rooms
        if r.type == lesson.room_type
        and r.capacity >= size
        and (allowed is None or r.id in allowed)
    ]
    campus = class_campus(problem, lesson) if allowed is None else None
    if campus is not None and any(r.campus == campus for r in rooms):
        rooms = [r for r in rooms if r.campus == campus]
    return [r.id for r in rooms]


def lesson_campus(problem: Problem, lesson: Lesson) -> str | None:
    """De campus waar de les doorgaat: die van al haar passende lokalen, als dat er één is."""
    suitable = set(suitable_rooms(problem, lesson))
    campuses = {r.campus or None for r in problem.rooms if r.id in suitable}
    if len(campuses) != 1:
        return None
    return next(iter(campuses))


def can_switch_campus_after(problem: Problem, period: int) -> bool:
    """Is er na dit lesuur tijd om naar een andere campus te gaan voor het volgende lesuur begint?"""
    grid = problem.grid
    return period == grid.lunch_after or (grid.campus_switch_in_break and period in grid.breaks_after)


def preferred_room(problem: Problem, lesson: Lesson) -> str | None:
    """Het lokaal waar deze les liefst staat: het eigen lokaal van de (eerste)
    leerkracht die er een heeft, anders het vaste lokaal van de klas. Alleen als
    dat lokaal bij de les past (soort, grootte, toegelaten lokalen)."""
    rooms = set(suitable_rooms(problem, lesson))
    teachers = {t.id: t for t in problem.teachers}
    classes = {c.id: c for c in problem.classes}
    owners = [teachers.get(t) for t in lesson.teacher_ids] + [classes.get(c) for c in lesson.class_ids]
    for owner in owners:
        if owner is not None and owner.home_room_id in rooms:
            return owner.home_room_id
    return None


def validate_references(problem: Problem) -> list[Issue]:
    """Controleert of elke verwijzing naar een bestaande leerkracht, klas of lokaal gaat."""
    issues: list[Issue] = []
    teacher_ids = {t.id for t in problem.teachers}
    class_ids = {c.id for c in problem.classes}
    room_ids = {r.id for r in problem.rooms}
    lesson_ids = [lesson.id for lesson in problem.lessons]
    n_days, n_periods = len(problem.grid.days), len(problem.grid.periods)

    for kind, ids in (
        ("leerkracht", [t.id for t in problem.teachers]),
        ("klas", [c.id for c in problem.classes]),
        ("lokaal", [r.id for r in problem.rooms]),
        ("lesopdracht", lesson_ids),
    ):
        seen: set[str] = set()
        for i in ids:
            if i in seen:
                issues.append(Issue(code="dubbele_id", message=f"De {kind} met id '{i}' bestaat twee keer.", refs=[i]))
            seen.add(i)

    for lesson in problem.lessons:
        for tid in lesson.teacher_ids:
            if tid not in teacher_ids:
                issues.append(Issue(code="onbekende_leerkracht", message=f"Lesopdracht {lesson.subject} verwijst naar een onbekende leerkracht '{tid}'.", refs=[lesson.id, tid]))
        for cid in lesson.class_ids:
            if cid not in class_ids:
                issues.append(Issue(code="onbekende_klas", message=f"Lesopdracht {lesson.subject} verwijst naar een onbekende klas '{cid}'.", refs=[lesson.id, cid]))
        for rid in lesson.room_ids or []:
            if rid not in room_ids:
                issues.append(Issue(code="onbekend_lokaal", message=f"Lesopdracht {lesson.subject} verwijst naar een onbekend lokaal '{rid}'.", refs=[lesson.id, rid]))

    for owner in [*problem.teachers, *problem.classes]:
        if owner.home_room_id and owner.home_room_id not in room_ids:
            issues.append(Issue(code="onbekend_lokaal", message=f"{owner.name} verwijst naar een onbekend lokaal '{owner.home_room_id}'.", refs=[owner.id, owner.home_room_id]))

    known_lessons = set(lesson_ids)
    for pin in problem.pins:
        if pin.lesson_id not in known_lessons:
            issues.append(Issue(code="onbekende_les", message=f"Een vastgezette les verwijst naar een onbekende lesopdracht '{pin.lesson_id}'.", refs=[pin.lesson_id]))
        if pin.room_id and pin.room_id not in room_ids:
            issues.append(Issue(code="onbekend_lokaal", message=f"Een vastgezette les verwijst naar een onbekend lokaal '{pin.room_id}'.", refs=[pin.lesson_id, pin.room_id]))

    all_slots = [s for t in problem.teachers for s in t.unavailable] + [w.slot for t in problem.teachers for w in t.wishes]
    all_slots += [s for c in problem.classes for s in c.unavailable] + [w.slot for c in problem.classes for w in c.wishes]
    all_slots += [s for r in problem.rooms for s in r.unavailable]
    all_slots += problem.grid.closed + [p.slot for p in problem.pins]
    for lesson in problem.lessons:
        if any(p < 0 or p >= n_periods for p in lesson.not_periods) or any(d < 0 or d >= n_days for d in lesson.not_days):
            issues.append(Issue(code="ongeldig_slot", message=f"{lesson.subject}: een dag of lesuur bij \"niet op\" valt buiten de dagindeling.", refs=[lesson.id]))
            break
    for s in all_slots:
        if s.day >= n_days or s.period >= n_periods:
            issues.append(Issue(code="ongeldig_slot", message=f"Het slot dag {s.day + 1}, lesuur {s.period + 1} valt buiten de dagindeling."))
            break
    return issues


def check_feasibility(problem: Problem) -> list[Issue]:
    """Zoekt problemen die je zonder solver al kan zien. Lege lijst = niets gevonden."""
    issues: list[Issue] = []
    slots = open_slots(problem)
    n_open = len(slots)
    teachers = {t.id: t for t in problem.teachers}
    classes = {c.id: c for c in problem.classes}
    grid = problem.grid
    weeks = weeks_of(problem)

    # Clusters: lessen in dezelfde cluster moeten evenveel uren hebben.
    clusters: dict[str, list[Lesson]] = defaultdict(list)
    for lesson in problem.lessons:
        if lesson.cluster:
            clusters[lesson.cluster].append(lesson)
    for name, members in clusters.items():
        if len({m.hours for m in members}) > 1:
            issues.append(Issue(
                code="cluster_uren_verschillen",
                message=f"De lessen in cluster '{name}' hebben een verschillend aantal uren; ze moeten altijd tegelijk staan, dus evenveel uren hebben.",
                refs=[m.id for m in members],
            ))
        if len({m.week for m in members}) > 1:
            issues.append(Issue(
                code="cluster_week_verschilt",
                message=f"De lessen in cluster '{name}' vallen niet in dezelfde week (elke week, week A of week B); ze moeten altijd tegelijk staan.",
                refs=[m.id for m in members],
            ))

    # Campussen: elk lokaal ligt op een campus, en van elke les is duidelijk waar ze doorgaat.
    if uses_campuses(problem):
        without = [r for r in problem.rooms if not r.campus]
        if without:
            listed = ", ".join(r.name for r in without[:5]) + (" en andere" if len(without) > 5 else "")
            issues.append(Issue(
                code="lokaal_zonder_campus",
                message=f"{'Lokaal' if len(without) == 1 else 'Lokalen'} {listed} {'heeft' if len(without) == 1 else 'hebben'} geen campus. Geef elk lokaal een campus, zodat Roostr weet wanneer iemand zich moet verplaatsen.",
                refs=[r.id for r in without],
            ))
        else:
            unclear: dict[tuple[str, ...], list[Lesson]] = defaultdict(list)
            for lesson in problem.lessons:
                if suitable_rooms(problem, lesson) and lesson_campus(problem, lesson) is None:
                    unclear[tuple(lesson.class_ids)].append(lesson)
            for class_ids, members in unclear.items():
                names = [classes[c].name for c in class_ids if c in classes]
                subjects = ", ".join(dict.fromkeys(m.subject for m in members))
                if any(m.room_ids for m in members):
                    advice = "Kies vaste lokalen op één campus."
                elif len(names) == 1:
                    advice = f"Geef klas {names[0]} een campus of kies een vast lokaal voor die lessen."
                else:
                    advice = "Geef die klassen dezelfde campus of kies een vast lokaal voor die lessen."
                issues.append(Issue(
                    code="campus_onduidelijk",
                    message=f"Voor {subjects} van {' + '.join(names)} zijn er passende lokalen op meer dan één campus, dus is niet duidelijk waar de les doorgaat. {advice}",
                    refs=[m.id for m in members] + list(class_ids),
                ))

    # Klassen: niet meer uren dan open slots. Een cluster telt één keer.
    for cls in problem.classes:
        # Per week; bij een A/B-rooster volstaat de eerste week waarin het misloopt.
        for week in weeks:
            seen_clusters: set[str] = set()
            hours = 0
            for lesson in problem.lessons:
                if cls.id not in lesson.class_ids or not in_week(lesson, week):
                    continue
                if lesson.cluster:
                    if lesson.cluster in seen_clusters:
                        continue
                    seen_clusters.add(lesson.cluster)
                hours += lesson.hours
            present = slots - {s.key() for s in cls.unavailable}
            if hours > len(present):
                where = f"de week telt maar {n_open} open slots" if len(present) == n_open else f"de klas is maar {len(present)} lesuren op school"
                issues.append(Issue(
                    code="klas_te_veel_uren",
                    message=f"Klas {cls.name} heeft{week_label(week)} {hours} lesuren, maar {where}.",
                    refs=[cls.id],
                ))
                break
            lost = lunch_loss(problem, present)
            if hours > len(present) - lost:
                issues.append(Issue(
                    code="klas_middagpauze",
                    message=(
                        f"Klas {cls.name} heeft{week_label(week)} {hours} lesuren, maar met elke dag een middagpauze "
                        f"passen er maar {len(present) - lost}."
                    ),
                    refs=[cls.id],
                ))
                break
            if cls.max_periods_per_day is not None:
                per_day = defaultdict(int)
                for d, _ in present:
                    per_day[d] += 1
                cap = sum(min(n, cls.max_periods_per_day) for n in per_day.values())
                if hours > cap:
                    issues.append(Issue(
                        code="klas_max_per_dag",
                        message=f"Klas {cls.name} heeft{week_label(week)} {hours} lesuren, maar met max. {cls.max_periods_per_day} per dag passen er maar {cap}.",
                        refs=[cls.id],
                    ))
                    break

    # Leerkrachten: niet meer uren dan beschikbare slots.
    for teacher in problem.teachers:
        available = slots - {s.key() for s in teacher.unavailable}
        own = [lesson for lesson in problem.lessons if teacher.id in lesson.teacher_ids]
        # De drukste week telt: daar moet alles in passen.
        week = max(weeks, key=lambda w: sum(lesson.hours for lesson in own if in_week(lesson, w)))
        hours = sum(lesson.hours for lesson in own if in_week(lesson, week))
        if hours > len(available):
            issues.append(Issue(
                code="leerkracht_te_veel_uren",
                message=f"{teacher.name} heeft{week_label(week)} {hours} lesuren opdracht, maar is maar {len(available)} lesuren beschikbaar.",
                refs=[teacher.id],
            ))
        elif hours > len(available) - lunch_loss(problem, available):
            issues.append(Issue(
                code="leerkracht_middagpauze",
                message=(
                    f"{teacher.name} heeft{week_label(week)} {hours} lesuren opdracht, maar met elke dag een middagpauze "
                    f"passen er maar {len(available) - lunch_loss(problem, available)}."
                ),
                refs=[teacher.id],
            ))
        if teacher.max_periods_per_day is not None:
            per_day = defaultdict(int)
            for d, _ in available:
                per_day[d] += 1
            cap = sum(min(n, teacher.max_periods_per_day) for n in per_day.values())
            if hours > cap:
                issues.append(Issue(
                    code="leerkracht_max_per_dag",
                    message=f"{teacher.name} heeft{week_label(week)} {hours} lesuren, maar met max. {teacher.max_periods_per_day} per dag passen er maar {cap}.",
                    refs=[teacher.id],
                ))
        least = teacher.min_periods_per_day or 0
        if least > 1:
            if teacher.max_periods_per_day is not None and teacher.max_periods_per_day < least:
                issues.append(Issue(
                    code="leerkracht_min_per_dag",
                    message=f"{teacher.name} moet op een lesdag minstens {least} lesuren hebben, maar mag er maar {teacher.max_periods_per_day} per dag hebben.",
                    refs=[teacher.id],
                ))
            else:
                for w in weeks:
                    week_hours = sum(lesson.hours for lesson in own if in_week(lesson, w))
                    if 0 < week_hours < least:
                        issues.append(Issue(
                            code="leerkracht_min_per_dag",
                            message=(
                                f"{teacher.name} heeft{week_label(w)} maar {week_hours} {'lesuur' if week_hours == 1 else 'lesuren'}, "
                                f"minder dan de {least} die op een lesdag minstens moeten staan."
                            ),
                            refs=[teacher.id],
                        ))
                        break

        if teacher.max_consecutive is not None:
            cap = consecutive_cap(problem, available, teacher.max_consecutive)
            if hours > cap:
                most = teacher.max_consecutive
                issues.append(Issue(
                    code="leerkracht_na_elkaar",
                    message=f"{teacher.name} heeft{week_label(week)} {hours} lesuren, maar met hoogstens {most} {'lesuur' if most == 1 else 'lesuren'} na elkaar passen er maar {cap}.",
                    refs=[teacher.id],
                ))

        if teacher.max_days_per_week is not None:
            per_day = defaultdict(int)
            for d, _ in available:
                per_day[d] += 1
            day_caps = sorted(
                (min(n, teacher.max_periods_per_day or n) for n in per_day.values()), reverse=True
            )
            cap = sum(day_caps[: teacher.max_days_per_week])
            if hours > cap:
                n = teacher.max_days_per_week
                issues.append(Issue(
                    code="leerkracht_max_dagen",
                    message=f"{teacher.name} heeft{week_label(week)} {hours} lesuren, maar op {n} {'dag' if n == 1 else 'dagen'} passen er maar {cap}.",
                    refs=[teacher.id],
                ))

    # Aparte dag: niet meer lessen in een groep dan de klas dagen op school is.
    for cls in problem.classes:
        away = {s.key() for s in cls.unavailable}
        days_open = len({d for d, p in slots if (d, p) not in away})
        for name, members in day_groups(problem, cls).items():
            for week in weeks:
                active = [m for m in members if in_week(m, week)]
                if len(active) > days_open:
                    issues.append(Issue(
                        code="aparte_dag_te_veel",
                        message=f"Klas {cls.name}: {subjects_text(active)} moeten elk op een aparte dag ('{name}'){week_label(week)}, maar de klas is maar {days_open} {'dag' if days_open == 1 else 'dagen'} op school.",
                        refs=[cls.id, *(m.id for m in active)],
                    ))
                    break

    # Busvervoer: genoeg lesuren om elke dag het eerste en het laatste lesuur te vullen.
    for cls in problem.classes:
        ends = full_day_ends(problem, cls)
        if not ends:
            continue
        for week in weeks:
            seen_clusters: set[str] = set()
            hours = 0
            for lesson in problem.lessons:
                if cls.id not in lesson.class_ids or not in_week(lesson, week):
                    continue
                if lesson.cluster:
                    if lesson.cluster in seen_clusters:
                        continue
                    seen_clusters.add(lesson.cluster)
                hours += lesson.hours
            if hours < len(ends):
                n_days = len({d for d, _ in ends})
                issues.append(Issue(
                    code="hele_dag_te_weinig_uren",
                    message=(
                        f"Klas {cls.name} blijft elke dag tot het laatste lesuur (busvervoer), maar heeft{week_label(week)} "
                        f"maar {hours} lesuren voor {n_days} {'dag' if n_days == 1 else 'dagen'}: daarvoor zijn er minstens {len(ends)} nodig."
                    ),
                    refs=[cls.id],
                ))
                break

    # Lesopdrachten: lokaal nodig, en genoeg gemeenschappelijke vrije slots.
    for lesson in problem.lessons:
        names = ", ".join(classes[c].name for c in lesson.class_ids if c in classes)
        label = f"{lesson.subject} ({names})"
        if not suitable_rooms(problem, lesson):
            size = lesson_size(problem, lesson)
            issues.append(Issue(
                code="geen_lokaal",
                message=f"Er is geen lokaal van type '{lesson.room_type}' met plaats voor {size} leerlingen voor {label}.",
                refs=[lesson.id],
            ))
        part, strict = moment_of(lesson)
        free = set(slots)
        if lesson.not_periods or lesson.not_days:
            free = {s for s in slots if not lesson_banned(lesson, s)}
            if lesson.hours > len(free):
                issues.append(Issue(
                    code="niet_op_te_streng",
                    message=f"{label} mag niet op {banned_text(problem, lesson)}, maar dan blijven er maar {len(free)} lesuren over en de les heeft {lesson.hours} uur.",
                    refs=[lesson.id],
                ))
                continue
        if strict:
            allowed = {s for s in free if in_moment(problem, lesson, s[1])}
            if lesson.hours > len(allowed):
                issues.append(Issue(
                    code="moment_te_streng",
                    message=f"{label} mag alleen in de {part} staan, maar de week telt maar {len(allowed)} lesuren in de {part} en de les heeft {lesson.hours} uur.",
                    refs=[lesson.id],
                ))
                continue
            free = allowed
        for tid in lesson.teacher_ids:
            if tid in teachers:
                free -= {s.key() for s in teachers[tid].unavailable}
        teachers_free = len(free)
        for cid in lesson.class_ids:
            if cid in classes:
                free -= {s.key() for s in classes[cid].unavailable}
        if lesson.hours > len(free):
            who = "alle leerkrachten kunnen" if len(free) == teachers_free else "de leerkrachten kunnen en de klassen op school zijn"
            if strict:
                who += f", in de {part}"
            if lesson.not_periods or lesson.not_days:
                who += f", buiten {banned_text(problem, lesson)}"
            issues.append(Issue(
                code="te_weinig_gemeenschappelijke_slots",
                message=f"{label} heeft {lesson.hours} uur nodig, maar er zijn maar {len(free)} slots waarin {who}.",
                refs=[lesson.id, *lesson.teacher_ids],
            ))
        if lesson.max_per_day is not None:
            days_free = defaultdict(int)
            for d, _ in free:
                days_free[d] += 1
            cap = sum(min(n, lesson.max_per_day) for n in days_free.values())
            if lesson.hours > cap:
                issues.append(Issue(
                    code="max_per_dag_te_streng",
                    message=f"{label} heeft {lesson.hours} uur, maar met max. {lesson.max_per_day} per dag passen er maar {cap}.",
                    refs=[lesson.id],
                ))

        if lesson.double_periods:
            n = lesson.double_periods
            size = lesson.block_size
            word = block_word(lesson)
            if size * n > lesson.hours:
                issues.append(Issue(
                    code="blokuren_te_veel",
                    message=(
                        f"{label} heeft {lesson.hours} uur per week; daar passen geen {n} {word}"
                        f"{' van twee lesuren' if size == 2 else ''} in."
                    ),
                    refs=[lesson.id],
                ))
            elif lesson.max_per_day is not None and lesson.max_per_day < size:
                issues.append(Issue(
                    code="blokuur_max_per_dag",
                    message=(
                        f"{label} heeft een {block_word(lesson, 1)}, maar mag maar {lesson.max_per_day} uur per dag staan. "
                        f"Zet het maximum per dag op {size} of haal het {'blokuur' if size == 2 else 'blok'} weg."
                    ),
                    refs=[lesson.id],
                ))
            elif lesson.blocks_same_day and n % 2:
                issues.append(Issue(
                    code="blokken_per_twee_oneven",
                    message=f"{label} zet de blokken per twee op dezelfde dag, maar heeft er {n}. Kies een even aantal blokken.",
                    refs=[lesson.id],
                ))
            elif lesson.blocks_same_day and lesson.max_per_day is not None and lesson.max_per_day < 2 * size:
                issues.append(Issue(
                    code="blokken_per_twee_max_per_dag",
                    message=(
                        f"{label} zet twee {block_word(lesson, 2)} op dezelfde dag, maar mag maar {lesson.max_per_day} uur per dag staan. "
                        f"Zet het maximum per dag op {2 * size} of zet de blokken elk op een eigen dag."
                    ),
                    refs=[lesson.id],
                ))
            elif lesson.blocks_same_day:
                pair_days = pair_starts(block_starts(problem, size), size, free)
                if n // 2 > len(pair_days):
                    issues.append(Issue(
                        code="blokken_per_twee_past_niet",
                        message=(
                            f"{label} heeft {n // 2} {'dag' if n // 2 == 1 else 'dagen'} met twee {block_word(lesson, 2)} nodig, "
                            f"maar er {'is' if len(pair_days) == 1 else 'zijn'} maar {len(pair_days)} {'dag' if len(pair_days) == 1 else 'dagen'} waarop dat kan."
                        ),
                        refs=[lesson.id, *lesson.teacher_ids],
                    ))
            else:
                block_days = {d for (d, p) in block_starts(problem, size) if all((d, p + i) in free for i in range(size))}
                if n > len(block_days):
                    count = {2: "twee", 3: "drie", 4: "vier"}[size]
                    issues.append(Issue(
                        code="blokuur_past_niet",
                        message=f"{label} heeft {n} {word} nodig, maar er zijn maar {len(block_days)} dagen waarop {count} lesuren na elkaar kunnen.",
                        refs=[lesson.id, *lesson.teacher_ids],
                    ))

    # Lokaaltypes: totale vraag per slot-uur tegenover aanbod.
    overasked: set[str] = set()
    for week in weeks:
        demand: dict[str, int] = defaultdict(int)
        for lesson in problem.lessons:
            if in_week(lesson, week):
                demand[lesson.room_type] += lesson.hours
        for room_type, hours in demand.items():
            typed = [r for r in problem.rooms if r.type == room_type]
            n_rooms = len(typed)
            supply = sum(room_open_slots(problem, r) for r in typed)
            if n_rooms and hours > supply and room_type not in overasked:
                overasked.add(room_type)
                how = f"{n_rooms} lokalen × {n_open} slots"
                if supply < n_rooms * n_open:
                    how += ", min de lesuren dat een lokaal niet beschikbaar is"
                issues.append(Issue(
                    code="lokaaltype_overvraagd",
                    message=f"Er zijn{week_label(week)} {hours} lesuren in een lokaal van type '{room_type}' nodig, maar er zijn maar {supply} beschikbaar ({how}).",
                    refs=[room_type],
                ))

    # Vastgezette lessen in een gesloten slot of als de leerkracht niet kan.
    lessons = {lesson.id: lesson for lesson in problem.lessons}
    for pin in problem.pins:
        lesson = lessons.get(pin.lesson_id)
        if lesson is None:
            continue
        where = f"{grid.days[pin.slot.day]} {grid.periods[pin.slot.period]}" if pin.slot.day < len(grid.days) and pin.slot.period < len(grid.periods) else "dat slot"
        if pin.slot.key() not in slots:
            issues.append(Issue(code="vast_in_gesloten_slot", message=f"{lesson.subject} staat vast op {where}, maar dan is er geen les.", refs=[lesson.id]))
        for tid in lesson.teacher_ids:
            t = teachers.get(tid)
            if t and pin.slot.key() in {s.key() for s in t.unavailable}:
                issues.append(Issue(code="vast_leerkracht_afwezig", message=f"{lesson.subject} staat vast op {where}, maar {t.name} is dan niet beschikbaar.", refs=[lesson.id, tid]))
        if lesson_banned(lesson, pin.slot.key()):
            issues.append(Issue(code="vast_niet_op", message=f"{lesson.subject} staat vast op {where}, maar mag niet op {banned_text(problem, lesson)}.", refs=[lesson.id]))
        group = (lesson.day_group or "").strip().lower()
        if group:
            for other in problem.pins:
                o = lessons.get(other.lesson_id)
                if (
                    o is not None
                    and o.id < lesson.id
                    and other.slot.day == pin.slot.day
                    and (o.day_group or "").strip().lower() == group
                    and set(o.class_ids) & set(lesson.class_ids)
                    and not (o.cluster and o.cluster == lesson.cluster)
                    and (o.week is None or lesson.week is None or o.week == lesson.week)
                ):
                    day = grid.days[pin.slot.day] if pin.slot.day < len(grid.days) else "dezelfde dag"
                    issues.append(Issue(code="vast_aparte_dag", message=f"{o.subject} en {lesson.subject} staan allebei vast op {day.lower()}, maar horen op een aparte dag ('{group}').", refs=[o.id, lesson.id]))
                    break
        room = next((r for r in problem.rooms if r.id == pin.room_id), None)
        if room is not None and room_closed(room, pin.slot.key()):
            issues.append(Issue(code="vast_lokaal_dicht", message=f"{lesson.subject} staat vast op {where} in {room.name}, maar dat lokaal is dan niet beschikbaar.", refs=[lesson.id, room.id]))

    # Een les waarvan elk passend lokaal op een open lesuur dicht is, kan op dat lesuur niet:
    # zijn er te weinig lesuren over, dan past ze nergens.
    for lesson in problem.lessons:
        rooms = [r for r in problem.rooms if r.id in set(suitable_rooms(problem, lesson))]
        if not rooms:
            continue
        usable = [s for s in slots if any(not room_closed(r, s) for r in rooms)]
        if len(usable) < lesson.hours:
            names = ", ".join(r.name for r in rooms[:3])
            issues.append(Issue(
                code="lokaal_te_weinig_beschikbaar",
                message=f"{lesson.subject} heeft {lesson.hours} lesuren nodig, maar de passende lokalen ({names}) zijn maar {len(usable)} lesuren per week beschikbaar.",
                refs=[lesson.id, *(r.id for r in rooms)],
            ))

    return issues
