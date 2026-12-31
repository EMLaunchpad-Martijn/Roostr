"""Maakt web/src/lib/fixtures/solver-parity.json.

De webapp rekent de kwaliteitsscore van een rooster zelf na (schedule-check.ts),
bv. nadat je een les versleept. Dit script laat de solver een paar scholen
oplossen en bewaart het rooster met de score, zodat een test in de webapp kan
nagaan dat beide dezelfde uitkomst geven.

Gebruik (na `pip install -e .`): python scripts/parity_fixture.py
"""

from __future__ import annotations

import json
import random
from pathlib import Path

from roostr_solver.models import Problem, Slot, Status, Weights, Wish
from roostr_solver.solve import solve

ROOT = Path(__file__).resolve().parents[2]
DEMO = ROOT / "web" / "src" / "data" / "demo-school.json"
OUT = ROOT / "web" / "src" / "lib" / "fixtures" / "solver-parity.json"


def demo() -> Problem:
    data = json.loads(DEMO.read_text(encoding="utf-8"))
    data.pop("name", None)
    return Problem.model_validate(data)


def scenarios() -> list[tuple[str, Problem]]:
    out = [("demoschool", demo())]

    # De helft van de demoschool met heel veel wensen: niet alles kan gehaald worden.
    rng = random.Random(11)
    p = demo()
    p.classes = [c for c in p.classes if c.id in ("1a", "1b")]
    p.lessons = [lesson for lesson in p.lessons if set(lesson.class_ids) <= {"1a", "1b"}]
    for teacher in p.teachers:
        for day in range(5):
            for period in range(8):
                if rng.random() < 0.45:
                    teacher.wishes.append(Wish(slot=Slot(day=day, period=period), weight=rng.randint(1, 5)))
    out.append(("veel wensen", p))

    # Krappe beschikbaarheid: springuren en late starts zijn niet te vermijden.
    out.append((
        "krappe beschikbaarheid",
        Problem.model_validate({
            "grid": {"days": ["Ma", "Di"], "periods": ["1", "2", "3", "4", "5", "6"], "lunch_after": 3},
            "teachers": [
                {"id": "an", "name": "An", "unavailable": [{"day": 0, "period": 2}, {"day": 0, "period": 3}, {"day": 1, "period": 1}]},
                {"id": "bert", "name": "Bert", "unavailable": [{"day": 0, "period": 0}, {"day": 0, "period": 1}, {"day": 1, "period": 0}]},
                {"id": "cas", "name": "Cas", "unavailable": [{"day": 0, "period": p} for p in range(5)],
                 "wishes": [{"slot": {"day": 1, "period": p}, "weight": p + 1} for p in range(6)]},
            ],
            "classes": [{"id": "1a", "name": "1A", "size": 20}, {"id": "1b", "name": "1B", "size": 20}],
            "rooms": [
                {"id": "k1", "name": "K1", "type": "klas", "capacity": 25},
                {"id": "k2", "name": "K2", "type": "klas", "capacity": 25},
                # De gemeente gebruikt de sportzaal op dinsdag de laatste twee lesuren.
                {"id": "zaal", "name": "Sportzaal", "type": "sport", "capacity": 60,
                 "unavailable": [{"day": 1, "period": 4}, {"day": 1, "period": 5}]},
            ],
            "lessons": [
                {"id": "wis-a", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 4},
                {"id": "wis-b", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1b"], "hours": 4},
                {"id": "ned-a", "subject": "Nederlands", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 3},
                {"id": "ned-b", "subject": "Nederlands", "teacher_ids": ["bert"], "class_ids": ["1b"], "hours": 3},
                {"id": "lo", "subject": "LO", "teacher_ids": ["cas"], "class_ids": ["1a", "1b"], "hours": 2, "room_type": "sport", "double_periods": 1},
            ],
        }),
    ))

    # Klassen die niet altijd op school zijn: 1A heeft stage op maandagvoormiddag, 1B
    # gaat dinsdag het 3de en 4de uur zwemmen. Die lesuren zijn geen springuren. 1A komt met de bus: elke dag
    # les van het eerste tot het laatste lesuur waarop ze op school is.
    out.append((
        "stage",
        Problem.model_validate({
            "grid": {"days": ["Ma", "Di"], "periods": ["1", "2", "3", "4", "5", "6"], "lunch_after": 3},
            "teachers": [{"id": "an", "name": "An"}, {"id": "bert", "name": "Bert", "unavailable": [{"day": 1, "period": 0}]}],
            "classes": [
                {"id": "1a", "name": "1A", "size": 10, "unavailable": [{"day": 0, "period": p} for p in range(3)], "full_days": True},
                {"id": "1b", "name": "1B", "size": 8, "unavailable": [{"day": 1, "period": 2}, {"day": 1, "period": 3}]},
            ],
            "rooms": [{"id": "k1", "name": "K1", "type": "klas", "capacity": 12}, {"id": "k2", "name": "K2", "type": "klas", "capacity": 12}],
            "lessons": [
                {"id": "pav-a", "subject": "PAV", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 4},
                {"id": "atelier-a", "subject": "Atelier", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 4, "block_size": 2, "double_periods": 2},
                {"id": "pav-b", "subject": "PAV", "teacher_ids": ["an"], "class_ids": ["1b"], "hours": 4},
                {"id": "atelier-b", "subject": "Atelier", "teacher_ids": ["bert"], "class_ids": ["1b"], "hours": 3},
            ],
        }),
    ))

    # Kleine school met blokuren en een vak dat vaker dan één keer per dag moet.
    out.append((
        "blokuren",
        Problem.model_validate({
            "grid": {"days": ["Ma", "Di", "Wo"], "periods": ["1", "2", "3", "4"], "lunch_after": 1, "closed": [{"day": 2, "period": 3}]},
            "teachers": [
                {"id": "an", "name": "An", "wishes": [{"slot": {"day": 0, "period": 0}, "weight": 3}]},
                {"id": "bert", "name": "Bert", "unavailable": [{"day": 0, "period": 1}, {"day": 1, "period": 0}]},
            ],
            "classes": [{"id": "1a", "name": "1A", "size": 20}, {"id": "1b", "name": "1B", "size": 20}],
            "rooms": [{"id": "k1", "name": "K1", "type": "klas", "capacity": 25}, {"id": "k2", "name": "K2", "type": "klas", "capacity": 25}],
            "lessons": [
                {"id": "wis-a", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 5, "double_periods": 2},
                {"id": "ned-a", "subject": "Nederlands", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 4, "double_periods": 1},
                {"id": "wis-b", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1b"], "hours": 4},
                {"id": "ned-b", "subject": "Nederlands", "teacher_ids": ["bert"], "class_ids": ["1b"], "hours": 3, "double_periods": 1},
            ],
        }),
    ))

    # Twee campussen: klassen op hun eigen campus, een labo dat alleen op Zuid ligt, en
    # leerkrachten die op beide campussen lesgeven. Wisselen kan alleen over de middag.
    out.append((
        "twee campussen",
        Problem.model_validate({
            "grid": {"days": ["Ma", "Di", "Wo"], "periods": ["1", "2", "3", "4", "5", "6"], "lunch_after": 2, "breaks_after": [0, 4]},
            "teachers": [
                # An kan maar anderhalve dag: ze moet op één dag naar de twee campussen.
                {"id": "an", "name": "An", "unavailable": [{"day": 2, "period": p} for p in range(6)] + [{"day": 1, "period": p} for p in (3, 4, 5)]},
                {"id": "bert", "name": "Bert"},
                {"id": "cas", "name": "Cas", "wishes": [{"slot": {"day": 0, "period": 0}, "weight": 2}]},
                {"id": "dirk", "name": "Dirk", "unavailable": [{"day": 0, "period": p} for p in range(6)]},
            ],
            "classes": [
                {"id": "1a", "name": "1A", "size": 20, "campus": "Noord"},
                {"id": "5a", "name": "5A", "size": 18, "campus": "Zuid"},
            ],
            "rooms": [
                {"id": "n1", "name": "N1", "type": "klas", "capacity": 25, "campus": "Noord"},
                {"id": "z1", "name": "Z1", "type": "klas", "capacity": 25, "campus": "Zuid"},
                {"id": "lab", "name": "Labo", "type": "labo", "capacity": 25, "campus": "Zuid"},
            ],
            "lessons": [
                {"id": "wis1", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 4},
                {"id": "wis5", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["5a"], "hours": 4},
                {"id": "ned1", "subject": "Nederlands", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 5},
                {"id": "ned5", "subject": "Nederlands", "teacher_ids": ["bert"], "class_ids": ["5a"], "hours": 4},
                {"id": "nw1", "subject": "Natuurwetenschappen", "teacher_ids": ["cas"], "class_ids": ["1a"], "hours": 2, "room_type": "labo", "double_periods": 1},
                {"id": "nw5", "subject": "Natuurwetenschappen", "teacher_ids": ["cas"], "class_ids": ["5a"], "hours": 3, "room_type": "labo"},
                {"id": "fra1", "subject": "Frans", "teacher_ids": ["dirk"], "class_ids": ["1a"], "hours": 3},
                {"id": "fra5", "subject": "Frans", "teacher_ids": ["dirk"], "class_ids": ["5a"], "hours": 3},
            ],
        }),
    ))

    # Een vak dat drie keer op één dag moet (de leerkracht is er maar anderhalve dag),
    # en een blokuur op een dag met drie lesuren van dat vak: dat telt als twee keer.
    out.append((
        "drie keer op een dag",
        Problem.model_validate({
            "grid": {"days": ["Ma", "Di"], "periods": ["1", "2", "3", "4", "5"], "lunch_after": 2},
            "teachers": [
                {"id": "an", "name": "An", "unavailable": [{"day": 1, "period": p} for p in (1, 2, 3, 4)]},
                {"id": "bert", "name": "Bert", "unavailable": [{"day": 0, "period": p} for p in range(5)]},
                {"id": "cas", "name": "Cas", "unavailable": [{"day": 1, "period": p} for p in range(5)]},
            ],
            "classes": [{"id": "1a", "name": "1A", "size": 20}],
            "rooms": [
                {"id": "k1", "name": "K1", "type": "klas", "capacity": 25},
                {"id": "tech", "name": "Technieklokaal", "type": "techniek", "capacity": 25},
            ],
            "lessons": [
                {"id": "wis", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 4},
                {"id": "tech", "subject": "Techniek", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 3, "room_type": "techniek", "double_periods": 1},
                {"id": "ned", "subject": "Nederlands", "teacher_ids": ["cas"], "class_ids": ["1a"], "hours": 2},
            ],
        }),
    ))

    # Blokken van drie en vier lesuren: twee halve dagen praktijk, technologie drie uur na elkaar
    # met het losse uur op dezelfde dag (Bert komt alleen dinsdag), en Nederlands drie keer op maandag.
    out.append((
        "blokken van drie en vier",
        Problem.model_validate({
            "grid": {"days": ["Ma", "Di", "Wo"], "periods": [str(n) for n in range(1, 9)], "lunch_after": 3, "breaks_after": [1, 5],
                     "closed": [{"day": 2, "period": p} for p in (4, 5, 6, 7)]},
            "teachers": [
                {"id": "an", "name": "An"},
                {"id": "bert", "name": "Bert", "unavailable": [{"day": d, "period": p} for d in (0, 2) for p in range(8)]},
                {"id": "cas", "name": "Cas", "unavailable": [{"day": d, "period": p} for d in (1, 2) for p in range(8)]},
            ],
            "classes": [{"id": "3a", "name": "3A", "size": 16}],
            "rooms": [
                {"id": "k1", "name": "K1", "type": "klas", "capacity": 25},
                {"id": "w1", "name": "Werkplaats 1", "type": "techniek", "capacity": 20},
                {"id": "w2", "name": "Werkplaats 2", "type": "techniek", "capacity": 20},
            ],
            "lessons": [
                {"id": "prak", "subject": "Praktijk", "teacher_ids": ["an"], "class_ids": ["3a"], "hours": 8, "room_type": "techniek", "double_periods": 2, "block_size": 4},
                {"id": "tech", "subject": "Technologie", "teacher_ids": ["bert"], "class_ids": ["3a"], "hours": 4, "double_periods": 1, "block_size": 3},
                {"id": "ned", "subject": "Nederlands", "teacher_ids": ["cas"], "class_ids": ["3a"], "hours": 3},
            ],
        }),
    ))

    # Een hele praktijkdag: twee blokken van vier op dezelfde dag (voormiddag en namiddag), en een vak
    # met twee blokuren op één dag plus een los uur.
    out.append((
        "hele praktijkdag",
        Problem.model_validate({
            "grid": {"days": ["Ma", "Di", "Wo"], "periods": [str(n) for n in range(1, 9)], "lunch_after": 3, "breaks_after": [1, 5]},
            "teachers": [
                {"id": "an", "name": "An", "wishes": [{"slot": {"day": 0, "period": 0}, "weight": 3}]},
                {"id": "bert", "name": "Bert"},
                {"id": "cas", "name": "Cas", "unavailable": [{"day": 2, "period": p} for p in range(8)]},
            ],
            "classes": [{"id": "2vz", "name": "2VZ", "size": 12}],
            "rooms": [
                {"id": "k1", "name": "K1", "type": "klas", "capacity": 25},
                {"id": "vz", "name": "Verzorgingslokaal", "type": "verzorging", "capacity": 14},
            ],
            "lessons": [
                {"id": "verz", "subject": "Verzorging", "teacher_ids": ["an"], "class_ids": ["2vz"], "hours": 8, "room_type": "verzorging",
                 "double_periods": 2, "block_size": 4, "blocks_same_day": True},
                {"id": "huis", "subject": "Huishoudkunde", "teacher_ids": ["bert"], "class_ids": ["2vz"], "hours": 5, "double_periods": 2, "blocks_same_day": True},
                {"id": "ned", "subject": "Nederlands", "teacher_ids": ["cas"], "class_ids": ["2vz"], "hours": 4},
            ],
        }),
    ))

    # Verspringende middagpauze in het 4de of 5de lesuur: elke klas en leerkracht houdt er een vrij, en dat lesuur
    # telt niet als springuur (ook niet voor een klas die het eerste lesuur niet op school is).
    out.append((
        "verspringende middag",
        Problem.model_validate({
            "grid": {"days": ["Ma", "Di"], "periods": [str(n) for n in range(1, 8)], "lunch_window": [3, 4], "breaks_after": [1]},
            "teachers": [
                {"id": "an", "name": "An"},
                {"id": "bert", "name": "Bert", "unavailable": [{"day": d, "period": 2} for d in range(2)]},
                {"id": "cas", "name": "Cas"},
            ],
            "classes": [
                {"id": "1a", "name": "1A", "size": 20},
                {"id": "1b", "name": "1B", "size": 20, "unavailable": [{"day": 0, "period": 0}]},
            ],
            "rooms": [{"id": "k1", "name": "K1", "capacity": 25}, {"id": "k2", "name": "K2", "capacity": 25}],
            "lessons": [
                {"id": "ned-a", "subject": "Nederlands", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 8},
                {"id": "wis-a", "subject": "Wiskunde", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 4},
                {"id": "ned-b", "subject": "Nederlands", "teacher_ids": ["cas"], "class_ids": ["1b"], "hours": 6},
                {"id": "wis-b", "subject": "Wiskunde", "teacher_ids": ["bert"], "class_ids": ["1b"], "hours": 5},
            ],
        }),
    ))

    # Veel springuren voor één leerkracht: An kan alleen het eerste en het laatste lesuur, en elk springuur boven de
    # vier in de week telt extra.
    out.append((
        "veel springuren",
        Problem.model_validate({
            "grid": {"days": ["Ma", "Di", "Wo"], "periods": [str(n) for n in range(1, 7)]},
            "teachers": [
                {"id": "an", "name": "An", "unavailable": [{"day": d, "period": p} for d in range(3) for p in range(1, 5)]},
                {"id": "bert", "name": "Bert"},
                {"id": "cas", "name": "Cas"},
            ],
            "classes": [{"id": "1a", "name": "1A", "size": 20}, {"id": "1b", "name": "1B", "size": 20}],
            "rooms": [{"id": "k1", "name": "K1", "capacity": 25}, {"id": "k2", "name": "K2", "capacity": 25}],
            "lessons": [
                {"id": "fr", "subject": "Frans", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 6},
                {"id": "ned", "subject": "Nederlands", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 12},
                {"id": "wis", "subject": "Wiskunde", "teacher_ids": ["cas"], "class_ids": ["1b"], "hours": 6},
            ],
            "weights": {"teacher_many_gaps": 2, "spread": 0, "spread_heavy": 0},
        }),
    ))

    # Twee leerkrachten die elk maar één lesuur kunnen: de klas krijgt springuren.
    out.append((
        "springuren",
        Problem.model_validate({
            "grid": {"days": ["Ma"], "periods": ["1", "2", "3", "4", "5"]},
            "teachers": [
                {"id": "an", "name": "An", "unavailable": [{"day": 0, "period": p} for p in (0, 2, 3, 4)]},
                {"id": "bert", "name": "Bert", "unavailable": [{"day": 0, "period": p} for p in (0, 1, 2, 3)]},
            ],
            "classes": [{"id": "1a", "name": "1A", "size": 20}],
            "rooms": [{"id": "k1", "name": "K1", "type": "klas", "capacity": 25}],
            "lessons": [
                {"id": "wis", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 1},
                {"id": "ned", "subject": "Nederlands", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 1},
            ],
        }),
    ))

    # Eigen lokalen die botsen (twee klassen met hetzelfde vaste lokaal, een leerkracht
    # met een vaklokaal), een deeltijdse leerkracht die maar twee dagen komt en een leerkracht die
    # drie vrije halve dagen vraagt.
    out.append((
        "eigen lokalen en deeltijds",
        Problem.model_validate({
            "grid": {"days": ["Ma", "Di", "Wo"], "periods": ["1", "2", "3", "4"], "lunch_after": 1},
            "teachers": [
                {"id": "an", "name": "An", "home_room_id": "k2"},
                {"id": "bert", "name": "Bert"},
                {"id": "cas", "name": "Cas", "max_days_per_week": 2},
                {"id": "dirk", "name": "Dirk", "free_half_days": 3},
            ],
            "classes": [
                {"id": "1a", "name": "1A", "size": 20, "home_room_id": "k1"},
                {"id": "1b", "name": "1B", "size": 20, "home_room_id": "k1"},
            ],
            "rooms": [
                {"id": "k1", "name": "K1", "type": "klas", "capacity": 25},
                {"id": "k2", "name": "K2", "type": "klas", "capacity": 25},
                {"id": "k3", "name": "K3", "type": "klas", "capacity": 25},
            ],
            "lessons": [
                {"id": "wis-a", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 4},
                {"id": "ned-a", "subject": "Nederlands", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 4},
                {"id": "fr-a", "subject": "Frans", "teacher_ids": ["cas"], "class_ids": ["1a"], "hours": 3},
                {"id": "wis-b", "subject": "Wiskunde", "teacher_ids": ["dirk"], "class_ids": ["1b"], "hours": 4},
                {"id": "ned-b", "subject": "Nederlands", "teacher_ids": ["bert"], "class_ids": ["1b"], "hours": 4},
                {"id": "fr-b", "subject": "Frans", "teacher_ids": ["cas"], "class_ids": ["1b"], "hours": 3},
            ],
        }),
    ))
    # Vrije halve dagen die niet allemaal kunnen: An vraagt er drie, maar met zes lesuren op
    # vier halve dagen van twee lesuren blijft er hoogstens één over. De klas heeft liever geen
    # les het laatste lesuur, maar met acht lesuren op acht plaatsen gaat dat niet.
    out.append((
        "vrije halve dagen",
        Problem.model_validate({
            "grid": {"days": ["Ma", "Di"], "periods": ["1", "2", "3", "4"], "lunch_after": 1},
            "teachers": [{"id": "an", "name": "An", "free_half_days": 3}, {"id": "bert", "name": "Bert", "free_half_days": 1}],
            "classes": [{"id": "1a", "name": "1A", "size": 20, "wishes": [{"slot": {"day": d, "period": 3}, "weight": 2} for d in (0, 1)]}],
            "rooms": [{"id": "k1", "name": "K1", "type": "klas", "capacity": 25}],
            "lessons": [
                {"id": "wis", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 6},
                {"id": "ned", "subject": "Nederlands", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 2},
            ],
        }),
    ))
    # A- en B-weken: vakken die om de twee weken staan, een leerkracht met wensen en een
    # eigen lokaal, geschiedenis en natuurwetenschappen van 1A op een aparte dag, en te weinig plaats om alle
    # springuren en late starts te vermijden.
    out.append((
        "A- en B-weken",
        Problem.model_validate({
            "grid": {"days": ["Ma", "Di", "Wo"], "periods": ["1", "2", "3", "4"], "lunch_after": 1, "closed": [{"day": 2, "period": 3}]},
            "teachers": [
                {"id": "an", "name": "An", "home_room_id": "k2", "wishes": [{"slot": {"day": 0, "period": 0}, "weight": 2}, {"slot": {"day": 1, "period": 3}, "weight": 4}]},
                {"id": "bert", "name": "Bert", "unavailable": [{"day": 0, "period": 0}, {"day": 0, "period": 1}], "max_periods_per_day": 3, "free_half_days": 2},
                {"id": "cas", "name": "Cas", "max_days_per_week": 2, "unavailable": [{"day": 1, "period": 0}, {"day": 2, "period": 0}]},
            ],
            "classes": [
                {"id": "1a", "name": "1A", "size": 20, "home_room_id": "k1"},
                {"id": "1b", "name": "1B", "size": 20},
            ],
            "rooms": [
                {"id": "k1", "name": "K1", "type": "klas", "capacity": 25},
                {"id": "k2", "name": "K2", "type": "klas", "capacity": 25},
                {"id": "lab", "name": "Labo", "type": "labo", "capacity": 25},
            ],
            "lessons": [
                {"id": "wis-a", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 4},
                {"id": "ned-a", "subject": "Nederlands", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 3},
                {"id": "aard-a", "subject": "Aardrijkskunde", "teacher_ids": ["cas"], "class_ids": ["1a"], "hours": 2, "week": "A"},
                {"id": "gesch-a", "subject": "Geschiedenis", "teacher_ids": ["cas"], "class_ids": ["1a"], "hours": 1, "week": "B", "day_group": "zaakvakken"},
                {"id": "nw-a", "subject": "Natuurwetenschappen", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 2, "room_type": "labo", "week": "B", "double_periods": 1, "day_group": "Zaakvakken"},
                {"id": "wis-b", "subject": "Wiskunde", "teacher_ids": ["an"], "class_ids": ["1b"], "hours": 3},
                {"id": "ned-b", "subject": "Nederlands", "teacher_ids": ["bert"], "class_ids": ["1b"], "hours": 4, "max_per_day": 2},
                {"id": "aard-b", "subject": "Aardrijkskunde", "teacher_ids": ["cas"], "class_ids": ["1b"], "hours": 1, "week": "B"},
                {"id": "nw-b", "subject": "Natuurwetenschappen", "teacher_ids": ["an"], "class_ids": ["1b"], "hours": 2, "room_type": "labo", "week": "A"},
            ],
        }),
    ))

    # Voormiddag en namiddag: LO alleen in de namiddag en nooit meteen na de middag, wiskunde en Nederlands liefst in de
    # voormiddag, maar daar is niet genoeg plaats voor allebei. Bert geeft nooit twee lesuren na elkaar. Nederlands
    # staat nooit op dinsdag.
    out.append((
        "voormiddag en namiddag",
        Problem.model_validate({
            "grid": {"days": ["Ma", "Di"], "periods": ["1", "2", "3", "4"], "lunch_after": 1},
            "teachers": [{"id": "an", "name": "An"}, {"id": "bert", "name": "Bert", "max_consecutive": 1}, {"id": "cas", "name": "Cas", "unavailable": [{"day": 0, "period": 0}]}],
            "classes": [{"id": "1a", "name": "1A", "size": 20}],
            "rooms": [{"id": "k1", "name": "K1", "type": "klas", "capacity": 25}, {"id": "zaal", "name": "Sportzaal", "type": "sport", "capacity": 60}],
            "lessons": [
                {"id": "lo", "subject": "LO", "teacher_ids": ["an"], "class_ids": ["1a"], "hours": 2, "room_type": "sport", "moment": "enkel_namiddag", "not_periods": [2]},
                {"id": "wis", "subject": "Wiskunde", "teacher_ids": ["bert"], "class_ids": ["1a"], "hours": 3, "moment": "voormiddag"},
                {"id": "ned", "subject": "Nederlands", "teacher_ids": ["cas"], "class_ids": ["1a"], "hours": 2, "moment": "voormiddag", "not_days": [1]},
            ],
        }),
    ))

    # Een school die zelf kiest wat zwaarst weegt: springuren voor leerkrachten en wensen tellen
    # zwaar, een klas die later begint weegt licht, een vak twee keer op een dag weegt zwaarder, en een vak
    # staat liefst elke dag op hetzelfde lesuur. 1B begint liefst bij haar klastitularis Bert.
    own = next(problem for name, problem in out if name == "blokuren").model_copy(deep=True)
    own.weights = Weights(class_late_start=3, teacher_gap=10, wish=5, spread=7, lesson_same_period=2, titular_first=4)
    own.classes[1].titular_id = "bert"
    out.append(("eigen gewichten", own))
    return out


def school_of(problem: Problem) -> dict:
    """De gegevens zoals de webapp ze bewaart; gewichten alleen als de school ze zelf koos."""
    school = problem.model_dump(mode="json", exclude={"pins", "previous", "weights", "time_limit_s"})
    weights = problem.weights.model_dump(exclude_defaults=True, exclude={"stability"})
    if weights:
        school["weights"] = weights
    return school


def main() -> None:
    cases = []
    for name, problem in scenarios():
        problem.time_limit_s = 60
        solution = solve(problem)
        # De score komt uit scoring.py (nagerekend op de lessen zelf), dus ook een goed maar niet
        # bewezen beste rooster geeft exacte tellingen om mee te vergelijken.
        assert solution.status in (Status.OPTIMAL, Status.FEASIBLE), (name, solution.status, solution.issues)
        print(f"{name}: {solution.score}")
        cases.append({
            "name": name,
            "school": school_of(problem),
            "placements": [pl.model_dump() for pl in solution.placements],
            "score": solution.score.model_dump(exclude={"changes"}),
        })
    OUT.write_text(json.dumps(cases, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
