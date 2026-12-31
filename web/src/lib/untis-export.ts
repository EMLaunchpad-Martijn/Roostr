// Het rooster als DIF-bestanden van Untis (GPU001 tot GPU006), om het in te lezen in een ander
// programma dat die bestanden kent, zoals het lesrooster van Smartschool of Informat. Dezelfde
// veldvolgorde als bij het inlezen (untis.ts, uit de handleiding van Untis). Niet getest met
// Smartschool of Informat zelf: wel dat Roostr de bestanden terugleest tot hetzelfde rooster.
import { strToU8, zipSync } from "fflate";
import type { SchoolData } from "./school-schema";
import type { Placement } from "./types";

// Tekens die in de tekenset van Windows (1252) een eigen plaats hebben tussen 0x80 en 0x9f.
const cp1252: Record<string, number> = {
  "€": 0x80, "‚": 0x82, "ƒ": 0x83, "„": 0x84, "…": 0x85, "†": 0x86, "‡": 0x87, "ˆ": 0x88, "‰": 0x89, "Š": 0x8a, "‹": 0x8b, "Œ": 0x8c, "Ž": 0x8e,
  "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "˜": 0x98, "™": 0x99, "š": 0x9a, "›": 0x9b, "œ": 0x9c, "ž": 0x9e, "Ÿ": 0x9f,
};

/** Tekst in de tekenset van Windows, zoals Untis ze standaard schrijft. Wat er niet in past, wordt een vraagteken. */
export function windows1252(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  let n = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    out[n++] = code < 0x80 || (code >= 0xa0 && code <= 0xff) ? code : (cp1252[ch] ?? 0x3f);
  }
  return out.subarray(0, n);
}

const TITLES = /^(dhr|mevr|mevrouw|meneer|mr|mw|juf|juffrouw|meester|mt|zr|br|dr|ir|lic)\.?$/i;
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/**
 * De afkorting van elke leerkracht in Untis: de eigen code als de school die invulde, anders de eerste drie
 * letters van de familienaam ("Mevr. Peeters" wordt PEE), met een cijfer erachter bij dubbels.
 */
export function teacherCodes(teachers: SchoolData["teachers"]): Map<string, string> {
  const out = new Map<string, string>();
  const taken = new Set<string>();
  for (const t of teachers) {
    const own = t.code?.trim();
    if (own) {
      out.set(t.id, own);
      taken.add(own.toUpperCase());
    }
  }
  for (const t of teachers) {
    if (out.has(t.id)) continue;
    const words = plain(t.name)
      .split(/[\s.]+/)
      .filter((w) => w && !TITLES.test(w))
      .map((w) => w.replace(/[^A-Za-z0-9]/g, ""))
      .filter(Boolean);
    const base = (words.at(-1) ?? "LK").slice(0, 3).toUpperCase();
    let code = base;
    for (let i = 2; taken.has(code); i++) code = `${base}${i}`;
    taken.add(code);
    out.set(t.id, code);
  }
  return out;
}

// Een tekstveld tussen aanhalingstekens; een aanhalingsteken erin wordt een enkel.
const text = (value: string) => `"${value.replace(/"/g, "'").replace(/[\r\n]+/g, " ").trim()}"`;
type Field = string | number | null | undefined;
const line = (fields: Field[]) => fields.map((f) => (f === null || f === undefined || f === "" ? "" : typeof f === "number" ? String(f) : text(f))).join(",");
/** Een regel met de velden op hun plaats (1 = eerste veld), lege velden ertussen. */
const placed = (count: number, values: Record<number, Field>) => line(Array.from({ length: count }, (_, i) => values[i + 1]));

export type UntisFiles = Record<"GPU001.TXT" | "GPU002.TXT" | "GPU003.TXT" | "GPU004.TXT" | "GPU005.TXT" | "GPU006.TXT", string>;

/**
 * Het rooster en de gegevens als DIF-bestanden van Untis. Elke lesopdracht krijgt een lesnummer; de
 * lesopdrachten van één cluster delen een nummer (een koppeling in Untis). Een regel per klas en per leerkracht.
 */
export function untisFiles(data: SchoolData, placements: Placement[]): UntisFiles {
  const codes = teacherCodes(data.teachers);
  const className = new Map(data.classes.map((c) => [c.id, c.name]));
  const roomName = new Map(data.rooms.map((r) => [r.id, r.name]));
  const teacherList = (ids: string[]) => (ids.length > 0 ? ids.map((id) => codes.get(id) ?? "") : [""]);

  // Lesnummers: per lesopdracht, of per cluster.
  const numbers = new Map<string, number>();
  const clusters = new Map<string, number>();
  let next = 1;
  for (const l of data.lessons) {
    const cluster = l.cluster?.trim().toLowerCase();
    if (cluster) {
      if (!clusters.has(cluster)) clusters.set(cluster, next++);
      numbers.set(l.id, clusters.get(cluster)!);
    } else numbers.set(l.id, next++);
  }

  const gpu002: string[] = [];
  for (const l of data.lessons) {
    // Blokgrootte (veld 30) zegt in Untis dat alle lesuren in blokken van die lengte staan; anders dubbeluren (veld 28).
    const size = l.block_size ?? 2;
    const allBlocks = !!l.double_periods && size > 2 && l.double_periods * size === l.hours;
    for (const classId of l.class_ids) {
      for (const teacher of teacherList(l.teacher_ids)) {
        gpu002.push(
          placed(30, {
            1: numbers.get(l.id)!,
            2: l.hours,
            5: className.get(classId) ?? "",
            6: teacher,
            7: l.subject,
            8: l.room_ids?.[0] ? roomName.get(l.room_ids[0]) : null,
            10: l.size || null,
            12: l.week,
            28: allBlocks ? null : l.double_periods || null,
            30: allBlocks ? size : null,
          }),
        );
      }
    }
  }

  const lessons = new Map(data.lessons.map((l) => [l.id, l]));
  const gpu001: string[] = [];
  const sorted = [...placements].sort((a, b) => a.day - b.day || a.period - b.period || (numbers.get(a.lesson_id) ?? 0) - (numbers.get(b.lesson_id) ?? 0));
  for (const p of sorted) {
    const l = lessons.get(p.lesson_id);
    if (!l) continue;
    for (const classId of l.class_ids) {
      for (const teacher of teacherList(l.teacher_ids)) {
        gpu001.push(line([numbers.get(l.id)!, className.get(classId), teacher, l.subject, p.room_id ? roomName.get(p.room_id) : null, p.day + 1, p.period + 1]));
      }
    }
  }

  const gpu003 = data.classes.map((c) =>
    placed(18, { 1: c.name, 2: c.name, 4: c.home_room_id ? roomName.get(c.home_room_id) : null, 8: c.max_periods_per_day, 17: c.size || null }),
  );
  const gpu004 = data.teachers.map((t) =>
    placed(29, {
      1: codes.get(t.id)!,
      2: t.name,
      5: t.home_room_id ? roomName.get(t.home_room_id) : null,
      9: t.max_periods_per_day,
    }),
  );
  const gpu005 = data.rooms.map((r) => placed(8, { 1: r.name, 2: r.name, 8: r.capacity || null }));
  const subjects = [...new Set(data.lessons.map((l) => l.subject))].sort((a, b) => a.localeCompare(b, "nl"));
  const gpu006 = subjects.map((s) => placed(2, { 1: s, 2: s }));

  const file = (rows: string[]) => (rows.length > 0 ? `${rows.join("\r\n")}\r\n` : "");
  return {
    "GPU001.TXT": file(gpu001),
    "GPU002.TXT": file(gpu002),
    "GPU003.TXT": file(gpu003),
    "GPU004.TXT": file(gpu004),
    "GPU005.TXT": file(gpu005),
    "GPU006.TXT": file(gpu006),
  };
}

/** De bestanden samen in één zip, in de tekenset van Windows, met een korte uitleg erbij. */
export function untisZip(data: SchoolData, placements: Placement[]): Uint8Array<ArrayBuffer> {
  const files = untisFiles(data, placements);
  const entries: Record<string, Uint8Array> = {};
  for (const [name, content] of Object.entries(files)) entries[name] = windows1252(content);
  entries["LEESMIJ.txt"] = strToU8(
    [
      "Het rooster uit Roostr in het formaat van Untis (DIF-bestanden).",
      "",
      "GPU001.TXT  het rooster: lesnummer, klas, leerkracht, vak, lokaal, dag, lesuur",
      "GPU002.TXT  de lesopdrachten",
      "GPU003.TXT  de klassen",
      "GPU004.TXT  de leerkrachten (afkorting en naam)",
      "GPU005.TXT  de lokalen",
      "GPU006.TXT  de vakken",
      "",
      "Lees GPU001.TXT in bij het lesrooster van je schoolplatform (bv. Smartschool of Informat) als",
      "een rooster uit Untis. De roostercodes van klassen, leerkrachten, vakken en lokalen moeten daar",
      "dezelfde zijn als hier: de naam van de klas, de code van de leerkracht (bij Gegevens), de naam",
      "van het vak en de naam van het lokaal. Tekenset: Windows (1252).",
      "",
    ].join("\r\n"),
  );
  return zipSync(entries, { level: 6 }) as Uint8Array<ArrayBuffer>;
}
