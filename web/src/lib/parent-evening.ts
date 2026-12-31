// Oudercontact: ouders vragen op een strookje welke leerkrachten ze willen spreken. Roostr zet die
// gesprekken op één avond zo na elkaar dat geen leerkracht en geen gezin twee gesprekken tegelijk
// heeft, dat ouders zo weinig mogelijk moeten wachten tussen hun gesprekken en dat wie vroeg of laat
// wil komen dat ook krijgt. Een leerling staat erin met een korte naam of code, niet meer.
import { z } from "zod";
import { clock } from "./councils";
import { longDate } from "./holidays";
import type { SchoolData } from "./school-schema";

export type Preference = "vroeg" | "laat" | null;

/** Een gezin met de leerkrachten die het wil spreken. */
export type Family = { id: string; label: string; classId: string | null; teacherIds: string[]; prefer: Preference };

/** Een gesprek: gezin en leerkracht op plaats `index` van de avond (0 = het eerste gesprek). */
export type Meeting = { familyId: string; teacherId: string; index: number };

export type ParentEvening = {
  name: string;
  date: string;
  start: string;
  end: string;
  // Hoe lang één gesprek duurt, in minuten.
  minutes: number;
  families: Family[];
  meetings: Meeting[];
};

export const MAX_FAMILIES = 600;
export const MAX_LABEL = 40;

export const emptyParentEvening = (): ParentEvening => ({ name: "Oudercontact", date: "", start: "17:00", end: "20:00", minutes: 10, families: [], meetings: [] });

type Data = Pick<SchoolData, "classes" | "lessons" | "teachers">;

const minutesOf = (time: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time);
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const timeOf = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** Hoeveel gesprekken er na elkaar passen. */
export function eveningSlots(e: Pick<ParentEvening, "start" | "end" | "minutes">): number {
  const a = minutesOf(e.start);
  const b = minutesOf(e.end);
  return a === null || b === null || b <= a || e.minutes <= 0 ? 0 : Math.floor((b - a) / e.minutes);
}

/** Begin- en einduur van gesprek `index`. */
export function meetingTime(e: Pick<ParentEvening, "start" | "minutes">, index: number): { start: string; end: string } {
  const a = minutesOf(e.start) ?? 0;
  return { start: timeOf(a + index * e.minutes), end: timeOf(a + (index + 1) * e.minutes) };
}

/** "donderdag 17 december 2026, 17.00 tot 20.00 uur" */
export const eveningLabel = (e: Pick<ParentEvening, "date" | "start" | "end">) =>
  `${e.date ? longDate(e.date) : "datum nog te kiezen"}, ${clock(e.start)} tot ${clock(e.end)} uur`;

/** De leerkrachten van een klas: wie een gezin van die klas meestal wil spreken. */
export function teachersOfClass(data: Data, classId: string): string[] {
  const ids = new Set(data.lessons.filter((l) => l.class_ids.includes(classId)).flatMap((l) => l.teacher_ids));
  const name = new Map(data.teachers.map((t) => [t.id, t.name]));
  return [...ids].filter((id) => name.has(id)).sort((a, b) => name.get(a)!.localeCompare(name.get(b)!, "nl"));
}

// ── Verdelen ────────────────────────────────────────────────────────────────

// Wachten kost per plaats 1; een gesprek buiten het gevraagde deel van de avond kost 2 per plaats ernaast.
const PREFER_WEIGHT = 2;

/** Hoe ver een gesprek buiten het gevraagde deel ligt (vroeg: eerste helft, laat: tweede helft). */
function preferCost(prefer: Preference, index: number, slots: number): number {
  const half = Math.ceil(slots / 2);
  if (prefer === "vroeg") return Math.max(0, index - (half - 1));
  if (prefer === "laat") return Math.max(0, half - index);
  return 0;
}

/** Wat de gesprekken van één gezin kosten: wachten tussen het eerste en het laatste, en de voorkeur. */
export function familyCost(prefer: Preference, indexes: number[], slots: number): number {
  if (indexes.length === 0) return 0;
  const span = Math.max(...indexes) - Math.min(...indexes) + 1 - indexes.length;
  return span + PREFER_WEIGHT * indexes.reduce((n, i) => n + preferCost(prefer, i, slots), 0);
}

export type EveningResult = { meetings: Meeting[]; unplaced: { familyId: string; teacherId: string }[] };

/**
 * Zet de gesprekken op de avond. Eerst de gezinnen met de meeste gesprekken; voor elk gezin probeert
 * Roostr elk beginuur en zet het de leerkrachten daarna telkens op het eerste vrije uur, de drukste
 * leerkracht eerst. Het beginuur dat het minst wachten en de beste voorkeur geeft, wint.
 */
export function planEvening(data: Data, e: ParentEvening): EveningResult {
  const slots = eveningSlots(e);
  const teachers = new Set(data.teachers.map((t) => t.id));
  const busy = new Map<string, Set<number>>(); // leerkracht -> bezette plaatsen
  const load = new Map<string, number>();
  for (const f of e.families) for (const t of f.teacherIds) if (teachers.has(t)) load.set(t, (load.get(t) ?? 0) + 1);
  const meetings: Meeting[] = [];
  const unplaced: { familyId: string; teacherId: string }[] = [];
  const order = [...e.families].sort(
    (a, b) => b.teacherIds.length - a.teacherIds.length || (a.prefer ? 0 : 1) - (b.prefer ? 0 : 1) || a.label.localeCompare(b.label, "nl"),
  );
  for (const f of order) {
    const wanted = [...new Set(f.teacherIds.filter((t) => teachers.has(t)))].sort((a, b) => (load.get(b) ?? 0) - (load.get(a) ?? 0) || a.localeCompare(b));
    if (wanted.length === 0) continue;
    let best: { picks: Map<string, number>; missing: string[]; cost: number } | null = null;
    for (let startAt = 0; startAt < slots; startAt++) {
      const used = new Set<number>();
      const picks = new Map<string, number>();
      const missing: string[] = [];
      for (const t of wanted) {
        const taken = busy.get(t) ?? new Set<number>();
        // Het eerste vrije uur vanaf het beginuur, anders het laatste vrije uur ervoor.
        let pick = -1;
        for (let i = startAt; i < slots && pick < 0; i++) if (!taken.has(i) && !used.has(i)) pick = i;
        for (let i = startAt - 1; i >= 0 && pick < 0; i--) if (!taken.has(i) && !used.has(i)) pick = i;
        if (pick < 0) missing.push(t);
        else {
          picks.set(t, pick);
          used.add(pick);
        }
      }
      const cost = missing.length * 1000 + familyCost(f.prefer, [...picks.values()], slots);
      if (!best || cost < best.cost) best = { picks, missing, cost };
    }
    if (!best) {
      for (const t of wanted) unplaced.push({ familyId: f.id, teacherId: t });
      continue;
    }
    for (const [t, index] of best.picks) {
      meetings.push({ familyId: f.id, teacherId: t, index });
      busy.set(t, (busy.get(t) ?? new Set<number>()).add(index));
    }
    for (const t of best.missing) unplaced.push({ familyId: f.id, teacherId: t });
  }
  meetings.sort((a, b) => a.index - b.index || a.teacherId.localeCompare(b.teacherId));
  return { meetings, unplaced };
}

// ── Nakijken en overzichten ─────────────────────────────────────────────────

export type EveningIssue = { familyIds: string[]; text: string };

/** Wat er niet klopt: twee gesprekken tegelijk voor een leerkracht of een gezin, of een gesprek zonder plaats. */
export function eveningIssues(data: Data, e: ParentEvening): EveningIssue[] {
  const slots = eveningSlots(e);
  const families = new Map(e.families.map((f) => [f.id, f]));
  const teacherName = new Map(data.teachers.map((t) => [t.id, t.name]));
  const issues: EveningIssue[] = [];
  const byTeacher = new Map<string, string>();
  const byFamily = new Map<string, string>();
  for (const m of e.meetings) {
    const f = families.get(m.familyId);
    if (!f) continue;
    const when = `om ${clock(meetingTime(e, m.index).start)} uur`;
    if (m.index >= slots) {
      issues.push({ familyIds: [f.id], text: `Het gesprek van ${f.label} met ${teacherName.get(m.teacherId)} valt na het einde van de avond.` });
      continue;
    }
    const tk = `${m.teacherId}#${m.index}`;
    const other = byTeacher.get(tk);
    if (other) issues.push({ familyIds: [other, f.id], text: `${teacherName.get(m.teacherId)} heeft ${when} twee gesprekken (${families.get(other)?.label} en ${f.label})` });
    else byTeacher.set(tk, f.id);
    const fk = `${f.id}#${m.index}`;
    if (byFamily.has(fk)) issues.push({ familyIds: [f.id], text: `${f.label} heeft ${when} twee gesprekken tegelijk.` });
    else byFamily.set(fk, m.teacherId);
  }
  if (e.meetings.length > 0) {
    const missing = e.families.flatMap((f) =>
      f.teacherIds.filter((t) => teacherName.has(t) && !e.meetings.some((m) => m.familyId === f.id && m.teacherId === t)).map((t) => `${f.label} met ${teacherName.get(t)}`),
    );
    if (missing.length > 0) issues.push({ familyIds: [], text: `Nog geen plaats voor ${missing.length === 1 ? "het gesprek" : `${missing.length} gesprekken`}: ${missing.slice(0, 8).join(", ")}${missing.length > 8 ? " …" : ""}.` });
  }
  return issues;
}

/** De gesprekken van een gezin, in volgorde, met hoe vaak het moet wachten. */
export function familySchedule(e: ParentEvening, familyId: string): { meetings: { teacherId: string; start: string; end: string }[]; waiting: number } {
  const mine = e.meetings.filter((m) => m.familyId === familyId).sort((a, b) => a.index - b.index);
  const indexes = mine.map((m) => m.index);
  return {
    meetings: mine.map((m) => ({ teacherId: m.teacherId, ...meetingTime(e, m.index) })),
    waiting: indexes.length ? Math.max(...indexes) - Math.min(...indexes) + 1 - indexes.length : 0,
  };
}

/** De gesprekken van een leerkracht, in volgorde. */
export function teacherSchedule(e: ParentEvening, teacherId: string): { familyId: string; start: string; end: string }[] {
  return e.meetings
    .filter((m) => m.teacherId === teacherId)
    .sort((a, b) => a.index - b.index)
    .map((m) => ({ familyId: m.familyId, ...meetingTime(e, m.index) }));
}

/** Samen: hoeveel gesprekken, hoeveel keer een gezin wacht, en hoeveel gezinnen hun voorkeur niet kregen. */
export function eveningTotals(e: ParentEvening): { meetings: number; waiting: number; notPreferred: number } {
  const slots = eveningSlots(e);
  let waiting = 0;
  let notPreferred = 0;
  for (const f of e.families) {
    const indexes = e.meetings.filter((m) => m.familyId === f.id).map((m) => m.index);
    if (indexes.length === 0) continue;
    waiting += Math.max(...indexes) - Math.min(...indexes) + 1 - indexes.length;
    if (indexes.some((i) => preferCost(f.prefer, i, slots) > 0)) notPreferred++;
  }
  return { meetings: e.meetings.length, waiting, notPreferred };
}

// ── Inlezen uit Excel ───────────────────────────────────────────────────────

/**
 * Leest geplakte rijen: leerling, klas, leerkrachten (met komma's) en eventueel de voorkeur
 * ("vroeg", "laat"). Een koprij wordt overgeslagen. Onbekende namen staan in `problems`.
 */
export function parseFamilies(data: Data, text: string): { families: Omit<Family, "id">[]; problems: string[] } {
  const classByName = new Map(data.classes.map((c) => [c.name.trim().toLowerCase(), c.id]));
  const teacherByName = new Map<string, string>();
  for (const t of data.teachers) {
    teacherByName.set(t.name.trim().toLowerCase(), t.id);
    // "Mevr. Peeters" is ook te vinden als "Peeters".
    const last = t.name.replace(/^(mevr|dhr|mr|mevrouw|meneer|juf|meester)\.?\s+/i, "").trim().toLowerCase();
    if (!teacherByName.has(last)) teacherByName.set(last, t.id);
  }
  const families: Omit<Family, "id">[] = [];
  const problems: string[] = [];
  text
    .split(/\r?\n/)
    .map((line) => line.split(line.includes("\t") ? "\t" : ";").map((c) => c.trim()))
    .forEach((cells, row) => {
      if (cells.every((c) => !c)) return;
      if (row === 0 && /^(leerling|naam|kind|gezin)/i.test(cells[0])) return;
      const [label, className = "", teacherText = "", preferText = ""] = cells;
      if (!label) return problems.push(`Rij ${row + 1}: geen leerling.`);
      const classId = className ? (classByName.get(className.toLowerCase()) ?? null) : null;
      if (className && !classId) problems.push(`Rij ${row + 1}: klas "${className}" bestaat niet.`);
      const teacherIds: string[] = [];
      for (const part of teacherText.split(/\s*[,+/]\s*|\s+en\s+/).filter(Boolean)) {
        const id = teacherByName.get(part.toLowerCase());
        if (id) teacherIds.push(id);
        else problems.push(`Rij ${row + 1}: leerkracht "${part}" bestaat niet.`);
      }
      const prefer = /^vroeg/i.test(preferText) ? "vroeg" : /^laat/i.test(preferText) ? "laat" : null;
      families.push({ label: label.slice(0, MAX_LABEL), classId, teacherIds: [...new Set(teacherIds)], prefer });
    });
  return { families, problems };
}

// ── Bewaren ─────────────────────────────────────────────────────────────────

const time = z.string().regex(/^\d{2}:\d{2}$/).refine((t) => minutesOf(t) !== null, "Geen geldig uur.");

const schema = z
  .object({
    name: z.string().trim().max(80),
    date: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]),
    start: time,
    end: time,
    minutes: z.number().int().min(5).max(60),
    families: z
      .array(
        z.object({
          id: z.string().min(1).max(40),
          label: z.string().trim().min(1, "Elk gezin heeft een naam of code nodig.").max(MAX_LABEL),
          classId: z.string().nullable(),
          teacherIds: z.array(z.string()).max(40),
          prefer: z.enum(["vroeg", "laat"]).nullable(),
        }),
      )
      .max(MAX_FAMILIES),
    meetings: z.array(z.object({ familyId: z.string(), teacherId: z.string(), index: z.number().int().min(0).max(500) })).max(5000),
  })
  .refine((e) => e.start < e.end, "De avond eindigt niet vóór ze begint.");

/** Kijkt een oudercontact na voor het bewaard wordt; wat niet meer bestaat (een klas, een leerkracht) valt weg. */
export function cleanParentEvening(data: Data, input: unknown): { ok: true; value: ParentEvening } | { ok: false; error: string } {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Het oudercontact is niet geldig." };
  const e = parsed.data;
  if (new Set(e.families.map((f) => f.id)).size !== e.families.length) return { ok: false, error: "Twee gezinnen hebben dezelfde sleutel." };
  const classes = new Set(data.classes.map((c) => c.id));
  const teachers = new Set(data.teachers.map((t) => t.id));
  const families = e.families.map((f) => ({
    ...f,
    classId: f.classId && classes.has(f.classId) ? f.classId : null,
    teacherIds: [...new Set(f.teacherIds.filter((t) => teachers.has(t)))],
  }));
  const wants = new Set(families.flatMap((f) => f.teacherIds.map((t) => `${f.id}#${t}`)));
  const slots = eveningSlots(e);
  const seen = new Set<string>();
  const meetings = e.meetings.filter((m) => {
    const k = `${m.familyId}#${m.teacherId}`;
    if (!wants.has(k) || seen.has(k) || m.index >= slots) return false;
    seen.add(k);
    return true;
  });
  return { ok: true, value: { ...e, name: e.name || "Oudercontact", families, meetings } };
}

/** Alleen wat één leerkracht mag zien: de eigen gesprekken en de gezinnen die die leerkracht willen spreken. */
export function onlyTeacher(e: ParentEvening, teacherId: string | null): ParentEvening {
  if (!teacherId) return { ...e, families: [], meetings: [] };
  const families = e.families.filter((f) => f.teacherIds.includes(teacherId)).map((f) => ({ ...f, teacherIds: [teacherId] }));
  return { ...e, families, meetings: e.meetings.filter((m) => m.teacherId === teacherId) };
}

/** Na een verwijderde klas of leerkracht: alleen wat nog bestaat. */
export function pruneParentEvening(data: Data, e: ParentEvening): ParentEvening {
  const result = cleanParentEvening(data, e);
  return result.ok ? result.value : emptyParentEvening();
}
