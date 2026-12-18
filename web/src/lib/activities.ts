// Activiteiten: een uitstap, sportdag, schoolreis of open dag. Een activiteit staat op een datum (of
// enkele dagen na elkaar), de hele dag of een halve dag, met de klassen die meegaan en de leerkrachten
// die begeleiden. De lessen van die klassen vallen dan weg (zoals een vrije dag voor enkele klassen),
// en wie begeleidt, kan bij Vervangingen in één klik afwezig gemeld worden voor de andere lessen.
import { z } from "zod";
import { longDate, parseIsoDate } from "./holidays";
import type { SchoolData } from "./school-schema";
import type { DayPart, Holiday } from "./types";

export type Activity = {
  id: string;
  name: string;
  date: string;
  // Laatste dag van een meerdaagse activiteit (tot en met); null = één dag.
  until: string | null;
  part: DayPart | null;
  classIds: string[];
  teacherIds: string[];
};

export type ActivityPlan = { activities: Activity[] };

export const MAX_ACTIVITIES = 300;
export const MAX_ACTIVITY_DAYS = 14;

export const emptyActivityPlan = (): ActivityPlan => ({ activities: [] });

type Data = Pick<SchoolData, "classes" | "teachers" | "grid">;

const lastDay = (a: Pick<Activity, "date" | "until">) => (a.until && a.until > a.date ? a.until : a.date);

/** Valt de activiteit op deze dag? */
export const activityOn = (a: Pick<Activity, "date" | "until">, date: string) => a.date <= date && date <= lastDay(a);

/** "dinsdag 3 maart 2027" of "van 3 tot en met 5 maart 2027", met het dagdeel erbij. */
export function activityWhen(a: Pick<Activity, "date" | "until" | "part">): string {
  const days = lastDay(a) === a.date ? longDate(a.date) : `${longDate(a.date)} tot en met ${longDate(lastDay(a))}`;
  return a.part ? `${days}, ${a.part}` : days;
}

/** De activiteiten op een dag, in volgorde van naam. */
export function activitiesOn(plan: ActivityPlan | null, date: string): Activity[] {
  return (plan?.activities ?? []).filter((a) => activityOn(a, date)).sort((a, b) => a.name.localeCompare(b.name, "nl"));
}

/** De activiteiten op datum gesorteerd. */
export const sortedActivities = (plan: ActivityPlan) => [...plan.activities].sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name, "nl"));

/**
 * De schoolgegevens met de activiteiten erbij als vrije periodes voor de klassen die meegaan: zo vallen
 * hun lessen weg bij Vervangingen, Mijn dag, het scherm en de lokalen. Alleen voor de dagelijkse werking:
 * zo nooit terug bewaren bij de gegevens.
 */
export function withActivities<T extends Data>(data: T, plan: ActivityPlan | null): T {
  const extra: Holiday[] = (plan?.activities ?? [])
    .filter((a) => a.classIds.length > 0)
    .map((a) => ({ name: a.name, start: a.date, end: lastDay(a), part: a.part, class_ids: a.classIds }));
  if (extra.length === 0) return data;
  return { ...data, grid: { ...data.grid, holidays: [...(data.grid.holidays ?? []), ...extra] } };
}

/** Wie op een dag begeleidt en dus afwezig is voor de andere lessen, met een opmerking voor bij de afwezigheid. */
export function companionsOn(plan: ActivityPlan | null, date: string): { teacherId: string; part: DayPart | null; note: string }[] {
  const out = new Map<string, { teacherId: string; part: DayPart | null; note: string }>();
  for (const a of activitiesOn(plan, date)) {
    for (const t of a.teacherIds) {
      const known = out.get(t);
      // Twee activiteiten op één dag (voormiddag en namiddag): dan de hele dag.
      const part = known && known.part !== a.part ? null : a.part;
      out.set(t, { teacherId: t, part, note: known ? `${known.note}, ${a.name}` : `Begeleidt ${a.name}` });
    }
  }
  return [...out.values()];
}

/** De activiteiten waar een leerkracht bij is: die begeleidt, of waarvan een klas meegaat die zij of hij lesgeeft. */
export function teacherActivities(data: Pick<SchoolData, "lessons">, plan: ActivityPlan, teacherId: string): { activity: Activity; companion: boolean }[] {
  const myClasses = new Set(data.lessons.filter((l) => l.teacher_ids.includes(teacherId)).flatMap((l) => l.class_ids));
  return sortedActivities(plan)
    .map((activity) => ({ activity, companion: activity.teacherIds.includes(teacherId), mine: activity.classIds.some((c) => myClasses.has(c)) }))
    .filter((x) => x.companion || x.mine)
    .map(({ activity, companion }) => ({ activity, companion }));
}

const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Kies een datum.");
const schema = z.object({
  activities: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        name: z.string().trim().min(1, "Geef elke activiteit een naam.").max(80),
        date: iso,
        until: iso.nullable(),
        part: z.enum(["voormiddag", "namiddag"]).nullable(),
        classIds: z.array(z.string()).max(200),
        teacherIds: z.array(z.string()).max(200),
      }),
    )
    .max(MAX_ACTIVITIES, `Hoogstens ${MAX_ACTIVITIES} activiteiten.`),
});

/** Kijkt de activiteiten na voor ze bewaard worden; klassen en leerkrachten die niet meer bestaan vallen weg. */
export function cleanActivityPlan(data: Data, input: unknown): { ok: true; value: ActivityPlan } | { ok: false; error: string } {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "De activiteiten zijn niet geldig." };
  const classes = new Set(data.classes.map((c) => c.id));
  const teachers = new Set(data.teachers.map((t) => t.id));
  const ids = new Set<string>();
  const activities: Activity[] = [];
  for (const a of parsed.data.activities) {
    if (ids.has(a.id)) return { ok: false, error: "Twee activiteiten hebben dezelfde sleutel." };
    ids.add(a.id);
    const start = parseIsoDate(a.date);
    const end = a.until ? parseIsoDate(a.until) : null;
    if (!start || (a.until && !end)) return { ok: false, error: `De datum van ${a.name} bestaat niet.` };
    const until = end && a.until! > a.date ? a.until : null;
    if (until && (end!.getTime() - start.getTime()) / 864e5 >= MAX_ACTIVITY_DAYS) return { ok: false, error: `${a.name} duurt langer dan ${MAX_ACTIVITY_DAYS} dagen: gebruik daarvoor een vrije periode bij de gegevens.` };
    if (until && a.part) return { ok: false, error: `${a.name} duurt meerdere dagen: dan geldt het voor de hele dag.` };
    activities.push({
      id: a.id,
      name: a.name,
      date: a.date,
      until,
      part: a.part,
      classIds: [...new Set(a.classIds.filter((c) => classes.has(c)))],
      teacherIds: [...new Set(a.teacherIds.filter((t) => teachers.has(t)))],
    });
  }
  return { ok: true, value: { activities } };
}

export function pruneActivityPlan(data: Data, plan: ActivityPlan): ActivityPlan {
  const result = cleanActivityPlan(data, plan);
  return result.ok ? result.value : emptyActivityPlan();
}
