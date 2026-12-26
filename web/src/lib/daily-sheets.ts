// Excel-bladen voor de dagelijkse werking: het toezichtrooster, de begeleiding van leerlingen en de
// vervangingen van één dag. Telkens een lijst (goed om te filteren en te sorteren in Excel) en waar
// het helpt een overzicht per persoon.
import { sessionsText, careHours, careWhen, type CarePlan } from "./care";
import { sortedVisits, stageDates, stageWhen, visitHours, type StagePlan } from "./stages";
import { clock, councilClasses, councilMembers, slotTime, sortedSessions, teacherCouncils, type CouncilPlan } from "./councils";
import { breakName, breaksOfPost, dutyCounts, type DutyPlan } from "./duties";
import { longDate } from "./holidays";
import { examRoomOf, examSeats, sortedMoments, type ExamPlan } from "./exams";
import { familySchedule, meetingTime, type ParentEvening } from "./parent-evening";
import type { SchoolData } from "./school-schema";
import {
  absencePartLabels,
  affectedCovers,
  affectedDuties,
  affectedLessons,
  relevantCoverSubstitutions,
  relevantDutySubstitutions,
  relevantSubstitutions,
  substitutionKindLabels,
  taskFor,
  type SubstitutionDay,
  withMoves,
} from "./substitutions";
import { missedPerWeek, missedText, studentSummaries } from "./student-week";
import type { Placement } from "./types";
import { brandSheet, kop, type SheetBrand } from "./workbook";
import type { SheetCell, SheetSpec } from "./xlsx-write";

const ord = (n: number) => `${n}${n === 1 || n === 8 || n >= 20 ? "ste" : "de"}`;

function namesOf(data: SchoolData) {
  const teachers = new Map(data.teachers.map((t) => [t.id, t.name]));
  const classes = new Map(data.classes.map((c) => [c.id, c.name]));
  const rooms = new Map(data.rooms.map((r) => [r.id, r.name]));
  return {
    teacher: (id: string | null) => (id ? (teachers.get(id) ?? "") : ""),
    teachers: (ids: string[]) => ids.map((id) => teachers.get(id) ?? "").join(", "),
    classes: (ids: string[]) => ids.map((id) => classes.get(id) ?? "").join(", "),
    room: (id: string) => rooms.get(id) ?? "",
  };
}

const withBrand = (sheets: SheetSpec[], brand?: SheetBrand) => (brand ? sheets.map((s) => brandSheet(s, brand)) : sheets);

/** Het toezichtrooster: elke pauze met de plaats en wie er staat, en een telling per leerkracht. */
export function dutySheets(data: SchoolData, plan: DutyPlan, brand?: SheetBrand): SheetSpec[] {
  const name = namesOf(data);
  const lines: { day: number; after: number; post: string; row: SheetCell[] }[] = [];
  for (const post of plan.posts) {
    for (const b of breaksOfPost(data.grid, post)) {
      const ids = plan.assignments.find((a) => a.postId === post.id && a.day === b.day && a.after === b.after)?.teacherIds ?? [];
      lines.push({
        day: b.day,
        after: b.after,
        post: post.name,
        row: [data.grid.days[b.day] ?? "", breakName(data.grid, b.after), post.name, name.teachers(ids), ids.length < post.needed ? `nog ${post.needed - ids.length} nodig` : ""],
      });
    }
  }
  lines.sort((x, y) => x.day - y.day || x.after - y.after || x.post.localeCompare(y.post, "nl"));
  const counts = dutyCounts(plan);
  const perTeacher = data.teachers
    .map((t) => ({ t, n: counts.get(t.id) ?? 0 }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n || a.t.name.localeCompare(b.t.name, "nl"));
  return withBrand(
    [
      { name: "Toezichten", frozenRows: 1, landscape: true, widths: [12, 26, 20, 40, 16], rows: [kop(["Dag", "Pauze", "Plaats", "Toezicht", "Nog open"]), ...lines.map((x) => x.row)] },
      ...((plan.covers ?? []).length
        ? [
            {
              name: "Opvang",
              frozenRows: 1,
              widths: [12, 14, 12, 10, 26],
              rows: [
                kop(["Dag", "Lesuur", "Klas", "Week", "Opvang"]),
                ...[...(plan.covers ?? [])]
                  .sort((a, b) => a.day - b.day || a.period - b.period)
                  .map((c): SheetCell[] => [data.grid.days[c.day] ?? "", `${c.period + 1}`, data.classes.find((k) => k.id === c.classId)?.name ?? "", c.week ?? "elke week", name.teachers([c.teacherId])]),
              ],
            },
          ]
        : []),
      {
        name: "Per leerkracht",
        frozenRows: 1,
        widths: [26, 12],
        rows: [kop(["Leerkracht", "Toezichten per week"]), ...perTeacher.map((x): SheetCell[] => [x.t.name, x.n])],
      },
    ],
    brand,
  );
}

/** De begeleiding van leerlingen: elk ingepland uur, en wat nog niet ingepland is. */
export function careSheets(
  data: SchoolData,
  plan: CarePlan,
  brand?: SheetBrand,
  // Met het rooster en de stages komt er een blad Per leerling bij: begeleiding, stage en wat de leerling mist.
  perStudent?: { placements: Placement[]; stages: StagePlan | null; today: string },
): SheetSpec[] {
  const name = namesOf(data);
  const items = new Map(plan.items.map((i) => [i.id, i]));
  const slots = plan.slots
    .filter((s) => items.has(s.itemId))
    .map((s) => ({ s, item: items.get(s.itemId)! }))
    .sort(
      (a, b) =>
        name.teacher(a.item.staffId).localeCompare(name.teacher(b.item.staffId), "nl") ||
        a.s.day - b.s.day ||
        a.s.period - b.s.period ||
        a.item.label.localeCompare(b.item.label, "nl"),
    );
  const missing = plan.items
    .map((item) => ({ item, left: careHours(item) - plan.slots.filter((s) => s.itemId === item.id).length }))
    .filter((x) => x.left > 0);
  return withBrand(
    [
      {
        name: "Begeleiding",
        frozenRows: 1,
        landscape: true,
        widths: [24, 18, 14, 12, 10, 10, 34, 16, 30],
        rows: [
          kop(["Begeleider", "Leerling of groepje", "Klas", "Dag", "Lesuur", "Tijd", "Niet tijdens", "Lokaal", "Loopt"]),
          ...slots.map(({ s, item }): SheetCell[] => [
            name.teacher(item.staffId),
            item.label,
            name.classes(item.classIds),
            data.grid.days[s.day] ?? "",
            ord(s.period + 1),
            data.grid.periods[s.period] ?? "",
            item.avoid.join(", "),
            item.inClass ? "in de klas" : item.roomId ? name.room(item.roomId) : "",
            careWhen(item) || "hele schooljaar",
          ]),
          ...missing.map(({ item, left }): SheetCell[] => [
            name.teacher(item.staffId),
            item.label,
            name.classes(item.classIds),
            `nog ${left} ${left === 1 ? "uur" : "uren"} in te plannen`,
            "",
            "",
            item.avoid.join(", "),
            item.inClass ? "in de klas" : item.roomId ? name.room(item.roomId) : "",
            careWhen(item) || "hele schooljaar",
          ]),
        ],
      },
      ...(perStudent
        ? [
            {
              name: "Per leerling",
              frozenRows: 1,
              landscape: true,
              widths: [18, 14, 40, 34, 44],
              rows: [
                kop(["Leerling of groepje", "Klas", "Begeleiding", "Stage", "Mist per week"]),
                ...studentSummaries(data, plan, perStudent.stages, perStudent.today).map((s): SheetCell[] => [
                  s.label,
                  name.classes(s.classIds),
                  s.care.map((i) => `${name.teacher(i.staffId)} ${sessionsText(i)}${i.inClass ? " in de klas" : ""}`).join("; "),
                  s.stages.map((p) => `${p.place}, ${stageWhen(p)}`).join("; "),
                  missedPerWeek(data, perStudent.placements, s.care, plan.slots).map(missedText).join(", "),
                ]),
              ],
            } satisfies SheetSpec,
          ]
        : []),
    ],
    brand,
  );
}

/** De stages (wie, waar, wanneer, wie begeleidt) en alle stagebezoeken op datum. */
export function stageSheets(data: SchoolData, plan: StagePlan, brand?: SheetBrand): SheetSpec[] {
  const name = namesOf(data);
  const placements = new Map(plan.placements.map((p) => [p.id, p]));
  const stages = [...plan.placements].sort((a, b) => a.start.localeCompare(b.start) || a.label.localeCompare(b.label, "nl"));
  const visits = sortedVisits(plan.visits).filter((v) => placements.has(v.placementId));
  return withBrand(
    [
      {
        name: "Stages",
        frozenRows: 1,
        landscape: true,
        widths: [12, 12, 28, 18, 50, 12, 24, 12],
        rows: [
          kop(["Leerling", "Klas", "Stageplaats", "Gemeente", "Wanneer", "Stagedagen", "Stagebegeleider", "Bezoeken"]),
          ...stages.map((p): SheetCell[] => [
            p.label,
            name.classes([p.classId]),
            p.place,
            p.town,
            stageWhen(p),
            stageDates(data, p).length,
            name.teacher(p.mentorId),
            `${plan.visits.filter((v) => v.placementId === p.id).length} van ${p.visits}`,
          ]),
        ],
      },
      {
        name: "Bezoeken",
        frozenRows: 1,
        landscape: true,
        widths: [30, 20, 24, 12, 12, 28, 18],
        rows: [
          kop(["Datum", "Lesuren", "Begeleider", "Leerling", "Klas", "Stageplaats", "Gemeente"]),
          ...visits.map((v): SheetCell[] => {
            const p = placements.get(v.placementId)!;
            return [longDate(v.date), visitHours(v), name.teacher(v.teacherId), p.label, name.classes([p.classId]), p.place, p.town];
          }),
        ],
      },
    ],
    brand,
  );
}

/** De vervangingen van één dag: wie afwezig is, wat er met elk lesuur en elk toezicht gebeurt. */
export function substitutionSheets(
  data: SchoolData,
  placements: Placement[],
  date: string,
  day: SubstitutionDay,
  duties: DutyPlan | null,
  brand?: SheetBrand,
): SheetSpec[] {
  placements = withMoves(data, placements, date, day.moves);
  const name = namesOf(data);
  const affected = affectedLessons(data, placements, date, day.absences);
  const decided = relevantSubstitutions(affected, day.substitutions);
  const rows: SheetCell[][] = affected.map((a) => {
    const s = decided.find((x) => x.lessonId === a.lesson.id && x.period === a.period);
    return [
      ord(a.period + 1),
      data.grid.periods[a.period] ?? "",
      a.lesson.subject,
      name.classes(a.lesson.class_ids),
      name.room(a.roomId),
      name.teachers(a.absent),
      s ? substitutionKindLabels[s.kind] : a.othersPresent.length > 0 ? `${name.teachers(a.othersPresent)} is er wel` : "Nog niet geregeld",
      s && s.kind !== "vervalt" ? name.teacher(s.substituteId) : "",
      [s?.note ?? "", taskFor(day, a.lesson.id, a.period) && `Opdracht: ${taskFor(day, a.lesson.id, a.period)}`].filter(Boolean).join(". "),
    ];
  });
  const hitDuties = duties ? affectedDuties(data, duties, date, day.absences) : [];
  const dutyDecided = relevantDutySubstitutions(hitDuties, day.duties);
  for (const d of hitDuties) {
    const x = dutyDecided.find((y) => y.postId === d.post.id && y.after === d.after);
    rows.push([
      breakName(data.grid, d.after),
      "",
      `Toezicht ${d.post.name}`,
      "",
      "",
      name.teachers(d.absent),
      x ? (x.substituteId ? "Toezicht overgenomen" : "Niemand nodig") : "Nog niet geregeld",
      name.teacher(x?.substituteId ?? null),
      "",
    ]);
  }
  const hitCovers = duties ? affectedCovers(data, placements, duties, date, day.absences) : [];
  const coverDecided = relevantCoverSubstitutions(hitCovers, day.covers);
  for (const c of hitCovers) {
    const x = coverDecided.find((y) => y.classId === c.classId && y.period === c.period);
    rows.push([
      ord(c.period + 1),
      data.grid.periods[c.period] ?? "",
      "Springuur",
      name.classes([c.classId]),
      "",
      name.teacher(c.absent),
      x ? (x.substituteId ? "Opvang overgenomen" : "Niemand nodig") : "Nog niet geregeld",
      name.teacher(x?.substituteId ?? null),
      "",
    ]);
  }
  const absent: SheetCell[][] = day.absences.map((a) => [name.teacher(a.teacherId), absencePartLabels[a.part ?? "dag"], a.note]);
  return withBrand(
    [
      {
        name: "Vervangingen",
        frozenRows: 1,
        landscape: true,
        widths: [22, 8, 22, 12, 12, 22, 20, 22, 30],
        rows: [kop(["Lesuur", "Tijd", "Vak", "Klas", "Lokaal", "Afwezig", "Wat", "Wie", "Opmerking"]), ...rows],
      },
      { name: "Afwezig", frozenRows: 1, widths: [26, 18, 40], rows: [kop(["Leerkracht", "Wanneer", "Opmerking"]), ...absent] },
    ],
    brand && { ...brand, title: `${brand.title}, ${longDate(date)}` },
  );
}

/** De klassenraden: elke klassenraad met datum, uur en wie erbij moet zijn, en per leerkracht wanneer die moet komen. */
export function councilSheets(data: SchoolData, plan: CouncilPlan, brand?: SheetBrand): SheetSpec[] {
  const name = namesOf(data);
  const order = new Map(sortedSessions(plan).map((s, i) => [s.id, i]));
  const sessions = new Map(plan.sessions.map((s) => [s.id, s]));
  const slots = plan.slots
    .filter((s) => sessions.has(s.sessionId))
    .sort((a, b) => order.get(a.sessionId)! - order.get(b.sessionId)! || a.index - b.index || name.classes([a.classId]).localeCompare(name.classes([b.classId]), "nl"));
  const placed = new Set(slots.map((s) => s.classId));
  const missing = councilClasses(data, plan).filter((c) => !placed.has(c.id));
  const perTeacher = [...data.teachers]
    .sort((a, b) => a.name.localeCompare(b.name, "nl"))
    .flatMap((t) =>
      teacherCouncils(data, plan, t.id).map((day): SheetCell[] => [
        t.name,
        longDate(day.session.date),
        clock(day.councils[0].start),
        clock(day.councils.at(-1)!.end),
        day.councils.map((c) => name.classes([c.classId])).join(", "),
        day.waiting,
      ]),
    );
  return withBrand(
    [
      {
        name: "Klassenraden",
        frozenRows: 1,
        landscape: true,
        widths: [28, 10, 10, 12, 70],
        rows: [
          kop(["Datum", "Van", "Tot", "Klas", "Leerkrachten"]),
          ...slots.map((s): SheetCell[] => {
            const session = sessions.get(s.sessionId)!;
            const t = slotTime(session, plan.minutes, s.index);
            return [longDate(session.date), clock(t.start), clock(t.end), name.classes([s.classId]), name.teachers(councilMembers(data, s.classId))];
          }),
          ...missing.map((c): SheetCell[] => ["nog geen plaats", "", "", c.name, name.teachers(councilMembers(data, c.id))]),
        ],
      },
      {
        name: "Per leerkracht",
        frozenRows: 1,
        widths: [24, 28, 10, 10, 40, 12],
        rows: [kop(["Leerkracht", "Datum", "Van", "Tot", "Klassen", "Wachten (klassenraden)"]), ...perTeacher],
      },
    ],
    brand,
  );
}

/** Het oudercontact: per leerkracht de gesprekken na elkaar, en per gezin wanneer het bij wie moet zijn. */
export function parentEveningSheets(data: SchoolData, e: ParentEvening, brand?: SheetBrand): SheetSpec[] {
  const name = namesOf(data);
  const families = new Map(e.families.map((f) => [f.id, f]));
  const room = (teacherId: string) => {
    const id = data.teachers.find((t) => t.id === teacherId)?.home_room_id;
    return id ? (data.rooms.find((r) => r.id === id)?.name ?? "") : "";
  };
  const byTeacher = [...e.meetings].sort(
    (a, b) => name.teacher(a.teacherId).localeCompare(name.teacher(b.teacherId), "nl") || a.index - b.index,
  );
  const familiesSorted = [...e.families].sort(
    (a, b) => name.classes(a.classId ? [a.classId] : []).localeCompare(name.classes(b.classId ? [b.classId] : []), "nl") || a.label.localeCompare(b.label, "nl"),
  );
  return withBrand(
    [
      {
        name: "Per leerkracht",
        frozenRows: 1,
        widths: [24, 12, 8, 8, 22, 10],
        rows: [
          kop(["Leerkracht", "Lokaal", "Van", "Tot", "Leerling", "Klas"]),
          ...byTeacher.map((m): SheetCell[] => {
            const f = families.get(m.familyId);
            const t = meetingTime(e, m.index);
            return [name.teacher(m.teacherId), room(m.teacherId), clock(t.start), clock(t.end), f?.label ?? "", f?.classId ? name.classes([f.classId]) : ""];
          }),
        ],
      },
      {
        name: "Per gezin",
        frozenRows: 1,
        widths: [22, 10, 8, 8, 24, 12],
        rows: [
          kop(["Leerling", "Klas", "Van", "Tot", "Leerkracht", "Lokaal"]),
          ...familiesSorted.flatMap((f) =>
            familySchedule(e, f.id).meetings.map((m): SheetCell[] => [
              f.label,
              f.classId ? name.classes([f.classId]) : "",
              clock(m.start),
              clock(m.end),
              name.teacher(m.teacherId),
              room(m.teacherId),
            ]),
          ),
        ],
      },
    ],
    brand,
  );
}

/** Het examenrooster: een raster met de momenten onder elkaar en de klassen naast elkaar, en een lijst. */
export function examSheets(data: SchoolData, plan: ExamPlan, brand?: SheetBrand): SheetSpec[] {
  const name = namesOf(data);
  const moments = sortedMoments(plan);
  const classes = data.classes.filter((c) => plan.exams.some((e) => e.classIds.includes(c.id)));
  const slotOf = new Map(plan.slots.map((s) => [s.examId, s.momentId]));
  const order = new Map(moments.map((m, i) => [m.id, i]));
  const placed = plan.exams
    .filter((e) => order.has(slotOf.get(e.id) ?? ""))
    .sort((a, b) => order.get(slotOf.get(a.id)!)! - order.get(slotOf.get(b.id)!)! || name.classes(a.classIds).localeCompare(name.classes(b.classIds), "nl"));
  const missing = plan.exams.filter((e) => !order.has(slotOf.get(e.id) ?? ""));
  const momentOf = new Map(moments.map((m) => [m.id, m]));
  return withBrand(
    [
      {
        name: "Examenrooster",
        frozenRows: 1,
        landscape: true,
        widths: [28, 12, ...classes.map(() => 16)],
        rows: [
          kop(["Datum", "Dagdeel", ...classes.map((c) => c.name)]),
          ...moments.map((m): SheetCell[] => [
            longDate(m.date),
            m.part,
            ...classes.map((c) =>
              plan.exams
                .filter((e) => slotOf.get(e.id) === m.id && e.classIds.includes(c.id))
                .map((e) => e.subject)
                .join(", "),
            ),
          ]),
        ],
      },
      {
        name: "Lijst",
        frozenRows: 1,
        widths: [28, 12, 22, 30],
        rows: [
          kop(["Datum", "Dagdeel", "Vak", "Klassen"]),
          ...placed.map((e): SheetCell[] => {
            const m = momentOf.get(slotOf.get(e.id)!)!;
            return [longDate(m.date), m.part, e.subject, name.classes(e.classIds)];
          }),
          ...missing.map((e): SheetCell[] => ["nog geen moment", "", e.subject, name.classes(e.classIds)]),
        ],
      },
      ...(plan.duties?.length || plan.rooms?.length
        ? [
            {
              name: "Toezichten en lokalen",
              frozenRows: 1,
              widths: [28, 12, 12, 22, 18, 24],
              rows: [
                kop(["Datum", "Dagdeel", "Klas", "Vak", "Lokaal", "Toezicht"]),
                ...examSeats(plan)
                  .filter((x) => momentOf.has(x.momentId))
                  .sort((a, b) => order.get(a.momentId)! - order.get(b.momentId)! || name.classes([a.classId]).localeCompare(name.classes([b.classId]), "nl"))
                  .map((x): SheetCell[] => {
                    const m = momentOf.get(x.momentId)!;
                    const duty = plan.duties!.find((d) => d.momentId === x.momentId && d.classId === x.classId);
                    const room = examRoomOf(plan, x.momentId, x.classId);
                    return [
                      longDate(m.date),
                      m.part,
                      name.classes([x.classId]),
                      plan.exams.find((e) => e.id === x.examId)?.subject ?? "",
                      room ? name.room(room) : "",
                      duty ? name.teacher(duty.teacherId) : "nog niemand",
                    ];
                  }),
              ],
            } satisfies SheetSpec,
          ]
        : []),
    ],
    brand,
  );
}
