/**
 * Het verzamelrooster: alle leerkrachten (of klassen, of lokalen) onder elkaar op één blad, met per
 * lesuur wat ze hebben. Zo hangt het vaak in de leraarskamer.
 */
import type { SchoolData } from "./school-schema";
import type { Placement } from "./types";
import { teacherCodes } from "./untis-export";

export type OverviewView = "klas" | "leerkracht" | "lokaal";

export type OverviewRow = { id: string; name: string; cells: string[][] };

/** "Wiskunde" → "Wis", "Lichamelijke opvoeding" → "LO": kort genoeg voor een vakje van een centimeter. */
export function subjectShort(subject: string): string {
  const words = subject.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  if (words.length === 1) return words[0].length <= 4 ? words[0] : words[0].slice(0, 3);
  return words
    .filter((w) => w.length > 2 || /^[A-Z]/.test(w))
    .map((w) => w[0].toUpperCase())
    .join("")
    .slice(0, 4);
}

/**
 * Per klas, leerkracht of lokaal een rij met per dag en lesuur een korte tekst:
 * bij een leerkracht de klas(sen), bij een klas het vak en de leerkracht, bij een lokaal de klas en de leerkracht.
 * Staan er (in A- en B-weken) twee lessen op hetzelfde uur, dan komen ze met een schuine streep naast elkaar.
 */
export function overviewRows(school: Pick<SchoolData, "grid" | "lessons" | "teachers" | "classes" | "rooms">, placements: Placement[], view: OverviewView): OverviewRow[] {
  const lessons = new Map(school.lessons.map((l) => [l.id, l]));
  const className = new Map(school.classes.map((c) => [c.id, c.name]));
  const codes = teacherCodes(school.teachers);
  const entities = view === "klas" ? school.classes : view === "leerkracht" ? school.teachers : school.rooms;
  const days = school.grid.days.length;
  const periods = school.grid.periods.length;
  const rows = new Map(entities.map((e) => [e.id, { id: e.id, name: e.name, cells: Array.from({ length: days }, () => Array.from({ length: periods }, () => [] as string[])) }]));
  for (const p of placements) {
    const lesson = lessons.get(p.lesson_id);
    if (!lesson || p.day >= days || p.period >= periods) continue;
    const classes = lesson.class_ids.map((id) => className.get(id) ?? "?").join(", ");
    const targets = view === "klas" ? lesson.class_ids : view === "leerkracht" ? lesson.teacher_ids : [p.room_id];
    const text =
      view === "klas"
        ? [subjectShort(lesson.subject), ...lesson.teacher_ids.map((t) => codes.get(t) ?? "")].filter(Boolean).join(" ")
        : view === "leerkracht"
          ? classes
          : [classes, ...lesson.teacher_ids.map((t) => codes.get(t) ?? "")].filter(Boolean).join(" ");
    for (const id of targets) {
      const cell = rows.get(id)?.cells[p.day][p.period];
      if (cell && !cell.includes(text)) cell.push(text);
    }
  }
  return [...rows.values()].map((r) => ({ ...r, cells: r.cells.map((day) => day.map((cell) => cell.join(" / "))) }));
}
