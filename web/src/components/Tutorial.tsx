"use client";

import { useRef, useState, useTransition } from "react";
import { finishTutorial } from "@/app/scholen/tutorial-actions";
import { tutorialSteps, type TutorialKind } from "@/lib/tutorial";

/**
 * De rondleiding voor wie net een account heeft: één stap tegelijk, met Vorige en Volgende, en altijd een knop om ze
 * over te slaan. Afronden of overslaan onthoudt Roostr bij het account, zodat ze niet terugkomt (bij Hulp kan je ze
 * opnieuw doen). Geen venster dat de rest blokkeert: wie meteen wil beginnen, kan dat.
 */
export function Tutorial({ kind, className = "" }: { kind: TutorialKind; className?: string }) {
  const steps = tutorialSteps(kind);
  const [index, setIndex] = useState(0);
  const [closed, setClosed] = useState(false);
  const [, start] = useTransition();
  const title = useRef<HTMLHeadingElement>(null);
  if (closed) return null;

  const step = steps[index];
  const last = index === steps.length - 1;
  const go = (to: number) => {
    setIndex(to);
    // Schermlezers en het toetsenbord gaan mee naar de nieuwe stap.
    requestAnimationFrame(() => title.current?.focus());
  };
  const close = (skipped: boolean) => {
    setClosed(true);
    start(async () => {
      await finishTutorial(skipped);
    });
  };

  return (
    <section
      aria-labelledby="rondleiding-title"
      data-tutorial={kind}
      data-tutorial-step={index + 1}
      className={`rounded-xl bg-ink px-6 py-5 text-paper ${className}`}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="text-sm font-medium text-paper/80">
          Rondleiding, stap {index + 1} van {steps.length}
        </p>
        <ol aria-hidden className="flex flex-1 gap-1.5" style={{ minWidth: "8rem", maxWidth: "16rem" }}>
          {steps.map((s, i) => (
            <li key={s.title} className={`h-1.5 flex-1 rounded-full ${i <= index ? "bg-marker" : "bg-paper/25"}`} />
          ))}
        </ol>
        <button type="button" onClick={() => close(true)} className="ml-auto text-sm font-medium text-paper underline underline-offset-2 hover:text-marker">
          Rondleiding overslaan
        </button>
      </div>
      <div aria-live="polite">
        <h2 id="rondleiding-title" ref={title} tabIndex={-1} className="mt-3 text-xl font-semibold tracking-tight outline-none">
          {step.title}
        </h2>
        <p className="mt-2 max-w-[68ch] leading-relaxed text-paper/90" data-tutorial-text>
          {step.text}
        </p>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {last ? (
          <button type="button" onClick={() => close(false)} className="rounded-lg bg-marker px-5 py-2 text-sm font-semibold text-ink hover:bg-paper">
            Rondleiding afronden
          </button>
        ) : (
          <button type="button" onClick={() => go(index + 1)} className="rounded-lg bg-marker px-5 py-2 text-sm font-semibold text-ink hover:bg-paper">
            Volgende uitleg
          </button>
        )}
        {index > 0 && (
          <button type="button" onClick={() => go(index - 1)} className="rounded-lg px-4 py-2 text-sm font-medium text-paper shadow-[inset_0_0_0_1px_rgb(255_255_255/0.4)] hover:bg-paper/10">
            Vorige uitleg
          </button>
        )}
      </div>
    </section>
  );
}
