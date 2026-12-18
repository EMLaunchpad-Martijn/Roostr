"use client";

import type { Comparison } from "@/lib/compare";
import type { Score } from "@/lib/types";

const metrics: [keyof Score, string][] = [
  ["penalty", "Strafpunten"],
  ["class_gaps", "Springuren klassen"],
  ["class_late_starts", "Klas begint later"],
  ["teacher_gaps", "Springuren leerkrachten"],
  ["single_days", "Dagen met één lesuur"],
  ["free_half_days_missing", "Vrije halve dagen niet gekregen"],
  ["wishes_broken", "Wensen niet gehaald"],
  ["spread", "Vak 2× op een dag"],
  ["spread_heavy", "Vak 3× op een dag"],
  ["next_days", "Vak op dagen na elkaar"],
  ["period_changes", "Vak op een ander lesuur"],
  ["titular_misses", "Dag niet bij de titularis"],
  ["room_misses", "Niet in eigen lokaal"],
  ["campus_trips", "Verplaatsingen tussen campussen"],
  ["moment_misses", "Niet in het gekozen dagdeel"],
];

type Props = {
  // De naam van de bewaarde versie waarmee vergeleken wordt.
  otherName: string;
  comparison: Comparison;
  onClose: () => void;
};

/** Het rooster op het scherm naast een bewaarde versie: welk is beter, en wat staat anders? */
export function CompareDialog({ otherName, comparison, onClose }: Props) {
  const { before, after, changes, movedHours, roomChanges } = comparison;
  const verdict =
    after.penalty === before.penalty
      ? "Beide roosters zijn even goed."
      : after.penalty < before.penalty
        ? `Dit rooster is beter dan ${otherName}.`
        : `${otherName} is beter dan dit rooster.`;

  return (
    <dialog
      open
      className="fixed inset-0 z-20 m-0 flex h-full max-h-none w-full max-w-none items-center justify-center bg-ink-deep/40 p-4"
      aria-labelledby="vergelijking-title"
    >
      <div className="flex max-h-full w-full max-w-2xl flex-col gap-5 overflow-y-auto rounded-xl bg-paper p-6 text-sm text-ink">
        <div>
          <h3 id="vergelijking-title" className="text-xl font-semibold">
            Dit rooster tegenover {otherName}
          </h3>
          <p className="mt-1 text-ink-soft" data-verdict>
            {verdict}{" "}
            {movedHours === 0
              ? "Alle lessen staan op hetzelfde moment."
              : `${movedHours} ${movedHours === 1 ? "lesuur staat" : "lesuren staan"} op een ander moment.`}
            {roomChanges > 0 && ` ${roomChanges} ${roomChanges === 1 ? "lesuur heeft" : "lesuren hebben"} alleen een ander lokaal.`}
          </p>
        </div>

        <table className="w-full">
          <thead>
            <tr className="text-xs text-ink-soft">
              <th className="pb-2 text-left font-medium">Hoe lager, hoe beter</th>
              <th className="pb-2 text-right font-medium">{otherName}</th>
              <th className="pb-2 text-right font-medium">Dit rooster</th>
            </tr>
          </thead>
          <tbody>
            {metrics.map(([metric, label]) => {
              const a = before[metric] ?? 0;
              const b = after[metric] ?? 0;
              return (
                <tr key={metric} className="border-t border-rule">
                  <td className="py-2">{label}</td>
                  <td className={`py-2 text-right ${a < b ? "font-semibold text-good" : ""}`}>{a}</td>
                  <td className={`py-2 text-right ${b < a ? "font-semibold text-good" : ""}`}>{b}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {changes.length > 0 && (
          <div>
            <h4 className="font-semibold">Wat staat anders</h4>
            <table className="mt-2 w-full" data-changes>
              <thead>
                <tr className="text-xs text-ink-soft">
                  <th className="pb-2 text-left font-medium">Les</th>
                  <th className="pb-2 text-left font-medium">{otherName}</th>
                  <th className="pb-2 text-left font-medium">Dit rooster</th>
                </tr>
              </thead>
              <tbody>
                {changes.map((c) => (
                  <tr key={c.lessonId} className="border-t border-rule align-top">
                    <td className="py-2 pr-3 font-medium">{c.label}</td>
                    <td className="py-2 pr-3 text-ink-soft">{c.before.join(", ") || "staat er niet in"}</td>
                    <td className="py-2">{c.after.join(", ") || "staat er niet in"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <button type="button" onClick={onClose} className="self-end rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper">
          Sluiten
        </button>
      </div>
    </dialog>
  );
}
