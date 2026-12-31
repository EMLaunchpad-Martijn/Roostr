"use client";

import { momentLabel } from "@/lib/moments";
import { blockLabel, blockSize } from "@/lib/blocks";
import { busiestWeekHours } from "@/lib/weeks";
import type { Issue, School } from "@/lib/types";
import { subjectTone } from "@/lib/subjects";
import { usesCampuses } from "@/lib/campuses";
import { defaultWeights, weightRules, weightsOf, weightWord } from "@/lib/weights";

const roomTypeLabel: Record<string, string> = {
  klas: "Klaslokaal",
  labo: "Labo",
  techniek: "Techniek",
  computer: "Computerklas",
  sport: "Sport",
};

export function DataView({ school, issues }: { school: School; issues: Issue[] | null }) {
  const teacherName = new Map(school.teachers.map((t) => [t.id, t.name]));
  const className = new Map(school.classes.map((c) => [c.id, c.name]));
  const days = school.grid.days;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 p-6">
      {issues && issues.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label="Problemen in de gegevens">
          {issues.map((i, n) => (
            <li key={n} className="rounded-md bg-alarm-bg px-4 py-2 text-sm text-alarm">
              {i.message}
            </li>
          ))}
        </ul>
      )}

      <Section title="Lesopdrachten" note={`${school.lessons.length} lesopdrachten`}>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-ink-soft">
              <Th>Vak</Th>
              <Th>Klas</Th>
              <Th>Leerkracht</Th>
              <Th className="text-right">Uren</Th>
              <Th>Lokaal</Th>
              <Th>Regels</Th>
            </tr>
          </thead>
          <tbody>
            {school.lessons.map((l) => (
              <tr key={l.id} className="border-t border-rule">
                <Td>
                  <span
                    className="mr-2 inline-block h-2.5 w-2.5 rounded-sm align-middle"
                    style={{ background: subjectTone(l.subject).edge }}
                  />
                  {l.subject}
                </Td>
                <Td>{l.class_ids.map((c) => className.get(c) ?? c).join(" + ")}</Td>
                <Td>{l.teacher_ids.map((t) => teacherName.get(t) ?? t).join(", ")}</Td>
                <Td className="text-right">{l.hours}</Td>
                <Td>{roomTypeLabel[l.room_type] ?? l.room_type}</Td>
                <Td className="text-ink-soft">
                  {[
                    l.double_periods ? blockLabel(l.double_periods, blockSize(l)) : null,
                    l.max_per_day ? `max. ${l.max_per_day} per dag` : null,
                    l.cluster ? `tegelijk met cluster ${l.cluster}` : null,
                    l.week ? `alleen in week ${l.week}` : null,
                    momentLabel(l) || null,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <div className="grid gap-8 lg:grid-cols-2">
        <Section title="Leerkrachten">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-ink-soft">
                <Th>Naam</Th>
                <Th className="text-right">Uren</Th>
                <Th>Niet beschikbaar</Th>
                <Th>Regels</Th>
              </tr>
            </thead>
            <tbody>
              {school.teachers.map((t) => {
                // Met A- en B-weken: de uren van de drukste week.
                const hours = busiestWeekHours(school.lessons.filter((l) => l.teacher_ids.includes(t.id)));
                const offDays = [...new Set(t.unavailable.map((s) => days[s.day]))];
                return (
                  <tr key={t.id} className="border-t border-rule">
                    <Td>{t.name}</Td>
                    <Td className="text-right">{hours}</Td>
                    <Td className="text-ink-soft">{offDays.join(", ")}</Td>
                    <Td className="text-ink-soft">
                      {[
                        t.max_periods_per_day ? `max. ${t.max_periods_per_day} u per dag` : null,
                        t.max_days_per_week ? `max. ${t.max_days_per_week} ${t.max_days_per_week === 1 ? "dag" : "dagen"}` : null,
                        t.max_consecutive ? `max. ${t.max_consecutive} na elkaar` : null,
                        (t.min_periods_per_day ?? 0) > 1 ? `min. ${t.min_periods_per_day} u op een lesdag` : null,
                        t.free_half_days ? `liefst ${t.free_half_days} ${t.free_half_days === 1 ? "vrije halve dag" : "vrije halve dagen"}` : null,
                        t.home_room_id ? `lokaal ${school.rooms.find((r) => r.id === t.home_room_id)?.name ?? "?"}` : null,
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Section>

        <Section title="Lokalen">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-ink-soft">
                <Th>Lokaal</Th>
                <Th>Soort</Th>
                <Th className="text-right">Plaatsen</Th>
              </tr>
            </thead>
            <tbody>
              {school.rooms.map((r) => (
                <tr key={r.id} className="border-t border-rule">
                  <Td>{r.name}</Td>
                  <Td>{roomTypeLabel[r.type] ?? r.type}</Td>
                  <Td className="text-right">{r.capacity}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      </div>

      <Section title="Wat weegt het zwaarst?" note="Strafpunten per regel; hoe meer, hoe harder Roostr ze vermijdt">
        <table className="w-full text-sm" data-weights>
          <tbody>
            {weightRules
              .filter((rule) => !rule.campusOnly || usesCampuses(school))
              .map((rule) => {
                const value = weightsOf(school)[rule.key];
                return (
                  <tr key={rule.key} className="border-t border-rule first:border-t-0">
                    <Td>{rule.name}</Td>
                    <Td className="text-right font-semibold tabular-nums">{value}</Td>
                    <Td className="text-ink-soft">
                      {weightWord(rule.key, value)}
                      {value !== defaultWeights[rule.key] && ` (standaard ${defaultWeights[rule.key]})`}
                    </Td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </Section>
    </div>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl bg-paper p-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        {note && <p className="text-xs text-ink-soft">{note}</p>}
      </div>
      <div className="overflow-x-auto">{children}</div>
    </section>
  );
}

function Th({ children, className = "" }: { children?: React.ReactNode; className?: string }) {
  return <th className={`pb-2 pr-4 font-medium ${className}`}>{children}</th>;
}

function Td({ children, className = "" }: { children?: React.ReactNode; className?: string }) {
  return <td className={`py-2 pr-4 ${className}`}>{children}</td>;
}
