// De dagelijkse werking voor de assistent: wie op een dag afwezig is, wat er met de lessen en
// toezichten gebeurt, en welke begeleiding vervalt. Gebaseerd op het gepubliceerde rooster.
import type { ActivityPlan } from "../activities";
import type { CarePlan } from "../care";
import type { DutyPlan } from "../duties";
import { addDays, isoDate, longDate, parseIsoDate } from "../holidays";
import { screenActivities, screenBoard, screenStatusLabels } from "../screen";
import type { SchoolData } from "../school-schema";
import type { StagePlan } from "../stages";
import { absencePartLabels, careOn, dayIndexOf, nextSchoolDay, schoolOpen, type SubstitutionDay, withMoves } from "../substitutions";
import type { Placement } from "../types";

/** "vandaag", "morgen", "overmorgen" of een datum (2027-03-01 of 1/3/2027) als ISO-datum, of null. */
export function resolveDate(input: string | undefined, today: string): string | null {
  const raw = (input ?? "vandaag").trim().toLowerCase();
  const base = parseIsoDate(today);
  if (!base) return null;
  if (raw === "" || raw === "vandaag") return today;
  if (raw === "morgen") return isoDate(addDays(base, 1));
  if (raw === "overmorgen") return isoDate(addDays(base, 2));
  if (parseIsoDate(raw)) return raw;
  const m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}))?$/.exec(raw);
  if (m) {
    const year = m[3] ? Number(m[3]) : base.getUTCFullYear();
    const iso = `${year}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    return parseIsoDate(iso) ? iso : null;
  }
  return null;
}

/** Een korte tekst over één dag, voor de assistent. Zonder opmerkingen bij afwezigheden (die kunnen persoonlijk zijn). */
export function dailySummary(
  data: SchoolData,
  placements: Placement[],
  date: string,
  day: SubstitutionDay,
  duties: DutyPlan | null,
  care: CarePlan | null,
  activities: ActivityPlan | null = null,
  stages: StagePlan | null = null,
): string {
  placements = withMoves(data, placements, date, day.moves);
  const open = dayIndexOf(data.grid, date) !== null && data.grid.periods.some((_, p) => schoolOpen(data, date, p));
  if (!open) return `Op ${longDate(date)} is er geen les. De eerstvolgende lesdag is ${longDate(nextSchoolDay(data, date))}.`;
  const name = (id: string) => data.teachers.find((t) => t.id === id)?.name ?? "?";
  // Een uitstap of sportdag op die dag: in één zin, zodat de assistent weet waarom een klas weg is.
  const outings = screenActivities(data, activities, date).map(
    (a) => `${a.name} (${a.part}${a.classes ? `; mee: ${a.classes}` : ""}${a.companions ? `; begeleiding: ${a.companions}` : ""})`,
  );
  const outingLine = outings.length > 0 ? `Activiteiten: ${outings.join(", ")}.` : null;
  if (day.absences.length === 0) return [`${longDate(date)}: niemand is afwezig gemeld.`.replace(/^./, (c) => c.toUpperCase()), outingLine].filter(Boolean).join("\n");
  const lines = [
    `${longDate(date)}`.replace(/^./, (c) => c.toUpperCase()),
    ...(outingLine ? [outingLine] : []),
    `Afwezig: ${day.absences.map((a) => `${name(a.teacherId)} (${absencePartLabels[a.part ?? "dag"]}${a.self ? ", zelf gemeld" : ""})`).join(", ")}.`,
  ];
  const board = screenBoard(data, placements, date, day, duties);
  const openCount = board.rows.filter((r) => r.status === "open").length;
  if (board.rows.length > 0) {
    lines.push(openCount > 0 ? `Nog te regelen: ${openCount} van ${board.rows.length}.` : "Alles is geregeld.");
    for (const r of board.rows) lines.push(`- ${r.when}: ${r.what}${r.room ? ` in ${r.room}` : ""}, voor ${r.absent}: ${screenStatusLabels[r.status]}${r.who ? ` ${r.who}` : ""}`);
  } else lines.push("Geen lessen of toezichten die daardoor wegvallen.");
  const cancelled = careOn(data, care, date, day.absences, stages).cancelled;
  if (cancelled.length > 0) {
    lines.push(`Begeleiding die vervalt: ${cancelled.length}.`);
    for (const c of cancelled) lines.push(`- ${c.slot.period + 1}de lesuur: begeleiding door ${name(c.item.staffId)} (${c.why})`);
  }
  return lines.join("\n");
}
