"use client";

import type { Conflict, QualityReport } from "@/lib/schedule-check";
import { roomTypeLabels } from "@/lib/school-edit";
import type { ownWeights } from "@/lib/weights";
import type { ViewKind } from "./TimetableGrid";

type Props = {
  report: QualityReport | null;
  conflicts: Conflict[];
  // Regels waarvoor de school zelf koos hoe zwaar ze wegen.
  own?: ReturnType<typeof ownWeights>;
  // Opent het rooster van deze klas, leerkracht of dit lokaal.
  onOpen: (view: ViewKind, id: string) => void;
};

export function QualityView({ report, conflicts, own = [], onOpen }: Props) {
  if (!report) {
    return (
      <div className="mx-auto w-full max-w-6xl p-6">
        <p className="rounded-xl bg-paper p-6 text-sm text-ink-soft">
          Er is nog geen rooster. Maak eerst een rooster; daarna zie je hier per leerkracht, klas en lokaal hoe goed het
          is.
        </p>
      </div>
    );
  }
  const { score } = report;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 p-6">
      <section className="rounded-xl bg-paper p-6">
        <h1 className="text-2xl font-semibold tracking-tight">Kwaliteit van dit rooster</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">
          Hoe lager de cijfers, hoe beter. Springuren zijn lege lesuren tussen twee lessen. Klik op een naam om het
          rooster te openen. Een vak dat drie keer of vaker op één dag staat, weegt zwaarder dan twee keer.
          {report.weeks &&
            " Deze school heeft A- en B-weken: de cijfers tellen de twee weken samen, en lesuren, dagen en de langste dag zijn die van de drukste week."}
          {report.campuses && " Een verplaatsing is een dag waarop een leerkracht naar een tweede campus moet."}
        </p>
        {own.length > 0 && (
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft" data-own-weights>
            De strafpunten tellen met de voorkeuren van de school:{" "}
            {own
              .map(({ rule, value, usual }) => `${rule.name.toLowerCase()} ${value === 0 ? "telt niet mee" : value} (standaard ${usual})`)
              .join(", ")}
            . Aanpassen kan bij Gegevens, Voorkeuren.
          </p>
        )}
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-6">
          <Total label="Strafpunten" value={score.penalty} />
          <Total label="Springuren klassen" value={score.class_gaps} />
          <Total label="Klas begint later" value={score.class_late_starts} />
          <Total label="Springuren leerkrachten" value={score.teacher_gaps} />
          <Total label="Dagen met één lesuur" value={score.single_days ?? 0} />
          <Total label="Wensen niet gehaald" value={score.wishes_broken} />
          <Total label="Vak 2× op een dag" value={score.spread} />
          <Total label="Vak 3× op een dag" value={score.spread_heavy ?? 0} />
          <Total label="Vak op dagen na elkaar" value={score.next_days ?? 0} />
          {report.homeRooms && <Total label="Niet in eigen lokaal" value={score.room_misses} />}
          {report.campuses && <Total label="Verplaatsingen tussen campussen" value={score.campus_trips ?? 0} />}
          {report.moments && <Total label="Niet in het gekozen dagdeel" value={score.moment_misses ?? 0} />}
          {report.freeHalfDays && <Total label="Vrije halve dagen niet gekregen" value={score.free_half_days_missing ?? 0} />}
          {report.samePeriod && <Total label="Vak op een ander lesuur" value={score.period_changes ?? 0} />}
          {report.titular && <Total label="Dag niet bij de titularis" value={score.titular_misses ?? 0} />}
          {report.manyGaps && <Total label="Springuren boven de vier per week" value={score.many_gaps ?? 0} />}
        </dl>
        {conflicts.length > 0 && (
          <div className="mt-6">
            <h2 className="text-sm font-semibold text-alarm">
              {conflicts.length === 1 ? "1 regel wordt overtreden" : `${conflicts.length} regels worden overtreden`}
            </h2>
            <ul className="mt-2 flex flex-col gap-2">
              {conflicts.map((c) => (
                <li key={c.message} className="rounded-md bg-alarm-bg px-3 py-2 text-sm leading-relaxed text-alarm">
                  {c.message}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <Section title="Leerkrachten">
        <table className="w-full min-w-[40rem] text-sm">
          <thead>
            <tr>
              <Th>Naam</Th>
              <Th right>Lesuren</Th>
              <Th right>Dagen op school</Th>
              <Th right>Springuren</Th>
              <Th right>Dagen met één lesuur</Th>
              <Th right>Langste dag</Th>
              <Th right>Wensen niet gehaald</Th>
              {report.freeHalfDays && <Th right>Vrije halve dagen niet gekregen</Th>}
              {report.homeRooms && <Th right>Niet in eigen lokaal</Th>}
              {report.campuses && <Th right>Verplaatsingen</Th>}
            </tr>
          </thead>
          <tbody>
            {report.teachers.map((t) => (
              <tr key={t.id} className="border-t border-rule">
                <Name onClick={() => onOpen("leerkracht", t.id)}>{t.name}</Name>
                <Num value={t.hours} plain />
                <Num value={t.days} plain />
                <Num value={t.gaps} />
                <Num value={t.singleDays} />
                <Num value={t.longestDay} plain suffix=" u" />
                <td className="px-3 py-2 text-right">
                  {t.wishes === 0 ? (
                    <span className="text-ink-soft">geen wensen</span>
                  ) : (
                    <span className={t.wishesBroken > 0 ? "font-semibold" : "text-ink-soft"}>
                      {t.wishesBroken} van {t.wishes}
                    </span>
                  )}
                </td>
                {report.freeHalfDays && (t.halfDaysWanted > 0 ? <Num value={t.halfDaysMissing} /> : <td className="px-3 py-2 text-right text-ink-soft">niet gevraagd</td>)}
                {report.homeRooms && <Num value={t.roomMisses} />}
                {report.campuses && <Num value={t.campusTrips} />}
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section title="Klassen">
        <table className="w-full min-w-[40rem] text-sm">
          <thead>
            <tr>
              <Th>Naam</Th>
              <Th right>Lesuren</Th>
              <Th right>Springuren</Th>
              <Th right>Begint later</Th>
              <Th right>Langste dag</Th>
              <Th right>Vak 2× op een dag</Th>
              <Th right>Vak 3× op een dag</Th>
              <Th right>Vak op dagen na elkaar</Th>
              {report.homeRooms && <Th right>Niet in vast lokaal</Th>}
              {report.moments && <Th right>Niet in het gekozen dagdeel</Th>}
              {report.classWishes && <Th right>Wensen niet gehaald</Th>}
              {report.samePeriod && <Th right>Vak op een ander lesuur</Th>}
              {report.titular && <Th right>Dag niet bij de titularis</Th>}
            </tr>
          </thead>
          <tbody>
            {report.classes.map((c) => (
              <tr key={c.id} className="border-t border-rule">
                <Name onClick={() => onOpen("klas", c.id)}>{c.name}</Name>
                <Num value={c.hours} plain />
                <Num value={c.gaps} />
                <Num value={c.lateStarts} />
                <Num value={c.longestDay} plain suffix=" u" />
                <Num value={c.repeats} />
                <Num value={c.triples} />
                <Num value={c.nextDays} />
                {report.homeRooms && <Num value={c.roomMisses} />}
                {report.moments && <Num value={c.momentMisses} />}
                {report.classWishes && (
                  <td className="px-3 py-2 text-right" data-class-wishes-broken={c.wishesBroken}>
                    {c.wishes === 0 ? (
                      <span className="text-ink-soft">geen wensen</span>
                    ) : (
                      <span className={c.wishesBroken > 0 ? "font-semibold" : "text-ink-soft"}>
                        {c.wishesBroken} van {c.wishes}
                      </span>
                    )}
                  </td>
                )}
                {report.samePeriod && (
                  <td className="px-3 py-2 text-right" data-period-changes={c.periodChanges}>
                    <span className={c.periodChanges > 0 ? "font-semibold" : "text-ink-soft"}>{c.periodChanges}</span>
                  </td>
                )}
                {report.titular && (
                  <td className="px-3 py-2 text-right" data-titular-misses={c.titularMisses}>
                    <span className={c.titularMisses > 0 ? "font-semibold" : "text-ink-soft"}>{c.titularMisses}</span>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section title="Lokalen">
        <table className="w-full min-w-[32rem] text-sm">
          <thead>
            <tr>
              <Th>Naam</Th>
              <Th>Soort</Th>
              <Th right>Bezet</Th>
              <Th>Bezetting</Th>
            </tr>
          </thead>
          <tbody>
            {report.rooms.map((r) => {
              const share = r.open > 0 ? r.used / r.open : 0;
              return (
                <tr key={r.id} className="border-t border-rule">
                  <Name onClick={() => onOpen("lokaal", r.id)}>{r.name}</Name>
                  <td className="px-3 py-2 text-ink-soft">{roomTypeLabels[r.type] ?? r.type}</td>
                  <td className="px-3 py-2 text-right">
                    {r.used} van {r.open}
                  </td>
                  <td className="w-1/3 px-3 py-2">
                    <div className="flex items-center gap-3">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-mist">
                        <div className="h-full rounded-full bg-ink" style={{ width: `${Math.round(share * 100)}%` }} />
                      </div>
                      <span className="w-10 text-right text-xs text-ink-soft">{Math.round(share * 100)}%</span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl bg-paper p-6" aria-label={title}>
      <h2 className="mb-3 text-lg font-semibold">{title}</h2>
      <div className="overflow-x-auto">{children}</div>
    </section>
  );
}

function Total({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-xs text-ink-soft">{label}</dt>
      <dd className="text-3xl font-semibold">{value}</dd>
    </div>
  );
}

function Th({ children, right }: { children: React.ReactNode; right?: boolean }) {
  return <th className={`px-3 pb-2 text-xs font-medium text-ink-soft ${right ? "text-right" : "text-left"}`}>{children}</th>;
}

function Name({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <td className="px-3 py-2">
      <button type="button" onClick={onClick} className="font-medium underline-offset-2 hover:underline">
        {children}
      </button>
    </td>
  );
}

/** Een telling: nul is in orde en staat dus rustig, meer dan nul valt op. `plain` is gewoon een getal. */
function Num({ value, plain, suffix = "" }: { value: number; plain?: boolean; suffix?: string }) {
  const tone = plain ? "" : value > 0 ? "font-semibold" : "text-ink-soft";
  return (
    <td className={`px-3 py-2 text-right ${tone}`}>
      {value}
      {suffix}
    </td>
  );
}
