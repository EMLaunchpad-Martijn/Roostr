// De lesverdeling: per leerkracht welke lessen, toezichten en begeleiding ze heeft, tegenover haar
// opdracht; per klas hoeveel lesuren ze heeft en welke vakken nog geen leerkracht hebben. Om bij het
// begin van het schooljaar na te kijken en aan elke leerkracht haar opdracht te geven (afdrukken).
import { careHours, type CarePlan } from "./care";
import { dutyCounts, type DutyPlan } from "./duties";
import { openPeriods } from "./lesson-table";
import type { SchoolData } from "./school-schema";
import { staffRoleLabels } from "./school-edit";
import { busiestWeekHours } from "./weeks";
import { brandSheet, kop, type SheetBrand } from "./workbook";
import type { SheetCell, SheetSpec } from "./xlsx-write";

export type AssignedLesson = {
  subject: string;
  classes: string;
  hours: number;
  week: "A" | "B" | null;
  // Wie er nog bij de les staat (co-teaching, een begeleider).
  together: string;
};

export type LoadState = "over" | "under" | "ok" | null;

export type TeacherAssignment = {
  id: string;
  name: string;
  role: string;
  hours: number;
  target: number | null;
  state: LoadState;
  lessons: AssignedLesson[];
  // Toezichten per week (een pauze op een plaats telt als één).
  duties: number;
  // Begeleiding van leerlingen: lesuren per week.
  care: number;
};

export type ClassAssignment = { id: string; name: string; hours: number; open: number; withoutTeacher: string[] };

export type Assignments = {
  teachers: TeacherAssignment[];
  classes: ClassAssignment[];
  totals: { hours: number; target: number; over: number; under: number; withoutTeacher: number };
};

const byName = (a: string, b: string) => a.localeCompare(b, "nl", { numeric: true });

/** De lesverdeling van de school. Met A- en B-weken telt de drukste week. */
export function assignments(data: SchoolData, duties: DutyPlan | null, care: CarePlan | null): Assignments {
  const className = (id: string) => data.classes.find((c) => c.id === id)?.name ?? "?";
  const teacherName = (id: string) => data.teachers.find((t) => t.id === id)?.name ?? "?";
  const dutyOf = duties ? dutyCounts(duties) : new Map<string, number>();
  const careOf = new Map<string, number>();
  for (const item of care?.items ?? []) careOf.set(item.staffId, (careOf.get(item.staffId) ?? 0) + careHours(item));

  const teachers = data.teachers.map((t): TeacherAssignment => {
    const own = data.lessons.filter((l) => l.teacher_ids.includes(t.id));
    const hours = busiestWeekHours(own);
    const target = t.target_hours ?? null;
    return {
      id: t.id,
      name: t.name,
      role: t.role && t.role !== "leerkracht" ? staffRoleLabels[t.role] : "",
      hours,
      target,
      state: target === null ? null : hours > target ? "over" : hours < target ? "under" : "ok",
      lessons: own
        .map((l) => ({
          subject: l.subject,
          classes: l.class_ids.map(className).sort(byName).join(", "),
          hours: l.hours,
          week: l.week ?? null,
          together: l.teacher_ids.filter((id) => id !== t.id).map(teacherName).join(", "),
        }))
        .sort((a, b) => byName(a.subject, b.subject) || byName(a.classes, b.classes)),
      duties: dutyOf.get(t.id) ?? 0,
      care: careOf.get(t.id) ?? 0,
    };
  });

  const week = openPeriods(data.grid);
  const classes = data.classes.map((c): ClassAssignment => {
    const own = data.lessons.filter((l) => l.class_ids.includes(c.id));
    return {
      id: c.id,
      name: c.name,
      // Lessen in dezelfde cluster staan tegelijk: ze tellen één keer.
      hours: busiestWeekHours(own, true),
      open: week - (c.unavailable?.length ?? 0),
      withoutTeacher: [...new Set(own.filter((l) => l.teacher_ids.length === 0).map((l) => l.subject))].sort(byName),
    };
  });

  return {
    teachers: teachers.sort((a, b) => byName(a.name, b.name)),
    classes: classes.sort((a, b) => byName(a.name, b.name)),
    totals: {
      hours: teachers.reduce((s, t) => s + t.hours, 0),
      target: teachers.reduce((s, t) => s + (t.target ?? 0), 0),
      over: teachers.filter((t) => t.state === "over").length,
      under: teachers.filter((t) => t.state === "under").length,
      withoutTeacher: data.lessons.filter((l) => l.teacher_ids.length === 0).reduce((s, l) => s + l.hours, 0),
    },
  };
}

/** "2 te weinig", "1 te veel", "juist", of leeg zonder opdracht. */
export function loadLabel(t: Pick<TeacherAssignment, "hours" | "target">): string {
  if (t.target === null) return "";
  const diff = t.hours - t.target;
  return diff === 0 ? "juist" : diff > 0 ? `${diff} te veel` : `${-diff} te weinig`;
}

/** De lesverdeling als Excel: per leerkracht (een rij per les) en per klas. */
export function assignmentSheets(a: Assignments, brand?: SheetBrand): SheetSpec[] {
  const perTeacher: SheetSpec = {
    name: "Per leerkracht",
    frozenRows: 1,
    widths: [24, 22, 20, 10, 8, 22, 12, 12, 12, 14],
    rows: [
      kop(["Leerkracht", "Vak", "Klas", "Lesuren", "Week", "Samen met", "Totaal", "Opdracht", "Toezichten", "Begeleiding"]),
      ...a.teachers.flatMap((t): SheetCell[][] => {
        const tail: SheetCell[] = [t.hours, t.target, t.duties || null, t.care || null];
        if (t.lessons.length === 0) return [[t.name, null, null, null, null, null, ...tail]];
        return t.lessons.map((l, i) => [i === 0 ? t.name : null, l.subject, l.classes, l.hours, l.week, l.together || null, ...(i === 0 ? tail : [null, null, null, null])]);
      }),
    ],
  };
  const perClass: SheetSpec = {
    name: "Per klas",
    frozenRows: 1,
    widths: [16, 10, 16, 40],
    rows: [kop(["Klas", "Lesuren", "Lesuren op school", "Zonder leerkracht"]), ...a.classes.map((c): SheetCell[] => [c.name, c.hours, c.open, c.withoutTeacher.join(", ") || null])],
  };
  return [perTeacher, perClass].map((s) => (brand ? brandSheet(s, brand) : s));
}
