// Wat weegt het zwaarst? De strafpunten per zachte regel. Een school kan ze zelf kiezen;
// wat ze niet kiest, krijgt de standaard van de solver (models.py, Weights).

export const defaultWeights = {
  class_gap: 10,
  class_late_start: 8,
  teacher_gap: 3,
  spread: 2,
  spread_heavy: 6,
  wish: 1,
  home_room: 1,
  campus_trip: 5,
  lesson_moment: 3,
  teacher_single_day: 4,
  lesson_next_day: 2,
  teacher_free_half_day: 5,
  lesson_same_period: 0,
  titular_first: 0,
  teacher_many_gaps: 0,
} as const;

export type WeightKey = keyof typeof defaultWeights;
export type Weights = Record<WeightKey, number>;

export const maxWeight = 100;

export type WeightRule = {
  key: WeightKey;
  name: string;
  hint: string;
  // Alleen zinvol voor een school met meer dan één campus.
  campusOnly?: boolean;
};

/** De regels in de volgorde waarin de school ze ziet, met uitleg in gewone taal. */
export const weightRules: WeightRule[] = [
  { key: "class_gap", name: "Springuur voor een klas", hint: "Elk leeg lesuur tussen twee lessen van een klas." },
  { key: "class_late_start", name: "Klas begint later", hint: "Elk leeg lesuur vóór de eerste les van een klas." },
  { key: "teacher_gap", name: "Springuur voor een leerkracht", hint: "Elk leeg lesuur tussen twee lessen van een leerkracht." },
  {
    key: "teacher_many_gaps",
    name: "Veel springuren voor één leerkracht",
    hint: "Komt bovenop de vorige regel: elk springuur boven de vier in een week voor dezelfde leerkracht, zodat de springuren eerlijker over het team verdeeld zijn. Staat standaard op 0 (telt niet mee).",
  },
  {
    key: "teacher_single_day",
    name: "Leerkracht komt voor één lesuur",
    hint: "Elke dag waarop een leerkracht maar één lesuur heeft en dus voor één les naar school komt.",
  },
  { key: "spread", name: "Vak twee keer op een dag", hint: "Elk lesuur van een vak dat die dag al op het rooster staat. Een blok telt als één keer." },
  {
    key: "lesson_next_day",
    name: "Vak op twee dagen na elkaar",
    hint: "Elke keer dat een vak van twee of drie lesuren per week op twee dagen na elkaar staat, zoals maandag en dinsdag. Vrijdag en maandag tellen niet.",
  },
  {
    key: "lesson_same_period",
    name: "Vak niet elke dag op hetzelfde lesuur",
    hint: "Voor een voorspelbaar rooster, bv. voor leerlingen met autisme: elk extra lesuur van de dag waarop een vak in de week staat. Wiskunde elke dag het 1ste lesuur telt niet; een blok telt zijn eigen lesuren niet mee. Staat standaard op 0 (telt niet mee).",
  },
  {
    key: "titular_first",
    name: "Dag begint niet bij de klastitularis",
    hint: "Elke lesdag waarop een klas niet begint met een les van haar klastitularis (bij Gegevens, Klassen), bv. voor een onthaalmoment bij de eigen leerkracht. Staat standaard op 0 (telt niet mee).",
  },
  {
    key: "spread_heavy",
    name: "Vak drie keer of meer op een dag",
    hint: "Komt bovenop de vorige regel, voor elk derde of later lesuur van een vak op één dag.",
  },
  {
    key: "teacher_free_half_day",
    name: "Vrije halve dag niet gekregen",
    hint: "Elke vrije voormiddag of namiddag die een leerkracht vroeg (bij Gegevens, Vrije halve dagen) en niet krijgt.",
  },
  {
    key: "wish",
    name: "Wens van een leerkracht of klas niet gehaald",
    hint: "Elk lesuur op een moment dat een leerkracht liever niet lesgeeft of een klas liever geen les heeft, maal het gewicht van die wens.",
  },
  {
    key: "home_room",
    name: "Les niet in het eigen lokaal",
    hint: "Elk lesuur dat niet in het eigen lokaal van de leerkracht of het vaste lokaal van de klas staat.",
  },
  {
    key: "lesson_moment",
    name: "Les niet in het gekozen deel van de dag",
    hint: "Elk lesuur van een les die liefst in de voormiddag of de namiddag staat, maar in het andere deel van de dag valt.",
  },
  { key: "campus_trip", name: "Verplaatsing tussen campussen", hint: "Elke dag waarop een leerkracht naar een tweede campus moet.", campusOnly: true },
];

const valid = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= maxWeight;

/** De gewichten die voor deze school gelden: haar eigen keuze, aangevuld met de standaard. */
export function weightsOf(school: { weights?: Partial<Weights> | null }): Weights {
  const out: Weights = { ...defaultWeights };
  for (const rule of weightRules) {
    const own = school.weights?.[rule.key];
    if (valid(own)) out[rule.key] = own;
  }
  return out;
}

/** Zet één gewicht. Wat gelijk is aan de standaard wordt niet bewaard; zonder eigen keuze verdwijnt `weights`. */
export function withWeight<T extends { weights?: Partial<Weights> | null }>(school: T, key: WeightKey, value: number): T {
  const next: Partial<Weights> = { ...(school.weights ?? {}) };
  const clean = Math.min(maxWeight, Math.max(0, Math.round(value)));
  if (clean === defaultWeights[key]) delete next[key];
  else next[key] = clean;
  const { weights: _old, ...rest } = school;
  void _old;
  return (Object.keys(next).length > 0 ? { ...rest, weights: next } : rest) as T;
}

/** De regels waar de school van de standaard afwijkt, bv. voor een regel uitleg bij Kwaliteit. */
export function ownWeights(school: { weights?: Partial<Weights> | null }): { rule: WeightRule; value: number; usual: number }[] {
  const current = weightsOf(school);
  return weightRules
    .filter((rule) => current[rule.key] !== defaultWeights[rule.key])
    .map((rule) => ({ rule, value: current[rule.key], usual: defaultWeights[rule.key] }));
}

/** In woorden hoe zwaar een regel weegt tegenover de standaard. */
export function weightWord(key: WeightKey, value: number): string {
  const usual = defaultWeights[key];
  if (value === 0) return "telt niet mee";
  if (value === usual) return "standaard";
  return value > usual ? "zwaarder dan standaard" : "lichter dan standaard";
}
