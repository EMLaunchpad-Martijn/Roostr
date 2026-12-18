// Het weekrooster van één leerling met begeleiding: het rooster van de klas met pictogrammen, en op de uren van
// kine, logopedie of zorg de begeleiding in de plaats van de les die de leerling dan mist. Voor het buitengewoon
// onderwijs, waar een leerling zijn eigen week vaak in beeld nodig heeft. De leerling staat er alleen met initialen.
import { sameStudent, type CarePlan } from "./care";
import { classWeek, type ClassWeekCell } from "./class-day";
import type { PictoChoices } from "./pictos";
import type { SchoolData } from "./school-schema";
import type { Placement } from "./types";

export type StudentWeek = { label: string; classId: string; className: string; staffIds: string[]; cells: ClassWeekCell[][][] };

/** Het weekrooster voor de leerling van begeleiding `itemId`, of null als die niet (meer) bestaat. */
export function studentWeek(
  data: SchoolData,
  placements: Placement[],
  plan: CarePlan,
  itemId: string,
  week: "A" | "B" | null,
  choices: PictoChoices | null,
): StudentWeek | null {
  const item = plan.items.find((i) => i.id === itemId);
  const classId = item?.classIds.find((c) => data.classes.some((k) => k.id === c));
  if (!item || !classId) return null;
  const cells = classWeek(data, placements, classId, week, choices);
  const items = plan.items.filter((i) => sameStudent(i, item));
  const staff = (id: string) => data.teachers.find((t) => t.id === id)?.name ?? "";
  for (const slot of plan.slots) {
    const own = items.find((i) => i.id === slot.itemId);
    const cell = cells[slot.day]?.[slot.period];
    if (!own || !cell) continue;
    for (const c of cell) c.missed = true;
    cell.unshift({ subject: "Begeleiding", picto: "zorg", teacher: staff(own.staffId), room: "", care: true });
  }
  return {
    label: item.label,
    classId,
    className: data.classes.find((c) => c.id === classId)?.name ?? "",
    staffIds: [...new Set(items.map((i) => i.staffId))],
    cells,
  };
}
