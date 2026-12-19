// De lessentabel: vakken als rijen, klassen als kolommen, in elk vak het aantal lesuren en de
// leerkracht. Zo denkt een roostermaker die vanaf nul begint: eerst de klassen en hun vakken,
// dan wie wat geeft. Zuivere functies; elke bewerking geeft een nieuwe kopie terug.
import { maxBlocks, blockSize } from "./blocks";
import { blankLesson, newId } from "./school-edit";
import type { SchoolData } from "./school-schema";
import type { Lesson, SchoolClass } from "./types";
import { busiestWeekHours } from "./weeks";

const key = (text: string) => text.trim().toLocaleLowerCase("nl");

/** Zelfde vak? Hoofdletters en spaties vooraan of achteraan tellen niet. */
export const sameSubject = (a: string, b: string): boolean => key(a) === key(b);

/** De vakken van de school in de volgorde waarin ze voor het eerst voorkomen, met `extra` (nog zonder les) achteraan. */
export function tableSubjects(data: Pick<SchoolData, "lessons">, extra: string[] = []): string[] {
  const seen = new Set<string>();
  const subjects: string[] = [];
  for (const name of [...data.lessons.map((l) => l.subject), ...extra]) {
    const k = key(name);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    subjects.push(name.trim());
  }
  return subjects;
}

export type TableCell = {
  /** Alle lesopdrachten van dit vak waar deze klas bij hoort. */
  lessons: Lesson[];
  /** Lesuren in de drukste week. */
  hours: number;
  /** De ene gewone lesopdracht die je hier kan aanpassen, of null. */
  own: Lesson | null;
  /** Leeg of één gewone lesopdracht: hier kan je uren en leerkracht invullen. */
  editable: boolean;
  /** Waarom het vak hier niet aan te passen is. */
  note: string | null;
};

/** Een gewone lesopdracht: één klas, hoogstens één leerkracht, elke week, geen cluster. */
// Gewoon: één klas, elke week, geen cluster, en een leerkracht met hoogstens één
// begeleider erbij (twee volwassenen in de klas, zoals in het buitengewoon onderwijs).
const plain = (lesson: Lesson): boolean =>
  lesson.class_ids.length === 1 && lesson.teacher_ids.length <= 2 && !lesson.cluster && !lesson.week;

export function tableCell(data: Pick<SchoolData, "lessons">, subject: string, classId: string): TableCell {
  const lessons = data.lessons.filter((l) => sameSubject(l.subject, subject) && l.class_ids.includes(classId));
  if (lessons.length === 0) return { lessons, hours: 0, own: null, editable: true, note: null };
  const hours = busiestWeekHours(lessons);
  if (lessons.length === 1 && plain(lessons[0])) return { lessons, hours, own: lessons[0], editable: true, note: null };
  const [first] = lessons;
  const note =
    lessons.length > 1
      ? `${lessons.length} lesopdrachten`
      : first.class_ids.length > 1
        ? "samen met een andere klas"
        : first.cluster
          ? `cluster ${first.cluster}`
          : first.week
            ? `alleen in week ${first.week}`
            : "meer dan twee volwassenen";
  return { lessons, hours, own: null, editable: false, note };
}

/** Wie dit vak al geeft, wie het meest eerst: zij staan bovenaan als je een leerkracht kiest. */
export function subjectTeachers(data: Pick<SchoolData, "lessons">, subject: string): string[] {
  const hours = new Map<string, number>();
  for (const lesson of data.lessons) {
    if (!sameSubject(lesson.subject, subject)) continue;
    for (const teacher of lesson.teacher_ids) hours.set(teacher, (hours.get(teacher) ?? 0) + lesson.hours);
  }
  return [...hours.keys()].sort((x, y) => (hours.get(y) ?? 0) - (hours.get(x) ?? 0));
}

/** Een nieuwe les voor dit vak neemt lokaal, blokken en maximum per dag over van een klas die het vak al heeft. */
function newLesson(data: SchoolData, subject: string, classId: string, teacherId: string | null, hours: number): Lesson {
  const like = data.lessons.find((l) => sameSubject(l.subject, subject) && plain(l));
  const lesson: Lesson = { ...blankLesson(teacherId, classId), subject: like?.subject ?? subject.trim(), hours };
  if (!like) return lesson;
  lesson.room_type = like.room_type;
  if (like.room_ids?.length) lesson.room_ids = [...like.room_ids];
  if (like.max_per_day) lesson.max_per_day = like.max_per_day;
  if (like.block_size) lesson.block_size = like.block_size;
  const blocks = Math.min(like.double_periods ?? 0, maxBlocks(hours, blockSize(like)));
  if (blocks > 0) lesson.double_periods = blocks;
  if (like.blocks_same_day && blocks >= 2) lesson.blocks_same_day = true;
  return lesson;
}

const clampHours = (hours: number) => Math.max(0, Math.min(40, Math.round(hours)));

/**
 * Zet het aantal lesuren van een vak voor een klas. Nul haalt de lesopdracht weg. Bestaat ze nog
 * niet, dan komt ze erbij met `teacherId`, of nog zonder leerkracht.
 */
export function setCellHours(data: SchoolData, subject: string, classId: string, rawHours: number, teacherId?: string | null): SchoolData {
  const hours = clampHours(rawHours);
  const cell = tableCell(data, subject, classId);
  if (!cell.editable) return data;
  if (cell.own) {
    const own = cell.own;
    if (hours === 0) return { ...data, lessons: data.lessons.filter((l) => l.id !== own.id) };
    // Minder uren: er passen dan ook minder blokken in.
    const blocks = Math.min(own.double_periods ?? 0, maxBlocks(hours, blockSize(own)));
    return {
      ...data,
      lessons: data.lessons.map((l) => (l.id === own.id ? { ...l, hours, double_periods: blocks, ...(blocks < 2 ? { blocks_same_day: undefined } : {}) } : l)),
    };
  }
  if (hours === 0) return data;
  if (!subject.trim() || !data.classes.some((c) => c.id === classId)) return data;
  const teacher = teacherId && data.teachers.some((t) => t.id === teacherId) ? teacherId : null;
  return { ...data, lessons: [...data.lessons, newLesson(data, subject, classId, teacher, hours)] };
}

/**
 * Kiest de leerkracht van een vak voor een klas; `null` is "nog geen leerkracht". Bestaat de
 * lesopdracht nog niet, dan komt ze er met `hours` lesuren.
 */
export function setCellTeacher(data: SchoolData, subject: string, classId: string, teacherId: string | null, hours = 1): SchoolData {
  const cell = tableCell(data, subject, classId);
  if (!cell.editable || (teacherId !== null && !data.teachers.some((t) => t.id === teacherId))) return data;
  if (cell.own) {
    const own = cell.own;
    // De begeleider blijft staan; zonder leerkracht is er ook geen begeleider.
    const helper = own.teacher_ids[1] && own.teacher_ids[1] !== teacherId ? [own.teacher_ids[1]] : [];
    return { ...data, lessons: data.lessons.map((l) => (l.id === own.id ? { ...l, teacher_ids: teacherId ? [teacherId, ...helper] : [] } : l)) };
  }
  return teacherId === null ? data : setCellHours(data, subject, classId, Math.max(1, hours), teacherId);
}

/** De gewone lesopdrachten van een klas die nog geen leerkracht hebben. */
export function openLessonsOf(data: Pick<SchoolData, "lessons">, classId: string): Lesson[] {
  return data.lessons.filter((l) => plain(l) && l.class_ids[0] === classId && l.teacher_ids.length === 0);
}

/**
 * Geeft alle vakken zonder leerkracht van een klas aan één leerkracht, zoals een
 * klastitularis die de meeste vakken van haar klas geeft. Vakken met een leerkracht
 * blijven zoals ze zijn.
 */
export function assignOpenLessons(data: SchoolData, classId: string, teacherId: string): { data: SchoolData; assigned: number } {
  if (!data.teachers.some((t) => t.id === teacherId)) return { data, assigned: 0 };
  const open = new Set(openLessonsOf(data, classId).map((l) => l.id));
  if (open.size === 0) return { data, assigned: 0 };
  return { data: { ...data, lessons: data.lessons.map((l) => (open.has(l.id) ? { ...l, teacher_ids: [teacherId] } : l)) }, assigned: open.size };
}

/** Zet de tweede volwassene (begeleider of therapeut) bij een les, of haalt die weg. Kan alleen als er al een leerkracht is. */
export function setCellHelper(data: SchoolData, subject: string, classId: string, helperId: string | null): SchoolData {
  const own = tableCell(data, subject, classId).own;
  if (!own || own.teacher_ids.length === 0) return data;
  if (helperId !== null && (helperId === own.teacher_ids[0] || !data.teachers.some((t) => t.id === helperId))) return data;
  const teacher_ids = helperId ? [own.teacher_ids[0], helperId] : [own.teacher_ids[0]];
  return { ...data, lessons: data.lessons.map((l) => (l.id === own.id ? { ...l, teacher_ids } : l)) };
}

/** Hoeveel uren dit vak al heeft in een andere klas: het voorstel voor een nieuwe klas. */
export function usualHours(data: Pick<SchoolData, "lessons">, subject: string): number | null {
  const counts = new Map<number, number>();
  for (const lesson of data.lessons) {
    if (!sameSubject(lesson.subject, subject) || !plain(lesson)) continue;
    counts.set(lesson.hours, (counts.get(lesson.hours) ?? 0) + 1);
  }
  let best: number | null = null;
  for (const [hours, count] of counts) if (best === null || count > (counts.get(best) ?? 0)) best = hours;
  return best;
}

/**
 * Neemt de lessentabel van een klas over voor een andere klas: elk vak dat de eerste klas gewoon
 * heeft en de tweede nog niet. Met `teachers` uit komen de vakken er zonder leerkracht bij.
 */
export function copyClassTable(data: SchoolData, fromId: string, toId: string, teachers = true): { data: SchoolData; copied: number } {
  if (fromId === toId || !data.classes.some((c) => c.id === toId)) return { data, copied: 0 };
  const added: Lesson[] = [];
  for (const lesson of data.lessons) {
    if (!plain(lesson) || lesson.class_ids[0] !== fromId) continue;
    if (data.lessons.some((l) => sameSubject(l.subject, lesson.subject) && l.class_ids.includes(toId))) continue;
    if (added.some((l) => sameSubject(l.subject, lesson.subject))) continue;
    added.push({ ...lesson, id: newId("les"), class_ids: [toId], teacher_ids: teachers ? [...lesson.teacher_ids] : [], room_ids: lesson.room_ids ? [...lesson.room_ids] : lesson.room_ids });
  }
  return added.length === 0 ? { data, copied: 0 } : { data: { ...data, lessons: [...data.lessons, ...added] }, copied: added.length };
}

/** Het leerjaar in de naam van een klas: "1" voor 1A of 1 Latijn, "3" voor 3STEM-b. Null zonder cijfer vooraan. */
export function yearOf(name: string): string | null {
  return /^\s*(\d+)/.exec(name)?.[1] ?? null;
}

/** "1ste", "2de", "8ste", "20ste": zoals je een leerjaar schrijft. */
export function ordinal(year: string): string {
  const n = Number(year);
  return `${n}${n === 1 || n === 8 || n >= 20 ? "ste" : "de"}`;
}

/** De andere klassen van hetzelfde leerjaar, in de volgorde van de school. */
export function sameYearClasses(classes: SchoolClass[], classId: string): SchoolClass[] {
  const year = yearOf(classes.find((c) => c.id === classId)?.name ?? "");
  return year === null ? [] : classes.filter((c) => c.id !== classId && yearOf(c.name) === year);
}

/**
 * Kopieert de lesuren van één klas naar meerdere klassen. Vakken die een klas al
 * heeft, blijven zoals ze zijn. Geeft terug hoeveel lesopdrachten erbij kwamen en
 * voor welke klassen.
 */
export function copyToClasses(data: SchoolData, fromId: string, toIds: string[], teachers = false): { data: SchoolData; copied: number; classes: string[] } {
  let next = data;
  let copied = 0;
  const classes: string[] = [];
  for (const toId of toIds) {
    const result = copyClassTable(next, fromId, toId, teachers);
    if (result.copied === 0) continue;
    next = result.data;
    copied += result.copied;
    classes.push(toId);
  }
  return { data: next, copied, classes };
}

/** Geeft een vak overal een andere naam. */
export function renameSubject(data: SchoolData, from: string, to: string): SchoolData {
  const name = to.trim();
  if (!name || name === from) return data;
  return { ...data, lessons: data.lessons.map((l) => (sameSubject(l.subject, from) ? { ...l, subject: name } : l)) };
}

/** Lesuren per week van elke klas (drukste week; lessen in dezelfde cluster tellen één keer). */
export function classHours(data: Pick<SchoolData, "lessons" | "classes">): Map<string, number> {
  return new Map(data.classes.map((c) => [c.id, busiestWeekHours(data.lessons.filter((l) => l.class_ids.includes(c.id)), true)]));
}

/** Lesuren per week van elke leerkracht (drukste week). */
export function teacherHours(data: Pick<SchoolData, "lessons" | "teachers">): Map<string, number> {
  return new Map(data.teachers.map((t) => [t.id, busiestWeekHours(data.lessons.filter((l) => l.teacher_ids.includes(t.id)))]));
}

export type TeacherLoad = {
  id: string;
  name: string;
  hours: number;
  /** De opdracht van de leerkracht, als die ingevuld is. */
  target: number | null;
  /** Tegenover de opdracht: te veel, te weinig, juist, of onbekend zonder opdracht. */
  state: "over" | "under" | "ok" | null;
};

/** Per leerkracht de lesuren tegenover de opdracht. */
export function teacherLoads(data: Pick<SchoolData, "lessons" | "teachers">): TeacherLoad[] {
  const hours = teacherHours(data);
  return data.teachers.map((t) => {
    const own = hours.get(t.id) ?? 0;
    const target = t.target_hours ?? null;
    return { id: t.id, name: t.name, hours: own, target, state: target === null ? null : own > target ? "over" : own < target ? "under" : "ok" };
  });
}

/** Hoeveel lesuren de week telt waarop er les kan zijn. */
export function openPeriods(grid: SchoolData["grid"]): number {
  const closed = new Set(grid.closed.filter((s) => s.day < grid.days.length && s.period < grid.periods.length).map((s) => `${s.day}-${s.period}`));
  return grid.days.length * grid.periods.length - closed.size;
}

/** Splitst wat iemand typt of plakt in namen: één per lijn, of gescheiden door komma's of puntkomma's. */
export function splitNames(text: string): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const part of text.split(/[\n\r\t,;]+/)) {
    const name = part.trim().replace(/\s+/g, " ");
    const k = key(name);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    names.push(name);
  }
  return names;
}

/** Vakken die in het Vlaams secundair onderwijs vaak voorkomen, als suggestie bij het typen. */
/**
 * Vakken om mee te beginnen, per soort school: alleen namen, zonder lesuren. Een vertrekpunt dat de school
 * aanpast (vakken weghalen, hernoemen, toevoegen); geen officiële lessentabel.
 */
export const subjectPresets: { key: string; label: string; subjects: string[] }[] = [
  {
    key: "secundair",
    label: "Secundair, 1ste graad",
    subjects: ["Nederlands", "Frans", "Engels", "Wiskunde", "Natuurwetenschappen", "Aardrijkskunde", "Geschiedenis", "Techniek", "Godsdienst", "Lichamelijke opvoeding", "Muziek", "Beeld", "ICT", "Klassenuur"],
  },
  {
    key: "ov3",
    label: "Buitengewoon secundair, OV3",
    subjects: ["Project algemene vakken", "Sociale vaardigheden", "Lichamelijke opvoeding", "Godsdienst", "Praktijk", "Atelier", "Stage", "ICT"],
  },
  {
    key: "ov12",
    label: "Buitengewoon secundair, OV1 en OV2",
    subjects: ["Zelfredzaamheid", "Communicatie", "Sociale vaardigheden", "Rekenen", "Lezen en schrijven", "Lichamelijke opvoeding", "Zwemmen", "Muzische vorming", "Keuken", "Atelier"],
  },
];

export const commonSubjects = [
  "Nederlands",
  "Frans",
  "Engels",
  "Duits",
  "Wiskunde",
  "Natuurwetenschappen",
  "Fysica",
  "Chemie",
  "Biologie",
  "Aardrijkskunde",
  "Geschiedenis",
  "Techniek",
  "STEM",
  "Latijn",
  "Grieks",
  "Economie",
  "Godsdienst",
  "Niet-confessionele zedenleer",
  "Lichamelijke opvoeding",
  "Muziek",
  "Beeld",
  "ICT",
  "Mens & samenleving",
  "Klassenuur",
  // Beroepsgericht en buitengewoon secundair onderwijs.
  "Project algemene vakken",
  "Praktijk",
  "Atelier",
  "Stage",
  "Sociale vaardigheden",
  "Zelfredzaamheid",
  "Rekenen",
  "Lezen en schrijven",
  "Zwemmen",
  "Keuken",
  "Verzorging",
  "Hout",
  "Tuinonderhoud",
];
