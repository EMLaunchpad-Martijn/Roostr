import type { DayEntry } from "@/lib/my-day";

/** Eén onderdeel van een dag in een weekoverzicht: wanneer, wat en waar, en of het wegvalt of erbij komt. */
export function WeekEntry({ entry: e }: { entry: DayEntry }) {
  const off = e.status === "vervalt";
  const extra = e.status === "erbij";
  return (
    <li className={`rounded-md px-2 py-1 text-sm ${extra ? "bg-good-bg" : ""}`} data-entry={e.kind} data-status={e.status}>
      <span className="block text-xs text-ink-soft tabular-nums">{e.when}</span>
      <span className={`font-medium ${off ? "text-ink-soft line-through" : ""}`}>{e.title}</span>
      {e.place && <span className="text-ink-soft"> · {e.place}</span>}
      {off && <span className="block text-xs text-alarm">Valt weg</span>}
      {extra && <span className="block text-xs text-good">{e.kind === "overname" ? "Overname" : "Erbij"}</span>}
    </li>
  );
}
