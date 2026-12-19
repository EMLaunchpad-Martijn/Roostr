// Leerlingen die niet altijd op school zijn, plakken uit Excel: één rij per leerling en dag, met het eerste en
// het laatste lesuur dat de leerling er niet is (leeg = de hele dag). Meer rijen voor dezelfde leerling worden
// één leerling met al die lesuren. Alleen initialen of een code, nooit een reden.
import { LABEL_MAX, MAX_AWAY_SLOTS, type StudentAway } from "./care";
import { parseTable } from "./import";
import type { SchoolData } from "./school-schema";
import { studentKey } from "./students";

type Field = "label" | "klas" | "day" | "from" | "to";

export const awayColumns: { field: Field; name: string; synonyms: string[]; help: string }[] = [
  { field: "label", name: "Leerling", synonyms: ["leerling", "initialen", "code", "leerlingcode"], help: "Initialen of een code van de leerling, geen naam en geen reden." },
  { field: "klas", name: "Klas", synonyms: ["klas", "klasgroep", "groep"], help: "De klas zoals in Roostr." },
  { field: "day", name: "Dag", synonyms: ["dag", "weekdag"], help: "De dag waarop de leerling (een deel van de dag) niet op school is, bv. vrijdag." },
  { field: "from", name: "Van lesuur", synonyms: ["van lesuur", "van", "vanaf", "eerste lesuur", "vanaf lesuur"], help: "Het eerste lesuur dat de leerling er niet is, bv. 7 (leeg: de hele dag)." },
  { field: "to", name: "Tot lesuur", synonyms: ["tot lesuur", "tot", "tot en met", "laatste lesuur", "t.e.m."], help: "Het laatste lesuur dat de leerling er niet is, bv. 8 (leeg: tot het einde van de dag)." },
];

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

export type AwayImport = { away: StudentAway[]; errors: string[] };

/** Leest geplakte rijen; wat al in `existing` staat, krijgt de nieuwe lesuren erbij. */
export function parseAwayRows(text: string, data: Pick<SchoolData, "classes" | "grid">, newId: () => string, existing: StudentAway[] = []): AwayImport {
  const rows = parseTable(text).filter((r) => r.some((c) => c.trim() !== ""));
  if (rows.length === 0) return { away: existing, errors: ["Plak eerst de rijen uit Excel."] };
  const known = new Map(awayColumns.flatMap((c) => c.synonyms.map((s) => [norm(s), c.field] as const)));
  const header = rows[0].map((c) => known.get(norm(c)) ?? null);
  const hasHeader = header.filter(Boolean).length >= 2;
  const columns: (Field | null)[] = hasHeader ? header : awayColumns.map((c) => c.field);
  const body = hasHeader ? rows.slice(1) : rows;
  if (hasHeader && !columns.includes("label")) return { away: existing, errors: ["Er is geen kolom Leerling."] };

  const closed = new Set(data.grid.closed.map((s) => `${s.day}-${s.period}`));
  const periods = data.grid.periods.length;
  const findDay = (raw: string) => {
    const key = norm(raw);
    if (!key) return -1;
    return data.grid.days.findIndex((d) => norm(d) === key || (key.length >= 2 && norm(d).startsWith(key)));
  };
  const away = existing.map((a) => ({ ...a, slots: [...a.slots] }));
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
    const klasRaw = cell("klas");
    const klas = data.classes.find((c) => norm(c.name) === norm(klasRaw));
    if (!klasRaw) problems.push("geen klas");
    else if (!klas) problems.push(`klas "${klasRaw}" bestaat niet`);
    const dayRaw = cell("day");
    const day = findDay(dayRaw);
    if (!dayRaw) problems.push("geen dag");
    else if (day < 0) problems.push(`dag "${dayRaw}" bestaat niet`);
    const number = (raw: string, fallback: number) => {
      if (!raw) return fallback;
      const n = Number(raw.replace(/(ste|de|e)$/i, ""));
      return Number.isInteger(n) && n >= 1 && n <= periods ? n - 1 : null;
    };
    const from = number(cell("from"), 0);
    const to = number(cell("to"), periods - 1);
    if (from === null || to === null) problems.push(`lesuren van 1 tot ${periods}`);
    else if (from > to) problems.push("het eerste lesuur komt na het laatste");
    if (problems.length > 0) {
      errors.push(`Rij ${line} (${label}): ${problems.join(", ")}.`);
      return;
    }
    let entry = away.find((a) => a.classId === klas!.id && studentKey(a.label) === studentKey(label));
    if (!entry) {
      entry = { id: newId(), label: label.slice(0, LABEL_MAX), classId: klas!.id, slots: [] };
      away.push(entry);
    }
    for (let p = from!; p <= to!; p++) {
      if (closed.has(`${day}-${p}`) || entry.slots.some((s) => s.day === day && s.period === p) || entry.slots.length >= MAX_AWAY_SLOTS) continue;
      entry.slots.push({ day, period: p });
    }
    entry.slots.sort((x, y) => x.day - y.day || x.period - y.period);
  });
  if (away.length === existing.length && errors.length === 0 && away.every((a, k) => a.slots.length === existing[k].slots.length)) errors.push("Er staan geen leerlingen in.");
  return { away, errors };
}
