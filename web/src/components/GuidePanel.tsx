"use client";

import { useSyncExternalStore } from "react";
import { currentStep, type GuideStep } from "@/lib/guide";

const tabNames = { gegevens: "Gegevens", rooster: "Rooster" } as const;
const changed = "roostr-gids";
const keyOf = (organizationId: string) => `roostr-gids-verborgen-${organizationId}`;

/** Of deze bezoeker de gids voor deze school verborgen heeft (bewaard in de browser). */
export function useGuideHidden(organizationId: string): [boolean, (hidden: boolean) => void] {
  const hidden = useSyncExternalStore(
    (notify) => {
      window.addEventListener("storage", notify);
      window.addEventListener(changed, notify);
      return () => {
        window.removeEventListener("storage", notify);
        window.removeEventListener(changed, notify);
      };
    },
    () => {
      try {
        return window.localStorage.getItem(keyOf(organizationId)) === "1";
      } catch {
        return false;
      }
    },
    // Op de server weten we het niet: dan liever niets tonen dan een gids die meteen weer verdwijnt.
    () => true,
  );
  const set = (next: boolean) => {
    try {
      if (next) window.localStorage.setItem(keyOf(organizationId), "1");
      else window.localStorage.removeItem(keyOf(organizationId));
    } catch {
      // Zonder opslag in de browser blijft de gids gewoon staan.
    }
    window.dispatchEvent(new Event(changed));
  };
  return [hidden, set];
}

/** De weg van een lege school naar een gepubliceerd rooster, met de stap waar deze school staat. */
export function GuidePanel({
  steps,
  tab,
  onGo,
  onHide,
}: {
  steps: GuideStep[];
  tab: string;
  onGo: (tab: GuideStep["tab"]) => void;
  onHide: () => void;
}) {
  const now = currentStep(steps);
  if (!now) return null;
  const index = steps.indexOf(now);
  return (
    <section
      aria-label="Aan de slag"
      data-guide={now.key}
      className="mx-6 mt-4 rounded-lg bg-paper px-5 py-4 shadow-[inset_0_0_0_1px_var(--color-rule)]"
    >
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-base font-semibold">Aan de slag</h2>
        <p className="text-sm text-ink-soft">
          Stap {index + 1} van {steps.length}
          <span className="sm:hidden">: {now.title}</span>
        </p>
        <button type="button" onClick={onHide} className="ml-auto text-sm text-ink-soft underline underline-offset-2 hover:text-ink">
          Gids verbergen
        </button>
      </div>

      <ol className="mt-3 hidden gap-2 sm:grid sm:grid-cols-5">
        {steps.map((step, i) => {
          const current = step === now;
          return (
            <li
              key={step.key}
              aria-current={current ? "step" : undefined}
              data-step={step.key}
              data-done={step.done || undefined}
              className={`flex items-center gap-2 border-t-[3px] pt-2 text-sm ${
                step.done ? "border-good" : current ? "border-marker" : "border-rule"
              }`}
            >
              <span
                aria-hidden
                className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-semibold ${
                  step.done ? "bg-good text-paper" : current ? "bg-ink text-paper" : "bg-mist text-ink-soft"
                }`}
              >
                {step.done ? "✓" : i + 1}
              </span>
              <span className={current ? "font-semibold" : step.done ? "" : "text-ink-soft"}>
                {step.title}
                {step.done && <span className="sr-only"> (klaar)</span>}
              </span>
            </li>
          );
        })}
      </ol>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="max-w-[70ch] text-sm leading-relaxed" data-guide-text>
          {now.text}
        </p>
        {tab !== now.tab && (
          <button
            type="button"
            onClick={() => onGo(now.tab)}
            className="rounded-lg bg-mist px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-rule)] hover:bg-paper"
          >
            Naar {tabNames[now.tab]}
          </button>
        )}
      </div>
    </section>
  );
}
