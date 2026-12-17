"use client";

import Image from "next/image";
import type { Placement, School } from "@/lib/types";
import { TimetableGrid, type ViewKind } from "./TimetableGrid";

export type PrintScope = { view: ViewKind; ids: string[] };

const kindLabel: Record<ViewKind, string> = { klas: "Klas", leerkracht: "Leerkracht", lokaal: "Lokaal" };
const none = new Set<string>();

/** De roosterbladen voor de printer: één liggende pagina per klas, leerkracht of lokaal. */
export function PrintSheets({ school, placements, scope }: { school: School; placements: Placement[]; scope: PrintScope }) {
  const names = new Map(
    (scope.view === "klas" ? school.classes : scope.view === "leerkracht" ? school.teachers : school.rooms).map((e) => [e.id, e.name]),
  );
  return (
    <div data-print-sheets className="hidden print:block">
      {scope.ids.map((id) => (
        <section key={id} className="print-page">
          <header className="mb-4 flex items-end justify-between border-b border-rule pb-3">
            <div>
              <p className="text-xs text-ink-soft">
                {kindLabel[scope.view]} · {school.name}
              </p>
              <h1 className="text-2xl font-semibold tracking-tight">{names.get(id) ?? id}</h1>
            </div>
            <Image src="/roostr-wordmark.png" alt="Roostr" width={90} height={20} className="h-4 w-auto" />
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
