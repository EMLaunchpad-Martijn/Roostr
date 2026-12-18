// Voorstellen van de AI-assistent. De assistent wijzigt zelf niets: elk voorstel
// staat klaar in het scherm tot de roostermaker het toepast of negeert.
import { momentLabel } from "../moments";
import { blockLabel } from "../blocks";
import { lessonLabel, notDaysText, notPeriodsText, slotName } from "../schedule-check";
import type { SchoolData } from "../school-schema";
import type { LessonMoment, Placement, Slot } from "../types";
import { defaultWeights, weightRules, weightsOf, withWeight, type WeightKey } from "../weights";

export type Proposal = { id: string; reason: string } & (
  | { kind: "niet_beschikbaar"; teacherId: string; slots: Slot[] }
  | { kind: "weer_beschikbaar"; teacherId: string; slots: Slot[] }
  | { kind: "wens"; teacherId: string; slots: Slot[]; weight: number }
  | { kind: "leerkracht_max_per_dag"; teacherId: string; max: number | null }
  | { kind: "leerkracht_max_dagen"; teacherId: string; max: number | null }
  | { kind: "leerkracht_max_na_elkaar"; teacherId: string; max: number | null }
  | { kind: "leerkracht_vrije_halve_dagen"; teacherId: string; count: number | null }
  | { kind: "eigen_lokaal"; owner: "teacher" | "class"; ownerId: string; roomId: string | null }
  | { kind: "klas_max_per_dag"; classId: string; max: number | null }
  | { kind: "klas_wens"; classId: string; slots: Slot[]; weight: number }
  | { kind: "klas_titularis"; classId: string; teacherId: string | null }
  | { kind: "klas_busvervoer"; classId: string; on: boolean }
  | { kind: "blokuren"; lessonId: string; count: number; size?: number }
  | { kind: "les_max_per_dag"; lessonId: string; max: number | null }
  | { kind: "les_week"; lessonId: string; week: "A" | "B" | null }
  | { kind: "les_moment"; lessonId: string; moment: LessonMoment | null }
  | { kind: "les_niet_op"; lessonId: string; periods: number[] }
  | { kind: "les_niet_op_dag"; lessonId: string; days: number[] }
  | { kind: "les_aparte_dag"; lessonId: string; group: string | null }
  | { kind: "gewicht"; rule: WeightKey; value: number }
  | { kind: "verplaats"; source: Placement; to: Slot }
  | { kind: "zet_vast"; placement: Placement }
);

export type ProposalKind = Proposal["kind"];

/** Voorstellen die de schoolgegevens wijzigen (de andere wijzigen het rooster op het scherm). */
export const isDataProposal = (p: Proposal) => p.kind !== "verplaats" && p.kind !== "zet_vast";

const same = (a: Slot, b: Slot) => a.day === b.day && a.period === b.period;
const max = (value: number | null) => (value === null ? "geen maximum meer" : `maximaal ${value} lesuren per dag`);

function slotsText(school: SchoolData, slots: Slot[]): string {
  const byDay = new Map<number, number[]>();
  for (const s of slots) byDay.set(s.day, [...(byDay.get(s.day) ?? []), s.period + 1]);
  return [...byDay]
    .sort(([a], [b]) => a - b)
    .map(([day, periods]) => {
      const sorted = periods.sort((a, b) => a - b);
      const name = (school.grid.days[day] ?? `dag ${day + 1}`).toLowerCase();
      if (sorted.length === school.grid.periods.length) return `${name} de hele dag`;
      return `${name} lesuur ${sorted.join(", ")}`;
    })
    .join("; ");
}

/** Het voorstel in één zin, zoals het op de kaart in het scherm staat. Door code gemaakt, niet door het model. */
export function describeProposal(school: SchoolData, p: Proposal): string {
  const teacher = (id: string) => school.teachers.find((t) => t.id === id)?.name ?? "een leerkracht";
  const lesson = (id: string) => {
    const l = school.lessons.find((x) => x.id === id);
    return l ? lessonLabel(school, l) : "een les";
  };
  switch (p.kind) {
    case "niet_beschikbaar":
      return `${teacher(p.teacherId)} is niet beschikbaar op ${slotsText(school, p.slots)}.`;
    case "weer_beschikbaar":
      return `${teacher(p.teacherId)} is weer beschikbaar op ${slotsText(school, p.slots)}.`;
    case "wens":
      return `${teacher(p.teacherId)} heeft liever geen les op ${slotsText(school, p.slots)}.`;
    case "leerkracht_max_per_dag":
      return `${teacher(p.teacherId)}: ${max(p.max)}.`;
    case "leerkracht_max_dagen":
      return `${teacher(p.teacherId)}: ${p.max === null ? "geen maximum aantal dagen meer" : `les op hoogstens ${p.max} ${p.max === 1 ? "dag" : "dagen"} per week`}.`;
    case "leerkracht_max_na_elkaar":
      return `${teacher(p.teacherId)}: ${p.max === null ? "geen maximum lesuren na elkaar meer" : `hoogstens ${p.max} ${p.max === 1 ? "lesuur" : "lesuren"} na elkaar`}.`;
    case "leerkracht_vrije_halve_dagen":
      return `${teacher(p.teacherId)}: ${p.count === null ? "geen vrije halve dagen meer gevraagd" : `liefst ${p.count} ${p.count === 1 ? "vrije halve dag" : "vrije halve dagen"} per week`}.`;
    case "eigen_lokaal": {
      const who = p.owner === "teacher" ? teacher(p.ownerId) : `Klas ${school.classes.find((c) => c.id === p.ownerId)?.name ?? "?"}`;
      const room = school.rooms.find((r) => r.id === p.roomId)?.name;
      const what = p.owner === "teacher" ? "eigen lokaal" : "vast lokaal";
      return room ? `${who} krijgt ${room} als ${what}.` : `${who} heeft geen ${what} meer.`;
    }
    case "klas_max_per_dag":
      return `Klas ${school.classes.find((c) => c.id === p.classId)?.name ?? "?"}: ${max(p.max)}.`;
    case "klas_busvervoer":
      return `Klas ${school.classes.find((c) => c.id === p.classId)?.name ?? "?"}: ${p.on ? "komt met de bus, dus elke dag les van het eerste tot het laatste lesuur" : "geen busvervoer meer, de dag mag later beginnen of vroeger stoppen"}.`;
    case "klas_titularis":
      return `Klas ${school.classes.find((c) => c.id === p.classId)?.name ?? "?"}: ${p.teacherId ? `${teacher(p.teacherId)} wordt klastitularis` : "geen klastitularis meer"}.`;
    case "klas_wens":
      return `Klas ${school.classes.find((c) => c.id === p.classId)?.name ?? "?"} heeft liever geen les op ${slotsText(school, p.slots)}.`;
    case "blokuren":
      return `${lesson(p.lessonId)}: ${p.count === 0 ? "geen blokken meer" : blockLabel(p.count, p.size ?? 2)}.`;
    case "les_max_per_dag":
      return `${lesson(p.lessonId)}: ${p.max === null ? "geen maximum per dag meer" : `maximaal ${p.max} keer per dag`}.`;
    case "les_week":
      return `${lesson(p.lessonId)}: ${p.week ? `alleen in week ${p.week} (om de twee weken)` : "weer elke week"}.`;
    case "les_moment":
      return `${lesson(p.lessonId)}: ${p.moment ? momentLabel({ moment: p.moment }) : "weer om het even wanneer op de dag"}.`;
    case "les_niet_op":
      return `${lesson(p.lessonId)}: ${p.periods.length ? `nooit op ${notPeriodsText(p.periods)}` : "weer op elk lesuur"}.`;
    case "les_niet_op_dag":
      return `${lesson(p.lessonId)}: ${p.days.length ? `nooit op ${notDaysText(school.grid, p.days)}` : "weer op elke dag"}.`;
    case "les_aparte_dag":
      return `${lesson(p.lessonId)}: ${p.group ? `op een aparte dag (groep "${p.group}")` : "niet meer in een groep voor een aparte dag"}.`;
    case "gewicht": {
      const name = weightRules.find((r) => r.key === p.rule)?.name ?? "Deze regel";
      const now = weightsOf(school)[p.rule];
      const usual = p.value === defaultWeights[p.rule] ? " (de standaard)" : "";
      if (p.value === 0) return `${name} telt niet meer mee (nu ${now} strafpunten).`;
      return `${name} kost voortaan ${p.value} ${p.value === 1 ? "strafpunt" : "strafpunten"}${usual} in plaats van ${now}.`;
    }
    case "verplaats":
      return `${lesson(p.source.lesson_id)} verplaatsen van ${slotName(school.grid, p.source.day, p.source.period)} naar ${slotName(school.grid, p.to.day, p.to.period)}.`;
    case "zet_vast":
      return `${lesson(p.placement.lesson_id)} vastzetten op ${slotName(school.grid, p.placement.day, p.placement.period)}.`;
  }
}

/** Past een voorstel toe op de schoolgegevens. Voorstellen over het rooster laten de gegevens ongemoeid. */
export function applyDataProposal(data: SchoolData, p: Proposal): SchoolData {
  const teacher = (id: string, fn: (t: SchoolData["teachers"][number]) => SchoolData["teachers"][number]) => ({
    ...data,
    teachers: data.teachers.map((t) => (t.id === id ? fn(t) : t)),
  });
  const lesson = (id: string, patch: Partial<SchoolData["lessons"][number]>) => ({
    ...data,
    lessons: data.lessons.map((l) => (l.id === id ? { ...l, ...patch } : l)),
  });
  switch (p.kind) {
    case "niet_beschikbaar":
      return teacher(p.teacherId, (t) => ({
        ...t,
        unavailable: [...t.unavailable, ...p.slots.filter((s) => !t.unavailable.some((u) => same(u, s)))],
        // Een lesuur is niet tegelijk "kan niet" en "liever niet".
        wishes: t.wishes.filter((w) => !p.slots.some((s) => same(w.slot, s))),
      }));
    case "weer_beschikbaar":
      return teacher(p.teacherId, (t) => ({ ...t, unavailable: t.unavailable.filter((u) => !p.slots.some((s) => same(u, s))) }));
    case "wens":
      return teacher(p.teacherId, (t) => ({
        ...t,
        unavailable: t.unavailable.filter((u) => !p.slots.some((s) => same(u, s))),
        wishes: [...t.wishes.filter((w) => !p.slots.some((s) => same(w.slot, s))), ...p.slots.map((slot) => ({ slot, weight: p.weight }))],
      }));
    case "leerkracht_max_per_dag":
      return teacher(p.teacherId, (t) => ({ ...t, max_periods_per_day: p.max }));
    case "leerkracht_max_dagen":
      return teacher(p.teacherId, (t) => ({ ...t, max_days_per_week: p.max }));
    case "leerkracht_max_na_elkaar":
      return teacher(p.teacherId, (t) => ({ ...t, max_consecutive: p.max }));
    case "leerkracht_vrije_halve_dagen":
      return teacher(p.teacherId, (t) => ({ ...t, free_half_days: p.count }));
    case "eigen_lokaal":
      if (p.owner === "teacher") return teacher(p.ownerId, (t) => ({ ...t, home_room_id: p.roomId }));
      return { ...data, classes: data.classes.map((c) => (c.id === p.ownerId ? { ...c, home_room_id: p.roomId } : c)) };
    case "klas_max_per_dag":
      return { ...data, classes: data.classes.map((c) => (c.id === p.classId ? { ...c, max_periods_per_day: p.max } : c)) };
    case "klas_busvervoer":
      return { ...data, classes: data.classes.map((c) => (c.id === p.classId ? { ...c, full_days: p.on || undefined } : c)) };
    case "klas_titularis":
      return { ...data, classes: data.classes.map((c) => (c.id === p.classId ? { ...c, titular_id: p.teacherId } : c)) };
    case "klas_wens":
      return {
        ...data,
        classes: data.classes.map((c) =>
          c.id === p.classId
            ? {
                ...c,
                // Een lesuur is niet tegelijk "niet op school" en "liever geen les".
                unavailable: (c.unavailable ?? []).filter((u) => !p.slots.some((s) => same(u, s))),
                wishes: [...(c.wishes ?? []).filter((w) => !p.slots.some((s) => same(w.slot, s))), ...p.slots.map((slot) => ({ slot, weight: p.weight }))],
              }
            : c,
        ),
      };
    case "blokuren":
      return lesson(p.lessonId, { double_periods: p.count, block_size: p.size && p.size !== 2 && p.count > 0 ? p.size : undefined });
    case "les_max_per_dag":
      return lesson(p.lessonId, { max_per_day: p.max });
    case "les_week":
      return lesson(p.lessonId, { week: p.week });
    case "les_moment":
      return lesson(p.lessonId, { moment: p.moment });
    case "les_niet_op":
      return lesson(p.lessonId, { not_periods: p.periods.length ? p.periods : undefined });
    case "les_niet_op_dag":
      return lesson(p.lessonId, { not_days: p.days.length ? p.days : undefined });
    case "les_aparte_dag":
      return lesson(p.lessonId, { day_group: p.group });
    case "gewicht":
      return withWeight(data, p.rule, p.value);
    case "verplaats":
    case "zet_vast":
      return data;
  }
}
