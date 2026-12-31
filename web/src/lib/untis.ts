// Overstappen van Untis: de DIF-bestanden (GPU002.TXT, GPU003.TXT …) omzetten naar de
// lijsten van Roostr. De volgorde van de velden komt uit de handleiding van Untis
// (webhelp.untis.com, "Export/Import DIF files"); er is niet getest met een echt
// exportbestand van een school.
import { guessRoomType, parseTable } from "./import";
import { roomTypeLabels } from "./school-edit";
import { parseWeek } from "./weeks";
import type { Card } from "./roster-import";
import type { ForeignSchool } from "./school-files";
import type { WorkbookSheet } from "./xlsx-read";

/** Wat er in elk DIF-bestand staat, voor zover Roostr er iets mee doet of er iets over zegt. */
export const untisFiles: Record<number, string> = {
  1: "het rooster zelf",
  2: "lessen",
  3: "klassen",
  4: "leerkrachten",
  5: "lokalen",
  6: "vakken",
  16: "tijdwensen",
};

/** "GPU002.TXT", "gpu16.txt" -> 2, 16; een andere naam -> null. */
export function untisFileNumber(name: string): number | null {
  const m = /gpu0*(\d{1,3})\b/i.exec(name);
  return m ? Number(m[1]) : null;
}

type Table = { file: string; rows: string[][] };

// Tekens waarop Roostr namen in één cel splitst: in een naam uit Untis worden ze een streepje.
const safe = (name: string) => name.replace(/[+&/,~]/g, "-").replace(/\s+/g, " ").trim();
const num = (raw: string | undefined): number => {
  const n = Number((raw ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};
const key = (s: string) => s.trim().toLowerCase();
const cell = (row: string[], field: number) => (row[field - 1] ?? "").trim();
const typeLabel = (type: string) => roomTypeLabels[type] ?? type;

/** Geeft elke afkorting een naam die maar één keer voorkomt: bij dubbels komt de afkorting erachter. */
function uniqueNames(entries: { short: string; name: string }[]): Map<string, string> {
  const counts = new Map<string, number>();
  for (const e of entries) counts.set(key(e.name), (counts.get(key(e.name)) ?? 0) + 1);
  return new Map(entries.map((e) => [key(e.short), counts.get(key(e.name))! > 1 && key(e.name) !== key(e.short) ? `${e.name} (${e.short})` : e.name]));
}

/**
 * Zet de DIF-bestanden van Untis om naar tabellen met de kolomnamen van Roostr.
 * Wat Roostr niet kent of niet overneemt, komt in `notes`.
 */
export function untisSchool(files: { name: string; text: string }[]): ForeignSchool {
  const tables = new Map<number, Table>();
  const ignored: string[] = [];
  for (const file of files) {
    const n = untisFileNumber(file.name);
    if (n === null || !(n in untisFiles) || tables.has(n)) ignored.push(file.name);
    else tables.set(n, { file: file.name, rows: parseTable(file.text) });
  }
  const notes: string[] = [];
  const sheets: WorkbookSheet[] = [];
  const rowsOf = (n: number) => tables.get(n)?.rows ?? [];
  const fileOf = (n: number) => tables.get(n)!.file;

  // Lokalen (GPU005): 1 afkorting, 2 naam, 3 uitwijklokaal, 8 plaatsen.
  const rooms = rowsOf(5)
    .map((row, i) => ({ line: i + 1, short: cell(row, 1), full: cell(row, 2), alt: cell(row, 3), capacity: num(cell(row, 8)) }))
    .filter((r) => r.short);
  const roomName = new Map(rooms.map((r) => [key(r.short), safe(r.short)]));
  const altOf = new Map(rooms.filter((r) => r.alt).map((r) => [key(r.short), key(r.alt)]));
  /** Het lokaal en de uitwijklokalen die Untis erachter zet, in volgorde en zonder in een kring te lopen. */
  const withAlternatives = (short: string): string[] => {
    const chain: string[] = [];
    for (let at: string | undefined = key(short); at && !chain.includes(at) && chain.length < 8; at = altOf.get(at)) chain.push(at);
    return chain.map((k, i) => roomName.get(k) ?? (i === 0 ? safe(short) : "")).filter(Boolean);
  };
  if (tables.has(5)) {
    sheets.push({
      name: `Lokalen (${fileOf(5)})`,
      rows: [
        ["Lokaal", "Soort", "Plaatsen"],
        ...rooms.map((r) => [safe(r.short), typeLabel(guessRoomType(r.short, r.full)), r.capacity > 0 ? String(Math.round(r.capacity)) : ""]),
      ],
      rowNames: ["", ...rooms.map((r) => `regel ${r.line}`)],
    });
  }

  // Klassen (GPU003): 1 afkorting, 4 lokaal, 8 max. lesuren per dag, 17 en 18 aantal meisjes en jongens.
  const classes = rowsOf(3)
    .map((row, i) => ({
      line: i + 1,
      short: cell(row, 1),
      room: cell(row, 4),
      max: num(cell(row, 8)),
      size: num(cell(row, 17)) + num(cell(row, 18)),
    }))
    .filter((c) => c.short);
  if (tables.has(3)) {
    sheets.push({
      name: `Klassen (${fileOf(3)})`,
      rows: [
        ["Klas", "Leerlingen", "Max lesuren per dag", "Vast lokaal"],
        ...classes.map((c) => [
          safe(c.short),
          c.size > 0 ? String(Math.round(c.size)) : "",
          c.max > 0 ? String(Math.round(c.max)) : "",
          c.room ? (roomName.get(key(c.room)) ?? safe(c.room)) : "",
        ]),
      ],
      rowNames: ["", ...classes.map((c) => `regel ${c.line}`)],
    });
  }

  // Leerkrachten (GPU004): 1 afkorting, 2 naam, 5 eigen lokaal, 9 max. lesuren per dag, 29 voornaam.
  const teachers = rowsOf(4)
    .map((row, i) => ({
      line: i + 1,
      short: cell(row, 1),
      name: safe([cell(row, 29), cell(row, 2)].filter(Boolean).join(" ")) || safe(cell(row, 1)),
      room: cell(row, 5),
      max: num(cell(row, 9)),
    }))
    .filter((t) => t.short);
  const teacherName = uniqueNames(teachers);
  const teacherLabel = (short: string) => teacherName.get(key(short)) ?? safe(short);
  if (tables.has(4)) {
    sheets.push({
      name: `Leerkrachten (${fileOf(4)})`,
      rows: [
        ["Naam", "Max lesuren per dag", "Eigen lokaal", "Code"],
        ...teachers.map((t) => [teacherLabel(t.short), t.max > 0 ? String(Math.round(t.max)) : "", t.room ? (roomName.get(key(t.room)) ?? safe(t.room)) : "", t.short.slice(0, 20)]),
      ],
      rowNames: ["", ...teachers.map((t) => `regel ${t.line}`)],
    });
  }

  // Vakken (GPU006): 1 afkorting, 2 naam, 4 vaklokaal. Roostr heeft geen lijst van vakken: de naam komt in de lesopdracht.
  const subjects = new Map(
    rowsOf(6)
      .filter((row) => cell(row, 1))
      .map((row) => [key(cell(row, 1)), { name: cell(row, 2) || cell(row, 1), room: cell(row, 4) }]),
  );

  // Lessen (GPU002): 1 lesnummer, 2 lesuren per week, 5 klas, 6 leerkracht, 7 vak, 8 vaklokaal,
  // 10 aantal leerlingen, 12 lesgroep, 15 en 16 van en tot, 28 min. dubbeluren, 30 blokgrootte.
  // Eén les staat op meerdere regels: een regel per klas, en bij een koppeling een regel per leerkracht.
  if (tables.has(2)) {
    type Line = { subject: string; room: string; teachers: string[]; classes: string[]; students: number };
    type Lesson = { number: string; hours: number; doubles: number; block: number; group: string; dated: boolean; lines: Map<string, Line> };
    const lessons = new Map<string, Lesson>();
    let nameless = 0;
    rowsOf(2).forEach((row, i) => {
      const number = cell(row, 1) || `regel ${i + 1}`;
      const subject = cell(row, 7);
      const teacher = cell(row, 6);
      const room = cell(row, 8) || subjects.get(key(subject))?.room || "";
      let lesson = lessons.get(number);
      if (!lesson) {
        lesson = { number, hours: 0, doubles: 0, block: 0, group: "", dated: false, lines: new Map() };
        lessons.set(number, lesson);
      }
      lesson.hours = Math.max(lesson.hours, num(cell(row, 2)));
      lesson.doubles = Math.max(lesson.doubles, num(cell(row, 28)));
      lesson.block = Math.max(lesson.block, num(cell(row, 30)));
      lesson.group ||= cell(row, 12);
      lesson.dated ||= Boolean(cell(row, 15) || cell(row, 16));
      if (!subject) return void nameless++;
      // Zelfde vak in hetzelfde lokaal: leerkrachten die samen lesgeven. Anders een eigen groep per regel.
      const lineKey = room ? `${key(subject)}|${key(room)}` : `${key(subject)}||${key(teacher)}`;
      let line = lesson.lines.get(lineKey);
      if (!line) {
        line = { subject, room, teachers: [], classes: [], students: 0 };
        lesson.lines.set(lineKey, line);
      }
      if (teacher && !line.teachers.some((t) => key(t) === key(teacher))) line.teachers.push(teacher);
      for (const name of cell(row, 5).split("~").map((c) => c.trim()).filter(Boolean)) {
        if (!line.classes.some((c) => key(c) === key(name))) line.classes.push(name);
      }
      line.students = Math.max(line.students, num(cell(row, 10)));
    });

    const rows: string[][] = [];
    const rowNames: string[] = [""];
    let empty = 0;
    let dated = 0;
    let halves = 0;
    let coupled = 0;
    let split = 0;
    const classSize = new Map(classes.map((c) => [key(c.short), Math.round(c.size)]));
    const unknownGroups: string[] = [];
    for (const lesson of lessons.values()) {
      if (lesson.hours <= 0 || lesson.lines.size === 0) {
        empty++;
        continue;
      }
      if (lesson.dated) dated++;
      if (!Number.isInteger(lesson.hours)) halves++;
      const hours = Math.max(1, Math.round(lesson.hours));
      if (lesson.lines.size > 1) coupled++;
      // Blokgrootte 2, 3 of 4: alle lesuren in blokken van die lengte. Anders het kleinste aantal dubbeluren.
      const size = Math.round(lesson.block);
      const sized = size >= 2 && size <= 4 ? Math.floor(hours / size) : 0;
      const doubles = Math.min(Math.round(lesson.doubles), Math.floor(hours / 2));
      const blocks = sized > 0 ? (size === 2 ? String(sized) : `${sized}x${size}`) : doubles > 0 ? String(doubles) : "";
      // De lesgroep zegt in Untis in welke weken de les staat. De school kiest die namen zelf: A, B, WA, "Week B" …
      // Bij een koppeling zit in elke groep maar een deel van de leerlingen. Zonder aantal per groep: gelijk verdeeld.
      const lines = [...lesson.lines.values()];
      const shared = lines.length > 1 && lines.every((l) => l.students === 0);
      const share = (line: Line) => Math.ceil(line.classes.reduce((sum, c) => sum + (classSize.get(key(c)) || 20), 0) / lines.length);
      if (shared) split++;
      const week = parseWeek(lesson.group) ?? (/^w(?:k|eek|oche)?[\s._-]*([ab])$/i.exec(lesson.group.trim())?.[1].toUpperCase() as "A" | "B" | undefined);
      if (lesson.group && !week && !unknownGroups.includes(lesson.group)) unknownGroups.push(lesson.group);
      for (const line of lines) {
        rows.push([
          subjects.get(key(line.subject))?.name ?? line.subject,
          line.teachers.map(teacherLabel).join(" + "),
          line.classes.map(safe).join(" + "),
          String(hours),
          blocks,
          lesson.lines.size > 1 ? `Untis ${lesson.number}`.slice(0, 40) : "",
          line.room ? withAlternatives(line.room).join(" + ") : "",
          line.students > 0 ? String(Math.round(line.students)) : shared ? String(share(line)) : "",
          week ?? "",
        ]);
        rowNames.push(`les ${lesson.number}`);
      }
    }
    sheets.push({
      name: `Lesopdrachten (${fileOf(2)})`,
      rows: [["Vak", "Leerkracht", "Klas", "Uren", "Blokuren", "Cluster", "Vast lokaal", "Leerlingen", "Week"], ...rows],
      rowNames,
    });
    const lessonsWord = (n: number) => (n === 1 ? "1 les" : `${n} lessen`);
    if (coupled > 0)
      notes.push(
        `${lessonsWord(coupled)} uit Untis ${coupled === 1 ? "is een koppeling" : "zijn koppelingen"} van meerdere groepen. Roostr leest elke groep in als een eigen lesopdracht in dezelfde cluster, zodat ze altijd tegelijk staan.${split > 0 ? " Waar Untis geen aantal leerlingen per groep geeft, verdeelt Roostr de leerlingen gelijk over de groepen: kijk dat na, want het bepaalt welk lokaal groot genoeg is." : ""}`,
      );
    if (empty > 0) notes.push(`${lessonsWord(empty)} zonder lesuren per week ${empty === 1 ? "is" : "zijn"} weggelaten.`);
    if (nameless > 0) notes.push(`${nameless === 1 ? "1 regel" : `${nameless} regels`} zonder vak ${nameless === 1 ? "is" : "zijn"} weggelaten.`);
    if (halves > 0) notes.push(`${lessonsWord(halves)} ${halves === 1 ? "heeft" : "hebben"} geen heel aantal lesuren per week. Roostr rondt af: kijk die uren na.`);
    if (dated > 0)
      notes.push(`${lessonsWord(dated)} ${dated === 1 ? "geldt" : "gelden"} in Untis maar een deel van het jaar. Roostr leest zo'n les in voor het hele jaar.`);
    if (unknownGroups.length > 0)
      notes.push(
        `Lessen met de lesgroep ${unknownGroups.slice(0, 5).join(", ")}${unknownGroups.length > 5 ? " …" : ""} staan in Untis misschien niet elke week. Roostr herkent alleen week A en week B en leest de andere in als les van elke week.`,
      );
    if (rows.some((r) => !r[6]))
      notes.push("Een les zonder vaklokaal krijgt als soort lokaal “Klaslokaal”. Kijk na welke vakken een labo, een sporthal of een ander lokaal nodig hebben.");
  }

  // Tijdwensen (GPU016): 1 afkorting, 2 soort (T of L leerkracht, C of K klas, R lokaal, S of F vak), 3 dag, 4 lesuur, 5 wens van -3 tot +3.
  if (tables.has(16)) {
    const perTeacherDay = new Map<string, { teacher: string; day: number; kind: string; periods: number[]; line: number }>();
    let others = 0;
    let positive = 0;
    rowsOf(16).forEach((row, i) => {
      const type = cell(row, 2).toUpperCase();
      const day = Math.round(num(cell(row, 3)));
      const period = Math.round(num(cell(row, 4)));
      const value = Math.round(num(cell(row, 5)));
      if (day < 1 || period < 1 || value === 0) return;
      if (type !== "T" && type !== "L") return void others++;
      if (value > 0) return void positive++;
      const kind = value <= -3 ? "Niet beschikbaar" : "Liever niet";
      const teacher = teacherLabel(cell(row, 1));
      const k = `${key(teacher)}|${day}|${kind}`;
      const entry = perTeacherDay.get(k) ?? { teacher, day, kind, periods: [], line: i + 1 };
      if (!entry.periods.includes(period)) entry.periods.push(period);
      perTeacherDay.set(k, entry);
    });
    const entries = [...perTeacherDay.values()];
    sheets.push({
      name: `Beschikbaarheid (${fileOf(16)})`,
      rows: [
        ["Leerkracht", "Dag", "Lesuur", "Soort"],
        ...entries.map((e) => [e.teacher, String(e.day), e.periods.sort((a, b) => a - b).join(", "), e.kind]),
      ],
      rowNames: ["", ...entries.map((e) => `vanaf regel ${e.line}`)],
    });
    if (entries.length > 0)
      notes.push("Tijdwensen van leerkrachten: -3 wordt “niet beschikbaar”, -1 en -2 worden “liever niet”. Dag 1 is de eerste lesdag in Roostr, lesuur 1 het eerste lesuur.");
    if (positive > 0) notes.push(`${positive} ${positive === 1 ? "tijdwens" : "tijdwensen"} met een plus (graag op dit uur) ${positive === 1 ? "is" : "zijn"} niet overgenomen: Roostr kent alleen “niet” en “liever niet”.`);
    if (others > 0) notes.push(`${others} ${others === 1 ? "tijdwens" : "tijdwensen"} van klassen, lokalen of vakken ${others === 1 ? "is" : "zijn"} niet overgenomen.`);
  }

  // Het rooster (GPU001): 1 lesnummer, 2 klas, 3 leerkracht, 4 vak, 5 lokaal, 6 dag, 7 lesuur. Een regel per klas en per leerkracht.
  const cards: Card[] = rowsOf(1)
    .filter((row) => cell(row, 4) && num(cell(row, 6)) >= 1 && num(cell(row, 7)) >= 1)
    .map((row) => ({
      subject: subjects.get(key(cell(row, 4)))?.name ?? cell(row, 4),
      teachers: cell(row, 3) ? [teacherLabel(cell(row, 3))] : [],
      classes: cell(row, 2).split("~").map((c) => safe(c)).filter(Boolean),
      room: cell(row, 5) ? (roomName.get(key(cell(row, 5))) ?? safe(cell(row, 5))) : "",
      day: Math.round(num(cell(row, 6))) - 1,
      period: Math.round(num(cell(row, 7))) - 1,
      week: null,
    }));
  if (tables.has(1))
    notes.push(`${fileOf(1)} is het rooster dat Untis maakte. Dat komt niet mee met de gegevens: je neemt het over bij Rooster, met “Rooster overnemen”, of laat Roostr een nieuw rooster berekenen.`);
  if (!tables.has(2)) notes.push("Het bestand met de lessen (GPU002.TXT) zit er niet bij. Zonder dat bestand komen er geen lesopdrachten in Roostr.");

  return { program: "Untis", sheets, notes, ignored, cards };
}
