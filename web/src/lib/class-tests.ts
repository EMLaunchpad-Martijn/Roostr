/**
 * De toetsenkalender: leerkrachten zetten een toets of een taak bij een klas op een dag, zodat een klas niet
 * te veel toetsen op één dag of in één week krijgt. Alleen toetsen tellen voor de grens; taken staan er ter info.
 * Er staan geen gegevens van leerlingen in, alleen klas, vak en een korte titel.
 */
import { addDays, isoDate, parseIsoDate, shortDate } from "./holidays";
import type { SchoolData } from "./school-schema";

export type ClassTestKind = "toets" | "taak";

export const classTestKindLabels: Record<ClassTestKind, string> = { toets: "Toets", taak: "Taak" };

export type ClassTest = {
  id: string;
  date: string;
  period: number | null;
  classIds: string[];
  subject: string;
  kind: ClassTestKind;
  title: string;
  teacherId: string | null;
};

export type ClassTestInput = Omit<ClassTest, "id">;

/** Een toetsvrije periode, beide datums inbegrepen. */
export type TestFreePeriod = { name: string; start: string; end: string };

/** Hoogstens zoveel toetsen per klas per dag en per week (null: geen grens), en de toetsvrije periodes. */
export type TestLimits = { perDay: number | null; perWeek: number | null; freePeriods: TestFreePeriod[] };

export const defaultTestLimits: TestLimits = { perDay: 2, perWeek: null, freePeriods: [] };

export const MAX_FREE_PERIODS = 30;
export const MAX_FREE_PERIOD_NAME = 60;

/** De toetsvrije periode waarin deze dag valt, of null. */
export function freePeriodOn(limits: Pick<TestLimits, "freePeriods">, date: string): TestFreePeriod | null {
  return limits.freePeriods.find((p) => p.start <= date && date <= p.end) ?? null;
}

/** "van 7 juni tot 11 juni" of "op 7 juni". */
export function freePeriodText(period: TestFreePeriod): string {
  return period.start === period.end ? `op ${shortDate(period.start)}` : `van ${shortDate(period.start)} tot ${shortDate(period.end)}`;
}

export const MAX_TEST_TITLE = 80;
export const MAX_TEST_SUBJECT = 60;

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

/** Controleert wat de browser stuurt. */
export function cleanTestInput(data: Pick<SchoolData, "classes" | "grid" | "teachers">, input: unknown): Result<ClassTestInput> {
  const r = (input ?? {}) as Record<string, unknown>;
  const date = typeof r.date === "string" && parseIsoDate(r.date) ? r.date : null;
  if (!date) return { ok: false, error: "Kies een datum." };
  const ids = Array.isArray(r.classIds) ? [...new Set(r.classIds.filter((x): x is string => typeof x === "string"))] : [];
  if (ids.length === 0) return { ok: false, error: "Kies een klas." };
  if (ids.length > 20 || ids.some((id) => !data.classes.some((c) => c.id === id))) return { ok: false, error: "Die klas bestaat niet." };
  const period = r.period === null || r.period === undefined || r.period === "" ? null : Number(r.period);
  if (period !== null && (!Number.isInteger(period) || period < 0 || period >= data.grid.periods.length)) return { ok: false, error: "Dat lesuur bestaat niet." };
  const subject = typeof r.subject === "string" ? r.subject.trim() : "";
  if (!subject) return { ok: false, error: "Vul het vak in." };
  if (subject.length > MAX_TEST_SUBJECT) return { ok: false, error: `Het vak is langer dan ${MAX_TEST_SUBJECT} tekens.` };
  const kind = r.kind === "taak" ? "taak" : r.kind === "toets" ? "toets" : null;
  if (!kind) return { ok: false, error: "Kies toets of taak." };
  const title = typeof r.title === "string" ? r.title.trim() : "";
  if (title.length > MAX_TEST_TITLE) return { ok: false, error: `De titel is langer dan ${MAX_TEST_TITLE} tekens.` };
  const teacherId = typeof r.teacherId === "string" && data.teachers.some((t) => t.id === r.teacherId) ? r.teacherId : null;
  return { ok: true, value: { date, period, classIds: ids, subject, kind, title, teacherId } };
}

/** Controleert de grenzen die een school kiest. */
export function cleanLimits(input: unknown): Result<TestLimits> {
  const r = (input ?? {}) as Record<string, unknown>;
  const one = (v: unknown, max: number): number | null | undefined => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isInteger(n) && n >= 1 && n <= max ? n : undefined;
  };
  const perDay = one(r.perDay, 6);
  const perWeek = one(r.perWeek, 20);
  if (perDay === undefined) return { ok: false, error: "Kies per dag een getal van 1 tot 6, of geen grens." };
  if (perWeek === undefined) return { ok: false, error: "Kies per week een getal van 1 tot 20, of geen grens." };
  const raw = Array.isArray(r.freePeriods) ? r.freePeriods : [];
  if (raw.length > MAX_FREE_PERIODS) return { ok: false, error: `Hoogstens ${MAX_FREE_PERIODS} toetsvrije periodes.` };
  const freePeriods: TestFreePeriod[] = [];
  for (const item of raw) {
    const p = (item ?? {}) as Record<string, unknown>;
    const name = typeof p.name === "string" ? p.name.trim() : "";
    const start = typeof p.start === "string" && parseIsoDate(p.start) ? p.start : null;
    const end = typeof p.end === "string" && p.end !== "" ? (parseIsoDate(p.end) ? p.end : null) : start;
    if (!name) return { ok: false, error: "Geef elke toetsvrije periode een naam." };
    if (name.length > MAX_FREE_PERIOD_NAME) return { ok: false, error: `De naam van een toetsvrije periode is langer dan ${MAX_FREE_PERIOD_NAME} tekens.` };
    if (!start || !end) return { ok: false, error: `Kies de datums van ${name}.` };
    if (end < start) return { ok: false, error: `${name} eindigt voor ze begint.` };
    freePeriods.push({ name, start, end });
  }
  freePeriods.sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
  return { ok: true, value: { perDay, perWeek, freePeriods } };
}

/** De maandag van de week van `date`. */
export function mondayOfIso(date: string): string {
  const d = parseIsoDate(date)!;
  return isoDate(addDays(d, -((d.getUTCDay() + 6) % 7)));
}

/**
 * Wat er misgaat als deze toets erbij komt: per klas een zin, of niets. Taken tellen niet.
 * `existing` zijn de toetsen van die week (en de dag), zonder de toets zelf.
 */
export function limitProblems(data: Pick<SchoolData, "classes">, existing: ClassTest[], input: ClassTestInput, limits: TestLimits): string[] {
  if (input.kind !== "toets") return [];
  const free = freePeriodOn(limits, input.date);
  if (free) return [`${capitalize(freePeriodText(free))} is het toetsvrij (${free.name}). Een taak kan wel.`];
  const week = mondayOfIso(input.date);
  const out: string[] = [];
  for (const classId of input.classIds) {
    const name = data.classes.find((c) => c.id === classId)?.name ?? "?";
    const mine = existing.filter((t) => t.kind === "toets" && t.classIds.includes(classId));
    const sameDay = mine.filter((t) => t.date === input.date).length;
    const sameWeek = mine.filter((t) => mondayOfIso(t.date) === week).length;
    if (limits.perDay !== null && sameDay >= limits.perDay) {
      out.push(`${name} heeft op ${shortDate(input.date)} al ${sameDay} ${sameDay === 1 ? "toets" : "toetsen"} (hoogstens ${limits.perDay} per dag).`);
    } else if (limits.perWeek !== null && sameWeek >= limits.perWeek) {
      out.push(`${name} heeft die week al ${sameWeek} ${sameWeek === 1 ? "toets" : "toetsen"} (hoogstens ${limits.perWeek} per week).`);
    }
  }
  return out;
}

/** De toetsen en taken van een klas op een dag, op volgorde van lesuur (zonder lesuur achteraan). */
export function testsOf<T extends ClassTest>(tests: T[], classId: string, date: string): T[] {
  return tests
    .filter((t) => t.date === date && t.classIds.includes(classId))
    .sort((a, b) => (a.period ?? 99) - (b.period ?? 99) || a.subject.localeCompare(b.subject, "nl"));
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const ord = (n: number) => `${n}${n === 1 || n === 8 || n >= 20 ? "ste" : "de"}`;

/** "Toets Wiskunde: breuken (3de lesuur)" */
export function testText(test: Pick<ClassTest, "kind" | "subject" | "title" | "period">): string {
  return `${classTestKindLabels[test.kind]} ${test.subject}${test.title ? `: ${test.title}` : ""}${test.period !== null ? ` (${ord(test.period + 1)} lesuur)` : ""}`;
}

/** De vakken die een leerkracht aan een klas geeft (of alle vakken van de klas als `teacherId` null is). */
export function subjectsFor(data: Pick<SchoolData, "lessons">, classId: string, teacherId: string | null): string[] {
  const subjects = data.lessons.filter((l) => l.class_ids.includes(classId) && (teacherId === null || l.teacher_ids.includes(teacherId))).map((l) => l.subject);
  return [...new Set(subjects)].sort((a, b) => a.localeCompare(b, "nl"));
}

/** De klassen waaraan een leerkracht lesgeeft. */
export function classesOf(data: Pick<SchoolData, "lessons" | "classes">, teacherId: string): string[] {
  const ids = new Set(data.lessons.filter((l) => l.teacher_ids.includes(teacherId)).flatMap((l) => l.class_ids));
  return data.classes.filter((c) => ids.has(c.id)).map((c) => c.id);
}
