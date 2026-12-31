/**
 * Een lessentabel geplakt uit Excel: vakken onder elkaar en klassen naast elkaar (of omgekeerd), met in elke cel
 * het aantal lesuren, eventueel gevolgd door wie het vak geeft ("4", "4 Peeters", "4u - PEE", "3 (Mevr. Maes)").
 * Zo neemt een school die haar lessentabel al in Excel heeft, die in één keer over.
 */
import { parseTable } from "./import";
import { classHours, sameSubject, setCellHours, setCellTeacher, subjectPresets, tableCell, tableSubjects } from "./lesson-table";
import { kop } from "./workbook";
import type { SheetSpec } from "./xlsx-write";
import { blankClass, blankTeacher } from "./school-edit";
import type { SchoolData } from "./school-schema";
import type { Teacher } from "./types";

export type PastedCell = { subject: string; className: string; hours: number; teacher: string | null };
export type PastedLessonTable = { classes: string[]; subjects: string[]; cells: PastedCell[]; problems: string[] };

const TOTAL = /^(tota(a)?l|som|samen|uren per week)\b/i;
const LOOKS_LIKE_CLASS = /^(\d|ov\s?\d|ok\s?\d|aso|tso|bso|kso|bvl)/i;
const CELL = /^(\d{1,2})(?:[.,]0+)?\s*(?:u|uur|uren|lesuren|lu)?\.?(?=$|[\s\-–:/,;(])\s*[-–:/,;]*\s*\(?\s*(.*?)\s*\)?\s*$/i;

/** Het aantal lesuren en de leerkracht in een cel, null als de cel leeg is, of een fout. */
export function parseLessonCell(raw: string): { hours: number; teacher: string | null } | null | { error: string } {
  const text = raw.trim();
  if (!text || /^[-–—x0]$/i.test(text)) return null;
  const match = text.match(CELL);
  if (!match) return { error: `"${text}" begint niet met een aantal lesuren` };
  const hours = Number(match[1]);
  if (hours === 0) return null;
  if (hours > 40) return { error: `${hours} lesuren is te veel voor één week` };
  const teacher = match[2].trim().slice(0, 80);
  return { hours, teacher: teacher || null };
}

export function parseLessonTable(text: string, knownClasses: string[] = []): PastedLessonTable {
  const rows = parseTable(text);
  const empty: PastedLessonTable = { classes: [], subjects: [], cells: [], problems: [] };
  if (rows.length < 2) return { ...empty, problems: rows.length === 0 ? [] : ["Plak minstens een kopregel en één rij."] };
  const width = Math.max(...rows.map((r) => r.length));
  const grid = rows.map((r) => Array.from({ length: width }, (_, i) => (r[i] ?? "").trim()));
  const known = (name: string) => knownClasses.some((k) => sameSubject(k, name));
  const score = (names: string[]) => names.filter((n) => n && (known(n) || LOOKS_LIKE_CLASS.test(n))).length;
  const across = grid[0].slice(1);
  const down = grid.slice(1).map((r) => r[0]);
  // Klassen staan naast elkaar, tenzij de eerste kolom er meer op lijkt.
  const transposed = score(down) > score(across);
  const classNames = transposed ? down : across;
  const subjectNames = transposed ? across : down;

  const cells: PastedCell[] = [];
  const problems: string[] = [];
  const classes: string[] = [];
  const subjects: string[] = [];
  const seen = new Set<string>();
  subjectNames.forEach((subject, si) => {
    if (!subject || TOTAL.test(subject)) return;
    classNames.forEach((className, ci) => {
      if (!className || TOTAL.test(className)) return;
      const raw = transposed ? grid[ci + 1][si + 1] : grid[si + 1][ci + 1];
      const parsed = parseLessonCell(raw);
      if (parsed === null) return;
      if ("error" in parsed) return problems.push(`${subject}, ${className}: ${parsed.error}`);
      const pair = `${subject.trim().toLocaleLowerCase("nl")}|${className.trim().toLocaleLowerCase("nl")}`;
      if (seen.has(pair)) return problems.push(`${subject}, ${className}: staat twee keer in de tabel, Roostr nam de eerste`);
      seen.add(pair);
      cells.push({ subject: subject.slice(0, 80), className: className.slice(0, 80), ...parsed });
      if (!classes.some((c) => sameSubject(c, className))) classes.push(className.slice(0, 80));
      if (!subjects.some((s) => sameSubject(s, subject))) subjects.push(subject.slice(0, 80));
    });
  });
  return { classes, subjects, cells, problems };
}

const words = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(mevr|mevrouw|dhr|de heer|meneer|juf|meester)\b\.?/g, " ")
    .split(/[^a-z]+/)
    .filter((w) => w.length > 1);

/** De leerkracht die bij een naam of code in een cel hoort, als er precies één past. */
export function matchTeacher(text: string, teachers: Pick<Teacher, "id" | "name" | "code">[]): string | null {
  const exact = teachers.filter((t) => sameSubject(t.name, text) || (t.code && sameSubject(t.code, text)));
  if (exact.length === 1) return exact[0].id;
  const said = words(text);
  if (said.length === 0) return null;
  const fits = teachers.filter((t) => {
    const name = words(t.name);
    return name.length > 0 && (name.every((w) => said.includes(w)) || said.every((w) => name.includes(w)));
  });
  return fits.length === 1 ? fits[0].id : null;
}

export type AppliedLessonTable = {
  data: SchoolData;
  classesAdded: string[];
  teachersAdded: string[];
  /** Namen of codes uit de tabel die Roostr niet zelf aan een leerkracht kon koppelen (je kan ze zelf kiezen). */
  unmatched: string[];
  cells: number;
  skipped: string[];
};

/** Neemt een geplakte lessentabel over: ontbrekende klassen en leerkrachten komen erbij, lege cellen blijven zoals ze waren. */
/**
 * Zet een geplakte tabel in de gegevens. `chosen` koppelt een naam of code uit de tabel (kleine letters) aan een
 * bestaande leerkracht, voor wie Roostr niet zelf herkende; zonder keuze komt er een nieuwe leerkracht bij.
 */
export function applyLessonTable(start: SchoolData, table: PastedLessonTable, chosen: Record<string, string> = {}): AppliedLessonTable {
  let data = start;
  const classesAdded: string[] = [];
  const teachersAdded: string[] = [];
  const unmatched: string[] = [];
  const skipped: string[] = [];
  const teacherOf = new Map<string, string>();
  let count = 0;
  for (const name of table.classes) {
    if (data.classes.some((c) => sameSubject(c.name, name))) continue;
    data = { ...data, classes: [...data.classes, blankClass(name)] };
    classesAdded.push(name);
  }
  for (const cell of table.cells) {
    const cls = data.classes.find((c) => sameSubject(c.name, cell.className));
    if (!cls) continue;
    if (!tableCell(data, cell.subject, cls.id).editable) {
      skipped.push(`${cell.subject}, ${cell.className}`);
      continue;
    }
    let teacherId: string | null = null;
    if (cell.teacher) {
      const key = cell.teacher.toLocaleLowerCase("nl");
      teacherId = teacherOf.get(key) ?? matchTeacher(cell.teacher, data.teachers);
      if (!teacherId && !teacherOf.has(key)) {
        unmatched.push(cell.teacher);
        if (start.teachers.some((t) => t.id === chosen[key])) teacherId = chosen[key];
      }
      if (!teacherId) {
        const teacher = blankTeacher(cell.teacher);
        data = { ...data, teachers: [...data.teachers, teacher] };
        teachersAdded.push(cell.teacher);
        teacherId = teacher.id;
      }
      teacherOf.set(key, teacherId);
    }
    data = setCellHours(data, cell.subject, cls.id, cell.hours, teacherId);
    if (teacherId) data = setCellTeacher(data, cell.subject, cls.id, teacherId, cell.hours);
    count++;
  }
  return { data, classesAdded, teachersAdded, unmatched, cells: count, skipped };
}

const plainText = (text: string) => text.replace(/[\t\r\n]+/g, " ").trim();

// Vakken onder elkaar, klassen naast elkaar, in elke cel de lesuren en wie het vak geeft.
function tableRows(data: Pick<SchoolData, "lessons" | "classes" | "teachers">, subjects: string[]): string[][] {
  const names = new Map(data.teachers.map((t) => [t.id, plainText(t.name)]));
  const rows = [["Vak", ...data.classes.map((c) => plainText(c.name))]];
  for (const subject of subjects) {
    const row = [plainText(subject)];
    for (const cls of data.classes) {
      const cell = tableCell(data, subject, cls.id);
      const teacher = cell.own?.teacher_ids[0];
      row.push(cell.hours === 0 ? "" : teacher && names.has(teacher) ? `${cell.hours} ${names.get(teacher)}` : String(cell.hours));
    }
    rows.push(row);
  }
  return rows;
}

/**
 * De lessentabel als tekst om in Excel te plakken: vakken onder elkaar, klassen naast elkaar, in elke cel de lesuren
 * en wie het vak geeft, met onderaan het totaal per klas. Dezelfde vorm als parseLessonTable leest, zodat je de tabel
 * in Excel kan aanvullen en terugplakken. Een samengestelde lesopdracht krijgt alleen haar lesuren.
 */
export function lessonTableText(data: Pick<SchoolData, "lessons" | "classes" | "teachers">): string {
  const rows = tableRows(data, tableSubjects(data));
  const totals = classHours(data);
  rows.push(["Totaal", ...data.classes.map((c) => String(totals.get(c.id) ?? 0))]);
  return rows.map((r) => r.join("\t")).join("\n");
}

/** De vakkenlijst die bij de klassen past, voor een lessentabel die nog leeg is. */
export function presetForClasses(classNames: string[]): string[] {
  const key = classNames.some((n) => /^ov\s?3/i.test(n)) ? "ov3" : classNames.some((n) => /^ov\s?[12]/i.test(n)) ? "ov12" : "secundair";
  return subjectPresets.find((p) => p.key === key)!.subjects;
}

/**
 * Een Excel-blad om de lessentabel in Excel in te vullen en daarna te plakken: de klassen staan al bovenaan, de vakken
 * die er al zijn (of een gangbare vakkenlijst) eronder, met wat al ingevuld is. Een blad "Uitleg" zegt wat in een cel hoort.
 */
export function lessonTableTemplate(data: Pick<SchoolData, "lessons" | "classes" | "teachers">, extra: string[] = []): SheetSpec[] {
  const known = tableSubjects(data, extra);
  const rows = tableRows(data, known.length > 0 ? known : presetForClasses(data.classes.map((c) => c.name)));
  const [head, ...body] = rows;
  return [
    {
      name: "Lessentabel",
      frozenRows: 1,
      widths: [Math.max(14, ...body.map((r) => r[0].length + 2)), ...data.classes.map((c) => Math.max(16, c.name.length + 4))],
      rows: [kop(head), ...body],
    },
    {
      name: "Uitleg",
      widths: [22, 90],
      rows: [
        kop(["Wat", "Hoe"]),
        ["Klassen", "Staan in de eerste rij. Een klas erbij? Typ ze in een nieuwe kolom."],
        ["Vakken", "Staan in de eerste kolom. Een vak erbij of weg? Typ of wis gewoon de rij."],
        ["Een cel", "Het aantal lesuren per week, eventueel gevolgd door wie het vak geeft: 4 of 4 Peeters of 4 PEE. Leeg = geen les."],
        [],
        ["Daarna", "Selecteer de hele tabel met de kopregel erbij, kopieer ze en kies in Roostr \"Plak je tabel uit Excel\"."],
      ],
    },
  ];
}
