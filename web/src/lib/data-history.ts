// Vorige versies van de schoolgegevens: wat er tussen twee versies veranderde, in gewone taal
// ("2 lesopdrachten erbij, 1 leerkracht weg, de dagindeling gewijzigd").
import type { SchoolData } from "./school-schema";

// Zoveel vorige versies bewaart Roostr per school.
export const HISTORY_KEEP = 50;

type Named = { id: string };

const sections: { key: "teachers" | "classes" | "rooms" | "lessons"; one: string; many: string }[] = [
  { key: "lessons", one: "lesopdracht", many: "lesopdrachten" },
  { key: "teachers", one: "leerkracht", many: "leerkrachten" },
  { key: "classes", one: "klas", many: "klassen" },
  { key: "rooms", one: "lokaal", many: "lokalen" },
];

/** JSON met de sleutels op volgorde: PostgreSQL (jsonb) bewaart de sleutels in een andere volgorde dan het scherm. */
export function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}

/** Dezelfde waarde, ongeacht de volgorde van de sleutels. */
export const sameValue = (a: unknown, b: unknown) => stableJson(a ?? null) === stableJson(b ?? null);
const same = sameValue;

function compareList(before: Named[], after: Named[]): { added: number; removed: number; changed: number } {
  const old = new Map(before.map((x) => [x.id, x]));
  const now = new Map(after.map((x) => [x.id, x]));
  let added = 0;
  let removed = 0;
  let changed = 0;
  for (const [id, x] of now) {
    const prev = old.get(id);
    if (!prev) added++;
    else if (!same(prev, x)) changed++;
  }
  for (const id of old.keys()) if (!now.has(id)) removed++;
  return { added, removed, changed };
}

/** Wat er veranderde van `before` naar `after`, als korte zinnetjes. Leeg: niets. */
export function dataChanges(before: SchoolData, after: SchoolData): string[] {
  const out: string[] = [];
  for (const s of sections) {
    const { added, removed, changed } = compareList(before[s.key] as Named[], after[s.key] as Named[]);
    const word = (n: number) => (n === 1 ? s.one : s.many);
    const parts = [added && `${added} ${word(added)} erbij`, removed && `${removed} ${word(removed)} weg`, changed && `${changed} ${word(changed)} gewijzigd`].filter(Boolean);
    if (parts.length) out.push(parts.join(", "));
  }
  const { holidays: hb, ...gridBefore } = before.grid;
  const { holidays: ha, ...gridAfter } = after.grid;
  if (!same(gridBefore, gridAfter)) out.push("de dagindeling gewijzigd");
  if (!same(hb ?? [], ha ?? [])) out.push("vakanties of vrije dagen gewijzigd");
  if (!same(before.weights ?? null, after.weights ?? null)) out.push("de voorkeuren gewijzigd");
  if (!same(before.site ?? null, after.site ?? null)) out.push("de plattegrond gewijzigd");
  return out;
}

/** Hoeveel er in een versie staat: "12 leerkrachten, 8 klassen, 20 lokalen, 140 lesopdrachten". */
export function dataSize(data: SchoolData): string {
  const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
  return [
    n(data.teachers.length, "leerkracht", "leerkrachten"),
    n(data.classes.length, "klas", "klassen"),
    n(data.rooms.length, "lokaal", "lokalen"),
    n(data.lessons.length, "lesopdracht", "lesopdrachten"),
  ].join(", ");
}
