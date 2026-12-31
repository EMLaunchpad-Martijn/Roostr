// Het Excel-sjabloon: dezelfde tabbladen als "Alle gegevens downloaden", met een tabblad Uitleg en
// bij elke kolom wat je er invult (Excel toont het als je in een cel klikt), en keuzelijsten waar dat kan.
import { demoBuso, demoSchool } from "./demo";
import { flemishHolidays, schoolYearStart } from "./holidays";
import { guessMapping, importFields, type ImportKind } from "./import";
import { momentOptions } from "./moments";
import { roomTypeLabels, roomTypes, staffRoleLabels } from "./school-edit";
import type { SchoolData } from "./school-schema";
import { guideSheetName, schoolSheets } from "./workbook";
import type { SheetCell, SheetImage, SheetSpec, SheetValidation } from "./xlsx-write";

export type TemplateKind = "leeg" | "secundair" | "buso";

/** Wat je in elke kolom invult, in de woorden van Excel-gebruikers. Hoogstens 255 tekens (grens van Excel). */
export const fieldHelp: Record<ImportKind, Record<string, string>> = {
  lesopdrachten: {
    vak: "De naam van het vak, bv. Wiskunde of PAV. Hetzelfde vak voor twee klassen apart: twee rijen.",
    leerkracht:
      "Wie het vak geeft. Twee leerkrachten samen: Peeters + Claes. Leeg mag: dan kies je de leerkracht later in Roostr. Een nieuwe naam komt vanzelf bij de leerkrachten.",
    klas: "Voor welke klas. Meerdere klassen samen in één les: 1A + 1B. Een nieuwe naam komt vanzelf bij de klassen.",
    uren: "Hoeveel lesuren per week, een getal van 1 tot 40.",
    lokaal:
      "Welke soort lokaal de les nodig heeft: Klaslokaal, Labo, Techniek, Computerklas, Sport of een eigen soort zoals Keuken. Leeg is een gewoon klaslokaal.",
    blokuren:
      "Hoeveel blokuren (twee lesuren na elkaar), bv. 2. Een langer blok schrijf je als 1x3 of 2x4: één blok van drie lesuren, of twee blokken van vier.",
    bloklengte: "Hoeveel lesuren één blok telt: 2, 3 of 4. Alleen nodig als je bij Blokuren een gewoon getal schrijft.",
    max: "Hoeveel lesuren van dit vak de klas hoogstens op één dag heeft. Leeg: Roostr spreidt zelf.",
    cluster:
      "Lessen met dezelfde naam in deze kolom staan op hetzelfde moment, bv. keuzevakken of niveaugroepen waarvoor een klas zich opsplitst.",
    vastlokaal:
      "Een of meer lokalen waarin de les moet doorgaan, bv. Labo 1 of Atelier 1 + Atelier 2. Gebruik de namen van het tabblad Lokalen.",
    leerlingen:
      "Hoeveel leerlingen in deze les zitten als dat minder is dan de hele klas (een groep). Roostr kiest dan een lokaal dat groot genoeg is.",
    week: "A of B als de les maar om de twee weken staat. Leeg: elke week.",
    moment: "Liefst voormiddag, Liefst namiddag, Alleen voormiddag of Alleen namiddag. Leeg: om het even.",
    nietop: "Lesuren waarop deze les op geen enkele dag mag staan, bv. 5 of 7-8.",
    nietopdag: "Dagen waarop deze les nooit mag staan, bv. maandag of ma, wo.",
    apartedag:
      "Lessen van een klas met dezelfde naam in deze kolom staan nooit op dezelfde dag, bv. Sport bij LO en bij zwemmen.",
  },
  leerkrachten: {
    naam: "De naam zoals collega's ze kennen, bv. Mevr. Peeters of An Peeters.",
    max: "Hoeveel lesuren de leerkracht hoogstens op één dag geeft.",
    dagen: "Op hoeveel dagen per week de leerkracht hoogstens lesgeeft, bv. 3 voor een deeltijdse.",
    naelkaar: "Hoeveel lesuren de leerkracht hoogstens na elkaar geeft. De middagpauze onderbreekt de reeks.",
    minperdag: "Hoeveel lesuren de leerkracht minstens geeft op een dag dat hij of zij komt, bv. 3. Leeg = geen minimum.",
    halvedagen: "Hoeveel voormiddagen of namiddagen per week de leerkracht liefst helemaal vrij heeft.",
    lokaal: "Het lokaal waar deze leerkracht liefst lesgeeft. Gebruik een naam van het tabblad Lokalen.",
    opdracht: "Hoeveel lesuren per week de opdracht telt, bv. 22. Roostr vergelijkt dat met de lessen bij Lesverdeling.",
    functie: "Leerkracht, Begeleider (bv. opvoeder) of Therapeut (bv. kine of logo). Leeg is leerkracht.",
    code: "Een korte code of afkorting, bv. PEE. Voor het verzamelrooster en de export naar Untis. Leeg: Roostr maakt er een.",
    voornaam: "Alleen als de voornaam in een aparte kolom staat: dan wordt de naam Voornaam + Naam, bv. An Peeters.",
  },
  klassen: {
    naam: "De naam van de klas of groep, bv. 1A of 3VZ.",
    aantal: "Hoeveel leerlingen in de klas zitten.",
    max: "Hoeveel lesuren de klas hoogstens op één dag heeft.",
    lokaal: "Het vaste lokaal van de klas. Gebruik een naam van het tabblad Lokalen.",
    campus: "Op welke campus de klas les heeft, als de school er meer dan één heeft.",
    titularis:
      "De klastitularis. Gebruik een naam van het tabblad Leerkrachten. Bij Voorkeuren kies je of de dag liefst bij de titularis begint.",
    bus: "ja als de klas met de bus komt: dan heeft ze elke dag les van het eerste tot het laatste lesuur dat ze op school is.",
  },
  lokalen: {
    naam: "De naam of het nummer van het lokaal, bv. A101 of Sporthal.",
    soort: "Klaslokaal, Labo, Techniek, Computerklas, Sport of een eigen soort zoals Keuken. Een les krijgt een lokaal van haar soort.",
    plaatsen: "Hoeveel leerlingen erin passen.",
    campus: "Op welke campus het lokaal ligt, als de school er meer dan één heeft.",
  },
  beschikbaarheid: {
    leerkracht: "Een naam van het tabblad Leerkrachten, Klassen of Lokalen.",
    dag: "De dag, bv. maandag.",
    lesuur: "Welke lesuren, bv. 1-2 of 5, 6. Ook voormiddag of namiddag. Leeg of hele dag: de hele dag.",
    soort: "Niet beschikbaar (leerkracht of lokaal), Niet op school (klas, bv. stage) of Liever niet (een wens).",
  },
  vrijedagen: {
    naam: "Bv. Herfstvakantie, Pedagogische studiedag of Stage 3VZ.",
    van: "De eerste dag, bv. 02/11/2026.",
    tot: "De laatste dag, bv. 08/11/2026. Leeg: alleen die ene dag.",
    deel: "voormiddag of namiddag voor een halve dag. Leeg: de hele dag.",
    klassen: "Voor welke klassen, bv. 3VZ of 1A, 1B. Leeg: de hele school.",
    weekdagen: "Alleen op deze dag van elke week in de periode, bv. donderdag voor stage op donderdag.",
  },
};

/** Op welk tabblad van schoolSheets welke soort gegevens staat. */
const sheetKinds: Record<string, ImportKind> = {
  Lesopdrachten: "lesopdrachten",
  Leerkrachten: "leerkrachten",
  Klassen: "klassen",
  Lokalen: "lokalen",
  Beschikbaarheid: "beschikbaarheid",
  "Vrije dagen": "vrijedagen",
};

/** Zoveel rijen krijgen de uitleg en keuzelijsten: ruim genoeg voor een grote school. */
export const TEMPLATE_ROWS = 1000;

const names = (sheet: string) => `${sheet}!$A$2:$A$${TEMPLATE_ROWS}`;

/** Keuzes voor een kolom: vaste woorden, of de namen op een ander tabblad. */
export function choicesFor(kind: ImportKind, key: string, data: SchoolData): Pick<SheetValidation, "list" | "source"> | null {
  const typeLabels = roomTypes(data).map((t) => roomTypeLabels[t] ?? t);
  const days = data.grid.days;
  switch (`${kind}.${key}`) {
    case "lesopdrachten.leerkracht":
    case "klassen.titularis":
      return { source: names("Leerkrachten") };
    case "lesopdrachten.klas":
      return { source: names("Klassen") };
    case "lesopdrachten.vastlokaal":
    case "leerkrachten.lokaal":
    case "klassen.lokaal":
      return { source: names("Lokalen") };
    case "lesopdrachten.lokaal":
    case "lokalen.soort":
      return { list: typeLabels };
    case "lesopdrachten.week":
      return { list: ["A", "B"] };
    case "lesopdrachten.moment":
      return { list: momentOptions.filter((o) => o.value).map((o) => o.label) };
    case "lesopdrachten.bloklengte":
      return { list: ["2", "3", "4"] };
    case "lesopdrachten.nietopdag":
    case "beschikbaarheid.dag":
    case "vrijedagen.weekdagen":
      return { list: days };
    case "leerkrachten.functie":
      return { list: Object.values(staffRoleLabels) };
    case "klassen.bus":
      return { list: ["ja", "nee"] };
    case "beschikbaarheid.lesuur":
      return { list: ["hele dag", "voormiddag", "namiddag"] };
    case "beschikbaarheid.soort":
      return { list: ["Niet beschikbaar", "Niet op school", "Liever niet"] };
    case "vrijedagen.deel":
      return { list: ["voormiddag", "namiddag"] };
    default:
      return null;
  }
}

const text = (cell: SheetCell | undefined): string => (cell === null || cell === undefined ? "" : typeof cell === "object" ? String(cell.value) : String(cell));

/** Per kolom van een tabblad: welk veld van de import erbij hoort (zoals Roostr het bij het inlezen herkent). */
function columnFields(sheet: SheetSpec): { kind: ImportKind; fields: (string | null)[] } | null {
  const kind = sheetKinds[sheet.name];
  if (!kind || sheet.rows.length === 0) return null;
  const header = sheet.rows[0].map(text);
  const { mapping } = guessMapping([header], kind);
  const fields = header.map((_, c) => Object.entries(mapping).find(([, col]) => col === c)?.[0] ?? null);
  return { kind, fields };
}

/** Zet bij elke kolom van de gegevenstabbladen de uitleg en de keuzelijst. */
export function withHelp(sheets: SheetSpec[], data: SchoolData): SheetSpec[] {
  return sheets.map((sheet) => {
    const found = columnFields(sheet);
    if (!found) return sheet;
    const header = sheet.rows[0].map(text);
    const validations = found.fields.flatMap((key, column): SheetValidation[] => {
      if (!key) return [];
      const prompt = fieldHelp[found.kind][key];
      return [{ column, fromRow: 1, toRow: TEMPLATE_ROWS - 1, title: header[column], prompt, ...(choicesFor(found.kind, key, data) ?? {}) }];
    });
    return { ...sheet, validations };
  });
}

/** Het tabblad Uitleg: hoe je het bestand invult, en per tabblad elke kolom. */
export function guideSheet(sheets: SheetSpec[], logo: SheetImage | null): SheetSpec {
  const cell = (value: string) => ({ value, style: "blok" as const });
  const rows: SheetCell[][] = [
    [],
    [{ value: "Zo vul je dit bestand in", style: "titel" }],
    ["1. Vul de tabbladen bij voorkeur in deze volgorde in: Lokalen, Leerkrachten, Klassen, Lesopdrachten, Beschikbaarheid, Vrije dagen. Een tabblad leeg laten mag."],
    ["2. Laat de eerste rij van elk tabblad staan: aan die kolomnamen herkent Roostr wat er staat. Een kolom leeg laten mag, behalve waar hieronder ja staat."],
    ["3. Klik je in een cel, dan toont Excel wat je er invult. Bij sommige kolommen kies je met het pijltje uit een lijst; iets anders typen mag ook."],
    ["4. Een leerkracht of klas die bij Lesopdrachten staat maar nog niet bij Leerkrachten of Klassen, maakt Roostr zelf aan."],
    ["5. Bewaar het bestand en kies in Roostr bij Gegevens: Hele school inlezen uit Excel. Wat al in Roostr staat, wordt niet verdubbeld."],
    [],
    [cell("Tabblad"), cell("Kolom"), cell("Verplicht"), cell("Wat vul je in")].map((c) => ({ ...c, style: "kop" as const })),
  ];
  for (const sheet of sheets) {
    const found = columnFields(sheet);
    if (!found) continue;
    const header = sheet.rows[0].map(text);
    found.fields.forEach((key, column) => {
      if (!key) return;
      const field = importFields[found.kind].find((f) => f.key === key);
      rows.push([cell(sheet.name), cell(header[column]), cell(field?.required && key !== "leerkracht" ? "ja" : ""), cell(fieldHelp[found.kind][key] ?? "")]);
    });
  }
  return { name: guideSheetName, widths: [18, 26, 10, 100], rowHeights: { 0: 48 }, landscape: true, image: logo ?? undefined, rows };
}

/** Lege gegevens met de dagindeling van de school (voor het lege sjabloon). */
export function emptyLike(data: SchoolData): SchoolData {
  return { grid: { ...data.grid, holidays: [] }, teachers: [], classes: [], rooms: [], lessons: [] } as SchoolData;
}

/**
 * De gegevens voor een sjabloon: leeg met de dagindeling van de school, of een verzonnen voorbeeldschool
 * met de Vlaamse schoolvakanties van dit schooljaar als voorbeeld bij Vrije dagen.
 */
export function templateData(kind: TemplateKind, current: SchoolData, today: Date): SchoolData {
  if (kind === "leeg") return emptyLike(current);
  const { name: _name, ...demo } = structuredClone(kind === "buso" ? demoBuso : demoSchool);
  void _name;
  return { ...(demo as SchoolData), grid: { ...demo.grid, holidays: flemishHolidays(schoolYearStart(today)) } };
}

export const templateFiles: Record<TemplateKind, string> = {
  leeg: "roostr-sjabloon.xlsx",
  secundair: "roostr-voorbeeld.xlsx",
  buso: "roostr-voorbeeld-buso.xlsx",
};

/** Het hele sjabloon: Uitleg en de gegevenstabbladen van `data` (leeg of een voorbeeldschool) met uitleg per kolom. */
export function templateSheets(data: SchoolData, logo: SheetImage | null): SheetSpec[] {
  const sheets = withHelp(schoolSheets(data), data);
  return [guideSheet(sheets, logo), ...sheets];
}
