// Stages: een leerling loopt stage bij een bedrijf of organisatie (bv. OV3 in het buitengewoon secundair,
// een zevende jaar of duaal leren), op vaste weekdagen tussen twee datums. Een stagebegeleider gaat
// een paar keer op bezoek. Roostr zoekt daarvoor dagen waarop de begeleider lang genoeg vrij is
// (geen les, geen activiteit), spreidt de bezoeken over de stage en zet bezoeken in dezelfde gemeente
// op dezelfde dag na elkaar. Een leerling staat hier alleen met initialen of een code; van de
// stageplaats alleen de naam en de gemeente, geen adres en geen contactpersoon.
import { z } from "zod";
import { companionsOn, type ActivityPlan } from "./activities";
import { scheduleOn, type ScheduleStatus } from "./approval";
import { addDays, isoDate, longDate, parseIsoDate, partOfPeriod, weekdayNames } from "./holidays";
import { ordinal } from "./lesson-table";
import type { SchoolData } from "./school-schema";
import { absentAt, dayIndexOf, lessonsOn, schoolOpen, type Absence } from "./substitutions";
import type { Placement } from "./types";
import { studentKey } from "./students";

export type StagePlacement = {
  id: string;
  // Initialen of een code, nooit een volledige naam.
  label: string;
  classId: string;
  // Naam van het bedrijf of de organisatie, en de gemeente (om bezoeken te combineren).
  place: string;
  town: string;
  start: string;
  end: string;
  // Weekdagen van de stage (0 = maandag). Leeg: elke lesdag.
  weekdays: number[];
  // De stagebegeleider (een personeelslid), of null als die nog niet gekozen is.
  mentorId: string | null;
  // Hoeveel bezoeken tijdens de stage, en hoeveel lesuren één bezoek duurt (met de verplaatsing).
  visits: number;
  length: number;
};

export type StageVisit = { id: string; placementId: string; date: string; from: number; to: number; teacherId: string };

export type StagePlan = { placements: StagePlacement[]; visits: StageVisit[] };

export const emptyStagePlan = (): StagePlan => ({ placements: [], visits: [] });

export const MAX_PLACEMENTS = 300;
export const MAX_VISITS = 10;
export const MAX_LENGTH = 6;
export const LABEL_MAX = 40;
export const PLACE_MAX = 80;
export const TOWN_MAX = 40;
// Hoogstens een schooljaar: een stage van langer dan een jaar is een vergissing in een datum.
export const MAX_STAGE_DAYS = 366;

/** Een schema met de rooster-versies zoals de pagina ze doorgeeft: gepubliceerd en gepland. */
export type ScheduleLike = { status: ScheduleStatus; validFrom?: string | null; placements: Placement[] };

/** Wie afwezig gemeld is, per datum (alleen wie en welk dagdeel: geen opmerkingen). */
export type AbsencesByDate = Record<string, Pick<Absence, "teacherId" | "part">[]>;

export type StageInput = { schedules: ScheduleLike[]; activities?: ActivityPlan | null; absences?: AbsencesByDate };

export type VisitOption = { date: string; from: number; to: number; score: number; reasons: string[] };

const norm = (s: string) => s.trim().toLowerCase();

/** "3de en 4de lesuur" of "3de lesuur". */
export function visitHours(v: Pick<StageVisit, "from" | "to">): string {
  return v.from === v.to ? `${ordinal(String(v.from + 1))} lesuur` : `${ordinal(String(v.from + 1))} tot ${ordinal(String(v.to + 1))} lesuur`;
}

/** "elke dinsdag en donderdag" of "elke lesdag". */
export function stageDaysLabel(p: Pick<StagePlacement, "weekdays">): string {
  if (p.weekdays.length === 0) return "elke lesdag";
  const names = [...p.weekdays].sort().map((d) => weekdayNames[d]);
  return `elke ${names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} en ${names.at(-1)}`}`;
}

/** "van 11 januari tot 26 maart 2027, elke dinsdag". */
export function stageWhen(p: Pick<StagePlacement, "start" | "end" | "weekdays">): string {
  return `van ${longDate(p.start)} tot en met ${longDate(p.end)}, ${stageDaysLabel(p)}`;
}

/** Dezelfde leerling: dezelfde initialen (hoofdletters tellen niet) in een van deze klassen. */
const sameStudentAs = (p: Pick<StagePlacement, "label" | "classId">, label: string, classIds: string[]) => studentKey(p.label) === studentKey(label) && classIds.includes(p.classId);

/** De stage waarop deze leerling op deze datum is (een stagedag tussen begin en einde), of null. */
export function onStage(data: Pick<SchoolData, "grid">, plan: StagePlan | null, label: string, classIds: string[], date: string): StagePlacement | null {
  if (!plan) return null;
  const day = dayIndexOf(data.grid, date);
  if (day === null) return null;
  return (
    plan.placements.find((p) => sameStudentAs(p, label, classIds) && p.start <= date && date <= p.end && (p.weekdays.length === 0 || p.weekdays.includes(day))) ?? null
  );
}

/**
 * De stages van deze leerling die nog niet voorbij zijn (een stage die nog moet beginnen telt mee), en per
 * weekdag de eerste daarvan. Voor het weekrooster van de leerling en de vaste uren van de begeleiding.
 */
export function studentStages(data: Pick<SchoolData, "grid">, plan: StagePlan | null, label: string, classIds: string[], today: string) {
  const own = (plan?.placements ?? [])
    .filter((p) => sameStudentAs(p, label, classIds) && p.end >= today)
    .sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
  const byDay = new Map<number, StagePlacement>();
  for (const p of own) {
    const days = p.weekdays.length ? p.weekdays : data.grid.days.map((_, d) => d);
    for (const d of days) if (!byDay.has(d)) byDay.set(d, p);
  }
  return { own, byDay };
}

/** De dagen van de stage waarop er school is (een bezoek tijdens een vakantie plant Roostr niet). */
export function stageDates(data: Pick<SchoolData, "grid">, p: Pick<StagePlacement, "start" | "end" | "weekdays">): string[] {
  const start = parseIsoDate(p.start);
  const end = parseIsoDate(p.end);
  if (!start || !end || end < start) return [];
  const out: string[] = [];
  for (let d = start, n = 0; d <= end && n <= MAX_STAGE_DAYS; d = addDays(d, 1), n++) {
    const date = isoDate(d);
    const day = dayIndexOf(data.grid, date);
    if (day === null) continue;
    if (p.weekdays.length > 0 && !p.weekdays.includes(day)) continue;
    if (!data.grid.periods.some((_, period) => schoolOpen(data, date, period))) continue;
    out.push(date);
  }
  return out;
}

/**
 * Waarom een personeelslid op deze datum en dit lesuur niet weg kan, of null als het kan: een eigen les
 * (die niet wegvalt), niet beschikbaar, of een activiteit die het begeleidt.
 */
function busyReason(data: SchoolData, input: StageInput, teacherId: string, date: string, period: number, cache: Map<string, Set<number>>): string | null {
  const teacher = data.teachers.find((t) => t.id === teacherId);
  if (!teacher) return "De stagebegeleider bestaat niet meer.";
  const day = dayIndexOf(data.grid, date);
  if (day === null || period < 0 || period >= data.grid.periods.length) return "Dat lesuur bestaat niet.";
  if (teacher.unavailable.some((s) => s.day === day && s.period === period)) return `${teacher.name} is dan niet beschikbaar.`;
  if (absentAt(data.grid, input.absences?.[date] ?? [], teacherId, period)) return `${teacher.name} is die dag afwezig gemeld.`;
  const key = `${teacherId}@${date}`;
  let busy = cache.get(key);
  if (!busy) {
    busy = new Set<number>();
    const schedule = scheduleOn(input.schedules, date);
    if (schedule) for (const { lesson, placement } of lessonsOn(data, schedule.placements, date)) if (lesson.teacher_ids.includes(teacherId)) busy.add(placement.period);
    cache.set(key, busy);
  }
  if (busy.has(period)) return `${teacher.name} geeft dan les.`;
  const companion = companionsOn(input.activities ?? null, date).find((c) => c.teacherId === teacherId);
  if (companion && (!companion.part || companion.part === partOfPeriod(data.grid, period))) return `${teacher.name} begeleidt dan een activiteit.`;
  return null;
}

/** Wat er niet klopt aan een bezoek, of null. `others` zijn de andere bezoeken (zonder dit bezoek). */
function visitProblem(data: SchoolData, input: StageInput, plan: StagePlan, visit: StageVisit, others: StageVisit[], cache: Map<string, Set<number>>): string | null {
  const placement = plan.placements.find((p) => p.id === visit.placementId);
  if (!placement) return "De stage bestaat niet meer.";
  if (visit.from > visit.to || visit.from < 0 || visit.to >= data.grid.periods.length) return "Die lesuren bestaan niet.";
  if (!stageDates(data, placement).includes(visit.date)) return `${placement.label} is dan niet op stage (of er is geen school).`;
  for (let p = visit.from; p <= visit.to; p++) {
    if (!schoolOpen(data, visit.date, p)) return "De school is dan dicht.";
    const why = busyReason(data, input, visit.teacherId, visit.date, p, cache);
    if (why) return why;
  }
  for (const o of others) {
    if (o.date !== visit.date || o.teacherId !== visit.teacherId) continue;
    if (o.from <= visit.to && visit.from <= o.to) {
      const other = plan.placements.find((p) => p.id === o.placementId);
      return `Dan is er al een bezoek${other ? ` bij ${other.place}` : ""}.`;
    }
  }
  return null;
}

/** Bezoeken die niet meer kunnen (met de reden), en stages met te weinig bezoeken. */
export function stageIssues(data: SchoolData, input: StageInput, plan: StagePlan) {
  const cache = new Map<string, Set<number>>();
  const visits = new Map<string, string>();
  for (const v of plan.visits) {
    const why = visitProblem(data, input, plan, v, plan.visits.filter((o) => o !== v), cache);
    if (why) visits.set(v.id, why);
  }
  const short = new Map<string, number>();
  for (const p of plan.placements) {
    const have = plan.visits.filter((v) => v.placementId === p.id && !visits.has(v.id)).length;
    if (have < p.visits) short.set(p.id, p.visits - have);
  }
  return { visits, short };
}

/**
 * De mogelijke bezoeken voor een stage, de beste eerst: een aaneengesloten blok van `length` lesuren
 * waarin de begeleider vrij is, op een dag van de stage vanaf `today`. Beter als er die dag al een
 * bezoek in dezelfde gemeente is (aansluitend), als het blok aan het begin of einde van de schooldag
 * van de begeleider ligt, en als er die week nog geen bezoek bij deze leerling is.
 */
export function visitOptions(data: SchoolData, input: StageInput, plan: StagePlan, placementId: string, today: string, cache = new Map<string, Set<number>>()): VisitOption[] {
  const placement = plan.placements.find((p) => p.id === placementId);
  if (!placement?.mentorId) return [];
  const teacherId = placement.mentorId;
  const length = Math.max(1, Math.min(placement.length, data.grid.periods.length));
  const mine = plan.visits.filter((v) => v.placementId === placementId);
  const out: VisitOption[] = [];
  for (const date of stageDates(data, placement)) {
    if (date < today) continue;
    const free = data.grid.periods.map((_, p) => schoolOpen(data, date, p) && !busyReason(data, input, teacherId, date, p, cache));
    const sameDay = plan.visits.filter((v) => v.date === date && v.teacherId === teacherId && v.placementId !== placementId);
    const taken = (p: number) => sameDay.some((v) => v.from <= p && p <= v.to);
    // De lessen van de begeleider die dag (busyReason vulde de cache al): het blok voor de eerste of na de laatste les?
    const teaching = [...(cache.get(`${teacherId}@${date}`) ?? [])];
    const firstBusy = teaching.length ? Math.min(...teaching) : -1;
    const lastBusy = teaching.length ? Math.max(...teaching) : -1;
    for (let from = 0; from + length <= free.length; from++) {
      const to = from + length - 1;
      let ok = true;
      for (let p = from; p <= to; p++) if (!free[p] || taken(p)) ok = false;
      if (!ok) continue;
      let score = 0;
      const reasons: string[] = [];
      const nearby = sameDay.filter((v) => norm(plan.placements.find((p) => p.id === v.placementId)?.town ?? "") === norm(placement.town) && norm(placement.town) !== "");
      if (nearby.length > 0) {
        const adjacent = nearby.some((v) => v.to + 1 === from || to + 1 === v.from);
        score += adjacent ? 4 : 2;
        reasons.push(adjacent ? `sluit aan bij een bezoek in ${placement.town}` : `al een bezoek in ${placement.town} die dag`);
      } else if (sameDay.length > 0) {
        score -= 1;
        reasons.push("al een bezoek elders die dag");
      }
      // Een blok aan het begin of het einde van de dag: de begeleider vertrekt van thuis of gaat daarna naar huis.
      if (firstBusy === -1 || to < firstBusy || from > lastBusy) {
        score += 1;
        reasons.push(firstBusy === -1 ? "geen les die dag" : to < firstBusy ? "voor de eerste les" : "na de laatste les");
      }
      const monday = isoDate(addDays(parseIsoDate(date)!, -((parseIsoDate(date)!.getUTCDay() + 6) % 7)));
      const sunday = isoDate(addDays(parseIsoDate(monday)!, 6));
      if (mine.some((v) => v.date >= monday && v.date <= sunday)) {
        score -= 5;
        reasons.push("al een bezoek die week");
      }
      out.push({ date, from, to, score, reasons });
    }
  }
  return out.sort((a, b) => b.score - a.score || a.date.localeCompare(b.date) || a.from - b.from);
}

/**
 * Vult elke stage aan tot haar aantal bezoeken, verspreid: de stagedagen vanaf vandaag worden in zoveel
 * stukken verdeeld als er bezoeken ontbreken, en in elk stuk zonder bezoek komt het beste moment.
 * Bezoeken die al staan en nog kunnen, blijven staan; bezoeken die niet meer kunnen, vallen weg.
 */
export function planVisits(data: SchoolData, input: StageInput, plan: StagePlan, today: string, newId: () => string): StagePlan {
  const { visits: bad } = stageIssues(data, input, plan);
  let next: StagePlan = { ...plan, visits: plan.visits.filter((v) => !bad.has(v.id)) };
  const cache = new Map<string, Set<number>>();
  // De stages met de minste stagedagen eerst: die hebben de minste keuze.
  const order = [...plan.placements]
    .filter((p) => p.mentorId)
    .map((p) => ({ p, dates: stageDates(data, p).filter((d) => d >= today) }))
    .sort((a, b) => a.dates.length - b.dates.length || a.p.label.localeCompare(b.p.label, "nl"));
  for (const { p, dates } of order) {
    const have = next.visits.filter((v) => v.placementId === p.id);
    const wanted = p.visits - have.length;
    if (wanted <= 0 || dates.length === 0) continue;
    // Stukken van de resterende stage, zonder de stukken waarin al een bezoek staat.
    const parts = Math.min(p.visits, dates.length);
    const size = dates.length / parts;
    const chunks = Array.from({ length: parts }, (_, i) => dates.slice(Math.round(i * size), Math.round((i + 1) * size)));
    let added = 0;
    for (const chunk of chunks) {
      if (added >= wanted) break;
      if (have.some((v) => chunk.includes(v.date))) continue;
      const options = visitOptions(data, input, next, p.id, today, cache).filter((o) => chunk.includes(o.date));
      if (options.length === 0) continue;
      const o = options[0];
      next = { ...next, visits: [...next.visits, { id: newId(), placementId: p.id, date: o.date, from: o.from, to: o.to, teacherId: p.mentorId! }] };
      added++;
    }
    // Niet genoeg in de eigen stukken (alles bezet): dan het beste moment ergens anders.
    while (added < wanted) {
      const options = visitOptions(data, input, next, p.id, today, cache).filter((o) => !next.visits.some((v) => v.placementId === p.id && v.date === o.date));
      if (options.length === 0) break;
      const o = options[0];
      next = { ...next, visits: [...next.visits, { id: newId(), placementId: p.id, date: o.date, from: o.from, to: o.to, teacherId: p.mentorId! }] };
      added++;
    }
  }
  return next;
}

/** De bezoeken op een datum, van één personeelslid of van iedereen, in de volgorde van de dag. */
export function visitsOn(plan: StagePlan | null, date: string, teacherId?: string): { visit: StageVisit; placement: StagePlacement }[] {
  if (!plan) return [];
  const placements = new Map(plan.placements.map((p) => [p.id, p]));
  return plan.visits
    .filter((v) => v.date === date && (!teacherId || v.teacherId === teacherId) && placements.has(v.placementId))
    .map((visit) => ({ visit, placement: placements.get(visit.placementId)! }))
    .sort((a, b) => a.visit.from - b.visit.from);
}

/** Wie op een datum op stagebezoek is, als "personeelslid@lesuur": zo krijgen ze geen vervanging of ruil voorgesteld. */
export function visitBusy(plan: StagePlan | null, date: string): Set<string> {
  const busy = new Set<string>();
  for (const v of plan?.visits ?? []) if (v.date === date) for (let p = v.from; p <= v.to; p++) busy.add(`${v.teacherId}@${p}`);
  return busy;
}

/** De stagebezoeken op een datum van wie (een deel van het bezoek) afwezig gemeld is: die moeten verzet worden. */
export function absentVisits(data: Pick<SchoolData, "grid">, plan: StagePlan | null, date: string, absences: Pick<Absence, "teacherId" | "part">[]) {
  return visitsOn(plan, date).filter(({ visit }) => {
    for (let p = visit.from; p <= visit.to; p++) if (absentAt(data.grid, absences, visit.teacherId, p)) return true;
    return false;
  });
}

/** Alle bezoeken op datum en uur. */
export const sortedVisits = (visits: StageVisit[]) => [...visits].sort((a, b) => a.date.localeCompare(b.date) || a.from - b.from || a.teacherId.localeCompare(b.teacherId));

/** Alleen wat één personeelslid zelf aanbelangt: de stages die het begeleidt of bezoekt. */
export function onlyMentor(plan: StagePlan, teacherId: string | null): StagePlan {
  if (!teacherId) return emptyStagePlan();
  const visits = plan.visits.filter((v) => v.teacherId === teacherId);
  const placements = plan.placements.filter((p) => p.mentorId === teacherId || visits.some((v) => v.placementId === p.id));
  return { placements, visits };
}

/**
 * Wat iemand die de begeleiding niet regelt van de stages ziet: wat het zelf begeleidt of bezoekt, de stages van
 * de leerlingen die het begeleidt en die van de klassen waarvan het klastitularis is.
 */
export function stagesFor(plan: StagePlan, teacherId: string | null, students: { label: string; classIds: string[] }[], classIds: string[]): StagePlan {
  const own = onlyMentor(plan, teacherId);
  const placements = plan.placements.filter(
    (p) => own.placements.some((o) => o.id === p.id) || classIds.includes(p.classId) || students.some((s) => sameStudentAs(p, s.label, s.classIds)),
  );
  const ids = new Set(placements.map((p) => p.id));
  return { placements, visits: plan.visits.filter((v) => ids.has(v.placementId)) };
}

const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Kies een datum.");
const schema = z.object({
  placements: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        label: z.string().trim().min(1, "Geef elke leerling initialen of een code.").max(LABEL_MAX, `Initialen of een code van hoogstens ${LABEL_MAX} tekens.`),
        classId: z.string(),
        place: z.string().trim().min(1, "Geef elke stage een stageplaats.").max(PLACE_MAX),
        town: z.string().trim().max(TOWN_MAX),
        start: iso,
        end: iso,
        weekdays: z.array(z.number().int().min(0).max(6)).max(7),
        mentorId: z.string().nullable(),
        visits: z.number().int().min(0).max(MAX_VISITS),
        length: z.number().int().min(1).max(MAX_LENGTH),
      }),
    )
    .max(MAX_PLACEMENTS, `Hoogstens ${MAX_PLACEMENTS} stages.`),
  visits: z.array(z.object({ id: z.string().min(1).max(40), placementId: z.string(), date: iso, from: z.number().int(), to: z.number().int(), teacherId: z.string() })).max(MAX_PLACEMENTS * MAX_VISITS),
});

type Data = Pick<SchoolData, "classes" | "teachers" | "grid">;

/**
 * Kijkt de stages na voor ze bewaard worden. Een stage van een klas die niet meer bestaat, wordt
 * geweigerd; een begeleider die niet meer bestaat, valt weg. Bezoeken die naar niets verwijzen of
 * buiten de lesuren vallen, vallen weg (of een bezoek nog past bij het rooster, zegt stageIssues).
 */
export function cleanStagePlan(data: Data, input: unknown): { ok: true; value: StagePlan } | { ok: false; error: string } {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "De stages zijn niet geldig." };
  const classes = new Set(data.classes.map((c) => c.id));
  const teachers = new Set(data.teachers.map((t) => t.id));
  const placements: StagePlacement[] = [];
  for (const p of parsed.data.placements) {
    if (placements.some((x) => x.id === p.id)) return { ok: false, error: "Twee stages hebben dezelfde sleutel." };
    if (!classes.has(p.classId)) return { ok: false, error: `De klas van ${p.label} bestaat niet meer.` };
    const start = parseIsoDate(p.start);
    const end = parseIsoDate(p.end);
    if (!start || !end) return { ok: false, error: `Een datum van de stage van ${p.label} bestaat niet.` };
    if (end < start) return { ok: false, error: `De stage van ${p.label} eindigt voor ze begint.` };
    if ((end.getTime() - start.getTime()) / 864e5 > MAX_STAGE_DAYS) return { ok: false, error: `De stage van ${p.label} duurt langer dan een jaar.` };
    const weekdays = [...new Set(p.weekdays.filter((d) => d < data.grid.days.length))].sort();
    if (p.weekdays.length > 0 && weekdays.length === 0) return { ok: false, error: `${p.label} loopt stage op een dag zonder school.` };
    placements.push({
      ...p,
      weekdays,
      mentorId: p.mentorId && teachers.has(p.mentorId) ? p.mentorId : null,
      length: Math.min(p.length, data.grid.periods.length),
    });
  }
  const visits: StageVisit[] = [];
  for (const v of parsed.data.visits) {
    if (visits.some((x) => x.id === v.id)) continue;
    if (!placements.some((p) => p.id === v.placementId) || !teachers.has(v.teacherId) || !parseIsoDate(v.date)) continue;
    if (v.from < 0 || v.to < v.from || v.to >= data.grid.periods.length) continue;
    visits.push(v);
  }
  return { ok: true, value: { placements, visits } };
}

/** Na het verwijderen van klassen of personeel: wat ernaar verwees, valt weg. */
export function pruneStagePlan(data: Data, plan: StagePlan): StagePlan {
  const placements = plan.placements
    .filter((p) => data.classes.some((c) => c.id === p.classId))
    .map((p) => ({ ...p, mentorId: p.mentorId && data.teachers.some((t) => t.id === p.mentorId) ? p.mentorId : null }));
  return {
    placements,
    visits: plan.visits.filter((v) => placements.some((p) => p.id === v.placementId) && data.teachers.some((t) => t.id === v.teacherId)),
  };
}
