// Varianten: hetzelfde rooster drie keer laten berekenen met een andere nadruk, en de
// uitkomsten naast elkaar leggen. Elke variant wordt nagerekend met de eigen voorkeuren
// van de school, zodat de cijfers vergelijkbaar zijn.
import type { Score } from "./types";
import { maxWeight, weightsOf, type WeightKey, type Weights } from "./weights";

export type Variant = {
  key: "evenwicht" | "klassen" | "leerkrachten";
  name: string;
  hint: string;
  // Hoeveel keer zwaarder een regel weegt dan in de voorkeuren van de school.
  factors: Partial<Record<WeightKey, number>>;
};

export const variants: Variant[] = [
  { key: "evenwicht", name: "Evenwicht", hint: "Zoals jullie voorkeuren nu staan.", factors: {} },
  {
    key: "klassen",
    name: "Klassen eerst",
    hint: "Springuren voor klassen en later beginnen wegen drie keer zo zwaar.",
    factors: { class_gap: 3, class_late_start: 3 },
  },
  {
    key: "leerkrachten",
    name: "Leerkrachten eerst",
    hint: "Springuren, dagen voor één lesuur, vrije halve dagen, wensen en verplaatsingen van leerkrachten wegen vier keer zo zwaar.",
    factors: { teacher_gap: 4, teacher_single_day: 4, teacher_free_half_day: 4, wish: 4, campus_trip: 4 },
  },
];

/**
 * De gewichten waarmee een variant gerekend wordt: de voorkeuren van de school, met de
 * regels van de variant zwaarder. Een regel die de school op 0 zette, blijft uit.
 */
export function variantWeights(school: { weights?: Partial<Weights> | null }, variant: Variant): Weights {
  const out = weightsOf(school);
  for (const [key, factor] of Object.entries(variant.factors) as [WeightKey, number][]) {
    out[key] = Math.min(maxWeight, out[key] * factor);
  }
  return out;
}

type RowKey = "penalty" | "class_gaps" | "class_late_starts" | "teacher_gaps" | "many_gaps" | "single_days" | "free_half_days_missing" | "wishes_broken" | "spread" | "spread_heavy" | "next_days" | "period_changes" | "titular_misses" | "room_misses" | "campus_trips" | "moment_misses";

const rowLabels: { key: RowKey; label: string; always?: boolean }[] = [
  { key: "penalty", label: "Strafpunten volgens jullie voorkeuren", always: true },
  { key: "class_gaps", label: "Springuren klassen", always: true },
  { key: "class_late_starts", label: "Klas begint later", always: true },
  { key: "teacher_gaps", label: "Springuren leerkrachten", always: true },
  { key: "many_gaps", label: "Springuren boven de vier per week" },
  { key: "single_days", label: "Dagen met één lesuur" },
  { key: "free_half_days_missing", label: "Vrije halve dagen niet gekregen" },
  { key: "wishes_broken", label: "Wensen niet gehaald", always: true },
  { key: "spread", label: "Vak 2× op een dag" },
  { key: "spread_heavy", label: "Vak 3× op een dag" },
  { key: "next_days", label: "Vak op dagen na elkaar" },
  { key: "period_changes", label: "Vak op een ander lesuur" },
  { key: "titular_misses", label: "Dag niet bij de titularis" },
  { key: "room_misses", label: "Niet in eigen lokaal" },
  { key: "campus_trips", label: "Verplaatsingen tussen campussen" },
  { key: "moment_misses", label: "Niet in het gekozen dagdeel" },
];

export type VariantRow = {
  key: RowKey;
  label: string;
  // Per variant het cijfer, of null als die variant geen rooster heeft.
  values: (number | null)[];
  // Het laagste cijfer in de rij, of null als alle roosters gelijk scoren (dan valt er niets te kiezen).
  best: number | null;
};

/**
 * De vergelijkingstabel: per regel het cijfer van elke variant. Regels waar geen enkele
 * variant iets op scoort, blijven weg (behalve de vijf die iedereen verwacht).
 */
export function variantRows(scores: (Score | null)[]): VariantRow[] {
  return rowLabels
    .map(({ key, label, always }) => {
      const values = scores.map((s) => (s ? (s[key] ?? 0) : null));
      const known = values.filter((v): v is number => v !== null);
      const lowest = known.length > 0 ? Math.min(...known) : null;
      const best = lowest !== null && known.some((v) => v !== lowest) ? lowest : null;
      return { key, label, values, best, always };
    })
    .filter((row) => row.always || row.values.some((v) => v !== null && v > 0))
    .map(({ always: _always, ...row }) => {
      void _always;
      return row;
    });
}

/** De variant met de minste strafpunten volgens de eigen voorkeuren; bij gelijke stand de eerste. */
export function bestVariant(scores: (Score | null)[]): number | null {
  let best: number | null = null;
  scores.forEach((s, i) => {
    if (s && (best === null || s.penalty < scores[best]!.penalty)) best = i;
  });
  return best;
}

/** Hoeveel lesuren van dit rooster op een ander lesuur of in een ander lokaal staan dan in het eerste. */
export function differenceWith(
  first: { lesson_id: string; day: number; period: number; room_id: string }[],
  other: { lesson_id: string; day: number; period: number; room_id: string }[],
): number {
  const key = (p: { lesson_id: string; day: number; period: number; room_id: string }) => `${p.lesson_id}@${p.day}-${p.period}@${p.room_id}`;
  const have = new Set(first.map(key));
  return other.filter((p) => !have.has(key(p))).length;
}
