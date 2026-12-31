// Bestanden uit een ander roosterprogramma: herkennen wat het is, de tekst juist lezen
// en omzetten naar tabellen die Roostr inleest zoals de tabbladen van een Excel-werkmap.
import { ascSchool, looksLikeAsc } from "./asc";
import type { Card } from "./roster-import";
import { untisFileNumber, untisSchool } from "./untis";
import { fileKind, type WorkbookSheet } from "./xlsx-read";

export type ForeignSchool = {
  program: "Untis" | "aSc Timetables";
  /** Tabellen met de kolomnamen van Roostr, klaar voor planWorkbook. */
  sheets: WorkbookSheet[];
  /** Wat anders is dan in het andere programma, of niet overgenomen wordt. */
  notes: string[];
  /** Bestanden waar Roostr niets mee doet. */
  ignored: string[];
  /** Het rooster dat het andere programma maakte, lesuur per lesuur; leeg als het er niet bij zit. */
  cards: Card[];
};

export class SchoolFilesError extends Error {}

const maxBytes = 10 * 1024 * 1024;

/**
 * Maakt tekst van een bestand. Een XML-bestand zegt zelf welke tekenset het gebruikt; een tekstbestand
 * uit Untis is UTF-8 of, bij oudere versies, de tekenset van Windows (letters als é en ë staan er dan anders in).
 */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 200));
  const declared = /<\?xml[^>]*encoding\s*=\s*["']([\w-]+)["']/i.exec(head)?.[1];
  if (declared && !/^utf-?8$/i.test(declared)) {
    try {
      return new TextDecoder(declared.toLowerCase()).decode(bytes);
    } catch {
      // Een tekenset die de browser niet kent: verder zoals een gewoon tekstbestand.
    }
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/**
 * Leest de exportbestanden van Untis (meerdere GPU-bestanden samen) of van aSc Timetables (één XML-bestand).
 * `periods` is het aantal lesuren per dag in Roostr.
 */
export function readSchoolFiles(files: { name: string; bytes: Uint8Array }[], periods: number): ForeignSchool {
  if (files.length === 0) throw new SchoolFilesError("Kies eerst een bestand.");
  for (const file of files) {
    if (file.bytes.byteLength > maxBytes) throw new SchoolFilesError(`${file.name} is groter dan 10 MB.`);
    if (fileKind(file.bytes) !== "tekst")
      throw new SchoolFilesError(`${file.name} is een Excel-bestand. Gebruik daarvoor “Hele school inlezen uit Excel”.`);
  }
  const texts = files.map((file) => ({ name: file.name, text: decodeText(file.bytes) }));
  const xml = texts.filter((file) => looksLikeAsc(file.text));
  if (xml.length > 1) throw new SchoolFilesError("Kies één XML-bestand van aSc Timetables.");
  if (xml.length === 1) {
    const school = ascSchool(xml[0].text, xml[0].name, periods);
    const ignored = [...school.ignored, ...texts.filter((file) => file !== xml[0]).map((file) => file.name)];
    if (school.sheets.length === 0) throw new SchoolFilesError(`In ${xml[0].name} staan geen lessen, klassen, leerkrachten of lokalen.`);
    return { ...school, ignored };
  }
  if (texts.some((file) => untisFileNumber(file.name) !== null)) {
    const school = untisSchool(texts);
    if (school.sheets.length === 0)
      throw new SchoolFilesError("In deze bestanden van Untis staan geen lessen, klassen, leerkrachten, lokalen of tijdwensen. Kies GPU002.TXT tot en met GPU006.TXT en GPU016.TXT.");
    return school;
  }
  if (texts.some((file) => /^\s*<\?xml|^\s*</.test(file.text)))
    throw new SchoolFilesError("Dit XML-bestand komt niet uit aSc Timetables. Exporteer in aSc naar “aSc Timetables XML”.");
  throw new SchoolFilesError(
    "Roostr herkent deze bestanden niet. Van Untis verwacht Roostr de DIF-bestanden met hun eigen naam (GPU002.TXT, GPU003.TXT …), van aSc Timetables het XML-bestand.",
  );
}
