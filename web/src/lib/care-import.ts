// Begeleiding plakken uit Excel of een CSV: één rij per leerling en begeleider. Met een kopregel herkent
// Roostr de kolommen aan hun naam; zonder kopregel geldt de volgorde Leerling, Klas, Begeleider, Keer per
// week, Niet missen, Lokaal, Na elkaar, Van, Tot. Een groepje uit meer klassen: de klassen met "en" of een puntkomma ertussen. Vakken die
// de leerling niet mag missen ook met een puntkomma of "en". Wat niet klopt, wordt per rij gemeld.
// Alleen initialen of een code: geen naam en geen diagnose (dat staat ook bij het plakken).
import { LABEL_MAX, MAX_CLASSES, MAX_SESSIONS, subjectsOfClasses, type CareItem } from "./care";
import { parseDate } from "./holidays";
import { parseTable } from "./import";
import type { SchoolData } from "./school-schema";
import { studentKey } from "./students";

type Field = "label" | "klas" | "staff" | "sessions" | "avoid" | "room" | "pair" | "from" | "until";

export const careColumns: { field: Field; name: string; synonyms: string[]; help: string }[] = [
  { field: "label", name: "Leerling", synonyms: ["leerling", "initialen", "code", "leerlingcode", "groepje"], help: "Initialen of een code van de leerling (of een naam voor een groepje), geen naam en geen diagnose." },
  { field: "klas", name: "Klas", synonyms: ["klas", "klassen", "klasgroep", "groep"], help: "De klas zoals in Roostr; een groepje uit meer klassen: 1A en 1B." },
  { field: "staff", name: "Begeleider", synonyms: ["begeleider", "therapeut", "kine", "logo", "zorg", "personeelslid"], help: "Naam of code van de therapeut of begeleider." },
  { field: "sessions", name: "Keer per week", synonyms: ["keer per week", "per week", "uren per week", "aantal", "keer", "uren"], help: "Hoeveel lesuren per week (1 tot 10); leeg is 1." },
  { field: "avoid", name: "Niet missen", synonyms: ["niet missen", "mag niet missen", "vakken niet missen", "niet tijdens"], help: "Vakken die de leerling niet mag missen, bv. Wiskunde en PAV (mag leeg)." },
  { field: "room", name: "Lokaal", synonyms: ["lokaal", "ruimte", "therapielokaal", "waar"], help: "Het lokaal zoals in Roostr, bv. het kinelokaal, of in de klas als de begeleider tijdens de les in de klas komt (mag leeg)." },
  { field: "pair", name: "Na elkaar", synonyms: ["na elkaar", "lesuren na elkaar", "dubbel lesuur", "dubbel uur", "blok"], help: "2 (of ja) als de begeleiding telkens twee lesuren na elkaar duurt, bv. zwemmen; leeg is één lesuur." },
  { field: "from", name: "Van", synonyms: ["van", "vanaf", "start", "begin", "startdatum", "begindatum"], help: "Eerste dag als de begeleiding maar een tijd loopt, bv. 1/02/2027; leeg is het hele schooljaar." },
  { field: "until", name: "Tot", synonyms: ["tot", "tot en met", "tem", "t.e.m.", "einde", "einddatum"], help: "Laatste dag als de begeleiding maar een tijd loopt, bv. 30/06/2027; leeg is het hele schooljaar." },
];

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

/** "1A en 1B", "1A; 1B" of "1A/1B" in losse namen. */
const splitList = (raw: string) =>
  raw
    .split(/;|\/|\s+en\s+|\s*&\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);

export type CareImport = { items: CareItem[]; errors: string[] };

/** Leest geplakte begeleidingen. `newId` maakt een sleutel; wat al in `existing` staat, komt er niet nog eens bij. */
export function parseCareRows(
  text: string,
  data: Pick<SchoolData, "classes" | "teachers" | "lessons" | "rooms">,
  newId: () => string,
  existing: CareItem[] = [],
): CareImport {
  const rows = parseTable(text).filter((r) => r.some((c) => c.trim() !== ""));
  if (rows.length === 0) return { items: [], errors: ["Plak eerst de rijen uit Excel."] };
  const known = new Map(careColumns.flatMap((c) => c.synonyms.map((s) => [norm(s), c.field] as const)));
  const header = rows[0].map((c) => known.get(norm(c)) ?? null);
  const hasHeader = header.filter(Boolean).length >= 2;
  const columns: (Field | null)[] = hasHeader ? header : careColumns.map((c) => c.field);
  const body = hasHeader ? rows.slice(1) : rows;
  if (hasHeader && !columns.includes("label")) return { items: [], errors: ["Er is geen kolom Leerling."] };

  const findClass = (raw: string) => data.classes.find((c) => norm(c.name) === norm(raw));
  const findStaff = (raw: string) => {
    const key = norm(raw);
    return data.teachers.find((t) => norm(t.name) === key || (t.code && norm(t.code) === key)) ?? data.teachers.filter((t) => norm(t.name).includes(key) && key.length >= 3).at(0);
  };
  const items: CareItem[] = [];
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
    const classNames = splitList(cell("klas"));
    const classes = classNames.map(findClass);
    if (classNames.length === 0) problems.push("geen klas");
    classNames.forEach((name, k) => {
      if (!classes[k]) problems.push(`klas "${name}" bestaat niet`);
    });
    if (classNames.length > MAX_CLASSES) problems.push(`hoogstens ${MAX_CLASSES} klassen`);
    const staffRaw = cell("staff");
    const staff = staffRaw ? findStaff(staffRaw) : undefined;
    if (!staffRaw) problems.push("geen begeleider");
    else if (!staff) problems.push(`begeleider "${staffRaw}" staat niet bij het personeel`);
    let sessions = 1;
    const sessionsRaw = cell("sessions");
    if (sessionsRaw) {
      const n = Number(sessionsRaw.replace(",", "."));
      if (!Number.isInteger(n) || n < 1 || n > MAX_SESSIONS) problems.push(`keer per week: 1 tot ${MAX_SESSIONS}`);
      else sessions = n;
    }
    const roomRaw = cell("room");
    const inClass = norm(roomRaw) === "in de klas" || norm(roomRaw) === "klas";
    const room = roomRaw && !inClass ? data.rooms.find((r) => norm(r.name) === norm(roomRaw)) : undefined;
    if (roomRaw && !inClass && !room) problems.push(`lokaal "${roomRaw}" bestaat niet`);
    const pairRaw = norm(cell("pair"));
    const pair = ["2", "ja", "x", "2 lesuren", "twee", "twee lesuren"].includes(pairRaw);
    if (pairRaw && !pair && !["1", "nee", "0"].includes(pairRaw)) problems.push(`na elkaar: 2 of leeg`);
    const fromRaw = cell("from");
    const untilRaw = cell("until");
    const from = fromRaw ? parseDate(fromRaw) : null;
    const until = untilRaw ? parseDate(untilRaw) : null;
    if (fromRaw && !from) problems.push(`van: "${fromRaw}" is geen datum`);
    if (untilRaw && !until) problems.push(`tot: "${untilRaw}" is geen datum`);
    if (from && until && from > until) problems.push("van ligt na tot");
    const classIds = [...new Set(classes.flatMap((c) => (c ? [c.id] : [])))];
    // Vakken zoals ze in de lesopdrachten van die klassen staan; een onbekend vak wordt gemeld.
    const subjects = subjectsOfClasses(data, classIds);
    const avoid: string[] = [];
    for (const raw of splitList(cell("avoid"))) {
      const subject = subjects.find((s) => norm(s) === norm(raw));
      if (subject) avoid.push(subject);
      else if (classIds.length === classes.length) problems.push(`vak "${raw}" staat niet bij de lesopdrachten van die klas`);
    }
    const same = (o: CareItem) => staff && o.staffId === staff.id && studentKey(o.label) === studentKey(label) && o.classIds.length === classIds.length && o.classIds.every((c) => classIds.includes(c));
    if (problems.length === 0 && [...existing, ...items].some(same)) problems.push(`staat er al bij ${staff!.name}`);
    if (problems.length > 0) {
      errors.push(`Rij ${line} (${label}): ${problems.join(", ")}.`);
      return;
    }
    items.push({ id: newId(), staffId: staff!.id, label: label.slice(0, LABEL_MAX), classIds, sessions, avoid: inClass ? [] : [...new Set(avoid)], ...(room ? { roomId: room.id } : {}), ...(inClass ? { inClass } : {}), ...(pair ? { pair } : {}), ...(from ? { from } : {}), ...(until ? { until } : {}) });
  });
  if (items.length === 0 && errors.length === 0) errors.push("Er staan geen leerlingen in.");
  return { items, errors };
}
