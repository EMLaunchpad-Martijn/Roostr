// Schoolgegevens en roosters als Excel-werkmap: wat erin komt te staan, en hoe
// Roostr in een werkmap van de school herkent welk tabblad wat is.
import { blockSize } from "./blocks";
import { classesOf, holidaysOf, parseDate, partOf, weekdayNames, weekdaysOf } from "./holidays";
import { usesWeeks } from "./weeks";
import { momentText } from "./moments";
import { applyImport, guessMapping, importFields, type ImportKind, type ImportResult, type Mapping } from "./import";
import { roomTypeLabels, staffRoleLabels } from "./school-edit";
import type { SchoolData } from "./school-schema";
import type { Placement } from "./types";
import type { WorkbookSheet } from "./xlsx-read";
import type { SheetCell, SheetImage, SheetSpec } from "./xlsx-write";

export const kop = (labels: string[]): SheetCell[] => labels.map((value) => ({ value, style: "kop" as const }));

/**
 * De volgorde waarin een werkmap wordt ingelezen: lokalen eerst, zodat klassen,
 * leerkrachten en lesopdrachten ernaar kunnen verwijzen, en leerkrachten vóór klassen,
 * omdat een klas naar haar klastitularis kan verwijzen.
 */
export const importOrder: ImportKind[] = ["lokalen", "leerkrachten", "klassen", "lesopdrachten", "beschikbaarheid", "vrijedagen"];

export const kindLabels: Record<ImportKind, string> = {
  lesopdrachten: "Lesopdrachten",
  leerkrachten: "Leerkrachten",
  klassen: "Klassen",
  lokalen: "Lokalen",
  beschikbaarheid: "Beschikbaarheid",
  vrijedagen: "Vrije dagen",
};

const kindCounts: Record<ImportKind, [string, string]> = {
  lesopdrachten: ["lesopdracht", "lesopdrachten"],
  leerkrachten: ["leerkracht", "leerkrachten"],
  klassen: ["klas", "klassen"],
  lokalen: ["lokaal", "lokalen"],
  beschikbaarheid: ["rij beschikbaarheid", "rijen beschikbaarheid"],
  vrijedagen: ["vakantie of vrije dag", "vakanties en vrije dagen"],
};

/** "1 lokaal", "3 lokalen", "2 rijen beschikbaarheid": een aantal met het juiste woord erbij. */
export function countLabel(kind: ImportKind, n: number): string {
  return `${n} ${kindCounts[kind][n === 1 ? 0 : 1]}`;
}

/** Wat er bij het inlezen vanzelf bijkwam, bv. ", 1 nieuwe leerkracht, 2 nieuwe klassen". */
export function createdLabel(created: { leerkrachten: number; klassen: number }): string {
  const parts = [
    created.leerkrachten > 0 ? `${created.leerkrachten} nieuwe ${created.leerkrachten === 1 ? "leerkracht" : "leerkrachten"}` : "",
    created.klassen > 0 ? `${created.klassen} nieuwe ${created.klassen === 1 ? "klas" : "klassen"}` : "",
  ].filter(Boolean);
  return parts.map((part) => `, ${part}`).join("");
}

/** "2026-11-02" -> "02/11/2026", zoals Excel in België een datum toont. */
const belgianDate = (iso: string) => iso.split("-").reverse().join("/");

/** Opeenvolgende lesuren samen: [0,1,2,5] -> "1-3, 6" */
function periodRanges(periods: number[]): string {
  const sorted = [...periods].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; i++) {
    let j = i;
    while (sorted[j + 1] === sorted[j] + 1) j++;
    parts.push(j > i ? `${sorted[i] + 1}-${sorted[j] + 1}` : `${sorted[i] + 1}`);
    i = j;
  }
  return parts.join(", ");
}

/** Alle gegevens van de school als tabbladen die Roostr ook weer kan inlezen. */
export function schoolSheets(data: SchoolData): SheetSpec[] {
  const teachers = new Map(data.teachers.map((t) => [t.id, t.name]));
  const classes = new Map(data.classes.map((c) => [c.id, c.name]));
  const rooms = new Map(data.rooms.map((r) => [r.id, r.name]));
  const typeLabel = (type: string) => roomTypeLabels[type] ?? type;

  const availability: SheetCell[][] = [];
  for (const t of data.teachers) {
    for (const [soort, slots] of [
      ["Niet beschikbaar", t.unavailable],
      ["Liever niet", t.wishes.map((w) => w.slot)],
    ] as const) {
      data.grid.days.forEach((dayName, day) => {
        const periods = slots.filter((s) => s.day === day).map((s) => s.period);
        if (periods.length === 0) return;
        const open = data.grid.periods.filter((_, p) => !data.grid.closed.some((c) => c.day === day && c.period === p)).length;
        availability.push([t.name, dayName, periods.length >= open ? "hele dag" : periodRanges(periods), soort]);
      });
    }
  }
  // Klassen die niet altijd op school zijn (stage, zwemmen elders) staan in dezelfde lijst.
  // Een klas kan ook lesuren hebben waarop ze liever geen les heeft.
  for (const c of data.classes) {
    for (const [soort, slots] of [
      ["Niet op school", c.unavailable ?? []],
      ["Liever niet", (c.wishes ?? []).map((w) => w.slot)],
    ] as const) {
      data.grid.days.forEach((dayName, day) => {
        const periods = slots.filter((s) => s.day === day).map((s) => s.period);
        if (periods.length === 0) return;
        const open = data.grid.periods.filter((_, p) => !data.grid.closed.some((x) => x.day === day && x.period === p)).length;
        availability.push([c.name, dayName, periods.length >= open ? "hele dag" : periodRanges(periods), soort]);
      });
    }
  }
  // Lokalen die elke week op vaste lesuren niet beschikbaar zijn (bv. de sporthal van de gemeente).
  for (const r of data.rooms) {
    data.grid.days.forEach((dayName, day) => {
      const periods = (r.unavailable ?? []).filter((s) => s.day === day).map((s) => s.period);
      if (periods.length === 0) return;
      const open = data.grid.periods.filter((_, p) => !data.grid.closed.some((x) => x.day === day && x.period === p)).length;
      availability.push([r.name, dayName, periods.length >= open ? "hele dag" : periodRanges(periods), "Niet beschikbaar"]);
    });
  }

  return [
    {
      name: "Lesopdrachten",
      frozenRows: 1,
      widths: [22, 26, 16, 8, 16, 10, 12, 14, 18, 12, 8, 18, 14, 18, 14],
      rows: [
        kop(["Vak", "Leerkracht", "Klas", "Uren", "Soort lokaal", "Blokuren", "Max per dag", "Cluster", "Vast lokaal", "Leerlingen", "Week", "Moment", "Niet op lesuur", "Niet op dag", "Aparte dag"]),
        ...data.lessons.map((l): SheetCell[] => [
          l.subject,
          l.teacher_ids.map((id) => teachers.get(id) ?? "").join(" + "),
          l.class_ids.map((id) => classes.get(id) ?? "").join(" + "),
          l.hours,
          typeLabel(l.room_type),
          // Een blokuur als getal; langere blokken als "1x3" (één blok van drie lesuren).
          l.double_periods ? (blockSize(l) === 2 ? l.double_periods : `${l.double_periods}x${blockSize(l)}`) : null,
          l.max_per_day ?? null,
          l.cluster ?? null,
          (l.room_ids ?? []).map((id) => rooms.get(id) ?? "").filter(Boolean).join(" + ") || null,
          l.size ?? null,
          l.week ?? null,
          momentText(l.moment) || null,
          l.not_periods?.length ? periodRanges(l.not_periods) : null,
          l.not_days?.length ? l.not_days.map((d) => data.grid.days[d] ?? "").filter(Boolean).join(", ") : null,
          l.day_group || null,
        ]),
      ],
    },
    {
      name: "Leerkrachten",
      frozenRows: 1,
      widths: [26, 22, 22, 16, 12, 14, 10, 18, 20],
      rows: [
        kop(["Naam", "Max lesuren per dag", "Max dagen per week", "Eigen lokaal", "Opdracht", "Functie", "Code", "Max na elkaar", "Vrije halve dagen"]),
        ...data.teachers.map((t): SheetCell[] => [
          t.name,
          t.max_periods_per_day ?? null,
          t.max_days_per_week ?? null,
          (t.home_room_id && rooms.get(t.home_room_id)) || null,
          t.target_hours ?? null,
          t.role && t.role !== "leerkracht" ? staffRoleLabels[t.role] : null,
          t.code || null,
          t.max_consecutive ?? null,
          t.free_half_days ?? null,
        ]),
      ],
    },
    {
      name: "Klassen",
      frozenRows: 1,
      widths: [16, 12, 22, 16, 18, 22, 12],
      rows: [
        kop(["Klas", "Leerlingen", "Max lesuren per dag", "Vast lokaal", "Campus", "Klastitularis", "Busvervoer"]),
        ...data.classes.map((c): SheetCell[] => [
          c.name,
          c.size,
          c.max_periods_per_day ?? null,
          (c.home_room_id && rooms.get(c.home_room_id)) || null,
          c.campus || null,
          (c.titular_id && teachers.get(c.titular_id)) || null,
          c.full_days ? "ja" : null,
        ]),
      ],
    },
    {
      name: "Lokalen",
      frozenRows: 1,
      widths: [18, 16, 10, 18],
      rows: [
        kop(["Lokaal", "Soort", "Plaatsen", "Campus"]),
        ...data.rooms.map((r): SheetCell[] => [r.name, typeLabel(r.type), r.capacity, r.campus || null]),
      ],
    },
    {
      name: "Beschikbaarheid",
      frozenRows: 1,
      widths: [26, 14, 12, 18],
      rows: [kop(["Leerkracht, klas of lokaal", "Dag", "Lesuur", "Soort"]), ...availability],
    },
    {
      name: "Vrije dagen",
      frozenRows: 1,
      widths: [30, 14, 14, 14, 24, 18],
      rows: [
        kop(["Naam", "Van", "Tot en met", "Dagdeel", "Klassen", "Elke week op"]),
        ...holidaysOf(data.grid).map((h): SheetCell[] => [
          h.name,
          belgianDate(h.start),
          belgianDate(h.end),
          partOf(h) ?? "",
          (classesOf(h) ?? []).map((id) => data.classes.find((c) => c.id === id)?.name ?? "").filter(Boolean).join(", "),
          (weekdaysOf(h) ?? []).map((d) => weekdayNames[d]).join(", "),
        ]),
      ],
    },
  ];
}

const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

// Woorden in de naam van een tabblad die verraden wat erin staat.
const sheetWords: Record<ImportKind, string[]> = {
  lesopdrachten: ["lesopdracht", "opdracht", "lessen", "lessentabel", "lesverdeling", "urenverdeling"],
  leerkrachten: ["leerkracht", "leraar", "leraren", "docent", "personeel", "team"],
  klassen: ["klas", "klassen", "groep", "leerlingen"],
  lokalen: ["lokaal", "lokalen", "ruimte"],
  beschikbaarheid: ["beschikbaar", "afwezig", "wensen", "desiderata"],
  vrijedagen: ["vrije dag", "vakantie", "verlof", "kalender", "jaarkalender"],
};

/** Het blad met het logo en wat uitleg dat Roostr zelf in een werkmap zet; bij het inlezen telt het niet mee. */
export const aboutSheetName = "Over dit bestand";

/** Het logo van Roostr op de maat waarop het in een werkmap staat. */
export const sheetLogo = (png: Uint8Array): SheetImage => ({ png, width: 178, height: 52, description: "Roostr, powered by EM Launchpad" });

export function aboutSheet(logo: SheetImage | null, today: string): SheetSpec {
  return {
    name: aboutSheetName,
    widths: [100],
    rowHeights: { 0: 48 },
    image: logo ?? undefined,
    rows: [
      [],
      [{ value: "Gegevens van de school, uit Roostr", style: "titel" }],
      [`Gedownload op ${today}.`],
      [],
      ["Elk tabblad is een lijst: lesopdrachten, leerkrachten, klassen, lokalen en beschikbaarheid."],
      ["Je kan de lijsten in Excel aanvullen en dit bestand weer inlezen in Roostr met “Hele school inlezen uit Excel”."],
      ["Laat de eerste rij van elk tabblad staan: aan die kolomnamen herkent Roostr wat er staat."],
      ["Wat al in Roostr staat, wordt bij het inlezen niet verdubbeld."],
      ["Bij Blokuren staat hoeveel blokuren een lesopdracht heeft. Een langer blok schrijf je als 1x3 of 2x4: één blok van drie lesuren, of twee blokken van vier."],
    ],
  };
}

export type SheetPlan = {
  kind: ImportKind;
  sheet: WorkbookSheet;
  mapping: Mapping;
  /** Rijen zonder de kopregel. */
  rowCount: number;
};

export type WorkbookPlan = { parts: SheetPlan[]; unknown: WorkbookSheet[] };

/**
 * Zoekt bij elk tabblad wat erin staat. Een soort gegevens komt alleen in
 * aanmerking als de kopregel alle verplichte kolommen heeft. De soort met de
 * meeste herkende kolommen wint, en de naam van het tabblad weegt het zwaarst.
 * Bij twijfel blijft het tabblad ongebruikt. Meerdere tabbladen van dezelfde
 * soort mogen (bv. lesopdrachten per graad).
 */
export function planWorkbook(sheets: WorkbookSheet[]): WorkbookPlan {
  const parts: SheetPlan[] = [];
  const unknown: WorkbookSheet[] = [];
  for (const sheet of sheets) {
    if (sheet.name === aboutSheetName) continue;
    const name = normalize(sheet.name);
    const candidates = importOrder.flatMap((kind) => {
      const { mapping, hasHeader } = guessMapping(sheet.rows, kind);
      const complete = hasHeader && importFields[kind].every((f) => !f.required || mapping[f.key] !== null);
      if (!complete) return [];
      // "Van" en "tot" staan ook boven uren of bedragen: het zijn pas vrije dagen als er een datum onder staat.
      const named = sheetWords[kind].some((w) => name.includes(w));
      if (kind === "vrijedagen" && !named && !sheet.rows.slice(1, 6).some((row) => parseDate(row[mapping.van!] ?? ""))) return [];
      const mapped = Object.values(mapping).filter((v) => v !== null).length;
      return [{ kind, mapping, score: mapped + (named ? 100 : 0) }];
    });
    candidates.sort((a, b) => b.score - a.score);
    const [best, second] = candidates;
    if (!best || second?.score === best.score) unknown.push(sheet);
    else parts.push({ kind: best.kind, sheet, mapping: best.mapping, rowCount: sheet.rows.length - 1 });
  }
  // Stabiel sorteren: binnen één soort blijft de volgorde van de tabbladen.
  parts.sort((a, b) => importOrder.indexOf(a.kind) - importOrder.indexOf(b.kind));
  return { parts, unknown };
}

export type WorkbookResult = { data: SchoolData; parts: { kind: ImportKind; sheet: string; result: ImportResult; rowNames?: string[] }[] };

/** Hoe een rij heet in een melding: "rij 4", of de naam die het bestand zelf aan die rij geeft (bv. "les 12"). */
export const rowLabel = (part: { rowNames?: string[] }, row: number): string => part.rowNames?.[row - 1] || `rij ${row}`;

/** Leest alle herkende tabbladen in, in de volgorde waarin ze naar elkaar verwijzen. */
export function applyWorkbook(data: SchoolData, plan: WorkbookPlan): WorkbookResult {
  let current = data;
  const parts: WorkbookResult["parts"] = [];
  for (const part of plan.parts) {
    const result = applyImport(current, part.kind, part.sheet.rows, part.mapping, true);
    current = result.data;
    parts.push({ kind: part.kind, sheet: part.sheet.name, result, rowNames: part.sheet.rowNames });
  }
  return { data: current, parts };
}

/** Een kleine voorbeeldschool, om te tonen hoe een werkmap eruit kan zien. */
export function exampleSheets(): SheetSpec[] {
  const klas = (rows: SheetCell[][], name: string, header: string[], widths: number[]): SheetSpec => ({
    name,
    frozenRows: 1,
    widths,
    rows: [kop(header), ...rows],
  });
  return [
    klas(
      [
        ["Wiskunde", "Mevr. Peeters", "1A", 4, "Klaslokaal", null, null, null, null, null, null, null],
        ["Wiskunde", "Mevr. Peeters", "1B", 4, "Klaslokaal", null, null, null, null, null, null, null],
        ["Nederlands", "Dhr. Janssens", "1A", 5, "Klaslokaal", null, 2, null, null, null, null, "Liefst voormiddag"],
        ["Natuurwetenschappen", "Mevr. Claes", "1A", 2, "Labo", 1, null, null, "Labo 1", null, null, null],
        ["Lichamelijke opvoeding", "Dhr. Willems", "1A + 1B", 2, "Sport", 1, null, null, null, null, null, "Liefst namiddag"],
        ["Frans", "Mevr. Dubois", "1A", 3, "Klaslokaal", null, null, null, null, null, null, null],
        // Om de twee weken: aardrijkskunde in de A-week, geschiedenis in de B-week.
        ["Aardrijkskunde", "Mevr. Dubois", "1B", 1, "Klaslokaal", null, null, null, null, null, "A", null],
        ["Geschiedenis", "Dhr. Janssens", "1B", 1, "Klaslokaal", null, null, null, null, null, "B", null],
      ],
      "Lesopdrachten",
      ["Vak", "Leerkracht", "Klas", "Uren", "Soort lokaal", "Blokuren", "Max per dag", "Cluster", "Vast lokaal", "Leerlingen", "Week", "Moment"],
      [24, 22, 14, 8, 16, 10, 12, 12, 14, 12, 8, 18],
    ),
    klas(
      [
        ["Mevr. Peeters", 6, null, "A101"],
        ["Dhr. Janssens", null, null, null],
        ["Mevr. Claes", null, 3, "Labo 1"],
        ["Dhr. Willems", null, null, null],
        ["Mevr. Dubois", null, 4, null],
      ],
      "Leerkrachten",
      ["Naam", "Max lesuren per dag", "Max dagen per week", "Eigen lokaal", "Opdracht"],
      [22, 22, 22, 16, 12],
    ),
    klas(
      [
        ["1A", 24, 7, "A101", null],
        ["1B", 22, 7, "A102", null],
      ],
      "Klassen",
      ["Klas", "Leerlingen", "Max lesuren per dag", "Vast lokaal", "Campus"],
      [12, 12, 22, 16, 18],
    ),
    klas(
      [
        ["A101", "Klaslokaal", 28, null],
        ["A102", "Klaslokaal", 28, null],
        ["Labo 1", "Labo", 24, null],
        ["Sporthal", "Sport", 60, null],
      ],
      "Lokalen",
      ["Lokaal", "Soort", "Plaatsen", "Campus"],
      [16, 16, 10, 18],
    ),
    klas(
      [
        ["Mevr. Claes", "Maandag", "hele dag", "Niet beschikbaar"],
        ["Mevr. Claes", "Vrijdag", "hele dag", "Niet beschikbaar"],
        ["Mevr. Dubois", "Woensdag", "1-2", "Liever niet"],
        ["Sporthal", "Woensdag", "1-2", "Niet beschikbaar"],
      ],
      "Beschikbaarheid",
      ["Leerkracht, klas of lokaal", "Dag", "Lesuur", "Soort"],
      [22, 14, 12, 18],
    ),
    klas(
      [
        ["Herfstvakantie", "02/11/2026", "08/11/2026", null, null],
        ["Wapenstilstand", "11/11/2026", null, null, null, null],
        ["Pedagogische studiedag", "25/11/2026", null, null, null, null],
        ["Uitstap 1ste jaar", "04/12/2026", null, null, "1ste jaar", null],
        ["Oudercontact", "17/12/2026", null, "namiddag", null, null],
        ["Kerstvakantie", "21/12/2026", "03/01/2027", null, null, null],
        ["Project buiten school 1B", "11/01/2027", "26/03/2027", null, "1B", "donderdag"],
      ],
      "Vrije dagen",
      ["Naam", "Van", "Tot en met", "Dagdeel", "Klassen", "Elke week op"],
      [30, 14, 14, 14, 18, 18],
    ),
  ];
}

type View = "klas" | "leerkracht" | "lokaal";

/**
 * Het rooster als werkmap: een lijst van alle lessen, en per klas, leerkracht en
 * lokaal een weekrooster onder elkaar (dagen als kolommen, lesuren als rijen).
 */
export type SheetBrand = { title: string; logo?: SheetImage | null };

/** Een hoofding van drie rijen boven het blad: ruimte voor het logo, de titel en een lege rij. */
export function brandSheet(sheet: SheetSpec, brand: SheetBrand): SheetSpec {
  return {
    ...sheet,
    rows: [[], [{ value: brand.title, style: "titel" }], [], ...sheet.rows],
    rowHeights: { 0: 48 },
    image: brand.logo ?? undefined,
    frozenRows: sheet.frozenRows ? sheet.frozenRows + 3 : undefined,
  };
}

export function rosterSheets(
  school: SchoolData,
  placements: Placement[],
  // Met een titel (en logo) begint elk blad met een hoofding van drie rijen.
  brand?: SheetBrand,
): SheetSpec[] {
  const branded = (sheet: SheetSpec): SheetSpec => (brand ? brandSheet(sheet, brand) : sheet);
  const lessons = new Map(school.lessons.map((l) => [l.id, l]));
  const teachers = new Map(school.teachers.map((t) => [t.id, t.name]));
  const classes = new Map(school.classes.map((c) => [c.id, c.name]));
  const rooms = new Map(school.rooms.map((r) => [r.id, r.name]));
  const { days, periods } = school.grid;
  const classNames = (ids: string[]) => ids.map((id) => classes.get(id) ?? "").join(" + ");
  const teacherNames = (ids: string[]) => ids.map((id) => teachers.get(id) ?? "").join(", ");

  // Met A- en B-weken: een kolom Week in de lijst, en "Week A" boven de les in de weekroosters.
  const weeks = usesWeeks(school);
  const weekOf = (p: Placement) => lessons.get(p.lesson_id)?.week ?? "";
  const sorted = [...placements]
    .filter((p) => lessons.has(p.lesson_id))
    .sort((a, b) => a.day - b.day || a.period - b.period || weekOf(a).localeCompare(weekOf(b)) || a.lesson_id.localeCompare(b.lesson_id));

  const list: SheetSpec = {
    name: "Alle lessen",
    frozenRows: 1,
    landscape: true,
    widths: [12, 8, 12, 24, 16, 26, 14, ...(weeks ? [12] : [])],
    rows: [
      kop(["Dag", "Lesuur", "Tijd", "Vak", "Klas", "Leerkracht", "Lokaal", ...(weeks ? ["Week"] : [])]),
      ...sorted.map((p): SheetCell[] => {
        const lesson = lessons.get(p.lesson_id)!;
        return [
          days[p.day] ?? "",
          p.period + 1,
          periods[p.period] ?? "",
          lesson.subject,
          classNames(lesson.class_ids),
          teacherNames(lesson.teacher_ids),
          rooms.get(p.room_id) ?? "",
          ...(weeks ? [lesson.week ?? "elke week"] : []),
        ];
      }),
    ],
  };

  const grids = (view: View, name: string, entities: { id: string; name: string }[]): SheetSpec => {
    const rows: SheetCell[][] = [];
    for (const entity of entities) {
      const mine = sorted.filter((p) => {
        const lesson = lessons.get(p.lesson_id)!;
        if (view === "klas") return lesson.class_ids.includes(entity.id);
        if (view === "leerkracht") return lesson.teacher_ids.includes(entity.id);
        return p.room_id === entity.id;
      });
      if (mine.length === 0) continue;
      if (rows.length > 0) rows.push([]);
      rows.push([{ value: entity.name, style: "titel" }]);
      rows.push(kop(["Lesuur", ...days]));
      periods.forEach((label, period) => {
        rows.push([
          { value: label.trim() === String(period + 1) ? label : `${period + 1}\n${label}`, style: "blok" },
          ...days.map((_, day): SheetCell => {
            const texts = mine
              .filter((p) => p.day === day && p.period === period)
              .map((p) => {
                const lesson = lessons.get(p.lesson_id)!;
                const room = rooms.get(p.room_id) ?? "";
                const lines =
                  view === "klas"
                    ? [lesson.subject, teacherNames(lesson.teacher_ids), room]
                    : view === "leerkracht"
                      ? [lesson.subject, classNames(lesson.class_ids), room]
                      : [lesson.subject, classNames(lesson.class_ids), teacherNames(lesson.teacher_ids)];
                return [lesson.week ? `Week ${lesson.week}` : "", ...lines].filter(Boolean).join("\n");
              });
            return { value: texts.join("\n\n"), style: "blok" };
          }),
        ]);
      });
    }
    return { name, landscape: true, widths: [10, ...days.map(() => 24)], rows: rows.length > 0 ? rows : [["Nog geen lessen ingepland."]] };
  };

  const byName = <T extends { name: string }>(items: T[]) =>
    [...items].sort((a, b) => a.name.localeCompare(b.name, "nl", { numeric: true }));

  return [
    list,
    grids("klas", "Per klas", byName(school.classes)),
    grids("leerkracht", "Per leerkracht", byName(school.teachers)),
    grids("lokaal", "Per lokaal", byName(school.rooms)),
  ].map(branded);
}
