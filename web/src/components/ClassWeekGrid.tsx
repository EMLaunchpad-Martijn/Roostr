import type { ClassWeekCell } from "@/lib/class-day";
import { periodTimes } from "@/lib/ical";
import { clock } from "@/lib/class-day";
import { PictoIcon } from "./Picto";

/** Het vaste weekrooster van een klas met een pictogram per vak, om af te drukken en op te hangen. */
export function ClassWeekGrid({
  days,
  periods,
  cells,
  closed,
  notes,
}: {
  days: string[];
  periods: string[];
  cells: ClassWeekCell[][][];
  closed: { day: number; period: number }[];
  /** Per dag een korte nota onder de naam van de dag, bv. een vrije dag. */
  notes?: (string | null)[];
}) {
  const times = periodTimes(periods);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[44rem] table-fixed border-separate border-spacing-1.5 print:min-w-0" data-class-week>
        <thead>
          <tr>
            <th className="w-16" />
            {days.map((d, i) => (
              <th key={d} scope="col" className="pb-1 text-left align-bottom text-lg font-semibold">
                <span className="block first-letter:uppercase">{d}</span>
                {notes?.[i] && (
                  <span className="block text-sm font-normal text-ink-soft" data-day-note>
                    {notes[i]}
                  </span>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {periods.map((label, p) => (
            <tr key={p}>
              <th scope="row" className="align-top pt-2 text-left text-sm font-medium text-ink-soft tabular-nums">
                {times[p] ? clock(times[p]!.start) : label}
              </th>
              {days.map((d, day) => {
                const cell = cells[day]?.[p] ?? [];
                const shut = closed.some((s) => s.day === day && s.period === p);
                return (
                  <td
                    key={d}
                    className={`h-20 rounded-xl align-top ${cell.length ? "bg-paper p-2" : shut ? "" : "bg-paper/40"} ${cell.some((c) => c.care || c.stage) ? "shadow-[inset_0_0_0_3px_var(--color-marker)]" : ""}`} data-week-cell={`${day}-${p}`}>
                    {cell.map((c) => (
                      <div
                        key={`${c.stage ? "stage" : c.care ? "zorg" : "les"}-${c.subject}`}
                        className={`flex items-center gap-2 ${c.missed ? "mt-1" : ""}`}
                        data-care-cell={c.care ? "" : undefined}
                        data-stage-cell={c.stage ? "" : undefined}
                        data-missed={c.missed ? "" : undefined}
                      >
                        <PictoIcon picto={c.picto} text={c.text} size={c.missed ? 1.5 : cell.length > 1 ? 2 : 2.75} muted={c.missed} />
                        <div className="min-w-0 text-sm leading-tight">
                          <div className={`truncate ${c.missed ? "text-ink-soft line-through" : "font-semibold"}`}>{c.subject}</div>
                          {!c.missed && <div className="truncate text-ink-soft">{[c.care ? `bij ${c.teacher}` : c.teacher, c.room].filter(Boolean).join(", ")}</div>}
                        </div>
                      </div>
                    ))}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
