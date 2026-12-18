// Het weekrooster van één leerling met begeleiding of stage: het rooster van de klas met pictogrammen, op de uren
// van kine, logopedie of zorg de begeleiding in de plaats van de les die de leerling dan mist, en op de stagedagen
// de stage. Voor het buitengewoon onderwijs, waar een leerling zijn eigen week vaak in beeld nodig heeft. De
// leerling staat er alleen met initialen; van de stageplaats alleen de naam en de gemeente.
import { sameStudent, type CarePlan } from "./care";
import { classWeek, type ClassWeekCell } from "./class-day";
import type { PictoChoices } from "./pictos";
import type { SchoolData } from "./school-schema";
import { stageWhen, studentStages, type StagePlan } from "./stages";
import type { Placement } from "./types";

/** Welke leerling: via een begeleiding of via een stage. */
export type StudentRef = { item: string } | { stage: string };

export type StudentStage = { id: string; place: string; town: string; when: string };

export type StudentWeek = {
  label: string;
  classId: string;
  className: string;
  // Wie deze leerling begeleidt (begeleiding of stage): die mag het weekrooster zien.
  staffIds: string[];
  stages: StudentStage[];
  cells: ClassWeekCell[][][];
};

/** Het weekrooster van een leerling, of null als die begeleiding of stage niet (meer) bestaat. */
export function studentWeek(
  data: SchoolData,
  placements: Placement[],
  plan: CarePlan,
  ref: StudentRef,
  week: "A" | "B" | null,
  choices: PictoChoices | null,
  stage?: { plan: StagePlan; today: string },
): StudentWeek | null {
  const known = (c: string) => data.classes.some((k) => k.id === c);
  let label: string;
  let classId: string | undefined;
  let classIds: string[];
  if ("item" in ref) {
    const item = plan.items.find((i) => i.id === ref.item);
    if (!item) return null;
    label = item.label;
    classId = item.classIds.find(known);
    // Bij een groepje uit meer klassen: alle begeleiding met dezelfde naam in een van die klassen.
    classIds = item.classIds;
  } else {
    const placement = stage?.plan.placements.find((p) => p.id === ref.stage);
    if (!placement) return null;
    label = placement.label;
    classId = known(placement.classId) ? placement.classId : undefined;
    classIds = [placement.classId];
  }
  if (!classId) return null;
  const cells = classWeek(data, placements, classId, week, choices);
  const items = plan.items.filter((i) => sameStudent(i, { label, classIds }));
  const staff = (id: string) => data.teachers.find((t) => t.id === id)?.name ?? "";
  const closed = new Set(data.grid.closed.map((s) => `${s.day}-${s.period}`));

  // Eerst de stage: op een stagedag is de leerling er niet, dus ook de begeleiding van die dag gaat niet door.
  const stages = studentStages(data, stage?.plan ?? null, label, [classId], stage?.today ?? "");
  for (const [day, p] of stages.byDay) {
    cells[day]?.forEach((cell, period) => {
      if (closed.has(`${day}-${period}`)) return;
      for (const c of cell) c.missed = true;
      cell.unshift({ subject: "Stage", picto: "stage", teacher: p.place, room: p.town, stage: true });
    });
  }
  for (const slot of plan.slots) {
    const own = items.find((i) => i.id === slot.itemId);
    const cell = cells[slot.day]?.[slot.period];
    if (!own || !cell || stages.byDay.has(slot.day)) continue;
    for (const c of cell) c.missed = true;
    cell.unshift({ subject: "Begeleiding", picto: "zorg", teacher: staff(own.staffId), room: "", care: true });
  }
  const mentors = stages.own.flatMap((p) => (p.mentorId ? [p.mentorId] : []));
  return {
    label,
    classId,
    className: data.classes.find((c) => c.id === classId)?.name ?? "",
    staffIds: [...new Set([...items.map((i) => i.staffId), ...mentors])],
    stages: stages.own.map((p) => ({ id: p.id, place: p.place, town: p.town, when: stageWhen(p) })),
    cells,
  };
}
