"use client";

import { clashAdvice, ruleAdvice, ruleTarget, type RuleTarget } from "@/lib/clash";
import type { Conflict } from "@/lib/schedule-check";
import { withoutTeacher } from "@/lib/school-edit";
import { cpuText, slowSolve } from "@/lib/solve-job";
import type { Issue, RuleCheck, School, Score, Slot, Solution } from "@/lib/types";

type Props = {
  solution: Solution | null;
  // Was de rekentijd op zonder rooster, of kreeg de rekendienst weinig rekenkracht: een knop om grondiger opnieuw te rekenen.
  retryLonger?: { label: string; run: () => void };
  // De score van wat nu getoond wordt (ook een geopende, bewaarde versie).
  score: Score | null;
  // Harde regels die dit rooster overtreedt, bv. nadat de gegevens veranderd zijn.
  conflicts: Conflict[];
  // Overtreden regels waarbij Roostr de les kent: een knop "Toon de les" springt ernaartoe in het rooster.
  conflictShown?: Set<string>;
  onShowConflict?: (message: string) => void;
  // Zoveel vastgezette lesuren horen bij een overtreden regel: in één keer losmaken.
  conflictPinned?: number;
  onLoosenConflicts?: () => void;
  // Na opnieuw berekenen met "zo weinig mogelijk wijzigen": hoeveel lesuren verschoven zijn.
  changes: number | null;
  // De verschoven lesuren hebben in het rooster een stippellijn.
  movedShown?: boolean;
  onShowQuality: () => void;
  checkIssues: Issue[] | null;
  error: string | null;
  pinCount: number;
  onClearPins: () => void;
  // De klas, leerkracht of het lokaal op het scherm: al zijn lessen in één keer vastzetten of losmaken.
  shown?: { label: string; state: "alle" | "enkele" | "geen"; toggle: () => void } | null;
  // Alleen de lessen van wat op het scherm staat opnieuw berekenen; de rest blijft staan.
  solveOnly?: { label: string; busy: boolean; run: () => void } | null;
  hasPlacements: boolean;
  // Voor botsende regels: de gegevens, en wat de roostermaker er meteen aan kan doen.
  school: School;
  // Naar de rij in de gegevens springen; ontbreekt als dit lid de gegevens niet bewerkt.
  onShowRule?: (target: RuleTarget, rule: RuleCheck) => void;
  isPinned: (lessonId: string, slot: Slot) => boolean;
  onUnpin: (lessonId: string, slot: Slot) => void;
};

const statusText: Record<Solution["status"], string> = {
  optimaal: "Beste rooster gevonden",
  goed: "Rooster gevonden",
  onmogelijk: "Geen rooster mogelijk",
  geen_oplossing_gevonden: "Geen rooster gevonden binnen de tijd",
  ongeldige_gegevens: "De gegevens kloppen niet",
};

export function SolvePanel(props: Props) {
  const { solution, score, conflicts, changes, onShowQuality, checkIssues, error, pinCount, onClearPins, hasPlacements } = props;
  const ok = solution && (solution.status === "optimaal" || solution.status === "goed");
  const empty = props.school.lessons.length === 0;
  const unassigned = withoutTeacher(props.school).length;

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
          {slowSolve(solution) && props.retryLonger && (
            <div className="mt-3 rounded-md bg-mist px-3 py-2 text-sm leading-relaxed" data-slow-solve>
              <p>
                De rekendienst kreeg weinig rekenkracht (gemiddeld {cpuText(solution!.cpu_used!)}), dus Roostr kon niet
                lang zoeken. Grondiger rekenen geeft dan meestal een beter rooster.
              </p>
              <button type="button" onClick={props.retryLonger.run} className="mt-2 font-medium underline underline-offset-2">
                {props.retryLonger.label}
              </button>
            </div>
          )}
          {score && (
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <Metric label="Springuren klassen" value={score.class_gaps} />
              <Metric label="Klas begint later" value={score.class_late_starts} />
              <Metric label="Springuren leerkrachten" value={score.teacher_gaps} />
              {(score.many_gaps ?? 0) > 0 && <Metric label="Springuren boven de vier per week" value={score.many_gaps ?? 0} />}
              {(score.single_days ?? 0) > 0 && <Metric label="Dagen met één lesuur" value={score.single_days ?? 0} />}
              {(score.free_half_days_missing ?? 0) > 0 && <Metric label="Vrije halve dagen niet gekregen" value={score.free_half_days_missing ?? 0} />}
              <Metric label="Wensen niet gehaald" value={score.wishes_broken} />
              <Metric label="Vak 2× op een dag" value={score.spread} />
              {(score.spread_heavy ?? 0) > 0 && <Metric label="Vak 3× op een dag" value={score.spread_heavy ?? 0} />}
              {(score.next_days ?? 0) > 0 && <Metric label="Vak op dagen na elkaar" value={score.next_days ?? 0} />}
              {(score.period_changes ?? 0) > 0 && <Metric label="Vak op een ander lesuur" value={score.period_changes ?? 0} />}
              {(score.titular_misses ?? 0) > 0 && <Metric label="Dag niet bij de titularis" value={score.titular_misses ?? 0} />}
              {(score.room_misses ?? 0) > 0 && <Metric label="Niet in eigen lokaal" value={score.room_misses} />}
              {(score.campus_trips ?? 0) > 0 && <Metric label="Verplaatsingen tussen campussen" value={score.campus_trips ?? 0} />}
              {(score.moment_misses ?? 0) > 0 && <Metric label="Niet in het gekozen dagdeel" value={score.moment_misses ?? 0} />}
            </dl>
          )}
          {solution && solution.issues.length > 0 && <IssueList issues={solution.issues} clash={props} />}
          {solution?.status === "geen_oplossing_gevonden" && props.retryLonger && (
            <button
              type="button"
              onClick={props.retryLonger.run}
              className="mt-3 rounded-lg bg-ink px-4 py-2 text-sm font-medium text-paper hover:bg-ink-deep"
              data-retry-longer
            >
              {props.retryLonger.label}
            </button>
          )}
          {score && (
            <button type="button" onClick={onShowQuality} className="mt-4 text-sm font-medium underline underline-offset-2">
              Bekijk per leerkracht en klas
            </button>
          )}
          {solution && (
            <p className="mt-3 text-xs text-ink-soft">
              Berekend in {solution.wall_time_s.toFixed(1)} s
              {changes !== null &&
                (changes === 0
                  ? ". Er is niets verschoven tegenover het vorige rooster."
                  : `. ${changes} ${changes === 1 ? "lesuur is" : "lesuren zijn"} verschoven tegenover het vorige rooster.`)}
              {changes !== null && changes > 0 && props.movedShown && (
                <span data-moved-hint> In het rooster {changes === 1 ? "heeft het" : "hebben ze"} een stippellijn.</span>
              )}
            </p>
          )}
        </div>
      ) : (
        <div className="rounded-xl bg-paper p-5 text-sm leading-relaxed">
          <p className="font-semibold">Gegevenscontrole</p>
          {checkIssues === null && !error && <p className="mt-2 text-ink-soft">Bezig met controleren…</p>}
          {checkIssues?.length === 0 &&
            (empty ? (
              <p className="mt-2 text-ink-soft">Er zijn nog geen lesopdrachten om na te kijken.</p>
            ) : (
              <p className="mt-2 text-good">Alle lesopdrachten passen in de week. Je kan een rooster maken.</p>
            ))}
          {unassigned > 0 && (
            <p className="mt-2 rounded-md bg-warn-bg px-3 py-2" data-unassigned={unassigned}>
              {unassigned === 1 ? "1 lesopdracht heeft" : `${unassigned} lesopdrachten hebben`} nog geen leerkracht. Ze krijgen wel een
              plaats in het rooster. Kies de leerkracht bij Gegevens.
            </p>
          )}
          {checkIssues && checkIssues.length > 0 && <IssueList issues={checkIssues} />}
        </div>
      )}

      {conflicts.length > 0 && (
        <div className="rounded-xl bg-paper p-5 text-sm leading-relaxed" data-conflicts>
          <p className="font-semibold text-alarm">
            {conflicts.length === 1 ? "Dit rooster overtreedt een regel" : `Dit rooster overtreedt ${conflicts.length} regels`}
          </p>
          <ul className="mt-3 flex flex-col gap-2">
            {conflicts.slice(0, 3).map((c) => (
              <li key={c.message} className="rounded-md bg-alarm-bg px-3 py-2 text-alarm" data-conflict={c.code}>
                {c.message}
                {props.onShowConflict && props.conflictShown?.has(c.message) && (
                  <button
                    type="button"
                    onClick={() => props.onShowConflict!(c.message)}
                    className="ml-1 font-medium underline underline-offset-2"
                    aria-label={`Toon de les in het rooster: ${c.message}`}
                    data-show-conflict
                  >
                    Toon de les
                  </button>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-ink-soft">
            {conflicts.length > 3 && `En nog ${conflicts.length - 3} andere. `}
            Verplaats die lessen zelf, of maak ze los en klik op Opnieuw berekenen.
          </p>
          {!!props.conflictPinned && props.onLoosenConflicts && (
            <button
              type="button"
              onClick={props.onLoosenConflicts}
              className="mt-3 rounded-lg px-3 py-1.5 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]"
              data-loosen-conflicts={props.conflictPinned}
            >
              {props.conflictPinned === 1 ? "Maak die les los" : `Maak die ${props.conflictPinned} lesuren los`}
            </button>
          )}
        </div>
      )}

      {hasPlacements && (
        <div className="rounded-xl bg-paper p-5 text-sm leading-relaxed">
          <p className="font-semibold">Zelf plannen</p>
          <p className="mt-2 text-ink-soft">
            Versleep een les naar een ander lesuur. Roostr toont waar ze kan staan en legt uit waarom iets niet kan. Een
            les die je verplaatst of vastzet, blijft staan als je opnieuw berekent.
          </p>
          {props.shown && (
            <button
              type="button"
              onClick={props.shown.toggle}
              className="mt-3 rounded-lg px-3 py-1.5 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]"
              data-pin-shown={props.shown.state}
            >
              {props.shown.state === "alle" ? `Alle lessen van ${props.shown.label} losmaken` : `Alle lessen van ${props.shown.label} vastzetten`}
            </button>
          )}
          {props.solveOnly && (
            <div className="mt-3">
              <button
                type="button"
                onClick={props.solveOnly.run}
                disabled={props.solveOnly.busy}
                className="rounded-lg px-3 py-1.5 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)] disabled:opacity-50"
                data-solve-only
              >
                Verbeter de lessen van {props.solveOnly.label}
              </button>
              <p className="mt-1 text-ink-soft">De lessen van {props.solveOnly.label} zoeken een betere plaats; al de rest blijft staan.</p>
            </div>
          )}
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

type ClashProps = Pick<Props, "school" | "onShowRule" | "isPinned" | "onUnpin">;

function IssueList({ issues, clash }: { issues: Issue[]; clash?: ClashProps }) {
  return (
    <ul className="mt-3 flex flex-col gap-2">
      {issues.map((issue, i) =>
        clash && issue.rules && issue.rules.length > 0 ? (
          <li key={i}>
            <Clash rules={issue.rules} {...clash} />
          </li>
        ) : (
          <li key={i} className="rounded-md bg-alarm-bg px-3 py-2 text-sm leading-relaxed text-alarm">
            {issue.message}
          </li>
        ),
      )}
    </ul>
  );
}

/** De regels die niet samen kunnen, één voor één, met wat je eraan kan doen. */
function Clash({ rules, school, onShowRule, isPinned, onUnpin }: { rules: RuleCheck[] } & ClashProps) {
  const link = "text-sm font-medium underline underline-offset-2";
  return (
    <div className="text-sm leading-relaxed" data-clash={rules.length}>
      <p className="font-medium">{rules.length === 1 ? "Deze regel maakt een rooster onmogelijk:" : "Deze regels kunnen niet samen:"}</p>
      <ul className="mt-2 flex flex-col gap-2">
        {rules.map((rule, i) => {
          const target = ruleTarget(rule, school);
          const slot = rule.code === "regel_vastgezet" ? rule.slot : null;
          const lessonId = rule.refs[0];
          return (
            <li
              key={i}
              className="rounded-md bg-alarm-bg px-3 py-2.5"
              data-clash-rule={rule.code}
              data-enough={rule.enough === true ? "ja" : rule.enough === false ? "nee" : "onbekend"}
            >
              <p className="font-medium text-alarm">{rule.message}</p>
              {rule.enough === true && rules.length > 1 && (
                <p className="mt-1.5">
                  <span className="rounded-full bg-good-bg px-2 py-0.5 text-xs font-medium text-good">Loslaten volstaat</span>
                </p>
              )}
              <p className="mt-1.5 text-ink-soft">{ruleAdvice(rule)}</p>
              {target && onShowRule && (
                <button type="button" onClick={() => onShowRule(target, rule)} className={`mt-1.5 ${link}`}>
                  Bekijken in de gegevens
                </button>
              )}
              {slot && lessonId && (
                <p className="mt-1.5">
                  {isPinned(lessonId, slot) ? (
                    <button type="button" onClick={() => onUnpin(lessonId, slot)} className={link}>
                      Losmaken
                    </button>
                  ) : (
                    <span className="text-ink-soft">Deze les is losgemaakt.</span>
                  )}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-3" data-clash-advice>
        {clashAdvice(rules)}
      </p>
    </div>
  );
}
