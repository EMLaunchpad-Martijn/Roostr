"use client";

import { useMemo, useState } from "react";
import { availabilityOverview, tightSlots, type Person, type SlotAvailability } from "@/lib/availability-overview";
import type { SchoolData } from "@/lib/school-schema";

type Props = {
  data: Pick<SchoolData, "grid" | "teachers" | "classes" | "lessons">;
  /** Opent de beschikbaarheid van één leerkracht om ze aan te passen. */
  onEdit: (teacherId: string) => void;
};

function cellText(cell: SlotAvailability): string {
  if (cell.closed) return "geen les";
  if (cell.notAvailable.length === 0 && cell.rather.length === 0) return "iedereen kan";
  const parts = [];
  if (cell.notAvailable.length > 0) parts.push(`${cell.notAvailable.length} niet`);
  if (cell.rather.length > 0) parts.push(`${cell.rather.length} liever niet`);
  return parts.join(", ");
}

function cellClass(cell: SlotAvailability, total: number): string {
  if (cell.closed) return "closed-slot bg-paper text-ink-soft shadow-[inset_0_0_0_1px_var(--color-rule)]";
  if (cell.tight) return "bg-alarm text-paper";
  const share = total > 0 ? cell.notAvailable.length / total : 0;
  if (share >= 0.25) return "bg-marker";
  if (cell.notAvailable.length > 0) return "bg-marker/50";
  if (cell.rather.length > 0) return "bg-marker/20";
  return "bg-mist";
}

/** Per lesuur hoeveel leerkrachten niet kunnen, met de namen bij een klik. Rood: minder leerkrachten dan klassen. */
export function AvailabilityOverview({ data, onEdit }: Props) {
  const overview = useMemo(() => availabilityOverview(data), [data]);
  const tight = tightSlots(overview);
  const [picked, setPicked] = useState<{ day: number; period: number } | null>(null);
  const cell = picked ? overview[picked.period]?.[picked.day] : undefined;
  const total = overview[0]?.find((c) => !c.closed);
  const teacherCount = total ? total.available + total.notAvailable.length : 0;
  const slotName = (c: SlotAvailability) => `${data.grid.days[c.slot.day]}, lesuur ${c.slot.period + 1}`;

  return (
    <div className="flex flex-col gap-4" data-availability-overview>
      {tight.length > 0 ? (
        <p className="rounded-lg bg-alarm/10 px-4 py-2.5 text-sm" data-tight-count={tight.length}>
          Op {tight.length === 1 ? "1 lesuur" : `${tight.length} lesuren`} kunnen minder leerkrachten dan er klassen op
          school zijn ({tight.slice(0, 3).map(slotName).join("; ")}
          {tight.length > 3 ? " ..." : ""}). Dat kan alleen als klassen er samen les hebben, een les er geen leerkracht
          heeft of een klas er een vrij uur krijgt.
        </p>
      ) : (
        <p className="text-sm text-ink-soft" data-tight-count={0}>
          Op elk lesuur kunnen minstens zoveel leerkrachten als er klassen op school zijn.
        </p>
      )}
      <div
        className="grid gap-1 text-xs"
        style={{ gridTemplateColumns: `2.5rem repeat(${data.grid.days.length}, minmax(4.5rem, 1fr))` }}
      >
        <span />
        {data.grid.days.map((d) => (
          <span key={d} className="pb-1 text-center font-medium">
            {d.slice(0, 2)}
          </span>
        ))}
        {overview.map((row, period) => (
          <div key={period} className="contents">
            <span className="flex items-center justify-end pr-2 text-ink-soft">{period + 1}</span>
            {row.map((c) => {
              const isPicked = picked?.day === c.slot.day && picked.period === c.slot.period;
              return (
                <button
                  key={c.slot.day}
                  type="button"
                  disabled={c.closed}
                  onClick={() => setPicked(isPicked ? null : c.slot)}
                  aria-pressed={isPicked}
                  aria-label={`${slotName(c)}: ${cellText(c)}${c.closed ? "" : `, ${c.available} leerkrachten voor ${c.classes} klassen`}`}
                  data-slot-tight={c.tight ? "ja" : "nee"}
                  className={`min-h-10 rounded px-1 py-1 leading-tight ${cellClass(c, teacherCount)} ${isPicked ? "outline-2 outline-offset-1 outline-ink" : ""}`}
                >
                  {c.closed || c.notAvailable.length > 0 || c.rather.length > 0 ? cellText(c) : ""}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-soft">
        <li className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-sm bg-mist" /> iedereen kan
        </li>
        <li className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-sm bg-marker/50" /> enkelen niet
        </li>
        <li className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-sm bg-marker" /> een kwart of meer niet
        </li>
        <li className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-sm bg-alarm" /> minder leerkrachten dan klassen
        </li>
      </ul>
      {cell && (
        <div className="flex flex-col gap-2 rounded-lg bg-mist px-4 py-3 text-sm" data-slot-details>
          <p className="font-medium">
            {slotName(cell)}: {cell.available} {cell.available === 1 ? "leerkracht kan" : "leerkrachten kunnen"}, {cell.classes}{" "}
            {cell.classes === 1 ? "klas is" : "klassen zijn"} op school.
          </p>
          {(
            [
              ["Kan niet", cell.notAvailable],
              ["Liever niet", cell.rather],
            ] as [string, Person[]][]
          ).map(
            ([title, people]) =>
              people.length > 0 && (
                <div key={title} className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span>{title}:</span>
                  {people.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onEdit(p.id)}
                      title={`Beschikbaarheid van ${p.name} aanpassen`}
                      className="font-medium underline underline-offset-2"
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
              ),
          )}
          {cell.notAvailable.length === 0 && cell.rather.length === 0 && <p>Iedereen kan op dit lesuur.</p>}
        </div>
      )}
    </div>
  );
}
