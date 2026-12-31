"use client";

import { usesCampuses } from "@/lib/campuses";
import type { SchoolData } from "@/lib/school-schema";
import { defaultWeights, maxWeight, ownWeights, weightRules, weightsOf, weightWord, withWeight, type WeightKey } from "@/lib/weights";

type Props = {
  data: SchoolData;
  update: (fn: (data: SchoolData) => SchoolData) => void;
};

/**
 * Wat weegt het zwaarst? Per zachte regel kiest de school hoeveel strafpunten een
 * overtreding kost. De balk toont in één oogopslag welke regels het zwaarst doorwegen.
 */
export function WeightSettings({ data, update }: Props) {
  const weights = weightsOf(data);
  const rules = weightRules.filter((rule) => !rule.campusOnly || usesCampuses(data));
  const heaviest = Math.max(1, ...rules.map((rule) => weights[rule.key]));
  const changed = ownWeights(data).length;
  const set = (key: WeightKey, raw: string) => {
    const n = Number.parseInt(raw, 10);
    update((d) => withWeight(d, key, Number.isFinite(n) ? n : 0));
  };
  const reset = () =>
    update((d) => {
      const { weights: _own, ...rest } = d;
      void _own;
      return rest;
    });

  return (
    <div data-weights>
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="mr-auto">
          <h2 className="text-lg font-semibold">Wat weegt het zwaarst?</h2>
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-ink-soft">
            Roostr telt strafpunten voor alles wat liever niet gebeurt en zoekt het rooster met de minste strafpunten. Hoe
            meer strafpunten een regel krijgt, hoe harder Roostr ze probeert te vermijden. Zet een regel op 0 als ze voor
            jullie school niet meetelt.
          </p>
        </div>
        {changed > 0 && (
          <button type="button" onClick={reset} className="text-sm font-medium underline underline-offset-2">
            Standaardwaarden terugzetten
          </button>
        )}
      </div>

      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-rule text-left text-xs font-medium text-ink-soft">
            <th className="py-2 pr-4 font-medium">Regel</th>
            <th className="w-28 py-2 pr-4 text-right font-medium">Strafpunten</th>
            <th className="hidden w-[30%] py-2 font-medium sm:table-cell">Hoe zwaar</th>
          </tr>
        </thead>
        <tbody>
          {rules.map((rule) => {
            const value = weights[rule.key];
            const usual = defaultWeights[rule.key];
            const word = weightWord(rule.key, value);
            return (
              <tr key={rule.key} className="border-b border-rule align-top" data-weight={rule.key}>
                <td className="py-3 pr-4">
                  <label htmlFor={`gewicht-${rule.key}`} className="font-semibold">
                    {rule.name}
                  </label>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-soft">{rule.hint}</p>
                </td>
                <td className="py-3 pr-4">
                  <input
                    id={`gewicht-${rule.key}`}
                    type="number"
                    min={0}
                    max={maxWeight}
                    value={value}
                    onChange={(e) => set(rule.key, e.target.value)}
                    className="w-full rounded-md border border-rule bg-paper px-2 py-1.5 text-right font-semibold tabular-nums outline-none focus:border-ink"
                  />
                </td>
                <td className="hidden py-3 sm:table-cell">
                  <div className="mt-2 h-2 rounded-full bg-mist" aria-hidden>
                    <div
                      className={`h-2 rounded-full ${value === usual ? "bg-ink-soft" : "bg-ink"}`}
                      style={{ width: `${(value / heaviest) * 100}%` }}
                    />
                  </div>
                  <p className="mt-1.5 text-xs text-ink-soft">
                    {word}
                    {value !== usual && ` (standaard ${usual})`}
                  </p>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-3 text-xs leading-relaxed text-ink-soft">
        Harde regels staan hier niet bij: niemand staat ooit op twee plaatsen tegelijk, en beschikbaarheid, lokalen, maxima
        per dag en blokken worden altijd gevolgd. Na een wijziging klik je op Wijzigingen bewaren en bij Rooster op Opnieuw
        berekenen; de cijfers bij Kwaliteit tellen meteen met de nieuwe strafpunten.
      </p>
    </div>
  );
}
