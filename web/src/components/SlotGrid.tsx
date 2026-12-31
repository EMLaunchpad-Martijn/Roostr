"use client";

import { linePresses } from "@/lib/school-edit";
import type { Slot } from "@/lib/types";

export type SlotState = "vrij" | "niet" | "liever_niet" | "gesloten" | "weg";

const stateLabel: Record<SlotState, string> = {
  vrij: "vrij",
  niet: "niet beschikbaar",
  liever_niet: "liever niet",
  gesloten: "geen les",
  weg: "niet op school",
};

const stateClass: Record<SlotState, string> = {
  vrij: "bg-mist hover:bg-rule",
  niet: "bg-alarm text-paper",
  liever_niet: "bg-marker",
  gesloten: "closed-slot bg-paper shadow-[inset_0_0_0_1px_var(--color-rule)]",
  weg: "bg-ink text-paper",
};

type Props = {
  days: string[];
  periods: string[];
  stateOf: (slot: Slot) => SlotState;
  // Zonder onToggle is het raster alleen om te bekijken.
  onToggle?: (slot: Slot) => void;
  // Vergrendelde vakjes (bv. uren zonder les) zijn niet aanklikbaar.
  locked?: (slot: Slot) => boolean;
  // Een smaller raster, om er twee naast elkaar te zetten.
  compact?: boolean;
  // Met cycle (de volgorde van één klik) en onToggleMany wisselt een klik op de dag of het lesuurnummer de hele
  // rij. onToggleMany krijgt de vakjes die aangeklikt moeten worden, sommige meer dan eens.
  cycle?: SlotState[];
  onToggleMany?: (presses: Slot[]) => void;
};

const lineButton = "rounded text-center underline-offset-2 hover:bg-mist hover:underline focus-visible:outline-2 focus-visible:outline-ink";

/** Een klein weekraster om lesuren aan te klikken (beschikbaarheid, gesloten uren). */
export function SlotGrid({ days, periods, stateOf, onToggle, locked, compact, cycle, onToggleMany }: Props) {
  const line = (slots: Slot[]) => {
    if (!onToggle || !cycle || !onToggleMany) return null;
    return linePresses(
      slots.filter((s) => !(locked?.(s) ?? false)),
      stateOf,
      cycle,
    );
  };
  return (
    <div
      className="grid gap-1 text-xs"
      style={{ gridTemplateColumns: compact ? `1.25rem repeat(${days.length}, minmax(1.5rem, 1fr))` : `minmax(2rem, auto) repeat(${days.length}, minmax(2.25rem, 1fr))` }}
    >
      <span />
      {days.map((d, day) => {
        const whole = line(periods.map((_, period) => ({ day, period })));
        if (!whole) {
          return (
            <span key={d} className="pb-1 text-center font-medium">
              {d.slice(0, 2)}
            </span>
          );
        }
        return (
          <button
            key={d}
            type="button"
            onClick={() => onToggleMany?.(whole.presses)}
            aria-label={`${d.slice(0, 2)}: zet de hele ${d.toLowerCase()} op ${stateLabel[whole.target]}`}
            title={`Zet de hele ${d.toLowerCase()} op ${stateLabel[whole.target]}`}
            data-whole-day={day}
            className={`pb-1 font-medium ${lineButton}`}
          >
            {d.slice(0, 2)}
          </button>
        );
      })}
      {periods.map((time, period) => (
        <div key={period} className="contents">
          {(() => {
            const whole = line(days.map((_, day) => ({ day, period })));
            const text = (
              <>
                {period + 1} {!compact && <span className="ml-1 hidden sm:inline">({time})</span>}
              </>
            );
            if (!whole) return <span className="flex items-center justify-end pr-2 text-ink-soft">{text}</span>;
            // De zichtbare tekst eerst in de naam (WCAG 2.5.3).
            const action = `Zet lesuur ${period + 1} op elke dag op ${stateLabel[whole.target]}`;
            const label = `${period + 1}${compact ? "" : ` (${time})`}: ${action.toLowerCase()}`;
            return (
              <button
                type="button"
                onClick={() => onToggleMany?.(whole.presses)}
                aria-label={label}
                title={action}
                data-whole-period={period}
                className={`flex items-center justify-end pr-2 text-ink-soft ${lineButton}`}
              >
                {text}
              </button>
            );
          })()}
          {days.map((dayName, day) => {
            const slot = { day, period };
            const state = stateOf(slot);
            const isLocked = locked?.(slot) ?? false;
            const label = `${dayName}, lesuur ${period + 1}: ${stateLabel[state]}`;
            if (!onToggle) {
              return <span key={day} role="img" aria-label={label} className={`rounded ${compact ? "h-5" : "h-8"} ${stateClass[state].replace("hover:bg-rule", "")}`} />;
            }
            return (
              <button
                key={day}
                type="button"
                disabled={isLocked}
                onClick={() => onToggle(slot)}
                aria-label={label}
                className={`h-8 rounded ${stateClass[state]} ${isLocked ? "cursor-not-allowed opacity-70" : ""}`}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}

export function SlotLegend({ states }: { states: SlotState[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-soft">
      {states.map((s) => (
        <li key={s} className="flex items-center gap-1.5">
          <span className={`inline-block h-3 w-3 rounded-sm ${stateClass[s]}`} />
          {stateLabel[s]}
        </li>
      ))}
    </ul>
  );
}
