"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { currentStep, type GuideStep, type NextStep } from "@/lib/guide";
import { longDate } from "@/lib/holidays";

const tabNames = { gegevens: "Gegevens", rooster: "Rooster" } as const;
const changed = "roostr-gids";
const keyOf = (organizationId: string, kind: string) => `roostr-${kind}-verborgen-${organizationId}`;

/** Of deze bezoeker de gids voor deze school verborgen heeft (bewaard in de browser). */
export function useGuideHidden(organizationId: string, kind: string = "gids"): [boolean, (hidden: boolean) => void] {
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
        return window.localStorage.getItem(keyOf(organizationId, kind)) === "1";
      } catch {
        return false;
      }
    },
    // Op de server weten we het niet: dan liever niets tonen dan een gids die meteen weer verdwijnt.
    () => true,
  );
  const set = (next: boolean) => {
    try {
      if (next) window.localStorage.setItem(keyOf(organizationId, kind), "1");
      else window.localStorage.removeItem(keyOf(organizationId, kind));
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

/** Na het publiceren: wat de school daarna nog kan regelen, met een link naar elke pagina. */
export function NextStepsPanel({ steps, organizationId, onHide }: { steps: NextStep[]; organizationId: string; onHide: () => void }) {
  const open = steps.filter((s) => !s.done);
  if (open.length === 0) return null;
  return (
    <section aria-label="Na het publiceren" data-next-steps={open.map((s) => s.key).join(" ")} className="mx-6 mt-4 rounded-lg bg-paper px-5 py-4 shadow-[inset_0_0_0_1px_var(--color-rule)]">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-base font-semibold">Het rooster is gepubliceerd. Wat nu?</h2>
        <button type="button" onClick={onHide} className="ml-auto text-sm text-ink-soft underline underline-offset-2 hover:text-ink">
          Verbergen
        </button>
      </div>
      <ul className="mt-3 grid gap-3 sm:grid-cols-3">
        {steps.map((step) => (
          <li key={step.key} data-next-step={step.key} data-done={step.done || undefined} className={`flex flex-col gap-2 border-t-[3px] pt-2 text-sm ${step.done ? "border-good" : "border-marker"}`}>
            <span className="font-semibold">
              {step.done && <span aria-hidden>✓ </span>}
              {step.title}
              {step.done && <span className="sr-only"> (klaar)</span>}
            </span>
            {!step.done && (
              <>
                <span className="leading-relaxed">{step.text}</span>
                <Link href={`/scholen/${organizationId}${step.path}`} className="font-medium underline underline-offset-2">
                  {step.link}
                </Link>
              </>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-ink-soft">Is er iemand afwezig? Bij Vervangingen zie je welke lessen opgevangen moeten worden en wie dat kan.</p>
    </section>
  );
}

/** Voor een leerkracht na een nieuw gepubliceerd rooster: wat er tegenover het vorige rooster verandert. */
export function MyChangesPanel({ items, since, from = null, onHide }: { items: string[]; since: string; from?: string | null; onHide: () => void }) {
  if (items.length === 0) return null;
  return (
    <section aria-label="Wat verandert er voor jou" data-my-changes={items.length} data-from={from ?? undefined} className="mx-6 mt-4 rounded-lg bg-paper px-5 py-4 shadow-[inset_0_0_0_1px_var(--color-rule)]">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-base font-semibold">
          {from ? `Vanaf ${longDate(from)} geldt een nieuw rooster.` : "Er is een nieuw rooster."} Voor jou{" "}
          {items.length === 1 ? "verandert dit" : `veranderen ${items.length} dingen`}:
        </h2>
        <button type="button" onClick={onHide} className="ml-auto text-sm text-ink-soft underline underline-offset-2 hover:text-ink">
          Gezien
        </button>
      </div>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed">
        {items.slice(0, 15).map((item) => (
          <li key={item} data-my-change>
            {item}
          </li>
        ))}
        {items.length > 15 && <li>En nog {items.length - 15} andere: je ziet alles in je rooster hieronder.</li>}
      </ul>
      <p className="mt-2 text-sm text-ink-soft">{from ? `Tegenover het huidige rooster (${since}).` : `Tegenover het vorige rooster (${since}).`}</p>
    </section>
  );
}
