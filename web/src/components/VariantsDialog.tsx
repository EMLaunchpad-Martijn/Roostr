"use client";

import { useEffect, useRef, useState } from "react";
import { qualityReport } from "@/lib/schedule-check";
import { SolveError, type JobHandle } from "@/lib/solve-job";
import type { JobStatus, School, Score, Solution } from "@/lib/types";
import { bestVariant, differenceWith, variantRows, variantWeights, variants } from "@/lib/variants";
import type { Weights } from "@/lib/weights";

type Props = {
  school: School;
  // Hoe lang elke variant hoogstens rekent, in seconden.
  seconds: number;
  // Start één berekening met deze gewichten.
  run: (weights: Weights, onProgress: (status: JobStatus) => void) => JobHandle;
  // Een variant kiezen (of een mislukte berekening bekijken): ze komt op het scherm als nieuw, nog niet bewaard rooster.
  onUse: (solution: Solution) => void;
  onClose: () => void;
};

type Result =
  | { state: "wacht" | "bezig" | "overgeslagen" }
  | { state: "klaar"; solution: Solution; score: Score }
  | { state: "mislukt"; message: string; solution?: Solution };

const found = (s: Solution) => (s.status === "optimaal" || s.status === "goed") && s.placements.length > 0;

const failText: Record<Solution["status"], string> = {
  optimaal: "Geen rooster gevonden.",
  goed: "Geen rooster gevonden.",
  onmogelijk: "Geen rooster mogelijk.",
  geen_oplossing_gevonden: "Geen rooster gevonden binnen de tijd.",
  ongeldige_gegevens: "De gegevens kloppen niet.",
};

/** Drie roosters met een andere nadruk laten berekenen en ze naast elkaar leggen. */
export function VariantsDialog({ school, seconds, run, onUse, onClose }: Props) {
  const [results, setResults] = useState<Result[]>(variants.map(() => ({ state: "wacht" })));
  const [running, setRunning] = useState(false);
  const [started, setStarted] = useState(false);
  const [solutions, setSolutions] = useState(0);
  const handle = useRef<JobHandle | null>(null);
  const stopped = useRef(false);

  // Het venster gaat dicht terwijl er nog gerekend wordt: de rekendienst vrijgeven.
  useEffect(
    () => () => {
      stopped.current = true;
      handle.current?.abandon();
    },
    [],
  );

  const set = (i: number, value: Result) => setResults((current) => current.map((r, n) => (n === i ? value : r)));

  async function start() {
    setStarted(true);
    setRunning(true);
    stopped.current = false;
    setResults(variants.map(() => ({ state: "wacht" })));
    for (let i = 0; i < variants.length; i++) {
      if (stopped.current) {
        set(i, { state: "overgeslagen" });
        continue;
      }
      set(i, { state: "bezig" });
      setSolutions(0);
      try {
        const job = run(variantWeights(school, variants[i]), (status) => setSolutions(status.solutions ?? 0));
        handle.current = job;
        const solution = await job.result;
        if (found(solution)) {
          // Narekenen met de eigen voorkeuren van de school: zo zijn de varianten vergelijkbaar.
          set(i, { state: "klaar", solution, score: qualityReport(school, solution.placements).score });
        } else {
          set(i, { state: "mislukt", message: failText[solution.status], solution });
          // Wat met de gewone voorkeuren onmogelijk is, is dat met een andere nadruk ook.
          if (solution.status === "onmogelijk" || solution.status === "ongeldige_gegevens") stopped.current = true;
        }
      } catch (e) {
        set(i, { state: "mislukt", message: e instanceof SolveError ? e.message : "De berekening lukte niet. Controleer of de rekendienst draait." });
      } finally {
        handle.current = null;
      }
    }
    setRunning(false);
  }

  function stop() {
    stopped.current = true;
    void handle.current?.stop();
  }

  const scores = results.map((r) => (r.state === "klaar" ? r.score : null));
  const rows = variantRows(scores);
  const best = bestVariant(scores);
  const first = results[0].state === "klaar" ? results[0].solution.placements : null;
  const anyDone = results.some((r) => r.state === "klaar");
  const failed = results.find((r): r is Extract<Result, { state: "mislukt" }> => r.state === "mislukt" && !!r.solution && r.solution.status === "onmogelijk");

  return (
    <dialog
      open
      className="fixed inset-0 z-30 m-0 flex h-full max-h-none w-full max-w-none items-center justify-center overflow-y-auto bg-ink-deep/40 p-4"
      aria-labelledby="varianten-title"
      data-variants={running ? "bezig" : started ? "klaar" : "start"}
    >
      <div className="my-auto flex w-full max-w-4xl flex-col gap-5 rounded-xl bg-paper p-6 text-ink">
        <div>
          <h3 id="varianten-title" className="text-xl font-semibold">
            Varianten vergelijken
          </h3>
          <p className="mt-1 max-w-prose text-sm leading-relaxed text-ink-soft">
            Roostr maakt drie roosters met een andere nadruk en legt ze naast elkaar. De cijfers zijn telkens nagerekend
            met jullie eigen voorkeuren, zodat je ze kan vergelijken. Vastgezette lessen blijven in elke variant staan.
          </p>
        </div>

        {!started && (
          <ul className="flex flex-col gap-2 text-sm">
            {variants.map((v) => (
              <li key={v.key}>
                <span className="font-semibold">{v.name}.</span> <span className="text-ink-soft">{v.hint}</span>
              </li>
            ))}
          </ul>
        )}

        {started && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] border-separate border-spacing-0 text-sm">
              <thead>
                <tr>
                  <td />
                  {variants.map((v, i) => (
                    <th key={v.key} scope="col" className="w-1/4 px-3 pb-3 text-left align-top font-normal" data-variant={v.key} data-state={results[i].state}>
                      <span className="block text-base font-semibold">{v.name}</span>
                      <span className="mt-0.5 block text-xs leading-snug text-ink-soft">{v.hint}</span>
                      {best === i && scores.filter(Boolean).length > 1 && (
                        <span className="mt-1.5 inline-block rounded-full bg-good-bg px-2 py-0.5 text-xs font-medium text-good">Minste strafpunten</span>
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {!anyDone && (
                  <tr>
                    <th scope="row" className="border-t border-rule py-2.5 pr-3 text-left font-normal text-ink-soft">
                      Stand
                    </th>
                    {results.map((r, i) => (
                      <td key={i} className="border-t border-rule px-3 py-2.5">
                        <State result={r} solutions={solutions} />
                      </td>
                    ))}
                  </tr>
                )}
                {anyDone &&
                  rows.map((row) => (
                    <tr key={row.key} data-row={row.key}>
                      <th scope="row" className={`border-t border-rule py-2.5 pr-3 text-left ${row.key === "penalty" ? "font-semibold" : "font-normal"}`}>
                        {row.label}
                      </th>
                      {row.values.map((value, i) => (
                        <td key={i} className="border-t border-rule px-3 py-2.5">
                          {value === null ? (
                            row.key === "penalty" && <State result={results[i]} solutions={solutions} />
                          ) : (
                            <span
                              className={`${row.key === "penalty" ? "text-xl" : "text-base"} font-semibold ${row.best === value ? "text-good" : ""}`}
                              data-best={row.best === value ? "ja" : undefined}
                            >
                              {value}
                            </span>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                {anyDone && first && (
                  <tr>
                    <th scope="row" className="border-t border-rule py-2.5 pr-3 text-left align-top font-normal">
                      Verschil met Evenwicht
                    </th>
                    {results.map((r, i) => {
                      const n = r.state === "klaar" && i > 0 ? differenceWith(first, r.solution.placements) : null;
                      return (
                        <td key={i} className="border-t border-rule px-3 py-2.5 align-top text-ink-soft">
                          {n !== null && (
                            <span data-difference>
                              {n === 0 ? "Hetzelfde rooster." : `${n} ${n === 1 ? "lesuur staat" : "lesuren staan"} anders.`}
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                )}
                {anyDone && (
                  <tr>
                    <td className="border-t border-rule" />
                    {results.map((r, i) => (
                      <td key={i} className="border-t border-rule px-3 py-3 align-top">
                        {r.state === "klaar" && (
                          <button
                            type="button"
                            disabled={running}
                            onClick={() => onUse(r.solution)}
                            className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-paper disabled:opacity-60"
                          >
                            Dit rooster gebruiken
                          </button>
                        )}
                      </td>
                    ))}
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {failed?.solution && !running && (
          <p className="rounded-lg bg-alarm-bg px-4 py-2.5 text-sm text-alarm" role="alert">
            Er is geen rooster mogelijk met deze gegevens.{" "}
            <button type="button" onClick={() => onUse(failed.solution!)} className="font-medium underline underline-offset-2">
              Bekijk welke regels botsen
            </button>
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3">
          {!running && anyDone && (
            <span className="mr-auto text-xs text-ink-soft">Het rooster dat je kiest, is nog niet bewaard: bewaar het daarna als versie.</span>
          )}
          <button type="button" onClick={onClose} className="px-3 py-2 text-sm font-medium underline underline-offset-2">
            Sluiten
          </button>
          {running ? (
            <button type="button" onClick={stop} className="rounded-lg px-5 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]">
              Stoppen
            </button>
          ) : (
            <button type="button" onClick={start} className={`rounded-lg px-5 py-2 text-sm font-medium ${started ? "shadow-[inset_0_0_0_1px_var(--color-ink)]" : "bg-ink text-paper"}`}>
              {started ? "Opnieuw berekenen" : `Drie varianten berekenen (elk tot ${seconds} seconden)`}
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}

function State({ result, solutions }: { result: Result; solutions: number }) {
  if (result.state === "bezig") {
    return (
      <span className="text-ink-soft" aria-live="polite">
        Bezig met puzzelen…{solutions > 0 ? ` (${solutions} ${solutions === 1 ? "rooster" : "roosters"} gevonden)` : ""}
      </span>
    );
  }
  if (result.state === "wacht") return <span className="text-ink-soft">Wacht op zijn beurt</span>;
  if (result.state === "overgeslagen") return <span className="text-ink-soft">Niet berekend</span>;
  if (result.state === "mislukt") return <span className="text-alarm">{result.message}</span>;
  return null;
}
