// Pictogrammen voor de dagplanning van een klas. In het buitengewoon onderwijs (en voor veel leerlingen
// met autisme of een leerstoornis) helpt een vast beeld per vak om de dag te overzien. Roostr kiest
// zelf een pictogram op basis van de naam van het vak; de school kan dat per vak veranderen.
// De tekeningen zijn eenvoudige lijnen op een raster van 24 bij 24, eigen werk van Roostr.
import { z } from "zod";

export type PictoKey =
  | "rekenen"
  | "taal"
  | "vreemde-taal"
  | "lezen"
  | "schrijven"
  | "sport"
  | "zwemmen"
  | "koken"
  | "techniek"
  | "muziek"
  | "tekenen"
  | "computer"
  | "levensbeschouwing"
  | "wereld"
  | "natuur"
  | "stage"
  | "tuin"
  | "poetsen"
  | "verkeer"
  | "winkel"
  | "textiel"
  | "zorg"
  | "dieren"
  | "gesprek"
  | "geld"
  | "theater"
  | "speeltijd"
  | "middag"
  | "naar-huis"
  | "uitstap"
  | "vrij"
  | "les";

export type Picto = {
  label: string;
  // Lijnen (SVG-paden) en cirkels [cx, cy, r]; tekst voor een kort woordje (FR, EN).
  paths: string[];
  circles?: [number, number, number][];
  text?: string;
  // Achtergrond en lijnkleur.
  bg: string;
  ink: string;
};

const tone = {
  talen: { bg: "#E6ECFB", ink: "#2F4FB8" },
  exact: { bg: "#E2F3F0", ink: "#146457" },
  mens: { bg: "#F4ECDF", ink: "#7D5011" },
  kunst: { bg: "#F8E7EE", ink: "#9C2F5C" },
  beweging: { bg: "#FFF3D1", ink: "#7D5011" },
  leven: { bg: "#EEE9F8", ink: "#6447A8" },
  praktijk: { bg: "#FDEBDD", ink: "#B5541C" },
  pauze: { bg: "#E3F2E1", ink: "#2E7D32" },
  dag: { bg: "#E8ECF6", ink: "#00195E" },
};

export const pictos: Record<PictoKey, Picto> = {
  rekenen: { label: "Rekenen", paths: ["M7 4v6M4 7h6", "M14 7h6", "M4.8 14.8l4.4 4.4M9.2 14.8l-4.4 4.4", "M14 15.5h6M14 18.5h6"], ...tone.exact },
  taal: { label: "Taal", paths: ["M3 5.5c3-1 6-1 9 1 3-2 6-2 9-1V19c-3-1-6-1-9 1-3-2-6-2-9-1z", "M12 6.5V20"], ...tone.talen },
  "vreemde-taal": { label: "Vreemde taal", paths: ["M4 5h16v11H11l-4 4v-4H4z"], ...tone.talen },
  lezen: { label: "Lezen", paths: ["M3 5.5c3-1 6-1 9 1 3-2 6-2 9-1V19c-3-1-6-1-9 1-3-2-6-2-9-1z", "M12 6.5V20", "M6 9.5h3M6 12.5h3M15 9.5h3M15 12.5h3"], ...tone.talen },
  schrijven: { label: "Schrijven", paths: ["M4 20l1.2-4.8L16 4.4 19.6 8 8.8 18.8z", "M13.6 6.8l3.6 3.6", "M13 20h7"], ...tone.talen },
  sport: { label: "Sport", paths: ["M6.5 7.5v9M17.5 7.5v9", "M3.5 10v4M20.5 10v4", "M6.5 12h11"], ...tone.beweging },
  zwemmen: {
    label: "Zwemmen",
    paths: ["M3 17c1.5 1 3 1 4.5 0s3-1 4.5 0 3 1 4.5 0 3-1 4.5 0", "M3 20.5c1.5 1 3 1 4.5 0s3-1 4.5 0 3 1 4.5 0 3-1 4.5 0", "M5 13.5l5-3.5 2.5 2.5 3.5-2"],
    circles: [[16.5, 6.5, 2]],
    ...tone.beweging,
  },
  koken: { label: "Koken", paths: ["M4.5 10.5h15v6.5a3 3 0 0 1-3 3h-9a3 3 0 0 1-3-3z", "M2.5 10.5h2M19.5 10.5h2", "M9 7.5c0-1.2 1.2-1.2 1.2-2.6M13.2 7.5c0-1.2 1.2-1.2 1.2-2.6"], ...tone.praktijk },
  techniek: { label: "Techniek", paths: ["M14.5 3.5l6 6-2.2 2.2-6-6z", "M13.4 7.6L4.2 16.8a1.6 1.6 0 0 0 2.3 2.3l9.2-9.2"], ...tone.exact },
  muziek: { label: "Muziek", paths: ["M9.5 17.5V6l10-2v11.5"], circles: [[7, 17.5, 2.5], [17, 15.5, 2.5]], ...tone.kunst },
  tekenen: { label: "Tekenen", paths: ["M18.5 3.5l2.5 2.5-8.5 8.5-2.5-2.5z", "M10 12c-3 0-4 2-4 4s-1 3-2.5 3.2c2.2 1.6 7.2 1.4 8.3-2.2.4-1.6-.2-3.2-1.8-5"], ...tone.kunst },
  computer: { label: "Computer", paths: ["M3.5 4.5h17v11h-17z", "M9 20h6M12 15.5V20"], ...tone.exact },
  levensbeschouwing: { label: "Levensbeschouwing", paths: ["M12 20s-7-4.3-7-9.7A4 4 0 0 1 12 7.6a4 4 0 0 1 7 2.7C19 15.7 12 20 12 20z"], ...tone.leven },
  wereld: { label: "Wereld", paths: ["M3.5 12h17", "M12 3.5c2.6 2.3 3.9 5.1 3.9 8.5s-1.3 6.2-3.9 8.5M12 3.5C9.4 5.8 8.1 8.6 8.1 12s1.3 6.2 3.9 8.5"], circles: [[12, 12, 8.5]], ...tone.mens },
  natuur: { label: "Natuur", paths: ["M12 21v-9", "M12 12c0-4.4 3.2-7.4 8-7.4 0 4.9-3.1 7.4-8 7.4z", "M12 15c0-3-2.2-5.2-6.5-5.2 0 3.5 2.3 5.2 6.5 5.2z"], ...tone.exact },
  stage: { label: "Stage", paths: ["M3.5 7.5h17v12h-17z", "M9 7.5V5h6v2.5", "M3.5 12.5h17"], ...tone.praktijk },
  tuin: { label: "Tuin", paths: ["M12 3v10", "M8.5 13h7l-1.2 6.2a2.4 2.4 0 0 1-4.6 0z", "M9.5 5.5h5"], ...tone.pauze },
  poetsen: { label: "Onderhoud", paths: ["M5 9h14l-2 11H7z", "M8 9a4 4 0 0 1 8 0", "M9 13h6"], ...tone.praktijk },
  verkeer: { label: "Verkeer", paths: ["M8.5 2.5h7v19h-7z"], circles: [[12, 7, 1.8], [12, 12, 1.8], [12, 17, 1.8]], ...tone.mens },
  winkel: { label: "Winkel", paths: ["M3 4.5h2.2l2.4 10.5h10.2L20 7.5H6.4"], circles: [[9, 19, 1.4], [16.5, 19, 1.4]], ...tone.praktijk },
  textiel: { label: "Textiel", paths: ["M8.2 7.8L20 18M8.2 16.2L20 6"], circles: [[6, 6, 2.5], [6, 18, 2.5]], ...tone.praktijk },
  zorg: { label: "Zorg", paths: ["M9.5 4.5h5v5h5v5h-5v5h-5v-5h-5v-5h5z"], ...tone.leven },
  dieren: { label: "Dieren", paths: ["M12 13.5c-3 0-5.5 2.6-5.5 4.6 0 1.6 1.4 2.4 3 1.9.9-.3 1.7-.5 2.5-.5s1.6.2 2.5.5c1.6.5 3-.3 3-1.9 0-2-2.5-4.6-5.5-4.6z"], circles: [[6, 10, 1.7], [9.5, 6.3, 1.7], [14.5, 6.3, 1.7], [18, 10, 1.7]], ...tone.pauze },
  gesprek: { label: "Gesprek", paths: ["M3.5 5h11v7.5H8.5l-3 2.5v-2.5h-2z", "M10 15.5h5l3 2.5v-2.5h2.5V8.5H17"], ...tone.leven },
  geld: { label: "Geld", paths: ["M14.5 8.2a4.5 4.5 0 1 0 0 7.6", "M5.5 10.5h6M5.5 13.5h6"], circles: [[12, 12, 8.5]], ...tone.exact },
  theater: { label: "Drama", paths: ["M4 4.5h9v6a4.5 4.5 0 0 1-9 0z", "M11 10.5h9v5a4.5 4.5 0 0 1-9 0", "M6.5 8h.01M10.5 8h.01M13.5 13.5h.01M17.5 13.5h.01", "M6.5 11.5c.6.8 3.4.8 4 0", "M13.5 17.5c.6-.8 3.4-.8 4 0"], ...tone.kunst },
  speeltijd: { label: "Speeltijd", paths: ["M12 7.2c-.8-1.8-2.6-2.8-4.6-2.3", "M12 7.2c-4-2-8.2.8-7.4 6 .6 3.9 3 7.3 5 7.3 1 0 1.4-.5 2.4-.5s1.4.5 2.4.5c2 0 4.4-3.4 5-7.3.8-5.2-3.4-8-7.4-6z"], ...tone.pauze },
  middag: { label: "Middageten", paths: ["M7 3.5v17", "M4.5 3.5v4.8a2.5 2.5 0 0 0 5 0V3.5", "M17 20.5v-17c-2 1-3.2 4-3.2 7.5H17"], ...tone.pauze },
  "naar-huis": { label: "Naar huis", paths: ["M3 11.5l9-7.5 9 7.5", "M5.5 10v10h13V10", "M10 20v-5.5h4V20"], ...tone.dag },
  uitstap: { label: "Uitstap", paths: ["M5 4.5h14a1.5 1.5 0 0 1 1.5 1.5v11H3.5V6A1.5 1.5 0 0 1 5 4.5z", "M3.5 11h17", "M12 4.5V11"], circles: [[7.5, 18.5, 1.8], [16.5, 18.5, 1.8]], ...tone.praktijk },
  vrij: { label: "Vrij", paths: ["M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"], circles: [[12, 12, 4.5]], ...tone.beweging },
  les: { label: "Les", paths: ["M4 20l1.2-4.8L16 4.4 19.6 8 8.8 18.8z", "M13.6 6.8l3.6 3.6"], ...tone.dag },
};

export const pictoKeys = Object.keys(pictos) as PictoKey[];

// De pictogrammen die een school voor een vak kan kiezen (de pauzes en het einde van de dag niet).
export const subjectPictoKeys = pictoKeys.filter((k) => !["speeltijd", "middag", "naar-huis", "uitstap", "vrij"].includes(k));

// Van specifiek naar algemeen: de eerste regel die past, wint.
const rules: [RegExp, PictoKey, string?][] = [
  [/zwem/, "zwemmen"],
  [/\b(lo|bewegingsopvoeding)\b|lichamelijke|sport|turnen|gym|beweg/, "sport"],
  [/frans/, "vreemde-taal", "FR"],
  [/engels/, "vreemde-taal", "EN"],
  [/duits/, "vreemde-taal", "DE"],
  [/spaans/, "vreemde-taal", "ES"],
  [/latijn/, "vreemde-taal", "LA"],
  [/grieks/, "vreemde-taal", "GR"],
  [/lezen|lees|bibliotheek/, "lezen"],
  [/schrijf|schrijven/, "schrijven"],
  [/nederlands|taal|\bnl\b/, "taal"],
  [/wisk|rekenen|reken|getallen|meten/, "rekenen"],
  [/geld|budget|economie|boekhoud/, "geld"],
  [/ict|computer|informatica|digita|programmeren/, "computer"],
  [/kook|koken|keuken|voeding|bakken|hotel|horeca|restaurant/, "koken"],
  [/textiel|naai|kleding|strijk/, "textiel"],
  [/poets|schoonmaak|onderhoud|huishoud|was\b/, "poetsen"],
  [/tuin|groen|planten/, "tuin"],
  [/dier/, "dieren"],
  [/winkel|verkoop|logistiek|magazijn|handel/, "winkel"],
  [/zorg|verzorg|ehbo|gezondheid/, "zorg"],
  [/stage|werkplek|arbeid|tewerkstelling|job/, "stage"],
  [/verkeer|mobiliteit|fiets/, "verkeer"],
  [/hout|metaal|techniek|technisch|bouw|elektric|lassen|mechanic|stem\b/, "techniek"],
  [/natuur|wetenschap|biologie|fysica|chemie|stem/, "natuur"],
  [/geschied|aardrijks|wereld|mens|samenleving|mavo|pav|maatschappij|burger/, "wereld"],
  [/muziek|zang|zingen/, "muziek"],
  [/drama|theater|toneel/, "theater"],
  [/beeld|teken|kunst|crea|knutsel|plastisch/, "tekenen"],
  [/godsdienst|zedenleer|levensbesch|religie|islam|katholiek|protestant|orthodox|ncz|filosof/, "levensbeschouwing"],
  [/sova|sociale|leefsleutel|kring|klasraad|gesprek|weerbaar|relatie|welbevinden/, "gesprek"],
];

/** Het pictogram dat Roostr zelf kiest voor een vak, met een kort woordje voor een vreemde taal. */
export function autoPicto(subject: string): { key: PictoKey; text?: string } {
  const s = subject.toLowerCase();
  for (const [re, key, text] of rules) if (re.test(s)) return { key, text };
  return { key: "les" };
}

/** De keuzes van de school: per vak (zoals het in de lesopdrachten staat) een pictogram. */
export type PictoChoices = Record<string, PictoKey>;

/** Het pictogram voor een vak: de keuze van de school, anders wat Roostr zelf kiest. */
export function pictoFor(subject: string, choices: PictoChoices | null | undefined): { key: PictoKey; text?: string } {
  const auto = autoPicto(subject);
  const chosen = choices?.[subject];
  if (!chosen || !(chosen in pictos)) return auto;
  // Een woordje (FR, EN) blijft alleen bij het pictogram voor een vreemde taal.
  return { key: chosen, text: chosen === "vreemde-taal" ? auto.text : undefined };
}

const choicesSchema = z.record(z.string().trim().min(1).max(80), z.enum(subjectPictoKeys as [PictoKey, ...PictoKey[]])).refine((v) => Object.keys(v).length <= 500, "Te veel vakken.");

/** Controleert de keuzes en houdt alleen vakken die in de lesopdrachten staan en anders zijn dan de automatische keuze. */
export function cleanPictoChoices(subjects: string[], input: unknown): { ok: true; value: PictoChoices } | { ok: false; error: string } {
  const parsed = choicesSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Deze keuze van pictogrammen klopt niet." };
  const known = new Set(subjects);
  const value: PictoChoices = {};
  for (const [subject, key] of Object.entries(parsed.data)) {
    if (known.has(subject) && autoPicto(subject).key !== key) value[subject] = key;
  }
  return { ok: true, value };
}

/** Alle vakken van de school, op naam. */
export function subjectsOf(data: { lessons: { subject: string }[] }): string[] {
  return [...new Set(data.lessons.map((l) => l.subject))].sort((a, b) => a.localeCompare(b, "nl"));
}
