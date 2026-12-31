// Samen aan de gegevens werken: als een collega intussen bewaarde, voegt Roostr beide versies samen
// in plaats van de wijzigingen van de ene of de andere weg te gooien.
//
// Een driewegs-samenvoeging: `base` is de versie waarop jij begon, `mine` wat jij nu hebt en
// `theirs` wat de collega bewaarde. Leerkrachten, klassen, lokalen en lesopdrachten worden per id
// samengevoegd, en binnen één item per veld. Alleen wat beide kanten anders wijzigden, is een
// botsing: daar wint standaard jouw versie, tenzij je voor die botsing de versie van de collega kiest.
import { sameValue } from "./data-history";
import { dropMissingRooms } from "./site-plan";
import type { SchoolData } from "./school-schema";

const same = sameValue;

export type ListKey = "teachers" | "classes" | "rooms" | "lessons";
export const listKeys: ListKey[] = ["teachers", "classes", "rooms", "lessons"];

type WholeKey = "grid" | "holidays" | "weights" | "site";

export type MergeConflict = {
  // Uniek per botsing, om een keuze aan te koppelen.
  key: string;
  section: ListKey | WholeKey;
  // Het item (bij leerkrachten, klassen, lokalen en lesopdrachten).
  id?: string;
  // Het veld binnen het item; leeg als één kant het hele item verwijderde.
  field?: string;
  // Jouw waarde en die van de collega; `undefined` = verwijderd.
  mine: unknown;
  theirs: unknown;
};

export type MergeResult = {
  data: SchoolData;
  conflicts: MergeConflict[];
  // Verwijzingen die na het samenvoegen niet meer klopten en zijn rechtgezet, in gewone taal.
  repairs: string[];
};

type Item = { id: string } & Record<string, unknown>;

/** Driewegs per veld voor één item dat aan beide kanten nog bestaat. */
function mergeItem(section: ListKey, base: Item | undefined, mine: Item, theirs: Item, conflicts: MergeConflict[], theirsFor: Set<string>): Item {
  if (same(mine, theirs)) return mine;
  const out: Record<string, unknown> = {};
  const fields = new Set([...Object.keys(mine), ...Object.keys(theirs), ...Object.keys(base ?? {})]);
  for (const field of fields) {
    const b = base?.[field];
    const m = mine[field];
    const t = theirs[field];
    let value: unknown;
    if (same(m, t)) value = m;
    else if (base && same(m, b)) value = t;
    else if (base && same(t, b)) value = m;
    else {
      // Beide kanten wijzigden dit veld (of het item is aan beide kanten nieuw met dezelfde id).
      const key = `${section}:${mine.id}:${field}`;
      conflicts.push({ key, section, id: mine.id, field, mine: m, theirs: t });
      value = theirsFor.has(key) ? t : m;
    }
    if (value !== undefined) out[field] = value;
  }
  return out as Item;
}

function mergeList(section: ListKey, base: Item[], mine: Item[], theirs: Item[], conflicts: MergeConflict[], theirsFor: Set<string>): Item[] {
  const b = new Map(base.map((x) => [x.id, x]));
  const m = new Map(mine.map((x) => [x.id, x]));
  const t = new Map(theirs.map((x) => [x.id, x]));
  const result = new Map<string, Item>();

  const decide = (id: string) => {
    const bi = b.get(id);
    const mi = m.get(id);
    const ti = t.get(id);
    if (mi && ti) return mergeItem(section, bi, mi, ti, conflicts, theirsFor);
    if (!mi && !ti) return undefined;
    // Aan één kant weg of nieuw.
    const kept = (mi ?? ti)!;
    if (!bi) return kept; // nieuw aan één kant
    if (same(kept, bi)) return undefined; // de andere kant verwijderde, deze kant liet het staan
    // De ene kant verwijderde, de andere wijzigde: een botsing. Standaard blijft het gewijzigde item
    // staan, tenzij je de versie kiest van wie het verwijderde.
    const key = `${section}:${id}:`;
    conflicts.push({ key, section, id, mine: mi, theirs: ti });
    const removedByMine = !mi;
    const chooseTheirs = theirsFor.has(key);
    if (removedByMine) return chooseTheirs ? ti : undefined;
    return chooseTheirs ? undefined : mi;
  };

  // De volgorde van de collega, met wat jij toevoegde op de plaats waar jij het zette.
  const order: string[] = theirs.map((x) => x.id);
  const placed = new Set(order);
  mine.forEach((x, i) => {
    if (placed.has(x.id)) return;
    const before = mine.slice(0, i).reverse().find((y) => placed.has(y.id));
    const at = before ? order.indexOf(before.id) + 1 : 0;
    order.splice(at, 0, x.id);
    placed.add(x.id);
  });
  for (const id of order) {
    const item = decide(id);
    if (item) result.set(id, item);
  }
  return [...result.values()];
}

function mergeWhole<T>(section: WholeKey, base: T, mine: T, theirs: T, conflicts: MergeConflict[], theirsFor: Set<string>): T {
  if (same(mine, theirs)) return mine;
  if (same(mine, base)) return theirs;
  if (same(theirs, base)) return mine;
  const key = `${section}::`;
  conflicts.push({ key, section, mine, theirs });
  return theirsFor.has(key) ? theirs : mine;
}

/** Haalt verwijzingen weg naar leerkrachten, klassen of lokalen die er niet meer zijn. */
export function repairReferences(data: SchoolData): { data: SchoolData; repairs: string[] } {
  const teachers = new Set(data.teachers.map((t) => t.id));
  const classes = new Set(data.classes.map((c) => c.id));
  const rooms = new Set(data.rooms.map((r) => r.id));
  let lessonTeachers = 0;
  let droppedLessons = 0;
  let roomRefs = 0;
  const lessons = data.lessons.flatMap((l) => {
    const class_ids = l.class_ids.filter((id) => classes.has(id));
    if (class_ids.length === 0) {
      droppedLessons++;
      return [];
    }
    const teacher_ids = l.teacher_ids.filter((id) => teachers.has(id));
    if (teacher_ids.length !== l.teacher_ids.length) lessonTeachers++;
    let room_ids = l.room_ids;
    if (room_ids && room_ids.some((id) => !rooms.has(id))) {
      roomRefs++;
      room_ids = room_ids.filter((id) => rooms.has(id));
      if (room_ids.length === 0) room_ids = null;
    }
    if (class_ids.length === l.class_ids.length && teacher_ids.length === l.teacher_ids.length && room_ids === l.room_ids) return [l];
    return [{ ...l, class_ids, teacher_ids, room_ids }];
  });
  const fixRoom = <T extends { home_room_id?: string | null }>(x: T): T => {
    if (x.home_room_id && !rooms.has(x.home_room_id)) {
      roomRefs++;
      return { ...x, home_room_id: null };
    }
    return x;
  };
  const out: SchoolData = {
    ...data,
    lessons,
    teachers: data.teachers.map(fixRoom),
    classes: data.classes.map((c) => {
      const fixed = fixRoom(c);
      return fixed.titular_id && !teachers.has(fixed.titular_id) ? { ...fixed, titular_id: null } : fixed;
    }),
  };
  if (data.site) out.site = dropMissingRooms(data.site, data.rooms);
  const repairs: string[] = [];
  if (droppedLessons) repairs.push(`${droppedLessons} ${droppedLessons === 1 ? "lesopdracht" : "lesopdrachten"} weg omdat de klas niet meer bestaat`);
  if (lessonTeachers) repairs.push(`${lessonTeachers} ${lessonTeachers === 1 ? "lesopdracht" : "lesopdrachten"} zonder een leerkracht die niet meer bestaat`);
  if (roomRefs) repairs.push(`${roomRefs} ${roomRefs === 1 ? "verwijzing" : "verwijzingen"} naar een lokaal dat niet meer bestaat weggehaald`);
  return { data: out, repairs };
}

/**
 * Voegt jouw wijzigingen (`mine`, begonnen van `base`) samen met wat een collega intussen bewaarde
 * (`theirs`). `theirsFor` bevat de sleutels van de botsingen waarvoor je de versie van de collega kiest.
 */
export function mergeSchoolData(base: SchoolData, mine: SchoolData, theirs: SchoolData, theirsFor: Set<string> = new Set()): MergeResult {
  const conflicts: MergeConflict[] = [];
  const lists = Object.fromEntries(
    listKeys.map((k) => [k, mergeList(k, base[k] as Item[], mine[k] as Item[], theirs[k] as Item[], conflicts, theirsFor)]),
  ) as unknown as Pick<SchoolData, ListKey>;

  const { holidays: hb, ...gb } = base.grid;
  const { holidays: hm, ...gm } = mine.grid;
  const { holidays: ht, ...gt } = theirs.grid;
  const grid = mergeWhole("grid", gb, gm, gt, conflicts, theirsFor);
  const holidays = mergeWhole("holidays", hb ?? [], hm ?? [], ht ?? [], conflicts, theirsFor);
  const weights = mergeWhole("weights", base.weights ?? null, mine.weights ?? null, theirs.weights ?? null, conflicts, theirsFor);
  const site = mergeWhole("site", base.site ?? null, mine.site ?? null, theirs.site ?? null, conflicts, theirsFor);

  const merged: SchoolData = {
    ...theirs,
    ...lists,
    grid: { ...grid, ...(holidays.length > 0 || mine.grid.holidays || theirs.grid.holidays ? { holidays } : {}) },
  };
  // Alleen meenemen als een van de versies het had: zo blijft een school zonder voorkeuren gelijk.
  if (weights !== null || "weights" in theirs || "weights" in mine) merged.weights = weights;
  else delete merged.weights;
  if (site !== null || "site" in theirs || "site" in mine) merged.site = site;
  else delete merged.site;
  const { data, repairs } = repairReferences(merged);
  return { data, conflicts, repairs };
}

const sectionNames: Record<ListKey, string> = {
  teachers: "Leerkracht",
  classes: "Klas",
  rooms: "Lokaal",
  lessons: "Lesopdracht",
};

const wholeNames: Record<WholeKey, string> = {
  grid: "De dagindeling",
  holidays: "Vakanties en vrije dagen",
  weights: "De voorkeuren",
  site: "De plattegrond",
};

const fieldNames: Record<string, string> = {
  name: "naam",
  subject: "vak",
  hours: "lesuren",
  teacher_ids: "leerkrachten",
  class_ids: "klassen",
  room_ids: "lokalen",
  room_type: "soort lokaal",
  size: "aantal leerlingen",
  capacity: "plaatsen",
  type: "soort",
  unavailable: "niet beschikbaar",
  wishes: "wensen",
  max_periods_per_day: "hoogstens lesuren per dag",
  max_days_per_week: "hoogstens dagen per week",
  max_consecutive: "hoogstens lesuren na elkaar",
  min_periods_per_day: "minstens lesuren op een lesdag",
  free_half_days: "vrije halve dagen",
  max_per_day: "hoogstens per dag",
  home_room_id: "vast lokaal",
  titular_id: "klastitularis",
  full_days: "busvervoer",
  target_hours: "opdracht",
  role: "functie",
  code: "code",
  double_periods: "blokuren",
  block_size: "lesuren per blok",
  blocks_same_day: "blokken op dezelfde dag",
  cluster: "cluster",
  week: "week",
  moment: "moment van de dag",
  not_periods: "lesuren waarop de les niet mag",
  not_days: "dagen waarop de les niet mag",
  day_group: "aparte dag",
  campus: "campus",
};

/** De naam van het item van een botsing, zoals de gebruiker het kent ("Lesopdracht Wiskunde (1A)"). */
export function conflictTitle(c: MergeConflict, data: SchoolData): string {
  if (!c.id) return wholeNames[c.section as WholeKey];
  const section = c.section as ListKey;
  const item = ((c.mine ?? c.theirs) && !c.field ? (c.mine ?? c.theirs) : data[section].find((x) => x.id === c.id)) as Item | undefined;
  let label = c.id;
  if (item) {
    if (section === "lessons") {
      const classNames = ((item.class_ids as string[]) ?? []).map((id) => data.classes.find((k) => k.id === id)?.name ?? id);
      label = `${String(item.subject)}${classNames.length ? ` (${classNames.join(", ")})` : ""}`;
    } else label = String(item.name ?? c.id);
  }
  const what = c.field ? `: ${fieldNames[c.field] ?? c.field}` : "";
  return `${sectionNames[section]} ${label}${what}`;
}

/** Een waarde uit een botsing, kort en leesbaar. */
export function conflictValue(c: MergeConflict, side: "mine" | "theirs", data: SchoolData): string {
  const v = c[side];
  if (v === undefined) return "verwijderd";
  if (!c.id) return side === "mine" ? "jouw versie" : "de versie van je collega";
  if (!c.field) return "gewijzigd";
  if (v === null || v === "") return "leeg";
  const nameOf = (list: { id: string; name: string }[], id: string) => list.find((x) => x.id === id)?.name ?? id;
  if (Array.isArray(v)) {
    if (v.length === 0) return "geen";
    if (c.field === "teacher_ids") return v.map((id) => nameOf(data.teachers, id)).join(", ");
    if (c.field === "class_ids") return v.map((id) => nameOf(data.classes, id)).join(", ");
    if (c.field === "room_ids") return v.map((id) => nameOf(data.rooms, id)).join(", ");
    if (c.field === "unavailable") return `${v.length} ${v.length === 1 ? "lesuur" : "lesuren"}`;
    if (c.field === "wishes") return `${v.length} ${v.length === 1 ? "wens" : "wensen"}`;
    return v.map(String).join(", ");
  }
  if (c.field === "home_room_id" && typeof v === "string") return nameOf(data.rooms, v);
  if (c.field === "titular_id" && typeof v === "string") return nameOf(data.teachers, v);
  if (typeof v === "boolean") return v ? "ja" : "nee";
  if (typeof v === "object") return "gewijzigd";
  return String(v);
}
