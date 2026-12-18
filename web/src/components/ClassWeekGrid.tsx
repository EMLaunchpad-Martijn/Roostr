import type { ClassWeekCell } from "@/lib/class-day";
import { periodTimes } from "@/lib/ical";
import { clock } from "@/lib/class-day";
import { PictoIcon } from "./Picto";

/** Het vaste weekrooster van een klas met een pictogram per vak, om af te drukken en op te hangen. */
export function ClassWeekGrid({ days, periods, cells, closed }: { days: string[]; periods: string[]; cells: ClassWeekCell[][][]; closed: { day: number; period: number }[] }) {
  const times = periodTimes(periods);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[44rem] table-fixed border-separate border-spacing-1.5 print:min-w-0" data-class-week>
        <thead>
          <tr>
            <th className="w-16" />
            {days.map((d) => (
              <th key={d} scope="col" className="pb-1 text-left text-lg font-semibold capitalize">
                {d}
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
                  <td key={d} className={`h-20 rounded-xl align-top ${cell.length ? "bg-paper p-2" : shut ? "" : "bg-paper/40"}`} data-week-cell={`${day}-${p}`}>
                    {cell.map((c) => (
                      <div key={c.subject} className="flex items-center gap-2">
                        <PictoIcon picto={c.picto} text={c.text} size={cell.length > 1 ? 2 : 2.75} />
                        <div className="min-w-0 text-sm leading-tight">
                          <div className="truncate font-semibold">{c.subject}</div>
                          <div className="truncate text-ink-soft">{[c.teacher, c.room].filter(Boolean).join(", ")}</div>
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
