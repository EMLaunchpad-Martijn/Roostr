// Botsende regels: als er geen rooster mogelijk is, zegt de rekendienst welke regels
// niet samen kunnen. Hier staat hoe het scherm die regels toont en waar je ze aanpast.
import type { RuleCheck, School } from "./types";

type Data = Pick<School, "teachers" | "classes" | "lessons"> & Partial<Pick<School, "rooms">>;

/** Waar in de gegevens je deze regel aanpast, of null als dat niet in een tabel is. */
export type RuleTarget = { section: "leerkrachten" | "klassen" | "lesopdrachten" | "lokalen"; id: string };

export function ruleTarget(rule: RuleCheck, school: Data): RuleTarget | null {
  const id = rule.refs[0];
  if (!id) return null;
  const teacher = school.teachers.some((t) => t.id === id);
  const cls = school.classes.some((c) => c.id === id);
  const lesson = school.lessons.some((l) => l.id === id);
  switch (rule.code) {
    case "regel_beschikbaarheid":
    case "regel_leerkracht_max_per_dag":
    case "regel_leerkracht_max_dagen":
    case "regel_leerkracht_min_per_dag":
      return teacher ? { section: "leerkrachten", id } : null;
    case "regel_klas_max_per_dag":
    case "regel_klas_afwezig":
    case "regel_hele_dag":
      return cls ? { section: "klassen", id } : null;
    case "regel_max_per_dag":
    case "regel_blokuur":
    case "regel_niet_op":
    case "regel_aparte_dag":
      return lesson ? { section: "lesopdrachten", id } : null;
    case "regel_lokaal_dicht":
      return school.rooms?.some((r) => r.id === id) ? { section: "lokalen", id } : null;
    case "regel_campus":
    case "regel_middagpauze":
      // De regel hoort bij een leerkracht of bij een klas.
      return teacher ? { section: "leerkrachten", id } : cls ? { section: "klassen", id } : null;
    default:
      return null;
  }
}

/** Wat je kan doen om deze regel te versoepelen. */
export function ruleAdvice(rule: RuleCheck): string {
  switch (rule.code) {
    case "regel_beschikbaarheid":
      return "Maak deze leerkracht op meer lesuren beschikbaar.";
    case "regel_leerkracht_max_per_dag":
      return "Verhoog het maximum per dag voor deze leerkracht, of haal het weg.";
    case "regel_leerkracht_max_dagen":
      return "Laat deze leerkracht op meer dagen les geven.";
    case "regel_leerkracht_min_per_dag":
      return "Verlaag het minimum per lesdag voor deze leerkracht, of haal het weg.";
    case "regel_klas_max_per_dag":
      return "Verhoog het maximum per dag voor deze klas, of haal het weg.";
    case "regel_klas_afwezig":
      return "Laat deze klas op minder lesuren weg zijn (stage of elders), of geef ze minder lesuren.";
    case "regel_hele_dag":
      return "Zet het vinkje Busvervoer van deze klas uit, of laat meer lessen op het eerste en het laatste lesuur toe.";
    case "regel_max_per_dag":
      return "Verhoog het maximum per dag voor deze lesopdracht, of haal het weg.";
    case "regel_blokuur":
      return "Vraag minder blokken of kortere blokken voor deze lesopdracht.";
    case "regel_campus":
      return "Zet deze lessen op één campus, of laat bij Dagindeling toe dat wisselen in een korte pauze kan.";
    case "regel_middagpauze":
      return "Kies bij Dagindeling meer lesuren waarin de middagpauze kan vallen, of maak een les los die daar vastgezet staat.";
    case "regel_vastgezet":
      return "Maak deze les los, dan mag ze op een ander lesuur staan.";
    case "regel_niet_op":
      return "Laat deze lesopdracht op meer dagen of lesuren toe (kolom Niet op).";
    case "regel_aparte_dag":
      return "Haal een van deze lessen uit de groep bij Aparte dag, of laat ze op meer dagen toe.";
    case "regel_lokaal_dicht":
      return "Maak dit lokaal op meer lesuren beschikbaar, of laat de les ook in een ander lokaal toe.";
    default:
      return "Versoepel deze regel.";
  }
}

/** De zin onder de lijst: wat de roostermaker nu best doet. */
export function clashAdvice(rules: RuleCheck[]): string {
  const helps = rules.filter((r) => r.enough === true).length;
  if (rules.length === 1) {
    return helps === 1
      ? "Versoepel deze regel en bereken opnieuw."
      : "Ook zonder deze regel lukt het nog niet. Versoepel ze en bereken opnieuw om te zien wat er dan nog botst.";
  }
  if (helps === rules.length) return "Eén van deze regels versoepelen volstaat. Kies welke, en bereken opnieuw.";
  if (helps > 0) return "Versoepel een regel waar “loslaten volstaat” bij staat, en bereken opnieuw.";
  if (rules.every((r) => r.enough === false)) {
    return "Eén regel versoepelen volstaat niet, want er botst nog meer. Versoepel er één en bereken opnieuw om te zien wat er dan nog botst.";
  }
  return "Versoepel één van deze regels en bereken opnieuw.";
}
