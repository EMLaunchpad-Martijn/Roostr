// Importeren uit Excel (plakken) of CSV: tekst → rijen → kolommen herkennen → gegevens toevoegen.
import { parseMoment } from "./moments";
import { maxBlocks, parseBlocks } from "./blocks";
import { holidayKey, holidaysOf, parseDate, parseDayPart } from "./holidays";
import { blankClass, blankRoom, blankTeacher, newId, parseStaffRole, sameSlot } from "./school-edit";
import { parseWeek, type Week } from "./weeks";
import type { SchoolData } from "./school-schema";
import type { Room, SchoolClass, Slot } from "./types";

export type ImportKind = "lesopdrachten" | "leerkrachten" | "klassen" | "lokalen" | "beschikbaarheid" | "vrijedagen";

export type Field = { key: string; label: string; required?: boolean; synonyms: string[] };

export const importFields: Record<ImportKind, Field[]> = {
  lesopdrachten: [
    { key: "vak", label: "Vak", required: true, synonyms: ["vak", "vakken", "les", "vaknaam", "subject"] },
    { key: "leerkracht", label: "Leerkracht", required: true, synonyms: ["leerkracht", "lkr", "docent", "leraar", "titularis", "teacher"] },
    { key: "klas", label: "Klas", required: true, synonyms: ["klas", "klassen", "groep", "klasgroep", "lesgroep", "class"] },
    { key: "uren", label: "Uren per week", required: true, synonyms: ["uren", "uur", "lesuren", "u", "aantal uren", "uren per week", "lestijden", "hours"] },
    { key: "lokaal", label: "Soort lokaal", synonyms: ["lokaal", "soort lokaal", "lokaaltype", "type lokaal", "vaklokaal", "room"] },
    { key: "blokuren", label: "Blokuren", synonyms: ["blokuren", "blokuur", "blok", "blokken", "dubbele uren", "dubbel uur"] },
    { key: "bloklengte", label: "Lesuren per blok", synonyms: ["bloklengte", "lesuren per blok", "uren per blok", "lengte blok", "blokgrootte"] },
    { key: "max", label: "Max. per dag", synonyms: ["max", "max per dag", "maximum per dag"] },
    { key: "cluster", label: "Cluster", synonyms: ["cluster", "clustergroep", "keuzegroep"] },
    { key: "vastlokaal", label: "Vast lokaal", synonyms: ["vast lokaal", "vaste lokalen", "lokalen", "in lokaal", "lokaalnaam"] },
    { key: "leerlingen", label: "Aantal leerlingen", synonyms: ["leerlingen", "aantal leerlingen", "lln"] },
    { key: "week", label: "Week (A of B)", synonyms: ["week", "weken", "a b", "ab", "a of b", "a b week", "week a b", "week a of b", "a week of b week"] },
    { key: "moment", label: "Moment (voormiddag of namiddag)", synonyms: ["moment", "deel van de dag", "dagdeel", "voormiddag of namiddag", "vm nm", "tijdstip"] },
    { key: "nietop", label: "Niet op lesuur", synonyms: ["niet op lesuur", "niet op", "niet op lesuren", "nooit op lesuur", "nooit op"] },
    { key: "apartedag", label: "Aparte dag", synonyms: ["aparte dag", "andere dag", "niet samen op een dag", "niet op dezelfde dag", "spreidgroep"] },
    { key: "nietopdag", label: "Niet op dag", synonyms: ["niet op dag", "niet op dagen", "nooit op dag", "nooit op dagen", "niet op weekdag"] },
  ],
  leerkrachten: [
    { key: "naam", label: "Naam", required: true, synonyms: ["naam", "leerkracht", "lkr", "docent", "leraar", "name", "volledige naam", "familienaam", "achternaam", "last name"] },
    { key: "max", label: "Max. lesuren per dag", synonyms: ["max", "max per dag", "max lesuren per dag"] },
    { key: "dagen", label: "Max. dagen per week", synonyms: ["dagen", "dagen per week", "max dagen", "max dagen per week", "lesdagen"] },
    { key: "naelkaar", label: "Max. lesuren na elkaar", synonyms: ["na elkaar", "max na elkaar", "max lesuren na elkaar", "lesuren na elkaar", "aaneensluitend", "max aaneensluitend"] },
    { key: "minperdag", label: "Min. lesuren op een lesdag", synonyms: ["min per dag", "min lesuren per dag", "minimum per dag", "minimum lesuren per dag", "min lesuren op een lesdag", "minstens per dag"] },
    { key: "halvedagen", label: "Vrije halve dagen per week", synonyms: ["vrije halve dagen", "halve dagen", "vrije halve dagen per week", "halve dagen vrij", "vrije namiddagen", "vrije voormiddagen"] },
    { key: "lokaal", label: "Eigen lokaal", synonyms: ["eigen lokaal", "lokaal", "vaklokaal", "vast lokaal"] },
    { key: "opdracht", label: "Opdracht (lesuren per week)", synonyms: ["opdracht", "opdracht lesuren", "opdracht lesuren per week", "lesopdracht", "lesuren", "uren", "aantal uren", "uren per week", "aanstelling"] },
    { key: "functie", label: "Functie", synonyms: ["functie", "rol", "ambt", "taak", "basisrol", "rollen"] },
    { key: "code", label: "Code", synonyms: ["code", "afkorting", "roostercode", "kort", "korte naam", "initialen"] },
    // Achteraan, zodat een lijst zonder kopregel dezelfde kolomvolgorde houdt.
    { key: "voornaam", label: "Voornaam", synonyms: ["voornaam", "voornamen", "roepnaam", "first name"] },
  ],
  klassen: [
    { key: "naam", label: "Naam", required: true, synonyms: ["naam", "klas", "klasnaam", "groep", "name"] },
    { key: "aantal", label: "Aantal leerlingen", synonyms: ["aantal", "leerlingen", "aantal leerlingen", "grootte", "lln", "size"] },
    { key: "max", label: "Max. lesuren per dag", synonyms: ["max", "max per dag", "max lesuren per dag"] },
    { key: "lokaal", label: "Vast lokaal", synonyms: ["vast lokaal", "eigen lokaal", "lokaal", "klaslokaal"] },
    { key: "campus", label: "Campus", synonyms: ["campus", "vestiging", "vestigingsplaats", "site", "locatie"] },
    { key: "titularis", label: "Klastitularis", synonyms: ["klastitularis", "titularis", "titularissen", "klasleerkracht", "klasleraar", "klasverantwoordelijke"] },
    { key: "bus", label: "Busvervoer", synonyms: ["busvervoer", "bus", "schoolbus", "hele dag", "volledige dag"] },
  ],
  lokalen: [
    { key: "naam", label: "Naam", required: true, synonyms: ["naam", "lokaal", "lokaalnaam", "nummer", "name"] },
    { key: "soort", label: "Soort", synonyms: ["soort", "type", "soort lokaal", "lokaaltype"] },
    { key: "plaatsen", label: "Plaatsen", synonyms: ["plaatsen", "capaciteit", "aantal plaatsen", "aantal", "capacity"] },
    { key: "campus", label: "Campus", synonyms: ["campus", "vestiging", "vestigingsplaats", "site", "locatie"] },
  ],
  beschikbaarheid: [
    { key: "leerkracht", label: "Leerkracht, klas of lokaal", required: true, synonyms: ["leerkracht", "naam", "lkr", "docent", "leraar", "leerkracht of klas", "leerkracht klas of lokaal", "wie", "klas", "lokaal"] },
    { key: "dag", label: "Dag", required: true, synonyms: ["dag", "dagen", "weekdag"] },
    { key: "lesuur", label: "Lesuur", synonyms: ["lesuur", "lesuren", "uur", "uren"] },
    { key: "soort", label: "Niet of liever niet", synonyms: ["soort", "beschikbaarheid", "wat", "type", "niet of liever niet"] },
  ],
  vrijedagen: [
    { key: "naam", label: "Naam", synonyms: ["naam", "vakantie", "vrije dag", "omschrijving", "periode"] },
    { key: "van", label: "Van", required: true, synonyms: ["van", "begin", "start", "datum", "eerste dag", "vanaf", "begindatum", "startdatum"] },
    { key: "tot", label: "Tot en met", synonyms: ["tot", "tot en met", "t m", "tem", "einde", "eind", "laatste dag", "einddatum"] },
    { key: "deel", label: "Dagdeel", synonyms: ["dagdeel", "deel", "halve dag", "voormiddag of namiddag", "wanneer", "deel van de dag"] },
    { key: "klassen", label: "Klassen", synonyms: ["klassen", "klas", "voor", "voor wie", "groep", "groepen", "leerjaar"] },
    { key: "weekdagen", label: "Elke week op", synonyms: ["elke week op", "weekdagen", "telkens op", "alleen op", "wekelijks op"] },
  ],
};

/** Splitst geplakte tekst of CSV in rijen en cellen. Herkent tab, puntkomma en komma. */
/** "ja", "x", "1", "waar"... = ja (bv. de kolom Busvervoer). Al de rest, ook leeg, is nee. */
export function parseYes(text: string): boolean {
  return ["ja", "j", "x", "1", "waar", "true", "yes", "y", "v"].includes(text.trim().toLowerCase());
}

export function parseTable(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const firstLine = clean.split("\n", 1)[0] ?? "";
  const count = (ch: string) => firstLine.split(ch).length - 1;
  const delimiter = count("\t") > 0 ? "\t" : count(";") >= count(",") && count(";") > 0 ? ";" : ",";

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === delimiter) {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n") {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  row.push(cell.trim());
  rows.push(row);
  return rows.filter((r) => r.some((c) => c !== ""));
}

const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export type Mapping = Record<string, number | null>;

/**
 * Zoekt welke kolom bij welk veld hoort. Zonder herkenbare kopregel nemen we
 * aan dat de kolommen in de standaardvolgorde staan.
 */
export function guessMapping(rows: string[][], kind: ImportKind): { mapping: Mapping; hasHeader: boolean } {
  const fields = importFields[kind];
  const header = (rows[0] ?? []).map(normalize);
  const mapping: Mapping = {};
  const used = new Set<number>();
  for (const field of fields) {
    const idx = header.findIndex((h, i) => !used.has(i) && field.synonyms.includes(h));
    mapping[field.key] = idx >= 0 ? idx : null;
    if (idx >= 0) used.add(idx);
  }
  const hasHeader = fields.some((f) => f.required && mapping[f.key] !== null);
  if (!hasHeader) {
    const width = rows[0]?.length ?? 0;
    fields.forEach((f, i) => (mapping[f.key] = i < width ? i : null));
  }
  return { mapping, hasHeader };
}

const roomTypeSynonyms: Record<string, string> = {
  "": "klas",
  klas: "klas",
  klaslokaal: "klas",
  gewoon: "klas",
  labo: "labo",
  lab: "labo",
  laboratorium: "labo",
  wetenschapslokaal: "labo",
  techniek: "techniek",
  technieklokaal: "techniek",
  techniekklas: "techniek",
  atelier: "techniek",
  computer: "computer",
  computerklas: "computer",
  computerlokaal: "computer",
  pc: "computer",
  ict: "computer",
  informatica: "computer",
  sport: "sport",
  sporthal: "sport",
  sportzaal: "sport",
  turnzaal: "sport",
  lo: "sport",
};

export function normalizeRoomType(raw: string): string {
  const key = normalize(raw).replace(/ /g, "");
  return roomTypeSynonyms[key] ?? normalize(raw).slice(0, 30);
}

/**
 * Raadt de soort lokaal uit de naam: "Labo 2" is een labo, "Sporthal" is sport.
 * Een naam zonder herkenbaar woord is een klaslokaal.
 */
export function guessRoomType(...names: string[]): string {
  for (const word of names.flatMap((name) => normalize(name).split(" "))) {
    const type = word ? roomTypeSynonyms[word] : undefined;
    if (type && type !== "klas") return type;
  }
  return "klas";
}

const toInt = (raw: string | undefined): number | null => {
  if (!raw) return null;
  const n = Number(raw.replace(",", "."));
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
};

/** Een getal van 1 tot en met max, anders niets. */
const upTo = (raw: string | undefined, max: number): number | null => {
  const n = toInt(raw);
  return n !== null && n <= max ? n : null;
};

export type ImportResult = {
  data: SchoolData;
  added: number;
  // Wat er automatisch bij kwam (bv. leerkrachten uit een lijst lesopdrachten).
  created: { leerkrachten: number; klassen: number };
  // known: de rij is overgeslagen omdat ze er al stond; dat is geen fout.
  skipped: { row: number; reason: string; known?: true }[];
  // De rij is wel overgenomen, maar één cel niet (bv. een lokaal dat niet bestaat).
  warnings: { row: number; reason: string }[];
};

const splitNames = (raw: string, separators: RegExp) =>
  raw
    .split(separators)
    .map((s) => s.trim())
    .filter(Boolean);

/** "Woensdag", "woe" of "3" -> 2. Geeft null als de dag niet in de dagindeling staat. */
export function parseDay(raw: string, days: string[]): number | null {
  const key = normalize(raw);
  if (!key) return null;
  const names = days.map(normalize);
  const exact = names.indexOf(key);
  if (exact >= 0) return exact;
  if (/^\d+$/.test(key)) {
    const n = Number(key);
    return n >= 1 && n <= days.length ? n - 1 : null;
  }
  const starts = names.flatMap((name, i) => (key.length >= 2 && name.startsWith(key) ? [i] : []));
  return starts.length === 1 ? starts[0] : null;
}

/** "donderdag", "ma, do" of "maandag en donderdag" -> weekdagen vanaf 0; undefined als iets geen lesdag is. */
export function parseWeekdays(raw: string, days: string[]): number[] | null | undefined {
  const text = raw.trim();
  if (!text || /^(elke dag|alle dagen|-)$/i.test(text)) return null;
  const out = new Set<number>();
  for (const part of text.split(/\s*(?:,|;|\+|\/|\ben\b)\s*/i).filter(Boolean)) {
    const day = parseDay(part.replace(/^(elke|iedere)\s+/i, ""), days);
    if (day === null) return undefined;
    out.add(day);
  }
  return out.size > 0 ? [...out].sort((a, b) => a - b) : null;
}

/**
 * "3", "1-4", "5, 6" of leeg (de hele dag) -> nummers van lesuren vanaf 0.
 * Geeft null als er iets staat dat geen lesuur is.
 */
export function parsePeriods(raw: string, periods: string[]): number[] | null {
  const text = raw.trim().toLowerCase();
  const all = periods.map((_, i) => i);
  if (!text || ["hele dag", "heel de dag", "volledige dag", "alle", "alles", "dag"].includes(text)) return all;
  if (["voormiddag", "vm", "ochtend"].includes(text)) return all.slice(0, Math.ceil(periods.length / 2));
  if (["namiddag", "nm", "middag"].includes(text)) return all.slice(Math.ceil(periods.length / 2));
  const label = periods.findIndex((p) => p.trim().toLowerCase() === text);
  if (label >= 0 && !/^\d+$/.test(text)) return [label];
  // Excel maakt van "1-4" ongevraagd een datum (1 april). Die lezen we terug als lesuur 1 tot 4.
  const asDate = text.match(/^(\d{2})\/(\d{2})\/\d{4}$/);
  const source = asDate ? `${Number(asDate[1])}-${Number(asDate[2])}` : text;
  const found = new Set<number>();
  for (const part of source.split(/[,;+&]|\ben\b/)) {
    const range = part.trim().match(/^(\d+)(?:\s*(?:-|–|tot|t\/m|tem)\s*(\d+))?$/);
    if (!range) return null;
    const from = Number(range[1]);
    const to = Number(range[2] ?? range[1]);
    if (from < 1 || to > periods.length || from > to) return null;
    for (let n = from; n <= to; n++) found.add(n - 1);
  }
  return [...found];
}

/** Voegt de rijen toe aan de schoolgegevens. Bestaande namen worden hergebruikt, niet verdubbeld. */
export function applyImport(
  data: SchoolData,
  kind: ImportKind,
  rows: string[][],
  mapping: Mapping,
  hasHeader: boolean,
): ImportResult {
  const body = hasHeader ? rows.slice(1) : rows;
  const offset = hasHeader ? 2 : 1; // rijnummer zoals in Excel
  const get = (row: string[], key: string) => {
    const idx = mapping[key];
    return idx === null || idx === undefined ? "" : (row[idx] ?? "").trim();
  };
  const next: SchoolData = {
    ...data,
    teachers: [...data.teachers],
    classes: [...data.classes],
    rooms: [...data.rooms],
    lessons: [...data.lessons],
  };
  const result: ImportResult = { data: next, added: 0, created: { leerkrachten: 0, klassen: 0 }, skipped: [], warnings: [] };
  const teacherByName = new Map(next.teachers.map((t) => [normalize(t.name), t]));
  const classByName = new Map(next.classes.map((c) => [normalize(c.name), c]));
  const roomByName = new Map(next.rooms.map((r) => [normalize(r.name), r]));
  const campusByName = new Map<string, string>();
  for (const name of [...next.rooms, ...next.classes].map((x) => x.campus)) {
    if (name && !campusByName.has(normalize(name))) campusByName.set(normalize(name), name);
  }

  // Lesopdrachten die er vóór het inlezen al stonden: hetzelfde vak voor dezelfde klassen,
  // met dezelfde leerkrachten en evenveel uren. Zo verdubbelt een bestand dat je uit Roostr
  // downloadde en weer inleest niets.
  const lessonKey = (subject: string, teacherIds: string[], classIds: string[], hours: number, week: Week | null) =>
    [normalize(subject), [...new Set(teacherIds)].sort().join(","), [...new Set(classIds)].sort().join(","), hours, week ?? ""].join("|");
  const existingLessons = new Set(data.lessons.map((l) => lessonKey(l.subject, l.teacher_ids, l.class_ids, l.hours, l.week ?? null)));

  const teacherFor = (name: string) => {
    let t = teacherByName.get(normalize(name));
    if (!t) {
      t = blankTeacher(name);
      next.teachers.push(t);
      teacherByName.set(normalize(name), t);
      result.created.leerkrachten++;
    }
    return t;
  };
  const classFor = (name: string) => {
    let c = classByName.get(normalize(name));
    if (!c) {
      c = blankClass(name);
      next.classes.push(c);
      classByName.set(normalize(name), c);
      result.created.klassen++;
    }
    return c;
  };

  // Een gebruikerslijst uit het schoolplatform bevat ook leerlingen en ouders: die horen niet bij de leerkrachten.
  let notStaff = 0;
  let firstNotStaff = 0;

  body.forEach((row, i) => {
    const skip = (reason: string) => result.skipped.push({ row: i + offset, reason });
    const skipKnown = (reason: string) => result.skipped.push({ row: i + offset, reason, known: true });
    const warn = (reason: string) => result.warnings.push({ row: i + offset, reason });
    // Het eigen of vaste lokaal bij een leerkracht of klas: alleen als dat lokaal bestaat.
    // Eén schrijfwijze per campus: "campus noord" wordt de "Campus Noord" die er al stond.
    const campusName = (raw: string): string | null => {
      const name = raw.trim().slice(0, 40);
      if (!name) return null;
      const known = campusByName.get(normalize(name));
      if (!known) campusByName.set(normalize(name), name);
      return known ?? name;
    };
    const homeRoom = (raw: string): string | null => {
      if (!raw) return null;
      const room = roomByName.get(normalize(raw));
      if (!room) warn(`lokaal ${raw} bestaat niet, dus niet ingevuld`);
      return room?.id ?? null;
    };

    if (kind === "lesopdrachten") {
      const subject = get(row, "vak");
      // Meerdere leerkrachten met + of &; een komma kan bij de naam horen ("Peeters, An").
      const teacherNames = splitNames(get(row, "leerkracht"), /[+&]/);
      const classNames = splitNames(get(row, "klas"), /[+,/&]/);
      const hours = toInt(get(row, "uren"));
      if (!subject) return skip("geen vak");
      if (subject.length > 80) return skip("de naam van het vak is langer dan 80 tekens");
      if ([...teacherNames, ...classNames].some((n) => n.length > 80)) return skip("een naam is langer dan 80 tekens");
      if (teacherNames.length === 0) warn("nog geen leerkracht, kies er later een");
      if (teacherNames.length > 6) return skip("meer dan 6 leerkrachten");
      if (classNames.length === 0) return skip("geen klas");
      if (classNames.length > 20) return skip("meer dan 20 klassen");
      if (hours === null || hours > 40) return skip("aantal uren is geen getal tussen 1 en 40");
      const weekCell = get(row, "week");
      const week = parseWeek(weekCell) ?? null;
      if (parseWeek(weekCell) === undefined) warn(`week "${weekCell}" is geen A of B, dus de les staat elke week`);
      const momentCell = get(row, "moment");
      const moment = parseMoment(momentCell);
      if (momentCell && !moment && !/even|geen|^-$/i.test(momentCell)) warn(`moment "${momentCell}" niet begrepen (bv. voormiddag, liefst namiddag of alleen namiddag), dus zonder moment ingelezen`);
      const notCell = get(row, "nietop");
      const notPeriods = notCell && !/^(geen|-)$/i.test(notCell.trim()) ? parsePeriods(notCell, next.grid.periods) : [];
      if (notPeriods === null) warn(`"niet op" "${notCell}" is geen lesuur (bv. 5 of 5-6), dus zonder ingelezen`);
      else if (notPeriods.length >= next.grid.periods.length) warn(`"niet op" "${notCell}" sluit alle lesuren uit, dus zonder ingelezen`);
      const notDayCell = get(row, "nietopdag");
      const parsedDays = notDayCell && !/^(geen|-)$/i.test(notDayCell.trim()) ? parseWeekdays(notDayCell, next.grid.days) : null;
      const notDays = parsedDays === undefined ? null : (parsedDays ?? []);
      if (parsedDays === undefined) warn(`"niet op dag" "${notDayCell}" is geen lesdag (bv. maandag of ma, wo), dus zonder ingelezen`);
      else if (notDays && notDays.length >= next.grid.days.length) warn(`"niet op dag" "${notDayCell}" sluit alle dagen uit, dus zonder ingelezen`);
      const knownTeachers = teacherNames.map((n) => teacherByName.get(normalize(n))?.id);
      const knownClasses = classNames.map((n) => classByName.get(normalize(n))?.id);
      if (
        knownTeachers.every((id) => id !== undefined) &&
        knownClasses.every((id) => id !== undefined) &&
        existingLessons.has(lessonKey(subject, knownTeachers as string[], knownClasses as string[], hours, week))
      ) {
        return skipKnown(`${subject} voor ${classNames.join(" + ")} staat er al`);
      }

      // Vaste lokalen: de kolom "Vast lokaal", of een lokaalnaam in de kolom "Soort lokaal".
      const fixed: Room[] = [];
      for (const roomName of splitNames(get(row, "vastlokaal"), /[+,/&]/)) {
        const room = roomByName.get(normalize(roomName));
        if (room) fixed.push(room);
        else warn(`lokaal ${roomName} bestaat niet, dus niet als vast lokaal ingevuld`);
      }
      const typeCell = get(row, "lokaal");
      // "Labo" blijft een soort lokaal, ook als er toevallig een lokaal zo heet.
      const isType = normalize(typeCell).replace(/ /g, "") in roomTypeSynonyms || next.rooms.some((r) => r.type === normalize(typeCell));
      const namedRoom = typeCell && !isType ? roomByName.get(normalize(typeCell)) : undefined;
      if (namedRoom && fixed.length === 0) fixed.push(namedRoom);
      const roomType = namedRoom ? namedRoom.type : typeCell || fixed.length === 0 ? normalizeRoomType(typeCell) : fixed[0].type;

      // Blokken: "2" is twee blokuren, "1x3" één blok van drie lesuren; of de lengte in een eigen kolom.
      const blocks = parseBlocks(get(row, "blokuren"));
      if (!blocks) warn(`blokken "${get(row, "blokuren")}" niet begrepen (bv. 2 of 1x3), dus zonder blokken ingelezen`);
      const lengthCell = get(row, "bloklengte");
      const length = lengthCell ? toInt(lengthCell) : null;
      if (lengthCell && (length === null || length < 2 || length > 4)) warn(`een blok telt 2, 3 of 4 lesuren, niet "${lengthCell}"`);
      const blockLength = length !== null && length >= 2 && length <= 4 ? length : (blocks?.size ?? 2);
      const blockCount = Math.min(blocks?.count ?? 0, maxBlocks(hours, blockLength), 20);

      next.lessons.push({
        id: newId("les"),
        subject,
        teacher_ids: [...new Set(teacherNames.map((t) => teacherFor(t).id))],
        class_ids: [...new Set(classNames.map((c) => classFor(c).id))],
        hours,
        room_type: roomType,
        ...(fixed.length > 0 ? { room_ids: [...new Set(fixed.map((r) => r.id))] } : {}),
        ...(upTo(get(row, "leerlingen"), 2000) !== null ? { size: upTo(get(row, "leerlingen"), 2000) } : {}),
        max_per_day: upTo(get(row, "max"), 16),
        double_periods: blockCount,
        ...(blockCount > 0 && blockLength !== 2 ? { block_size: blockLength } : {}),
        ...(blocks?.sameDay && blockCount >= 2 ? { blocks_same_day: true } : {}),
        cluster: get(row, "cluster").slice(0, 40) || null,
        ...(get(row, "apartedag").trim() && !/^(geen|-)$/i.test(get(row, "apartedag").trim()) ? { day_group: get(row, "apartedag").trim().slice(0, 40) } : {}),
        ...(week ? { week } : {}),
        ...(moment ? { moment } : {}),
        ...(notPeriods && notPeriods.length > 0 && notPeriods.length < next.grid.periods.length ? { not_periods: notPeriods } : {}),
        ...(notDays && notDays.length > 0 && notDays.length < next.grid.days.length ? { not_days: notDays } : {}),
      });
      result.added++;
      return;
    }

    if (kind === "beschikbaarheid") {
      const teacherName = get(row, "leerkracht");
      if (!teacherName) return skip("geen leerkracht");
      const teacher = teacherByName.get(normalize(teacherName));
      // Een klas in deze lijst: lesuren waarop ze niet op school is (stage, zwemmen elders).
      const absentClass = teacher ? undefined : classByName.get(normalize(teacherName));
      // Een lokaal in deze lijst: lesuren waarop het elke week niet beschikbaar is (sporthal van de gemeente).
      const closedRoom = teacher || absentClass ? undefined : next.rooms.find((r) => normalize(r.name) === normalize(teacherName));
      if (!teacher && !absentClass && !closedRoom) return skip(`leerkracht, klas of lokaal ${teacherName} bestaat niet`);
      const day = parseDay(get(row, "dag"), next.grid.days);
      if (day === null) return skip(`dag "${get(row, "dag")}" staat niet in de dagindeling`);
      const periods = parsePeriods(get(row, "lesuur"), next.grid.periods);
      if (periods === null) return skip(`lesuur "${get(row, "lesuur")}" is geen lesuur tussen 1 en ${next.grid.periods.length}`);
      const wish = /liever|wens|voorkeur|indien mogelijk/.test(normalize(get(row, "soort")));
      const slots: Slot[] = periods
        .map((period) => ({ day, period }))
        .filter((slot) => !next.grid.closed.some((c) => sameSlot(c, slot)));
      if (closedRoom) {
        const others = (closedRoom.unavailable ?? []).filter((s) => !slots.some((slot) => sameSlot(s, slot)));
        next.rooms[next.rooms.findIndex((r) => r.id === closedRoom.id)] = { ...closedRoom, unavailable: [...others, ...slots] };
        result.added++;
        return;
      }
      if (absentClass) {
        const away = (absentClass.unavailable ?? []).filter((s) => !slots.some((slot) => sameSlot(s, slot)));
        const wishes = (absentClass.wishes ?? []).filter((w) => !slots.some((slot) => sameSlot(w.slot, slot)));
        const updatedClass = wish
          ? { ...absentClass, unavailable: away, wishes: [...wishes, ...slots.map((slot) => ({ slot, weight: 3 }))] }
          : { ...absentClass, unavailable: [...away, ...slots], ...(absentClass.wishes ? { wishes } : {}) };
        next.classes[next.classes.findIndex((c) => c.id === absentClass.id)] = updatedClass;
        classByName.set(normalize(teacherName), updatedClass);
        result.added++;
        return;
      }
      if (!teacher) return;
      const updated = {
        ...teacher,
        unavailable: teacher.unavailable.filter((s) => !slots.some((slot) => sameSlot(s, slot))),
        wishes: teacher.wishes.filter((w) => !slots.some((slot) => sameSlot(w.slot, slot))),
      };
      if (wish) updated.wishes.push(...slots.map((slot) => ({ slot, weight: 3 })));
      else updated.unavailable.push(...slots);
      next.teachers[next.teachers.findIndex((t) => t.id === teacher.id)] = updated;
      teacherByName.set(normalize(teacherName), updated);
      result.added++;
      return;
    }

    if (kind === "vrijedagen") {
      const start = parseDate(get(row, "van"));
      if (!start) return skip(`"${get(row, "van")}" is geen datum (schrijf bv. 2/11/2026)`);
      const endCell = get(row, "tot");
      const end = endCell ? parseDate(endCell) : start;
      if (!end) return skip(`"${endCell}" is geen datum (schrijf bv. 8/11/2026)`);
      if (end < start) return skip("de laatste dag valt vóór de eerste");
      const label = get(row, "naam");
      if (label.length > 80) return skip("de naam is langer dan 80 tekens");
      const part = parseDayPart(get(row, "deel"));
      if (part === undefined) return skip(`"${get(row, "deel")}" is geen dagdeel (schrijf voormiddag, namiddag of niets)`);
      const scope = parseClassScope(get(row, "klassen"), next.classes);
      if (!scope.ok) return skip(scope.error);
      const class_ids = scope.ids;
      const weekdayCell = get(row, "weekdagen");
      const weekdays = weekdayCell ? parseWeekdays(weekdayCell, next.grid.days) : null;
      if (weekdays === undefined) return skip(`"${weekdayCell}" zijn geen lesdagen (schrijf bv. donderdag of ma, do)`);
      const current = holidaysOf(next.grid);
      if (current.some((h) => holidayKey(h) === holidayKey({ start, end, part, class_ids, weekdays }))) return skipKnown(`${label || "deze periode"} staat er al`);
      if (current.length >= 100) return skip("er staan al 100 vrije periodes");
      const fallback = part ? `Vrije ${part}` : start === end ? "Vrije dag" : "Vakantie";
      const holidays = [
        ...current,
        { name: label || fallback, start, end, ...(part ? { part } : {}), ...(class_ids ? { class_ids } : {}), ...(weekdays ? { weekdays } : {}) },
      ];
      next.grid = { ...next.grid, holidays: holidays.sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end)) };
      result.added++;
      return;
    }

    if (kind === "leerkrachten" && isNotStaff(get(row, "functie"))) {
      if (notStaff++ === 0) firstNotStaff = i + offset;
      return;
    }
    // Voornaam en naam in aparte kolommen (zoals in veel gebruikerslijsten): samen "An Peeters".
    const name = kind === "leerkrachten" && get(row, "voornaam") ? `${get(row, "voornaam")} ${get(row, "naam")}`.trim() : get(row, "naam");
    if (!name) return skip("geen naam");
    if (name.length > 80) return skip("de naam is langer dan 80 tekens");
    if (kind === "leerkrachten") {
      if (teacherByName.has(normalize(name))) return skipKnown(`${name} bestaat al`);
      const days = upTo(get(row, "dagen"), 7);
      const room = homeRoom(get(row, "lokaal"));
      const t = {
        ...blankTeacher(name),
        max_periods_per_day: upTo(get(row, "max"), 16),
        ...(days !== null ? { max_days_per_week: days } : {}),
        ...(upTo(get(row, "naelkaar"), 16) !== null ? { max_consecutive: upTo(get(row, "naelkaar"), 16) } : {}),
        ...(upTo(get(row, "halvedagen"), 10) !== null ? { free_half_days: upTo(get(row, "halvedagen"), 10) } : {}),
        ...(upTo(get(row, "minperdag"), 16) !== null ? { min_periods_per_day: upTo(get(row, "minperdag"), 16) } : {}),
        ...(room ? { home_room_id: room } : {}),
        ...(upTo(get(row, "opdracht"), 60) !== null ? { target_hours: upTo(get(row, "opdracht"), 60) } : {}),
        ...(parseStaffRole(get(row, "functie")) ? { role: parseStaffRole(get(row, "functie")) } : {}),
        ...(get(row, "code") ? { code: get(row, "code").slice(0, 20) } : {}),
      };
      next.teachers.push(t);
      teacherByName.set(normalize(name), t);
    } else if (kind === "klassen") {
      if (classByName.has(normalize(name))) return skipKnown(`${name} bestaat al`);
      const max = upTo(get(row, "max"), 16);
      const room = homeRoom(get(row, "lokaal"));
      const campus = campusName(get(row, "campus"));
      const titular = get(row, "titularis") ? teacherByName.get(normalize(get(row, "titularis"))) : undefined;
      const c = {
        ...blankClass(name, upTo(get(row, "aantal"), 500) ?? 20),
        ...(max !== null ? { max_periods_per_day: max } : {}),
        ...(room ? { home_room_id: room } : {}),
        ...(campus ? { campus } : {}),
        ...(titular ? { titular_id: titular.id } : {}),
        ...(parseYes(get(row, "bus")) ? { full_days: true } : {}),
      };
      if (get(row, "titularis") && !titular) warn(`klastitularis "${get(row, "titularis")}" is geen leerkracht, dus zonder ingelezen`);
      next.classes.push(c);
      classByName.set(normalize(name), c);
    } else {
      if (roomByName.has(normalize(name))) return skipKnown(`${name} bestaat al`);
      const campus = campusName(get(row, "campus"));
      const r = { ...blankRoom(name, normalizeRoomType(get(row, "soort")), upTo(get(row, "plaatsen"), 2000) ?? 30), ...(campus ? { campus } : {}) };
      next.rooms.push(r);
      roomByName.set(normalize(name), r);
    }
    result.added++;
  });

  if (notStaff > 0) {
    result.warnings.push({
      row: firstNotStaff,
      reason: notStaff === 1 ? "1 rij met de rol leerling of ouder niet ingelezen (alleen personeel)" : `${notStaff} rijen met de rol leerling of ouder niet ingelezen (alleen personeel)`,
    });
  }
  return result;
}

/** De rol van een leerling of ouder (bv. de basisrol in een gebruikerslijst): geen personeel. */
export function isNotStaff(role: string): boolean {
  return /^(leerling(en)?|ouders?|leerling\s*\(.*\)|ouder\s*\(.*\)|student|pupil|parent)$/i.test(role.trim());
}

/**
 * Leest voor wie een vrije periode geldt: leeg of "hele school" is iedereen; anders klasnamen
 * gescheiden door komma's, "+" of "en", of een leerjaar ("1ste jaar", "2e jaar", "jaar 3").
 */
export function parseClassScope(raw: string, classes: SchoolClass[]): { ok: true; ids: string[] | null } | { ok: false; error: string } {
  const text = raw.trim();
  if (!text || /^(de )?(hele|volledige|ganse) school$|^(iedereen|alle klassen|allen|alle|school|-)$/i.test(text)) return { ok: true, ids: null };
  const ids = new Set<string>();
  for (const part of text.split(/\s*(?:,|;|\+|\/|\ben\b)\s*/i).filter(Boolean)) {
    const year = /^(?:het\s+)?(\d+)\s*(?:ste|de|e|stes)?\s+(?:jaar|leerjaar)$|^(?:jaar|leerjaar)\s+(\d+)$/i.exec(part);
    if (year) {
      const n = year[1] ?? year[2];
      const members = classes.filter((c) => /^\s*(\d+)/.exec(c.name)?.[1] === n);
      if (members.length === 0) return { ok: false, error: `er is geen klas in het ${part}` };
      members.forEach((c) => ids.add(c.id));
      continue;
    }
    const found = classes.find((c) => normalize(c.name) === normalize(part));
    if (!found) return { ok: false, error: `klas "${part}" bestaat niet` };
    ids.add(found.id);
  }
  const list = classes.filter((c) => ids.has(c.id)).map((c) => c.id);
  return { ok: true, ids: list.length === classes.length ? null : list };
}
