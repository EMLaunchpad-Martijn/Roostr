"""Gegevensmodel van een roosterprobleem en de oplossing.

De namen volgen de kernbegrippen uit de brainstorm: leerkrachten, klassen,
lokalen en lesopdrachten die in tijdslots (dag + lesuur) geplaatst worden.
"""

from __future__ import annotations

from enum import Enum
from typing import Literal

from pydantic import BaseModel, Field


class Slot(BaseModel):
    """Eén lesuur in de week: dag-index (0 = maandag) en lesuur-index (0 = 1ste uur)."""

    day: int = Field(ge=0)
    period: int = Field(ge=0)

    def key(self) -> tuple[int, int]:
        return (self.day, self.period)


class Wish(BaseModel):
    """Een zachte wens van een leerkracht of klas: liever geen les in dit slot."""

    slot: Slot
    weight: int = Field(default=1, ge=1, le=10)


class TimeGrid(BaseModel):
    """De dagindeling: welke dagen, welke lesuren, en welke slots dicht zijn."""

    days: list[str] = Field(min_length=1)
    periods: list[str] = Field(min_length=1)
    closed: list[Slot] = Field(
        default_factory=list,
        description="Slots waarin nooit les is, bv. woensdagnamiddag.",
    )
    lunch_after: int | None = Field(
        default=None,
        ge=0,
        description="Na dit lesuur (index) valt de middagpauze. Een blokuur loopt daar nooit over.",
    )
    breaks_after: list[int] = Field(
        default_factory=list,
        description="Na deze lesuren (index) is er een korte pauze.",
    )
    lunch_window: list[int] = Field(
        default_factory=list,
        description=(
            "Verspringende middagpauze: de lesuren (index) waarin de middagpauze kan vallen, bv. het 5de en 6de. "
            "Elke klas en leerkracht houdt elke dag minstens één van die lesuren vrij; dat lesuur telt niet als springuur."
        ),
    )
    campus_switch_in_break: bool = Field(
        default=False,
        description=(
            "Alleen voor scholen met campussen. Van campus wisselen tussen twee lesuren die op "
            "elkaar volgen kan nooit; over de middagpauze kan altijd. Staat dit aan, dan volstaat "
            "ook een korte pauze."
        ),
    )


class Teacher(BaseModel):
    id: str
    name: str
    unavailable: list[Slot] = Field(
        default_factory=list, description="Harde regel: hier kan de leerkracht nooit."
    )
    wishes: list[Wish] = Field(
        default_factory=list, description="Zachte regel: hier liever geen les."
    )
    max_periods_per_day: int | None = Field(default=None, ge=1)
    max_days_per_week: int | None = Field(
        default=None,
        ge=1,
        description="Harde regel: op hoogstens zoveel dagen les (deeltijdse leerkrachten).",
    )
    min_periods_per_day: int | None = Field(
        default=None,
        ge=1,
        description="Harde regel: op een dag met les minstens zoveel lesuren (niet voor één of twee lesuren naar school).",
    )
    max_consecutive: int | None = Field(
        default=None,
        ge=1,
        description=(
            "Harde regel: hoogstens zoveel lesuren na elkaar. De middagpauze onderbreekt; "
            "een korte pauze niet."
        ),
    )
    free_half_days: int | None = Field(
        default=None,
        ge=1,
        le=10,
        description=(
            "Zachte regel: liefst minstens zoveel halve dagen (voormiddag of namiddag) per week zonder les. "
            "Halve dagen waarop de school dicht is, tellen niet mee."
        ),
    )
    home_room_id: str | None = Field(
        default=None,
        description="Zachte regel: het eigen lokaal (vaklokaal) van de leerkracht, als het past bij de les.",
    )


class SchoolClass(BaseModel):
    """Een klas: een basisgroep leerlingen die samen les volgt."""

    id: str
    name: str
    size: int = Field(default=20, ge=0)
    max_periods_per_day: int | None = Field(
        default=None, ge=1, description="Harde regel: max. lesuren per dag voor deze klas."
    )
    home_room_id: str | None = Field(
        default=None,
        description="Zachte regel: het vaste lokaal van de klas, als het past bij de les.",
    )
    unavailable: list[Slot] = Field(
        default_factory=list,
        description="Harde regel: hier is de klas niet op school (stage, zwemmen elders). Telt niet als springuur.",
    )
    wishes: list[Wish] = Field(
        default_factory=list,
        description="Zachte regel: hier liever geen les voor deze klas (bv. niet het laatste lesuur voor de eerste graad).",
    )
    titular_id: str | None = Field(
        default=None,
        description=(
            "De klastitularis (een leerkracht). Zachte regel (Weights.titular_first): elke lesdag begint "
            "liefst met een les van de klastitularis."
        ),
    )
    full_days: bool = Field(
        default=False,
        description=(
            "Harde regel (busvervoer): op elke dag dat de klas op school is, heeft ze les op het eerste en "
            "het laatste lesuur waarop ze op school is. Springuren ertussen mogen (opvang)."
        ),
    )
    campus: str | None = Field(
        default=None,
        description=(
            "De campus waar de klas les heeft. Haar lessen krijgen een lokaal op die campus, "
            "tenzij daar geen passend lokaal is of de les vaste lokalen heeft."
        ),
    )


class Room(BaseModel):
    id: str
    name: str
    type: str = Field(default="klas", description="bv. klas, labo, sport, computer")
    capacity: int = Field(default=30, ge=0)
    campus: str | None = Field(
        default=None,
        description="De campus (vestiging) waar het lokaal ligt. Leeg als de school maar één campus heeft.",
    )
    unavailable: list[Slot] = Field(
        default_factory=list,
        description="Harde regel: elke week op deze lesuren niet beschikbaar (bv. een sporthal die de gemeente dan gebruikt).",
    )


Moment = Literal["voormiddag", "namiddag", "enkel_voormiddag", "enkel_namiddag"]


class Lesson(BaseModel):
    """Een lesopdracht: wie geeft welk vak aan welke klas(sen), hoeveel uur per week."""

    id: str
    subject: str
    # Leeg: de leerkracht is nog niet gekozen. De les krijgt wel een plaats in het rooster.
    teacher_ids: list[str] = Field(default_factory=list)
    class_ids: list[str] = Field(min_length=1)
    hours: int = Field(ge=1)
    room_type: str = "klas"
    room_ids: list[str] | None = Field(
        default=None, description="Optioneel: alleen deze lokalen zijn toegelaten."
    )
    size: int | None = Field(
        default=None,
        ge=0,
        description="Groepsgrootte. Standaard de som van de klassen.",
    )
    max_per_day: int | None = Field(
        default=None, ge=1, description="Harde regel: max. uren van deze les per dag."
    )
    double_periods: int = Field(
        default=0,
        ge=0,
        description=(
            "Aantal blokken: lesuren na elkaar op dezelfde dag in hetzelfde lokaal "
            "(een blokuur is een blok van twee). De overige uren staan los."
        ),
    )
    block_size: int = Field(
        default=2,
        ge=2,
        le=4,
        description="Hoeveel lesuren elk blok telt: 2 (blokuur), 3 of 4.",
    )
    blocks_same_day: bool = Field(
        default=False,
        description=(
            "De blokken staan per twee op dezelfde dag, bv. een hele praktijkdag: een blok in de voormiddag "
            "en een in de namiddag. Vraagt een even aantal blokken; een paar telt als één keer voor de spreiding."
        ),
    )
    cluster: str | None = Field(
        default=None,
        description=(
            "Lessen met dezelfde cluster (bv. keuzevakken Latijn en Grieks uit 3A+3B) "
            "staan altijd tegelijk en tellen samen als één les voor de klassen."
        ),
    )
    moment: Moment | None = Field(
        default=None,
        description=(
            "Deel van de dag: 'voormiddag' of 'namiddag' is een voorkeur (zachte regel), "
            "'enkel_voormiddag' of 'enkel_namiddag' een harde regel. De voormiddag loopt tot "
            "en met het lesuur vóór de middagpauze (grid.lunch_after)."
        ),
    )
    not_periods: list[int] = Field(
        default_factory=list,
        description=(
            "Harde regel: op deze lesuren (index, op elke dag) staat de les nooit, "
            "bv. LO niet meteen na de middagpauze."
        ),
    )
    not_days: list[int] = Field(
        default_factory=list,
        description=(
            "Harde regel: op deze dagen (index) staat de les nooit, bv. zwemmen niet op "
            "maandag omdat het zwembad dan niet vrij is."
        ),
    )
    day_group: str | None = Field(
        default=None,
        description=(
            "Harde regel: lessen van dezelfde klas met dezelfde naam hier (bv. 'sport' bij LO en "
            "zwemmen) staan nooit op dezelfde dag. Hoofdletters tellen niet."
        ),
    )
    week: Literal["A", "B"] | None = Field(
        default=None,
        description=(
            "Alleen in de A-week of alleen in de B-week. Leeg = elke week. Een A-les en "
            "een B-les mogen op hetzelfde lesuur staan, ook met dezelfde klas, leerkracht "
            "of hetzelfde lokaal. `hours` is het aantal uren in een week waarin de les valt."
        ),
    )


class Pin(BaseModel):
    """Een vastgezette les: dit uur van deze lesopdracht staat vast in dit slot."""

    lesson_id: str
    slot: Slot
    room_id: str | None = None


class Weights(BaseModel):
    """Gewichten van de zachte regels (strafpunten per overtreding)."""

    class_gap: int = Field(default=10, ge=0)
    class_late_start: int = Field(default=8, ge=0, description="Per leeg lesuur vóór de eerste les van een klas.")
    teacher_gap: int = Field(default=3, ge=0)
    spread: int = Field(default=2, ge=0)
    spread_heavy: int = Field(
        default=6,
        ge=0,
        description="Bovenop spread: per lesuur dat het derde of een later uur van dezelfde les op één dag is.",
    )
    wish: int = Field(default=1, ge=0)
    home_room: int = Field(
        default=1,
        ge=0,
        description="Per lesuur dat niet in het eigen lokaal van de leerkracht of de klas staat.",
    )
    campus_trip: int = Field(
        default=5,
        ge=0,
        description="Per extra campus waar een leerkracht op één dag les geeft (een verplaatsing).",
    )
    teacher_single_day: int = Field(
        default=4,
        ge=0,
        description="Per dag waarop een leerkracht maar één lesuur heeft (en dus voor één les naar school komt).",
    )
    teacher_many_gaps: int = Field(
        default=0,
        ge=0,
        description=(
            "Bovenop teacher_gap: per springuur boven de vier in een week voor één leerkracht, zodat de springuren "
            "eerlijker over het team verdeeld zijn. Standaard telt dit niet mee."
        ),
    )
    teacher_free_half_day: int = Field(
        default=5,
        ge=0,
        description="Per halve dag zonder les die een leerkracht vroeg en niet krijgt.",
    )
    lesson_next_day: int = Field(
        default=2,
        ge=0,
        description="Per keer dat een les van 2 of 3 lesuren per week op twee dagen na elkaar staat (bv. maandag en dinsdag).",
    )
    lesson_moment: int = Field(
        default=3,
        ge=0,
        description="Per lesuur van een les met een voorkeur voor de voormiddag of de namiddag dat in het andere deel staat.",
    )
    lesson_same_period: int = Field(
        default=0,
        ge=0,
        description=(
            "Per extra lesuur waarop een vak in de week staat: liefst staat een vak elke dag op hetzelfde lesuur "
            "(een voorspelbaar rooster, bv. voor leerlingen met autisme). Standaard telt dit niet mee."
        ),
    )
    titular_first: int = Field(
        default=0,
        ge=0,
        description=(
            "Per lesdag waarop een klas niet begint met een les van haar klastitularis (bv. een onthaalmoment "
            "bij de eigen leerkracht in het buitengewoon onderwijs). Standaard telt dit niet mee."
        ),
    )
    stability: int = Field(
        default=4,
        ge=0,
        description="Per lesuur dat verschuift tegenover het vorige rooster (zie Problem.previous).",
    )


class Placement(BaseModel):
    lesson_id: str
    day: int
    period: int
    room_id: str


class Problem(BaseModel):
    grid: TimeGrid
    teachers: list[Teacher]
    classes: list[SchoolClass]
    rooms: list[Room]
    lessons: list[Lesson]
    pins: list[Pin] = Field(default_factory=list)
    previous: list[Placement] = Field(
        default_factory=list,
        description=(
            "Het vorige rooster. Als het meegegeven wordt, verandert de solver er zo "
            "weinig mogelijk aan (zachte regel met gewicht `stability`)."
        ),
    )
    weights: Weights = Field(default_factory=Weights)
    time_limit_s: float = Field(default=20.0, gt=0, le=600)


class Status(str, Enum):
    OPTIMAL = "optimaal"
    FEASIBLE = "goed"
    INFEASIBLE = "onmogelijk"
    UNKNOWN = "geen_oplossing_gevonden"
    INVALID = "ongeldige_gegevens"


class RuleCheck(BaseModel):
    """Eén regel uit een groep regels die niet samen kunnen."""

    code: str
    message: str
    refs: list[str] = Field(default_factory=list)
    # Bij een vastgezette les: het lesuur waarop ze vaststaat.
    slot: Slot | None = None
    # True: zonder deze ene regel bestaat er een rooster. False: ook dan niet, er botst nog
    # meer. None: niet nagekeken, de rekentijd was op.
    enough: bool | None = None


class Issue(BaseModel):
    """Een melding in gewone taal, met verwijzingen naar de betrokken gegevens."""

    code: str
    message: str
    refs: list[str] = Field(default_factory=list)
    slot: Slot | None = None
    # Alleen bij botsende regels: de regels één voor één.
    rules: list[RuleCheck] = Field(default_factory=list)


class Score(BaseModel):
    penalty: int = 0
    class_gaps: int = 0
    class_late_starts: int = 0
    teacher_gaps: int = 0
    spread: int = 0
    spread_heavy: int = 0
    wishes_broken: int = 0
    room_misses: int = 0
    campus_trips: int = 0
    moment_misses: int = 0
    single_days: int = 0
    free_half_days_missing: int = 0
    many_gaps: int = 0
    next_days: int = 0
    period_changes: int = 0
    titular_misses: int = 0
    changes: int = 0


class Solution(BaseModel):
    status: Status
    placements: list[Placement] = Field(default_factory=list)
    score: Score | None = None
    issues: list[Issue] = Field(default_factory=list)
    wall_time_s: float = 0.0
    # Hoeveel processors de berekening gemiddeld kreeg (processortijd per seconde, alle zoekdraden samen).
    # Op een gratis server met een tiende van een processor is dat ongeveer 0.1: dan helpt langer rekenen.
    # Leeg bij een berekening van minder dan een seconde (te kort om te meten).
    cpu_used: float | None = None
