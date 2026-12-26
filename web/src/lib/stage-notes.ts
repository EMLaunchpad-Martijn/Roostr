// Meldingen als de stages veranderen: voor wie de stage begeleidt of bezoekt, en voor de klastitularis. Zoals bij
// de begeleiding noemt een melding nooit de leerling (ze kan als pushbericht op een vergrendeld scherm staan),
// alleen de klas, de stageplaats en de datums.
import { longDate } from "./holidays";
import type { SchoolData } from "./school-schema";
import { stageWhen, visitHours, type StagePlacement, type StagePlan, type StageVisit } from "./stages";

const placeText = (p: Pick<StagePlacement, "place" | "town">) => `${p.place}${p.town ? ` in ${p.town}` : ""}`;
const sameStage = (a: StagePlacement, b: StagePlacement) =>
  a.classId === b.classId && a.start === b.start && a.end === b.end && a.place === b.place && a.town === b.town && [...a.weekdays].sort().join() === [...b.weekdays].sort().join();
const visitKey = (v: StageVisit) => `${v.placementId}@${v.date}@${v.from}-${v.to}@${v.teacherId}`;

/**
 * Per leerkracht (id uit de gegevens) de tekst van een melding over wat er tussen `before` en `after` aan de
 * stages veranderde: een stage die je voortaan begeleidt of niet meer, stagebezoeken die erbij komen of
 * wegvallen, en als klastitularis een leerling van de klas die op stage gaat of van wie de stage verandert.
 * Alleen stages die nog niet voorbij zijn (einde vanaf `today`).
 */
export function stageChangeNotes(data: Pick<SchoolData, "classes">, before: StagePlan, after: StagePlan, today: string): Map<string, string> {
  const className = (id: string) => data.classes.find((c) => c.id === id)?.name ?? "?";
  const oldStages = new Map(before.placements.map((p) => [p.id, p]));
  const newStages = new Map(after.placements.map((p) => [p.id, p]));
  const notes = new Map<string, string[]>();
  const add = (teacherId: string | null | undefined, text: string) => {
    if (teacherId) notes.set(teacherId, [...(notes.get(teacherId) ?? []), text]);
  };
  const titular = (classId: string) => data.classes.find((c) => c.id === classId)?.titular_id ?? null;

  for (const id of new Set([...oldStages.keys(), ...newStages.keys()])) {
    const a = oldStages.get(id);
    const b = newStages.get(id);
    if (!(a && a.end >= today) && !(b && b.end >= today)) continue;
    if (b) {
      const what = `de stage van een leerling uit ${className(b.classId)} bij ${placeText(b)}, ${stageWhen(b)}`;
      if (!a || a.mentorId !== b.mentorId) add(b.mentorId, `Je begeleidt voortaan ${what}.`);
      else if (!sameStage(a, b)) add(b.mentorId, `De stage verandert: ${what}.`);
    }
    if (a?.mentorId && (!b || b.mentorId !== a.mentorId)) add(a.mentorId, `Je begeleidt de stage van een leerling uit ${className(a.classId)} bij ${placeText(a)} niet meer.`);
    // De klastitularis: een leerling van de klas gaat op stage, de stage verandert of valt weg.
    if (b && !a) add(titular(b.classId), `Een leerling uit ${className(b.classId)} gaat op stage bij ${placeText(b)}, ${stageWhen(b)}.`);
    else if (a && b && !sameStage(a, b)) {
      add(titular(b.classId), `De stage van een leerling uit ${className(b.classId)} verandert: bij ${placeText(b)}, ${stageWhen(b)}.`);
      if (a.classId !== b.classId) add(titular(a.classId), `De stage van een leerling uit ${className(a.classId)} valt weg.`);
    } else if (a && !b) add(titular(a.classId), `De stage van een leerling uit ${className(a.classId)} bij ${placeText(a)} valt weg.`);
  }

  // Stagebezoeken: erbij of weg, voor wie gaat (alleen vanaf vandaag).
  const oldVisits = new Map(before.visits.filter((v) => v.date >= today).map((v) => [visitKey(v), v]));
  const newVisits = new Map(after.visits.filter((v) => v.date >= today).map((v) => [visitKey(v), v]));
  const visitText = (v: StageVisit, plan: Map<string, StagePlacement>) => {
    const p = plan.get(v.placementId);
    return `${longDate(v.date)}, ${visitHours(v)}${p ? ` (${placeText(p)})` : ""}`;
  };
  const byTeacher = new Map<string, { added: string[]; removed: string[] }>();
  const entry = (t: string) => byTeacher.get(t) ?? byTeacher.set(t, { added: [], removed: [] }).get(t)!;
  for (const [k, v] of newVisits) if (!oldVisits.has(k)) entry(v.teacherId).added.push(visitText(v, newStages));
  for (const [k, v] of oldVisits) if (!newVisits.has(k)) entry(v.teacherId).removed.push(visitText(v, oldStages));
  for (const [t, { added, removed }] of byTeacher) {
    if (added.length > 3) add(t, `${added.length} stagebezoeken erbij.`);
    else if (added.length > 0) add(t, `Stagebezoek erbij: ${added.join("; ")}.`);
    if (removed.length > 3) add(t, `${removed.length} stagebezoeken vallen weg.`);
    else if (removed.length > 0) add(t, `Stagebezoek valt weg: ${removed.join("; ")}.`);
  }
  return new Map([...notes].map(([id, texts]) => [id, `${texts.join(" ")} Kijk bij Stages.`]));
}
