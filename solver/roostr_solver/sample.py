"""Een grotere, verzonnen school om de rekendienst mee te meten en te testen.

De demoschool (4 klassen) is in een paar seconden opgelost. Een echte school
heeft al snel 15 tot 30 klassen. `make_school` bouwt zo'n school op: elke klas 32
lesuren per week, leerkrachten met een volle opdracht, vaklokalen, een vast
lokaal per klas en een deel deeltijdse leerkrachten.
"""

from __future__ import annotations

from .models import Problem

# Vak, lesuren per week, soort lokaal, blokuren, volle opdracht van één leerkracht.
CURRICULUM = [
    ("Nederlands", 5, "klas", 0, 20),
    ("Wiskunde", 4, "klas", 0, 20),
    ("Frans", 3, "klas", 0, 21),
    ("Engels", 2, "klas", 0, 20),
    ("Natuurwetenschappen", 2, "labo", 0, 20),
    ("Techniek", 2, "techniek", 1, 20),
    ("Geschiedenis", 2, "klas", 0, 20),
    ("Aardrijkskunde", 2, "klas", 0, 20),
    ("LO", 2, "sport", 1, 20),
    ("Godsdienst", 2, "klas", 0, 20),
    ("Muziek", 1, "klas", 0, 20),
    ("Beeld", 1, "klas", 0, 20),
    ("Mens & samenleving", 2, "klas", 0, 20),
    ("ICT", 2, "computer", 0, 20),
]

NAMES = [
    "Peeters", "Janssens", "Maes", "Jacobs", "Mertens", "Willems", "Claes", "Goossens", "Wouters", "De Smet",
    "Dubois", "Lambert", "Martens", "Hermans", "Michiels", "Aerts", "Desmet", "Smets", "Vermeulen", "Pauwels",
    "Hendrickx", "Segers", "Lemmens", "De Clercq", "Van Damme", "Verhoeven", "Cools", "Thijs", "Bogaert", "Stevens",
]


def make_school(classes: int = 20, time_limit_s: float = 60.0) -> Problem:
    """Een school met `classes` klassen, verdeeld over drie leerjaren."""
    class_list = []
    for i in range(classes):
        year, letter = 1 + i * 3 // classes, "ABCDEFGHIJKLMNOP"[i - (i * 3 // classes) * classes // 3]
        class_list.append({"id": f"k{i}", "name": f"{year}{letter}", "size": 22})

    rooms = [{"id": f"l{i}", "name": f"A{101 + i}", "type": "klas", "capacity": 28} for i in range(classes)]
    slots = 36
    for kind, name in (("labo", "Labo"), ("techniek", "Technieklokaal"), ("sport", "Sporthal"), ("computer", "Computerklas")):
        hours = sum(h for _, h, t, _, _ in CURRICULUM if t == kind) * classes
        # Vaklokalen zijn nooit helemaal vol te plannen: reken met 70% bezetting.
        for n in range(-(-hours * 10 // (slots * 7))):
            rooms.append({"id": f"{kind}{n}", "name": f"{name} {n + 1}", "type": kind, "capacity": 30})

    teachers: list[dict] = []
    lessons = []
    for subject, hours, room_type, doubles, full_time in CURRICULUM:
        current: dict | None = None
        load = 0
        for c in class_list:
            if current is None or load + hours > full_time:
                n = len(teachers)
                title = "Mevr." if n % 2 == 0 else "Dhr."
                suffix = "" if n < len(NAMES) else f" {n // len(NAMES) + 1}"
                current = {"id": f"t{n}", "name": f"{title} {NAMES[n % len(NAMES)]}{suffix}", "unavailable": [], "wishes": []}
                # Eén op de vier werkt deeltijds en komt hoogstens vier dagen.
                if n % 4 == 3:
                    current["max_days_per_week"] = 4
                # Iedereen heeft liever geen les het laatste uur op vrijdag.
                current["wishes"].append({"slot": {"day": 4, "period": 7}, "weight": 2})
                teachers.append(current)
                load = 0
            load += hours
            lesson = {
                "id": f"{subject.lower().replace(' ', '-').replace('&', 'en')}-{c['id']}",
                "subject": subject,
                "teacher_ids": [current["id"]],
                "class_ids": [c["id"]],
                "hours": hours,
                "room_type": room_type,
            }
            if doubles:
                lesson["double_periods"] = doubles
            lessons.append(lesson)

    for c, room in zip(class_list, rooms):
        c["home_room_id"] = room["id"]

    return Problem.model_validate({
        "grid": {
            "days": ["Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag"],
            "periods": ["8.25", "9.15", "10.20", "11.10", "12.55", "13.45", "14.45", "15.35"],
            "closed": [{"day": 2, "period": p} for p in range(4, 8)],
            "lunch_after": 3,
        },
        "teachers": teachers,
        "classes": class_list,
        "rooms": rooms,
        "lessons": lessons,
        "time_limit_s": time_limit_s,
    })


def as_tsv(problem: Problem) -> str:
    """De lesopdrachten als tabel om te plakken in de webapp (Plakken uit Excel of CSV)."""
    teachers = {t.id: t.name for t in problem.teachers}
    classes = {c.id: c.name for c in problem.classes}
    kinds = {"klas": "", "labo": "Labo", "techniek": "Technieklokaal", "sport": "Sporthal", "computer": "Computerklas"}
    rows = ["Vak\tDocent\tKlas\tUren\tLokaal"]
    for lesson in problem.lessons:
        rows.append("\t".join([
            lesson.subject,
            " + ".join(teachers[t] for t in lesson.teacher_ids),
            " + ".join(classes[c] for c in lesson.class_ids),
            str(lesson.hours),
            kinds.get(lesson.room_type or "klas", ""),
        ]))
    return "\n".join(rows)
