"use client";

import type { Issue, Score, Solution } from "@/lib/types";

type Props = {
  solution: Solution | null;
  // De score van wat nu getoond wordt (ook een geopende, bewaarde versie).
  score: Score | null;
  checkIssues: Issue[] | null;
  error: string | null;
  pinCount: number;
  onClearPins: () => void;
  hasPlacements: boolean;
};

const statusText: Record<Solution["status"], string> = {
  optimaal: "Beste rooster gevonden",
  goed: "Rooster gevonden",
  onmogelijk: "Geen rooster mogelijk",
  geen_oplossing_gevonden: "Geen rooster gevonden binnen de tijd",
  ongeldige_gegevens: "De gegevens kloppen niet",
};

export function SolvePanel({ solution, score, checkIssues, error, pinCount, onClearPins, hasPlacements }: Props) {
  const ok = solution && (solution.status === "optimaal" || solution.status === "goed");

  return (
    <aside className="flex flex-col gap-5" aria-live="polite">
      {error && (
        <div role="alert" className="rounded-lg bg-alarm-bg px-4 py-3 text-sm leading-relaxed text-alarm">
          {error}
        </div>
      )}

      {solution || score ? (
        <div className="rounded-xl bg-paper p-5">
          {solution ? (
            <p className={`text-base font-semibold ${ok ? "text-good" : "text-alarm"}`}>{statusText[solution.status]}</p>
          ) : (
            <p className="text-base font-semibold">Kwaliteit van dit rooster</p>
          )}
          {score && (
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <Metric label="Springuren klassen" value={score.class_gaps} />
              <Metric label="Klas begint later" value={score.class_late_starts} />
              <Metric label="Springuren leerkrachten" value={score.teacher_gaps} />
              <Metric label="Wensen niet gehaald" value={score.wishes_broken} />
              <Metric label="Vak 2× op een dag" value={score.spread} />
            </dl>
          )}
          {solution && solution.issues.length > 0 && <IssueList issues={solution.issues} />}
          {solution && (
            <p className="mt-4 text-xs text-ink-soft">Berekend in {solution.wall_time_s.toFixed(1)} s</p>
          )}
        </div>
      ) : (
        <div className="rounded-xl bg-paper p-5 text-sm leading-relaxed">
          <p className="font-semibold">Gegevenscontrole</p>
          {checkIssues === null && !error && <p className="mt-2 text-ink-soft">Bezig met controleren…</p>}
          {checkIssues?.length === 0 && (
            <p className="mt-2 text-good">Alle lesopdrachten passen in de week. Je kan een rooster maken.</p>
          )}
          {checkIssues && checkIssues.length > 0 && <IssueList issues={checkIssues} />}
        </div>
      )}

      {hasPlacements && (
        <div className="rounded-xl bg-paper p-5 text-sm leading-relaxed">
          <p className="font-semibold">Lessen vastzetten</p>
          <p className="mt-2 text-ink-soft">
            Klik op een les om ze vast te zetten. Bij opnieuw berekenen blijven vastgezette lessen staan en schuift de
            rest eromheen.
          </p>
          {pinCount > 0 && (
            <div className="mt-3 flex items-center justify-between">
              <span>
                <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full bg-marker align-middle" />
                {pinCount} {pinCount === 1 ? "les" : "lessen"} vast
              </span>
              <button type="button" onClick={onClearPins} className="text-sm font-medium underline underline-offset-2">
                Alles losmaken
              </button>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-xs text-ink-soft">{label}</dt>
      <dd className="text-2xl font-semibold">{value}</dd>
    </div>
  );
}

function IssueList({ issues }: { issues: Issue[] }) {
  return (
    <ul className="mt-3 flex flex-col gap-2">
      {issues.map((issue, i) => (
        <li key={i} className="rounded-md bg-alarm-bg px-3 py-2 text-sm leading-relaxed text-alarm">
          {issue.message}
        </li>
      ))}
    </ul>
  );
}
