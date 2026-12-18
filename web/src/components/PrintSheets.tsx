"use client";

import type { Placement, School } from "@/lib/types";
import { SchoolLogo, WideLogo } from "./Brand";
import { TimetableGrid, type ViewKind } from "./TimetableGrid";

export type PrintScope = { view: ViewKind; ids: string[] };

const kindLabel: Record<ViewKind, string> = { klas: "Klas", leerkracht: "Leerkracht", lokaal: "Lokaal" };
const none = new Set<string>();

/** De roosterbladen voor de printer: één liggende pagina per klas, leerkracht of lokaal. */
export function PrintSheets({ school, placements, scope, logo }: { school: School; placements: Placement[]; scope: PrintScope; logo?: string | null }) {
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
