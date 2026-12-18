// Stages plakken uit Excel of een CSV: één rij per leerling. Met een kopregel herkent Roostr de kolommen
// aan hun naam; zonder kopregel geldt de volgorde Leerling, Klas, Stageplaats, Gemeente, Van, Tot,
// Stagedagen, Stagebegeleider, Bezoeken, Lesuren per bezoek. Wat niet klopt, wordt per rij gemeld.
import { parseDate } from "./holidays";
import { parseTable, parseWeekdays } from "./import";
import type { SchoolData } from "./school-schema";
import { LABEL_MAX, MAX_LENGTH, MAX_VISITS, PLACE_MAX, TOWN_MAX, type StagePlacement } from "./stages";

type Field = "label" | "klas" | "place" | "town" | "start" | "end" | "days" | "mentor" | "visits" | "length";

export const stageColumns: { field: Field; name: string; synonyms: string[]; help: string }[] = [
  { field: "label", name: "Leerling", synonyms: ["leerling", "initialen", "code", "leerlingcode"], help: "Initialen of een code van de leerling, geen naam." },
  { field: "klas", name: "Klas", synonyms: ["klas", "klasgroep", "groep"], help: "De klas zoals in Roostr, bv. 3VZ." },
  { field: "place", name: "Stageplaats", synonyms: ["stageplaats", "stagebedrijf", "bedrijf", "werkplek", "organisatie", "stageplek"], help: "De naam van het bedrijf of de organisatie." },
  { field: "town", name: "Gemeente", synonyms: ["gemeente", "stad", "locatie", "plaats"], help: "De gemeente (bezoeken in dezelfde gemeente komen na elkaar)." },
  { field: "start", name: "Van", synonyms: ["van", "vanaf", "start", "begin", "startdatum", "begindatum"], help: "Eerste dag van de stage, bv. 11/01/2027." },
  { field: "end", name: "Tot", synonyms: ["tot", "tot en met", "tem", "t.e.m.", "einde", "einddatum"], help: "Laatste dag van de stage, bv. 26/03/2027." },
  { field: "days", name: "Stagedagen", synonyms: ["stagedagen", "dagen", "weekdagen", "dag", "stagedag"], help: "Bv. di en do; leeg is elke lesdag." },
  { field: "mentor", name: "Stagebegeleider", synonyms: ["stagebegeleider", "begeleider", "mentor", "leerkracht"], help: "Naam of code van de stagebegeleider (mag leeg)." },
  { field: "visits", name: "Bezoeken", synonyms: ["bezoeken", "aantal bezoeken", "stagebezoeken"], help: "Hoeveel bezoeken (0 tot 10); leeg is 2." },
  { field: "length", name: "Lesuren per bezoek", synonyms: ["lesuren per bezoek", "lesuren", "duur", "uren per bezoek"], help: "Lesuren per bezoek met de verplaatsing (1 tot 6); leeg is 2." },
];

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

export type StageImport = { placements: StagePlacement[]; errors: string[] };

/** Leest geplakte stages. `newId` maakt een sleutel; `defaults` vult bezoeken en lesuren aan als die kolom ontbreekt. */
export function parseStageRows(
  text: string,
  data: Pick<SchoolData, "classes" | "teachers" | "grid">,
  newId: () => string,
  defaults: { visits: number; length: number } = { visits: 2, length: 2 },
): StageImport {
  const rows = parseTable(text).filter((r) => r.some((c) => c.trim() !== ""));
  if (rows.length === 0) return { placements: [], errors: ["Plak eerst de rijen uit Excel."] };
  const known = new Map(stageColumns.flatMap((c) => c.synonyms.map((s) => [norm(s), c.field] as const)));
  const header = rows[0].map((c) => known.get(norm(c)) ?? null);
  const hasHeader = header.filter(Boolean).length >= 2;
  const columns: (Field | null)[] = hasHeader ? header : stageColumns.map((c) => c.field);
  const body = hasHeader ? rows.slice(1) : rows;
  if (hasHeader && !columns.includes("label")) return { placements: [], errors: ["Er is geen kolom Leerling."] };

  const findClass = (raw: string) => data.classes.find((c) => norm(c.name) === norm(raw));
  const findTeacher = (raw: string) => {
    const key = norm(raw);
    return data.teachers.find((t) => norm(t.name) === key || (t.code && norm(t.code) === key)) ?? data.teachers.filter((t) => norm(t.name).includes(key) && key.length >= 3).at(0);
  };
  const placements: StagePlacement[] = [];
  const errors: string[] = [];
  body.forEach((row, i) => {
    const line = i + (hasHeader ? 2 : 1);
    const cell = (field: Field) => {
      const index = columns.indexOf(field);
      return index >= 0 ? (row[index] ?? "").trim() : "";
    };
    const label = cell("label");
    if (!label) return;
    const problems: string[] = [];
    if (label.length > LABEL_MAX) problems.push(`initialen of een code van hoogstens ${LABEL_MAX} tekens`);
    const klas = findClass(cell("klas"));
    if (!klas) problems.push(cell("klas") ? `klas "${cell("klas")}" bestaat niet` : "geen klas");
    const place = cell("place").slice(0, PLACE_MAX);
    if (!place) problems.push("geen stageplaats");
    const start = parseDate(cell("start"));
    const end = parseDate(cell("end"));
    if (!start) problems.push(cell("start") ? `"${cell("start")}" is geen datum` : "geen begindatum");
    if (!end) problems.push(cell("end") ? `"${cell("end")}" is geen datum` : "geen einddatum");
    if (start && end && end < start) problems.push("de stage eindigt voor ze begint");
    const weekdays = parseWeekdays(cell("days"), data.grid.days);
    if (weekdays === undefined) problems.push(`"${cell("days")}" zijn geen lesdagen`);
    const mentorRaw = cell("mentor");
    const mentor = mentorRaw ? findTeacher(mentorRaw) : undefined;
    if (mentorRaw && !mentor) problems.push(`stagebegeleider "${mentorRaw}" staat niet bij het personeel`);
    const number = (field: Field, fallback: number, min: number, max: number) => {
      const raw = cell(field);
      if (!raw) return fallback;
      const n = Number(raw.replace(",", "."));
      if (!Number.isInteger(n) || n < min || n > max) {
        problems.push(`${stageColumns.find((c) => c.field === field)!.name.toLowerCase()}: ${min} tot ${max}`);
        return fallback;
      }
      return n;
    };
    const visits = number("visits", defaults.visits, 0, MAX_VISITS);
    const length = number("length", defaults.length, 1, MAX_LENGTH);
    if (problems.length > 0) {
      errors.push(`Rij ${line} (${label}): ${problems.join(", ")}.`);
      return;
    }
    placements.push({
      id: newId(),
      label,
      classId: klas!.id,
      place,
      town: cell("town").slice(0, TOWN_MAX),
      start: start!,
      end: end!,
      weekdays: weekdays ?? [],
      mentorId: mentor?.id ?? null,
      visits,
      length: Math.min(length, data.grid.periods.length),
    });
  });
  if (placements.length === 0 && errors.length === 0) errors.push("Er staan geen leerlingen in.");
  return { placements, errors };
}
