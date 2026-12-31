/**
 * "Snel naar": één zoekveld om naar een pagina, een klas, een leerkracht, een lokaal of een uitleg te springen.
 * De pagina's staan hier één keer, zodat de bovenbalk en het zoekveld dezelfde namen gebruiken.
 */
import { helpTopics } from "./help";

export type SchoolPage =
  | "rooster"
  | "mijn-dag"
  | "waar"
  | "dagplanning"
  | "vervangingen"
  | "toezichten"
  | "begeleiding"
  | "stages"
  | "lokalen"
  | "klassenraden"
  | "overleg"
  | "oudercontact"
  | "examens"
  | "kalender"
  | "lessen";

/** De pagina's van een school in de volgorde van de bovenbalk. `words` zijn andere woorden waarop je ze vindt. */
export const schoolPages: { key: SchoolPage; label: string; path: string; words: string }[] = [
  { key: "rooster", label: "Rooster", path: "", words: "lessenrooster uurrooster berekenen publiceren gegevens" },
  { key: "mijn-dag", label: "Mijn dag", path: "/mijn-dag", words: "vandaag afwezig melden" },
  { key: "waar", label: "Waar is wie?", path: "/waar", words: "collega zoeken nu" },
  { key: "dagplanning", label: "Dagplanning", path: "/dagplanning", words: "pictogrammen digibord deurbordje" },
  { key: "vervangingen", label: "Vervangingen", path: "/vervangingen", words: "afwezigheid interim ziek opvang" },
  { key: "toezichten", label: "Toezichten", path: "/toezichten", words: "speeltijd middag" },
  { key: "begeleiding", label: "Begeleiding", path: "/begeleiding", words: "kine logo therapie zorg leerling" },
  { key: "stages", label: "Stages", path: "/stages", words: "stagebezoek stageplaats ov3 werkplek duaal" },
  { key: "lokalen", label: "Lokalen", path: "/lokalen", words: "reserveren turnzaal" },
  { key: "klassenraden", label: "Klassenraden", path: "/klassenraden", words: "deliberatie" },
  { key: "overleg", label: "Overleg", path: "/overleg", words: "mdo permanentie vergadering" },
  { key: "oudercontact", label: "Oudercontact", path: "/oudercontact", words: "ouders gesprekken" },
  { key: "examens", label: "Examens", path: "/examens", words: "toetsen toezicht" },
  { key: "kalender", label: "Jaarkalender", path: "/kalender", words: "vakantie vrije dagen activiteiten uitstap" },
];

/** De onderdelen die een school uit de bovenbalk kan halen. Rooster, Mijn dag, Vervangingen en de Jaarkalender blijven altijd. */
export const optionalPages: SchoolPage[] = ["waar", "dagplanning", "toezichten", "begeleiding", "stages", "lokalen", "klassenraden", "overleg", "oudercontact", "examens"];

/** Alleen geldige onderdelen die weg mogen, elk één keer, in de volgorde van de bovenbalk. */
export function cleanHiddenPages(input: unknown): SchoolPage[] {
  const wanted = new Set(Array.isArray(input) ? input.filter((x): x is string => typeof x === "string") : []);
  return optionalPages.filter((p) => wanted.has(p));
}

/** De onderdelen in de bovenbalk: zonder wat de school uitzette, maar de pagina waar je bent blijft altijd staan. */
export function visiblePages(hidden: readonly string[], active?: string) {
  return schoolPages.filter((p) => p.key === active || !hidden.includes(p.key) || !optionalPages.includes(p.key));
}

/** Pagina's die niet in de rij van de bovenbalk staan. */
const otherPages: { label: string; path: string; words: string }[] = [
  { label: "Lessen tellen", path: "/lessen", words: "aantal lessen jaarplanning" },
  { label: "Mijn week", path: "/mijn-dag/week", words: "weekoverzicht deze week" },
  { label: "Toetsenkalender", path: "/toetsen", words: "toetsen taken overhoring grenzen per dag" },
  { label: "Meldingen", path: "/meldingen", words: "pushberichten belletje" },
  { label: "Team", path: "/team", words: "collega's uitnodigen rollen logo" },
  { label: "Lesverdeling", path: "/lesverdeling", words: "opdracht uren leerkrachten" },
  { label: "Vorige versies van de gegevens", path: "/gegevens/geschiedenis", words: "terugzetten geschiedenis" },
];

export type QuickKind = "pagina" | "klas" | "leerkracht" | "lokaal" | "hulp";

export type QuickItem = { kind: QuickKind; label: string; href: string; words?: string };

export const quickKindLabels: Record<QuickKind, string> = {
  pagina: "Pagina",
  klas: "Klas",
  leerkracht: "Leerkracht",
  lokaal: "Lokaal",
  hulp: "Uitleg",
};

export type Named = { id: string; name: string };

export function pageItems(schoolId: string): QuickItem[] {
  const root = `/scholen/${schoolId}`;
  return [
    ...schoolPages.map((p) => ({ kind: "pagina" as const, label: p.label, href: `${root}${p.path}`, words: p.words })),
    ...otherPages.map((p) => ({ kind: "pagina" as const, label: p.label, href: `${root}${p.path}`, words: p.words })),
    ...helpTopics.map((t) => ({ kind: "hulp" as const, label: t.title, href: `/hulp?school=${encodeURIComponent(schoolId)}#${t.id}`, words: t.page })),
  ];
}

export function entityItems(schoolId: string, data: { classes: Named[]; teachers: Named[]; rooms: Named[] }): QuickItem[] {
  const to = (view: "klas" | "leerkracht" | "lokaal", id: string) => `/scholen/${schoolId}?toon=${view}:${encodeURIComponent(id)}`;
  return [
    ...data.classes.map((c) => ({ kind: "klas" as const, label: c.name, href: to("klas", c.id) })),
    ...data.teachers.map((t) => ({ kind: "leerkracht" as const, label: t.name, href: to("leerkracht", t.id) })),
    ...data.rooms.map((r) => ({ kind: "lokaal" as const, label: r.name, href: to("lokaal", r.id) })),
  ];
}

/** Kleine letters, zonder accenten en zonder leestekens: "Mevr. Peeters" vindt je ook met "mevr peeters". */
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * De beste treffers voor een zoekopdracht. Elk woord moet ergens voorkomen; wat met het zoekwoord begint,
 * komt voor wat het alleen bevat, en een naam voor een ander woord.
 */
export function searchQuick(items: QuickItem[], query: string, max = 8): QuickItem[] {
  const terms = normalize(query).split(" ").filter(Boolean);
  if (terms.length === 0) return items.filter((i) => i.kind === "pagina").slice(0, max);
  const scored: { item: QuickItem; score: number; index: number }[] = [];
  items.forEach((item, index) => {
    const label = normalize(item.label);
    const labelWords = label.split(" ");
    const extra = normalize(item.words ?? "");
    let score = 0;
    for (const term of terms) {
      if (label === term) score += 6;
      else if (labelWords.some((w) => w.startsWith(term))) score += 4;
      else if (label.includes(term)) score += 2;
      else if (extra.split(" ").some((w) => w.startsWith(term))) score += 1;
      else return;
    }
    // Een klas, leerkracht of lokaal en een pagina gaan voor een uitleg.
    if (item.kind !== "hulp") score += 0.5;
    scored.push({ item, score, index });
  });
  return scored
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, max)
    .map((s) => s.item);
}

/** "?toon=leerkracht:t3" → welke weergave het rooster opent, als die klas, leerkracht of dat lokaal bestaat. */
export function parseShow(
  value: string | string[] | undefined,
  data: { classes: Named[]; teachers: Named[]; rooms: Named[] },
): { view: "klas" | "leerkracht" | "lokaal"; id: string } | null {
  if (typeof value !== "string") return null;
  const at = value.indexOf(":");
  if (at < 0) return null;
  const view = value.slice(0, at);
  const id = value.slice(at + 1);
  const list = view === "klas" ? data.classes : view === "leerkracht" ? data.teachers : view === "lokaal" ? data.rooms : null;
  if (!list || !list.some((x) => x.id === id)) return null;
  return { view: view as "klas" | "leerkracht" | "lokaal", id };
}
