"use client";

import type { Slot } from "@/lib/types";

export type SlotState = "vrij" | "niet" | "liever_niet" | "gesloten";

const stateLabel: Record<SlotState, string> = {
  vrij: "vrij",
  niet: "niet beschikbaar",
  liever_niet: "liever niet",
  gesloten: "geen les",
};

const stateClass: Record<SlotState, string> = {
  vrij: "bg-mist hover:bg-rule",
  niet: "bg-alarm text-paper",
  liever_niet: "bg-marker",
  gesloten: "closed-slot bg-paper shadow-[inset_0_0_0_1px_var(--color-rule)]",
};

type Props = {
  days: string[];
  periods: string[];
  stateOf: (slot: Slot) => SlotState;
  onToggle: (slot: Slot) => void;
  // Vergrendelde vakjes (bv. uren zonder les) zijn niet aanklikbaar.
  locked?: (slot: Slot) => boolean;
};

/** Een klein weekraster om lesuren aan te klikken (beschikbaarheid, gesloten uren). */
export function SlotGrid({ days, periods, stateOf, onToggle, locked }: Props) {
  return (
    <div
      className="grid gap-1 text-xs"
      style={{ gridTemplateColumns: `3.5rem repeat(${days.length}, minmax(3.5rem, 1fr))` }}
    >
      <span />
      {days.map((d) => (
        <span key={d} className="pb-1 text-center font-medium">
          {d.slice(0, 2)}
        </span>
      ))}
      {periods.map((time, period) => (
        <div key={period} className="contents">
          <span className="flex items-center justify-end pr-2 text-ink-soft">
            {period + 1} <span className="ml-1 hidden sm:inline">({time})</span>
          </span>
          {days.map((dayName, day) => {
            const slot = { day, period };
            const state = stateOf(slot);
            const isLocked = locked?.(slot) ?? false;
            return (
              <button
                key={day}
                type="button"
                disabled={isLocked}
                onClick={() => onToggle(slot)}
                aria-label={`${dayName}, lesuur ${period + 1}: ${stateLabel[state]}`}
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
