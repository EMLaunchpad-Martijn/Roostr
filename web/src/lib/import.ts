// Importeren uit Excel (plakken) of CSV: tekst → rijen → kolommen herkennen → gegevens toevoegen.
import { blankClass, blankRoom, blankTeacher, newId } from "./school-edit";
import type { SchoolData } from "./school-schema";

export type ImportKind = "lesopdrachten" | "leerkrachten" | "klassen" | "lokalen";

export type Field = { key: string; label: string; required?: boolean; synonyms: string[] };

export const importFields: Record<ImportKind, Field[]> = {
  lesopdrachten: [
    { key: "vak", label: "Vak", required: true, synonyms: ["vak", "vakken", "les", "vaknaam", "subject"] },
    { key: "leerkracht", label: "Leerkracht", required: true, synonyms: ["leerkracht", "lkr", "docent", "leraar", "titularis", "teacher"] },
    { key: "klas", label: "Klas", required: true, synonyms: ["klas", "klassen", "groep", "klasgroep", "lesgroep", "class"] },
    { key: "uren", label: "Uren per week", required: true, synonyms: ["uren", "uur", "lesuren", "u", "aantal uren", "uren per week", "lestijden", "hours"] },
    { key: "lokaal", label: "Soort lokaal", synonyms: ["lokaal", "soort lokaal", "lokaaltype", "type lokaal", "vaklokaal", "room"] },
    { key: "blokuren", label: "Blokuren", synonyms: ["blokuren", "blokuur", "blok", "dubbele uren", "dubbel uur"] },
    { key: "max", label: "Max. per dag", synonyms: ["max", "max per dag", "maximum per dag"] },
    { key: "cluster", label: "Cluster", synonyms: ["cluster", "clustergroep", "keuzegroep"] },
  ],
  leerkrachten: [
    { key: "naam", label: "Naam", required: true, synonyms: ["naam", "leerkracht", "lkr", "docent", "leraar", "name"] },
    { key: "max", label: "Max. lesuren per dag", synonyms: ["max", "max per dag", "max lesuren per dag"] },
  ],
  klassen: [
    { key: "naam", label: "Naam", required: true, synonyms: ["naam", "klas", "klasnaam", "groep", "name"] },
    { key: "aantal", label: "Aantal leerlingen", synonyms: ["aantal", "leerlingen", "aantal leerlingen", "grootte", "lln", "size"] },
  ],
  lokalen: [
    { key: "naam", label: "Naam", required: true, synonyms: ["naam", "lokaal", "lokaalnaam", "nummer", "name"] },
    { key: "soort", label: "Soort", synonyms: ["soort", "type", "soort lokaal", "lokaaltype"] },
    { key: "plaatsen", label: "Plaatsen", synonyms: ["plaatsen", "capaciteit", "aantal plaatsen", "aantal", "capacity"] },
  ],
};

/** Splitst geplakte tekst of CSV in rijen en cellen. Herkent tab, puntkomma en komma. */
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

const toInt = (raw: string | undefined): number | null => {
  if (!raw) return null;
  const n = Number(raw.replace(",", "."));
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
};

export type ImportResult = {
  data: SchoolData;
  added: number;
  // Wat er automatisch bij kwam (bv. leerkrachten uit een lijst lesopdrachten).
  created: { leerkrachten: number; klassen: number };
  skipped: { row: number; reason: string }[];
};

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
  const result: ImportResult = { data: next, added: 0, created: { leerkrachten: 0, klassen: 0 }, skipped: [] };
  const teacherByName = new Map(next.teachers.map((t) => [normalize(t.name), t]));
  const classByName = new Map(next.classes.map((c) => [normalize(c.name), c]));
  const roomByName = new Map(next.rooms.map((r) => [normalize(r.name), r]));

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

  body.forEach((row, i) => {
    const skip = (reason: string) => result.skipped.push({ row: i + offset, reason });

    if (kind === "lesopdrachten") {
      const subject = get(row, "vak");
      const teacher = get(row, "leerkracht");
      const classNames = get(row, "klas")
        .split(/[+,/&]/)
        .map((s) => s.trim())
        .filter(Boolean);
      const hours = toInt(get(row, "uren"));
      if (!subject) return skip("geen vak");
      if (!teacher) return skip("geen leerkracht");
      if (classNames.length === 0) return skip("geen klas");
      if (hours === null || hours > 40) return skip("aantal uren is geen getal tussen 1 en 40");
      next.lessons.push({
        id: newId("les"),
        subject,
        teacher_ids: [teacherFor(teacher).id],
        class_ids: [...new Set(classNames.map((c) => classFor(c).id))],
        hours,
        room_type: normalizeRoomType(get(row, "lokaal")),
        max_per_day: toInt(get(row, "max")),
        double_periods: Math.min(toInt(get(row, "blokuren")) ?? 0, Math.floor(hours / 2)),
        cluster: get(row, "cluster") || null,
      });
      result.added++;
      return;
    }

    const name = get(row, "naam");
    if (!name) return skip("geen naam");
    if (kind === "leerkrachten") {
      if (teacherByName.has(normalize(name))) return skip(`${name} bestaat al`);
      const t = { ...blankTeacher(name), max_periods_per_day: toInt(get(row, "max")) };
      next.teachers.push(t);
      teacherByName.set(normalize(name), t);
    } else if (kind === "klassen") {
      if (classByName.has(normalize(name))) return skip(`${name} bestaat al`);
      const c = blankClass(name, toInt(get(row, "aantal")) ?? 20);
      next.classes.push(c);
      classByName.set(normalize(name), c);
    } else {
      if (roomByName.has(normalize(name))) return skip(`${name} bestaat al`);
      const r = blankRoom(name, normalizeRoomType(get(row, "soort")), toInt(get(row, "plaatsen")) ?? 30);
      next.rooms.push(r);
      roomByName.set(normalize(name), r);
    }
    result.added++;
  });

  return result;
}
