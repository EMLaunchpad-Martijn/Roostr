"use client";

import { overviewRows } from "@/lib/overview";
import type { Placement, School } from "@/lib/types";
import { SchoolLogo, WideLogo } from "./Brand";
import { TimetableGrid, type ViewKind } from "./TimetableGrid";

// `overview`: het verzamelrooster, alle klassen, leerkrachten of lokalen onder elkaar.
export type PrintScope = { view: ViewKind; ids: string[]; overview?: boolean };

const kindLabel: Record<ViewKind, string> = { klas: "Klas", leerkracht: "Leerkracht", lokaal: "Lokaal" };
const none = new Set<string>();

/** De roosterbladen voor de printer: één liggende pagina per klas, leerkracht of lokaal. */
export function PrintSheets({ school, placements, scope, logo }: { school: School; placements: Placement[]; scope: PrintScope; logo?: string | null }) {
  if (scope.overview) return <OverviewSheet school={school} placements={placements} view={scope.view} logo={logo} />;
  const names = new Map(
    (scope.view === "klas" ? school.classes : scope.view === "leerkracht" ? school.teachers : school.rooms).map((e) => [e.id, e.name]),
  );
  return (
    <div data-print-sheets className="hidden print:block">
      {scope.ids.map((id) => (
        <section key={id} className="print-page">
          <header className="mb-4 flex items-end justify-between gap-6 border-b border-rule pb-3">
            <div className="flex items-end gap-4">
              <SchoolLogo src={logo} schoolName={school.name} className="h-12 max-w-48" />
              <div>
                <p className="text-xs text-ink-soft">
                  {kindLabel[scope.view]} · {school.name}
                </p>
                <h1 className="text-2xl font-semibold tracking-tight">{names.get(id) ?? id}</h1>
              </div>
            </div>
            <WideLogo className={logo ? "h-7" : "h-9"} eager />
          </header>
          <TimetableGrid
            school={school}
            view={scope.view}
            entityId={id}
            placements={placements}
            pinned={none}
            generation={0}
            animate={false}
            compact
          />
        </section>
      ))}
    </div>
  );
}

const overviewTitle: Record<ViewKind, string> = { klas: "Verzamelrooster klassen", leerkracht: "Verzamelrooster leerkrachten", lokaal: "Verzamelrooster lokalen" };

/** Alle klassen, leerkrachten of lokalen onder elkaar, met per lesuur een kort woord. De kop herhaalt op elke pagina. */
function OverviewSheet({ school, placements, view, logo }: { school: School; placements: Placement[]; view: ViewKind; logo?: string | null }) {
  const rows = overviewRows(school, placements, view);
  const { days, periods } = school.grid;
  return (
    <div data-print-sheets data-overview={view} className="hidden print:block">
      <header className="mb-3 flex items-end justify-between gap-6 border-b border-rule pb-2">
        <div className="flex items-end gap-4">
          <SchoolLogo src={logo} schoolName={school.name} className="h-10 max-w-40" />
          <div>
            <p className="text-xs text-ink-soft">{school.name}</p>
            <h1 className="text-xl font-semibold tracking-tight">{overviewTitle[view]}</h1>
          </div>
        </div>
        <WideLogo className="h-7" eager />
      </header>
      <table className="w-full table-fixed border-collapse text-[7pt] leading-tight">
        <thead>
          <tr>
            <th rowSpan={2} className="w-24 border border-rule px-1 text-left align-bottom">
              {view === "klas" ? "Klas" : view === "leerkracht" ? "Leerkracht" : "Lokaal"}
            </th>
            {days.map((d) => (
              <th key={d} colSpan={periods.length} className="border border-rule px-1 text-center font-semibold">
                {d}
              </th>
            ))}
          </tr>
          <tr>
            {days.flatMap((d) =>
              periods.map((_, p) => (
                <th key={`${d}-${p}`} className="border border-rule text-center font-normal text-ink-soft">
                  {p + 1}
                </th>
              )),
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="break-inside-avoid" data-overview-row>
              <th scope="row" className="truncate border border-rule px-1 text-left font-medium">
                {r.name}
              </th>
              {r.cells.flatMap((day, d) =>
                day.map((text, p) => (
                  <td
                    key={`${d}-${p}`}
                    className={`overflow-hidden border border-rule px-0.5 text-center whitespace-nowrap ${p === 0 && d > 0 ? "border-l-2 border-l-ink" : ""}`}
                  >
                    {text}
                  </td>
                )),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
