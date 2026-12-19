// "Mijn dag": alles wat één leerkracht op één datum heeft, in de volgorde van de dag. Lessen uit het
// gepubliceerde rooster, wat er door afwezigheden en vrije dagen verandert, overgenomen lessen,
// toezichten, begeleiding van leerlingen en reservaties van lokalen.
import { classTestKindLabels, type ClassTest } from "./class-tests";
import type { Booking } from "./bookings";
import { carePlanOn, onlyClasses, type CarePlan } from "./care";
import { isStandby, meetingsOn, type MeetingPlan } from "./meetings";
import { clock, councilMembers, councilsOn, type CouncilPlan } from "./councils";
import { breakName, breakNeedsPeriod, breaksOf, type DutyPlan } from "./duties";
import { activitiesOn, type ActivityPlan } from "./activities";
import { onStage, visitsOn, type StagePlan } from "./stages";
import { examRoomOf, teacherExamDuties, teacherExams, type ExamPlan } from "./exams";
import { teacherSchedule, type ParentEvening } from "./parent-evening";
import { freeDay, freeFor, holidaysOf, onWeekday, parseIsoDate, partOfPeriod } from "./holidays";
import {
  absentAt,
  affectedCovers,
  affectedDuties,
  affectedLessons,
  careOn,
  dayIndexOf,
  relevantCoverSubstitutions,
  relevantDutySubstitutions,
  relevantSubstitutions,
  schoolOpen,
  substitutionKindLabels,
  taskFor,
  type Absence,
  type SubstitutionDay,
  weekOn,
  withMoves,
} from "./substitutions";
import type { SchoolData } from "./school-schema";
import type { Placement } from "./types";
import { inWeek } from "./weeks";
import { studentKey } from "./students";

export type DayEntryKind = "les" | "overname" | "toezicht" | "begeleiding" | "overleg" | "permanentie" | "reservatie" | "klassenraad" | "oudercontact" | "examen" | "activiteit" | "toets" | "stagebezoek";

/** Hoe een onderdeel van de dag ervoor staat: zoals gepland, valt weg, of komt er vandaag bij. */
export type DayEntryStatus = "gewoon" | "vervalt" | "erbij";

export type DayEntry = {
  key: string;
  // Plaats in de dag: lesuur p is 2p, de pauze na lesuur p is 2p + 1 (voor de eerste les: -1).
  at: number;
  when: string;
  kind: DayEntryKind;
  title: string;
  place: string;
  status: DayEntryStatus;
  note: string;
};

export type MyDay = {
  // Waarom er vandaag helemaal geen les is (weekend, vakantie), of null.
  closed: string | null;
  // De afwezigheid van deze leerkracht op die dag, als die gemeld is.
  absence: Absence | null;
  entries: DayEntry[];
  // Alleen voor een klastitularis in Mijn week: wie van de klas die dag (een tijd) niet in de klas is.
  classPupils?: ClassPupilToday[];
};

export type MyDayInput = {
  day: SubstitutionDay;
  duties: DutyPlan | null;
  care: CarePlan | null;
  bookings: Booking[];
  // Het plan voor de klassenraden: een klassenraad op deze dag komt na de lessen.
  councils?: CouncilPlan | null;
  // Het oudercontact: de gesprekken van deze leerkracht als het op deze dag valt.
  parentEvening?: ParentEvening | null;
  // Het examenrooster: examens van de eigen vakken op deze dag.
  exams?: ExamPlan | null;
  // Uitstappen en andere activiteiten: wie begeleidt, ziet ze bovenaan.
  activities?: ActivityPlan | null;
  // Overleg (MDO, klasteam, vakgroep) op vaste lesuren.
  meetings?: MeetingPlan | null;
  // Toetsen en taken die deze leerkracht op deze dag zette (de toetsenkalender).
  tests?: ClassTest[];
  // Stages: de stagebezoeken van deze leerkracht op deze dag.
  stages?: StagePlan | null;
  // Bij een les: welke leerlingen uit de klas zijn (begeleiding, stage). Niet in het agenda-abonnement, dat
  // bij Google of Microsoft terechtkomt.
  pupilsOut?: boolean;
};

const ord = (n: number) => `${n}${n === 1 || n === 8 || n >= 20 ? "ste" : "de"}`;

/** Alles van één leerkracht op één datum. `bookings` zijn de reservaties van het account dat bij die leerkracht hoort. */
export function myDay(data: SchoolData, placements: Placement[], teacherId: string, date: string, input: MyDayInput): MyDay {
  placements = withMoves(data, placements, date, input.day.moves);
  // Alleen de begeleiding die op deze datum loopt.
  if (input.care) input = { ...input, care: carePlanOn(input.care, date) };
  const index = dayIndexOf(data.grid, date);
  const d = parseIsoDate(date);
  if (index === null || !d) return { closed: "Op deze dag is er geen les.", absence: null, entries: [] };
  if (!data.grid.periods.some((_, p) => schoolOpen(data, date, p))) {
    const holiday = freeDay(holidaysOf(data.grid), d);
    return { closed: holiday ? `${holiday.name}: geen les.` : "Op deze dag is er geen les.", absence: null, entries: [] };
  }

  const name = (id: string | null) => data.teachers.find((t) => t.id === id)?.name ?? "iemand";
  const classNames = (ids: string[]) => ids.map((id) => data.classes.find((c) => c.id === id)?.name ?? "?").join(", ");
  const roomName = (id: string) => data.rooms.find((r) => r.id === id)?.name ?? "";
  const periodWhen = (p: number) => `${ord(p + 1)} lesuur${data.grid.periods[p] ? `, ${data.grid.periods[p]}` : ""}`;
  const { absences, substitutions } = input.day;
  const absence = absences.find((a) => a.teacherId === teacherId) ?? null;
  const entries: DayEntry[] = [];

  // Eigen lessen: wat er staat, of waarom het wegvalt.
  const affected = affectedLessons(data, placements, date, absences);
  const decided = relevantSubstitutions(affected, substitutions);
  const decisionOf = (lessonId: string, period: number) => decided.find((s) => s.lessonId === lessonId && s.period === period) ?? null;
  const week = weekOn(data, date);
  const holidays = holidaysOf(data.grid);
  const lessons = new Map(data.lessons.map((l) => [l.id, l]));
  // Wie er in de eigen les niet is: leerlingen bij begeleiding (die doorgaat) en leerlingen op stage. Alleen initialen.
  const careCancelled = new Set(input.care ? careOn(data, input.care, date, absences, input.stages ?? null).cancelled.map((c) => c.slot) : []);
  const careItems = new Map((input.care?.items ?? []).map((i) => [i.id, i]));
  const outOfClass = (classIds: string[], period: number): string[] => {
    if (input.pupilsOut === false) return [];
    const care = (input.care?.slots ?? [])
      .filter((s) => s.day === index && s.period === period && !careCancelled.has(s))
      .flatMap((s) => {
        const item = careItems.get(s.itemId);
        return item && !item.inClass && item.staffId !== teacherId && item.classIds.some((c) => classIds.includes(c)) ? [`${item.label} (bij ${name(item.staffId)})`] : [];
      });
    // Leerlingen die op dit lesuur elke week niet op school zijn (bv. deeltijds).
    const notThere = [
      ...new Set((input.care?.away ?? []).filter((a) => classIds.includes(a.classId) && a.slots.some((s) => s.day === index && s.period === period)).map((a) => a.label)),
    ];
    // Begeleiding in de klas: de begeleider komt in de les (zonder de leerling te noemen).
    const helpers = [
      ...new Set(
        (input.care?.slots ?? [])
          .filter((s) => s.day === index && s.period === period && !careCancelled.has(s))
          .flatMap((s) => {
            const item = careItems.get(s.itemId);
            return item?.inClass && item.staffId !== teacherId && item.classIds.some((c) => classIds.includes(c)) ? [name(item.staffId)] : [];
          }),
      ),
    ];
    const stage = [
      ...new Set(
        (input.stages?.placements ?? [])
          .filter((sp) => classIds.includes(sp.classId) && onStage(data, input.stages ?? null, sp.label, [sp.classId], date)?.id === sp.id)
          .map((sp) => sp.label),
      ),
    ];
    const sentence = (t: string) => (t.endsWith(".") ? t : `${t}.`);
    return [
      care.length > 0 ? sentence(`Uit de klas: ${care.join(", ")}`) : "",
      stage.length > 0 ? sentence(`Op stage: ${stage.join(", ")}`) : "",
      notThere.length > 0 ? sentence(`Niet op school: ${notThere.join(", ")}`) : "",
      helpers.length > 0 ? `Begeleiding in de klas: ${helpers.join(" en ")}.` : "",
    ].filter(Boolean);
  };
  for (const p of placements) {
    const lesson = lessons.get(p.lesson_id);
    if (p.day !== index || !lesson || !lesson.teacher_ids.includes(teacherId) || !inWeek(lesson, week) || !schoolOpen(data, date, p.period)) continue;
    const base = {
      key: `les:${lesson.id}@${p.period}`,
      at: p.period * 2,
      when: periodWhen(p.period),
      kind: "les" as const,
      title: `${lesson.subject} ${classNames(lesson.class_ids)}`,
      place: roomName(p.room_id),
    };
    if (freeFor(holidays, d, partOfPeriod(data.grid, p.period), lesson.class_ids)) {
      const why = holidays.find((h) => h.class_ids?.some((c) => lesson.class_ids.includes(c)) && h.start <= date && date <= h.end && onWeekday(h, date));
      entries.push({ ...base, status: "vervalt", note: `De klas is niet op school${why ? ` (${why.name})` : ""}.` });
      continue;
    }
    if (absentAt(data.grid, absences, teacherId, p.period)) {
      const s = decisionOf(lesson.id, p.period);
      const others = lesson.teacher_ids.filter((t) => t !== teacherId && !absentAt(data.grid, absences, t, p.period));
      const note = !s
        ? others.length > 0
          ? `${others.map(name).join(" en ")} is er wel.`
          : "Nog niet geregeld."
        : s.kind === "vervalt" || !s.substituteId
          ? "De les vervalt."
          : `${s.kind === "opvang" ? "Opvang door" : "Vervangen door"} ${name(s.substituteId)}.`;
      entries.push({ ...base, status: "vervalt", note: `Je bent afwezig gemeld. ${note}` });
      continue;
    }
    const away = lesson.teacher_ids.filter((t) => t !== teacherId && absentAt(data.grid, absences, t, p.period));
    const moved = (input.day.moves ?? []).find((m) => m.lessonId === lesson.id && m.to === p.period);
    const swappedWith = moved?.swap ? data.lessons.find((l) => l.id === moved.swap) : undefined;
    const movedNote = !moved
      ? ""
      : moved.from === moved.to
        ? "Vandaag in een ander lokaal."
        : swappedWith
          ? `Vandaag geruild met ${swappedWith.subject}${swappedWith.teacher_ids.length ? ` van ${swappedWith.teacher_ids.map(name).join(" en ")}` : ""}: van het ${ord(moved.from + 1)} lesuur.`
          : `Vandaag verschoven van het ${ord(moved.from + 1)} lesuur.`;
    const notes = [movedNote, away.length > 0 ? `${away.map(name).join(" en ")} is afwezig.` : "", ...outOfClass(lesson.class_ids, p.period)].filter(Boolean);
    entries.push({ ...base, status: moved ? "erbij" : "gewoon", note: notes.join(" ") });
  }

  // Lessen die deze leerkracht vandaag overneemt.
  for (const s of decided) {
    if (s.substituteId !== teacherId || s.kind === "vervalt") continue;
    const a = affected.find((x) => x.lesson.id === s.lessonId && x.period === s.period);
    if (!a) continue;
    entries.push({
      key: `overname:${s.lessonId}@${s.period}`,
      at: s.period * 2,
      when: periodWhen(s.period),
      kind: "overname",
      title: `${a.lesson.subject} ${classNames(a.lesson.class_ids)}`,
      place: roomName(a.roomId),
      status: "erbij",
      note: [
        `${substitutionKindLabels[s.kind]} voor ${a.absent.map(name).join(" en ")}${s.note ? `: ${s.note}` : ""}.${taskFor(input.day, s.lessonId, s.period) ? ` Opdracht: ${taskFor(input.day, s.lessonId, s.period)}` : ""}`,
        ...outOfClass(a.lesson.class_ids, s.period),
      ].join(" "),
    });
  }

  // Toezichten: de eigen (tenzij afwezig) en die je overneemt.
  if (input.duties) {
    const plan = input.duties;
    const breaks = breaksOf(data.grid).filter((b) => b.day === index);
    const hit = affectedDuties(data, plan, date, absences);
    const dutyDecided = relevantDutySubstitutions(hit, input.day.duties);
    const postName = (id: string) => plan.posts.find((p) => p.id === id)?.name ?? "";
    for (const a of plan.assignments) {
      if (a.day !== index || !a.teacherIds.includes(teacherId) || !breaks.some((b) => b.after === a.after)) continue;
      if (!schoolOpen(data, date, breakNeedsPeriod(data.grid, a))) continue;
      const mineHit = hit.find((h) => h.post.id === a.postId && h.after === a.after && h.absent.includes(teacherId));
      const decision = mineHit ? dutyDecided.find((x) => x.postId === a.postId && x.after === a.after) : null;
      entries.push({
        key: `toezicht:${a.postId}@${a.after}`,
        at: a.after * 2 + 1,
        when: breakName(data.grid, a.after),
        kind: "toezicht",
        title: `Toezicht ${postName(a.postId)}`,
        place: "",
        status: mineHit ? "vervalt" : "gewoon",
        note: mineHit ? `Je bent afwezig gemeld. ${decision?.substituteId ? `${name(decision.substituteId)} neemt over.` : "Nog niet geregeld."}` : "",
      });
    }
    for (const x of dutyDecided) {
      if (x.substituteId !== teacherId) continue;
      const h = hit.find((y) => y.post.id === x.postId && y.after === x.after);
      entries.push({
        key: `toezicht-overname:${x.postId}@${x.after}`,
        at: x.after * 2 + 1,
        when: breakName(data.grid, x.after),
        kind: "toezicht",
        title: `Toezicht ${postName(x.postId)}`,
        place: "",
        status: "erbij",
        note: `Je neemt over van ${h ? h.absent.map(name).join(" en ") : "een collega"}.`,
      });
    }
  }

  // Opvang van een klas op een springuur (bij Toezichten), als de klas dan nog altijd geen les heeft.
  for (const c of input.duties?.covers ?? []) {
    if (c.teacherId !== teacherId || c.day !== index || (c.week && c.week !== week) || !schoolOpen(data, date, c.period)) continue;
    const hasLesson = placements.some((p) => p.day === index && p.period === c.period && inWeek(lessons.get(p.lesson_id) ?? {}, week) && lessons.get(p.lesson_id)?.class_ids.includes(c.classId));
    if (hasLesson || freeFor(holidays, d, partOfPeriod(data.grid, c.period), [c.classId])) continue;
    const away = absentAt(data.grid, absences, teacherId, c.period);
    const taken = away ? (input.day.covers ?? []).find((x) => x.classId === c.classId && x.period === c.period) : undefined;
    entries.push({
      key: `opvang:${c.classId}@${c.period}`,
      at: c.period * 2,
      when: periodWhen(c.period),
      kind: "toezicht",
      title: `Opvang ${classNames([c.classId])}`,
      place: "",
      status: away ? "vervalt" : "gewoon",
      note: !away
        ? "Springuur van de klas."
        : taken?.substituteId
          ? `Je bent afwezig gemeld. ${name(taken.substituteId)} neemt over.`
          : taken
            ? "Je bent afwezig gemeld. Er is niemand nodig."
            : "Je bent afwezig gemeld: de klas heeft dan iemand anders nodig.",
    });
  }
  // Opvang die deze leerkracht vandaag overneemt van een afwezige collega.
  if (input.duties) {
    const hit = affectedCovers(data, placements, input.duties, date, absences);
    for (const x of relevantCoverSubstitutions(hit, input.day.covers)) {
      if (x.substituteId !== teacherId) continue;
      const h = hit.find((y) => y.classId === x.classId && y.period === x.period);
      entries.push({
        key: `opvang-overname:${x.classId}@${x.period}`,
        at: x.period * 2,
        when: periodWhen(x.period),
        kind: "toezicht",
        title: `Opvang ${classNames([x.classId])}`,
        place: "",
        status: "erbij",
        note: `Springuur van de klas. Je neemt over van ${h ? name(h.absent) : "een collega"}.`,
      });
    }
  }

  // Begeleiding van leerlingen door deze leerkracht.
  if (input.care) {
    const careNote = { "begeleider afwezig": "Je bent afwezig gemeld.", "klas niet op school": "De klas is niet op school.", "leerling op stage": "De leerling is op stage." };
    const { cancelled } = careOn(data, input.care, date, absences, input.stages ?? null);
    const items = new Map(input.care.items.map((i) => [i.id, i]));
    for (const slot of input.care.slots) {
      const item = items.get(slot.itemId);
      if (!item || item.staffId !== teacherId || slot.day !== index || !schoolOpen(data, date, slot.period)) continue;
      const off = cancelled.find((c) => c.slot === slot);
      entries.push({
        key: `begeleiding:${item.id}@${slot.period}`,
        at: slot.period * 2,
        when: periodWhen(slot.period),
        kind: "begeleiding",
        title: item.inClass ? `Begeleiding ${item.label} in de klas` : `Begeleiding ${item.label}`,
        place: [item.roomId && !item.inClass ? (data.rooms.find((r) => r.id === item.roomId)?.name ?? "") : "", classNames(item.classIds)].filter(Boolean).join(", "),
        status: off ? "vervalt" : "gewoon",
        note: off ? careNote[off.why] : "",
      });
    }
  }

  // Overleg van deze leerkracht.
  for (const { meeting, period } of meetingsOn(data, input.meetings ?? null, date)) {
    if (!meeting.staffIds.includes(teacherId)) continue;
    // Niet beschikbaar op dat uur (bv. deeltijds): dan is dit overleg niet voor deze leerkracht.
    if (data.teachers.find((t) => t.id === teacherId)?.unavailable.some((u) => u.day === index && u.period === period)) continue;
    const off = absentAt(data.grid, absences, teacherId, period);
    entries.push({
      key: `overleg:${meeting.id}@${period}`,
      at: period * 2,
      when: periodWhen(period),
      kind: isStandby(meeting) ? "permanentie" : "overleg",
      title: meeting.name,
      place: "",
      status: off ? "vervalt" : "gewoon",
      note: off ? "Je bent afwezig gemeld." : isStandby(meeting) ? "Je staat klaar om te vervangen." : `Met ${meeting.staffIds.filter((id) => id !== teacherId).map(name).join(", ")}.`,
    });
  }

  // Reservaties van lokalen.
  for (const b of input.bookings) {
    if (b.date !== date) continue;
    entries.push({
      key: `reservatie:${b.id}`,
      at: b.period * 2,
      when: periodWhen(b.period),
      kind: "reservatie",
      title: `${roomName(b.roomId) || "Lokaal"} gereserveerd`,
      place: roomName(b.roomId),
      status: "gewoon",
      note: b.note,
    });
  }

  // Klassenraden, na de lessen.
  if (input.councils) {
    for (const day of councilsOn(data, input.councils, teacherId, date)) {
      day.councils.forEach((c, i) => {
        const others = councilMembers(data, c.classId).length - 1;
        entries.push({
          key: `klassenraad:${c.classId}`,
          at: data.grid.periods.length * 2 + i,
          when: `${clock(c.start)} tot ${clock(c.end)}`,
          kind: "klassenraad",
          title: `Klassenraad ${classNames([c.classId])}`,
          place: "",
          status: "gewoon",
          note: others > 0 ? `Met ${others} ${others === 1 ? "collega" : "collega's"}.` : "",
        });
      });
    }
  }

  // Oudercontact, na de lessen: één onderdeel met het eerste en het laatste gesprek.
  const evening = input.parentEvening;
  if (evening && evening.date === date) {
    const talks = teacherSchedule(evening, teacherId);
    if (talks.length > 0) {
      entries.push({
        key: "oudercontact",
        at: data.grid.periods.length * 2 + 50,
        when: `${clock(talks[0].start)} tot ${clock(talks.at(-1)!.end)}`,
        kind: "oudercontact",
        title: evening.name || "Oudercontact",
        place: "",
        status: "gewoon",
        note: `${talks.length === 1 ? "1 gesprek" : `${talks.length} gesprekken`}.`,
      });
    }
  }

  // Examens van de eigen vakken: in de voormiddag voor het eerste lesuur, in de namiddag na de middag.
  const examPlaces = (momentId: string, classIds: string[]) =>
    [...new Set(classIds.map((c) => examRoomOf(input.exams!, momentId, c)).filter((r): r is string => !!r))]
      .map((r) => data.rooms.find((x) => x.id === r)?.name ?? "")
      .join(", ");
  if (input.exams) {
    for (const { moment, exam } of teacherExams(data, input.exams, teacherId)) {
      if (moment.date !== date) continue;
      const afterLunch = (data.grid.lunch_after ?? Math.ceil(data.grid.periods.length / 2) - 1) + 1;
      entries.push({
        key: `examen:${exam.id}`,
        at: moment.part === "voormiddag" ? -2 : afterLunch * 2 - 1,
        when: moment.part,
        kind: "examen",
        title: `Examen ${exam.subject} ${classNames(exam.classIds)}`,
        place: examPlaces(moment.id, exam.classIds),
        status: "gewoon",
        note: "",
      });
    }
    // Toezicht houden bij een klas die examen heeft.
    const subjectsAt = (momentId: string, classId: string) =>
      input.exams!.exams
        .filter((e) => e.classIds.includes(classId) && input.exams!.slots.some((s) => s.examId === e.id && s.momentId === momentId))
        .map((e) => e.subject)
        .join(", ");
    for (const { moment, classId } of teacherExamDuties(input.exams, teacherId)) {
      if (moment.date !== date) continue;
      const afterLunch = (data.grid.lunch_after ?? Math.ceil(data.grid.periods.length / 2) - 1) + 1;
      entries.push({
        key: `examentoezicht:${moment.id}:${classId}`,
        at: moment.part === "voormiddag" ? -2 : afterLunch * 2 - 1,
        when: moment.part,
        kind: "examen",
        title: `Toezicht examen ${classNames([classId])}`,
        place: examPlaces(moment.id, [classId]),
        status: "erbij",
        note: subjectsAt(moment.id, classId),
      });
    }
  }

  // Een activiteit die deze leerkracht begeleidt: bovenaan (of na de middag voor een namiddag).
  for (const a of activitiesOn(input.activities ?? null, date)) {
    if (!a.teacherIds.includes(teacherId)) continue;
    const afterLunch = (data.grid.lunch_after ?? Math.ceil(data.grid.periods.length / 2) - 1) + 1;
    const others = a.teacherIds.filter((t) => t !== teacherId).map((t) => data.teachers.find((x) => x.id === t)?.name ?? "");
    entries.push({
      key: `activiteit:${a.id}`,
      at: a.part === "namiddag" ? afterLunch * 2 - 1 : -3,
      when: a.part ?? "hele dag",
      kind: "activiteit",
      title: a.name,
      place: "",
      status: "erbij",
      note: [a.classIds.length ? `Je begeleidt ${classNames(a.classIds)}` : "Je begeleidt", others.length ? `met ${others.join(", ")}` : ""].filter(Boolean).join(" ") + ".",
    });
  }

  // Stagebezoeken: op de lesuren waarop de leerkracht vrij is om op bezoek te gaan.
  for (const { visit, placement } of visitsOn(input.stages ?? null, date, teacherId)) {
    entries.push({
      key: `stagebezoek:${visit.id}`,
      at: visit.from * 2,
      when: visit.from === visit.to ? periodWhen(visit.from) : `${ord(visit.from + 1)} tot ${ord(visit.to + 1)} lesuur`,
      kind: "stagebezoek",
      title: `Stagebezoek ${placement.label} (${classNames([placement.classId])})`,
      place: [placement.place, placement.town].filter(Boolean).join(", "),
      status: "erbij",
      note: "",
    });
  }

  // De eigen toetsen en taken van die dag: bij het lesuur, of bovenaan als het lesuur niet vastligt.
  for (const t of input.tests ?? []) {
    if (t.date !== date || t.teacherId !== teacherId) continue;
    entries.push({
      key: `toets:${t.id}`,
      at: t.period !== null ? t.period * 2 : -2,
      when: t.period !== null ? `${ord(t.period + 1)} lesuur` : "vandaag",
      kind: "toets",
      title: `${classTestKindLabels[t.kind]} ${t.subject} ${classNames(t.classIds)}`,
      place: "",
      status: "gewoon",
      note: t.title,
    });
  }

  const order: Record<DayEntryKind, number> = { activiteit: -1, toets: 9, les: 0, overname: 1, begeleiding: 2, overleg: 3, permanentie: 3, reservatie: 4, toezicht: 5, klassenraad: 6, oudercontact: 7, examen: 8, stagebezoek: 2 };
  entries.sort((a, b) => a.at - b.at || order[a.kind] - order[b.kind] || a.title.localeCompare(b.title, "nl"));
  return { closed: null, absence, entries };
}

export type ClassPupilToday = { label: string; classIds: string[]; classes: string; lines: string[] };

/** "1ste lesuur", "1ste en 2de lesuur", "1ste, 2de en 3de lesuur". */
function periodsText(periods: number[]): string {
  const names = [...new Set(periods)].sort((a, b) => a - b).map((p) => ord(p + 1));
  return `${names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} en ${names.at(-1)}`} lesuur`;
}

/**
 * Voor de klastitularis bij Mijn dag: welke leerlingen van de eigen klas(sen) op deze datum begeleiding buiten de
 * klas hebben, op stage zijn of niet op school zijn, de hele dag (niet alleen in de eigen lessen). Alleen initialen.
 */
export function classToday(
  data: SchoolData,
  classIds: string[],
  date: string,
  input: { care: CarePlan | null; stages: StagePlan | null; absences: Absence[] },
): ClassPupilToday[] {
  const index = dayIndexOf(data.grid, date);
  if (index === null || classIds.length === 0) return [];
  const open = data.grid.periods.map((_, p) => schoolOpen(data, date, p));
  if (!open.some(Boolean)) return [];
  const name = (id: string) => data.teachers.find((t) => t.id === id)?.name ?? "iemand";
  const out = new Map<string, ClassPupilToday>();
  const pupil = (label: string, ids: string[]) => {
    const key = `${studentKey(label)}@${[...ids].sort().join(",")}`;
    if (!out.has(key)) out.set(key, { label, classIds: ids, classes: ids.map((c) => data.classes.find((k) => k.id === c)?.name ?? "?").join(" en "), lines: [] });
    return out.get(key)!;
  };

  const plan = input.care ? onlyClasses(carePlanOn(input.care, date), classIds) : null;
  if (plan) {
    const cancelled = new Map(careOn(data, plan, date, input.absences, input.stages).cancelled.map((c) => [c.slot, c.why]));
    for (const item of plan.items) {
      const slots = plan.slots.filter((sl) => sl.itemId === item.id && sl.day === index && open[sl.period]);
      // Op stage of de klas niet op school: dat staat al bij de leerling of geldt voor de hele klas.
      const going = slots.filter((sl) => !cancelled.has(sl));
      const staffAway = slots.filter((sl) => cancelled.get(sl) === "begeleider afwezig");
      const where = item.inClass ? "in de klas" : "uit de klas";
      if (going.length > 0) pupil(item.label, item.classIds).lines.push(`Bij ${name(item.staffId)} ${where}: ${periodsText(going.map((sl) => sl.period))}.`);
      if (staffAway.length > 0) pupil(item.label, item.classIds).lines.push(`Geen begeleiding bij ${name(item.staffId)} (${periodsText(staffAway.map((sl) => sl.period))}): de begeleider is afwezig.`);
    }
  }
  for (const sp of input.stages?.placements ?? []) {
    if (!classIds.includes(sp.classId) || onStage(data, input.stages, sp.label, [sp.classId], date)?.id !== sp.id) continue;
    pupil(sp.label, [sp.classId]).lines.unshift(`Op stage bij ${sp.place}${sp.town ? ` in ${sp.town}` : ""}.`);
  }
  for (const a of input.care?.away ?? []) {
    if (!classIds.includes(a.classId)) continue;
    const periods = a.slots.filter((sl) => sl.day === index && open[sl.period]).map((sl) => sl.period);
    if (periods.length === 0) continue;
    const whole = open.every((o, p) => !o || periods.includes(p));
    pupil(a.label, [a.classId]).lines.unshift(whole ? "Niet op school, de hele dag." : `Niet op school: ${periodsText(periods)}.`);
  }
  const classOrder = new Map(data.classes.map((c, i) => [c.id, i]));
  const rank = (p: ClassPupilToday) => Math.min(...p.classIds.map((c) => classOrder.get(c) ?? Infinity));
  return [...out.values()].filter((p) => p.lines.length > 0).sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label, "nl"));
}

/** Een korte samenvatting voor bovenaan: hoeveel lessen, wat er bijkomt en wat wegvalt. */
export function daySummary(day: MyDay): string {
  if (day.closed) return day.closed;
  const lessons = day.entries.filter((e) => (e.kind === "les" || e.kind === "overname") && e.status !== "vervalt").length;
  const extra = day.entries.filter((e) => e.kind === "overname").length;
  const off = day.entries.filter((e) => e.status === "vervalt").length;
  const parts = [lessons === 0 ? "geen lessen" : lessons === 1 ? "1 les" : `${lessons} lessen`];
  if (extra > 0) parts[0] += `, waarvan ${extra} ${extra === 1 ? "overname" : "overnames"}`;
  if (off > 0) parts.push(`${off} ${off === 1 ? "onderdeel valt" : "onderdelen vallen"} weg`);
  return `${parts.join(", ")}.`.replace(/^./, (c) => c.toUpperCase());
}
